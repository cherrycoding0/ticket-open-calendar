# 멜론 수집기 개인 PC 실행 안내

멜론 목록 API는 GitHub Actions·클라우드(Supabase 서울 Edge Function 포함) IP를 HTTP 423으로 막으므로, 멜론만 한국 가정용 인터넷의 개인 PC에서 `npm run collect:melon`으로 돌린다. 회사 PC에는 설치하지 않는다.

## 개인 PC에 필요한 것
- Node.js 20 이상 (`node -v`로 확인. https://nodejs.org LTS)
- Git (`git -v`)
- 저장소 클론: `git clone https://github.com/cherrycoding0/ticket-open-calendar.git` (공개 저장소라 로그인 불필요, pull만 하면 됨)
- 프로젝트 루트에 `.env` 파일(.gitignore에 들어 있어 커밋되지 않음). 항목 이름 2개:
  - `SUPABASE_URL` — 프로젝트 URL (https://kkcusxudjipsfdxyejcq.supabase.co)
  - `SUPABASE_SERVICE_KEY` — 대시보드 Settings > API Keys의 secret 키(`sb_secret_…`). GitHub Actions secrets에 넣은 것과 같은 값. 채팅·코드·저장소에는 넣지 않는다.

## 동작
- 멜론 티켓오픈소식 목록(콘서트·팬클럽 각 1페이지) → 새 공지만 상세 1회(2초 간격, 한 실행 최대 25건) → DB 저장, 결과는 collect_runs(vendor melon)에 기록.
- 마지막 성공 실행 후 6시간이 안 지났으면 바로 종료(하루 여러 번 실행돼도 안전). 강제: `node melon.js --force`.
- admin 화면에서 넣은 멜론 상품 URL 요청(url_requests, 대기 중)도 같은 실행에서 상품 페이지 1회로 처리.
- 실행이 끝나면 vendors.last_collected_at을 갱신 → 사이트 상단에 "멜론 수집 M/D HH:MM" 표시, 3일 넘게 없으면 "멜론 수집 지연".

## 처음 한 번 (PowerShell, 개인 PC)
```powershell
cd $HOME\Documents; git clone https://github.com/cherrycoding0/ticket-open-calendar.git
```
저장소를 내 문서 폴더에 받는다.
```powershell
notepad $HOME\Documents\ticket-open-calendar\.env
```
메모장이 열리면 두 줄(`SUPABASE_URL=…`, `SUPABASE_SERVICE_KEY=…`)을 적고 저장한다.
```powershell
cd $HOME\Documents\ticket-open-calendar\collector; npm run collect:melon:dry
```
저장된 표본으로 파싱만 해 본다(DB 쓰기 없음). JSON이 찍히면 정상.
```powershell
cd $HOME\Documents\ticket-open-calendar\collector; npm run collect:melon
```
실제 1회 수집. `[melon] 완료: …` 줄이 나오면 성공.
```powershell
cd $HOME\Documents\ticket-open-calendar\collector; npm run collect:melon -- --force
```
6시간 가드(마지막 성공 후 6시간 안이면 바로 종료)를 건너뛰고 지금 1회 수집한다. 손으로 확인할 때만 쓰고, 스케줄러 스크립트에는 넣지 않는다.

## Windows 작업 스케줄러 등록 (로그인 때 1회 + 켜져 있으면 12시간마다)
아래 두 명령을 PowerShell에서 그대로 실행한다. 둘 다 같은 스크립트(`scripts\melon-collect.cmd`)를 부르고, 6시간 가드가 있어 겹쳐도 안전하다.
```powershell
schtasks /Create /F /TN "TicketOpen Melon (logon)" /SC ONLOGON /RL LIMITED /TR "\"$HOME\Documents\ticket-open-calendar\scripts\melon-collect.cmd\""
```
로그인할 때마다 1회 실행하는 작업을 만든다.
```powershell
schtasks /Create /F /TN "TicketOpen Melon (12h)" /SC HOURLY /MO 12 /ST 09:00 /RL LIMITED /TR "\"$HOME\Documents\ticket-open-calendar\scripts\melon-collect.cmd\""
```
PC가 켜져 있으면 09:00부터 12시간마다 실행하는 작업을 만든다(꺼져 있으면 그 회차는 건너뛰고 다음 로그인 때 logon 작업이 채운다).
```powershell
schtasks /Run /TN "TicketOpen Melon (12h)"
```
지금 바로 한 번 돌려 본다.
```powershell
Get-Content $env:LOCALAPPDATA\ticket-open-melon.log -Tail 20
```
실행 로그 마지막 20줄을 본다(`[melon] 완료` 또는 `6시간 안 지남 → 종료`가 보이면 정상).

해제: `schtasks /Delete /F /TN "TicketOpen Melon (logon)"` 와 `schtasks /Delete /F /TN "TicketOpen Melon (12h)"`.

## 코드가 바뀌었을 때
```powershell
cd $HOME\Documents\ticket-open-calendar; git pull --ff-only
```
스크립트가 실행 전에 `git pull`을 자동으로 하므로 보통은 손댈 일이 없다.
