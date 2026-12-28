-- Run after 0001 in the Supabase SQL editor. Works whether or not the earlier 0002 was run.
-- Each teacher gets their own class: own class code, students, tickets, hours and schedule.
begin;
create extension if not exists btree_gist;

drop index if exists one_teacher;
drop function if exists notify_teachers(uuid, text);

-- ---------- classes ----------
alter table classroom add column teacher_id uuid references profiles on delete cascade;
alter table class_secret add column teacher_id uuid references profiles on delete cascade;
drop policy read_class on classroom;
drop policy edit_class on classroom;
drop policy read_code on class_secret;
-- The first teacher keeps the existing class details and code.
update classroom set teacher_id = (select id from profiles where role = 'teacher' order by created_at limit 1),
  name = case when name in ('Our class', 'Isumbong mo kay Sir') then 'My class' else name end;
update class_secret set teacher_id = (select teacher_id from classroom limit 1);
delete from classroom where teacher_id is null;
delete from class_secret where teacher_id is null;
alter table classroom drop column id, add primary key (teacher_id), alter column name set default 'My class';
alter table class_secret drop column id, add primary key (teacher_id), add unique (join_code);

create function make_class(t uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into classroom (teacher_id) values (t) on conflict do nothing;
  insert into class_secret (teacher_id, join_code) values (t, upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)))
  on conflict (teacher_id) do nothing;
end $$;
select make_class(id) from profiles where role = 'teacher';

-- ---------- who belongs to which teacher ----------
alter table enrolments add column teacher_id uuid references profiles on delete cascade;
alter table tickets add column teacher_id uuid references profiles on delete cascade;
alter table weekly_hours add column teacher_id uuid default auth.uid() references profiles on delete cascade;
alter table blocked_dates add column teacher_id uuid default auth.uid() references profiles on delete cascade;
alter table consultations add column teacher_id uuid references profiles on delete cascade;
do $$
declare first uuid := (select id from profiles where role = 'teacher' order by created_at limit 1);
begin
  update enrolments set teacher_id = first;
  update tickets set teacher_id = first;
  update weekly_hours set teacher_id = first;
  update blocked_dates set teacher_id = first;
  update consultations set teacher_id = first;
end $$;
delete from enrolments where teacher_id is null;
delete from weekly_hours where teacher_id is null;
delete from blocked_dates where teacher_id is null;
alter table enrolments alter column teacher_id set not null;
alter table tickets alter column teacher_id set not null;
alter table weekly_hours alter column teacher_id set not null;
alter table blocked_dates alter column teacher_id set not null, drop constraint blocked_dates_pkey, add primary key (teacher_id, day);
alter table consultations alter column teacher_id set not null, drop constraint no_double_booking,
  add constraint no_double_booking exclude using gist (teacher_id with =, tstzrange(starts_at, ends_at) with &&)
    where (state in ('requested','offered','confirmed'));

create function my_teacher() returns uuid language sql stable security definer set search_path = public as
$$ select teacher_id from enrolments where student_id = auth.uid() $$;

create or replace function can_see_ticket(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from tickets where id = t and (
    (teacher_id = auth.uid() and is_teacher()) or (student_id = auth.uid() and is_approved())))
$$;

drop policy read_profiles on profiles;
create policy read_profiles on profiles for select to authenticated using (
  id = auth.uid() or id = my_teacher()
  or exists (select 1 from enrolments e where e.student_id = profiles.id and e.teacher_id = auth.uid()));
create policy read_class on classroom for select to authenticated using (teacher_id = auth.uid() or teacher_id = my_teacher());
create policy edit_class on classroom for update to authenticated using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid());
create policy read_code on class_secret for select to authenticated using (teacher_id = auth.uid() and is_teacher());
revoke select on classroom from anon;
drop policy read_enrolments on enrolments;
create policy read_enrolments on enrolments for select to authenticated using (student_id = auth.uid() or teacher_id = auth.uid());
drop policy read_tickets on tickets;
create policy read_tickets on tickets for select to authenticated using (
  (teacher_id = auth.uid() and is_teacher()) or (student_id = auth.uid() and is_approved()));
drop policy teacher_hours on weekly_hours;
drop policy teacher_blocks on blocked_dates;
create policy teacher_hours on weekly_hours for all to authenticated
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
create policy teacher_blocks on blocked_dates for all to authenticated
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());

-- ---------- joining ----------
create or replace function check_class_code(code text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from class_secret where join_code = upper(trim(code))) $$;

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare code text := nullif(trim(new.raw_user_meta_data->>'class_code'), ''); t uuid;
begin
  if code is not null then
    select teacher_id into t from class_secret where join_code = upper(code);
    if t is null then raise exception 'Wrong class code'; end if;
  end if;
  insert into profiles (id, full_name, email)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''), nullif(trim(new.raw_user_meta_data->>'name'),''), split_part(new.email,'@',1)), 80), new.email);
  if t is not null then insert into enrolments (student_id, teacher_id) values (new.id, t); end if;
  return new;
end $$;

-- For Google accounts, and for a student who was declined by one class and joins another.
create or replace function join_class(code text) returns void language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null or is_teacher() then raise exception 'Not allowed'; end if;
  select teacher_id into t from class_secret where join_code = upper(trim(code));
  if t is null then raise exception 'That class code is not right. Ask your teacher for the current one.'; end if;
  insert into enrolments (student_id, teacher_id) values (auth.uid(), t)
  on conflict (student_id) do update set teacher_id = t, status = 'waiting', approved_at = null
    where enrolments.status = 'removed' and enrolments.teacher_id <> t;
end $$;
revoke execute on function join_class(text) from public, anon;

create or replace function make_teacher(teacher_email text) returns void language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select id into uid from profiles where lower(email) = lower(teacher_email);
  if uid is null then raise exception 'No account with that email'; end if;
  delete from enrolments where student_id = uid;
  update profiles set role = 'teacher' where id = uid;
  perform make_class(uid);
end $$;

-- ---------- booking and tickets, per teacher ----------
create or replace function open_slots(from_day date, to_day date) returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  with me as (select case when is_teacher() then auth.uid() when is_approved() then my_teacher() end as t)
  select distinct s.starts_at, s.starts_at + interval '20 minutes'
  from me
  cross join generate_series(from_day::timestamp, least(to_day, from_day + 62)::timestamp, interval '1 day') d
  join weekly_hours h on h.weekday = extract(dow from d) and h.teacher_id = me.t
  cross join lateral generate_series(d::date + h.start_time, d::date + h.end_time - interval '20 minutes', interval '20 minutes') local_start
  cross join lateral (select local_start at time zone 'Asia/Manila' as starts_at) s
  where not exists (select 1 from blocked_dates b where b.teacher_id = me.t and b.day = d::date)
    and s.starts_at >= now() + interval '1 day'
    and not exists (select 1 from consultations c where c.teacher_id = me.t and c.state in ('requested','offered','confirmed')
                    and tstzrange(c.starts_at, c.ends_at) && tstzrange(s.starts_at, s.starts_at + interval '20 minutes'))
  order by 1
$$;

create or replace function hold_slot(t uuid, slot timestamptz, st slot_state) returns void language plpgsql security definer set search_path = public as $$
begin
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed');
  insert into consultations (ticket_id, teacher_id, starts_at, ends_at, state)
  select t, teacher_id, slot, slot + interval '20 minutes', st from tickets where id = t;
exception when exclusion_violation then
  raise exception 'That time was just taken. Please choose another.';
end $$;

create or replace function notify(who uuid, t uuid, kind text) returns void language sql security definer set search_path = public as
$$ insert into notifications (user_id, ticket_id, type) select who, t, kind where who is not null $$;

-- Tell whoever did not make the change.
create function notify_other(t uuid, kind text) returns void language sql security definer set search_path = public as
$$ insert into notifications (user_id, ticket_id, type)
   select case when auth.uid() = teacher_id then student_id else teacher_id end, t, kind from tickets where id = t $$;
revoke execute on function notify_other(uuid, text), make_class(uuid) from public, anon, authenticated;

create or replace function create_ticket(p_category ticket_category, p_topic text, p_description text, p_slot timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid; due date := (now() at time zone 'Asia/Manila')::date; n int := 0;
begin
  if not is_approved() then raise exception 'Your account is not approved yet'; end if;
  while n < 3 loop -- reply due in three school days
    due := due + 1;
    if extract(isodow from due) < 6 then n := n + 1; end if;
  end loop;
  insert into tickets (student_id, teacher_id, category, topic, description, reply_due)
  values (auth.uid(), my_teacher(), p_category, trim(p_topic), trim(p_description), due) returning id into t;
  insert into status_history (ticket_id, new_status, changed_by) values (t, 'pending', auth.uid());
  if p_slot is not null then
    perform require_open_slot(p_slot);
    perform hold_slot(t, p_slot, 'requested');
  end if;
  perform notify_other(t, 'new_ticket');
  return t;
end $$;

create or replace function book_time(t uuid, p_slot timestamptz) returns void language plpgsql security definer set search_path = public as $$
begin
  if is_teacher() or not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  if (select status from tickets where id = t) not in ('pending','accepted','rescheduled') then
    raise exception 'This ticket is closed';
  end if;
  -- An old ticket from a previous class cannot book the new teacher's times.
  if (select teacher_id from tickets where id = t) is distinct from my_teacher() then raise exception 'This ticket belongs to another class'; end if;
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed');
  perform require_open_slot(p_slot);
  perform hold_slot(t, p_slot, 'requested');
  perform set_status(t, 'pending');
  perform notify_other(t, 'time_requested');
end $$;

create or replace function confirm_time(t uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if is_teacher() or not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  update consultations set state = 'confirmed' where ticket_id = t and state = 'offered' and starts_at > now();
  if not found then raise exception 'There is no new time to confirm'; end if;
  perform set_status(t, 'accepted');
  perform notify_other(t, 'time_confirmed');
end $$;

create or replace function cancel_time(t uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed');
  if not found then raise exception 'There is no booking to cancel'; end if;
  perform set_status(t, 'pending', 'Consultation time cancelled');
  perform notify_other(t, 'time_cancelled');
end $$;

create or replace function reply(t uuid, p_body text, p_private boolean default false) returns uuid language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  if not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  if p_private and not is_teacher() then raise exception 'Not allowed'; end if;
  insert into messages (ticket_id, author_id, body, is_private) values (t, auth.uid(), trim(p_body), p_private) returning id into m;
  if not p_private then
    update tickets set updated_at = now() where id = t;
    perform notify_other(t, 'reply');
  end if;
  return m;
end $$;

create or replace function reopen_ticket(t uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  if (select status from tickets where id = t) <> 'resolved' then raise exception 'Only resolved tickets can be reopened'; end if;
  perform set_status(t, 'pending');
  perform notify_other(t, 'reopened');
end $$;

create or replace function require_teacher_open(t uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not is_teacher() then raise exception 'Not allowed'; end if;
  select student_id, status into r from tickets where id = t and teacher_id = auth.uid() for update;
  if r.student_id is null then raise exception 'Ticket not found'; end if;
  if r.status in ('declined','resolved') then raise exception 'This ticket is closed'; end if;
  return r.student_id;
end $$;

create or replace function set_enrolment(student uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_teacher() then raise exception 'Not allowed'; end if;
  update enrolments set status = p_status, approved_at = case when p_status = 'approved' then now() end
  where student_id = student and teacher_id = auth.uid();
  if not found then raise exception 'Not allowed'; end if;
  if p_status = 'removed' then
    update consultations set state = 'cancelled' where state in ('requested','offered','confirmed') and starts_at > now()
      and teacher_id = auth.uid() and ticket_id in (select id from tickets where student_id = student);
  end if;
end $$;

create or replace function new_class_code() returns text language plpgsql security definer set search_path = public as $$
declare c text := upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
begin
  if not is_teacher() then raise exception 'Not allowed'; end if;
  update class_secret set join_code = c where teacher_id = auth.uid();
  return c;
end $$;

drop function teacher_id();
revoke execute on function my_teacher() from public, anon;
grant execute on function my_teacher(), join_class(text) to authenticated;
commit;
