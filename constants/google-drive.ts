/**
 * إعدادات النسخ على Google Drive. هذه "معرّفات عميل" OAuth وهي عامة بطبيعتها (ليست أسرارًا).
 * القيم الحالية من Google Cloud (مشروع Polt).
 * عند جاهزية Google Cloud ضع المعرّفين هنا أو في متغيّرات البناء
 * EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID و EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID.
 */
export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "876189457108-g5jgtnpt7igeusqruhnm9n671oklc6uo.apps.googleusercontent.com";
export const GOOGLE_ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? "876189457108-hva7r9huof2ddk4ril48nmjpvl8ck6nb.apps.googleusercontent.com";
/** اسم الحزمة الحقيقي لتطبيق أبشر (من app.config.ts). مخطط التحويل في أندرويد = اسم الحزمة. */
export const ANDROID_PACKAGE = "space.manus.emsir.t262664250096523";

/** مجلد التطبيق الخاص في Drive فقط. لا وصول لأي ملف آخر. */
export const DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
export const GOOGLE_SCOPES = `${DRIVE_APPDATA_SCOPE} openid email`;
