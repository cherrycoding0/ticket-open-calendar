-- 9차: 8차에서 "[단독판매] 티켓오픈 안내"처럼 공지 제목에 공연명이 없던 공연이 "단독판매"로 채워진 것을 본문 공연명으로 보정
-- 본문(vendor_notices.raw->>'body_text')의 "공연명: X" 또는 "티켓오픈 안내입니다" 바로 윗줄을 쓴다. 수집기도 같은 규칙으로 고쳤다.
with fix as (
  select s.id,
    coalesce(
      (regexp_match(n.raw->>'body_text', '공연명\s*[:：]\s*([^\n]+)'))[1],
      (regexp_match(n.raw->>'body_text', '\n[ \t\u200b]*([^\n]*\S)[ \t\u200b]*\n[ \t\u200b]*티켓\s*오픈\s*안내입니다'))[1]
    ) as new_title
  from shows s join vendor_notices n on n.show_id = s.id
  where s.title in ('단독판매', '') and n.vendor_id = 'ticketlink'
)
update shows s set title = trim(replace(f.new_title, E'\u200b', ''))
from fix f where f.id = s.id and coalesce(trim(f.new_title), '') <> '';

-- 확인: "단독판매"가 남아 있지 않아야 함
select id, title, venue from shows where title in ('단독판매', '') or title is null;
