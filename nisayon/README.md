# נסיון: אתר תצוגה נפרד

- קישור לשיתוף: https://nisayon-eitan.vercel.app (מפנה ל-https://mitzpe-shai-archive-nisayon-eytan5.vercel.app)
- הכתובת הארוכה מתאימה לתבנית `https://mitzpe-shai-archive-*-eytan5.vercel.app/**` שכבר מאושרת ב-Redirect URLs של Supabase. כתובת אחרת לא תעבוד לכניסה עד שמוסיפים אותה שם, ולכן יש הפניה ב-`vercel.json`.
- הקוד הוא של `mitzpe-shai-archive`; `build.sh` מעתיק אותו ומחליף הגדרות וטקסטים.
- הנתונים נפרדים (`setup.sql`): `demo_items`, `demo_removal_requests`, דלי `demo` (תקרה 200MB). כל מי שנכנס עם Google רואה, רק מנהל מעלה.
- פריסה: פרויקט Vercel `mitzpe-shai-archive-nisayon` (צוות eytan5), `create_deployment` עם gitSource, target production ו-`projectSettings.rootDirectory: "nisayon"`.
