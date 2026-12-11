-- 14차: 취소 수수료 값을 규칙에 둔다. 화면·구글 캘린더 제목의 "(수수료 …)" 괄호는 이 값으로 만든다(하드코딩 안 함).
--  - fee_flat: 장당 정액(원), fee_pct: 티켓금액의 %. 그 지점(그날·그 시각)까지 적용되는 수수료. 둘 다 null이면 괄호 없이 표시.
--  - 공연별 덮어쓰기(show_id 있는 행)에 값이 있으면 그 값이 우선.
-- 기존 테이블 컬럼 추가라 RLS·GRANT는 그대로(anon 조회).
alter table refund_rules add column if not exists fee_flat int;
alter table refund_rules add column if not exists fee_pct numeric;

-- NOL·티켓링크 기본값(상품 페이지 수수료 표): ~10일 전 장당 4,000원, 9~7일 전 10%, 6~3일 전 20%, 2일 전~마감 30%
update refund_rules set fee_flat = 4000, fee_pct = null where show_id is null and vendor_id in ('nol', 'ticketlink') and rule_key = 'before_show_10d';
update refund_rules set fee_flat = null, fee_pct = 10   where show_id is null and vendor_id in ('nol', 'ticketlink') and rule_key = 'before_show_7d';
update refund_rules set fee_flat = null, fee_pct = 20   where show_id is null and vendor_id in ('nol', 'ticketlink') and rule_key = 'before_show_3d';
update refund_rules set fee_flat = null, fee_pct = 30   where show_id is null and vendor_id in ('nol', 'ticketlink') and rule_key = 'cancel_deadline';
