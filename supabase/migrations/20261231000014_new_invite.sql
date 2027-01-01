-- When someone is removed the group gets a new invite code, so the one they still have no longer lets them in. Empty = the group's id is the code, as before
alter table fb.groups add column if not exists code text not null default '';
create index if not exists groups_code on fb.groups (code) where code <> '';
-- Same as before, but a group is also found by its new code. Keeps the rights it has
create or replace function public.fb_load(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := coalesce(p->>'me', ''); mode text := p->>'mode'; usr text := coalesce(p->>'user', '');
  ids text[] := array(select jsonb_array_elements_text(coalesce(p->'ids', '[]')));
  now_ts timestamptz := to_timestamp((p->>'now')::double precision / 1000);
  every boolean := coalesce((p->>'all')::boolean, false);
  gids text[] := '{}'; pids text[] := '{}'; t text; w text; part jsonb; res jsonb := '{}';
begin
  if mode = 'group' then gids := array(select p->>'group' union select id from fb.groups where code <> '' and code = p->>'group');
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
