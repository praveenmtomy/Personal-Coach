-- The move from the Google Sheet to here, and back (the menu in backend/google-sheet-sync.gs).
-- props: moving = milliseconds when a copy started (timers wait), stopped = '1' after moving back (nobody can use this copy). EXPORT in the vault lets the Sheet fetch its nightly copy.
create or replace function public.fb_secrets() returns jsonb language sql security definer set search_path = '' as $$
  select coalesce((select jsonb_object_agg(substr(name, 4), decrypted_secret) from vault.decrypted_secrets where name like 'fb\_%'), '{}')
    || coalesce((select jsonb_object_agg(upper(key), value) from fb.props where key in ('moving', 'stopped')), '{}');
$$;
create or replace function public.fb_import(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; cols text; vals text; n bigint; res jsonb := '{}'; k text; v text; sid uuid;
begin
  if public.fb_import_key() is null then raise exception 'import is closed'; end if;
  if p ? 'start' then -- an import always starts from empty
    for t in select tablename from pg_catalog.pg_tables where schemaname = 'fb' and tablename <> 'props' loop execute format('truncate fb.%I restart identity', t); end loop;
    insert into fb.props values ('moving', (extract(epoch from clock_timestamp()) * 1000)::bigint::text) on conflict (key) do update set value = excluded.value;
  end if;
  if p ? 'table' then
    t := p->>'table';
    if not exists (select from pg_catalog.pg_tables where schemaname = 'fb' and tablename = t and t not in ('props', 'blobs')) then raise exception 'unknown table %', t; end if;
    -- like the Sheet, the first row with an id counts; the order of the rows is kept
    select string_agg(format('%I', c), ', '), string_agg(format('r.%I', c), ', ') into cols, vals from jsonb_object_keys(p->'rows'->0) c where c not in ('seq', 'rev');
    execute format('insert into fb.%1$I (%2$s) select %3$s from jsonb_array_elements($1) with ordinality e(j, i), lateral jsonb_populate_record(null::fb.%1$I, e.j) r where r.id <> '''' order by e.i on conflict (id) do nothing', t, cols, vals) using p->'rows';
  end if;
  for k, v in select b->>'key', b->>'text' from jsonb_array_elements(case when p ? 'blob' then jsonb_build_array(p->'blob') else coalesce(p->'blobs', '[]') end) with ordinality x(b, i) order by i loop -- long ones arrive in parts
    insert into fb.blobs (key, body) values (k, convert_to(v, 'UTF8')) on conflict (key) do update set body = fb.blobs.body || excluded.body;
  end loop;
  if p ? 'secrets' then -- PINs and notifications only keep working with the keys they were made with
    for k, v in select * from jsonb_each_text(p->'secrets') loop
      if k not in ('PEPPER', 'PUSH_PUBLIC', 'PUSH_PRIVATE', 'EXPORT') or v = '' then continue; end if;
      select id into sid from vault.secrets where name = 'fb_' || k;
      if sid is null then perform vault.create_secret(v, 'fb_' || k); else perform vault.update_secret(sid, v); end if;
    end loop;
  end if;
  if p ? 'admin' then insert into fb.props values ('admins', p->>'admin') on conflict (key) do update set value = excluded.value; end if;
  if p ? 'cancel' then delete from fb.props where key = 'moving'; end if;
  if p ? 'finish' then
    -- photos and clips to their compact form, as fb_save stores them
    update fb.blobs b set prefix = split_part(x.t, ',', 1) || ',', body = decode(split_part(x.t, ',', 2), 'base64') from (select key, convert_from(body, 'UTF8') t from fb.blobs where prefix is null) x where b.key = x.key and x.t ~ '^data:[^,]*;base64,';
    update fb.blobs set prefix = '', body = decode(convert_from(body, 'UTF8'), 'base64') where prefix is null and key ~ '^(photo|recipe):';
    delete from fb.props where key in ('import_key', 'import_until', 'moving', 'stopped');
    insert into fb.props values ('PUSH_HELD', '1') on conflict (key) do nothing; -- someone may have a morning summary waiting
  end if;
  for t in select tablename from pg_catalog.pg_tables where schemaname = 'fb' and tablename <> 'props' loop execute format('select count(*) from fb.%I', t) into n; res := res || jsonb_build_object(t, n); end loop;
  return jsonb_build_object('ok', true, 'counts', res);
end $$;
create or replace function public.fb_backup_blob(p_key text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sha', encode(sha256(body), 'hex'), 'prefix', prefix, 'body', encode(body, 'base64')) from fb.blobs where key = p_key;
$$;
create or replace function public.fb_stop(p_on boolean) returns void language sql security definer set search_path = '' as $$
  delete from fb.props where key = 'stopped'; insert into fb.props select 'stopped', '1' where p_on;
$$;
do $$ begin
  revoke all on function public.fb_stop(boolean) from public;
  if exists (select from pg_roles where rolname = 'anon') then revoke all on function public.fb_stop(boolean) from anon, authenticated; end if;
  if exists (select from pg_roles where rolname = 'service_role') then grant execute on function public.fb_stop(boolean) to service_role; execute 'alter role service_role set statement_timeout = ''60s'''; end if; -- the last step of the copy turns every photo into its compact form
end $$;
