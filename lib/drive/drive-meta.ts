import AsyncStorage from "@react-native-async-storage/async-storage";
import { DEFAULT_DRIVE_META, type DriveMeta } from "./drive-sync";

const KEY = "drive.backup.meta.v1";

export async function loadDriveMeta(): Promise<DriveMeta> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...DEFAULT_DRIVE_META, ...(JSON.parse(raw) as Partial<DriveMeta>) } : DEFAULT_DRIVE_META;
  } catch {
    return DEFAULT_DRIVE_META;
  }
}
export async function saveDriveMeta(meta: DriveMeta): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(meta));
}
export async function clearDriveMeta(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
