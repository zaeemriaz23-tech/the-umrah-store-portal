@echo off
REM One-click safe push. Double-click it inside this project folder.
REM Normal push only (no force): GitHub history and your live data (MySQL / DATA_DIR, never stored in git) are never touched.
cd /d "%~dp0"
if not exist .git git init
git config core.autocrlf false
git remote remove origin 2>nul
git remote add origin https://github.com/zaeemriaz23-tech/the-umrah-store-portal.git
git fetch origin || goto :err
git reset origin/main || goto :err
git add -A
git commit -m "v3.31.0: hotels only (flights off), listed-hotel search, enquiries and chat need login, mobile fixes" || echo Nothing new to commit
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
