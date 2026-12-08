-- 티켓 일정 모아보기 1단계 데이터 구조
-- 조회: 누구나(anon/authenticated). 쓰기: admin_users에 등록된 계정만. 수집기는 service 키(RLS 우회).
-- 주의: 기존 프로젝트(cherryplan-pixel-guestbook)와 공유. 기존 객체는 건드리지 않는다.
--       이름이 겹치면 실패하도록 create or replace / if not exists 를 쓰지 않는다.

-- ---------- enum ----------
create type genre as enum ('concert', 'fanmeeting');
-- 일정 종류. show_date는 schedules에 저장하지 않고 show_dates에서 뷰로 합친다.
create type schedule_kind as enum ('presale', 'general', 'cancel_deadline', 'show_date', 'refund_point');
create type schedule_source as enum ('collected', 'manual', 'computed');
-- 취소표 규칙의 기준 시점
create type refund_base as enum ('show_date', 'general_open', 'cancel_deadline');

-- ---------- admin ----------
create table admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create function public.tk_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

-- ---------- 예매처 ----------
create table vendors (
  id text primary key,                  -- 'nol', 'melon', 'ticketlink', 'yes24'
  name text not null,
  base_url text not null,
  notice_list_url text,                 -- 티켓오픈 공지 목록
  active boolean not null default false -- 1단계는 nol만 true
);

-- ---------- 공연 ----------
create table shows (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  venue text,
  genre genre not null default 'concert',
  is_favorite boolean not null default false,
  merged_into_id uuid references shows(id) on delete set null, -- 공연 합치기: 흡수된 쪽에 대상 id
  last_collected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on shows (is_favorite) where merged_into_id is null;

-- 회차(일시)
create table show_dates (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references shows(id) on delete cascade,
  starts_at timestamptz not null,
  label text,                           -- '1회차', '막공' 등 선택
  unique (show_id, starts_at)
);

-- 예매처 링크 (공연 1 : 링크 N)
create table show_links (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references shows(id) on delete cascade,
  vendor_id text not null references vendors(id),
  vendor_product_id text,               -- nol: /ticket/products/{id}
  product_url text not null,
  notice_url text,                      -- 원문 공지 URL
  unique (vendor_id, product_url)
);
create index on show_links (show_id);

-- 일정 (선예매/일반예매/취소마감/취소표 지점)
create table schedules (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references shows(id) on delete cascade,
  show_date_id uuid references show_dates(id) on delete cascade, -- 회차별 일정(취소표 지점)일 때
  vendor_id text references vendors(id),
  kind schedule_kind not null,
  starts_at timestamptz,                -- date_only=true면 날짜만 의미 있음
  date_only boolean not null default false,
  label text,                           -- 선예매: '팬클럽','카드','멤버십' / 취소표: 규칙 라벨
  source schedule_source not null default 'manual',
  rule_key text,                        -- source='computed'일 때 refund_rules.rule_key
  locked boolean not null default false, -- admin이 손본 computed 행은 재계산에서 보호
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'show_date')           -- 공연일은 show_dates에서 뷰로 합친다
);
create index on schedules (show_id);
create index on schedules (starts_at);
-- computed 행은 (회차, 규칙)당 하나
create unique index schedules_computed_uniq
  on schedules (show_id, coalesce(show_date_id, '00000000-0000-0000-0000-000000000000'::uuid), rule_key)
  where source = 'computed';

-- 취소표 지점 규칙
-- show_id null = 예매처 기본값, show_id 있음 = 공연별 덮어쓰기(같은 rule_key가 기본값을 대체)
create table refund_rules (
  id uuid primary key default gen_random_uuid(),
  vendor_id text not null references vendors(id),
  show_id uuid references shows(id) on delete cascade,
  rule_key text not null,
  enabled boolean not null default true,
  base refund_base not null,
  offset_days int not null default 0,
  time_of_day time,                     -- null이면 기준 시점의 시각 유지
  date_only boolean not null default false, -- 시각 비움(미입금분 등)
  label text not null,
  sort_order int not null default 0
);
create unique index refund_rules_uniq
  on refund_rules (vendor_id, coalesce(show_id, '00000000-0000-0000-0000-000000000000'::uuid), rule_key);

-- ---------- 수집 ----------
-- 예매처 공지 원본. (vendor_id, vendor_notice_id)로 중복 방지 → 새 공지만 상세를 읽는다.
create table vendor_notices (
  id uuid primary key default gen_random_uuid(),
  vendor_id text not null references vendors(id),
  vendor_notice_id text not null,
  title text not null,
  notice_url text not null,
  badge text,                           -- '티켓오픈', '추가티켓오픈', '3차티켓오픈' ...
  posted_at date,
  open_at timestamptz,                  -- 목록에 표시된 오픈 일시
  show_id uuid references shows(id) on delete set null,
  detail_fetched_at timestamptz,        -- null이면 상세 미수집
  parse_status text not null default 'pending' check (parse_status in ('pending', 'ok', 'needs_review')), -- 파싱 실패는 needs_review로 보관
  parse_error text,
  raw jsonb,
  created_at timestamptz not null default now(),
  unique (vendor_id, vendor_notice_id)
);
create index on vendor_notices (vendor_id) where detail_fetched_at is null;

create table collect_runs (
  id uuid primary key default gen_random_uuid(),
  vendor_id text not null references vendors(id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running', -- running | ok | error
  new_notices int not null default 0,
  error text
);

-- ---------- 뷰: 캘린더/리스트용 (schedules + 공연일) ----------
create view calendar_items as
  select s.id, s.show_id, s.show_date_id, s.vendor_id, s.kind, s.starts_at, s.date_only, s.label, s.source
  from schedules s
  union all
  select d.id, d.show_id, d.id, null, 'show_date'::schedule_kind, d.starts_at, false, d.label, 'manual'::schedule_source
  from show_dates d;

-- ---------- updated_at ----------
create function tk_set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger shows_updated before update on shows for each row execute function tk_set_updated_at();
create trigger schedules_updated before update on schedules for each row execute function tk_set_updated_at();

-- ---------- RLS ----------
-- 화면에 필요한 테이블: 누구나 조회. 나머지(vendor_notices, collect_runs): admin만 조회. 쓰기는 전부 admin만.
do $$
declare t text;
begin
  foreach t in array array['vendors','shows','show_dates','show_links','schedules','refund_rules']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select to anon, authenticated using (true)', t || '_read', t);
    execute format('create policy %I on %I for all to authenticated using (public.tk_is_admin()) with check (public.tk_is_admin())', t || '_admin_write', t);
  end loop;
  foreach t in array array['vendor_notices','collect_runs']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all to authenticated using (public.tk_is_admin()) with check (public.tk_is_admin())', t || '_admin_only', t);
  end loop;
end $$;

alter table admin_users enable row level security;
create policy admin_users_self on admin_users for select to authenticated using (user_id = auth.uid());

-- 뷰는 호출자 권한으로 실행(기반 테이블 RLS 적용)
alter view calendar_items set (security_invoker = true);

-- ---------- 시드 ----------
insert into vendors (id, name, base_url, notice_list_url, active) values
  ('nol', 'NOL 티켓', 'https://nol.yanolja.com', 'https://nol.yanolja.com/ticket/display/upcoming', true),
  ('melon', '멜론티켓', 'https://ticket.melon.com', null, false),
  ('ticketlink', '티켓링크', 'https://www.ticketlink.co.kr', null, false),
  ('yes24', 'YES24 티켓', 'http://ticket.yes24.com', null, false);

-- NOL 기본 취소표 규칙
-- general_open_plus_7d는 NOL 규정 확인 전까지 비활성
insert into refund_rules (vendor_id, rule_key, enabled, base, offset_days, time_of_day, date_only, label, sort_order) values
  ('nol', 'before_show_10d',       true,  'show_date',       -10, null,    false, '관람 10일 전', 10),
  ('nol', 'before_show_7d',        true,  'show_date',        -7, null,    false, '관람 7일 전', 20),
  ('nol', 'before_show_3d',        true,  'show_date',        -3, null,    false, '관람 3일 전', 30),
  ('nol', 'general_open_midnight', true,  'general_open',      1, '00:00', false, '일반예매 당일 자정', 40),
  ('nol', 'general_open_plus_7d',  false, 'general_open',      7, null,    false, '일반예매 +7일', 50),
  ('nol', 'cancel_deadline',       true,  'cancel_deadline',   0, null,    false, '취소 마감', 60),
  ('nol', 'unpaid_next_day',       true,  'general_open',      1, null,    true,  '미입금분 취소(다음날)', 70);
