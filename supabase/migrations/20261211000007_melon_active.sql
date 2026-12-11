-- 12차: 멜론 수집 시작(OK 후 실행). 멜론 refund_rules 4행은 5차에서 이미 enabled(예매 후 7일 무료=general_open_plus_7d, 관람 10/7/3일 전).
-- 취소표 지점 계산은 vendors.active인 예매처만 쓰므로 멜론을 켠다. 취소 마감(cancel_deadline) 행은 미확인이라 넣지 않는다.
update vendors set active = true where id = 'melon';
update refund_rules set label = '예매 후 7일 무료 취소 마감 (8일째~관람 10일 전 장당 4,000원)' where vendor_id = 'melon' and rule_key = 'general_open_plus_7d' and show_id is null;
select id, active from vendors order by id;
