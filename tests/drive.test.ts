import { describe, expect, it } from "vitest";
import { createDriveClient, BACKUP_FILE_NAME } from "../lib/drive/drive";
import { backupNow, shouldAutoBackup, DEFAULT_DRIVE_META, type BackupPayload } from "../lib/drive/drive-sync";

const payload: BackupPayload = { base64: "UEsDBA==", checksum: "c1" };
const build = async () => payload;

function fakeDrive(remote: { id: string; modifiedTime: string } | null) {
  const calls: string[] = [];
  return {
    calls,
    client: {
      find: async () => (remote ? { ...remote, name: BACKUP_FILE_NAME } : null),
      download: async () => "",
      remove: async () => {},
      upload: async (_b: string, id?: string) => {
        calls.push(id ?? "new");
        return { id: id ?? "n1", name: BACKUP_FILE_NAME, modifiedTime: "2026-12-04T00:00:00Z" };
      },
    },
  };
}

describe("drive backupNow", () => {
  it("uploads when there is no remote copy", async () => {
    const d = fakeDrive(null);
    const out = await backupNow(d.client, build, DEFAULT_DRIVE_META);
    expect(out.status).toBe("uploaded");
    expect(d.calls).toEqual(["new"]);
  });
  it("never overwrites a copy this device never synced with", async () => {
    const d = fakeDrive({ id: "f1", modifiedTime: "2026-12-03T00:00:00Z" });
    const out = await backupNow(d.client, build, DEFAULT_DRIVE_META);
    expect(out.status).toBe("conflict");
    expect(d.calls).toEqual([]);
  });
  it("detects a newer copy from another device, force replaces it", async () => {
    const d = fakeDrive({ id: "f1", modifiedTime: "2026-12-03T05:00:00Z" });
    const meta = { ...DEFAULT_DRIVE_META, lastRemoteModified: "2026-12-03T00:00:00Z" };
    expect((await backupNow(d.client, build, meta)).status).toBe("conflict");
    expect((await backupNow(d.client, build, meta, { force: true })).status).toBe("uploaded");
    expect(d.calls).toEqual(["f1"]);
  });
  it("skips unchanged data in auto mode", async () => {
    const d = fakeDrive({ id: "f1", modifiedTime: "2026-12-03T00:00:00Z" });
    const meta = { ...DEFAULT_DRIVE_META, lastRemoteModified: "2026-12-03T00:00:00Z", lastChecksum: "c1" };
    expect((await backupNow(d.client, build, meta, { skipIfUnchanged: true })).status).toBe("unchanged");
    expect(d.calls).toEqual([]);
  });
});

describe("drive client", () => {
  it("sends the zip as base64 multipart into appDataFolder, retries once on 401", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    let n = 0;
    const fetchImpl = async (url: string, init?: RequestInit) => {
      seen.push({ url, init });
      n += 1;
      if (n === 1) return new Response("{}", { status: 401 });
      return new Response(JSON.stringify({ id: "x", name: BACKUP_FILE_NAME, modifiedTime: "t" }), { status: 200 });
    };
    const tokens: boolean[] = [];
    const c = createDriveClient(async (force) => (tokens.push(!!force), "tok"), fetchImpl);
    const f = await c.upload("UEsDBA==");
    expect(f.id).toBe("x");
    expect(tokens).toEqual([false, true]);
    const body = String(seen[1].init?.body);
    expect(body).toContain('"parents":["appDataFolder"]');
    expect(body).toContain("Content-Transfer-Encoding: base64");
    expect(body).toContain("UEsDBA==");
  });
});

describe("auto backup rule", () => {
  const base = { now: new Date("2026-12-04T12:00:00Z"), wifi: true as const, configured: true, signedIn: true };
  it("needs setup, sign-in and the toggle", () => {
    expect(shouldAutoBackup({ ...base, meta: { ...DEFAULT_DRIVE_META, auto: true }, configured: false })).toBe(false);
    expect(shouldAutoBackup({ ...base, meta: { ...DEFAULT_DRIVE_META, auto: false } })).toBe(false);
    expect(shouldAutoBackup({ ...base, meta: { ...DEFAULT_DRIVE_META, auto: true } })).toBe(true);
  });
  it("waits 20 hours and respects Wi-Fi only", () => {
    const meta = { ...DEFAULT_DRIVE_META, auto: true, lastBackupAt: "2026-12-04T05:00:00Z" };
    expect(shouldAutoBackup({ ...base, meta })).toBe(false);
    expect(shouldAutoBackup({ ...base, meta: { ...meta, lastBackupAt: "2026-12-03T10:00:00Z" }, wifi: false as unknown as true })).toBe(false);
  });
});
