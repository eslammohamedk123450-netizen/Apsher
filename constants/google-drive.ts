/**
 * إعدادات النسخ على Google Drive. هذه "معرّفات عميل" OAuth وهي عامة بطبيعتها (ليست أسرارًا).
 * اتركها فارغة الآن: بطاقة Drive تقول «غير مفعّلة بعد» وباقي التطبيق يعمل عادي.
 * عند جاهزية Google Cloud ضع المعرّفين هنا أو في متغيّرات البناء
 * EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID و EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID.
 */
export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";
export const GOOGLE_ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? "";
/** اسم الحزمة الحقيقي لتطبيق أبشر (من app.config.ts). مخطط التحويل في أندرويد = اسم الحزمة. */
export const ANDROID_PACKAGE = "space.manus.emsir.t262664250096523";

/** مجلد التطبيق الخاص في Drive فقط. لا وصول لأي ملف آخر. */
export const DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
export const GOOGLE_SCOPES = `${DRIVE_APPDATA_SCOPE} openid email`;
