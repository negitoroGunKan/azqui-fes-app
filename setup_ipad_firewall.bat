@echo off
chcp 65001 > nul
title iPad接続用 ファイアウォール設定（ポート3000許可）

net session >nul 2>&1
if errorlevel 1 (
  echo 管理者権限で再起動します...
  powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

echo ============================================================
echo   iPadからこのPC（ポート3000）へ接続できるよう設定します
echo ============================================================
netsh advfirewall firewall delete rule name="Quiz Exhibition App (Port 3000)" >nul 2>&1
netsh advfirewall firewall add rule name="Quiz Exhibition App (Port 3000)" dir=in action=allow protocol=TCP localport=3000

if errorlevel 1 (
  echo.
  echo 設定に失敗しました。Windowsファイアウォール設定を確認してください。
) else (
  echo.
  echo 完了しました！同じWi-FiにつないだiPadのSafariから接続できます。
)
echo.
pause
