@echo off
REM Double-click or run inside this project folder. Pushes the fix to GitHub (normal push, no force, no data touched).
cd /d "%~dp0"
if not exist .git git init
git config core.autocrlf false
git remote remove origin 2>nul
git remote add origin https://github.com/zaeemriaz23-tech/the-umrah-store-portal.git
git fetch origin || goto :err
git reset origin/main || goto :err
git add -A
git commit -m "Fix rate card import stuck on Please wait (3.28.1)"
git push origin HEAD:main || goto :err
echo.
echo DONE - pushed. Wait for your host to redeploy, then press Ctrl+F5 in the browser.
pause
exit /b 0
:err
echo.
echo FAILED - copy the message above and send it to me.
pause
exit /b 1
