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
