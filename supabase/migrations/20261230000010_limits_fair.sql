-- One address over its own limit no longer adds to everyone's total, and what was counted can be given back when nothing was stored
create or replace function public.fb_hit(p_who text, p_add jsonb, p_max jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare k text; v bigint; now_at bigint; mine jsonb := '{}';
begin
  for k, v in select key, value::bigint from jsonb_each_text(p_add) order by key loop
    if v = 0 then select h.n into now_at from fb_ops.hits h where day = current_date and who = p_who and kind = k;
    else insert into fb_ops.hits as h (who, kind, n) values (p_who, k, greatest(v, 0)) on conflict (day, who, kind) do update set n = greatest(0, h.n + v) returning h.n into now_at; end if;
    mine := mine || jsonb_build_object(k, coalesce(now_at, 0));
    if v <> 0 and coalesce(now_at, 0) - greatest(v, 0) <= coalesce((p_max->>k)::bigint, 0) then insert into fb_ops.hits as h (who, kind, n) values ('all', k, greatest(v, 0)) on conflict (day, who, kind) do update set n = greatest(0, h.n + v); end if;
  end loop;
  if random() < 0.01 then delete from fb_ops.hits where day < current_date - 2; end if;
  return jsonb_build_object('mine', mine, 'all', (select coalesce(jsonb_object_agg(kind, n), '{}') from fb_ops.hits where day = current_date and who = 'all'), 'full', pg_database_size(current_database()) > 440000000);
end $$;
-- A finished restore lets the timers go on
create or replace function fb.moving_off() returns trigger language plpgsql set search_path = '' as $$ begin delete from fb.props where key = 'moving'; return null; end $$;
create or replace trigger moving_off after delete on fb.props for each row when (old.key = 'import_key') execute function fb.moving_off();
do $$ begin
  revoke all on function public.fb_hit(text, jsonb, jsonb) from public;
  if exists (select from pg_roles where rolname = 'anon') then revoke all on function public.fb_hit(text, jsonb, jsonb) from anon, authenticated; end if;
  if exists (select from pg_roles where rolname = 'service_role') then grant execute on function public.fb_hit(text, jsonb, jsonb) to service_role; end if;
end $$;
