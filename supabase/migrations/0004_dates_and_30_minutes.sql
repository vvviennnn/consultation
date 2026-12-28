-- Run after 0003 in the Supabase SQL editor.
-- Teachers open exact dates (many at once), meetings are 30 minutes,
-- and any time that has not passed yet can be booked.
begin;
create table open_days (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references profiles on delete cascade,
  day date not null,
  start_time time not null,
  end_time time not null,
  check (end_time >= start_time + interval '30 minutes'),
  unique (teacher_id, day, start_time)
);
alter table open_days enable row level security;
create policy teacher_days on open_days for all to authenticated
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
revoke all on open_days from anon, authenticated;
grant select, insert, update, delete on open_days to authenticated;

-- Keep what teachers already set: turn weekly hours into dates for the next 8 weeks.
insert into open_days (teacher_id, day, start_time, end_time)
select h.teacher_id, d::date, h.start_time, h.end_time
from generate_series((now() at time zone 'Asia/Manila')::date::timestamp, (now() at time zone 'Asia/Manila')::date + 55, interval '1 day') d
join weekly_hours h on h.weekday = extract(dow from d)
where h.end_time >= h.start_time + interval '30 minutes'
  and not exists (select 1 from blocked_dates b where b.teacher_id = h.teacher_id and b.day = d::date)
on conflict do nothing;

create or replace function open_slots(from_day date, to_day date) returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  with me as (select case when is_teacher() then auth.uid() when is_approved() then my_teacher() end as t)
  select distinct s.starts_at, s.starts_at + interval '30 minutes'
  from me
  join open_days h on h.teacher_id = me.t and h.day between from_day and least(to_day, from_day + 62)
  cross join lateral generate_series(h.day + h.start_time, h.day + h.end_time - interval '30 minutes', interval '30 minutes') local_start
  cross join lateral (select local_start at time zone 'Asia/Manila' as starts_at) s
  where s.starts_at > now()
    and not exists (select 1 from consultations c where c.teacher_id = me.t and c.state in ('requested','offered','confirmed')
                    and tstzrange(c.starts_at, c.ends_at) && tstzrange(s.starts_at, s.starts_at + interval '30 minutes'))
  order by 1
$$;

create or replace function hold_slot(t uuid, slot timestamptz, st slot_state) returns void language plpgsql security definer set search_path = public as $$
begin
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed');
  insert into consultations (ticket_id, teacher_id, starts_at, ends_at, state)
  select t, teacher_id, slot, slot + interval '30 minutes', st from tickets where id = t;
exception when exclusion_violation then
  raise exception 'That time was just taken. Please choose another.';
end $$;

drop table weekly_hours, blocked_dates;
commit;
