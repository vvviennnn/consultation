\set ON_ERROR_STOP on
create function public.expect_fail(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'PASS % (%)', label, sqlerrm; return; end;
  raise exception 'FAIL %: statement succeeded', label;
end $$;
create function public.expect(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL %', label; end if; raise notice 'PASS %', label; end $$;
grant execute on function public.expect_fail(text,text), public.expect(boolean,text) to authenticated, anon;

select join_code as code from class_secret \gset
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','teacher@x.test','{"full_name":"Teacher"}');
select make_teacher('teacher@x.test');
insert into auth.users values ('00000000-0000-0000-0000-000000000001','ana@x.test', jsonb_build_object('full_name','Ana','class_code',:'code'));
insert into auth.users values ('00000000-0000-0000-0000-000000000002','ben@x.test', jsonb_build_object('full_name','Ben','class_code',:'code'));
select expect_fail($$insert into auth.users values (gen_random_uuid(),'z@x.test','{"class_code":"NOPE"}')$$, 'wrong class code refused');
insert into weekly_hours (weekday,start_time,end_time) select d,'09:00','11:00' from generate_series(0,6) d;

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

-- more than one teacher, and joining after a Google sign-in
reset role; reset test.uid;
insert into auth.users values ('00000000-0000-0000-0000-00000000000b','teacher2@x.test','{"full_name":"Second Teacher"}');
select make_teacher('teacher2@x.test');
insert into auth.users values ('00000000-0000-0000-0000-000000000003','gina@x.test','{"full_name":"Gina"}');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-000000000003';
select expect_fail($$select join_class('NOPE')$$, 'wrong code cannot join');
select join_class(:'code');
select expect((select status from enrolments) = 'waiting', 'Google account joins and waits for approval');
select expect_fail($$select create_ticket('class','t','d')$$, 'still needs approval');
set test.uid = '00000000-0000-0000-0000-000000000002';
select create_ticket('class','Notes','I missed a lesson') as ben \gset
select expect_fail(format($$select notify_teachers(%L,'x')$$, :'ben'), 'cannot call internal notify_teachers');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect((select count(*) from tickets where id = :'ben') = 1, 'second teacher sees tickets');
select expect((select count(*) from notifications where ticket_id = :'ben') = 1, 'second teacher notified');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect((select count(*) from notifications where ticket_id = :'ben') = 1, 'first teacher notified');
set test.uid = '00000000-0000-0000-0000-000000000001';
select join_class(:'code');
select expect((select status from enrolments) = 'removed', 'removed student cannot rejoin');
