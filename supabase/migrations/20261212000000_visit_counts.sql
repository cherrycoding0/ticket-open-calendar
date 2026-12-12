-- 15차: 방문자 수 (날짜별 합계만, IP·기기 정보 등 개인정보 없음)
-- 기존 프로젝트(cherryplan-pixel-guestbook)의 방명록·미니홈피 객체는 건드리지 않는다.
-- create or replace / drop 을 쓰지 않는다: 이름이 겹치면 실패하도록 둔다.

-- 1) 날짜(KST)별 방문 수
create table tk_visit_daily (
  day date primary key,
  count integer not null default 0 check (count >= 0)
);

-- RLS 켜고 정책은 만들지 않는다 → anon·authenticated는 테이블을 직접 읽거나 쓰지 못한다.
alter table tk_visit_daily enable row level security;
revoke all on tk_visit_daily from anon, authenticated;
grant select, insert, update, delete on tk_visit_daily to service_role;

-- 2) 방문 1 증가 (유일한 쓰기 경로). 증가 후 오늘·전체 합계를 돌려준다.
create function public.tk_visit_hit()
returns table (today integer, total bigint)
language plpgsql
security definer
set search_path = public
as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
begin
  insert into tk_visit_daily as v (day, count) values (d, 1)
  on conflict (day) do update set count = v.count + 1;
  return query
    select coalesce((select t.count from tk_visit_daily t where t.day = d), 0),
           coalesce((select sum(t.count) from tk_visit_daily t), 0)::bigint;
end;
$$;

-- 3) 합계 조회만 (세지 않을 때: 오늘 이미 셌거나 admin 로그인)
create function public.tk_visit_stats()
returns table (today integer, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select t.count from tk_visit_daily t where t.day = (now() at time zone 'Asia/Seoul')::date), 0),
         coalesce((select sum(t.count) from tk_visit_daily t), 0)::bigint;
$$;

revoke all on function public.tk_visit_hit() from public, anon, authenticated;
revoke all on function public.tk_visit_stats() from public, anon, authenticated;
grant execute on function public.tk_visit_hit() to anon, authenticated, service_role;
grant execute on function public.tk_visit_stats() to anon, authenticated, service_role;
