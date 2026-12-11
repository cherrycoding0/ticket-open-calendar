-- 11차: 공연 숨기기 (admin). 숨긴 공연은 화면(캘린더·리스트·임박한 일정)에서 빠지고, 수집기는 기존 공연의 hidden을 건드리지 않는다.
-- 기존 테이블의 컬럼 추가라 RLS·GRANT는 테이블 단위로 이미 적용됨(anon 조회, admin 쓰기).
alter table shows add column if not exists hidden boolean not null default false;
create index if not exists shows_hidden on shows (hidden) where hidden;
