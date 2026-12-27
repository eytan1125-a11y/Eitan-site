# ארכיוש: אתר לכל יישוב ודף מרכזי

- `/` הדף המרכזי של איתן: כל הארכיונים, קישור לכל אחד, ופתיחת יישוב חדש. נכנס רק מי שמסומן `is_admin`.
- `/<יישוב>/` האתר של היישוב: אותו קוד של `mitzpe-shai-archive`, עם השם והתמונה מהטבלה `sites`. יישוב חדש לא דורש פריסה.
- מצפה שי ו"נסיון" נשארים באתרים ובטבלאות שלהם. הם רק רשומים ב-`sites` (עם `url`) כדי להופיע בדף המרכזי.
- **הפרדה**: `supabase/sites-setup.sql`. היישוב נגזר מנתיב הקובץ (`inbox/<יישוב>__...`), וההרשאות נאכפות במסד הנתונים ובפונקציה `drive`.
- **דרייב**: אותו חיבור לכולם (מחברים בדף הניהול של מצפה שי), ותיקייה נפרדת לכל יישוב.
- **פריסה**: פרויקט Vercel `archiyosh` (צוות eytan5), `create_deployment` עם gitSource, target production ו-`projectSettings.rootDirectory: "archiyosh"`.
- **כניסה**: הכתובת `https://archiyosh.vercel.app/**` צריכה להיות ב-Supabase → Authentication → URL Configuration → Redirect URLs.
- **בדיקות**: `sh archiyosh/test/db.sh` (הרשאות, מול Postgres מקומי) ו-`node archiyosh/test/pages.mjs` (הדפים).
