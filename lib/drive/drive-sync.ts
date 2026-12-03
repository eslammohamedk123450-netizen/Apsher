import type { DriveClient } from "./drive";

/** حالة المزامنة لكل جهاز. تُحفظ خارج بيانات التطبيق فلا تدخل في أي نسخة. */
export type DriveMeta = {
  email?: string;
  auto: boolean;
  wifiOnly: boolean;
  lastBackupAt?: string;
  /** وقت تعديل الملف في Drive كما رآه هذا الجهاز آخر مرة (بعد رفع أو استرداد). */
  lastRemoteModified?: string;
  /** بصمة البيانات المرفوعة آخر مرة لتجنّب الرفع عند عدم التغيير. */
  lastChecksum?: string;
  lastError?: string;
};
export const DEFAULT_DRIVE_META: DriveMeta = { auto: false, wifiOnly: true };

export const AUTO_BACKUP_INTERVAL_MS = 20 * 60 * 60 * 1000;

export type BackupPayload = { base64: string; checksum: string };

export type BackupOutcome =
  | { status: "uploaded"; meta: DriveMeta }
  | { status: "unchanged"; meta: DriveMeta }
  /** جهاز آخر رفع بعد آخر مزامنة لهذا الجهاز. لم يُستبدل شيء. */
  | { status: "conflict"; remoteModified: string };

/** `force` = المستخدم أكّد استبدال نسخة أحدث من جهاز آخر. `build` تبني ZIP الكامل. */
export async function backupNow(
  drive: DriveClient,
  build: () => Promise<BackupPayload>,
  meta: DriveMeta,
  opts: { force?: boolean; now?: Date; skipIfUnchanged?: boolean } = {},
): Promise<BackupOutcome> {
  const now = opts.now ?? new Date();
  const remote = await drive.find();
  if (remote && meta.lastRemoteModified && remote.modifiedTime !== meta.lastRemoteModified && !opts.force)
    return { status: "conflict", remoteModified: remote.modifiedTime };
  // نسخة بعيدة لم يزامن معها هذا الجهاز (تثبيت جديد) = تعارض أيضًا، فلا يمسح تثبيت جديد النسخة السحابية.
  if (remote && !meta.lastRemoteModified && !opts.force)
    return { status: "conflict", remoteModified: remote.modifiedTime };
  const payload = await build();
  if (opts.skipIfUnchanged && remote && meta.lastChecksum === payload.checksum)
    return { status: "unchanged", meta };
  const saved = await drive.upload(payload.base64, remote?.id);
  return {
    status: "uploaded",
    meta: {
      ...meta,
      lastBackupAt: now.toISOString(),
      lastRemoteModified: saved.modifiedTime,
      lastChecksum: payload.checksum,
      lastError: undefined,
    },
  };
}

/** بعد أن طبّق المستخدم استردادًا، هذا الجهاز متزامن مع تلك النسخة. */
export function metaAfterRestore(meta: DriveMeta, remote: { modifiedTime: string }, now = new Date()): DriveMeta {
  return { ...meta, lastRemoteModified: remote.modifiedTime, lastBackupAt: now.toISOString(), lastChecksum: undefined, lastError: undefined };
}

export function shouldAutoBackup(args: {
  meta: DriveMeta;
  now: Date;
  wifi: boolean | "unknown";
  configured: boolean;
  signedIn: boolean;
}): boolean {
  const { meta, now, wifi, configured, signedIn } = args;
  if (!configured || !signedIn || !meta.auto) return false;
  if (meta.wifiOnly && wifi === false) return false;
  if (!meta.lastBackupAt) return true;
  const last = Date.parse(meta.lastBackupAt);
  return !Number.isFinite(last) || now.getTime() - last >= AUTO_BACKUP_INTERVAL_MS;
}
