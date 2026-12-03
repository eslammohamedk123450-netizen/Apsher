import { useCallback, useEffect, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { DriveError } from "@/lib/drive/drive";
import * as auth from "@/lib/drive/drive-auth";
import { clearDriveMeta, loadDriveMeta, saveDriveMeta } from "@/lib/drive/drive-meta";
import { driveClient } from "@/lib/drive/drive-runner";
import { backupNow, DEFAULT_DRIVE_META, metaAfterRestore, type DriveMeta } from "@/lib/drive/drive-sync";
import { buildSuperNotesBackup, parseSuperNotesBackup, type SuperImportResult } from "@/lib/super-backup";

const C = {
  navy: "#10253F",
  blue: "#2F78C9",
  orange: "#F59E0B",
  white: "#FFFFFF",
  muted: "#68768A",
  border: "#DCE4EF",
  red: "#CF4B4B",
  green: "#16846E",
};

function errorText(e: unknown): string {
  const kind = e instanceof DriveError ? e.kind : "other";
  const m = e instanceof Error ? e.message : "";
  if (m === "cancelled" || m === "popup-closed") return "أُلغي تسجيل الدخول.";
  if (kind === "network") return "لا يوجد اتصال بالإنترنت أو تعذّر الوصول إلى Google.";
  if (kind === "quota") return "مساحة Google Drive ممتلئة. افرّغ مساحة ثم أعد المحاولة.";
  if (kind === "rate") return "طلبات كثيرة. حاول بعد قليل.";
  if (kind === "auth") return "انتهت صلاحية الربط. اربط الحساب من جديد.";
  return m && !m.startsWith("drive-") ? m : "حدث خطأ غير متوقع. حاول لاحقًا.";
}

function fmt(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("ar-EG");
}

const confirmAction = (message: string, action: () => void) => {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.confirm(message)) action();
  } else
    Alert.alert("تأكيد", message, [
      { text: "إلغاء", style: "cancel" },
      { text: "متابعة", onPress: action },
    ]);
};

function Btn({
  title,
  onPress,
  disabled,
  secondary,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.btn, secondary ? styles.btnSecondary : null, disabled ? { opacity: 0.55 } : null]}
    >
      <Text style={[styles.btnText, secondary ? { color: C.blue } : null]}>{title}</Text>
    </Pressable>
  );
}

/**
 * نسخة كاملة (أبشر + مزرعتي) على Google Drive في مجلد التطبيق الخاص.
 * `applyRestore` تدمج البيانات المستردة وتعيد رسالة للمستخدم (كل شاشة إعدادات تعرف كيف تدمج).
 */
export function DriveBackupCard({
  applyRestore,
}: {
  applyRestore: (result: SuperImportResult) => Promise<string>;
}) {
  const [meta, setMeta] = useState<DriveMeta>(DEFAULT_DRIVE_META);
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [conflict, setConflict] = useState(false);
  const configured = auth.isDriveConfigured();

  const refresh = useCallback(async () => {
    setMeta(await loadDriveMeta());
    setSignedIn(configured && (await auth.hasSession()));
  }, [configured]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const update = async (next: DriveMeta) => {
    setMeta(next);
    await saveDriveMeta(next);
  };
  const guard = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      await fn();
    } catch (e) {
      setNote(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    guard(async () => {
      const { email } = await auth.signIn();
      await update({ ...meta, email, lastError: undefined });
      setSignedIn(true);
      setNote("تم ربط الحساب. اضغط «احفظ الآن» أو «استرداد من Drive».");
    });
  const disconnect = () =>
    guard(async () => {
      await auth.signOut();
      await clearDriveMeta();
      setMeta(DEFAULT_DRIVE_META);
      setSignedIn(false);
      setConflict(false);
      setNote("فُصل الحساب. تبقى نسختك في Drive ولن يصل إليها التطبيق حتى تربط من جديد.");
    });
  const deleteCloud = () =>
    guard(async () => {
      const drive = driveClient();
      const file = await drive.find();
      if (file) await drive.remove(file.id);
      await update({ ...meta, lastBackupAt: undefined, lastRemoteModified: undefined, lastChecksum: undefined });
      setNote("حُذفت النسخة من Drive.");
    });
  const run = (force: boolean) =>
    guard(async () => {
      const out = await backupNow(driveClient(), buildSuperNotesBackup, meta, { force });
      if (out.status === "conflict") {
        setConflict(true);
        return;
      }
      if (out.status === "uploaded") {
        await update(out.meta);
        setConflict(false);
        setNote("تم الحفظ في Google Drive (أبشر + مزرعتي).");
      }
    });
  const restore = () =>
    confirmAction(
      "سيتم دمج النسخة الموجودة في Drive (أبشر ومزرعتي) مع بياناتك الحالية. هل تريد المتابعة؟",
      () =>
        void guard(async () => {
          const drive = driveClient();
          const remote = await drive.find();
          if (!remote) {
            setNote("لا توجد نسخة في Drive بعد.");
            return;
          }
          const base64 = await drive.download(remote.id);
          const result = await parseSuperNotesBackup({ base64, uri: "" });
          const message = await applyRestore(result);
          await update(metaAfterRestore(meta, remote));
          setConflict(false);
          setNote(message);
        }),
    );

  return (
    <View style={styles.card}>
      <Text style={styles.title}>نسخة على Google Drive</Text>
      <Text style={styles.text}>
        تُحفظ نسخة أبشر ومزرعتي (مع الصور والتسجيلات) في حسابك على Google Drive داخل مجلد خاص بالتطبيق. لا يصل التطبيق إلى ملفاتك الأخرى ولا تمر البيانات عبر خادم لنا. تستطيع استردادها على أي جهاز.
      </Text>
      {!configured ? (
        <Text style={styles.warn}>هذه الميزة غير مفعّلة بعد في هذا الإصدار.</Text>
      ) : !signedIn ? (
        <Btn title="ربط حساب Google" onPress={connect} disabled={busy} />
      ) : (
        <>
          <Text style={styles.text}>الحساب: {meta.email ?? "مرتبط"}</Text>
          <Text style={styles.text}>
            {meta.lastBackupAt ? `آخر حفظ: ${fmt(meta.lastBackupAt)}` : "لم يُحفظ شيء بعد."}
          </Text>
          {meta.lastError === "conflict" ? (
            <Text style={styles.warn}>
              وُجدت نسخة أحدث من جهاز آخر، فتوقف الحفظ التلقائي. استرد من Drive أو احفظ يدويًا.
            </Text>
          ) : null}
          <Btn title={busy ? "جارٍ العمل..." : "احفظ الآن"} onPress={() => void run(false)} disabled={busy} />
          {conflict ? (
            <>
              <Text style={styles.warn}>
                في Drive نسخة أحدث من جهاز آخر. الحفظ الآن يستبدلها ببيانات هذا الجهاز.
              </Text>
              <Btn title="استبدلها ببيانات هذا الجهاز" secondary onPress={() => void run(true)} disabled={busy} />
            </>
          ) : null}
          <Btn title="استرداد من Drive" secondary onPress={restore} disabled={busy} />
          <Btn
            title={meta.auto ? "الحفظ التلقائي اليومي: مفعّل" : "الحفظ التلقائي اليومي: متوقف"}
            secondary
            onPress={() => void update({ ...meta, auto: !meta.auto })}
            disabled={busy}
          />
          {meta.auto ? (
            <Btn
              title={meta.wifiOnly ? "على Wi-Fi فقط: نعم" : "على Wi-Fi فقط: لا"}
              secondary
              onPress={() => void update({ ...meta, wifiOnly: !meta.wifiOnly })}
              disabled={busy}
            />
          ) : null}
          <Btn title="حذف النسخة من Drive" secondary onPress={() => void deleteCloud()} disabled={busy} />
          <Btn title="فصل الحساب" secondary onPress={() => void disconnect()} disabled={busy} />
        </>
      )}
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: C.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    gap: 10,
  },
  title: { color: C.navy, fontSize: 17, fontWeight: "800", textAlign: "right" },
  text: { color: C.muted, fontSize: 13, lineHeight: 21, textAlign: "right" },
  warn: { color: C.orange, fontSize: 13, lineHeight: 21, textAlign: "right", fontWeight: "700" },
  note: { color: C.green, fontSize: 13, lineHeight: 21, textAlign: "right", fontWeight: "700" },
  btn: {
    backgroundColor: C.blue,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnSecondary: { backgroundColor: "#EAF3FC" },
  btnText: { color: C.white, fontSize: 14, fontWeight: "800" },
});
