-- Nightly copies of everything, in a private storage bucket (functions/api/backup.js). A photo is stored once, however many nights it is part of.
create schema if not exists fb_ops; -- not in fb: a restore empties that
revoke all on schema fb_ops from public;
create table if not exists fb_ops.backups (day text primary key, at timestamptz not null default now(), counts jsonb not null, shas text[] not null);
alter table fb_ops.backups enable row level security;
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do nothing;

-- What there is to copy, and which photos are in storage already
create or replace function public.fb_backup_state(p_day text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t text; n bigint; ts jsonb := '[]';
begin
  if exists (select from fb_ops.backups where day = p_day) then return jsonb_build_object('done', true); end if;
  for t in select tablename from pg_catalog.pg_tables where schemaname = 'fb' and tablename not in ('blobs', 'props') order by 1 loop execute format('select count(*) from fb.%I', t) into n; ts := ts || jsonb_build_object('t', t, 'n', n); end loop;
  return jsonb_build_object('tables', ts, 'blobs', (select coalesce(jsonb_agg(jsonb_build_object('key', b.key, 'prefix', b.prefix, 'sha', b.sha, 'have', o.name is not null) order by b.key), '[]')
    from (select key, prefix, encode(sha256(body), 'hex') sha from fb.blobs) b left join storage.objects o on o.bucket_id = 'backups' and o.name = 'blobs/' || b.sha));
end $$;
-- One part of a table, about 3 MB at most, in the order the rows were made
create or replace function public.fb_backup_rows(p_table text, p_after bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare res jsonb;
begin
  if not exists (select from pg_catalog.pg_tables where schemaname = 'fb' and tablename = p_table and tablename not in ('blobs', 'props')) then raise exception 'unknown table %', p_table; end if;
  execute format('with a as (select r, r.seq s, sum(length(r::text)) over (order by r.seq) len, row_number() over (order by r.seq) i from (select * from fb.%I where seq > $1 order by seq limit 5000) r)
    select jsonb_build_object(''rows'', coalesce(jsonb_agg(to_jsonb(r) - ''seq'' - ''rev'' order by s), ''[]''), ''last'', max(s)) from a where len < 3000000 or i = 1', p_table) into res using p_after;
  return res;
end $$;
create or replace function public.fb_backup_blob(p_key text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sha', encode(sha256(body), 'hex'), 'body', encode(body, 'base64')) from fb.blobs where key = p_key;
$$;
create or replace function public.fb_backup_done(p_day text, p_counts jsonb, p_shas jsonb) returns void language sql security definer set search_path = '' as $$
  insert into fb_ops.backups (day, counts, shas) select p_day, p_counts, coalesce(array_agg(x), '{}') from jsonb_array_elements_text(p_shas) x on conflict (day) do update set at = now(), counts = excluded.counts, shas = excluded.shas;
$$;
-- Keeps 14 nights, or 5 when the bucket passes 700 MB (the free plan has 1 GB). Returns the files nobody needs any more
create or replace function public.fb_backup_old() returns jsonb language plpgsql security definer set search_path = '' as $$
declare keep int := case when (select sum((metadata->>'size')::bigint) from storage.objects where bucket_id = 'backups') > 700000000 then 5 else 14 end;
begin
  delete from fb_ops.backups where day not in (select day from fb_ops.backups order by at desc limit keep);
  return (select coalesce(jsonb_agg(name), '[]') from (select o.name from storage.objects o where o.bucket_id = 'backups' and o.created_at < now() - interval '3 hours'
    and case when o.name like 'blobs/%' then not exists (select from fb_ops.backups b where substr(o.name, 7) = any (b.shas)) else split_part(o.name, '/', 1) not in (select day from fb_ops.backups) end limit 900) x);
end $$;
-- Putting a copy back uses the same one-hour key as copying the Sheet across (fb_import). The rows go through fb_import, the photos and the end through here
create or replace function public.fb_restore(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; n bigint; res jsonb := '{}';
begin
  if public.fb_import_key() is null then raise exception 'restore is closed'; end if;
  if p ? 'blob' then insert into fb.blobs (key, prefix, body) values (p->'blob'->>'key', p->'blob'->>'prefix', decode(p->'blob'->>'body', 'base64')) on conflict (key) do update set prefix = excluded.prefix, body = excluded.body; end if;
  if p ? 'finish' then delete from fb.props where key in ('import_key', 'import_until'); end if;
  for t in select tablename from pg_catalog.pg_tables where schemaname = 'fb' and tablename <> 'props' loop execute format('select count(*) from fb.%I', t) into n; res := res || jsonb_build_object(t, n); end loop;
  return jsonb_build_object('ok', true, 'counts', res);
end $$;
do $$ declare f text; begin
  foreach f in array array['fb_backup_state(text)', 'fb_backup_rows(text, bigint)', 'fb_backup_blob(text)', 'fb_backup_done(text, jsonb, jsonb)', 'fb_backup_old()', 'fb_restore(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public';
    if exists (select from pg_roles where rolname = 'anon') then execute 'revoke all on function public.' || f || ' from anon, authenticated'; end if;
    if exists (select from pg_roles where rolname = 'service_role') then execute 'grant execute on function public.' || f || ' to service_role'; end if;
  end loop;
end $$;
