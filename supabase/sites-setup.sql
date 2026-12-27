-- ===== אתר לכל יישוב (27.12.2026) =====
-- טבלאות משותפות לכל היישובים החדשים. מצפה שי ו"נסיון" נשארים בטבלאות שלהם, ורק רשומים כאן כדי להופיע בדף המרכזי.
-- כל קובץ של יישוב נשמר בנתיב inbox/<יישוב>__<תאריך>_<מזהה>/..., והיישוב נגזר תמיד מהנתיב ולא ממה שהדפדפן אומר.
create or replace function public.site_of(p text) returns text
language sql immutable set search_path = '' as $$
  select substring(p from '^inbox/([a-z][a-z0-9-]{1,30})__');
$$;

create table public.sites (
  slug text primary key,
  name text not null,
  url text,              -- רק לאתר שיושב בכתובת אחרת (מצפה שי, נסיון)
  hero text,             -- קובץ בדלי site-heroes, או כתובת מלאה
  drive_folder_id text,
  created_at timestamptz not null default now(),
  constraint site_slug check (slug ~ '^[a-z][a-z0-9-]{1,30}$' and slug not in ('site', 'page', 'api', 'admin', 'archive')),
  constraint site_name check (length(trim(name)) between 2 and 80),
  constraint site_url check (url ~ '^https://[^[:space:]"<>]+$'),
  constraint site_hero check (hero ~ '^([a-z0-9-]+\.jpg|https://[^[:space:]"<>]+)$')
);
create table public.site_members (
  site text not null references public.sites (slug),
  email text not null,
  added_at timestamptz not null default now(),
  primary key (site, email),
  constraint site_member_email check (email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) < 200)
);
create table public.site_items (
  id bigint generated always as identity primary key,
  path text not null unique,
  site text not null generated always as (public.site_of(path)) stored references public.sites (slug),
  folder text not null,
  type text not null default 'image',
  date date,
  date_exact boolean not null default false,
  year int,
  month int,
  name text,
  note text,
  voice text,
  title text,
  search_text text,
  status text not null default 'approved',
  uploaded_by text default public.my_email(),
  created_at timestamptz not null default now(),
  constraint site_paths_match check (length(path) < 200 and starts_with(path, folder || '/')
    and (voice is null or (length(voice) < 200 and starts_with(voice, folder || '/')))),
  constraint site_type_ok check (type in ('image','video','document','chat')),
  constraint site_status_ok check (status in ('pending','approved','hidden')),
  constraint site_month_ok check (month is null or month between 1 and 12),
  constraint site_year_ok check (year is null or year between 1900 and 2100),
  constraint site_text_len check (coalesce(length(name),0) <= 200 and coalesce(length(note),0) <= 5000
    and coalesce(length(title),0) <= 300 and coalesce(length(search_text),0) <= 3000000)
);
create index site_items_site on public.site_items (site, date);
create table public.site_removals (
  id bigint generated always as identity primary key,
  path text not null,
  site text not null generated always as (public.site_of(path)) stored references public.sites (slug),
  reason text,
  contact text,
  status text not null default 'new',
  requested_by text default public.my_email(),
  created_at timestamptz not null default now(),
  constraint site_rr_len check (length(path) < 200 and coalesce(length(reason),0) <= 2000 and coalesce(length(contact),0) <= 200),
  constraint site_rr_status check (status in ('new','removed','kept'))
);

alter table public.sites enable row level security;
alter table public.site_members enable row level security;
alter table public.site_items enable row level security;
alter table public.site_removals enable row level security;
revoke all on public.sites, public.site_members, public.site_items, public.site_removals from anon, authenticated;
grant select, insert, update on public.sites, public.site_members, public.site_items, public.site_removals to service_role;

-- ---------- מי רואה מה ----------
create or replace function public.is_site_member(p_site text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_site is not null and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
     and (public.is_admin() or exists (select 1 from public.site_members m where m.site = p_site and m.email = public.my_email()));
$$;
create or replace function public.site_whoami(p_site text) returns json
language sql stable set search_path = '' as $$
  select json_build_object('email', public.my_email(), 'member', public.is_site_member(p_site), 'admin', public.is_admin());
$$;

grant select (slug, name, url, hero, created_at), insert (slug, name, hero), update (name, hero) on public.sites to authenticated;
create policy "admin sees sites" on public.sites for select to authenticated using (public.is_admin());
create policy "admin adds sites" on public.sites for insert to authenticated with check (public.is_admin());
create policy "admin edits sites" on public.sites for update to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, delete on public.site_members to authenticated;
create policy "admin sees site members" on public.site_members for select to authenticated using (public.is_admin());
create policy "admin removes site members" on public.site_members for delete to authenticated using (public.is_admin());

grant select (id, path, site, type, date, date_exact, year, month, name, note, voice, title, search_text, status, created_at) on public.site_items to authenticated;
grant insert (path, folder, type, date, date_exact, year, month, name, note, voice, title, search_text, status) on public.site_items to authenticated;
grant update (status) on public.site_items to authenticated;
create policy "site members see items" on public.site_items for select to authenticated
  using (public.is_site_member(site) and (status = 'approved' or public.is_admin()));
create policy "site members add items" on public.site_items for insert to authenticated
  with check (public.is_site_member(public.site_of(path)) and status = case when type = 'chat' then 'pending' else 'approved' end);
create policy "admin changes site items" on public.site_items for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant insert (path, reason, contact) on public.site_removals to authenticated;
grant select, update (status) on public.site_removals to authenticated;
create policy "site members ask for removal" on public.site_removals for insert to authenticated
  with check (public.is_site_member(public.site_of(path)) and status = 'new');
create policy "admin sees site removals" on public.site_removals for select to authenticated using (public.is_admin());
create policy "admin updates site removals" on public.site_removals for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.site_add_members(p_site text, pasted text) returns json
language plpgsql security definer set search_path = '' as $$
declare found text[]; added int;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select coalesce(array_agg(distinct lower(m[1])), '{}') into found
    from regexp_matches(coalesce(pasted, ''), '([A-Za-z0-9._%+''-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})', 'g') as m;
  insert into public.site_members (site, email) select p_site, unnest(found) on conflict do nothing;
  get diagnostics added = row_count;
  return json_build_object('found', coalesce(array_length(found, 1), 0), 'added', added);
end $$;

create or replace function public.site_search(p_site text, q text) returns setof text
language sql stable set search_path = '' as $$
  select i.path from public.site_items i
  where i.site = p_site and length(trim(q)) > 0 and (
        i.name ilike '%' || trim(q) || '%' or i.note ilike '%' || trim(q) || '%'
     or i.title ilike '%' || trim(q) || '%' or i.search_text ilike '%' || trim(q) || '%'
     or i.year::text = trim(q) or to_char(i.date, 'YYYY') = trim(q));
$$;

-- לתצוגה המקדימה בוואטסאפ ולמסך הכניסה: רק שם ותמונה, ורק למי שיש לו את הקישור
create or replace function public.site_public(p_site text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('slug', s.slug, 'name', s.name, 'url', s.url, 'hero', s.hero) from public.sites s where s.slug = p_site;
$$;

-- הדף המרכזי: כל הפרויקטים, כולל מצפה שי ונסיון
create or replace function public.sites_overview() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return (
    with items as (
      select 'mitzpe-shai' as site, type, status, created_at from public.archive_items
      union all select 'nisayon', type, status, created_at from public.demo_items
      union all select site, type, status, created_at from public.site_items
    ), asks as (
      select 'mitzpe-shai' as site, status from public.removal_requests
      union all select 'nisayon', status from public.demo_removal_requests
      union all select site, status from public.site_removals
    ), people as (
      select 'mitzpe-shai' as site from public.archive_members union all select site from public.site_members
    )
    select coalesce(json_agg(json_build_object(
      'slug', s.slug, 'name', s.name, 'url', s.url, 'hero', s.hero,
      'items', (select count(*) from items i where i.site = s.slug and i.status = 'approved'),
      'last', (select max(i.created_at) from items i where i.site = s.slug and i.status = 'approved'),
      'waiting', (select count(*) from items i where i.site = s.slug and i.status = 'pending')
               + (select count(*) from asks a where a.site = s.slug and a.status = 'new'),
      'people', (select count(*) from people p where p.site = s.slug)
    ) order by s.created_at, s.slug), '[]'::json) from public.sites s);
end $$;

-- ---------- קבצים ----------
insert into storage.buckets (id, name, public, file_size_limit) values ('sites', 'sites', false, 52428800) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('site-heroes', 'site-heroes', true, 3145728, '{image/jpeg}') on conflict (id) do nothing;

create or replace function public.sites_under_cap() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(sum((metadata->>'size')::bigint), 0) < 400 * 1024 * 1024 from storage.objects where bucket_id = 'sites';
$$;
create or replace function public.site_file_visible(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_site_member(public.site_of(p)) and (public.is_admin() or exists (select 1 from public.site_items i
    where i.site = public.site_of(p) and i.status = 'approved' and (i.path = p or i.voice = p)));
$$;
create policy "site members add files" on storage.objects for insert to authenticated
  with check (bucket_id = 'sites' and public.is_site_member(public.site_of(name)) and public.sites_under_cap());
create policy "site members see files" on storage.objects for select to authenticated
  using (bucket_id = 'sites' and public.site_file_visible(name));
create policy "admin adds site heroes" on storage.objects for insert to authenticated
  with check (bucket_id = 'site-heroes' and public.is_admin());

-- ---------- דרייב: אותו חיבור לכל היישובים ----------
create or replace function public.archive_visible_paths(paths text[]) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p), '{}') from unnest(paths) p
  where case when public.site_of(p) is null then public.archive_file_visible(p) else public.site_file_visible(p) end;
$$;
create or replace function public.archive_not_in_drive()
returns table (path text, type text, size bigint)
language sql stable security definer set search_path = '' as $$
  select o.name, coalesce(o.metadata->>'mimetype', 'application/octet-stream'), (o.metadata->>'size')::bigint
  from storage.objects o
  where o.bucket_id = case when public.site_of(o.name) is null then 'archive' else 'sites' end
    and o.name like 'inbox/%' and (o.metadata->>'size')::bigint > 0
    and not exists (select 1 from public.archive_drive_files f where f.path = o.name and f.ready)
  order by o.created_at;
$$;

revoke execute on function public.is_site_member(text), public.site_whoami(text), public.site_add_members(text, text),
  public.site_search(text, text), public.site_public(text), public.sites_overview(), public.sites_under_cap(), public.site_file_visible(text)
  from public, anon;
grant execute on function public.is_site_member(text), public.site_whoami(text), public.site_add_members(text, text),
  public.site_search(text, text), public.site_public(text), public.sites_overview(), public.sites_under_cap(), public.site_file_visible(text)
  to authenticated;
grant execute on function public.site_public(text) to anon;

insert into public.sites (slug, name, url, hero, created_at) values
  ('mitzpe-shai', 'ארכיון מצפה שי', 'https://mitzpe-shai-archive.vercel.app', 'https://mitzpe-shai-archive.vercel.app/hill.jpg', '2026-12-17'),
  ('nisayon', 'נסיון', 'https://nisayon-eitan.vercel.app', 'https://mitzpe-shai-archive-nisayon-eytan5.vercel.app/gazelle.jpg', '2026-12-25');
