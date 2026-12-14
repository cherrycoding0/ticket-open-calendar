-- 17차: 시간 미정 회차 재확인 시각. 수집기가 공연마다 하루 1번만 상품 페이지(또는 공지)를 다시 읽도록 기록한다.
-- shows는 anon/authenticated select, admin 쓰기, service_role 전체 GRANT가 테이블 단위로 이미 있어 새 컬럼에 추가 GRANT 불필요(명시용으로 다시 부여).
alter table shows add column if not exists time_checked_at timestamptz;
grant select on shows to anon, authenticated;
grant all on shows to service_role;
