-- Run after 0005 in the Supabase SQL editor. Lets a teacher set a consultation with a student,
-- and lets a student join more than one class.
begin;
alter table tickets add column by_teacher boolean not null default false;

create function teacher_book(student uuid, p_topic text, p_note text, p_slot timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if not is_teacher() or not exists (select 1 from enrolments where student_id = student and teacher_id = auth.uid() and status = 'approved')
  then raise exception 'Not allowed'; end if;
  perform require_open_slot(p_slot, auth.uid());
  insert into tickets (student_id, teacher_id, category, topic, description, status, reply_due, by_teacher)
  values (student, auth.uid(), 'class', trim(p_topic), coalesce(nullif(trim(p_note), ''), 'I would like to talk with you.'), 'accepted',
          (now() at time zone 'Asia/Manila')::date, true)
  returning id into t;
  insert into status_history (ticket_id, new_status, changed_by) values (t, 'accepted', auth.uid());
  -- The student still confirms the time, the same as a time the teacher offers.
  perform hold_slot(t, p_slot, 'offered');
  perform notify(student, t, 'consultation_set');
  return t;
end $$;
revoke execute on function teacher_book(uuid, text, text, timestamptz) from public, anon;
grant execute on function teacher_book(uuid, text, text, timestamptz) to authenticated;

-- ---------- a student can be in several classes ----------
alter table enrolments drop constraint enrolments_pkey, add primary key (student_id, teacher_id);

create function in_class(teacher uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from enrolments where student_id = auth.uid() and teacher_id = teacher) $$;
create function approved_with(teacher uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from enrolments e where e.student_id = auth.uid() and e.teacher_id = teacher and e.status = 'approved') $$;
create or replace function is_approved() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from enrolments where student_id = auth.uid() and status = 'approved') $$;
-- The class a student means when they are only in one.
create function only_teacher() returns uuid language sql stable security definer set search_path = public as
$$ select case when count(*) = 1 then (array_agg(teacher_id))[1] end from enrolments where student_id = auth.uid() and status = 'approved' $$;

drop policy read_profiles on profiles;
create policy read_profiles on profiles for select to authenticated using (
  id = auth.uid() or in_class(id)
  or exists (select 1 from enrolments e where e.student_id = profiles.id and e.teacher_id = auth.uid()));
drop policy read_class on classroom;
create policy read_class on classroom for select to authenticated using (teacher_id = auth.uid() or in_class(teacher_id));
drop policy read_tickets on tickets;
create policy read_tickets on tickets for select to authenticated using (
  cancelled_at is null and ((teacher_id = auth.uid() and is_teacher()) or (student_id = auth.uid() and approved_with(teacher_id))));
create or replace function can_see_ticket(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from tickets where id = t and cancelled_at is null and (
    (teacher_id = auth.uid() and is_teacher()) or (student_id = auth.uid() and approved_with(teacher_id))))
$$;

drop function open_slots(date, date);
create function open_slots(from_day date, to_day date, for_teacher uuid default null) returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  with me as (select case when is_teacher() then auth.uid()
                          when approved_with(coalesce(for_teacher, only_teacher())) then coalesce(for_teacher, only_teacher()) end as t)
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

drop function require_open_slot(timestamptz);
create function require_open_slot(slot timestamptz, for_teacher uuid) returns void language plpgsql security definer set search_path = public as $$
declare d date := (slot at time zone 'Asia/Manila')::date;
begin
  if not exists (select 1 from open_slots(d, d, for_teacher) o where o.starts_at = slot) then
    raise exception 'That time is not available. Please choose another.';
  end if;
end $$;

drop function create_ticket(ticket_category, text, text, timestamptz);
create function create_ticket(p_category ticket_category, p_topic text, p_description text, p_slot timestamptz default null, p_teacher uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid; who uuid := coalesce(p_teacher, only_teacher()); due date := (now() at time zone 'Asia/Manila')::date; n int := 0;
begin
  if not is_approved() then raise exception 'Your account is not approved yet'; end if;
  if who is null then raise exception 'Choose which class this is for'; end if;
  if not approved_with(who) then raise exception 'You are not approved in that class yet'; end if;
  while n < 3 loop -- reply due in three school days
    due := due + 1;
    if extract(isodow from due) < 6 then n := n + 1; end if;
  end loop;
  insert into tickets (student_id, teacher_id, category, topic, description, reply_due)
  values (auth.uid(), who, p_category, trim(p_topic), trim(p_description), due) returning id into t;
  insert into status_history (ticket_id, new_status, changed_by) values (t, 'pending', auth.uid());
  if p_slot is not null then
    perform require_open_slot(p_slot, who);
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
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed');
  perform require_open_slot(p_slot, (select teacher_id from tickets where id = t));
  perform hold_slot(t, p_slot, 'requested');
  perform set_status(t, 'pending');
  perform notify_other(t, 'time_requested');
end $$;

create or replace function join_class(code text) returns void language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null or is_teacher() then raise exception 'Not allowed'; end if;
  select teacher_id into t from class_secret where join_code = upper(trim(code));
  if t is null then raise exception 'That class code is not right. Ask your teacher for the current one.'; end if;
  insert into enrolments (student_id, teacher_id) values (auth.uid(), t) on conflict do nothing;
  if not found then
    raise exception '%', case (select status from enrolments where student_id = auth.uid() and teacher_id = t)
      when 'removed' then 'That teacher removed or declined you. Ask them to approve you again.'
      when 'waiting' then 'You already asked to join that class. Wait for the teacher.'
      else 'You are already in that class.' end;
  end if;
end $$;

drop function my_teacher();
revoke execute on function open_slots(date, date, uuid), require_open_slot(timestamptz, uuid),
  create_ticket(ticket_category, text, text, timestamptz, uuid), in_class(uuid), approved_with(uuid), only_teacher() from public, anon, authenticated;
grant execute on function open_slots(date, date, uuid), create_ticket(ticket_category, text, text, timestamptz, uuid),
  in_class(uuid), approved_with(uuid) to authenticated;
commit;
