-- 15차: 멜론 티켓오픈 공지 조회수. 멜론에는 NOL "N명 찜" 같은 숫자가 없어서 인기 기준으로 목록 조회수를 쓴다.
--  - 수집기(melon.js)가 실행마다 목록(콘서트·팬클럽 1페이지)에 보이는 공지의 조회수를 그 공지의 공연에 갱신(추가 요청 없음).
--  - 화면 "찜·조회 1,000 이상" 필터: 찜 수 또는 멜론 조회수 중 하나라도 기준 이상이면 통과.
-- 기존 테이블 컬럼 추가라 RLS·GRANT는 그대로(anon 조회, 수집기는 service 키).
alter table shows add column if not exists melon_views int;
alter table shows add column if not exists melon_views_at timestamptz;
