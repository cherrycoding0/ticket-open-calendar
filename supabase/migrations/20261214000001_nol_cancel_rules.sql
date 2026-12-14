-- 18차: NOL 취소 마감 규칙 확정 + 비어 있던 회차 채우기 (2026-12-14)
-- 마감일 = 관람일 전날. 마감일이 평일(월~금) 17:00, 토·일 11:00. 공휴일 시각은 아직 미정 → 그 요일 시각으로 계산(정해지면 아래 cancel_deadline_holiday 행만 켠다).
-- 우리 테이블(refund_rules, schedules)만 고친다. 새 테이블·컬럼 없음 → GRANT 추가 불필요.

-- 1) 기본 규칙(show_weekday = 공연 요일). 월요일 공연(마감 일요일) 예외 삭제: 11:00으로 확정
update refund_rules set enabled = true, time_of_day = '11:00', label = '취소 마감 (월 공연: 일 11:00)'
  where vendor_id = 'nol' and show_id is null and rule_key = 'cancel_deadline' and show_weekday = 1;
update refund_rules set label = '취소 마감 (일 공연: 토 11:00)'
  where vendor_id = 'nol' and show_id is null and rule_key = 'cancel_deadline' and show_weekday = 0;
-- 공휴일 마감 시각(미정): enabled=false면 수집기는 그 요일 시각을 쓴다. 시각이 정해지면: update ... set enabled = true, time_of_day = 'HH:MM'
insert into refund_rules (vendor_id, rule_key, enabled, base, offset_days, time_of_day, date_only, label, sort_order, show_weekday, fee_pct)
  values ('nol', 'cancel_deadline_holiday', false, 'cancel_deadline', -1, null, false, '취소 마감 (마감일이 공휴일)', 60, null, 30)
  on conflict do nothing;

-- 2) 지금 취소 마감이 없는 NOL 회차(오늘 이후)를 위 규칙으로 채운다. 이미 행이 있는 회차(admin 수정 포함)는 건드리지 않는다.
insert into schedules (show_id, show_date_id, vendor_id, kind, starts_at, date_only, label, source, rule_key)
select sd.show_id, sd.id, 'nol', 'cancel_deadline',
       ((x.d + case when extract(dow from x.d) in (0, 6) then time '11:00' else time '17:00' end) at time zone 'Asia/Seoul'),
       false,
       '취소 마감 (' || (array['일','월','화','수','목','금','토'])[extract(dow from x.d)::int + 1] || ' ' || case when extract(dow from x.d) in (0, 6) then '11:00' else '17:00' end || ')',
       'computed', 'cancel_deadline'
from show_dates sd
join shows s on s.id = sd.show_id and s.merged_into_id is null
join show_links l on l.show_id = sd.show_id and l.vendor_id = 'nol'
cross join lateral (select ((sd.starts_at at time zone 'Asia/Seoul')::date - 1) as d) x
where (sd.starts_at at time zone 'Asia/Seoul')::date >= (now() at time zone 'Asia/Seoul')::date
  and not exists (select 1 from schedules c where c.show_date_id = sd.id and c.kind = 'cancel_deadline' and c.vendor_id = 'nol')
on conflict do nothing;

-- 확인: 예매처별 "취소 마감 확인 필요"(오늘 이후 회차 중 그 예매처 취소 마감이 없는 것)
select l.vendor_id, count(*) as missing
from show_dates sd join shows s on s.id = sd.show_id and s.merged_into_id is null and not s.hidden
join show_links l on l.show_id = sd.show_id
where (sd.starts_at at time zone 'Asia/Seoul')::date >= (now() at time zone 'Asia/Seoul')::date
  and not exists (select 1 from schedules c where c.show_date_id = sd.id and c.kind = 'cancel_deadline' and c.vendor_id = l.vendor_id)
group by 1 order by 1;
