-- 8차: 빈 제목으로 들어간 공연 보정 (티켓링크 공지 "[공연명] 티켓오픈"에서 대괄호 안이 제목인데 깎여 나간 경우)
-- 수집기는 고쳤고(cleanTitle), 이미 들어간 행만 원문 공지 제목으로 채운다
update shows s
set title = trim(regexp_replace(regexp_replace(n.title, '^\[([^\]]+)\]\s*', '\1 '), '\s*(티켓\s*오픈\s*안내|티켓\s*오픈|예매\s*안내)\s*$', ''))
from vendor_notices n
where n.show_id = s.id and coalesce(s.title, '') = '' and coalesce(n.title, '') <> '';

-- 확인: 0행이어야 함
select id, title, venue from shows where coalesce(title, '') = '';
