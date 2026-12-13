@echo off
chcp 65001 > nul
title 早押しクイズ 公開URL発行（Cloudflare Tunnel）
cd /d "%~dp0"

rem サーバーがポート3000で未起動なら先に起動
netstat -ano | findstr /R /C:":3000 .*LISTENING" > nul
if errorlevel 1 (
  echo 早押しクイズ展示用サーバーを起動しています...
  start "早押しクイズ展示用サーバー" cmd /k "chcp 65001 > nul && cd /d ""%~dp0"" && node server.js"
  timeout /t 2 /nobreak > nul
)

node tunnel_launcher.js
pause
