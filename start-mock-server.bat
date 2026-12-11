@echo off
pwsh -NoProfile -ExecutionPolicy Bypass -File "%~dp0mock-server.ps1" -Action start %*
set "result=%errorlevel%"
echo.
pause
exit /b %result%
