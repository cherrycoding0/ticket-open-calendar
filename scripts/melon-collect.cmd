@echo off
rem 멜론 수집 1회: 저장소 최신화 → collector에서 npm run collect:melon. 로그는 %LOCALAPPDATA%\ticket-open-melon.log
setlocal
set ROOT=%~dp0..
set LOG=%LOCALAPPDATA%\ticket-open-melon.log
echo ===== %date% %time% ===== >> "%LOG%"
cd /d "%ROOT%" && git pull -q --ff-only >> "%LOG%" 2>&1
cd /d "%ROOT%\collector" && npm run --silent collect:melon >> "%LOG%" 2>&1
endlocal
