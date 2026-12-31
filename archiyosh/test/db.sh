#!/bin/sh
# מריץ את קובצי ה-SQL על Postgres זמני ובודק שיישוב אחד לא רואה ולא נוגע ביישוב אחר.
set -e
cd "$(dirname "$0")/../.."
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
T=$(mktemp -d); chmod 777 "$T"
RUN=""; [ "$(id -u)" = 0 ] && RUN="runuser -u postgres --"
trap '$RUN "$BIN/pg_ctl" -D "$T/d" -m immediate stop >/dev/null 2>&1; rm -rf "$T"' EXIT
$RUN "$BIN/initdb" -D "$T/d" -U postgres -A trust >/dev/null
$RUN "$BIN/pg_ctl" -D "$T/d" -o "-k $T -c listen_addresses=''" -l "$T/log" -w start >/dev/null
cat archiyosh/test/stub.sql mitzpe-shai-archive/supabase-setup.sql nisayon/setup.sql supabase/drive-setup.sql supabase/sites-setup.sql supabase/dupes-setup.sql supabase/reports-setup.sql archiyosh/test/check.sql |
  psql -h "$T" -U postgres -v ON_ERROR_STOP=1 -q -o /dev/null
echo "db ok"
