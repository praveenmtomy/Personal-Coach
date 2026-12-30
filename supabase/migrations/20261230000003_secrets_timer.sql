-- Secrets live in Supabase's encrypted vault. Only the server can read them.
create or replace function public.fb_secrets() returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(substr(name, 4), decrypted_secret), '{}') from vault.decrypted_secrets where name like 'fb\_%';
$$;
-- Adds what is missing, never changes one that is there
create or replace function public.fb_secrets_add(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare k text; v text;
begin
  perform pg_advisory_xact_lock(7201);
  for k, v in select * from jsonb_each_text(p) loop
    if k in ('PEPPER', 'PUSH_PUBLIC', 'PUSH_PRIVATE', 'LIVE', 'TIMER') and not exists (select from vault.secrets where name = 'fb_' || k) then perform vault.create_secret(v, 'fb_' || k); end if;
  end loop;
end $$;
revoke all on function public.fb_secrets(), public.fb_secrets_add(jsonb) from public, anon, authenticated;
grant execute on function public.fb_secrets(), public.fb_secrets_add(jsonb) to service_role;
select public.fb_secrets_add(jsonb_build_object('PEPPER', gen_random_uuid()::text || gen_random_uuid()::text, 'LIVE', gen_random_uuid()::text || gen_random_uuid()::text, 'TIMER', gen_random_uuid()::text || gen_random_uuid()::text));
