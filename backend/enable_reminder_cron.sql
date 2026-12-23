-- OPTIONAL: Supabase pg_cron se reminder chalane ke liye (Vercel Cron pehle se backend/vercel.json mein set hai).
-- Shart: agar aap Vercel Cron use kar rahe hain to ye file chalane ki zarurat nahi.
-- Neeche sirf YOUR-CRON-SECRET replace karein (backend ke CRON_SECRET se match kare):
--   Supabase Dashboard > SQL Editor mein Run karein.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Purana job ho to pehle hata dein (dobara chalana safe hai)
select cron.unschedule(job_id) from cron.job where jobname = 'quran-remind';

select cron.schedule(
  'quran-remind',
  '0 15 * * *',   -- roz 15:00 UTC = Pakistan 8 PM
  $$
  select net.http_post(
    url := 'https://rozana-quran-api.vercel.app/cron/remind',
    headers := '{"Content-Type":"application/json","x-cron-secret":"YOUR-CRON-SECRET"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 15000
  );
  $$
);

-- Check karne ke liye:
-- select jobid, jobname, schedule, active from cron.job;
-- select status_code, content, created from net._http_response order by created desc limit 5;
