-- Run after 0001 in the Supabase SQL editor.

-- 1. More than one teacher. Every teacher sees the whole class and shares one consultation schedule.
drop index one_teacher;
create function notify_teachers(t uuid, kind text) returns void language sql security definer set search_path = public as
$$ insert into notifications (user_id, ticket_id, type) select id, t, kind from profiles where role = 'teacher' and id is distinct from auth.uid() $$;
revoke execute on function notify_teachers(uuid, text) from public, anon, authenticated;

-- notify() with no recipient used to mean "the teacher": the old callers pass teacher_id(), so
-- send those to every teacher.
create or replace function notify(who uuid, t uuid, kind text) returns void language plpgsql security definer set search_path = public as $$
begin
  if who is null then return; end if;
  if exists (select 1 from profiles where id = who and role = 'teacher') then
    perform notify_teachers(t, kind);
  else
    insert into notifications (user_id, ticket_id, type) values (who, t, kind);
  end if;
end $$;
create or replace function teacher_id() returns uuid language sql stable security definer set search_path = public as
$$ select id from profiles where role = 'teacher' order by created_at limit 1 $$;

-- 2. Accounts made with Google have no class code yet, so they enter it after signing in.
create function join_class(code text) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or is_teacher() then raise exception 'Not allowed'; end if;
  if not check_class_code(code) then raise exception 'That class code is not right. Ask your teacher for the current one.'; end if;
  -- A removed student already has a row, so this cannot bring them back.
  insert into enrolments (student_id) values (auth.uid()) on conflict do nothing;
end $$;
revoke execute on function join_class(text) from public, anon;
grant execute on function join_class(text) to authenticated;

-- 3. The site's name.
alter table classroom alter column name set default 'Isumbong mo kay Sir';
update classroom set name = 'Isumbong mo kay Sir' where name = 'Our class';
