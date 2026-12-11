@echo off
pwsh -NoProfile -ExecutionPolicy Bypass -File "%~dp0mock-demo.ps1" -Action start %*
set "result=%errorlevel%"
echo.
if "%~1"=="" pause
exit /b %result%
