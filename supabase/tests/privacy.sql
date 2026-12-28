\set ON_ERROR_STOP on
create function public.expect_fail(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'PASS % (%)', label, sqlerrm; return; end;
  raise exception 'FAIL %: statement succeeded', label;
end $$;
create function public.expect(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL %', label; end if; raise notice 'PASS %', label; end $$;
grant execute on function public.expect_fail(text,text), public.expect(boolean,text) to authenticated, anon;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a','teacher@x.test','{"full_name":"Teacher"}');
select make_teacher('teacher@x.test');
select join_code as code from class_secret \gset
insert into auth.users values ('00000000-0000-0000-0000-000000000001','ana@x.test', jsonb_build_object('full_name','Ana','class_code',:'code'));
insert into auth.users values ('00000000-0000-0000-0000-000000000002','ben@x.test', jsonb_build_object('full_name','Ben','class_code',:'code'));
select expect_fail($$insert into auth.users values (gen_random_uuid(),'z@x.test','{"class_code":"NOPE"}')$$, 'wrong class code refused');
insert into open_days (teacher_id,day,start_time,end_time) select '00000000-0000-0000-0000-00000000000a',current_date+d,'09:00','11:00' from generate_series(0,10) d;

set role authenticated;
set test.uid = '00000000-0000-0000-0000-000000000001';
select expect_fail($$select create_ticket('concern','t','d')$$, 'unapproved student cannot file');
select expect((select count(*) from open_slots(current_date, current_date+7)) = 0, 'unapproved student sees no slots');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select set_enrolment('00000000-0000-0000-0000-000000000001','approved');
select set_enrolment('00000000-0000-0000-0000-000000000002','approved');

set test.uid = '00000000-0000-0000-0000-000000000001';
select starts_at as slot from open_slots(current_date+2, current_date+2) limit 1 \gset
select create_ticket('concern','Seat','I cannot see the board', :'slot') as ana \gset
set test.uid = '00000000-0000-0000-0000-000000000002';
select expect((select count(*) from tickets) = 0, 'Ben cannot see Ana ticket');
select expect((select count(*) from consultations) = 0, 'Ben cannot see Ana booking');
select expect((select count(*) from status_history) = 0, 'Ben cannot see Ana history');
select expect((select count(*) from profiles) = 2, 'Ben sees only self and teacher');
select expect((select count(*) from class_secret) = 0, 'students cannot read class code');
select expect(not exists(select 1 from open_slots(current_date+2,current_date+2) where starts_at = :'slot'), 'taken slot hidden');
select expect_fail(format($$select create_ticket('class','t','d',%L)$$, :'slot'), 'no double booking');
select expect((select count(*) from tickets) = 0, 'failed booking leaves no ticket');
select expect_fail(format($$select reply(%L,'hi')$$, :'ana'), 'Ben cannot reply to Ana');
select expect_fail(format($$select cancel_time(%L)$$, :'ana'), 'Ben cannot cancel Ana booking');
select expect_fail(format($$select accept_ticket(%L)$$, :'ana'), 'student cannot accept');
select expect_fail($$update profiles set role='teacher'$$, 'cannot promote self');
select expect_fail($$select make_teacher('ben@x.test')$$, 'cannot call make_teacher');
select expect_fail(format($$select set_status(%L,'resolved')$$, :'ana'), 'cannot call internal set_status');
select expect_fail(format($$select hold_slot(%L, now(), 'confirmed')$$, :'ana'), 'cannot call internal hold_slot');
select expect_fail($$insert into tickets (student_id,category,topic,description,reply_due) values (auth.uid(),'class','a','b',now())$$, 'no direct ticket insert');
select expect_fail(format($$insert into storage.objects values ('attachments', %L)$$, :'ana' || '/x.png'), 'Ben cannot upload to Ana ticket');

set test.uid = '00000000-0000-0000-0000-00000000000a';
select reply(:'ana','note to self', true);
select accept_ticket(:'ana');
select expect((select state from consultations where ticket_id = :'ana') = 'confirmed', 'accept confirms booking');
select expect_fail(format($$select decline_ticket(%L,'  ')$$, :'ana'), 'decline needs reason');
select starts_at as slot2 from open_slots(current_date+3, current_date+3) limit 1 \gset
select offer_time(:'ana', :'slot2');
set test.uid = '00000000-0000-0000-0000-000000000001';
select expect((select count(*) from messages) = 0, 'private note hidden from student');
select confirm_time(:'ana');
select expect((select status from tickets where id = :'ana') = 'accepted', 'student confirms new time');
select expect((select count(*) from notifications) > 0, 'student notified');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select resolve_ticket(:'ana');
select expect_fail(format($$select accept_ticket(%L)$$, :'ana'), 'closed ticket cannot be accepted');
set test.uid = '00000000-0000-0000-0000-000000000001';
select reopen_ticket(:'ana');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select set_enrolment('00000000-0000-0000-0000-000000000001','removed');
set test.uid = '00000000-0000-0000-0000-000000000001';
select expect((select count(*) from tickets) = 0, 'removed student loses access');
reset role; set role anon; set test.uid = '';
select expect_fail($$select * from tickets$$, 'signed out cannot read tickets');
select expect_fail($$select * from open_slots(current_date, current_date)$$, 'signed out cannot list slots');

-- a second teacher has a separate class
reset role; reset test.uid;
insert into auth.users values ('00000000-0000-0000-0000-00000000000b','teacher2@x.test','{"full_name":"Second Teacher"}');
select make_teacher('teacher2@x.test');
select join_code as code2 from class_secret where teacher_id = '00000000-0000-0000-0000-00000000000b' \gset
insert into open_days (teacher_id,day,start_time,end_time) select '00000000-0000-0000-0000-00000000000b',current_date+d,'09:00','11:00' from generate_series(0,10) d;
insert into auth.users values ('00000000-0000-0000-0000-000000000003','gina@x.test','{"full_name":"Gina"}');
select expect(:'code' <> :'code2', 'each teacher has their own code');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-000000000003';
select expect_fail($$select join_class('NOPE')$$, 'wrong code cannot join');
select join_class(:'code2');
select expect((select status from enrolments) = 'waiting', 'Google account joins and waits for approval');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect((select count(*) from enrolments where student_id = '00000000-0000-0000-0000-000000000003') = 0, 'first teacher cannot see other class');
select expect_fail($$select set_enrolment('00000000-0000-0000-0000-000000000003','approved')$$, 'cannot approve another class''s student');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select set_enrolment('00000000-0000-0000-0000-000000000003','approved');
select expect((select count(*) from tickets) = 0, 'second teacher sees no tickets from the first class');
select expect((select count(*) from class_secret) = 1, 'teacher reads only own code');
select expect((select count(*) from classroom) = 1, 'teacher reads only own class');
select expect((select count(*) from open_days) = 11, 'teacher reads only own hours');
select expect((select count(*) from open_slots(current_date+5,current_date+5)) <= 4 and (select bool_and(ends_at - starts_at = interval '30 minutes') from open_slots(current_date+1,current_date+9)), 'slots are 30 minutes');
select expect((select bool_and(starts_at > now()) from open_slots(current_date,current_date+9)), 'no past times');
set test.uid = '00000000-0000-0000-0000-000000000002';
select starts_at as same from open_slots(current_date+5, current_date+5) limit 1 \gset
select create_ticket('class','Notes','I missed a lesson', :'same') as ben \gset
set test.uid = '00000000-0000-0000-0000-000000000003';
select expect((select count(*) from open_slots(current_date+5,current_date+5) where starts_at = :'same') = 1, 'same hour is still open with the other teacher');
select create_ticket('concern','About a teacher','private', :'same') as gina \gset
set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect((select count(*) from tickets where id = :'gina') = 0, 'first teacher cannot see the other class ticket');
select expect_fail(format($$select reply(%L,'hi')$$, :'gina'), 'first teacher cannot reply to it');
select expect_fail(format($$select accept_ticket(%L)$$, :'gina'), 'first teacher cannot accept it');
select expect((select count(*) from notifications where ticket_id = :'gina') = 0, 'first teacher not notified');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect((select count(*) from tickets) = 1, 'second teacher sees own ticket');
select expect((select count(*) from notifications where ticket_id = :'gina') = 1, 'second teacher notified');
set test.uid = '00000000-0000-0000-0000-000000000001';
select expect_fail(format($$select join_class(%L)$$, :'code'), 'removed student cannot rejoin the same class');
select join_class(:'code2');
select expect((select status from enrolments where teacher_id = '00000000-0000-0000-0000-00000000000b') = 'waiting', 'declined student can ask to join another class');

-- details, photos, cancelling
set test.uid = '00000000-0000-0000-0000-000000000003';
insert into profile_details (user_id, section, guardian_mobile) values ('00000000-0000-0000-0000-000000000003','Sampaguita','0900');
insert into storage.objects values ('avatars','00000000-0000-0000-0000-000000000003/a.jpg');
update profiles set avatar_path = '00000000-0000-0000-0000-000000000003/a.jpg' where id = '00000000-0000-0000-0000-000000000003';
select expect_fail($$insert into storage.objects values ('avatars','00000000-0000-0000-0000-00000000000b/x.jpg')$$, 'cannot upload a photo for someone else');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect((select count(*) from profile_details) = 1 and (select count(*) from storage.objects where bucket_id='avatars') = 1, 'own teacher sees details and photo');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect((select count(*) from profile_details) = 0 and (select count(*) from storage.objects where bucket_id='avatars') = 0, 'other teacher sees neither');
select expect_fail(format($$select cancel_ticket(%L)$$, :'gina'), 'teacher cannot cancel a student ticket');
set test.uid = '00000000-0000-0000-0000-000000000002';
select expect_fail(format($$select cancel_ticket(%L)$$, :'gina'), 'cannot cancel a classmate ticket');
set test.uid = '00000000-0000-0000-0000-000000000003';
select reply(:'gina', 'hello');
select cancel_ticket(:'gina');
select expect((select count(*) from tickets where id = :'gina') = 0 and (select count(*) from messages where ticket_id = :'gina') = 0, 'cancelled ticket and chat gone for student');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect((select count(*) from tickets) = 0 and (select count(*) from messages) = 0, 'and gone for teacher');
select expect((select count(*) from notifications where type = 'ticket_cancelled' and actor_id = '00000000-0000-0000-0000-000000000003') = 1, 'teacher told who cancelled');
select expect_fail(format($$select accept_ticket(%L)$$, :'gina'), 'cannot accept a cancelled ticket');

-- teacher books a student
set test.uid = '00000000-0000-0000-0000-00000000000b';
select starts_at as free from open_slots(current_date+6, current_date+6) limit 1 \gset
select teacher_book('00000000-0000-0000-0000-000000000003', 'Project check', '', :'free') as set1 \gset
select expect((select by_teacher from tickets where id = :'set1'), 'teacher can book own student');
select expect_fail(format($$select teacher_book('00000000-0000-0000-0000-000000000002','x','',%L)$$, :'free'), 'cannot book another class''s student');
set test.uid = '00000000-0000-0000-0000-000000000003';
select expect((select count(*) from notifications where ticket_id = :'set1' and type = 'consultation_set') = 1, 'student notified');
select expect_fail(format($$select teacher_book('00000000-0000-0000-0000-000000000003','x','',%L)$$, :'free'), 'student cannot use teacher booking');
select confirm_time(:'set1');
select expect((select state from consultations where ticket_id = :'set1') = 'confirmed', 'student confirms the teacher time');

-- one student in two classes
set test.uid = '00000000-0000-0000-0000-000000000003';
select join_class(:'code');
select expect_fail(format($$select join_class(%L)$$, :'code'), 'cannot ask twice');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select set_enrolment('00000000-0000-0000-0000-000000000003','approved');
select expect((select count(*) from tickets where id = :'set1') = 0, 'first teacher does not see the second class ticket');
set test.uid = '00000000-0000-0000-0000-000000000003';
select expect((select count(*) from enrolments where status = 'approved') = 2, 'student is in two classes');
select expect((select count(*) from classroom) = 2, 'student reads both classes');
select expect_fail($$select create_ticket('class','x','y')$$, 'must choose a class when in two');
select create_ticket('class','For first teacher','y', null, '00000000-0000-0000-0000-00000000000a') as two \gset
select expect((select teacher_id from tickets where id = :'two') = '00000000-0000-0000-0000-00000000000a', 'ticket goes to the chosen teacher');
select expect((select count(*) from open_slots(current_date+7, current_date+7, '00000000-0000-0000-0000-00000000000a')) > 0, 'sees chosen teacher times');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect((select count(*) from tickets where id = :'two') = 0, 'second teacher does not see it');
