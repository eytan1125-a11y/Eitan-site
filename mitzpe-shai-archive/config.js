// הגדרות היישוב. לכל יישוב או חווה חדשים מעתיקים את התיקייה ומשנים רק את הקובץ הזה.
window.ARCHIVE_CONFIG = {
  siteName: "ארכיון מצפה שי",
  heroImage: "hill.jpg",
  heroAlt: "הגבעה כמעט ריקה, עם מבנה אחד ודרך עפר",

  // המחסן. כל עוד ריק, הדף עובד בתור הדגמה ושום דבר לא נשלח.
  // Supabase: Project URL, ומפתח ציבורי (Publishable key, מתחיל ב-sb_publishable_). מפתח ציבורי נועד להיות גלוי באתר.
  supabaseUrl: "https://wzfputbppvmymtsaufkk.supabase.co",
  supabaseAnonKey: "sb_publishable_Paj1aphSeRXl9szKDjROaw_npY1yHth",
  bucket: "archive",

  // בתוכנית החינמית של Supabase קובץ אחד יכול להיות עד 50MB.
  maxFileMB: 50,

  // תמונות מוקטנות לפני השליחה לעד 1.5MB (החלטה של איתן). סרטונים נשלחים כמו שהם.
  maxImageMB: 1.5

  // אפשרויות לאתר נוסף על אותו מחסן (ראו nisayon/config.js). כאן לא צריך אותן:
  // itemsTable, removalsTable, whoamiFn, searchFn, loginText, googleOnly, openToAll, adminUploadsOnly
};
