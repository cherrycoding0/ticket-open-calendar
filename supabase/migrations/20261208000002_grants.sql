-- 3차: 테이블 권한 부여 (우리 객체만)
-- 이 프로젝트는 SQL 에디터로 만든 테이블에 API 역할 권한이 자동으로 붙지 않아
-- 수집기(service_role)가 "permission denied for table collect_runs" (42501)로 실패했다.
-- RLS 정책은 1차 마이그레이션 그대로이며, 여기서는 역할별 GRANT만 추가한다.

-- 수집기: service_role은 RLS를 우회하므로 우리 테이블 전체에 CRUD
grant select, insert, update, delete on
  vendors, shows, show_dates, show_links, schedules, refund_rules, vendor_notices, collect_runs, admin_users
  to service_role;

-- 화면(anon): 화면용 테이블과 뷰만 조회. 실제 허용 범위는 RLS가 결정
grant select on vendors, shows, show_dates, show_links, schedules, refund_rules, calendar_items to anon;

-- 로그인 사용자(authenticated): 조회 + 쓰기 권한. RLS로 admin만 통과
grant select, insert, update, delete on
  vendors, shows, show_dates, show_links, schedules, refund_rules, vendor_notices, collect_runs
  to authenticated;
grant select on admin_users, calendar_items to authenticated;
