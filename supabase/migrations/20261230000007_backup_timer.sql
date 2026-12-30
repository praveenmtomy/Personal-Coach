-- Every night at 18:40 UTC (early morning in Sydney, just after midnight in India). The two later calls carry on if the first didn't finish; otherwise they do nothing.
create or replace function fb.nightly() returns void language plpgsql security definer set search_path = '' as $$
declare u text := (select value from fb.props where key = 'api_url');
begin
  if u is null then return; end if;
  perform net.http_post(url := u || '/backup', body := '{}'::jsonb, headers := jsonb_build_object('Content-Type', 'application/json', 'x-timer', (select decrypted_secret from vault.decrypted_secrets where name = 'fb_TIMER')), timeout_milliseconds := 140000);
end $$;
select cron.schedule('fb-backup', '40,45,50 18 * * *', 'select fb.nightly()');
