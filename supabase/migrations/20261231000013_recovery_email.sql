-- Recovery email: the confirmed address and its waiting codes (hashes only), as JSON. See mailOf in the .gs
alter table fb.accounts add column if not exists mail text not null default '';
-- MAIL_FROM (props: mail_from) is the address emails are sent from
create or replace function public.fb_secrets() returns jsonb language sql security definer set search_path = '' as $$
  select coalesce((select jsonb_object_agg(substr(name, 4), decrypted_secret) from vault.decrypted_secrets where name like 'fb\_%'), '{}')
    || coalesce((select jsonb_object_agg(upper(key), value) from fb.props where key in ('moving', 'stopped', 'mail_from')), '{}');
$$;
