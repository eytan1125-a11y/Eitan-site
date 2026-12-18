-- להריץ פעם אחת ב-Supabase: SQL Editor → New query → Run.
-- יוצר "מחסן" פרטי בשם archive. אנשים מבחוץ יכולים רק להוסיף קבצים לתיקיית inbox,
-- לא לראות, לא לשנות ולא למחוק. רק איתן (מתוך לוח הבקרה של Supabase) רואה הכל.
insert into storage.buckets (id, name, public, file_size_limit)
values ('archive', 'archive', false, 52428800)
on conflict (id) do nothing;

create policy "visitors can only add to inbox"
on storage.objects for insert to anon
with check (bucket_id = 'archive' and (storage.foldername(name))[1] = 'inbox');

-- תקרה: כשבמחסן כבר יש בערך 200MB, הוא מפסיק לקבל קבצים חדשים (מתוך ה-1GB החינמי).
-- כדי להגדיל, משנים את המספר 200 ומריצים שוב רק את החלק הזה.
create or replace function public.archive_under_cap() returns boolean
language sql security definer set search_path = '' as $$
  select coalesce(sum((metadata->>'size')::bigint), 0) < 200 * 1024 * 1024
  from storage.objects where bucket_id = 'archive';
$$;

drop policy if exists "visitors can only add to inbox" on storage.objects;
create policy "visitors can only add to inbox"
on storage.objects for insert to anon
with check (bucket_id = 'archive' and (storage.foldername(name))[1] = 'inbox' and public.archive_under_cap());

-- ===== רשימת הפריטים והצפייה (נוסף כשחיברנו את Supabase, 17.12.2026) =====
-- כל קובץ שעולה נרשם בטבלה archive_items ומופיע בארכיון מיד (החלטה של איתן, 17.12.2026).
-- להסתיר פריט: update public.archive_items set status = 'hidden' where path = '...';
create table if not exists public.archive_items (
  id bigint generated always as identity primary key,
  path text not null unique,
  folder text not null,
  type text not null default 'image',
  date date,
  date_exact boolean not null default false,
  year int,
  month int,
  name text,
  note text,
  voice text,
  status text not null default 'approved',
  created_at timestamptz not null default now(),
  constraint path_in_inbox check (path like 'inbox/%' and folder like 'inbox/%' and length(path) < 200),
  constraint voice_in_folder check (voice is null or (voice like 'inbox/%' and length(voice) < 200)),
  constraint type_ok check (type in ('image','video')),
  constraint status_ok check (status in ('pending','approved','hidden')),
  constraint month_ok check (month is null or month between 1 and 12),
  constraint year_ok check (year is null or year between 1990 and 2100),
  constraint text_len check (coalesce(length(name),0) <= 200 and coalesce(length(note),0) <= 5000)
);
alter table public.archive_items enable row level security;
grant insert on public.archive_items to anon;
grant select (id, path, type, date, date_exact, year, month, name, note, voice, created_at) on public.archive_items to anon;
drop policy if exists "visitors add pending items" on public.archive_items;
create policy "visitors add pending items" on public.archive_items
  for insert to anon with check (status = 'approved');  -- השם נשאר מהגרסה הראשונה
drop policy if exists "everyone sees approved items" on public.archive_items;
create policy "everyone sees approved items" on public.archive_items
  for select to anon using (status = 'approved');

-- מבחוץ אפשר לפתוח (בקישור זמני) רק קבצים של פריטים מאושרים
create or replace function public.archive_file_is_public(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.archive_items i
                 where i.status = 'approved' and (i.path = p or i.voice = p));
$$;
drop policy if exists "visitors see approved files" on storage.objects;
create policy "visitors see approved files" on storage.objects
  for select to anon using (bucket_id = 'archive' and public.archive_file_is_public(name));

-- ===== בקשות הסרה (17.12.2026) =====
-- מבחוץ אפשר רק לשלוח בקשה. רק איתן רואה ומחליט. להסיר: status = 'hidden' ב-archive_items.
create table if not exists public.removal_requests (
  id bigint generated always as identity primary key,
  path text not null,
  reason text,
  contact text,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  constraint rr_path check (path like 'inbox/%' and length(path) < 200),
  constraint rr_len check (coalesce(length(reason),0) <= 2000 and coalesce(length(contact),0) <= 200),
  constraint rr_status check (status in ('new','removed','kept'))
);
alter table public.removal_requests enable row level security;
grant insert (path, reason, contact) on public.removal_requests to anon;
drop policy if exists "visitors can ask for removal" on public.removal_requests;
create policy "visitors can ask for removal" on public.removal_requests
  for insert to anon with check (status = 'new');

-- ===== כניסה, רשימת מורשים, מסמכים, צ'אטים וחיפוש (18.12.2026) =====
-- רק מי שהמייל שלו ברשימה archive_members רואה את הארכיון ומעלה אליו. איתן (is_admin) מנהל את הרשימה.
create table if not exists public.archive_members (
  email text primary key,
  is_admin boolean not null default false,
  added_at timestamptz not null default now(),
  constraint member_email check (email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) < 200)
);
alter table public.archive_members enable row level security;

create or replace function public.my_email() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt()->>'email', ''));
$$;
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
     and exists (select 1 from public.archive_members m where m.email = public.my_email());
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
     and exists (select 1 from public.archive_members m where m.email = public.my_email() and m.is_admin);
$$;
revoke execute on function public.is_member(), public.is_admin() from anon;

grant select, delete on public.archive_members to authenticated;
drop policy if exists "admin manages members" on public.archive_members;
create policy "admin manages members" on public.archive_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- הוספה של הרבה כתובות בבת אחת: מוציאים מהטקסט כל מה שנראה כמו מייל
create or replace function public.add_members(pasted text) returns json
language plpgsql security definer set search_path = '' as $$
declare found text[]; added int;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select coalesce(array_agg(distinct lower(m[1])), '{}') into found
    from regexp_matches(coalesce(pasted, ''), '([A-Za-z0-9._%+''-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})', 'g') as m;
  insert into public.archive_members (email) select unnest(found) on conflict do nothing;
  get diagnostics added = row_count;
  return json_build_object('found', coalesce(array_length(found, 1), 0), 'added', added);
end $$;
revoke execute on function public.add_members(text) from anon, public;
grant execute on function public.add_members(text) to authenticated;

-- מה אני: האם ברשימה והאם מנהל (לדפים)
create or replace function public.whoami() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('email', public.my_email(), 'member', public.is_member(), 'admin', public.is_admin());
$$;
grant execute on function public.whoami() to authenticated;

-- פריטים: מסמכים וצ'אטים, מי העלה, וטקסט לחיפוש
alter table public.archive_items add column if not exists uploaded_by text default public.my_email();
alter table public.archive_items add column if not exists title text;
alter table public.archive_items add column if not exists search_text text;
alter table public.archive_items drop constraint if exists type_ok;
alter table public.archive_items add constraint type_ok check (type in ('image','video','document','chat'));
alter table public.archive_items add constraint more_len check (coalesce(length(title),0) <= 300 and coalesce(length(search_text),0) <= 3000000);

grant select (id, path, type, date, date_exact, year, month, name, note, voice, title, status, created_at) on public.archive_items to authenticated;
grant insert (path, folder, type, date, date_exact, year, month, name, note, voice, title, search_text, status) on public.archive_items to authenticated;
grant update (status) on public.archive_items to authenticated;

drop policy if exists "members see items" on public.archive_items;
create policy "members see items" on public.archive_items for select to authenticated
  using (public.is_member() and (status = 'approved' or public.is_admin()));
-- תמונות, סרטונים ומסמכים מופיעים מיד. צ'אט נכנס כממתין עד שאיתן מאשר.
drop policy if exists "members add items" on public.archive_items;
create policy "members add items" on public.archive_items for insert to authenticated
  with check (public.is_member() and status = case when type = 'chat' then 'pending' else 'approved' end);
drop policy if exists "admin changes status" on public.archive_items;
create policy "admin changes status" on public.archive_items for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- חיפוש: בשם, בתיאור, בכותרת, בטקסט של צ'אטים ובשנה. רץ עם ההרשאות של מי שמחפש.
create or replace function public.search_archive(q text) returns setof text
language sql stable set search_path = '' as $$
  select i.path from public.archive_items i
  where length(trim(q)) > 0 and (
        i.name ilike '%' || trim(q) || '%' or i.note ilike '%' || trim(q) || '%'
     or i.title ilike '%' || trim(q) || '%' or i.search_text ilike '%' || trim(q) || '%'
     or i.year::text = trim(q) or to_char(i.date, 'YYYY') = trim(q));
$$;
grant execute on function public.search_archive(text) to authenticated;

-- בקשות הסרה: מחוברים שולחים, איתן רואה ומטפל
alter table public.removal_requests add column if not exists requested_by text default public.my_email();
grant insert (path, reason, contact) on public.removal_requests to authenticated;
grant select, update (status) on public.removal_requests to authenticated;
drop policy if exists "members ask for removal" on public.removal_requests;
create policy "members ask for removal" on public.removal_requests for insert to authenticated
  with check (public.is_member() and status = 'new');
drop policy if exists "admin handles removal" on public.removal_requests;
create policy "admin handles removal" on public.removal_requests for select to authenticated using (public.is_admin());
drop policy if exists "admin updates removal" on public.removal_requests;
create policy "admin updates removal" on public.removal_requests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- קבצים: מחוברים מהרשימה מעלים ל-inbox (עד התקרה) ופותחים קבצים של פריטים מאושרים. איתן פותח הכל.
create or replace function public.archive_file_visible(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_member() and (public.is_admin() or exists (select 1 from public.archive_items i
                 where i.status = 'approved' and (i.path = p or i.voice = p)));
$$;
drop policy if exists "members add files" on storage.objects;
create policy "members add files" on storage.objects for insert to authenticated
  with check (bucket_id = 'archive' and (storage.foldername(name))[1] = 'inbox' and public.is_member() and public.archive_under_cap());
drop policy if exists "members see files" on storage.objects;
create policy "members see files" on storage.objects for select to authenticated
  using (bucket_id = 'archive' and public.archive_file_visible(name));

-- ===== נעילה: מריצים רק אחרי שהכניסה עובדת (איתן נכנס ורואה את הארכיון) =====
-- מבטל את הגישה בלי כניסה. בלי DROP: ההרשאות הישנות נשארות אבל לא מתאימות לאף אחד.
-- revoke all on public.archive_items, public.removal_requests from anon;
-- alter policy "visitors add pending items" on public.archive_items to anon with check (false);
-- alter policy "everyone sees approved items" on public.archive_items to anon using (false);
-- alter policy "visitors can ask for removal" on public.removal_requests to anon with check (false);
-- alter policy "visitors can only add to inbox" on storage.objects to anon with check (false);
-- alter policy "visitors see approved files" on storage.objects to anon using (false);
