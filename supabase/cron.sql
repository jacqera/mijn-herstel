select cron.schedule('herstel-web-push', '* * * * *', $cron$
  select net.http_post(
    url := 'https://rzmlaaueoivfmkynycbj.supabase.co/functions/v1/herstel-push',
    headers := jsonb_build_object('Content-Type','application/json','x-herstel-cron',
      (select decrypted_secret from vault.decrypted_secrets where name='herstel_cron_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
$cron$);
