@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo  Rotaeno 慢速练习器 - 本地网页服务
echo  关掉这个窗口服务就停了
echo ============================================
python tools\serve_web.py --port 8000
pause
