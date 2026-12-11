-- 수집 실행 후 확인: 예매처별 공연 수 / 두 곳 이상 걸친 공연 수 / 멜론 공지 상태별 수
select 'vendor' as kind, vendor_id as key, count(distinct show_id)::text as value from show_links group by vendor_id
union all
select 'multi_vendor', '2+ vendors', count(*)::text from (select show_id from show_links group by show_id having count(distinct vendor_id) >= 2) m
union all
select 'melon_notice', parse_status, count(*)::text from vendor_notices where vendor_id = 'melon' group by parse_status
order by 1, 2;
