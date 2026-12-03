/** Web/PWA sign-in: Google Identity Services token client (no backend, no client secret). Tokens last about an hour and are kept in memory only. */
import { GOOGLE_SCOPES, GOOGLE_WEB_CLIENT_ID } from "@/constants/google-drive";
import { DriveError } from "./drive";

type TokenResponse = { access_token?: string; expires_in?: number; error?: string };
type TokenClient = { requestAccessToken: (o?: { prompt?: string }) => void };
type GIS = { accounts: { oauth2: { initTokenClient: (c: Record<string, unknown>) => TokenClient; revoke: (t: string, done?: () => void) => void } } };

const FLAG = "drive.backup.web.signedin";
let cached: { token: string; expiresAt: number } | null = null;
let scriptPromise: Promise<GIS> | null = null;

export const isDriveConfigured = () => !!GOOGLE_WEB_CLIENT_ID;

function loadScript(): Promise<GIS> {
  const w = window as unknown as { google?: GIS };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  scriptPromise ??= new Promise<GIS>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (w.google?.accounts?.oauth2 ? resolve(w.google) : reject(new DriveError("network")));
    s.onerror = () => { scriptPromise = null; reject(new DriveError("network")); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

async function request(prompt: string, timeoutMs = 60000): Promise<string> {
  const gis = await loadScript();
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DriveError("auth", undefined, "timeout")), timeoutMs);
    const client = gis.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_WEB_CLIENT_ID,
      scope: GOOGLE_SCOPES,
      callback: (r: TokenResponse) => {
        clearTimeout(timer);
        if (r.access_token) {
          cached = { token: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 - 60000 };
          resolve(r.access_token);
        } else reject(new DriveError("auth", undefined, r.error ?? "denied"));
      },
      error_callback: () => { clearTimeout(timer); reject(new DriveError("auth", undefined, "popup-closed")); },
    });
    client.requestAccessToken({ prompt });
  });
}

async function emailOf(token: string): Promise<string | undefined> {
  try {
    const r = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${token}` } });
    return r.ok ? ((await r.json()) as { email?: string }).email : undefined;
  } catch {
    return undefined;
  }
}

/** Must run from a click (browsers block popups otherwise). */
export async function signIn(): Promise<{ email?: string }> {
  const token = await request("consent");
  localStorage.setItem(FLAG, "1");
  return { email: await emailOf(token) };
}

/** Silent refresh works only while the Google session in the browser allows it; otherwise the user must tap "Connect" again. */
export async function getAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) return cached.token;
  if (typeof localStorage === "undefined" || !localStorage.getItem(FLAG)) throw new DriveError("auth", undefined, "not-signed-in");
  return request("none", 8000);
}

export async function hasSession(): Promise<boolean> {
  return typeof localStorage !== "undefined" && !!localStorage.getItem(FLAG);
}

export async function signOut(): Promise<void> {
  const token = cached?.token;
  cached = null;
  localStorage.removeItem(FLAG);
  if (token) {
    try { (await loadScript()).accounts.oauth2.revoke(token); } catch { /* best effort */ }
  }
}

/** Web has no background: auto backup only runs while the app is open and the token is still valid. */
export async function isOnWifi(): Promise<boolean | "unknown"> {
  return "unknown";
}
