-- 5차: 티켓링크 수집 준비. 우리 테이블(vendors, refund_rules)만 건드린다. 2단계(DB 쓰기) 승인 후 실행.
-- 1) 티켓링크 활성화 + 공지 목록 URL
update vendors set active = true, notice_list_url = 'https://www.ticketlink.co.kr/help/notice'
 where id = 'ticketlink';

-- 2) 티켓링크 취소 수수료 구간: NOL과 같게 (관람 10·7·3일 전). 취소 마감(cancel_deadline)은 규정 미확인이라 넣지 않는다.
insert into refund_rules (vendor_id, rule_key, enabled, base, offset_days, time_of_day, date_only, label, sort_order) values
  ('ticketlink', 'before_show_10d', true, 'show_date', -10, null, false, '관람 10일 전', 10),
  ('ticketlink', 'before_show_7d',  true, 'show_date',  -7, null, false, '관람 7일 전', 20),
  ('ticketlink', 'before_show_3d',  true, 'show_date',  -3, null, false, '관람 3일 전', 30);

-- 3) "오픈일 + 7일" 규칙은 멜론 기본값으로 둔다(멜론 상품 페이지: 예매 후 7일 이내 취소 수수료 없음).
--    멜론 수집기가 생길 때 enabled=true로 켠다. NOL의 같은 규칙은 꺼둔 상태 그대로 둔다.
insert into refund_rules (vendor_id, rule_key, enabled, base, offset_days, time_of_day, date_only, label, sort_order) values
  ('melon', 'general_open_plus_7d', false, 'general_open', 7, null, false, '일반예매 +7일', 50);
