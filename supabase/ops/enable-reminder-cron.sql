-- Run once from the SQL editor AFTER setting Edge secrets, testing the approved
-- template with a consented test number, and adding the two secrets in Vault.
-- Vault: kadewala_worker_url = this project's exact /functions/v1/whatsapp-reminders URL.
-- Vault: kadewala_worker_secret = the same value as the Edge KWC_CRON_SECRET.
-- Enable pg_cron and pg_net from the Supabase dashboard first.
select cron.schedule(
  'kadewala-whatsapp-reminders',
  '*/15 * * * *',
  $cron$
  select net.http_post(
    url := url.decrypted_secret,
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || token.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 95000
  )
  from vault.decrypted_secrets url cross join vault.decrypted_secrets token
  where url.name='kadewala_worker_url' and token.name='kadewala_worker_secret';
  $cron$
);
-- Pause all outgoing reminders: select cron.unschedule('kadewala-whatsapp-reminders');
