-- 20차: 멜론 방청 신청 공지 숨김 + 천둥구름 팬미팅 정리 (2026-12-14). 우리 테이블(shows, vendor_notices)만. 새 컬럼 없음 → GRANT 불필요.
-- 1) EBS 스페이스 공감(방청 신청) 6건: 공연 숨김, 공지는 ok+메모(수집기도 이제 제목으로 걸러 상세를 열지 않는다)
update shows s set hidden = true
where s.title like 'EBS 스페이스 공감%' and not s.hidden
  and exists (select 1 from show_links l where l.show_id = s.id and l.vendor_id = 'melon');
update vendor_notices set parse_status = 'ok', parse_error = '방청 신청 공지 → 숨김'
where vendor_id = 'melon' and title like '%스페이스 공감%';

-- 2) 천둥구름 비바람 FANMEETING TOUR in SEOUL(csoonId 11783): 저장된 raw에 본문이 없어(공연일시·공연시간·공연장소 줄만) 원문 확인 불가.
--    오픈 2026-02-23 19:00, 공연일시 줄 미검출(머리글 형식) → 공연은 지난 것으로 보고 숨김. 수집기는 이제 본문 앞 3000자를 raw.body에 저장한다.
select vendor_notice_id, parse_error, raw->>'when' as 공연일시, raw->>'time' as 공연시간, raw->>'venue' as 공연장소
from vendor_notices where vendor_id = 'melon' and vendor_notice_id = '11783';
update shows s set hidden = true
where not s.hidden and exists (select 1 from show_links l where l.show_id = s.id and l.vendor_id = 'melon' and l.notice_url like '%csoonId=11783');
update vendor_notices set parse_status = 'ok', parse_error = coalesce(parse_error, '') || ' → 오픈 2026-02-23 지난 공연, 숨김'
where vendor_id = 'melon' and vendor_notice_id = '11783';

-- 확인
select id, title, hidden from shows s where exists (select 1 from show_links l where l.show_id = s.id and l.vendor_id = 'melon') order by created_at desc;
