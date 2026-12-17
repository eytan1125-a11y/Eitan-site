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
