-- Limits, so one script can't fill the database or try PINs on many names (functions/api/limits.js). who = a keyed hash of the address that is different every day, never the address itself
create schema if not exists fb_ops;
create table if not exists fb_ops.hits (day date not null default current_date, who text not null, kind text not null, n bigint not null default 0, primary key (day, who, kind));
alter table fb_ops.hits enable row level security;
revoke all on fb_ops.hits from public;
-- Adds to today's count for this address and for everyone, and says where both stand. "full" = the free plan's 500 MB is nearly used
create or replace function public.fb_hit(p_who text, p_add jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  insert into fb_ops.hits as h (who, kind, n) select w, k, v::bigint from jsonb_each_text(p_add) a(k, v), unnest(array['all', p_who]) w where v::bigint > 0 order by 1, 2 on conflict (day, who, kind) do update set n = h.n + excluded.n;
  if random() < 0.01 then delete from fb_ops.hits where day < current_date - 2; end if;
  return jsonb_build_object('mine', (select coalesce(jsonb_object_agg(kind, n), '{}') from fb_ops.hits where day = current_date and who = p_who),
    'all', (select coalesce(jsonb_object_agg(kind, n), '{}') from fb_ops.hits where day = current_date and who = 'all'), 'full', pg_database_size(current_database()) > 440000000);
end $$;
do $$ begin
  revoke all on function public.fb_hit(text, jsonb) from public;
  if exists (select from pg_roles where rolname = 'anon') then revoke all on function public.fb_hit(text, jsonb) from anon, authenticated; end if;
  if exists (select from pg_roles where rolname = 'service_role') then grant execute on function public.fb_hit(text, jsonb) to service_role; end if;
end $$;
