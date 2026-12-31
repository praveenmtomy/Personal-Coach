-- Forgot PIN: a waiting one-time code (its hash, until when, wrong tries), and the sign-in name on the owner's page.
-- Older versions of the functions and of the Sheet's script simply don't look at the new column
alter table fb.accounts add column if not exists reset text not null default '';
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
    'workouts', (select count(*) from fb.workouts w where w.person_id = u.pid), 'signin', exists (select from fb.accounts a where a.person_id = u.pid),
    'user', (select a.id from fb.accounts a where a.person_id = u.pid limit 1)) order by u.last desc), '[]')) from u;
$$;
