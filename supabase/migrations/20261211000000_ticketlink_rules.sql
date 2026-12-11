-- 5차: 티켓링크 수집 준비 + 멜론 취소표 규칙 기본값.
-- 우리 테이블(vendors, refund_rules)의 행만 넣고 고친다. 새 테이블·컬럼 없음 → GRANT 추가 불필요.
-- 공연별 덮어쓰기: refund_rules에 show_id를 채운 같은 rule_key 행을 넣으면 수집기가 기본값보다 먼저 쓴다
-- (유니크 인덱스 refund_rules_uniq = vendor_id, show_id, rule_key, show_weekday).

-- 1) 티켓링크 활성화 + 공지 목록 URL (멜론은 비활성 유지)
update vendors set active = true, notice_list_url = 'https://www.ticketlink.co.kr/help/notice'
 where id = 'ticketlink';

-- 2) 티켓링크 규칙 (상품 페이지 취소 안내 기준, 2026-12-11 사용자 확인)
--  - cancel_deadline: 관람일 1일 전 17:00, 요일 예외 없음(show_weekday null). 연휴 예외(연휴 시작일 1일 전 17:00)는 수집기가 공휴일 목록으로 계산.
--  - general_open_midnight: 예매수수료는 예매 당일 밤 12시까지 취소분만 환불.
--  - general_open_plus_7d: 예매 후 7일 이내 무료 취소. 단 관람 10일 전 이내면 관람일 기준 수수료가 우선
--    → 취소표 지점은 (오픈일+7일) < (관람 10일 전)일 때만 만든다 (계산기 구현 시 적용).
--  - before_show_10d/7d/3d: 관람일 기준 수수료 구간 경계 (비율은 안내에 없어 NOL·멜론과 같다고 가정).
insert into refund_rules (vendor_id, rule_key, enabled, base, offset_days, time_of_day, date_only, label, sort_order, show_weekday, page_hint) values
  ('ticketlink', 'general_open_midnight', true, 'general_open',     1, '00:00', false, '예매수수료 환불 마감 (오픈 당일 자정)', 40, null, null),
  ('ticketlink', 'general_open_plus_7d',  true, 'general_open',     7, null,    false, '예매 후 7일 무료 취소 마감 (관람 10일 전보다 이를 때만)', 50, null, null),
  ('ticketlink', 'before_show_10d',       true, 'show_date',      -10, null,    false, '관람 10일 전', 10, null, null),
  ('ticketlink', 'before_show_7d',        true, 'show_date',       -7, null,    false, '관람 7일 전', 20, null, null),
  ('ticketlink', 'before_show_3d',        true, 'show_date',       -3, null,    false, '관람 3일 전', 30, null, null),
  ('ticketlink', 'cancel_deadline',       true, 'show_date',       -1, '17:00', false, '취소 마감 (관람 전일 17:00, 연휴는 연휴 시작 전일 17:00)', 60, null, null);

-- 3) 멜론 규칙 기본값 (상품 페이지 수수료 표, 2026-12-10 확인). 수집기는 아직 없고 vendors.melon은 비활성 그대로.
--  - 예매 후 7일 이내 무료 → general_open_plus_7d 켬. 8일째부터 관람 10일 전까지 장당 4,000원(10% 한도).
--  - 9~7일 전 10%, 6~3일 전 20%, 2~1일 전 30%. 취소 마감 시각은 미확인 → cancel_deadline 행 없음(수집기가 비우고 needs_review).
insert into refund_rules (vendor_id, rule_key, enabled, base, offset_days, time_of_day, date_only, label, sort_order, show_weekday, page_hint) values
  ('melon', 'general_open_plus_7d', true, 'general_open',   7, null, false, '예매 후 7일 무료 취소 마감 (8일째부터 장당 4,000원)', 50, null, null),
  ('melon', 'before_show_10d',      true, 'show_date',    -10, null, false, '관람 10일 전 (이후 10%)', 10, null, null),
  ('melon', 'before_show_7d',       true, 'show_date',     -7, null, false, '관람 7일 전 (이후 20%)', 20, null, null),
  ('melon', 'before_show_3d',       true, 'show_date',     -3, null, false, '관람 3일 전 (이후 30%)', 30, null, null);
