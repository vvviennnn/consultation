-- Run after 0005 in the Supabase SQL editor. Lets a teacher set a consultation with a student.
begin;
alter table tickets add column by_teacher boolean not null default false;

create function teacher_book(student uuid, p_topic text, p_note text, p_slot timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if not is_teacher() or not exists (select 1 from enrolments where student_id = student and teacher_id = auth.uid() and status = 'approved')
  then raise exception 'Not allowed'; end if;
  perform require_open_slot(p_slot);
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
commit;
