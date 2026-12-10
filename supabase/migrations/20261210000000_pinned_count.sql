-- 4차: 예매처 찜 수 (NOL pinned-count API). 우리 테이블(shows)에만 컬럼 추가. 기존 GRANT가 테이블 단위라 추가 권한 불필요.
alter table shows
  add column pinned_count integer,          -- 마지막으로 확인한 찜 수 (null = 아직 조회 안 함)
  add column pinned_count_at timestamptz;   -- 그 시각
