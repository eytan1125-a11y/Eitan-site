-- ===== דרייב כמחסן (27.12.2026) =====
-- הקבצים בדרייב, והרשימה כאן. שתי הטבלאות סגורות לכולם; רק הפונקציה drive ניגשת אליהן.
create table if not exists public.archive_drive_conn (
  id int primary key default 1 check (id = 1),
  refresh_token text,
  folder_id text,
  sign_key text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  connected_at timestamptz
);
insert into public.archive_drive_conn (id) values (1) on conflict do nothing;

create table if not exists public.archive_drive_files (
  path text primary key check (path like 'inbox/%' and length(path) < 200),
  drive_id text not null,
  size bigint not null,
  type text not null,
  uploaded_by text,
  ready boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.archive_drive_conn enable row level security;
alter table public.archive_drive_files enable row level security;
revoke all on public.archive_drive_conn, public.archive_drive_files from anon, authenticated;
grant select, insert, update on public.archive_drive_conn, public.archive_drive_files to service_role;

-- מה מתוך הרשימה מותר למי שמחובר לראות (אותו כלל של המחסן הישן)
create or replace function public.archive_visible_paths(paths text[]) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p), '{}') from unnest(paths) p where public.archive_file_visible(p);
$$;
revoke execute on function public.archive_visible_paths(text[]) from public, anon;
grant execute on function public.archive_visible_paths(text[]) to authenticated;

create or replace function public.archive_drive_lookup(paths text[])
returns table (path text, drive_id text, type text, size bigint)
language sql stable security definer set search_path = '' as $$
  select f.path, f.drive_id, f.type, f.size from public.archive_drive_files f where f.ready and f.path = any(paths);
$$;
-- קבצים שעדיין רק במחסן הישן
create or replace function public.archive_not_in_drive()
returns table (path text, type text, size bigint)
language sql stable security definer set search_path = '' as $$
  select o.name, coalesce(o.metadata->>'mimetype', 'application/octet-stream'), (o.metadata->>'size')::bigint
  from storage.objects o
  where o.bucket_id = 'archive' and o.name like 'inbox/%' and (o.metadata->>'size')::bigint > 0
    and not exists (select 1 from public.archive_drive_files f where f.path = o.name and f.ready)
  order by o.created_at;
$$;
revoke execute on function public.archive_drive_lookup(text[]), public.archive_not_in_drive() from public, anon, authenticated;
grant execute on function public.archive_drive_lookup(text[]), public.archive_not_in_drive() to service_role;
