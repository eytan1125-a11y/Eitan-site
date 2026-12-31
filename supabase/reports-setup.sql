-- ===== דיווחי תקלות (31.12.2026) =====
-- כשהעלאה נתקעת הדף שומר כאן מה נתקע, בלי שמות קבצים. מי שמורשה באתר יכול רק להוסיף, ורק איתן (is_admin) קורא.
create table if not exists public.problem_reports (
  id bigint generated always as identity primary key,
  code text not null check (code ~ '^[A-Z0-9]{1,8}$'),
  site text not null check (length(site) <= 40),
  report text not null check (length(report) <= 4000),
  created_at timestamptz not null default now()
);
alter table public.problem_reports enable row level security;
revoke all on public.problem_reports from anon, authenticated;
grant select, insert (code, site, report) on public.problem_reports to authenticated;
create policy "members report problems" on public.problem_reports for insert to authenticated
  with check (public.is_site_member(site) or (site = 'mitzpe-shai' and public.is_member()));
create policy "admin sees reports" on public.problem_reports for select to authenticated using (public.is_admin());
