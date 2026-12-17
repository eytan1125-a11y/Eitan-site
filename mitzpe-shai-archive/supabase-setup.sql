-- להריץ פעם אחת ב-Supabase: SQL Editor → New query → Run.
-- יוצר "מחסן" פרטי בשם archive. אנשים מבחוץ יכולים רק להוסיף קבצים לתיקיית inbox,
-- לא לראות, לא לשנות ולא למחוק. רק איתן (מתוך לוח הבקרה של Supabase) רואה הכל.
insert into storage.buckets (id, name, public, file_size_limit)
values ('archive', 'archive', false, 52428800)
on conflict (id) do nothing;

create policy "visitors can only add to inbox"
on storage.objects for insert to anon
with check (bucket_id = 'archive' and (storage.foldername(name))[1] = 'inbox');
