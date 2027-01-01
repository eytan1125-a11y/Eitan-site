#!/bin/sh
# מעתיק את קוד הארכיון ומלביש עליו את ההגדרות של "נסיון". רץ ב-Vercel בכל פריסה.
set -e
cd "$(dirname "$0")"
rm -rf dist
cp -r ../mitzpe-shai-archive dist
rm -f dist/README.md dist/supabase-setup.sql dist/hill.jpg dist/archive/demo.json
sed -i \
  -e 's#https://mitzpe-shai-archive.vercel.app/hill.jpg#https://mitzpe-shai-archive-nisayon-eytan5.vercel.app/share.jpg#g' \
  -e 's#ארכיון מצפה שי#נסיון#g' \
  -e 's#לחצו כדי להוסיף תמונות לארכיון#תמונות וסיפורים, לפי תאריכים#g' \
  -e 's#התמונות והסיפורים של הגבעה, לפי תאריכים#תמונות וסיפורים, לפי תאריכים#g' \
  -e 's#ורק אנשי היישוב שברשימה רואים אותו#וכל מי שנכנס לאתר רואה אותו#g' \
  dist/index.html dist/admin.html dist/archive/index.html dist/accessibility.html
# תמונת התצוגה המקדימה (וואטסאפ): מידות, כדי שתופיע גדולה
sed -i 's#^\(<meta property="og:image" .*\)$#\1\n<meta property="og:image:type" content="image/jpeg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:type" content="website">\n<meta name="twitter:card" content="summary_large_image">#' dist/index.html dist/archive/index.html
cp config.js share.jpg gazelle.jpg privacy.html dist/
if grep -rlE 'מצפה שי|mitzpe-shai-archive\.vercel' dist --include=*.html --include=config.js; then
  echo "נשאר אזכור של הארכיון האמיתי" >&2; exit 1
fi
