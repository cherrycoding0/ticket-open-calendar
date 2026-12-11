-- 6차: 예매처별 취소 마감 + 시간 미정 회차 채우기 출처 + 변진섭 천안 합치기.
-- 우리 테이블(schedules, show_dates, shows, show_links, vendor_notices)만. 새 테이블 없음, 컬럼 1개 추가(show_dates.time_source).
-- 기존 GRANT가 테이블 단위라 추가 GRANT 불필요.

-- 1) computed 행은 (공연, 예매처, 회차, 규칙)당 하나 → 합쳐진 공연도 회차마다 예매처별 취소 마감을 각각 둔다
drop index schedules_computed_uniq;
create unique index schedules_computed_uniq
  on schedules (show_id, coalesce(vendor_id, ''), coalesce(show_date_id, '00000000-0000-0000-0000-000000000000'::uuid), rule_key)
  where source = 'computed';

-- 2) 시간 미정 회차를 다른 예매처 시각으로 채웠을 때 그 출처. null = 공연을 만든 예매처 원본(또는 admin 입력)
alter table show_dates add column time_source text references vendors(id);

-- 3) 변진섭 천안: 티켓링크 공연(58d3532d)을 NOL 공연(5d91e230)에 합친다. 행은 지우지 않고 merged_into_id로 연결.
--    회차: NOL 3/6(시간 미정) ← 티켓링크 3/6 17:00 (time_source=ticketlink)
update shows set merged_into_id = '5d91e230-f9c8-4e59-a002-cb6eca1d94af', updated_at = now()
 where id = '58d3532d-17e9-49a8-b7d9-9a28cb6ab19d' and merged_into_id is null;
update show_links set show_id = '5d91e230-f9c8-4e59-a002-cb6eca1d94af'
 where show_id = '58d3532d-17e9-49a8-b7d9-9a28cb6ab19d';
update vendor_notices set show_id = '5d91e230-f9c8-4e59-a002-cb6eca1d94af'
 where show_id = '58d3532d-17e9-49a8-b7d9-9a28cb6ab19d';
update show_dates set starts_at = '2027-03-06T17:00:00+09:00', date_only = false, time_source = 'ticketlink'
 where show_id = '5d91e230-f9c8-4e59-a002-cb6eca1d94af' and date_only = true
   and (starts_at at time zone 'Asia/Seoul')::date = date '2027-03-06';
-- 티켓링크 일정(일반예매, 취소 마감)을 NOL 공연으로 옮기고, 취소 마감은 NOL 회차에 연결
update schedules set show_id = '5d91e230-f9c8-4e59-a002-cb6eca1d94af',
       show_date_id = case when kind = 'cancel_deadline'
                           then (select id from show_dates where show_id = '5d91e230-f9c8-4e59-a002-cb6eca1d94af'
                                   and (starts_at at time zone 'Asia/Seoul')::date = date '2027-03-06' limit 1)
                           else show_date_id end
 where show_id = '58d3532d-17e9-49a8-b7d9-9a28cb6ab19d' and vendor_id = 'ticketlink';
