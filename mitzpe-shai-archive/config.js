// הגדרות היישוב. לכל יישוב או חווה חדשים מעתיקים את התיקייה ומשנים רק את הקובץ הזה.
window.ARCHIVE_CONFIG = {
  siteName: "ארכיון מצפה שי",
  heroImage: "hero.jpg", // מפנה לתמונה שאיתן בחר בארכיון (vercel.json והטבלה sites). ההתחלתית היא hill.jpg
  heroSite: "mitzpe-shai",
  heroAlt: "הגבעה כמעט ריקה, עם מבנה אחד ודרך עפר",

  // המחסן. כל עוד ריק, הדף עובד בתור הדגמה ושום דבר לא נשלח.
  // Supabase: Project URL, ומפתח ציבורי (Publishable key, מתחיל ב-sb_publishable_). מפתח ציבורי נועד להיות גלוי באתר.
  supabaseUrl: "https://wzfputbppvmymtsaufkk.supabase.co",
  supabaseAnonKey: "sb_publishable_Paj1aphSeRXl9szKDjROaw_npY1yHth",
  bucket: "archive",

  // הקבצים נשמרים בדרייב של איתן, דרך הפונקציה הזו (supabase/functions/drive). עד שמחברים את דרייב, הם נשמרים ב-Supabase.
  driveFn: "drive",

  // הטלפון של איתן לדיווח תקלה בוואטסאפ (המספר העסקי, כבר מופיע באתר הצילום שלו)
  helpPhone: "972527203300",

  // בתוכנית החינמית של Supabase קובץ אחד יכול להיות עד 50MB. כשדרייב מחובר התקרה היא 100MB (החלטה של איתן: 50 עד 100), והיא נקבעת בפונקציה.
  maxFileMB: 50,

  // תמונות מוקטנות לפני השליחה לעד 1.5MB (החלטה של איתן). סרטונים נשלחים כמו שהם.
  maxImageMB: 1.5

  // אפשרויות לאתר נוסף על אותו מחסן (ראו nisayon/config.js). כאן לא צריך אותן:
  // itemsTable, removalsTable, whoamiFn, searchFn, loginText, googleOnly, openToAll, adminUploadsOnly
  // ולאתרי היישובים (archiyosh/): site, root, membersTable, central
};
