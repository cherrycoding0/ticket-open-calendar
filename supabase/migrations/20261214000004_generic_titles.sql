-- 21차: 공연명이 아닌 일반 단어 제목 정리 (2026-12-14). 우리 테이블(shows, vendor_notices)만. 새 컬럼 없음 → GRANT 불필요.
-- 수집기(ticketlink.js isGenericTitle)와 같은 규칙. admin이 고친 제목은 일반 단어가 아니므로 조건에 걸리지 않는다(일반 단어인 행만 바꾼다).

-- 1) 목록: 제목이 일반 단어·빈 값인 공연(숨김·합쳐진 것 포함, hidden 표시)
with generic as (
  select s.id, s.title, s.venue, s.hidden, s.merged_into_id is not null as merged, s.created_at
  from shows s
  where coalesce(s.title, '') ~* '^\s*[\[(<〈【]?\s*(공연\s*정보|단독\s*판매|티켓\s*오픈(\s*안내)?|오픈\s*안내|예매\s*안내|안내|공지(\s*사항)?|티켓|공연|콘서트|팬미팅|선예매|일반\s*예매|티켓팅|티켓\s*판매)?\s*[\])>〉】]?\s*$'
)
select g.*, (select string_agg(l.vendor_id || ' ' || l.product_url, ' / ') from show_links l where l.show_id = g.id) as links
from generic g order by g.created_at;

-- 2) 미리보기: 공지 본문(vendor_notices.raw: 티켓링크 body_text / 멜론 body / NOL notice.title)에서 수집기 규칙으로 다시 뽑은 제목
--    순서: "공연명: X" → 같은 줄 "<X> 티켓오픈 안내입니다" → "티켓오픈 안내입니다" 바로 윗줄
create or replace function pg_temp.tk_title_from_body(body text) returns text language sql immutable as $$
  select nullif(btrim(regexp_replace(coalesce(
    (regexp_match(body, '공연명\s*[:：]\s*([^\n]+)'))[1],
    (regexp_match(body, '^[ \t\u200b]*(.+?)[ \t\u200b]*티켓\s*오픈\s*안내\s*입니다', 'n'))[1],
    (regexp_match(body, '\n[ \t\u200b]*([^\n]*\S)[ \t\u200b]*\n[ \t\u200b]*티켓\s*오픈\s*안내입니다'))[1]
  ), '^[<〈《「]|[>〉》」]$', '', 'g')), '')
$$;
with generic as (
  select s.id, s.title from shows s
  where coalesce(s.title, '') ~* '^\s*[\[(<〈【]?\s*(공연\s*정보|단독\s*판매|티켓\s*오픈(\s*안내)?|오픈\s*안내|예매\s*안내|안내|공지(\s*사항)?|티켓|공연|콘서트|팬미팅|선예매|일반\s*예매|티켓팅|티켓\s*판매)?\s*[\])>〉】]?\s*$'
), picked as (
  select g.id, g.title as old_title, n.vendor_id, n.vendor_notice_id,
         pg_temp.tk_title_from_body(coalesce(n.raw->>'body_text', n.raw->>'body', n.raw->'notice'->>'title')) as new_title
  from generic g join vendor_notices n on n.show_id = g.id
)
select * from picked order by id;

-- 3) 적용: 다시 뽑은 제목이 있고 그것도 일반 단어가 아닐 때만. (미리보기 결과를 본 뒤 실행)
with generic as (
  select s.id from shows s
  where coalesce(s.title, '') ~* '^\s*[\[(<〈【]?\s*(공연\s*정보|단독\s*판매|티켓\s*오픈(\s*안내)?|오픈\s*안내|예매\s*안내|안내|공지(\s*사항)?|티켓|공연|콘서트|팬미팅|선예매|일반\s*예매|티켓팅|티켓\s*판매)?\s*[\])>〉】]?\s*$'
), picked as (
  select distinct on (g.id) g.id,
         pg_temp.tk_title_from_body(coalesce(n.raw->>'body_text', n.raw->>'body', n.raw->'notice'->>'title')) as new_title
  from generic g join vendor_notices n on n.show_id = g.id
  order by g.id, n.detail_fetched_at desc nulls last
)
update shows s set title = p.new_title
from picked p
where s.id = p.id and p.new_title is not null
  and p.new_title !~* '^\s*[\[(<〈【]?\s*(공연\s*정보|단독\s*판매|티켓\s*오픈(\s*안내)?|오픈\s*안내|예매\s*안내|안내|공지(\s*사항)?|티켓|공연|콘서트|팬미팅|선예매|일반\s*예매|티켓팅|티켓\s*판매)?\s*[\])>〉】]?\s*$';

-- 확인
select id, title, hidden from shows where id in (select id from shows where title = '공연정보' or updated_at > now() - interval '1 minute');
