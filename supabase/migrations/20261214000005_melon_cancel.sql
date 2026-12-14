-- 22차: 멜론 취소 마감 규칙 + 비어 있던 멜론 회차 채우기 (2026-12-14, 멜론티켓 공식 안내 — 사용자 확인)
--  화~토 공연: 관람일 전일 17:00 / 일 공연: 전일(토) 11:00 / 월 공연: 직전 토요일 11:00 (offset -2)
--  공휴일 안내 없음 → 관람일·마감일이 공휴일(collector/holidays.js 2026~2027)이면 비워 두고 needs_review(수집기), 여기서도 건너뛴다.
-- 우리 테이블(refund_rules, schedules)만. 새 테이블·컬럼 없음 → GRANT 불필요. 수수료 값은 안내에 없어 비움(괄호 없음).

-- 1) 기본 규칙(show_weekday = 공연 요일)
insert into refund_rules (vendor_id, rule_key, enabled, base, offset_days, time_of_day, date_only, label, sort_order, show_weekday)
values
  ('melon', 'cancel_deadline', true, 'show_date', -1, '11:00', false, '취소 마감 (일 공연: 토 11:00)', 60, 0),
  ('melon', 'cancel_deadline', true, 'show_date', -2, '11:00', false, '취소 마감 (월 공연: 직전 토 11:00)', 60, 1),
  ('melon', 'cancel_deadline', true, 'show_date', -1, '17:00', false, '취소 마감 (화 공연: 월 17:00)', 60, 2),
  ('melon', 'cancel_deadline', true, 'show_date', -1, '17:00', false, '취소 마감 (수 공연: 화 17:00)', 60, 3),
  ('melon', 'cancel_deadline', true, 'show_date', -1, '17:00', false, '취소 마감 (목 공연: 수 17:00)', 60, 4),
  ('melon', 'cancel_deadline', true, 'show_date', -1, '17:00', false, '취소 마감 (금 공연: 목 17:00)', 60, 5),
  ('melon', 'cancel_deadline', true, 'show_date', -1, '17:00', false, '취소 마감 (토 공연: 금 17:00)', 60, 6)
on conflict do nothing;

-- 2) 멜론 회차(오늘 이후) 중 멜론 취소 마감이 없는 것을 채운다. 이미 행이 있는 회차(admin 수정 포함)는 건드리지 않는다. 공휴일 걸린 회차는 비워 둔다
with holidays(d) as (values ('2026-01-01'::date), ('2026-02-16'::date), ('2026-02-17'::date), ('2026-02-18'::date), ('2026-03-01'::date), ('2026-03-02'::date), ('2026-05-05'::date), ('2026-05-24'::date), ('2026-05-25'::date), ('2026-06-06'::date), ('2026-08-15'::date), ('2026-08-17'::date), ('2026-09-24'::date), ('2026-09-25'::date), ('2026-09-26'::date), ('2026-10-03'::date), ('2026-10-09'::date), ('2026-12-25'::date), ('2027-01-01'::date), ('2027-02-06'::date), ('2027-02-07'::date), ('2027-02-08'::date), ('2027-02-09'::date), ('2027-03-01'::date), ('2027-05-05'::date), ('2027-05-13'::date), ('2027-06-06'::date), ('2027-06-07'::date), ('2027-08-15'::date), ('2027-08-16'::date), ('2027-09-14'::date), ('2027-09-15'::date), ('2027-09-16'::date), ('2027-10-03'::date), ('2027-10-04'::date), ('2027-10-09'::date), ('2027-10-11'::date), ('2027-12-25'::date)),
tgt as (
  select sd.id as show_date_id, sd.show_id, (sd.starts_at at time zone 'Asia/Seoul')::date as show_day
  from show_dates sd
  join shows s on s.id = sd.show_id and s.merged_into_id is null
  where exists (select 1 from show_links l where l.show_id = sd.show_id and l.vendor_id = 'melon')
    and (sd.starts_at at time zone 'Asia/Seoul')::date >= (now() at time zone 'Asia/Seoul')::date
    and not exists (select 1 from schedules c where c.show_date_id = sd.id and c.kind = 'cancel_deadline' and c.vendor_id = 'melon')
),
calc as (
  select t.*, r.time_of_day, (t.show_day + r.offset_days) as dl_day
  from tgt t join refund_rules r on r.vendor_id = 'melon' and r.show_id is null and r.rule_key = 'cancel_deadline' and r.enabled
         and r.show_weekday = extract(dow from t.show_day)::int
)
insert into schedules (show_id, show_date_id, vendor_id, kind, starts_at, date_only, label, source, rule_key)
select c.show_id, c.show_date_id, 'melon', 'cancel_deadline',
       ((c.dl_day + c.time_of_day) at time zone 'Asia/Seoul'), false,
       '취소 마감 (' || (array['일','월','화','수','목','금','토'])[extract(dow from c.dl_day)::int + 1] || ' ' || to_char(c.time_of_day, 'HH24:MI') || ')',
       'computed', 'cancel_deadline'
from calc c
where not exists (select 1 from holidays h where h.d in (c.show_day, c.dl_day))
on conflict do nothing;

-- 확인: 멜론 회차와 취소 마감
select s.title, sd.starts_at at time zone 'Asia/Seoul' as 회차, c.starts_at at time zone 'Asia/Seoul' as 취소마감, c.label
from show_dates sd join shows s on s.id = sd.show_id
left join schedules c on c.show_date_id = sd.id and c.kind = 'cancel_deadline' and c.vendor_id = 'melon'
where exists (select 1 from show_links l where l.show_id = sd.show_id and l.vendor_id = 'melon') and not s.hidden
order by sd.starts_at;
