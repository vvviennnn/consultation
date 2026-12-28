-- Class consultation site: one teacher, one high school class (Philippines).
-- Run once in the Supabase SQL editor. All writes to tickets and bookings go
-- through the functions below; row level security limits what each user reads.

create type ticket_status as enum ('pending','accepted','rescheduled','declined','resolved');
create type ticket_category as enum ('class','concern');
create type slot_state as enum ('requested','offered','confirmed','declined','cancelled');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 80),
  email text not null,
  role text not null default 'student' check (role in ('student','teacher')),
  email_updates boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index one_teacher on profiles (role) where role = 'teacher';

create table classroom (
  id boolean primary key default true check (id),
  name text not null default 'Our class',
  subject text not null default '',
  school_name text not null default '',
  emergency_contact text not null default ''
);
create table class_secret (
  id boolean primary key default true check (id),
  join_code text not null
);
insert into classroom default values;
insert into class_secret (join_code) values (upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)));

create table enrolments (
  student_id uuid primary key references profiles on delete cascade,
  status text not null default 'waiting' check (status in ('waiting','approved','removed')),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table tickets (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles on delete cascade,
  category ticket_category not null,
  topic text not null check (char_length(topic) between 1 and 120),
  description text not null check (char_length(description) between 1 and 4000),
  status ticket_status not null default 'pending',
  reply_due date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets on delete cascade,
  author_id uuid not null references profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  is_private boolean not null default false,
  created_at timestamptz not null default now()
);

create table attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets on delete cascade,
  uploaded_by uuid not null default auth.uid() references profiles on delete cascade,
  path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  created_at timestamptz not null default now(),
  check (path like ticket_id::text || '/%')
);

create table status_history (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references tickets on delete cascade,
  old_status ticket_status,
  new_status ticket_status not null,
  reason text,
  changed_by uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now()
);

create table weekly_hours (
  id uuid primary key default gen_random_uuid(),
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  start_time time not null,
  end_time time not null check (end_time > start_time)
);
create table blocked_dates (
  day date primary key,
  reason text not null default ''
);

create table consultations (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  state slot_state not null default 'requested',
  created_at timestamptz not null default now(),
  -- The database itself refuses two live bookings that overlap.
  constraint no_double_booking exclude using gist (tstzrange(starts_at, ends_at) with &&)
    where (state in ('requested','offered','confirmed'))
);
create unique index one_live_slot_per_ticket on consultations (ticket_id)
  where state in ('requested','offered','confirmed');

create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  ticket_id uuid references tickets on delete cascade,
  type text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- helpers ----------
create function is_teacher() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'teacher') $$;
create function is_approved() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from enrolments where student_id = auth.uid() and status = 'approved') $$;
create function can_see_ticket(t uuid) returns boolean language sql stable security definer set search_path = public as
$$ select is_teacher() or (is_approved() and exists (select 1 from tickets where id = t and student_id = auth.uid())) $$;

create function check_class_code(code text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from class_secret where join_code = upper(trim(code))) $$;

create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare code text := nullif(trim(new.raw_user_meta_data->>'class_code'), '');
begin
  if code is not null and not check_class_code(code) then
    raise exception 'Wrong class code';
  end if;
  insert into profiles (id, full_name, email)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''), split_part(new.email,'@',1)), 80), new.email);
  if code is not null then insert into enrolments (student_id) values (new.id); end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Run by hand in the SQL editor to choose the teacher account.
create function make_teacher(teacher_email text) returns void language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select id into uid from profiles where lower(email) = lower(teacher_email);
  if uid is null then raise exception 'No account with that email'; end if;
  delete from enrolments where student_id = uid;
  update profiles set role = 'teacher' where id = uid;
end $$;

create function teacher_id() returns uuid language sql stable security definer set search_path = public as
$$ select id from profiles where role = 'teacher' $$;

create function notify(who uuid, t uuid, kind text) returns void language sql security definer set search_path = public as
$$ insert into notifications (user_id, ticket_id, type) select who, t, kind where who is not null $$;

create function set_status(t uuid, s ticket_status, why text default null) returns void language plpgsql security definer set search_path = public as $$
declare prev ticket_status;
begin
  select status into prev from tickets where id = t for update;
  update tickets set status = s, updated_at = now() where id = t;
  if prev is distinct from s or why is not null then
    insert into status_history (ticket_id, old_status, new_status, reason, changed_by) values (t, prev, s, why, auth.uid());
  end if;
end $$;

-- Free 20 minute slots, at least one day ahead. Never says who holds a taken slot.
create function open_slots(from_day date, to_day date) returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select distinct s.starts_at, s.starts_at + interval '20 minutes'
  from generate_series(from_day::timestamp, least(to_day, from_day + 62)::timestamp, interval '1 day') d
  join weekly_hours h on h.weekday = extract(dow from d)
  cross join lateral generate_series(d::date + h.start_time, d::date + h.end_time - interval '20 minutes', interval '20 minutes') local_start
  cross join lateral (select local_start at time zone 'Asia/Manila' as starts_at) s
  where (is_teacher() or is_approved())
    and not exists (select 1 from blocked_dates b where b.day = d::date)
    and s.starts_at >= now() + interval '1 day'
    and not exists (select 1 from consultations c where c.state in ('requested','offered','confirmed')
                    and tstzrange(c.starts_at, c.ends_at) && tstzrange(s.starts_at, s.starts_at + interval '20 minutes'))
  order by 1
$$;

create function hold_slot(t uuid, slot timestamptz, st slot_state) returns void language plpgsql security definer set search_path = public as $$
begin
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed');
  insert into consultations (ticket_id, starts_at, ends_at, state) values (t, slot, slot + interval '20 minutes', st);
exception when exclusion_violation then
  raise exception 'That time was just taken. Please choose another.';
end $$;

create function require_open_slot(slot timestamptz) returns void language plpgsql security definer set search_path = public as $$
declare d date := (slot at time zone 'Asia/Manila')::date;
begin
  if not exists (select 1 from open_slots(d, d) o where o.starts_at = slot) then
    raise exception 'That time is not available. Please choose another.';
  end if;
end $$;

-- ---------- student actions ----------
create function create_ticket(p_category ticket_category, p_topic text, p_description text, p_slot timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid; due date := (now() at time zone 'Asia/Manila')::date; n int := 0;
begin
  if not is_approved() then raise exception 'Your account is not approved yet'; end if;
  while n < 3 loop -- reply due in three school days
    due := due + 1;
    if extract(isodow from due) < 6 then n := n + 1; end if;
  end loop;
  insert into tickets (student_id, category, topic, description, reply_due)
  values (auth.uid(), p_category, trim(p_topic), trim(p_description), due) returning id into t;
  insert into status_history (ticket_id, new_status, changed_by) values (t, 'pending', auth.uid());
  if p_slot is not null then
    perform require_open_slot(p_slot);
    perform hold_slot(t, p_slot, 'requested');
  end if;
  perform notify(teacher_id(), t, 'new_ticket');
  return t;
end $$;

create function book_time(t uuid, p_slot timestamptz) returns void language plpgsql security definer set search_path = public as $$
begin
  if is_teacher() or not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  if (select status from tickets where id = t) not in ('pending','accepted','rescheduled') then
    raise exception 'This ticket is closed';
  end if;
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed');
  perform require_open_slot(p_slot);
  perform hold_slot(t, p_slot, 'requested');
  perform set_status(t, 'pending');
  perform notify(teacher_id(), t, 'time_requested');
end $$;

create function confirm_time(t uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if is_teacher() or not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  update consultations set state = 'confirmed' where ticket_id = t and state = 'offered' and starts_at > now();
  if not found then raise exception 'There is no new time to confirm'; end if;
  perform set_status(t, 'accepted');
  perform notify(teacher_id(), t, 'time_confirmed');
end $$;

-- ---------- shared actions ----------
create function cancel_time(t uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed');
  if not found then raise exception 'There is no booking to cancel'; end if;
  perform set_status(t, 'pending', 'Consultation time cancelled');
  perform notify(case when is_teacher() then (select student_id from tickets where id = t) else teacher_id() end, t, 'time_cancelled');
end $$;

create function reply(t uuid, p_body text, p_private boolean default false) returns uuid language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  if not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  if p_private and not is_teacher() then raise exception 'Not allowed'; end if;
  insert into messages (ticket_id, author_id, body, is_private) values (t, auth.uid(), trim(p_body), p_private) returning id into m;
  if not p_private then
    update tickets set updated_at = now() where id = t;
    perform notify(case when is_teacher() then (select student_id from tickets where id = t) else teacher_id() end, t, 'reply');
  end if;
  return m;
end $$;

create function reopen_ticket(t uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  if (select status from tickets where id = t) <> 'resolved' then raise exception 'Only resolved tickets can be reopened'; end if;
  perform set_status(t, 'pending');
  perform notify(case when is_teacher() then (select student_id from tickets where id = t) else teacher_id() end, t, 'reopened');
end $$;

-- ---------- teacher actions ----------
create function require_teacher_open(t uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not is_teacher() then raise exception 'Not allowed'; end if;
  select student_id, status into r from tickets where id = t for update;
  if r.student_id is null then raise exception 'Ticket not found'; end if;
  if r.status in ('declined','resolved') then raise exception 'This ticket is closed'; end if;
  return r.student_id;
end $$;

create function accept_ticket(t uuid) returns void language plpgsql security definer set search_path = public as $$
declare s uuid := require_teacher_open(t);
begin
  if exists (select 1 from consultations where ticket_id = t and state = 'offered') then
    raise exception 'Waiting for the student to confirm the new time';
  end if;
  update consultations set state = 'confirmed' where ticket_id = t and state = 'requested';
  perform set_status(t, 'accepted');
  perform notify(s, t, 'accepted');
end $$;

create function decline_ticket(t uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare s uuid := require_teacher_open(t);
begin
  if coalesce(trim(p_reason),'') = '' then raise exception 'Please give a reason'; end if;
  update consultations set state = 'declined' where ticket_id = t and state in ('requested','offered','confirmed');
  perform set_status(t, 'declined', trim(p_reason));
  perform notify(s, t, 'declined');
end $$;

create function offer_time(t uuid, p_slot timestamptz) returns void language plpgsql security definer set search_path = public as $$
declare s uuid := require_teacher_open(t);
begin
  if p_slot <= now() then raise exception 'Choose a time in the future'; end if;
  perform hold_slot(t, p_slot, 'offered');
  perform set_status(t, 'rescheduled');
  perform notify(s, t, 'rescheduled');
end $$;

create function resolve_ticket(t uuid) returns void language plpgsql security definer set search_path = public as $$
declare s uuid := require_teacher_open(t);
begin
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed') and starts_at > now();
  perform set_status(t, 'resolved');
  perform notify(s, t, 'resolved');
end $$;

create function set_enrolment(student uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_teacher() then raise exception 'Not allowed'; end if;
  update enrolments set status = p_status, approved_at = case when p_status = 'approved' then now() end where student_id = student;
  if p_status = 'removed' then
    update consultations set state = 'cancelled' where state in ('requested','offered','confirmed') and starts_at > now()
      and ticket_id in (select id from tickets where student_id = student);
  end if;
end $$;

create function new_class_code() returns text language plpgsql security definer set search_path = public as $$
declare c text := upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
begin
  if not is_teacher() then raise exception 'Not allowed'; end if;
  update class_secret set join_code = c where id;
  return c;
end $$;

-- ---------- privacy ----------
alter table profiles enable row level security;
alter table classroom enable row level security;
alter table class_secret enable row level security;
alter table enrolments enable row level security;
alter table tickets enable row level security;
alter table messages enable row level security;
alter table attachments enable row level security;
alter table status_history enable row level security;
alter table weekly_hours enable row level security;
alter table blocked_dates enable row level security;
alter table consultations enable row level security;
alter table notifications enable row level security;

create policy read_profiles on profiles for select to authenticated using (id = auth.uid() or is_teacher() or role = 'teacher');
create policy edit_own_profile on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy read_class on classroom for select to anon, authenticated using (true);
create policy edit_class on classroom for update to authenticated using (is_teacher()) with check (is_teacher());
create policy read_code on class_secret for select to authenticated using (is_teacher());
create policy read_enrolments on enrolments for select to authenticated using (student_id = auth.uid() or is_teacher());
create policy read_tickets on tickets for select to authenticated using (is_teacher() or (student_id = auth.uid() and is_approved()));
create policy read_messages on messages for select to authenticated using (can_see_ticket(ticket_id) and (not is_private or is_teacher()));
create policy read_attachments on attachments for select to authenticated using (can_see_ticket(ticket_id));
create policy add_attachments on attachments for insert to authenticated with check (can_see_ticket(ticket_id) and uploaded_by = auth.uid());
create policy read_history on status_history for select to authenticated using (can_see_ticket(ticket_id));
create policy teacher_hours on weekly_hours for all to authenticated using (is_teacher()) with check (is_teacher());
create policy teacher_blocks on blocked_dates for all to authenticated using (is_teacher()) with check (is_teacher());
create policy read_consultations on consultations for select to authenticated using (can_see_ticket(ticket_id));
create policy read_notifications on notifications for select to authenticated using (user_id = auth.uid());
create policy mark_notifications on notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on all tables in schema public from anon, authenticated;
grant select on classroom to anon;
grant select on profiles, classroom, class_secret, enrolments, tickets, messages, attachments, status_history, weekly_hours, blocked_dates, consultations, notifications to authenticated;
grant update (full_name, email_updates) on profiles to authenticated;
grant update (name, subject, school_name, emergency_contact) on classroom to authenticated;
grant update (read_at) on notifications to authenticated;
grant insert on attachments to authenticated;
grant insert, update, delete on weekly_hours, blocked_dates to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function check_class_code(text) to anon, authenticated;
grant execute on function is_teacher(), is_approved(), can_see_ticket(uuid), open_slots(date,date),
  create_ticket(ticket_category,text,text,timestamptz), book_time(uuid,timestamptz), confirm_time(uuid), cancel_time(uuid),
  reply(uuid,text,boolean), reopen_ticket(uuid), accept_ticket(uuid), decline_ticket(uuid,text), offer_time(uuid,timestamptz),
  resolve_ticket(uuid), set_enrolment(uuid,text), new_class_code() to authenticated;

-- ---------- attachment storage (private bucket) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 5242880, array['image/png','image/jpeg','application/pdf']);

create function ticket_of_path(p text) returns uuid language sql immutable as
$$ select case when split_part(p,'/',1) ~ '^[0-9a-f-]{36}$' then split_part(p,'/',1)::uuid end $$;
create policy read_files on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.can_see_ticket(public.ticket_of_path(name)));
create policy add_files on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.can_see_ticket(public.ticket_of_path(name)));
