-- The owner's Users page: the same numbers as the Sheet's Users tab. No weights, health answers or messages
create or replace function public.fb_users() returns jsonb language sql stable security definer set search_path = '' as $$
  with nm as (select id pid, name n from fb.people union all select person_id, display_name from fb.group_members union all select person_id, name from fb.workouts),
  act as (select id pid, updated at from fb.people union all select person_id, updated from fb.accounts union all select person_id, updated from fb.group_members union all select person_id, updated from fb.days
    union all select person_id, updated from fb.workouts union all select person_id, updated from fb.chat),
  u as (select pid, min(at) first, max(at) last from act where pid <> '' and at is not null group by pid),
  mon as (select to_char(date_trunc('week', now()), 'YYYY-MM-DD') d)
  select jsonb_build_object('groups', (select count(*) from fb.groups), 'people', coalesce(jsonb_agg(jsonb_build_object(
    'name', coalesce((select n from nm where nm.pid = u.pid and n <> '' group by n order by count(*) desc limit 1), '(no name yet)'),
    'groups', (select coalesce(string_agg(distinct g.name, ', '), '') from fb.group_members m join fb.groups g on g.id = m.group_id where m.person_id = u.pid and m.active = 'yes'),
    'first', u.first, 'last', u.last, 'week', (select count(distinct date) from fb.days d, mon where d.person_id = u.pid and d.date >= mon.d and (d.workout = 'yes' or d.activity <> '')),
    'workouts', (select count(*) from fb.workouts w where w.person_id = u.pid), 'signin', exists (select from fb.accounts a where a.person_id = u.pid)) order by u.last desc), '[]')) from u;
$$;

-- Copying the Google Sheet across. Works only while props.import_until (milliseconds) is in the future
create or replace function public.fb_import_key() returns text language sql stable security definer set search_path = '' as $$
  select k.value from fb.props k, fb.props t where k.key = 'import_key' and t.key = 'import_until' and t.value::numeric > extract(epoch from now()) * 1000 and length(k.value) >= 32;
$$;
create or replace function public.fb_import(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; cols text; vals text; n bigint; res jsonb := '{}'; k text; v text; sid uuid;
begin
  if public.fb_import_key() is null then raise exception 'import is closed'; end if;
  if p ? 'start' then -- an import always starts from empty
    for t in select tablename from pg_catalog.pg_tables where schemaname = 'fb' and tablename <> 'props' loop execute format('truncate fb.%I restart identity', t); end loop;
  end if;
  if p ? 'table' then
    t := p->>'table';
    if not exists (select from pg_catalog.pg_tables where schemaname = 'fb' and tablename = t and t not in ('props', 'blobs')) then raise exception 'unknown table %', t; end if;
    -- like the Sheet, the first row with an id counts; the order of the rows is kept
    select string_agg(format('%I', c), ', '), string_agg(format('r.%I', c), ', ') into cols, vals from jsonb_object_keys(p->'rows'->0) c where c not in ('seq', 'rev');
    execute format('insert into fb.%1$I (%2$s) select %3$s from jsonb_array_elements($1) with ordinality e(j, i), lateral jsonb_populate_record(null::fb.%1$I, e.j) r where r.id <> '''' order by e.i on conflict (id) do nothing', t, cols, vals) using p->'rows';
  end if;
  if p ? 'blob' then -- long ones arrive in parts
    insert into fb.blobs (key, body) values (p->'blob'->>'key', convert_to(p->'blob'->>'text', 'UTF8')) on conflict (key) do update set body = fb.blobs.body || excluded.body;
  end if;
  if p ? 'secrets' then -- PINs and notifications only keep working with the keys they were made with
    for k, v in select * from jsonb_each_text(p->'secrets') loop
      if k not in ('PEPPER', 'PUSH_PUBLIC', 'PUSH_PRIVATE') or v = '' then continue; end if;
      select id into sid from vault.secrets where name = 'fb_' || k;
      if sid is null then perform vault.create_secret(v, 'fb_' || k); else perform vault.update_secret(sid, v); end if;
    end loop;
  end if;
  if p ? 'finish' then
    -- photos and clips to their compact form, as fb_save stores them
    update fb.blobs b set prefix = split_part(x.t, ',', 1) || ',', body = decode(split_part(x.t, ',', 2), 'base64') from (select key, convert_from(body, 'UTF8') t from fb.blobs where prefix is null) x where b.key = x.key and x.t ~ '^data:[^,]*;base64,';
    update fb.blobs set prefix = '', body = decode(convert_from(body, 'UTF8'), 'base64') where prefix is null and key ~ '^(photo|recipe):';
    delete from fb.props where key in ('import_key', 'import_until');
  end if;
  for t in select tablename from pg_catalog.pg_tables where schemaname = 'fb' and tablename <> 'props' loop execute format('select count(*) from fb.%I', t) into n; res := res || jsonb_build_object(t, n); end loop;
  return jsonb_build_object('ok', true, 'counts', res);
end $$;
revoke all on function public.fb_users(), public.fb_import_key(), public.fb_import(jsonb) from public;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then revoke all on function public.fb_users(), public.fb_import_key(), public.fb_import(jsonb) from anon, authenticated; end if;
  if exists (select from pg_roles where rolname = 'service_role') then grant execute on function public.fb_users(), public.fb_import_key(), public.fb_import(jsonb) to service_role; end if;
end $$;
