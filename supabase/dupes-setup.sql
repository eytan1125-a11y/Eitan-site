-- ===== תמונות כפולות (29.12.2026) =====
-- טביעת אצבע לכל תמונה, של כל האתרים. רק איתן (is_admin) קורא וכותב. מחושבת בדף הניהול, בדפדפן שלו.
create table if not exists public.photo_prints (
  path text primary key check (path like 'inbox/%' and length(path) < 200),
  print text not null check (print ~ '^[0-9a-f]{64}$'),
  w int not null check (w > 0),
  h int not null check (h > 0),
  differs_from text[] not null default '{}', -- איתן אמר שאלה לא כפולות, אז לא שואלים שוב
  created_at timestamptz not null default now()
);
alter table public.photo_prints enable row level security;
revoke all on public.photo_prints from anon, authenticated;
grant select, insert (path, print, w, h), update (differs_from) on public.photo_prints to authenticated;
create policy "admin sees prints" on public.photo_prints for select to authenticated using (public.is_admin());
create policy "admin adds prints" on public.photo_prints for insert to authenticated with check (public.is_admin());
create policy "admin edits prints" on public.photo_prints for update to authenticated using (public.is_admin()) with check (public.is_admin());
