import { buildSuperNotesBackup } from "@/lib/super-backup";
import { createDriveClient, DriveError } from "./drive";
import * as auth from "./drive-auth";
import { loadDriveMeta, saveDriveMeta } from "./drive-meta";
import { backupNow, shouldAutoBackup } from "./drive-sync";

export function driveClient() {
  return createDriveClient((force) => auth.getAccessToken(force));
}

/** يعمل عند فتح التطبيق وعند عودته للمقدمة. صامت: لا يفتح نافذة دخول ولا يستبدل نسخة أحدث من جهاز آخر. */
export async function runAutoBackup(
  now = new Date(),
): Promise<"skipped" | "uploaded" | "unchanged" | "conflict" | "failed"> {
  try {
    const meta = await loadDriveMeta();
    const configured = auth.isDriveConfigured();
    const signedIn = configured && (await auth.hasSession());
    const wifi = meta.wifiOnly ? await auth.isOnWifi() : "unknown";
    if (!shouldAutoBackup({ meta, now, wifi, configured, signedIn })) return "skipped";
    const outcome = await backupNow(driveClient(), buildSuperNotesBackup, meta, { now, skipIfUnchanged: true });
    if (outcome.status === "conflict") {
      await saveDriveMeta({ ...meta, lastError: "conflict" });
      return "conflict";
    }
    await saveDriveMeta(
      outcome.status === "unchanged" ? { ...outcome.meta, lastBackupAt: now.toISOString() } : outcome.meta,
    );
    return outcome.status;
  } catch (e) {
    try {
      const meta = await loadDriveMeta();
      await saveDriveMeta({ ...meta, lastError: e instanceof DriveError ? e.kind : "failed" });
    } catch {
      /* ignore */
    }
    return "failed";
  }
}
