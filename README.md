# 티켓 일정 모아보기 (ticket-open-calendar)

예매처 3곳(NOL 티켓·티켓링크·멜론티켓)의 콘서트 티켓오픈 공지를 자동으로 모아, 선예매·일반예매·취소 마감 일정을 한 캘린더로 보여 주는 정적 웹 서비스입니다.

**배포:** https://ticket-please.pages.dev/

<!-- 화면 캡처: 아래에 이미지 추가 예정 -->
![화면 캡처](docs/screenshot.png)

## 무엇을 하는가

- **예매처별 공지 자동 수집:** NOL 티켓·티켓링크는 GitHub Actions가 하루 4회(KST 03:17·09:17·15:17·21:17) 자동으로 수집하고, 멜론티켓은 개인 PC에서 실행합니다. 새 공지만 상세를 읽고, 요청 사이에 2초 간격을 둡니다.
- **같은 공연 합치기:** 여러 예매처에 올라온 같은 공연을 공연장 이름 정규화, 첫 공연일, 제목 유사도(bigram Dice)로 판정합니다. 확실하면 자동으로 합치고, 애매하면 관리자 화면의 "합치기 후보"로 올립니다.
- **취소 마감·취소표 지점 계산:** 예매처 규칙(요일별 마감 시각, 공휴일·연휴 예외)으로 회차별 취소 마감을 계산합니다. 관심 공연은 "취소표 지점"(수수료가 바뀌는 시점: 관람 10·7·3일 전, 예매 후 7일 등)과 그날까지의 수수료도 함께 표시합니다.
- **캘린더·리스트·공연 상세:** 월간 캘린더와 날짜순 리스트를 제공하고, 모바일에서는 점 캘린더와 날짜별 목록으로 보여 줍니다. 회차별 딥링크(`#/show/<id>?date=YYYY-MM-DD`)와 트윗용 "구글 링크 전부 복사"를 지원합니다. 멜론 공지 조회수와 NOL 찜 수로 인기 공연(1,000 이상) 필터를 기본으로 켭니다.
- **내 캘린더로 내보내기:** 체크한 일정을 `.ics` 파일로 내려받거나 구글 캘린더 링크로 추가할 수 있습니다. 관리자는 화면에서 회차·일정 수정, 공연 숨기기, 상품 URL 직접 추가, 합치기 후보 처리를 할 수 있습니다.
- **방문자 수:** 하단에 오늘·전체 방문자 수를 보여 줍니다(브라우저당 하루 1회, 개인정보 저장 없음, 관리자 제외).

## 구조

```
 [예매처]                 [수집기 collector/]               [DB]                    [웹 web/]
 NOL 티켓    ──┐
 티켓링크    ──┼──▶  GitHub Actions 예약 실행  ──service 키──▶  Supabase           ◀──공개 키(읽기)──  Cloudflare Pages
               │     (cron 하루 4회, Node 20)                   Postgres + RLS                       정적 HTML/JS
 멜론티켓    ──┘──▶  개인 PC 실행(npm run collect:melon) ──▶   Auth(admin 1계정)  ◀──로그인 후 쓰기── 관리자 편집
                     ※ 멜론은 클라우드 IP 차단(HTTP 423)
```

- 수집기는 의존성 없는 Node 스크립트입니다. 예매처마다 파일을 나눴습니다(`nol.js`, `ticketlink.js`, `melon.js`, `requests.js`).
- 웹은 빌드 없이 `web/` 폴더를 그대로 Cloudflare Pages에 배포합니다(출력 폴더 `web`, main 브랜치 push마다 자동 배포). 옛 GitHub Pages 주소는 넘김 페이지(`redirect/`)만 남겨 새 주소로 보냅니다.

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 프론트엔드 | HTML, CSS, Vanilla JavaScript(빌드 없음), supabase-js 2.49.4(CDN) |
| 수집기 | Node.js 20(내장 fetch, 외부 의존성 없음) |
| DB·인증 | Supabase(PostgreSQL, Row Level Security, Auth) |
| 자동화·배포 | GitHub Actions(cron 수집), Cloudflare Pages(웹 자동 배포) |

## 설계 결정

### 1. 서비스 키는 Actions 비밀값에만, 프론트는 공개 키 + RLS로 읽기만
- `service` 키는 GitHub Actions secrets(`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`)와 개인 PC의 `.env`(gitignore)에만 둡니다.
- 프론트 `web/config.js`에는 publishable(anon) 키만 넣습니다.
- RLS로 화면용 테이블 6개(vendors, shows, show_dates, show_links, schedules, refund_rules)만 누구나 조회할 수 있게 했습니다.
- 공지 원본·수집 로그·관리 테이블은 admin만 볼 수 있습니다. 쓰기(insert/update/delete)는 `tk_is_admin()`이 참인 계정만 가능합니다.
- 뷰 `calendar_items`는 `security_invoker`로 만들어, 뷰를 거쳐도 기반 테이블의 RLS가 그대로 적용됩니다.

### 2. 예매처별 수집기 분리와 dry-run
- 예매처마다 페이지 구조가 전혀 달라서 수집기를 파일 단위로 나눴습니다.
  - NOL: Next.js flight 페이로드 파싱
  - 티켓링크: 공지 목록 JSON
  - 멜론: AJAX HTML 조각 + 공지 상세
- Actions에서는 단계마다 `continue-on-error`를 걸어, 한 예매처가 실패해도 나머지는 계속 수집합니다. 실패 여부는 마지막 단계에서 모아 잡 실패로 올립니다.
- 모든 수집기에 `--dry-run`(DB에 쓰지 않고 파싱 결과만 출력)과 `--cache DIR`(저장한 표본 HTML 재사용) 옵션이 있습니다. 예매처에 요청을 다시 보내지 않고 파서를 고칠 수 있습니다. 표본은 `docs/samples/`에 있습니다.

### 3. 마이그레이션 파일로 스키마 이력 관리
- 스키마 변경은 `supabase/migrations/`에 날짜순 SQL 파일(현재 16개)로 남깁니다.
- 이 Supabase 프로젝트는 다른 서비스와 같이 쓰기 때문에, 기존 객체에 `create or replace`나 `drop ... cascade`를 쓰지 않습니다. 이름이 겹치면 실행이 실패하도록 두는 규칙을 지켰습니다.
- 새 컬럼이 아직 없을 때도 화면과 수집기는 경고만 내고 동작하도록 폴백을 넣었습니다. 그래서 코드 배포와 SQL 적용 순서가 어긋나도 서비스가 멈추지 않습니다.

## 어려웠던 문제

### 1. 멜론티켓이 클라우드 IP를 막음 (HTTP 423)
- **원인:** GitHub Actions 러너에서 멜론 목록 API가 423을 반환했습니다. 해외 IP 문제인지 확인하려고 Supabase Edge Function을 서울 리전에서 호출하는 시험 함수를 만들었는데, 그쪽도 423이었습니다. 해외 IP가 아니라 데이터센터·클라우드 IP 자체를 막고 있었습니다.
- **해결:** 멜론 단계는 Actions에서 빼고, 가정용 인터넷의 개인 PC에서 `npm run collect:melon`으로 돌리도록 바꿨습니다. 마지막 성공 후 6시간 안에는 바로 종료하는 가드를 넣어, 작업 스케줄러로 여러 번 실행돼도 안전합니다.
- **결과:** 실행이 끝나면 `vendors.last_collected_at`을 갱신해 사이트 상단에 "멜론 수집 M/D HH:MM"을 보여 줍니다. 3일 넘게 수집이 없으면 "멜론 수집 지연"으로 표시해 수동 실행이 빠진 것을 알 수 있게 했습니다.

### 2. 로그인 상태에서 "불러오는 중…"에서 멈춤
- **원인:** `onAuthStateChange` 콜백 안에서 권한 확인 RPC(`tk_is_admin`)를 `await`했습니다. 토큰 갱신 때 supabase-js의 auth 잠금과 맞물려, 그 뒤 쿼리가 끝없이 기다리는 교착 상태가 됐습니다.
- **해결:** 권한 확인을 `setTimeout(0)`으로 콜백 밖에서 실행하도록 바꿨습니다.
- **결과:** 로그인 상태에서도 데이터가 정상으로 로드됩니다(수정 배포 후 관리자 브라우저에서 확인).

### 3. 첫 수집에서 service_role 권한 오류(42501)
- **원인:** SQL 에디터로 만든 테이블에 anon, authenticated, service_role의 GRANT가 자동으로 붙지 않았습니다. RLS를 우회하는 service 키로도 쓰기가 거부됐습니다.
- **해결:** 역할별 GRANT를 마이그레이션(`20261208000002_grants.sql`)으로 명시했습니다. 이후 테이블·뷰를 추가할 때마다 GRANT를 같은 파일에 함께 넣는 규칙을 정했습니다.
- **결과:** 수집이 정상화됐습니다. 2026-12-11 첫 실제 수집에서 NOL 23건, 티켓링크 16건을 적재했습니다.

## 로컬 실행

### 웹
1. `web/config.js`에 Supabase URL과 publishable 키를 넣습니다.
2. **프로젝트 루트에서** 아래 명령을 실행합니다.
   ```bash
   python -m http.server 8787 --bind 127.0.0.1
   ```
3. 브라우저에서 http://127.0.0.1:8787/web/ 을 엽니다.

### 수집기 (`collector/`, Node.js 20 이상, 설치할 의존성 없음)

```bash
cd collector
npm run nol:dry              # NOL: DB 없이 파싱 결과만 (최대 2건)
npm run ticketlink:dry       # 티켓링크: 합치기 판정까지 (SUPABASE_URL + SUPABASE_ANON_KEY로 읽기만)
npm run collect:melon:dry    # 멜론: 저장된 표본(docs/samples)으로 파싱
npm run requests:dry -- --url <상품 URL>   # 관리자가 추가한 URL 처리 시험
```

실제 DB에 쓰는 실행(`npm run nol`, `npm run ticketlink`, `npm run requests`, `npm run collect:melon`)에는 환경변수 `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`가 필요합니다. 멜론 수집기는 프로젝트 루트의 `.env`를 자동으로 읽습니다(`.gitignore`에 포함). 자세한 내용은 [docs/melon-local.md](docs/melon-local.md)에 있습니다.
