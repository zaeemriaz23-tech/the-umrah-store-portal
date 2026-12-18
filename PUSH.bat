@echo off
REM One-click deploy. Double-click, or run: PUSH.bat "what changed"
cd /d "%~dp0"
node scripts\deploy.js %*
if errorlevel 1 (echo. & echo FAILED - read the message above.) else (echo. & echo DONE.)
pause
