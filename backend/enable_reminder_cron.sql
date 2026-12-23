-- HOURLY REMINDER CRON (Supabase pg_cron + pg_net)
-- Shart: backend public HTTPS URL par deploy ho (jaise Render/Railway).
-- Neeche 2 jagah replace karein, phir Supabase Dashboard > SQL Editor mein Run karein:
--   1) https://YOUR-BACKEND.onrender.com  -> apne backend ka public URL (aakhir mein / nahi)
--   2) YOUR-CRON-SECRET                   -> backend ke CRON_SECRET se bilkul match kare

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Purana job ho to pehle hata dein (dobara chalana safe hai)
select cron.unschedule(job_id) from cron.job where jobname = 'quran-remind';

select cron.schedule(
  'quran-remind',
  '0 * * * *',   -- har ghante ki shuruat mein (UTC). Maslan Pakistan 8 PM = 15:00 UTC.
  $$
  select net.http_post(
    url := 'https://YOUR-BACKEND.onrender.com/cron/remind',
    headers := '{"Content-Type":"application/json","x-cron-secret":"YOUR-CRON-SECRET"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 15000
  );
  $$
);

-- Check karne ke liye:
-- select jobid, jobname, schedule, active from cron.job;
-- select status_code, content, created from net._http_response order by created desc limit 5;
