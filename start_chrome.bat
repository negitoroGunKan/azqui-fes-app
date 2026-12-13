@echo off
chcp 65001 > nul
cd /d "%~dp0"

set "URL=http://localhost:3000"

rem サーバーがポート3000で起動中か確認し、未起動なら別ウィンドウで起動
netstat -ano | findstr /R /C:":3000 .*LISTENING" > nul
if errorlevel 1 (
  echo 早押しクイズ展示用サーバーを起動しています...
  start "早押しクイズ展示用サーバー" cmd /k "chcp 65001 > nul && cd /d ""%~dp0"" && node server.js"
  timeout /t 2 /nobreak > nul
)

rem Chromeを探して起動
set "CHROME_EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if defined CHROME_EXE (
  start "" "%CHROME_EXE%" "%URL%"
) else (
  start "" chrome "%URL%" 2>nul || start "" "%URL%"
)
