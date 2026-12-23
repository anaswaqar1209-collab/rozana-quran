-- Supabase Dashboard > SQL Editor mein poora file paste kar ke Run karein (dobara chalana bhi safe hai).

create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  bookmark_surah int, bookmark_ayah int, last_surah int, last_ayah int,
  favorites int[] not null default '{}', push_sub jsonb,
  last_read_at timestamptz, reminded_at timestamptz
);
create table if not exists days (
  user_id uuid references auth.users on delete cascade,
  day date, ayahs text[] not null default '{}',
  primary key (user_id, day)
);

-- Table permissions (Supabase ke default grants kabhi missing hote hain)
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.profiles to authenticated, service_role;
grant select, insert, update, delete on public.days to authenticated, service_role;

alter table profiles enable row level security;
alter table days enable row level security;

drop policy if exists own_profile on profiles;
create policy own_profile on profiles for all to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);
drop policy if exists own_days on days;
create policy own_days on days for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function mark_read(p_day date, p_surah int, p_ayah int) returns void language plpgsql as $$
declare k text := p_surah || ':' || p_ayah;
begin
  if abs(p_day - current_date) > 1 then raise exception 'ghalat tareekh'; end if;
  insert into days values (auth.uid(), p_day, array[k])
  on conflict (user_id, day) do update set ayahs =
    case when k = any(days.ayahs) then days.ayahs else days.ayahs || k end;
  update profiles set last_surah = p_surah, last_ayah = p_ayah, last_read_at = now() where id = auth.uid();
end $$;

grant execute on function mark_read(date, int, int) to authenticated, service_role;

-- REMINDER: deploy karne ke BAAD backend/enable_reminder_cron.sql kholein,
-- us mein backend URL aur CRON_SECRET lagayein, phir Supabase SQL Editor mein chalayein.
