@echo off
chcp 65001 >nul
setlocal
set "BASE_DIR=%~dp0"
set "GAME_HTML=%BASE_DIR%resources\index.html"
if not exist "%GAME_HTML%" (
  echo 게임 파일^(resources\index.html^)을 찾을 수 없습니다. 압축을 모두 푼 뒤 실행해 주세요.
  pause
  exit /b 1
)
start "" "%GAME_HTML%"
endlocal
