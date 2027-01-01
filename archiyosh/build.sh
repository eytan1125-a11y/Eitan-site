#!/bin/sh
# בונה את "ארכיוש": דף מרכזי בכתובת / ואתר לכל יישוב בכתובת /<יישוב>/. רץ ב-Vercel בכל פריסה (Build Output API).
# הקוד של האתרים הוא של mitzpe-shai-archive. שם היישוב והתמונה מגיעים ממסד הנתונים, אז יישוב חדש לא דורש פריסה.
set -e
cd "$(dirname "$0")"
SRC=../mitzpe-shai-archive
OUT=.vercel/output
rm -rf "$OUT"
mkdir -p "$OUT/static/site" "$OUT/functions/page.func/html/archive"
cp -r "$SRC"/*.css "$SRC"/*.js "$SRC"/vendor "$OUT/static/site/"
rm "$OUT/static/site/config.js"
mkdir "$OUT/static/site/archive"
cp "$SRC"/archive/viewer.js "$SRC"/archive/viewer.css "$OUT/static/site/archive/"
cp ../nisayon/gazelle.jpg "$OUT/static/site/default.jpg"
cp -r heroes "$OUT/static/site/heroes"
cp central/* "$OUT/static/"
cp routes.json "$OUT/config.json"
cp page/index.cjs page/vc.json "$OUT/functions/page.func/"
mv "$OUT/functions/page.func/vc.json" "$OUT/functions/page.func/.vc-config.json"
cp "$SRC"/index.html "$SRC"/admin.html "$SRC"/privacy.html "$SRC"/accessibility.html "$OUT/functions/page.func/html/"
cp "$SRC"/archive/index.html "$OUT/functions/page.func/html/archive/"
