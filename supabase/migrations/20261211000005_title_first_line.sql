-- 10차: 9차 규칙("공연명:" / "티켓오픈 안내입니다" 윗줄)이 본문 형식과 안 맞아 0행이었던 경우의 보정
-- 규칙: 본문 줄 중 빈 줄·인사말·"티켓"/"안내"가 들어간 줄을 뺀 첫 줄을 공연명으로 쓴다. 먼저 미리보기, 그다음 갱신, 마지막 확인.

-- 미리보기: 본문 앞 8줄 (어떤 줄이 공연명인지 눈으로 확인)
select s.id, s.title, t.ord, t.line
from shows s join vendor_notices n on n.show_id = s.id
cross join lateral regexp_split_to_table(replace(n.raw->>'body_text', E'\u200b', ''), E'\n') with ordinality as t(line, ord)
where s.title in ('단독판매', '') and n.vendor_id = 'ticketlink' and t.ord <= 8
order by s.id, t.ord;

with body as (
  select s.id, t.line, t.ord
  from shows s join vendor_notices n on n.show_id = s.id
  cross join lateral regexp_split_to_table(replace(n.raw->>'body_text', E'\u200b', ''), E'\n') with ordinality as t(line, ord)
  where s.title in ('단독판매', '') and n.vendor_id = 'ticketlink'
), cand as (
  select distinct on (id) id, trim(line) as new_title
  from body
  where trim(line) <> '' and line !~ '안녕하세요|티켓링크|티켓\s*오픈|안내|^\s*[\[\-■●▶]' 
  order by id, ord
)
update shows s set title = c.new_title
from cand c where c.id = s.id and c.new_title <> '';

-- 확인: 0행이어야 함
select id, title, venue from shows where title in ('단독판매', '') or title is null;
