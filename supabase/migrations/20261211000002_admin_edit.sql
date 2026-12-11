-- 7차: admin 편집 보호, URL 직접 추가 대기 목록, 합치기 "다른 공연" 결정
-- 기존 프로젝트(cherryplan-pixel-guestbook)의 다른 테이블은 건드리지 않는다. 새 테이블에는 RLS와 GRANT를 같이 넣는다.

-- 1) admin이 고친 회차는 수집기가 덮어쓰지 않는다 (schedules.locked와 같은 역할)
alter table show_dates add column if not exists locked boolean not null default false;

-- 2) URL 직접 추가 대기 목록: 화면(admin)이 넣고, 다음 collect 실행 때 수집기(service_role)가 처리
create table if not exists url_requests (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  vendor_id text references vendors(id),          -- null = 지원 안 하는 예매처
  status text not null default 'pending' check (status in ('pending', 'done', 'failed', 'unsupported')),
  result text,                                     -- 실패 이유, 완료 메모
  show_id uuid references shows(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists url_requests_pending on url_requests (created_at) where status = 'pending';
alter table url_requests enable row level security;
create policy url_requests_admin_only on url_requests for all to authenticated using (public.tk_is_admin()) with check (public.tk_is_admin());
grant select, insert, update, delete on url_requests to service_role, authenticated;

-- 3) 합치기 후보에 "다른 공연"으로 답한 쌍: 수집기가 다시 후보로 올리지 않는다
create table if not exists merge_decisions (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references shows(id) on delete cascade,
  other_show_id uuid not null references shows(id) on delete cascade,
  decision text not null default 'different' check (decision in ('different')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (show_id, other_show_id)
);
alter table merge_decisions enable row level security;
create policy merge_decisions_admin_only on merge_decisions for all to authenticated using (public.tk_is_admin()) with check (public.tk_is_admin());
grant select, insert, update, delete on merge_decisions to service_role, authenticated;
