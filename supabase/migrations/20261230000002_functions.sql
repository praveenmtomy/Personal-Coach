-- How the server reads and writes. Phones never reach these tables: only the server's own key can call these functions.
create table if not exists fb.blobs (key text primary key, prefix text, body bytea not null, updated timestamptz not null default now());
create table if not exists fb.props (key text primary key, value text not null);
alter table fb.blobs enable row level security;
alter table fb.props enable row level security;

-- Reads only what one request needs.
-- p: tables, blobs, props = what to read; mode = mine (my groups), group (one group), ids (these rows), timer (everyone); me, group, user, ids; now = ms; all = no date limits
create or replace function public.fb_load(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := coalesce(p->>'me', ''); mode text := p->>'mode'; usr text := coalesce(p->>'user', '');
  ids text[] := array(select jsonb_array_elements_text(coalesce(p->'ids', '[]')));
  now_ts timestamptz := to_timestamp((p->>'now')::double precision / 1000);
  every boolean := coalesce((p->>'all')::boolean, false);
  gids text[] := '{}'; pids text[] := '{}'; t text; w text; part jsonb; res jsonb := '{}';
begin
  if mode = 'group' then gids := array[p->>'group'];
  elsif mode = 'mine' then
    gids := array(select group_id from fb.group_members where person_id = me union select id from fb.groups where owner_id = me
      union select p->>'group' where p->>'group' is not null);
  end if;
  if mode in ('group', 'mine') then pids := array(select distinct person_id from fb.group_members where group_id = any(gids) union select me); end if;
  for t in select jsonb_array_elements_text(coalesce(p->'tables', '[]')) loop
    w := case
      when mode = 'ids' then 'id = any($3)'
      when mode = 'timer' then case
        when t in ('days', 'health') then '$5 or updated > $4 - interval ''45 days'''
        else 'true' end
      when t = 'groups' then 'id = any($1)'
      when t = 'accounts' then 'id = $7 or person_id = $6'
      when t in ('days', 'health') then 'person_id = any($2) and ($5 or date >= to_char($4 - interval ''380 days'', ''YYYY-MM-DD''))'
      when t = 'cheers' then '(group_id = any($1) or ($5 and $6 in (from_id, to_id))) and ($5 or updated > $4 - interval ''90 days'')'
      when t = 'chat' then '(group_id = any($1) or person_id = $6) and ($5 or updated > $4 - interval ''31 days'')'
      when t = 'photos' then 'person_id = any($2) or string_to_array(group_ids, '','') && $1'
      when t in ('web_push', 'breaks', 'zones') then 'person_id = any($2)'
      when t = 'reminders' then 'person_id = $6'
      when t in ('asks', 'buddies') then 'group_id = any($1) or $6 in (from_id, to_id)'
      when t = 'blocks' then '$6 in (from_id, to_id)'
      when t = 'reports' then '$6 in (from_id, about_id)'
      when t in ('group_members', 'photo_reacts', 'photo_comments', 'plans', 'plan_replies', 'daily', 'chal_days', 'recipes') then 'group_id = any($1) or ($5 and person_id = $6)'
      when t in ('people', 'members') then 'id = $6'
      when t in ('workouts', 'body', 'activities', 'weeks', 'videos') then 'person_id = $6 or id like $6 || '':%'''
      else 'false' end;
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by x.seq), ''[]'') from (select * from fb.%I where %s) x', t, w)
      into part using gids, pids, ids, now_ts, every, me, usr;
    res := res || jsonb_build_object(t, part);
  end loop;
  return jsonb_build_object('tables', res,
    'blobs', (select coalesce(jsonb_object_agg(k.key, case when b.key is null then null when b.prefix is null then convert_from(b.body, 'UTF8')
        else b.prefix || replace(encode(b.body, 'base64'), chr(10), '') end), '{}')
      from jsonb_array_elements_text(coalesce(p->'blobs', '[]')) k(key) left join fb.blobs b on b.key = k.key),
    'props', (select coalesce(jsonb_object_agg(key, value), '{}') from fb.props));
end $$;

-- Writes everything one request changed, or nothing. {conflict: true} = someone changed one of these rows meanwhile, so do the request again
create or replace function public.fb_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb; n int; cols text; vals text;
begin
  -- rows the answer depends on (a PIN check): lock them and make sure they're unchanged
  for o in select * from jsonb_array_elements(coalesce(p->'checks', '[]')) loop
    execute format('update fb.%I set rev = rev + 1 where id = $1 and rev = $2', o->>'t') using o->>'id', (o->>'rev')::bigint;
    get diagnostics n = row_count; if n = 0 then raise exception 'fb_conflict'; end if;
  end loop;
  for o in select * from jsonb_array_elements(coalesce(p->'ops', '[]')) loop
    if o->>'op' = 'del' then
      execute format('delete from fb.%I where id = $1', o->>'t') using o->>'id'; n := 1;
    elsif o->>'op' = 'set' then
      select string_agg(format('%1$I = r.%1$I', k), ', ') into cols from jsonb_object_keys(o->'row') k;
      execute format('update fb.%1$I x set %2$s, rev = x.rev + 1 from jsonb_populate_record(null::fb.%1$I, $1) r where x.id = $2 and x.rev = $3', o->>'t', cols) using o->'row', o->>'id', (o->>'rev')::bigint;
      get diagnostics n = row_count;
    else
      select string_agg(format('%I', k), ', '), string_agg(format('r.%I', k), ', ') into cols, vals from jsonb_object_keys(o->'row') k;
      execute format('insert into fb.%1$I (%2$s) select %3$s from jsonb_populate_record(null::fb.%1$I, $1) r on conflict (id) do nothing', o->>'t', cols, vals) using o->'row';
      get diagnostics n = row_count;
    end if;
    if n = 0 then raise exception 'fb_conflict'; end if;
  end loop;
  delete from fb.blobs where key in (select jsonb_array_elements_text(coalesce(p->'blobDel', '[]')));
  insert into fb.blobs (key, prefix, body)
    select b->>'key', b->>'prefix', case when b->>'prefix' is null then convert_to(b->>'text', 'UTF8') else decode(b->>'text', 'base64') end from jsonb_array_elements(coalesce(p->'blobPut', '[]')) b
    on conflict (key) do update set prefix = excluded.prefix, body = excluded.body, updated = now();
  insert into fb.props (key, value) select key, value from jsonb_each_text(coalesce(p->'props', '{}')) on conflict (key) do update set value = excluded.value;
  return '{"ok": true}';
exception when raise_exception then
  if sqlerrm = 'fb_conflict' then return '{"conflict": true}'; end if; raise;
end $$;

-- What the notification services answered: phones that turned notifications off are removed
create or replace function public.fb_push_results(p jsonb) returns void
language sql security definer set search_path = '' as $$
  delete from fb.web_push w using jsonb_each_text(p) s where w.id = s.key and s.value ~ '(^|/)(404|410)$';
  update fb.web_push w set status = s.value from jsonb_each_text(p) s where w.id = s.key and w.status is distinct from s.value;
$$;

-- "20 people on FitBurrow": numbers only
create or replace function public.fb_stats() returns jsonb
language sql security definer set search_path = '' as $$
  with seen as (
    select id pid, updated at from fb.people union all select person_id, updated from fb.accounts union all select person_id, updated from fb.group_members
    union all select person_id, updated from fb.days union all select person_id, updated from fb.workouts union all select person_id, updated from fb.chat)
  select jsonb_build_object('ok', true, 'people', count(*), 'active7', count(*) filter (where last > now() - interval '7 days'), 'groups', (select count(*) from fb.groups))
  from (select pid, max(at) last from seen where pid <> '' group by pid) x;
$$;

revoke all on function public.fb_load(jsonb), public.fb_save(jsonb), public.fb_push_results(jsonb), public.fb_stats() from public;
do $$ begin
  if exists (select from pg_roles where rolname = 'anon') then revoke all on function public.fb_load(jsonb), public.fb_save(jsonb), public.fb_push_results(jsonb), public.fb_stats() from anon, authenticated; end if;
  if exists (select from pg_roles where rolname = 'service_role') then grant execute on function public.fb_load(jsonb), public.fb_save(jsonb), public.fb_push_results(jsonb), public.fb_stats() to service_role; end if;
end $$;
