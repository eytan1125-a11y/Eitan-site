create function public.t_as(e text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', case when e is null then '' else json_build_object('email', e)::text end, false); end $$;
create function public.t_ok(b boolean, what text) returns void language plpgsql as $$ begin
  if b is not true then raise exception 'FAILED: %', what; end if; end $$;
-- הפקודה חייבת להיכשל
create function public.t_no(q text, what text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then return; end; raise exception 'ALLOWED: %', what; end $$;
create function public.t_rows(q text) returns bigint language plpgsql as $$ declare n bigint; begin execute q; get diagnostics n = row_count; return n; end $$;
insert into public.archive_members values ('boss@x.co', true), ('mitzpe@x.co', false);
insert into public.archive_items (path, folder) values ('inbox/2026-01-01_aa/001.jpg', 'inbox/2026-01-01_aa');

-- איתן פותח שני יישובים ומוסיף אנשים
set role authenticated;
select t_as('boss@x.co');
insert into public.sites (slug, name) values ('alef', 'ארכיון אלף'), ('bet', 'ארכיון בית');
select t_no($q$insert into public.sites (slug, name) values ('Bad__x', 'רע')$q$, 'bad slug');
select t_no($q$insert into public.sites (slug, name) values ('site', 'רע')$q$, 'reserved slug');
select t_ok((site_add_members('alef', 'Ana <Ana@x.co>, ana@x.co')->>'added')::int = 1, 'add member');
select site_add_members('bet', 'ben@x.co');

-- אנה מאלף: מעלה ורואה רק באלף
select t_as('ana@x.co');
select t_ok((site_whoami('alef')->>'member')::boolean and not (site_whoami('alef')->>'admin')::boolean, 'ana in alef');
select t_ok(not (site_whoami('bet')->>'member')::boolean, 'ana not in bet');
select t_ok(not (whoami()->>'member')::boolean, 'ana not in mitzpe');
insert into public.site_items (path, folder, note, voice) values ('inbox/alef__s1/001.jpg', 'inbox/alef__s1', 'סוד', 'inbox/alef__s1/voice.webm');
insert into public.site_items (path, folder, type, status) values ('inbox/alef__s1/chat.json', 'inbox/alef__s1', 'chat', 'pending');
insert into storage.objects (bucket_id, name) values ('sites', 'inbox/alef__s1/001.jpg'), ('sites', 'inbox/alef__s1/voice.webm'), ('sites', 'inbox/alef__s1/info.json');
insert into public.site_removals (path) values ('inbox/alef__s1/001.jpg');
select t_ok((select count(*) from storage.objects) = 2, 'sees photo and voice, not info.json');
select t_ok((select count(*) from public.site_items) = 1, 'pending chat hidden from members');
select t_no($q$insert into public.site_items (path, folder) values ('inbox/bet__s1/001.jpg', 'inbox/bet__s1')$q$, 'item in other site');
select t_no($q$insert into public.site_items (path, folder) values ('inbox/s1/001.jpg', 'inbox/s1')$q$, 'item without site');
select t_no($q$insert into public.site_items (path, folder, voice) values ('inbox/alef__s2/1.jpg', 'inbox/alef__s2', 'inbox/bet__s1/v.webm')$q$, 'voice of other site');
select t_no($q$insert into public.site_items (path, folder, type) values ('inbox/alef__s2/chat.json', 'inbox/alef__s2', 'chat')$q$, 'chat published without approval');
select t_no($q$insert into storage.objects (bucket_id, name) values ('sites', 'inbox/bet__s1/001.jpg')$q$, 'file in other site');
select t_no($q$insert into storage.objects (bucket_id, name) values ('archive', 'inbox/s1/001.jpg')$q$, 'file in mitzpe');
select t_no($q$insert into storage.objects (bucket_id, name) values ('site-heroes', 'a.jpg')$q$, 'hero by member');
select t_no($q$insert into public.site_removals (path) values ('inbox/bet__s1/001.jpg')$q$, 'removal in other site');
select t_no($q$insert into public.sites (slug, name) values ('gimel', 'גימל')$q$, 'member opens site');
select t_no($q$select site_add_members('alef', 'z@x.co')$q$, 'member adds members');
select t_no($q$select sites_overview()$q$, 'member sees overview');
select t_ok(t_rows($q$select 1 from public.sites$q$) + t_rows($q$select 1 from public.site_members$q$) + t_rows($q$select 1 from public.site_removals$q$) = 0, 'member lists nothing');
select t_ok(t_rows($q$update public.site_items set status = 'hidden'$q$) = 0, 'member cannot hide');
select t_ok(t_rows($q$delete from public.site_members$q$) = 0, 'member cannot remove members');
select t_ok(t_rows($q$update public.sites set hero = 'a.jpg' where slug = 'alef'$q$) = 0, 'member cannot change hero');

-- בן מבית: לא רואה כלום מאלף, גם אם יש לו את הנתיב
select t_as('ben@x.co');
select t_ok((select count(*) from public.site_items) = 0 and (select count(*) from storage.objects) = 0, 'ben sees nothing');
select t_ok((select count(*) from site_search('alef', 'סוד')) = 0, 'ben searches alef');
select t_ok(cardinality(archive_visible_paths(array['inbox/alef__s1/001.jpg', 'inbox/2026-01-01_aa/001.jpg'])) = 0, 'ben drive paths');

-- מצפה שי ממשיך כרגיל, ובלי גישה ליישובים
select t_as('mitzpe@x.co');
select t_ok((select count(*) from public.archive_items) = 1 and (select count(*) from public.site_items) = 0, 'mitzpe items');
select t_ok(archive_visible_paths(array['inbox/alef__s1/001.jpg', 'inbox/2026-01-01_aa/001.jpg']) = array['inbox/2026-01-01_aa/001.jpg'], 'mitzpe drive paths');
insert into storage.objects (bucket_id, name) values ('archive', 'inbox/alef__zz/001.jpg');

select t_as('ana@x.co');
select t_ok((select array_agg(p) from site_search('alef', 'סוד') p) = array['inbox/alef__s1/001.jpg'], 'ana searches');
select t_ok(archive_visible_paths(array['inbox/alef__s1/001.jpg', 'inbox/alef__s1/info.json', 'inbox/2026-01-01_aa/001.jpg']) = array['inbox/alef__s1/001.jpg'], 'ana drive paths');

-- איתן רואה הכול, והדף המרכזי סופר נכון
select t_as('boss@x.co');
select t_ok((select count(*) from public.site_items) = 2, 'boss sees pending');
select t_ok((select e->>'items' = '1' and e->>'waiting' = '2' and e->>'people' = '1' from json_array_elements(sites_overview()) e where e->>'slug' = 'alef'), 'overview alef');
select t_ok((select e->>'items' = '1' and e->>'people' = '2' from json_array_elements(sites_overview()) e where e->>'slug' = 'mitzpe-shai'), 'overview mitzpe');
select t_ok(t_rows($q$update public.site_items set status = 'hidden' where path = 'inbox/alef__s1/001.jpg'$q$) = 1, 'boss hides');
insert into storage.objects (bucket_id, name) values ('site-heroes', 'mitzpe-shai-1.jpg');
select t_ok(t_rows($q$update public.sites set hero = 'mitzpe-shai-1.jpg' where slug in ('alef', 'mitzpe-shai') returning hero$q$) = 2, 'boss changes hero');
select t_ok(t_rows($q$delete from public.site_members where email = 'ben@x.co' and site = 'bet'$q$) = 1, 'boss removes ben');
insert into public.photo_prints (path, print, w, h) values ('inbox/alef__s1/001.jpg', repeat('0f', 32), 10, 10);
select t_ok(t_rows($q$update public.photo_prints set differs_from = '{x}'$q$) = 1, 'boss marks different');
select t_as('ana@x.co');
select t_ok((select count(*) from storage.objects) = 0, 'hidden photo is closed');
insert into public.problem_reports (code, site, report) values ('A1', 'alef', 'x');
select t_no($q$insert into public.problem_reports (code, site, report) values ('A1', 'bet', 'x')$q$, 'report for another site');
select t_no($q$insert into public.problem_reports (code, site, report) values ('A1', 'mitzpe-shai', 'x')$q$, 'report for mitzpe');
select t_ok(t_rows('select 1 from public.problem_reports') = 0, 'member sees no reports');
select t_as('boss@x.co');
select t_ok(t_rows('select 1 from public.problem_reports') = 1, 'boss sees reports');
select t_as('ana@x.co');
select t_ok(t_rows($q$select 1 from public.photo_prints$q$) + t_rows($q$update public.photo_prints set differs_from = '{}'$q$) = 0, 'member sees no prints');
select t_no($q$insert into public.photo_prints (path, print, w, h) values ('inbox/alef__s1/2.jpg', repeat('0f', 32), 1, 1)$q$, 'member adds print');

-- בלי כניסה: רק שם ותמונה, למי שיודע את הקישור
reset role; set role anon; select t_as(null);
select t_ok(site_public('alef')->>'name' = 'ארכיון אלף' and site_public('nope') is null, 'public name');
select t_no('select 1 from public.sites', 'anon sites');
select t_no('select 1 from public.photo_prints', 'anon prints');
select t_no('select 1 from public.problem_reports', 'anon reports');
select t_no($q$insert into public.problem_reports (code, site, report) values ('A1', 'alef', 'x')$q$, 'anon adds report');
select t_no('select 1 from public.site_items', 'anon items');
select t_no($q$select site_whoami('alef')$q$, 'anon whoami');

reset role; set role service_role;
select t_ok((select array_agg(path order by path) from archive_not_in_drive()) = array['inbox/alef__s1/001.jpg','inbox/alef__s1/info.json','inbox/alef__s1/voice.webm'], 'waiting for drive');
select name, drive_folder_id from public.sites; update public.sites set drive_folder_id = 'x' where slug = 'alef';
