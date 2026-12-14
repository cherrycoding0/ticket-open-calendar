# 티켓 일정 모아보기 — 작업 컨텍스트

## 지금 구조 (2026-12-14 요약 — 새 세션은 이것부터)
- 사이트 https://ticket-please.pages.dev/ (Cloudflare Pages, 출력 폴더 web, 빌드 없음, main push마다 자동 배포 — 2026-12-14 GitHub Pages에서 이전; 옛 주소 https://cherrycoding0.github.io/ticket-open-calendar/ 는 pages.yml이 redirect/ 넘김 페이지만 배포해 해시 유지한 채 새 주소로 location.replace). 해시 라우팅 #/show/<id>[?date=YYYY-MM-DD], #/admin). DB는 Supabase 기존 프로젝트 cherryplan-pixel-guestbook(서울) 공유 — 우리 테이블 외에는 손대지 않음. 프론트는 publishable 키만.
- 수집: NOL·티켓링크·URL 요청은 GitHub Actions collect.yml(하루 4번 KST 03:17·09:17·15:17·21:17, service 키는 secrets만). 멜론은 클라우드 IP가 423으로 막혀 개인 PC에서 `collector` `npm run collect:melon`(루트 .env, 6시간 가드, docs/melon-local.md·scripts/melon-collect.cmd).
- 주요 기능: 월간 캘린더/날짜순 리스트/임박한 일정, 공연 상세(회차·예매처별 취소 마감·취소표 지점(관심 공연, refund_rules로 화면 계산, 수수료 괄호)·구글 캘린더 링크·.ics), 회차 딥링크·트윗용 복사, admin(Supabase Auth: 관심·숨기기·제목/일정 수정·URL 직접 추가·합치기 후보), 방문자 수, 찜·멜론 조회 1,000 이상 필터.
- SQL은 supabase/migrations/ 순번대로(1~16차 모두 실행 완료). 새 테이블·컬럼은 RLS+GRANT 함께. js/css 바꾸면 index.html의 ?v= 올리기.
- 규칙: 새 페이지 요청 최소화(표본 docs/samples 재사용, 2초 간격), 보고는 짧게, 단계는 사용자가 보낼 때까지 시작하지 않음.
- 커밋 이메일은 GitHub noreply 주소(196285711+cherrycoding0@users.noreply.github.com) 사용. 이력은 다시 쓰지 않는다(집 PC 멜론 수집의 git pull이 깨짐). 표본 파일의 주최사 연락처는 마스킹.

다음 세션은 이 파일만 읽고 이어간다. 결정 사항과 페이지 구조 메모를 여기에 누적한다.

## 상태 (2026-12-08)
- 스택 승인됨(Supabase Free + GitHub Pages + Actions).
- 1(데이터 구조) 완료, Supabase에 1·2차 마이그레이션 적용됨, admin 등록 완료.
- 저장소: https://github.com/cherrycoding0/ticket-open-calendar (공개, main). Secrets 2개 등록됨(sb_secret_ 방식 키).
- 2(수집) 코드 완료: collector/nol.js(DB 쓰기 포함), .github/workflows/collect.yml.
  - 3차 GRANT 적용 후 collect-nol 성공(shows 3, show_dates 4, schedules 8). 게시일 필터 제거 후 사용자가 재실행 예정(신규 14건쯤 상품 페이지 조회, 2초 간격).
  - 메모: 이 Supabase 프로젝트는 SQL 에디터로 만든 테이블에 anon/authenticated/service_role GRANT가 자동으로 붙지 않는다. 앞으로 테이블·뷰를 추가하면 GRANT도 같이 넣는다.
- 2(수집) 완료: 2회차 실행으로 shows 17, show_dates 27, schedules 47 적재.
- 5(화면) A단계 완료(2026-12-10): 캘린더·리스트·상세·GitHub Pages 배포. 사이트 https://cherrycoding0.github.io/ticket-open-calendar/ 정상(Settings → Pages Source = GitHub Actions 설정됨, web/ push마다 자동 재배포). 찜 수(4차 마이그레이션 적용됨) 수집·필터 동작 확인: 2026-12-10 기준 공연 22개 중 찜 1,000명 이상 3개(ATEEZ 13,804 · Stray Kids 5,930 · 이창섭 1,188).

## 화면 (web/, 빌드 없음)
- 파일: index.html, style.css, config.js(publishable 키만), js/data.js(로드·정규화), js/calendar.js(월간 그리드), js/list.js(날짜순 리스트: 날짜 헤더+D-day, 카드=시각·공연명·종류칩·예매처, 지난 일정은 "N건 보기" 토글로 접음), js/detail.js(공연 상세: 회차+회차별 취소 마감 또는 "취소 마감 확인 필요"+예매 링크, 일정 목록+구글 캘린더 링크(시간 미정은 종일, 공연일 3시간·그 외 1시간), 예매처 링크, 마지막 수집), js/app.js(상태·상단 바·임박한 일정·필터·뷰 전환·해시 라우팅 #/show/{id}, 뒤로 가기는 브라우저 history). supabase-js는 jsdelivr CDN(UMD 2.49.4).
- 데이터: shows에 show_dates, schedules, show_links를 임베드해 1회 조회 + vendors. merged_into_id null만. 공연일은 show_dates에서 kind=show_date 항목으로 만든다. date_only=true면 "시간 미정".
- 종류별 색은 style.css :root 변수(사용자 지정값). 지난 일정은 .past 회색. 선예매 칩 1줄째는 label(팬클럽 등)로 구분.
- 뷰: 폭 768px 미만이면 기본 list. 상세는 `#/show/{id}` 해시(아직 미구현).
- 로컬 확인: config.js 채운 뒤 web/index.html을 브라우저에서 바로 열거나, **프로젝트 루트에서** `python -m http.server 8787` → http://localhost:8787/web/. (홈 폴더에서 실행하면 홈 전체가 서빙되니 주의.)
- web/dev/mock.html은 gitignore된 가짜 데이터 페이지(공연 2, 일정 14, 빨간 배너). 실제 DB 확인에 쓰지 않는다. 2026-12-08 사용자가 이 페이지를 실제 화면으로 오인한 적 있음.
- 임박한 일정: 공연 단위로 묶어 가장 가까운 미래 일정 1개 + "외 N건". 지난 일정 제외(시간 미정은 날짜가 지나야 과거).
- 취소표 지점(refund_point)은 관심 공연 기능 전까지 화면에서 제외(데이터 로드 단계에서 거름, 필터 칩에도 없음).

## ⚠ Supabase 공유 프로젝트 규칙 (반드시 지킬 것)
- 새 프로젝트가 아니라 기존 프로젝트 **cherryplan-pixel-guestbook(서울)** 을 같이 쓴다.
- 방명록 사이트의 테이블, 함수, 정책, 계정이 이미 들어 있다. **우리가 만든 객체 외에는 절대 수정·삭제하지 않는다.**
- 우리 객체 목록(public 스키마): 테이블 9개 vendors, shows, show_dates, show_links, schedules, refund_rules, vendor_notices, collect_runs, admin_users / 뷰 calendar_items / 타입 genre, schedule_kind, schedule_source, refund_base / 함수 tk_is_admin, tk_set_updated_at.
- SQL은 `create or replace`, `drop ... cascade`, `alter` 를 기존 객체에 쓰지 않는다. 이름이 겹치면 실행이 실패하도록 두고, 겹치면 우리 쪽 이름을 바꾼다.
- Auth 사용자 목록도 건드리지 않는다. admin_users에 우리 계정 1개만 넣는다.

## 스택 (승인)
- 프론트: 정적 사이트(Vite + vanilla/경량 프레임워크), GitHub Pages 배포. 공개 저장소.
- DB/인증: Supabase Free. Postgres 500MB, 프로젝트 2개, Auth 포함. RLS로 조회는 anon 허용, 쓰기는 admin 1계정만.
  - 주의: 무료 플랜은 1주일간 DB 활동 없으면 일시정지. 하루 4회 수집이 DB에 쓰므로 활동 유지됨. 정지되면 대시보드에서 수동 복구.
- 수집: GitHub Actions cron 하루 4회(KST 03:17·09:17·15:17·21:17 = UTC 18:17·00:17·06:17·12:17; 2026-12-14 변경 — 정각 예약은 하루 1번꼴로만, 몇 시간 늦게 돌아서 분을 17로 옮기고 횟수를 늘림). 공개 저장소는 표준 러너 분 무제한.
  - 주의: 공개 저장소에 60일간 커밋 등 활동 없으면 스케줄 워크플로 자동 비활성화. 워크플로가 수집 결과 로그를 커밋하는 식으로 활동 유지 가능(추후 결정).
- 대안(필요 시 1개): Supabase 일시정지가 싫으면 Firebase Firestore(무료, 정지 없음) + Firebase Auth.

## robots.txt
- nol.yanolja.com: `User-agent: * Allow: /`, Disallow는 /search/, /discovery/, /member/, /mypage/, /order/, /reviews/ 등. → 티켓오픈 공지, 상품 페이지 수집 가능.
- tickets.interpark.com: `User-agent: * Disallow: /` → 이 도메인은 쓰지 않는다. (어차피 nol.yanolja.com으로 301)
- nol.interpark.com → nol.yanolja.com으로 302.

## NOL 티켓 페이지 구조 메모
- 티켓오픈 공지 목록: https://nol.yanolja.com/ticket/display/upcoming (옛 tickets.interpark.com/contents/notice 가 여기로 301)
  - Next.js 서버 렌더링. 일반 HTTP GET(UA 지정)으로 574KB HTML 수신, 목록 항목이 HTML에 포함됨 → 헤드리스 브라우저 불필요.
  - 항목에 배지(span.joint-product-badge) 텍스트: "티켓오픈", "추가티켓오픈", "3차티켓오픈" 등. 상세 셀렉터는 2단계에서 파악.
- 목록 데이터: HTML 안 `self.__next_f.push` 조각을 이어 붙이면 react-query dehydrate 상태가 나오고 `"notices":[...]`(1페이지 20건, summary.total_count 45, next_cursor 있음=추가 페이지는 API 커서 방식이라 안 읽음).
  - 공지 필드: id(공지번호), title, venue_name, goods_code(상품번호, P로 시작하는 것도 있음), goods_genre_name(콘서트/뮤지컬/연극/클래식·오페라), goods_sub_genre_name("콘서트 - 팬미팅"), goods_region_name, display_start_date(게시 일시), goods_start_date~goods_end_date(공연 기간), open_type_name(배지: 일반예매 등), display_nol.
  - ticket_dates[]: ticket_open_date(KST, 오프셋 없음), ticket_open_type 1=일반 예매일, 2=toping 선예매, 3=기타 오픈(ticket_other_open_name에 '국내 멤버십 선예매','팬클럽 선예매','글로벌 페이지 선예매' 등).
  - 공지 상세 페이지는 따로 없음. 항목 링크가 곧 상품 페이지. notice_url에는 목록 URL을 넣는다.
- 상품 페이지: https://nol.yanolja.com/ticket/products/{상품번호}. 같은 flight 페이로드 안에 goodsName, placeName, genreName, subGenreName, playStartDate, playEndDate, playTimeInfo(회차 텍스트 "2027년 1월 22일(금) 7PM(KST)" 줄바꿈 구분, 비어 있을 수 있음), bookingOpenTime, bookingEndTime, cancelableTimeName("전일 17:00" = 회차 전날 17시, 규칙 문자열).
  - 회차별 구조화 목록은 SSR에 없음(클라이언트 API). playTimeInfo 없으면 공연기간 날짜마다 시각 미정 회차로 넣고 needs_review.
- 글로벌 예매(NOL WORLD, world.nol.com)는 제외: ticket_other_open_name에 '글로벌' 포함된 일정은 버린다.

- 목록 정렬/필터(확인됨): 정렬은 "가장 가까운 오픈 일시" 순(게시일순 URL 파라미터 없음, sort=recent 무시됨). `?genre=concert`는 서버가 적용함(react-query key {sort:"open",genre,region}). 2026-12-08 기준 콘서트 공지 17건 = 1페이지(20건)에 전부. 2페이지는 API 커서 방식이라 URL로 못 읽음 → 수집기는 total_count > count면 경고 로그.
- 상품 페이지 취소 규정 섹션: 수수료 표(10일전/9~7일/6~3일/2일전~마감)만 있고 요일·공휴일 예외 문구 없음. "취소 및 환불 안내사항 보기"는 버튼(모달)이라 본문에 링크 없음.

## 수집기 (collector/nol.js, Node 20, 의존성 없음)
- 흐름: 목록 1페이지(`?genre=concert`)에 있는 콘서트 공지 전부 → vendor_notices에 없는 신규만 상품 페이지 1회 조회 → 레코드 생성 → DB 저장. 요청 간격 2초, UA 지정. collect_runs에 시작/종료/신규 건수/오류 기록.
- 수집 대상 기준(2026-12-08 결정): 게시일로 거르지 않는다. "오늘부터"는 과거로 거슬러 수집하지 않는다는 뜻. 목록에서 이미 빠진 공연(예매 열림)은 수집하지 않고 URL 직접 추가(3번)로 넣는다. 1회차 실행 때 게시일 필터(COLLECT_SINCE) 때문에 17건 중 3건만 들어왔던 것을 고침.
- 장르: goods_genre_name='콘서트'만 대상. 하위 장르나 제목에 팬미팅/FANMEETING 있으면 fanmeeting.
- 선예매 여러 개: 목록 JSON ticket_dates에 전부 있음(상품 페이지에도 동일 배열). 글로벌 선예매만 제외.
- 취소 마감(2026-12-14 확정, 18차 SQL): 마감일 = 관람일 전날. 마감일이 평일 17:00, 토·일 11:00(refund_rules NOL cancel_deadline show_weekday 0~6 전부 enabled; 공연 요일 행이 마감 요일 시각을 담는다). 월요일 공연·공휴일·일요일 예외 없음. 마감일이 공휴일이면 refund_rules 'cancel_deadline_holiday'(base cancel_deadline, 기본 enabled=false=시각 미정)가 켜져 있을 때만 그 시각, 아니면 요일 시각. 상품 페이지 cancelableTimeName이 page_hint('전일 17:00')와 다르면 여전히 비움+needs_review. 공휴일 목록 collector/holidays.js.
  - 검증: ATEEZ 1/22(금)→1/21 17:00, 1/23(토)→1/22 17:00, 1/24(일)→1/23 11:00 일치.
- upsert 기준: 공연은 show_links(vendor_id, product_url)로 찾고, 있으면 shows.last_collected_at만 갱신(제목·공연장 등 admin 수정 보호). 회차는 (show_id, starts_at) upsert. 일정은 기존 행과 (kind, label, 회차, rule_key)로 대조해 locked=true 또는 source가 collected/computed가 아닌 행(=admin 수정)은 건드리지 않음. 공지는 (vendor_id, vendor_notice_id) upsert.
- `--dry-run --limit N --cache DIR`로 DB 없이 확인. 표본 결과: docs/samples/nol-dry-run.json.

## GitHub Actions (.github/workflows/collect.yml)
- cron `17 0,6,12,18 * * *` (UTC) = KST 03:17·09:17·15:17·21:17. workflow_dispatch로 수동 실행 가능. 환경변수는 Secrets 2개만.
- 60일 비활성 대응: 스케줄 실행마다 마지막 커밋이 50일 이상이면 빈 커밋을 push(permissions: contents: write, GITHUB_TOKEN 사용).
- Secrets(저장소 Settings → Secrets and variables → Actions → New repository secret): `SUPABASE_URL`(프로젝트 URL), `SUPABASE_SERVICE_KEY`(service_role 키). 프론트에는 anon 키만 쓴다.

## 데이터 구조 (1단계, 마이그레이션 1개)
- vendors: 예매처 마스터(nol만 active). refund_rules의 기본값 소유자.
- shows: 공연(제목, 공연장, 장르, 관심 여부, last_collected_at, merged_into_id=합치기 흔적).
- show_dates: 회차(일시). 공연일은 여기만 저장하고 schedules에는 넣지 않는다.
- show_links: 공연↔예매처 링크(상품 URL, 원문 공지 URL). (vendor, product_url) 유일.
- schedules: 선예매/일반예매/취소마감/취소표 지점. label로 선예매 구분. source=collected|manual|computed, computed는 rule_key와 show_date_id를 가짐. locked=true면 재계산 보호.
- refund_rules: 취소표 규칙. show_id null=예매처 기본값, show_id 있음=공연별 덮어쓰기(같은 rule_key 대체). base+offset_days+time_of_day+date_only로 계산.
- vendor_notices: 공지 원본. (vendor, vendor_notice_id) 유일 → 새 공지만 detail_fetched_at null로 들어와 상세 수집 대상이 됨.
- collect_runs: 수집 실행 로그(마지막 수집 시각, 신규 건수, 오류).
- admin_users + tk_is_admin(): admin 계정 등록. 뷰 calendar_items = schedules ∪ show_dates(kind=show_date).
- RLS: 화면용 테이블만 select 공개, 나머지는 admin만. insert/update/delete는 is_admin()만. 수집기는 service 키로 RLS 우회. (상세는 결정 사항 참고)

## 결정 사항
- 키: service 키는 GitHub Actions secrets에만. 프론트는 anon 키만.
- 수집 전제: 공지 목록 1페이지 + 신규 공지 상세만 읽는다.
- '일반예매 오픈 당일 자정' = 오픈일 다음날 00:00으로 해석(offset_days=1, time 00:00). 틀리면 refund_rules 값만 바꾸면 됨.
- 취소표 계산 함수(4번)는 아직 없음. computed 행 재계산 시 locked=true 행은 건드리지 않기로.
- admin 등록: Supabase Auth에서 가입 후 SQL 에디터에서 1회 실행 →
  `insert into admin_users(user_id) select id from auth.users where email = '가입한이메일';`
- RLS 조회 범위: vendors, shows, show_dates, show_links, schedules, refund_rules는 누구나. vendor_notices, collect_runs, admin_users는 admin만. 뷰 calendar_items는 security_invoker.
- refund_rules 'general_open_plus_7d'는 NOL 규정 확인 전까지 enabled=false.
- 일시는 전부 timestamptz(UTC 저장). 날짜 계산(관람 N일 전, 자정 등)은 4번 구현 시 `at time zone 'Asia/Seoul'`로 KST 기준 처리하기로 함.
- vendor_notices.parse_status: pending | ok | needs_review. 파싱 실패 공지는 버리지 않고 needs_review + parse_error로 보관.

## 2번(수집) 범위 (사용자 고지)
- 공지 상세 표본은 2개만 연다. 더 필요하면 먼저 묻는다.
- 수집기는 목록 1페이지 + 신규 공지 상세만 읽고 요청 사이 간격을 둔다.
- 파싱 실패 공지는 vendor_notices에 needs_review로 남긴다. 보고 10줄 이내.

## 찜 수 (2026-12-10 추가)
- NOL 상품 페이지의 "N명 찜"은 SSR HTML에 없고 클라이언트가 `GET https://nol.yanolja.com/ticket/products/api/pinned-count?goodsCode={상품번호}` → `{"count":85}`로 받는다. 쿠키 없이 UA만으로 200.
- 4차 마이그레이션 20261210000000_pinned_count.sql: shows.pinned_count, pinned_count_at. 적용 완료(2026-12-10). 컬럼이 없어도 수집기는 경고만 내고 나머지는 정상 진행하도록 돼 있다.
- 수집기: 신규 공지 처리 뒤 NOL 링크가 있는 모든 공연의 찜 수를 2초 간격으로 갱신(공연 수만큼 요청, 17건 ≈ 35초). dry-run은 신규 공지 것만 찍는다.
- 화면: 필터 줄에 "찜 1000명 이상" 토글(app.js PINNED_MIN=1000, 기본 켜짐 — 끄면 전체), 상세 제목 옆에 "N명 찜".

## 멜론티켓·티켓링크 수집 조사 (2026-12-10, 코드 없음)
### 멜론티켓 (ticket.melon.com)
- robots.txt 없음(404) → 명시된 금지 경로 없음.
- 티켓오픈소식 목록 https://ticket.melon.com/csoon/index.htm 은 껍데기(50KB)만 SSR. 목록은 `POST /csoon/ajax/listTicketOpen.htm` (form: schGcode, pageIndex, orderType, schText)로 HTML 조각을 받아 끼움. 헤드리스 불필요(일반 POST면 됨, 미확인).
- 장르 필터: schGcode=GENRE_CON_ALL(콘서트), GENRE_FAN_ALL(팬클럽/팬미팅). 날짜별 목록 `listTicketOpenByDay.htm`도 있음.
- 목록 AJAX(2026-12-10 확인): 일반 POST로 200, 1페이지 10건(li). 항목 = 티켓오픈일 1개("2026.12.11(금) 18:00"), 제목, 공지 id(csoonId → /csoon/detail.htm?csoonId=N), 등록일, 조회수, 포스터. 공연장·상품 URL·선예매/일반예매 구분은 목록에 없음.
- 공지 상세(/csoon/detail.htm?csoonId=13471) SSR: "티켓오픈일정" 블록 ul.list_schedule > li > dl.schedule_info(dt 종류="티켓오픈 "/선예매 등, dd 일시 "2026년 12월 11일 (금) 18:00") 여러 개 가능 → 선예매/일반예매 구분 가능할 것으로 보임(표본은 1행). 기본정보는 자유 텍스트("- 공연일시 : 12월 26일 6시 - 9시", "- 공연장소 : 무신사 게러지홀") → 회차 시각은 문장 파싱 필요.
- 상품 링크: 상세보기 버튼 onclick bannerLanding('TD','214507') → prodId. 상품 URL https://ticket.melon.com/performance/index.htm?prodId=214507 확인(일반 GET 200, 108KB).
- 상품 페이지(2026-12-10 확인): 공연장(무신사 개러지)·공연기간(2026.12.26 - 2026.12.26)·공연시간 텍스트("2026년 12월 26일(토) 오후 6시")는 SSR. 회차 목록은 Handlebars 템플릿({{perfDay}}, {{scheduleNo}})을 클라이언트가 채움 → 회차별 구조 데이터는 SSR에 없음(엔드포인트 미확인). 회차는 공연시간 문장 파싱 또는 공연기간 날짜로 대체.
- 취소 규정: "취소마감시간 이후 또는 관람일 당일 예매 건은 취소 불가"만 있고 마감 시각(전일 17:00 같은) 규칙 문구·요일 예외 없음 → NOL과 비교 불가(미확인). 수수료 표는 SSR: 예매 후 7일 이내 없음 / 예매 후 8일~관람일 10일 이내 장당 4,000원(10% 한도) / 9~7일 전 10% / 6~3일 전 20% / 2~1일 전 30%. NOL과 구간 동일, "예매 후 7일 이내 무료" 조건이 추가.
- 글로벌 구분: 글로벌 예매는 별도 도메인 global.melon.com(/performance/index.htm?langCd=EN&prodId=같은 번호) → ticket.melon.com만 수집하면 됨.
### 티켓링크 (www.ticketlink.co.kr)
- robots.txt: `User-agent: *` Allow / , Disallow /reserve /my /ids /facility /search, /global/*/reserve, /global/*/my → 공지·상품 페이지 허용. 글로벌 예매는 `/global/` 경로로 분리.
- 티켓오픈 공지는 고객센터 공지사항 https://www.ticketlink.co.kr/help/notice 의 "티켓오픈" 탭. 목록은 `GET /help/getNoticeList?page=&noticeCategoryCode=TICKET_OPEN&title=&sortCode=OPEN_DATE|REGISTE_DATE` JSON(result.result.result[], result.result.paging). 헤드리스 불필요(미확인).
- 목록 JSON(2026-12-10 확인): 일반 GET으로 200, 1페이지 15건, TICKET_OPEN 전체 34건(3페이지, paging.totalItemCount·pageCount 제공). 항목에 공연장(placeName), 상품 id(productId)와 URL(reserveWebUrl=/product/{id}), 오픈 일시(ticketOpenDatetime, 1개), 공지 본문 HTML(content), 분류(mainCategoryId=10 공연, subCategoryId: 14=콘서트·팬미팅, 15=연극, 16=뮤지컬, 18=클래식, 85=가족뮤지컬), 글로벌 노출 여부(globalWebExposureYn Y/N) 포함 → 공지 상세 따로 열 필요 없음.
- 장르: 서버 필터 파라미터 없음(전 장르 섞여 옴). 제목만으로는 못 거름("[단독판매]" 머리말뿐, 장르 머리말 없음) → subCategoryId=14로 거른다. 3페이지(34건) 다 읽어야 콘서트 전부 나옴.
- 본문(content)은 자유 텍스트: "공연 기간 : 2027년 02월 20일 (토) ~ 02월 21일(일)", "공연 시간 : 토 17시 / 일 15시", "공연 장소", 가격. 선예매/일반예매 구분은 본문·필드에 없음(표본은 일반 1건, 선예매 있는 공지는 본문 문장으로 적힐 가능성). 취소 마감·수수료 규정: 공지에 없음 → 미확인(상품 페이지 /product/{id} 확인 필요).
- 글로벌: globalWebExposureYn=Y(예: CRAVITY 팬파티) + 글로벌 예매는 /global/ 경로. 국내 공지 목록에는 글로벌 전용 공지가 섞이지 않는 것으로 보임.
### 결론
- 먼저 할 쪽: 티켓링크. 목록 JSON 한 번에 공연장·상품 URL·장르·본문까지 와서 공지 상세 조회가 필요 없다(3페이지 × 1요청). 멜론은 목록(10건/페이지) + 공지 상세 + 상품 페이지 3단계이고 회차·취소 마감도 문장 파싱/미확인.
- NOL과 합칠 기준: 공연장 이름(정규화: 공백·괄호 제거) + 첫 공연일(날짜) + 제목 유사도. 티켓링크 손태진·변진섭(이천/천안)은 NOL에도 있어 표본으로 쓸 수 있음(NOL "2027 손태진 … - 성남" 1회차 2027-02-20 vs 티켓링크 공연 기간 시작 2027-02-20, 공연장 성남아트센터 오페라하우스 동일).

## 티켓링크 수집기 (collector/ticketlink.js, 2026-12-11, 2단계 코드 완료·실행 대기)
- 목록 JSON 최대 3페이지(2초 간격), subCategoryId=14만, webExposureYn=N(국내 비노출)은 제외. globalWebExposureYn=Y는 "글로벌에도 노출"이라 제외하지 않음(CRAVITY 팬파티처럼 국내 공연). 공지 상세·상품 페이지 안 엶.
- 파싱: 공연장=placeName, 상품 URL=/product/{productId}(없으면 공지 URL), 오픈 일시=ticketOpenDatetime → kind general(선예매 구분 없음). 회차=본문 "공연 기간"(범위면 날짜 전개, 31일 상한) + "공연 시간"(요일별 "토 17시 / 일 15시", 평일/주말, 여러 시각) → 못 풀면 date_only + needs_review. 취소 마감 없음(화면에 "확인 필요"). registerDatetime은 epoch ms.
- 합치기(matchShow): 기존 공연(merged_into_id null, 티켓링크 링크 없는 것)과 공연장 정규화(공백·괄호 제거, 포함 관계 허용) + 첫 공연일 + 제목 bigram Dice. merge = (공연장·날짜 일치 & sim≥0.45) 또는 (첫 회차 날짜+시각 일치 & sim≥0.85, 공연장 달라도). candidate = 둘 중 하나 일치 + 보조 조건(따로 넣고 vendor_notices.parse_error "합치기 후보: …"). 그 외 new. NOL 회차가 date_only(시간 미정)면 시각 일치 규칙은 못 쓴다(변진섭 천안이 그 경우 → 후보 유지).
- dry-run은 SUPABASE_URL + SUPABASE_ANON_KEY(publishable)로 읽기만 해서 판정. 표본 결과 docs/samples/ticketlink-dry-run.json: 손태진 성남 merge(공연장·날짜·제목 모두 일치), 변진섭 천안 candidate(제목·날짜 일치, 공연장 "천안 봉서홀" vs NOL "천안시청 봉서홀" 불일치), KIM JAE WON 팬미팅 new.
- 취소 마감(cancelDeadline): 관람일 1일 전 17:00, 요일 예외 없음. 연휴 예외 = 관람일이 "공휴일을 포함한 휴일 묶음(주말+공휴일 연속 구간)" 안이거나 그 다음날이면 묶음 시작일 1일 전 17:00. 평범한 주말은 묶음 아님. 공휴일 목록 없는 해·묶음 5일 초과면 비우고 needs_review. 공휴일은 collector/holidays.js(nol.js와 공유, 2026~2027). 규칙은 refund_rules(ticketlink, cancel_deadline, show_weekday null) → 공연별 show_id 행이 있으면 그것이 우선(cancelRuleFor).
- writeRecords: product_url로 아는 공연이면 재수집(티켓링크만 걸린 공연=own: 회차·취소 마감 갱신, 합쳐진 공연=merged: 오픈 일정만). merge 판정이면 기존 공연에 show_links + 티켓링크 일반예매 일정만 추가(회차·취소 마감·제목·공연장은 기존 유지). 그 외 공연 생성. schedules는 vendor_id=ticketlink 행만 대조(NOL 행과 안 섞임), locked·admin 수정 행은 건너뜀. collect_runs는 vendor_id='ticketlink'로 기록.
  - 6차(20261211000001_vendor_cancel.sql, 사용자 실행 필요): schedules_computed_uniq에 vendor_id 포함 → 합쳐진 공연도 회차마다 예매처별 취소 마감을 각각 저장(merged 모드도 취소 마감 생성). show_dates.time_source(예매처 id) 추가: 시간 미정 회차를 다른 예매처 시각으로 채운 출처(null=원본/admin). 변진섭 천안 티켓링크 공연(58d3532d)을 NOL 공연(5d91e230)에 merged_into_id로 연결하고 링크·일정·공지를 옮기며 NOL 3/6 회차를 17:00(time_source=ticketlink)으로 채움.
  - 합치기 추가 기준: 한쪽 회차가 date_only면 날짜 일치 + 제목 유사도≥0.85로 merge. merged 모드에서 기존 회차가 date_only이고 티켓링크에 시각이 있으면 starts_at·date_only=false·time_source=ticketlink로 채움(date_only=false인 행은 안 건드림 = admin 수정 보호). 없는 날짜는 추가.
  - nol.js도 맞춤: schedules 대조를 vendor_id=nol 행으로 한정, 시각 미정 회차는 같은 KST 날짜 행이 있으면 재사용(다른 예매처가 채운 시각을 00:00 행으로 되돌리지 않음), 취소 마감의 회차 매핑은 시각→날짜 순.
  - 화면: 취소 마감 라벨에 예매처 이름("취소 마감 · 티켓링크") — 캘린더 칩(line1), 상세 일정 목록·회차별 취소 마감(같은 회차에 여러 개면 " / "로 나열).
  - 1차 실제 수집 결과(2026-12-11): NOL 23, 티켓링크 16. 양쪽 걸친 공연은 변진섭 이천(공연장 "이천 아트홀"/"이천아트홀" 정규화 일치 + 날짜 + 제목). 손태진 성남은 티켓링크 공지(오픈 12/10 19:00)가 첫 실제 실행 때 이미 오픈돼 오픈예정 목록에서 빠져 있어 합쳐지지 않음 → collect 워크플로 Run workflow에서 ticketlink_sample=true로 돌리면 저장된 1페이지 표본으로 보충(그 공지만 신규로 처리).
- collect.yml: 이름 collect, NOL → 티켓링크 순서, 둘 다 continue-on-error, 하나라도 실패하면 마지막 단계에서 잡 실패 처리. keepalive는 always().
- 5차 마이그레이션 supabase/migrations/20261211000000_ticketlink_rules.sql(사용자 실행 필요, 새 테이블·컬럼 없음): vendors.ticketlink active; 티켓링크 refund_rules 6행(cancel_deadline 전일 17:00, general_open_midnight, general_open_plus_7d(관람 10일 전보다 이를 때만 — 계산기 구현 시 적용), before_show_10d/7d/3d); 멜론 4행(general_open_plus_7d 켬, before_show_10d/7d/3d; 취소 마감 없음). 취소표 지점(refund_point) 계산 자체는 아직 어느 수집기도 안 한다(A단계 범위 밖).
- 표본(dry-run, 캐시) 취소 마감: 손태진 성남 2/20(토)17:00→2/19(금)17:00, 2/21(일)15:00→2/20(토)17:00; 변진섭 천안 3/6(토)17:00→3/5(금)17:00; KIM JAE WON 12/30(수)→12/29(화)17:00. 연휴 점검: 설(2/6~9) 안·다음날(2/10) 공연 → 2/5(금)17:00, 3/1(월) 공휴일·3/2 → 2/26(금)17:00.

## B1단계: admin 로그인, 관심 공연, 취소표 지점 (2026-12-11 코드 완료, Supabase 설정 대기)
- 상세 이동 안 되던 원인: 사용자가 연 것은 로컬 복제본(Documents\ticket-open-calendar, 127.0.0.1:8790)이고 그 복제본이 c3e283f(상세 화면 이전)에 멈춰 있었음 → git pull로 맞춤. 배포 사이트는 캘린더 칩·리스트 카드·임박한 일정 실제 클릭 모두 정상. 로컬로 볼 때는 먼저 git pull. 추가로 브라우저 캐시 대비 index.html의 script/css에 버전 쿼리(?v=…) 추가로 해결. 앞으로 js/css 바꾸면 index.html의 v= 값을 올린다.
- web/js/auth.js: Supabase Auth 이메일(비밀번호 또는 메일 링크). 권한은 db.rpc('tk_is_admin')로 묻고 Auth.isAdmin()에 보관. 로그인 UI는 하단 "관리자" 작은 링크 → 폼 토글.
- 관심 공연: shows.is_favorite. 상세 "★ 관심 공연" 토글(admin에게만 보임, 저장은 supabase-js update → RLS tk_is_admin). 캘린더 상단 "★ 관심 공연만" 필터(#fav-filter). 관심 공연은 제목 앞 ★(data.js mk의 title, item.fav).
- 취소표 지점(refund_point): DB 저장 없음. Data.build()가 관심 공연에만 refund_rules(enabled, 공연별 show_id 덮어쓰기 우선)로 계산. 공연에 링크된 예매처 중 vendors.active인 것만(멜론 제외). base show_date → 회차마다 날짜만, base general_open → 그 예매처 일반예매 오픈 기준(time_of_day 있으면 그 시각, date_only면 날짜만, 둘 다 없으면 오픈 시각). general_open_plus_7d는 가장 이른 회차 10일 전보다 이를 때만. 같은 날·같은 규칙·같은 회차 지점은 한 칩으로 합치고 예매처 이름 나열. 종류 칩/필터 "취소표 지점"(#D9F2EC/#0F5A4A) 다시 켬. 상세에 지점 목록 + 구글 캘린더 링크.
- 관심 토글 뒤 Data.rebuild(data)로 items 재계산(원본은 data.raw).
- Supabase 설정 필요(사용자): Authentication → URL Configuration → Redirect URLs에 https://cherrycoding0.github.io/ticket-open-calendar/** 추가만 한다. Site URL은 바꾸지 않는다(같은 프로젝트를 쓰는 방명록의 인증 메일이 그 값을 쓰기 때문). 대신 메일 링크 호출에 emailRedirectTo=config.js의 SITE_URL을 명시한다(허용 목록에 있으면 그 주소로 돌아옴). 비밀번호 로그인은 redirect가 없어 설정 무관. Authentication → Users → Add user(이메일+비밀번호, Auto Confirm). 그 뒤 supabase/admin_user.sql(이메일 바꿔서) 실행해 admin_users에 등록.
- 검증(DB 기준, 손태진 성남 관심 가정): 2/21 회차 지점 = 2/11 관람 10일 전, 2/14 7일 전, 2/18 3일 전(NOL·티켓링크 합침). 그 외 12/11 00:00 오픈 당일 자정(둘 다), 12/11 미입금분(NOL), 12/17 19:00 오픈+7일(티켓링크).

## B2단계: 정보 수정, URL 직접 추가, 합치기 후보, .ics (2026-12-11 코드·배포 완료, 7차 SQL 대기)
- 7차 SQL supabase/migrations/20261211000002_admin_edit.sql(사용자 실행 필요): show_dates.locked, url_requests(대기 URL), merge_decisions("다른 공연" 쌍). 새 테이블은 RLS(admin_only, tk_is_admin) + GRANT(service_role, authenticated). 실행 전에는 회차 수정·URL 추가·다른 공연 버튼이 "7차 SQL 필요" 안내로 실패한다.
- web/js/admin.js(AdminUI): admin에게만 붙는 편집 UI + 관리 화면(#/admin, 하단 로그인 상태의 "관리 화면" 링크).
  - 상세 편집: 회차 "수정"(show_dates.starts_at, date_only=false, locked=true, time_source=null), 일정 "수정/삭제"(schedules kind·starts_at·label·show_date_id, locked=true), "+ 일정 추가"(source=manual, locked=true, 예매처 선택). 수집기는 locked 행과 locked 회차의 같은 날짜를 건드리지 않는다(nol.js·ticketlink.js show_dates select에 locked 포함).
  - 합치기 후보: vendor_notices parse_status=needs_review & parse_error "합치기 후보: 제목 (uuid)"에서 쌍을 뽑아 나란히 표시. "합치기"=mergeShows(기존 행 안 지움: 회차는 같은 날짜 없으면 옮기고, 있으면 시간 미정만 채우고 취소 마감의 show_date_id를 대상 회차로 바꿈 → show_links·schedules·vendor_notices show_id 이동 → merged_into_id). "다른 공연"=merge_decisions insert + 공지 parse_status ok. 수집기(ticketlink main, requests)는 decided 쌍이면 후보로 올리지 않는다.
  - URL 직접 추가: NOL(nol.yanolja.com/ticket/products/N)·티켓링크(ticketlink.co.kr/product/N)만 pending, 그 외 unsupported로 저장. 목록에 대기/완료/실패/지원 안 함 + 결과 문구 + 공연 링크.
- collector/requests.js: collect.yml의 첫 단계(node requests.js, continue-on-error). url_requests pending 20건까지 순서대로. NOL: 상품 페이지 1회 → parseProduct → 공지 없이 pseudo notice(bookingOpenTime이 epoch/ISO면 일반예매로) → ticketlink.matchShow(…, "nol")로 합치기 판정 → merge면 show_links만 추가 후 nol.writeRecords(product_url로 찾아 회차·일정 채움). 티켓링크: 상품 페이지 파싱기가 없어 공지 목록 1~3페이지에서 productId를 찾는다(없으면 failed: 이미 오픈된 상품). nol.js·ticketlink.js는 직접 실행일 때만 main을 돌리고 함수를 export한다. dry-run: `node requests.js --dry-run --url URL [--cache ../docs/samples]`(ANON 키로 판정만).
- .ics(web/js/ics.js, 로그인 불필요): 상세 일정 목록·취소표 지점에 체크박스, "모두", "체크한 N개 캘린더에 추가(.ics)". VTIMEZONE Asia/Seoul, 시각 있는 건 TZID, 날짜만은 VALUE=DATE 종일. 파일명=공연 제목.ics.
- 미확인: admin 로그인 상태의 편집·합치기·URL 추가는 계정이 없어 실제 클릭 검증 못 함(코드·문법·dry-run만). 다음 단계는 사용자가 보낼 때까지 시작하지 않는다.

## 화면 최적화 (2026-12-11, 배포 완료)
- 가로 넘침: html { overflow-x: clip } + 원인 제거(임박한 일정 li의 1fr → minmax(0,1fr)와 min-width:0, 카드·칩·칸 min-width:0, 상태 문구 말줄임). 390/768/1280/1920 모두 scrollWidth == clientWidth 확인.
- 헤더 높이는 app.js trackTopbar()가 --topbar-h로 갱신 → 리스트 날짜 머리글·임박한 일정 sticky 위치. 헤더 배경 불투명(var(--card)) 전체 폭.
- 모바일(≤767px): 리스트 기본. 캘린더는 점 모드(Calendar.render compact: 종류별 색 점 최대 4개, 넘치면 +N) + 날짜 탭하면 #day-list에 그날 카드(ListView.card 재사용), 기본 선택 오늘(state.selectedDay, 달 이동 시 그 달의 오늘/1일). 헤더 2줄(제목·검색·보기 전환 / 달 이동), 필터 줄만 가로 스크롤 허용, 터치 영역 44px.
- 상세: 취소표 지점을 회차별 묶음(.refund-group, 오픈 기준 지점은 "예매 오픈 기준"), 내용이 같은 회차는 "1/22, 1/23 회차"로 합침. 취소표 지점은 날짜만(it.time=""로 "시간 미정" 없음, 임박한 일정·캘린더도 동일). 구글 캘린더 링크는 같은 줄 오른쪽(row-main basis 0).
- PC 캘린더 칩에 공연명이 없던 원인: 티켓링크 공지 "[공연명] 티켓오픈"을 cleanTitle이 모두 깎아 shows.title=''(슈피겐홀, product 67619). 수집기 수정(대괄호 안을 제목으로) + 화면 대체("(제목 없음) 공연장") + 8차 SQL(실행됨). 그런데 그 공지 제목은 "[단독판매] 티켓오픈 안내"뿐이어서 8차가 "단독판매"로 채움 → 수집기는 제목에 공연명이 없으면 본문의 "공연명:" 또는 "티켓오픈 안내입니다" 윗줄을 쓰도록 고쳤고(buildRecords), 기존 행은 9차 SQL(실행했으나 본문 형식이 달라 0행) → 10차 supabase/migrations/20261211000005_title_first_line.sql(본문 첫 줄 규칙)도 "공연정보" 소제목을 집어 실패 → admin 상세에 "제목·공연장 수정" 버튼(AdminUI.titleEditor, shows.title/venue update)을 넣어 화면에서 고친다. 수집기는 기존 공연의 제목·공연장을 다시 쓰지 않으므로 유지됨. 실제 본문은 2번째 줄이 "<이상준쇼 - 솔로파티> 티켓오픈 안내입니다."(같은 줄) 형식이라 수집기에 같은 줄 규칙(꺾쇠 제거) 추가. 사용자가 이 공연 정보는 필요 없다고 해서 DB 행은 그대로 둠(제목 "공연정보").
- 참고: js/css를 바꾸면 index.html의 ?v= 값을 올린다(현재 20261211i). 모바일 상세는 .d-long/.d-short로 날짜를 짧게, 링크 문구 "구글 캘린더".

## 공연 숨기기·모바일 겹침·멜론 수집기 (2026-12-11)
- 11차 SQL supabase/migrations/20261211000006_hidden.sql(실행 완료): shows.hidden. Data.load()가 hidden=true id를 따로 조회(컬럼 없으면 숨김 없음으로 동작)해 build에서 제외. admin 상세 "숨기기/다시 보이기"(AdminUI.hideToggle), 필터줄 "숨긴 공연 보기"(#hidden-filter, admin만, "(숨김)" 접두). 수집기는 기존 공연의 hidden을 안 건드림(shows update 안 함).
- 모바일 리스트 겹침: .topbar z-index 30 > .day-head z-index 10(top: var(--topbar-h), 불투명) > .cards/.card z-index 0. 버전 쿼리 20261211j.
- 멜론 수집기 collector/melon.js (ticketlink.js 구조, 아직 DB 쓰기 전·collect.yml 미등록): 목록 POST /csoon/ajax/listTicketOpen.htm GENRE_CON_ALL·GENRE_FAN_ALL 각 1페이지(10건씩), 목록 티켓오픈일이 오늘(KST) 이전이면 상세 안 열고 제외(미표기면 상세 열어 오픈·공연일 중 하나라도 오늘 이후일 때만 저장, 전부 지났으면 vendor_notices에 ok+"지남 → 저장 안 함" 메모만), 한 실행 최대 25건(--limit), 새 공지마다 상세 1회(상품 페이지 안 엶), 2초 간격, --cache DIR로 docs/samples/melon-*.html 재사용. 상세: ul.list_schedule > dl.schedule_info(dt 종류, dd 일시) → 티켓오픈/일반=general, 그 외=presale(label=종류); 본문 "- 공연일시 : …", "- 공연장소 : …" 문장 → 회차/공연장(시각 없으면 date_only+needs_review); 상품 URL bannerLanding('TD','prodId') → /performance/index.htm?prodId=. 취소 마감은 비움. ticketlink.writeRecords(d, rec, match, vendor)로 저장, matchShow·merge_decisions 그대로.
- 표본(2026-12-11 새 요청 3회: 목록 2 + 공지 13476 1): docs/samples/melon-list-*.html, melon-notice-13476.html, melon-dry-run.json. 지난 조사 때 저장한 멜론 표본은 없었다.
- 12차 SQL supabase/migrations/20261211000007_melon_active.sql(실행 완료): vendors.melon active. collect.yml에 "Collect Melon" 단계(id melon, continue-on-error) 추가. 실행 후 확인 SQL supabase/check_vendors.sql.

## 멜론 실행 위치 시험 (2026-12-11)
- GitHub 러너(해외 IP)에서 멜론 목록 API가 HTTP 423 → collect.yml 멜론 단계 `if: false`로 꺼 둠(실패 보고 조건에서도 제외).
- Edge Function 시험 supabase/functions/melon-probe/index.ts: 멜론 목록 1회 POST → {melon_status, region(SB_REGION)}. 지역은 배포 설정이 아니라 호출마다 `x-region: ap-northeast-2` 헤더(또는 SDK region 옵션, forceFunctionRegion 쿼리)로 지정; 응답 헤더 x-sb-edge-region으로 확인. 배포: `npx supabase login` → `npx supabase functions deploy melon-probe --project-ref kkcusxudjipsfdxyejcq --no-verify-jwt`. 결과(2026-12-11): x-sb-edge-region ap-northeast-2(서울)에서도 melon_status 423 → 해외 IP가 아니라 데이터센터/클라우드 IP 차단. 시험 함수 코드 삭제(원격 함수는 사용자가 `npx supabase functions delete melon-probe --project-ref kkcusxudjipsfdxyejcq`), collect.yml 멜론 단계 제거. melon.js는 남겨 둠(로컬 PC 등 주거용 IP에서만 동작). 멜론 보류.

## 멜론 개인 PC 실행 (2026-12-11)
- 멜론은 개인 PC(가정용 IP)에서만: collector `npm run collect:melon`(melon.js). 루트 .env(SUPABASE_URL, SUPABASE_SERVICE_KEY) 자동 로드, collect_runs 기록, 마지막 ok 실행 후 6시간 가드(--force 무시), 대기 중 멜론 url_requests를 상품 페이지 1회(parseProduct: og:title/.place/#periodInfo/.box_concert_time)로 처리(오픈 일정 없음 → needs_review). requests.js(Actions)는 vendor_id=neq.melon만. admin classify에 멜론 상품 URL(prodId) 추가.
- 13차 SQL supabase/migrations/20261211000008_vendor_last_collected.sql(실행 완료): vendors.last_collected_at. melon.js가 실행 끝에 갱신, 사이트 상단 "멜론 수집 M/D HH:MM" / 3일 초과·없음이면 "멜론 수집 지연"(.melon-status.late). Data.load는 컬럼 없으면 vendors를 다시 조회(폴백). 버전 쿼리 20261211k.
- 안내 문서 docs/melon-local.md, 스케줄러용 scripts/melon-collect.cmd(git pull 후 실행, 로그 %LOCALAPPDATA%\ticket-open-melon.log). 표본 docs/samples/melon-product-214508.html(새 요청 1회).
- 2026-12-11 "불러오는 중…" 정지 수정: auth.js onAuthStateChange 콜백에서 checkAdmin(rpc)을 await하면 supabase-js auth 잠금과 맞물려(특히 로그인 상태에서 토큰 갱신 시) 이후 쿼리가 영원히 대기 → setTimeout(0)으로 콜백 밖에서 실행. 버전 쿼리 20261211l.

## 회차 딥링크·회차별 .ics (2026-12-11)
- `#/show/<id>?date=YYYY-MM-DD`(app.js detailDate → DetailView focusDate): 그 날 회차·그 회차 취소 마감·취소표 지점만 보이고(예매 오픈 일정·오픈 기준 지점은 유지), 머리띠(.focus-bar)에 "M/D (요일) HH:MM 회차 · 예매처 기준" + "전체 회차 보기" + "이 회차 일정 한 번에 받기(.ics)"(지점+취소 마감+공연일) + "이 회차 링크 복사". 각 회차 행에 "이 회차 링크 복사"(로그인 불필요, SITE_URL 기준 주소, clipboard 실패 시 prompt). 없는 날짜면 경고 후 전체 표시.
- ICS.build(items, show, {siteUrl}): DESCRIPTION에 "예매처: …", 상품 링크, "사이트 상세: 딥링크". 버전 쿼리 20261211m.
- 구글 캘린더 링크(트위터 공유용, 2026-12-11): 사이트 주소·딥링크 없음, 상품 링크만. 제목 "[취소표] 공연명 1/22(금) · 관람 10일 전" / "[취소 마감] 공연명 1/22(금)" / "[공연일] …" / "[선예매·라벨] …" / "[일반예매] …"; 설명 = RULE_DESC(rule_key별 수수료 변화 한 줄, data.js refund_point에 ruleKey 추가) + "NOL 티켓 기준" + 상품 링크. 회차 화면 "이 회차 구글 링크 전부 복사"(#focus-gcal-copy): "1/22(금) 공연 기준 · NOL 티켓" + "관람 10일 전 1/12: <링크>" 줄들(지점+취소 마감, 날짜순). .ics는 그대로(사이트 링크 포함). 버전 20261211n.
- 2026-12-11 모바일 리스트 겹침 실제 원인: style.css 뒤쪽 `.upcoming { position: sticky; top: 96px }`가 모바일 미디어쿼리의 `position: static`을 덮어써(같은 선택자·나중 규칙 우선) 모바일에서 임박한 일정이 헤더(111px) 밑 96px에 붙어 날짜 머리줄·카드를 가림. sticky는 `@media (min-width: 1001px)`(2단)에서만, top은 calc(var(--topbar-h) + 16px). `.layout`에 position:relative·z-index:0·isolation:isolate로 본문을 헤더 아래 한 층으로 묶음. 숨기기 기능은 배포본과 코드 일치(변경 없음). 버전 20261211o.
- 2026-12-11 지난 일정 회색 보강: 캘린더 오늘 이전 칸 .day.past-day(배경 #f3f3f0, 날짜 #a3a39c), 모바일 점은 그 종류 일정이 모두 지났으면 .dot.past-dot(#c4c4bd), 상세 지난 줄 .past-text 색 #9a9a94로 더 연하게. 기존: 리스트 카드·캘린더 칩 .past, 임박한 일정은 지난 것 제외. 버전 20261211p.
- 2026-12-11 상세 표시 정리(기능·데이터 그대로): 지난 줄 .row.is-past(opacity .45, 칩 회색, "종료" .end-tag, 체크박스 disabled·pickable 제외, 구글 캘린더 href 제거 .gcal.disabled, 회차 .ics(focus-ics)도 지난 것 제외, "모두"는 :not(:disabled)만). 일정 목록 세 묶음 li.item-head(예매/공연일/취소 마감, 묶음 안 시간순). 취소표 박스(.refund-group) 지점이 모두 지나면 .done(회색)+.collapsed, 제목 "… · 종료", 제목 눌러 펼침. 예매처 이름은 공연 예매처가 2곳 이상일 때만 같은 줄 .v-name(회차 줄 취소 마감 문구도 동일). 상세 날짜·시각 말줄임 제거(.nw 단위 줄바꿈). a.btn inline-flex 가운데, #detail-links .btn 44px. 제안만: 회차 목록의 취소 마감은 일정 "취소 마감" 묶음과 중복. 버전 20261211q.
- 2026-12-11 "★ 관심 공연만" 필터 기본 켜짐(state.favOnly=true, 버튼 on 표시). 버전 20261211r.
- 2026-12-11 취소 마감 강조(데이터 그대로): 상세 제목·공연장 아래 #cancel-banner(지나지 않은 가장 가까운 취소 마감: 큰 D-day + 일시, 아래 "회차 공연 취소 마감 · 예매처"; 색 #FAEEDA/#EF9F27/#633806/#854F0B; 모두 지나면 .done 회색 "취소 마감 종료"; 회차 딥링크면 그 회차 마감만). 일정 묶음 순서 취소 마감 → 공연일 → 예매, 취소 마감은 li.cancel-card(주황 테두리, 알람 아이콘) 줄마다 .dd-badge(가장 가까운 것 .next #EF9F27, 나머지 #FAC775) + 일시 크게 + 회차 "… 공연" + 예매처(여러 곳일 때), 12시 전이면 .am-tag "오전 마감". 캘린더 칩 .chip.kind-cancel_deadline 2px 테두리, 리스트·임박 칩은 inset 1.5px. 버전 20261211s.
- 2026-12-11 상세 정리: 다음 취소 마감 배너(#cancel-banner) 삭제. 일정 영역은 취소 마감 카드 → 예매 두 묶음(공연일 묶음 삭제, 체크/.ics 대상도 그 둘만; 회차 .ics(focus-ics)는 그대로 공연일 포함). 회차 줄 .date-row: [공연일] 검은 칩 + 일시, .date-line2(취소 마감 · 이 회차 링크 복사 · 작은 "캘린더" 구글 링크), 767px 이하면 둘째 줄. 지난 회차는 markPast(회색·종료·캘린더 비활성). 버전 20261211t.
- 2026-12-11 상세 지난 일정 정리(렌더마다 isPast로 재계산, 새로고침 반영): 일부만 지난 묶음(회차 목록·취소 마감 카드·예매·취소표 회차 박스)은 pastLast로 지난 줄을 묶음 맨 아래. 모두 지난 묶음은 화면 맨 아래 section.past-box("지난 일정 · N건", 회색, 기본 접힘, 제목 눌러 펼침)로 옮김(예매는 li.past-group으로 소제목+줄 묶음). 기존 .refund-group.done 개별 접기는 이 상자로 대체. 지난 줄 체크박스 disabled라 "모두"·.ics 대상 아님. 남은 게 없으면 "남은 일정/지점 없음" 안내. 버전 20261211u.
- 취소 수수료 괄호(2026-12-11): refund_rules에 fee_flat(장당 원)·fee_pct(%) 추가(14차 SQL 20261211000009_refund_fee.sql(실행 완료), NOL·티켓링크 기본값 10일 전 4,000원/7일 전 10%/3일 전 20%/취소 마감 30%). 공연별 덮어쓰기 값 우선, 값 없으면 괄호 없음(SQL 전에도 조회 폴백). 취소표 지점·취소 마감 줄·회차 줄 취소 마감 문구·구글 캘린더 제목에 "(수수료 …)", 예매처별로 다르면 "NOL 티켓 수수료 A · 티켓링크 수수료 B". 칩 옆에 두되 넘치면(detail.js fitFees) 날짜 아래 작은 줄로. 멜론 행은 값 안 넣음. 버전 20261211v.

## 방문자 수 (2026-12-12)
- 15차 SQL supabase/migrations/20261212000000_visit_counts.sql(실행 완료): 테이블 tk_visit_daily(day KST, count), 개인정보 없음. RLS 켜고 정책 없음 + anon/authenticated 권한 revoke(직접 읽기·쓰기 불가), service_role만 GRANT. 함수 tk_visit_hit()(security definer, 오늘 +1 후 오늘·전체 반환)·tk_visit_stats()(조회만), execute는 anon·authenticated·service_role.
- 화면 web/js/visits.js: Auth.init 뒤 app.js에서 호출(딥링크 첫 진입도 셈, 해시 이동은 안 셈). localStorage tk_visit_day=오늘(KST)이면 stats만, 아니면 hit 성공 후 기록(읽기 실패 시 그냥 셈). admin 로그인이면 stats만. 하단 #visit-count "오늘 N · 전체 N", 실패하면 숨김. 버전 20261212a.
- 멜론 조회수 필터(2026-12-13): 멜론엔 찜 수가 없어 티켓오픈 목록 조회수(txt_review)를 인기 기준으로. 16차 SQL 20261213000000_melon_views.sql(실행 완료): shows.melon_views, melon_views_at. melon.js parseList가 views를 읽고 실행 끝에 updateViews(vendor_notices.show_id로 공연 찾아 갱신, 목록에 보이는 공지만, 추가 요청 없음, 컬럼 없으면 경고만). 화면 필터 "찜·조회 1,000 이상"(PINNED_MIN 공용: 찜 또는 멜론 조회 중 하나라도 기준 이상), 상세 "멜론 조회 N회". Data.load는 별도 조회로 폴백. 버전 20261213a.
- 2026-12-14 화면: PC 상세 카드(.detail max 760px)와 상세일 때 하단(.foot, body.view-detail)을 가운데 정렬. 필터 "관심 공연만"·"찜·조회 1,000 이상" 기본 꺼짐(저장값 없음, 메모리 상태뿐). 예매처 목록에 비활성 예매처는 "YES24 (준비 중)" disabled. 필터줄 아래 안내 한 줄 #vendor-note(상세·admin에서 숨김). 버전 20261214a.

## 시간 미정 회차 진단·재확인 (2026-12-14)
- 진단(date_only 회차: NOL 27, 티켓링크 4, 멜론 1 — 전부 공연일 미래): NOL은 playTimeInfo가 "- 5.1(토) 17시", "12월 27일(일) 2PM / 6PM (KST)"처럼 연도 없음·M.D·여러 시각·AM/PM이라 파싱 실패(b). 티켓링크는 "공연일시: … 6PM (KST)"의 PM(b), 변진섭 이천은 "공연 시간 : 17시"가 본문에 있는데 NOL 공연에 합쳐질 때 own 모드라 안 채워짐(b). 멜론은 공지에 시각 없음(a)이고 상품 페이지엔 "오후 1시, 5시"(c).
- 파서: ticketlink.findTimes에 AM/PM, 같은 문장 안 "오후" 이어받기("오후 1시, 5시"→13:00·17:00), "1시간" 제외. nol.parsePlayTimeLine(line, baseYear): 연도 없는 날짜·M.D·한 줄 여러 날짜/시각, "~" 범위는 시작만, 예매·마감·입장·취소 줄 제외, 해 넘김 보정. melon은 한 날짜 여러 시각. nol.writeRecords는 시각이 생긴 날짜의 시간 미정 행을 새 행 대신 채운다.
- 재확인 tl.recheckTimeless(d, {vendor, limit 10, fetchRec}): 그 예매처 링크 공연 중 미래 date_only 회차가 있고 shows.time_checked_at이 없거나 24시간 지난 것(17차 SQL supabase/migrations/20261214000000_time_checked.sql, 사용자 실행 필요 — 실행 전엔 "재확인 생략" 로그만). NOL·멜론은 상품 페이지 1회(2초 간격), 티켓링크는 같은 실행에서 이미 읽은 공지 목록을 다시 파싱(추가 요청 0, 목록에서 내려간 공지는 "원문 없음"). 채운 회차는 time_source=vendor, 그 회차의 computed 취소 마감 갱신/추가. locked 회차·admin 수정 일정은 그대로. 결과와 무관하게 time_checked_at 갱신.
- 화면: 시간 미정 회차는 시각 자리를 비우고 칩 머리글 "공연일"(data.js time ""/line1). 버전 20261214b. 표본 추가: nol-product-26017652/26017641, melon-notice-13493, melon-product-214526, p26017515/26017609/26017681(dry-run 캐시).

## 칩 색 기준: 예매처 (2026-12-14, 표시만)
- 강도: 최종 취소 마감 > 예매 > 취소표 지점 > 공연일. 색만으로 구분하지 않도록 예매처 글자 뱃지(NOL·멜론·티링)를 모든 예매처 일정 칩 앞에 붙인다(Data.tags(it), Data.vendorClass(it), Data.VENDOR_SHORT).
- CSS: `.v-nol/.v-melon/.v-ticketlink`가 `--vc`(진한 색)·`--vbg`(연한 배경)를 준다. `.chip`·`.card`는 `--vbg` 배경 + `--vc` 글자, `.vb` 예매처 뱃지(진한 배경), `.kb` 종류 테두리 뱃지. 취소 마감: `.chip/.card.kind-cancel_deadline` 2.5px 테두리 + `.kb-cancel_deadline` 진한 뱃지·알람. 취소표 지점: 연한 주황(`--refund-bg`) + `.vb.outline`. 공연일: 흰 배경·회색 테두리·회색 글자, 예매처 뱃지 없음. 지난 일정: `.past`/`.row.is-past` 안 뱃지까지 회색.
- 캘린더 칩 1줄: [예매처][종류] 시각 — l1이 flex라 시각은 항상 보이고 종류 뱃지만 줄임표. 취소표 지점 칩은 종류 뱃지 대신 규칙 라벨. 1280에서 취소 마감 칩이 잘리지 않도록 칩 안 여백을 줄였다(padding 3px 4px, 취소 마감 2px 3px).
- 필터 줄: 예매처 `<select>` → `#vendor-filters` 색 버튼(켜고 끄기, state.vendors Set, 예매처 없는 항목은 항상 보임, 취소표 지점은 예매처 하나라도 켜져 있으면 보임). YES24는 "YES24 준비 중" 회색 비활성. 종류 필터는 회색 테두리 버튼.
- 모바일 점: 종류별 유지, 색만: 예매 회색, 취소 마감 빨강 테두리 점, 취소표 지점 주황, 공연일 회색 테두리 점.
- 리스트 카드·임박한 일정·상세 줄은 예매처 이름 글자(card-vendor, v-name) 대신 뱃지. 버전 20261214c.

## NOL 취소 마감 규칙 확정 (2026-12-14)
- 18차 SQL supabase/migrations/20261214000001_nol_cancel_rules.sql(사용자 실행): 월요일 공연 행 11:00 활성화, 라벨 정리, cancel_deadline_holiday 행 추가(꺼짐=공휴일 시각 미정, 시각이 정해지면 enabled·time_of_day만 갱신), 오늘 이후 NOL 회차 중 취소 마감 없는 것을 규칙으로 채움(기존 행·admin 수정은 그대로), 끝에 예매처별 "확인 필요" 집계 select.
- nol.js cancelDeadline: 일요일·공휴일 비우기 삭제, 공휴일 행 적용. DEFAULT_CANCEL_RULES 0~6 전부, CANCEL_RULES_QUERY(rule_key in cancel_deadline,cancel_deadline_holiday)를 main·requests.js가 공유.
- SQL 전 집계(오늘 이후 회차, 그 예매처 취소 마감 없음): NOL 4(Stray Kids 12/31·1/1, 서은광 1/1, 소수빈 1/2), 티켓링크 1(변진섭 이천 4/30 — 티켓링크 회차가 NOL 공연에 합쳐짐), 멜론 5(규칙 없음, 정상).

## 멜론 수집기 보강 (2026-12-14)
- 목록 장르별 1~3페이지(10건 미만이면 중단, 캐시 melon-list-{genre}-p{n}.html). 목록 티켓오픈일이 지났어도 버리지 않고 상세를 연다. 공연일이 하나라도 오늘 이후면 저장, 공연일을 알았는데 전부 지났으면 vendor_notices에 ok+"공연일 모두 지남 → 저장 안 함" 메모만(다음 실행에서 제외). 공연일을 못 읽으면 저장(needs_review). 25건 상한·2초 간격 유지. `--force`로 6시간 가드 건너뜀(수동 확인용, 스케줄러엔 안 씀; docs/melon-local.md).
- 회차 파서: 날짜마다 그 뒤 시각("1월 23일(토) 오후 5시, 1월 24일(일) 오후 3시"), 시각 없는 날짜는 공연시간 줄/다른 날짜 시각을 같이 씀(메모, ok), 오전/오후 없는 1~8시는 오후(9~11시는 needs_review), "~"/"-" 범위는 시작만. 메모·취소 마감 미확인만 있으면 ok.
- needs_review 4건(원문 줄은 admin 전용 vendor_notices.raw라 이 PC에서 못 읽음 → 19차 SQL 1)번 select로 확인): DB 상태로 추정 — TeeTeePor·DUANG은 공연장 없음 + "5시"가 05:00으로 저장(오전/오후 불명확), 홀로라이브는 두 날짜에 한 시각 적용 메모, 유희도는 공지에 공연 시각 없음(상품 페이지엔 있음 → 재확인이 채움).
- 19차 SQL supabase/migrations/20261214000002_melon_fix.sql(사용자 실행): 멜론만 걸린 공연의 KST 01~08시 회차 +12시간, 불명확 메모만 남은 공지 ok.
- 합치기 0건 점검(DB만): 멜론 공연 4개와 같은 제목·같은 날짜+공연장인 NOL/티켓링크 공연 없음 → 안 묶인 게 맞음.

## 멜론 방청 공지·천둥구름 (2026-12-14, 집 PC 1회 수집 결과: 대상 22·신규 7·needs_review 7)
- 방청 신청 공지 제외: 제목 /스페이스\s*공감|방청/이면 상세를 열지 않고, 본문 /방청 (신청|모집|권|객)|추첨 …/이고 티켓 가격 줄이 없으면 상세 뒤 제외. 둘 다 vendor_notices에 ok+"… → 저장 안 함" 메모(다음 실행 제외). 공연일을 못 읽었고 오픈 일시가 전부 30일 넘게 지난 공지도 같은 식으로 제외.
- 공지 줄 머리글: 글자 사이 공백 허용("공 연 일 시"), 후보 공연일시/공연기간/공연일정/공연날짜/공연일자/공연일/일시/일정(장소: 공연장소/장소/공연장, 시간: 공연시간/시간), 줄 앞 기호 무시. 머리글이 없으면 본문에서 연도 있는 날짜가 든 첫 줄(오픈·예매·신청·접수 줄 제외). raw.body에 본문 앞 3000자 저장(원인 확인용 — 이전 공지는 raw에 when/time/venue 줄만 있어 본문 확인 불가).
- 20차 SQL supabase/migrations/20261214000003_melon_audience.sql(사용자 실행): EBS 스페이스 공감 6건 shows.hidden + 공지 메모, 천둥구름(11783, 오픈 2026-02-23, 공연일시 줄 미검출로 회차 없음 → 지난 공연 추정) 숨김.

## 호스팅 이전: Cloudflare Pages (2026-12-14)
- 새 주소 https://ticket-please.pages.dev/ (루트 경로). web/의 경로는 전부 상대 경로(style.css, js/…)라 /ticket-open-calendar/ → / 변경에 영향 없음. 해시 라우팅·딥링크(detail.js siteBase = config.js SITE_URL)·.ics "사이트 상세" 링크·메일 링크 redirectTo(auth.js emailRedirectTo = SITE_URL) 모두 SITE_URL을 따르므로 config.js 한 곳만 바꿈. Supabase Redirect URLs에 새 주소 추가됨(사용자), Site URL은 그대로.
- 옛 GitHub Pages: pages.yml이 redirect/(index.html·404.html, canonical 새 주소, location.replace(new + search + hash), noscript meta refresh)만 배포. 트리거 paths는 redirect/**·pages.yml. collect.yml 변경 없음. 버전 20261214d.

## 임박한 일정 접기 · 일반 단어 제목 (2026-12-14)
- 임박한 일정: 처음 3개(UPCOMING_FOLD) + "#upcoming-more" 버튼 "더보기 (N개)" → 전부 펼침/"접기". PC·모바일 같음, 상태는 메모리뿐(새로 열면 3개). 기존 7개 상한 삭제. 버전 20261214e.
- 일반 단어 제목(공연정보/단독판매/티켓오픈(안내)/안내/공지/티켓/공연/콘서트/팬미팅/빈 값 등): ticketlink.isGenericTitle(GENERIC_TITLE)을 NOL·티켓링크·멜론이 공유. 공연명이 이거면 공연을 만들지 않고 vendor_notices만 needs_review("제목이 일반 단어 → 공연 저장 안 함", 티켓링크·멜론 match verdict "held").
- 21차 SQL supabase/migrations/20261214000004_generic_titles.sql(사용자 실행): 1) 일반 단어 제목 공연 목록(숨김·합침 표시) 2) 미리보기(vendor_notices.raw body_text/body/notice.title에서 수집기 규칙으로 다시 뽑은 제목, pg_temp 함수) 3) 적용(새 제목이 있고 일반 단어가 아닐 때만; admin 제목은 일반 단어가 아니라 대상 아님). 현재 해당 공연은 슈피겐홀 "공연정보"(숨김, 티켓링크) 1건.

## 멜론 취소 마감 규칙 (2026-12-14, 출처: 멜론티켓 공식 안내 — 사용자 확인)
- 화~토 공연: 관람일 전일 17:00 / 일 공연: 전일(토) 11:00 / 월 공연: 직전 토요일 11:00(offset -2). 공휴일 안내 없음 → 관람일 또는 마감일이 공휴일(collector/holidays.js)이면 비우고 needs_review("회차 … 취소 마감 비움: 공휴일 걸림"). 수수료 값은 안내에 없어 refund_rules에 안 넣음(화면 괄호 없음).
- refund_rules melon cancel_deadline show_weekday 0~6(22차 SQL supabase/migrations/20261214000005_melon_cancel.sql, 사용자 실행: 규칙 + 오늘 이후 멜론 회차 중 멜론 취소 마감 없는 것 채움, 공휴일 걸린 회차 제외, 기존 행·admin 수정 그대로).
- melon.js: cancelDeadline(date, rules)·DEFAULT_CANCEL_RULES(SQL과 같음)·CANCEL_RULES_QUERY. main이 refund_rules를 읽어 buildRecords(n, det, cancelRules)에 넘기고(신규 공지·재확인·URL 요청 모두), 회차마다 cancel_deadline(source computed, for_show_date) 생성 → tl.writeRecords가 회차에 연결. "취소 마감 미확인(멜론 규정 없음)" 메모 삭제.
- 계산 예시: 화 2027-02-02 → 2027-02-01(월) 17:00 / 일 2027-01-24 → 2027-01-23(토) 11:00 / 월 2027-02-15 → 2027-02-13(토) 11:00. 공휴일: 월 2027-03-01 공연·토 2026-12-26 공연(마감 12/25)은 비움.
