// האתר "נסיון": אתר תצוגה נפרד. אותו קוד של mitzpe-shai-archive, עם נתונים נפרדים (demo_items, דלי demo).
// כל מי שנכנס עם Google רואה. רק איתן מעלה.
window.ARCHIVE_CONFIG = {
  siteName: "נסיון",
  heroImage: "gazelle.jpg",
  heroAlt: "צבי בין עצי שקדיה פורחים",

  supabaseUrl: "https://wzfputbppvmymtsaufkk.supabase.co",
  supabaseAnonKey: "sb_publishable_Paj1aphSeRXl9szKDjROaw_npY1yHth",
  bucket: "demo",
  itemsTable: "demo_items",
  removalsTable: "demo_removal_requests",
  whoamiFn: "demo_whoami",
  searchFn: "demo_search",

  loginText: "ברוכים הבאים! נכנסים עם חשבון Google, פעם אחת, והטלפון זוכר.",
  googleOnly: true,        // המייל המובנה של Supabase לא שולח לאנשים מבחוץ
  openToAll: true,         // אין רשימת מורשים
  adminUploadsOnly: true,  // ההגבלה עצמה נאכפת במסד הנתונים

  maxFileMB: 50,
  maxImageMB: 1.5
};
