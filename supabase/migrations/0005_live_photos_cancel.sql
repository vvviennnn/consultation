-- Run after 0004 in the Supabase SQL editor.
-- Live updates, profile photos and details, richer notifications, and cancelling a ticket.
begin;

-- ---------- profile photo and details ----------
alter table profiles add column avatar_path text check (avatar_path like id::text || '/%');
grant update (avatar_path) on profiles to authenticated;

create table profile_details (
  user_id uuid primary key references profiles on delete cascade,
  section text check (char_length(section) <= 60),
  student_number text check (char_length(student_number) <= 30),
  mobile text check (char_length(mobile) <= 30),
  guardian_name text check (char_length(guardian_name) <= 80),
  guardian_mobile text check (char_length(guardian_mobile) <= 30),
  about text check (char_length(about) <= 300)
);
alter table profile_details enable row level security;
-- Only the owner and, for a student, that student's teacher.
create policy read_details on profile_details for select to authenticated using (
  user_id = auth.uid() or (is_teacher() and exists (select 1 from enrolments e where e.student_id = user_id and e.teacher_id = auth.uid())));
create policy add_details on profile_details for insert to authenticated with check (user_id = auth.uid());
create policy edit_details on profile_details for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on profile_details from anon, authenticated;
grant select, insert, update on profile_details to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/png','image/jpeg','image/webp']);
-- A photo is visible to whoever may see that person's profile.
create policy read_avatars on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and exists (select 1 from public.profiles p where p.id::text = split_part(name, '/', 1)));
create policy add_avatar on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);
create policy drop_avatar on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

-- ---------- notifications ----------
alter table notifications add column actor_id uuid references profiles on delete set null;
alter table notifications alter column actor_id set default auth.uid();
create policy drop_notifications on notifications for delete to authenticated using (user_id = auth.uid());
grant delete on notifications to authenticated;

-- ---------- cancelling a ticket ----------
-- The ticket and its conversation disappear for both sides. The rows stay in the database.
alter table tickets add column cancelled_at timestamptz;
drop policy read_tickets on tickets;
create policy read_tickets on tickets for select to authenticated using (
  cancelled_at is null and ((teacher_id = auth.uid() and is_teacher()) or (student_id = auth.uid() and is_approved())));

create or replace function can_see_ticket(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from tickets where id = t and cancelled_at is null and (
    (teacher_id = auth.uid() and is_teacher()) or (student_id = auth.uid() and is_approved())))
$$;

create or replace function require_teacher_open(t uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not is_teacher() then raise exception 'Not allowed'; end if;
  select student_id, status into r from tickets where id = t and teacher_id = auth.uid() and cancelled_at is null for update;
  if r.student_id is null then raise exception 'Ticket not found'; end if;
  if r.status in ('declined','resolved') then raise exception 'This ticket is closed'; end if;
  return r.student_id;
end $$;

create function cancel_ticket(t uuid) returns void language plpgsql security definer set search_path = public as $$
declare who uuid;
begin
  if is_teacher() or not can_see_ticket(t) then raise exception 'Not allowed'; end if;
  update tickets set cancelled_at = now(), updated_at = now() where id = t returning teacher_id into who;
  update consultations set state = 'cancelled' where ticket_id = t and state in ('requested','offered','confirmed');
  delete from notifications where ticket_id = t;
  insert into notifications (user_id, type) values (who, 'ticket_cancelled');
end $$;
revoke execute on function cancel_ticket(uuid) from public, anon;
grant execute on function cancel_ticket(uuid) to authenticated;

-- ---------- live updates (row level security still applies) ----------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['notifications','tickets','messages','consultations','enrolments','open_days'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
commit;
