import { useEffect } from "react";
import { AppState } from "react-native";
import { runAutoBackup } from "@/lib/drive/drive-runner";

/** نسخ تلقائي هادئ على Drive: عند فتح التطبيق وكلما عاد للمقدمة (إن فعّله المستخدم). */
export function DriveAutoBackup() {
  useEffect(() => {
    const timer = setTimeout(() => void runAutoBackup(), 4000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void runAutoBackup();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);
  return null;
}
