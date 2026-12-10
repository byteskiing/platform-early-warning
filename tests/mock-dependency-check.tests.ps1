$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../mock-dependency-check.ps1')

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('ew-dependency-test-' + [guid]::NewGuid().ToString('N'))
$originalPath = $env:PATH
$originalCallLog = $env:EW_TEST_CALL_LOG
$originalFail = $env:EW_TEST_FAIL
try {
    $bin = New-Item -ItemType Directory -Path (Join-Path $scratch 'bin') -Force
    $frontend = New-Item -ItemType Directory -Path (Join-Path $scratch 'frontend') -Force
    $server = New-Item -ItemType Directory -Path (Join-Path $scratch 'mock-server') -Force
    New-Item -ItemType File -Path (Join-Path $frontend 'frontend.marker') | Out-Null
    $env:EW_TEST_CALL_LOG = Join-Path $scratch 'calls.txt'
    $env:EW_TEST_FAIL = '0'
    @'
@echo off
echo %CD%>>"%EW_TEST_CALL_LOG%"
if "%EW_TEST_FAIL%"=="1" exit /b 23
if exist frontend.marker (
  mkdir node_modules\.bin 2>nul
  echo stub>node_modules\.bin\rsbuild.cmd
) else (
  mkdir node_modules\ws 2>nul
  echo {}>node_modules\ws\package.json
)
exit /b 0
'@ | Set-Content -LiteralPath (Join-Path $bin 'npm.cmd') -Encoding ascii
    $env:PATH = "$bin;$originalPath"

    Install-MissingMockDependencies -Root $scratch -Projects @('mock-server', 'frontend')
    if (-not (Test-Path (Join-Path $server 'node_modules/ws/package.json')) -or
        -not (Test-Path (Join-Path $frontend 'node_modules/.bin/rsbuild.cmd'))) {
        throw 'Missing dependencies were not installed.'
    }
    Install-MissingMockDependencies -Root $scratch -Projects @('mock-server', 'frontend')
    if (@(Get-Content $env:EW_TEST_CALL_LOG).Count -ne 2) { throw 'Present dependencies must not be reinstalled.' }

    Remove-Item -LiteralPath (Join-Path $server 'node_modules/ws/package.json')
    $env:EW_TEST_FAIL = '1'
    $failed = $false
    try { Install-MissingMockDependencies -Root $scratch -Projects @('mock-server') }
    catch {
        $failed = $_.Exception.Message -match 'exit code 23' -and $_.Exception.Message -match 'offline archive'
    }
    if (-not $failed) { throw 'Installation failures must report the exit code and offline recovery.' }
    Write-Host 'Dependency checks passed.'
} finally {
    $env:PATH = $originalPath
    $env:EW_TEST_CALL_LOG = $originalCallLog
    $env:EW_TEST_FAIL = $originalFail
    if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force }
}
