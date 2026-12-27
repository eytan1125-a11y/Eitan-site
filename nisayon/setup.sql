-- אתר "נסיון": טבלאות, דלי והרשאות נפרדים מהארכיון האמיתי, באותו פרויקט Supabase.
-- כל מי שמחובר עם חשבון רואה. רק מנהל (is_admin מהארכיון) מעלה ומשנה.
insert into storage.buckets (id, name, public, file_size_limit)
values ('demo', 'demo', false, 52428800) on conflict (id) do nothing;

create or replace function public.demo_signed_in() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false;
$$;

create or replace function public.demo_whoami() returns json
language sql stable set search_path = '' as $$
  select json_build_object('email', public.my_email(), 'member', public.demo_signed_in(), 'admin', public.is_admin());
$$;

create table public.demo_items (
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
  title text,
  search_text text,
  status text not null default 'approved',
  uploaded_by text default public.my_email(),
  created_at timestamptz not null default now(),
  constraint demo_path_in_inbox check (path like 'inbox/%' and folder like 'inbox/%' and length(path) < 200),
  constraint demo_voice_in_folder check (voice is null or (voice like 'inbox/%' and length(voice) < 200)),
  constraint demo_type_ok check (type in ('image','video','document','chat')),
  constraint demo_status_ok check (status in ('pending','approved','hidden')),
  constraint demo_month_ok check (month is null or month between 1 and 12),
  constraint demo_year_ok check (year is null or year between 1900 and 2100),
  constraint demo_text_len check (coalesce(length(name),0) <= 200 and coalesce(length(note),0) <= 5000
    and coalesce(length(title),0) <= 300 and coalesce(length(search_text),0) <= 3000000)
);
alter table public.demo_items enable row level security;
revoke all on public.demo_items from anon, authenticated;
grant select (id, path, type, date, date_exact, year, month, name, note, voice, title, search_text, status, created_at) on public.demo_items to authenticated;
grant insert (path, folder, type, date, date_exact, year, month, name, note, voice, title, search_text, status) on public.demo_items to authenticated;
grant update (status) on public.demo_items to authenticated;
create policy "demo: signed in see items" on public.demo_items for select to authenticated
  using ((status = 'approved' and public.demo_signed_in()) or public.is_admin());
create policy "demo: admin adds items" on public.demo_items for insert to authenticated
  with check (public.is_admin());
create policy "demo: admin changes status" on public.demo_items for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.demo_search(q text) returns setof text
language sql stable set search_path = '' as $$
  select i.path from public.demo_items i
  where length(trim(q)) > 0 and (
        i.name ilike '%' || trim(q) || '%' or i.note ilike '%' || trim(q) || '%'
     or i.title ilike '%' || trim(q) || '%' or i.search_text ilike '%' || trim(q) || '%'
     or i.year::text = trim(q) or to_char(i.date, 'YYYY') = trim(q));
$$;

create table public.demo_removal_requests (
  id bigint generated always as identity primary key,
  path text not null,
  reason text,
  contact text,
  status text not null default 'new',
  requested_by text default public.my_email(),
  created_at timestamptz not null default now(),
  constraint demo_rr_path check (path like 'inbox/%' and length(path) < 200),
  constraint demo_rr_len check (coalesce(length(reason),0) <= 2000 and coalesce(length(contact),0) <= 200),
  constraint demo_rr_status check (status in ('new','removed','kept'))
);
alter table public.demo_removal_requests enable row level security;
revoke all on public.demo_removal_requests from anon, authenticated;
grant insert (path, reason, contact) on public.demo_removal_requests to authenticated;
grant select, update (status) on public.demo_removal_requests to authenticated;

-- האתר פתוח לכולם, אז לכל חשבון יש עד 20 בקשות, כדי שלא יציפו את המסד
create or replace function public.demo_may_request() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.demo_signed_in()
     and (select count(*) from public.demo_removal_requests r where r.requested_by = public.my_email()) < 20;
$$;
create policy "demo: signed in ask for removal" on public.demo_removal_requests for insert to authenticated
  with check (status = 'new' and public.demo_may_request());
create policy "demo: admin sees removal" on public.demo_removal_requests for select to authenticated using (public.is_admin());
create policy "demo: admin updates removal" on public.demo_removal_requests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.demo_under_cap() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(sum((metadata->>'size')::bigint), 0) < 200 * 1024 * 1024
  from storage.objects where bucket_id = 'demo';
$$;
create or replace function public.demo_file_visible(p text) returns boolean
language sql stable set search_path = '' as $$
  select public.is_admin() or exists (select 1 from public.demo_items i
                 where i.status = 'approved' and (i.path = p or i.voice = p));
$$;
create policy "demo: admin adds files" on storage.objects for insert to authenticated
  with check (bucket_id = 'demo' and (storage.foldername(name))[1] = 'inbox' and public.is_admin() and public.demo_under_cap());
create policy "demo: signed in see files" on storage.objects for select to authenticated
  using (bucket_id = 'demo' and public.demo_signed_in() and public.demo_file_visible(name));

revoke execute on function public.demo_signed_in(), public.demo_whoami(), public.demo_search(text),
  public.demo_may_request(), public.demo_under_cap(), public.demo_file_visible(text) from public, anon;
grant execute on function public.demo_signed_in(), public.demo_whoami(), public.demo_search(text),
  public.demo_may_request(), public.demo_under_cap(), public.demo_file_visible(text) to authenticated;
