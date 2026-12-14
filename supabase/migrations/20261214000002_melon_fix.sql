-- 19차: 멜론 needs_review 4건 정리 (2026-12-14). 우리 테이블(show_dates, vendor_notices)만. 새 테이블·컬럼 없음 → GRANT 불필요.
-- 1) 저장된 원문 줄 확인(공지 본문 전체는 저장하지 않고 raw에 공연일시·공연시간·공연장소 줄만 있다)
select vendor_notice_id, title, parse_error, raw->>'when' as 공연일시, raw->>'time' as 공연시간, raw->>'venue' as 공연장소
from vendor_notices where vendor_id = 'melon' and parse_status = 'needs_review' order by vendor_notice_id;

-- 2) 오전/오후 없이 "5시"로 적힌 회차가 05:00으로 저장된 것 → 오후(17:00)로. 파서도 같은 규칙(오전/오후 없는 1~8시는 오후)으로 고쳤다.
--    멜론만 걸린 공연의, admin이 잠그지 않은, KST 01~08시 회차만.
update show_dates sd set starts_at = sd.starts_at + interval '12 hours'
from shows s
where s.id = sd.show_id and not sd.locked and not sd.date_only
  and extract(hour from sd.starts_at at time zone 'Asia/Seoul') between 1 and 8
  and exists (select 1 from show_links l where l.show_id = s.id and l.vendor_id = 'melon')
  and not exists (select 1 from show_links l where l.show_id = s.id and l.vendor_id <> 'melon');

-- 3) 오전/오후 불명확 메모만 남은 공지는 ok로(공연장 없음 등 다른 사유가 있으면 그대로 needs_review)
update vendor_notices set parse_status = 'ok'
where vendor_id = 'melon' and parse_status = 'needs_review'
  and parse_error ~ '오전/오후 불명확' and parse_error !~ '공연장 없음|해석 실패|공연일시 없음|합치기 후보|상품 id 없음';

-- 확인
select vendor_notice_id, parse_status, parse_error from vendor_notices where vendor_id = 'melon' order by vendor_notice_id;
