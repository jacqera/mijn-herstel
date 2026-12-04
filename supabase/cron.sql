select cron.schedule('herstel-web-push', '* * * * *', $cron$
  with auth as (
    select floor(extract(epoch from now()) / 60)::bigint::text as minute, decrypted_secret
    from vault.decrypted_secrets where name='herstel_cron_token'
  )
  select net.http_post(
    url := 'https://rzmlaaueoivfmkynycbj.supabase.co/functions/v1/herstel-push',
    headers := jsonb_build_object('Content-Type','application/json','x-herstel-minute',minute,
      'x-herstel-cron',encode(extensions.hmac(minute,decrypted_secret,'sha256'),'hex')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  ) from auth;
$cron$);
