-- admin 등록 (한 번만). 먼저 Supabase 대시보드 Authentication → Users → Add user 로 이메일+비밀번호 계정을 만든 뒤(Auto Confirm 체크),
-- 아래 이메일을 바꿔 SQL Editor에서 실행한다. 방명록 프로젝트의 다른 테이블은 건드리지 않는다.
insert into public.admin_users (user_id)
select id from auth.users where email = 'ADMIN@EMAIL.HERE'
on conflict do nothing;

-- 확인: 1행이면 등록됨
select u.email, a.* from public.admin_users a join auth.users u on u.id = a.user_id;
