/**
 * Android sign-in without a backend or a native Google SDK: OAuth 2.0 authorization-code flow with PKCE in the system browser,
 * using the Android OAuth client (package name + SHA-1, custom URI scheme = package name). No client secret. The refresh token stays in SecureStore.
 */
import * as WebBrowser from "expo-web-browser";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as Network from "expo-network";
import { ANDROID_PACKAGE, GOOGLE_ANDROID_CLIENT_ID, GOOGLE_SCOPES } from "@/constants/google-drive";
import { DriveError } from "./drive";

const REFRESH_KEY = "drive_backup_refresh_token";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REDIRECT = `${ANDROID_PACKAGE}:/oauth2redirect`;
let cached: { token: string; expiresAt: number } | null = null;

export const isDriveConfigured = () => !!GOOGLE_ANDROID_CLIENT_ID;

const b64url = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function randomString(bytes = 32): string {
  const arr = Crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function emailFromIdToken(idToken?: string): string | undefined {
  try {
    const payload = idToken?.split(".")[1];
    if (!payload) return undefined;
    const json = decodeURIComponent(escape(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))));
    return (JSON.parse(json) as { email?: string }).email;
  } catch {
    return undefined;
  }
}

type TokenBody = { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; error?: string };
async function tokenRequest(params: Record<string, string>): Promise<TokenBody> {
  let res: Response;
  try {
    res = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: GOOGLE_ANDROID_CLIENT_ID, ...params }).toString() });
  } catch {
    throw new DriveError("network");
  }
  const body = (await res.json().catch(() => ({}))) as TokenBody;
  if (!res.ok || !body.access_token) throw new DriveError(body.error === "invalid_grant" ? "auth" : "http", res.status, body.error);
  return body;
}

export async function signIn(): Promise<{ email?: string }> {
  if (!GOOGLE_ANDROID_CLIENT_ID) throw new DriveError("auth", undefined, "not-configured");
  const verifier = randomString(32);
  const challenge = b64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  const state = randomString(8);
  const url = `${AUTH_URL}?${new URLSearchParams({ client_id: GOOGLE_ANDROID_CLIENT_ID, redirect_uri: REDIRECT, response_type: "code", scope: GOOGLE_SCOPES, code_challenge: challenge, code_challenge_method: "S256", access_type: "offline", prompt: "consent select_account", state }).toString()}`;
  const result = await WebBrowser.openAuthSessionAsync(url, REDIRECT);
  if (result.type !== "success") throw new DriveError("auth", undefined, "cancelled");
  const query = new URL(result.url.replace(`${ANDROID_PACKAGE}:/`, "https://redirect.local/")).searchParams;
  const code = query.get("code");
  if (!code || query.get("state") !== state) throw new DriveError("auth", undefined, query.get("error") ?? "bad-response");
  const body = await tokenRequest({ code, code_verifier: verifier, redirect_uri: REDIRECT, grant_type: "authorization_code" });
  if (!body.refresh_token) throw new DriveError("auth", undefined, "no-refresh-token");
  await SecureStore.setItemAsync(REFRESH_KEY, body.refresh_token);
  cached = { token: body.access_token!, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 - 60000 };
  return { email: emailFromIdToken(body.id_token) };
}

export async function getAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) return cached.token;
  const refresh = await SecureStore.getItemAsync(REFRESH_KEY);
  if (!refresh) throw new DriveError("auth", undefined, "not-signed-in");
  const body = await tokenRequest({ refresh_token: refresh, grant_type: "refresh_token" });
  cached = { token: body.access_token!, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 - 60000 };
  return cached.token;
}

export async function hasSession(): Promise<boolean> {
  try {
    return !!(await SecureStore.getItemAsync(REFRESH_KEY));
  } catch {
    return false;
  }
}

export async function signOut(): Promise<void> {
  const refresh = await SecureStore.getItemAsync(REFRESH_KEY).catch(() => null);
  cached = null;
  await SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => undefined);
  if (refresh) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: "POST" }).catch(() => undefined);
}

export async function isOnWifi(): Promise<boolean | "unknown"> {
  try {
    const s = await Network.getNetworkStateAsync();
    if (s.isConnected === false) return false;
    return s.type === Network.NetworkStateType.WIFI || s.type === Network.NetworkStateType.ETHERNET;
  } catch {
    return "unknown";
  }
}
