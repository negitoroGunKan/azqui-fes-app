@echo off
chcp 65001 > nul
title Firebase デプロイ（AZ-QUIZ）
cd /d "%~dp0"

echo ============================================================
echo   Firebase Hosting + Firestore へデプロイします
echo ============================================================
echo.

rem 最新の問題データとサウンドを public に同期
if not exist "public\data" mkdir "public\data"
copy /Y "data\questions.json" "public\data\questions.json" > nul

echo 1) Firebase ログイン確認...
call firebase login

echo.
echo 2) Hosting と Firestore ルールをデプロイ中...
call firebase deploy --only hosting,firestore:rules --project azqui-fes-app

echo.
echo ============================================================
echo   デプロイ完了！上の Hosting URL を iPad の Safari で開いてください
echo ============================================================
pause
