-- 2차: 취소 마감 요일 규칙 + 회차 날짜만 표시
-- 우리 테이블(refund_rules, show_dates)만 수정한다. 기존 방명록 객체는 건드리지 않는다.

-- 회차 시각을 모를 때(상품 페이지에 회차 텍스트 없음) 날짜만 의미 있음
alter table show_dates add column date_only boolean not null default false;

-- 규칙을 회차 요일별로 둘 수 있게 함. 0=일 … 6=토, null=요일 무관
alter table refund_rules add column show_weekday smallint check (show_weekday between 0 and 6);
-- 상품 페이지의 취소 마감 문구가 이 값과 같을 때만 규칙 적용 (null이면 문구 무관)
alter table refund_rules add column page_hint text;

drop index refund_rules_uniq;
create unique index refund_rules_uniq
  on refund_rules (vendor_id, coalesce(show_id, '00000000-0000-0000-0000-000000000000'::uuid), rule_key, coalesce(show_weekday, -1));

-- NOL 취소 마감: 단일 '전일 17:00' 행을 요일별 행으로 교체
-- 화~토 공연: 전날 17:00 / 일요일 공연: 토요일 11:00 / 월요일 공연: 안내문 미확인 → 비활성(수집기는 비우고 needs_review)
delete from refund_rules where vendor_id = 'nol' and show_id is null and rule_key = 'cancel_deadline';
insert into refund_rules (vendor_id, rule_key, enabled, base, offset_days, time_of_day, date_only, label, sort_order, show_weekday, page_hint) values
  ('nol', 'cancel_deadline', true,  'show_date', -1, '17:00', false, '취소 마감 (화 공연: 월 17:00)', 60, 2, '전일 17:00'),
  ('nol', 'cancel_deadline', true,  'show_date', -1, '17:00', false, '취소 마감 (수 공연: 화 17:00)', 60, 3, '전일 17:00'),
  ('nol', 'cancel_deadline', true,  'show_date', -1, '17:00', false, '취소 마감 (목 공연: 수 17:00)', 60, 4, '전일 17:00'),
  ('nol', 'cancel_deadline', true,  'show_date', -1, '17:00', false, '취소 마감 (금 공연: 목 17:00)', 60, 5, '전일 17:00'),
  ('nol', 'cancel_deadline', true,  'show_date', -1, '17:00', false, '취소 마감 (토 공연: 금 17:00)', 60, 6, '전일 17:00'),
  ('nol', 'cancel_deadline', true,  'show_date', -1, '11:00', false, '취소 마감 (일 공연: 토 11:00)', 60, 0, '전일 17:00'),
  ('nol', 'cancel_deadline', false, 'show_date', -1, null,    false, '취소 마감 (월 공연: 안내문 확인 필요)', 60, 1, '전일 17:00');
