-- Every 5 minutes: workout reminders. On the hour and half hour: morning summaries, "say hi", buddy results and clearing out old photos.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create or replace function fb.tick() returns void language plpgsql security definer set search_path = '' as $$
declare u text := (select value from fb.props where key = 'api_url');
begin
  if u is null then return; end if; -- set once per project: insert into fb.props values ('api_url', 'https://<project>.supabase.co/functions/v1/api')
  perform net.http_post(url := u || '/timer' || case when extract(minute from now())::int % 30 < 5 then '?all=1' else '' end, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-timer', (select decrypted_secret from vault.decrypted_secrets where name = 'fb_TIMER')), timeout_milliseconds := 60000);
end $$;
select cron.schedule('fb-tick', '*/5 * * * *', 'select fb.tick()');
select cron.schedule('fb-tick-log', '17 3 * * *', 'delete from cron.job_run_details where end_time < now() - interval ''3 days''');
