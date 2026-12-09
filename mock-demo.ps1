param(
    [Parameter(Mandatory)]
    [ValidateSet('start', 'stop')]
    [string]$Action,
    [switch]$NoBrowser,
    [ValidateRange(1, 65535)][int]$MockPort = 8299,
    [ValidateRange(1, 65535)][int]$FrontendPort = 5199
)

$ErrorActionPreference = 'Stop'
$stateDir = Join-Path $PSScriptRoot 'logs\mock-demo'
$stateFile = Join-Path $stateDir 'processes.json'

function Get-OwnedProcess($entry) {
    $process = Get-Process -Id $entry.id -ErrorAction SilentlyContinue
    if ($null -ne $process -and $process.StartTime.ToUniversalTime().Ticks -eq [long]$entry.startTicks) {
        return $process
    }
    return $null
}

function Stop-Demo {
    if (-not (Test-Path -LiteralPath $stateFile)) {
        Write-Host 'No launcher-managed demo processes found.'
        return
    }
    $entries = @(Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json)
    $failed = $false
    foreach ($entry in $entries) {
        $process = Get-OwnedProcess $entry
        if ($null -eq $process) { continue }
        & taskkill.exe /PID $process.Id /T /F | Out-Null
        if ($LASTEXITCODE -ne 0 -and $null -ne (Get-OwnedProcess $entry)) {
            Write-Warning "Could not stop $($entry.name) (PID $($entry.id))."
            $failed = $true
        }
    }
    if ($failed) { throw 'Some demo processes could not be stopped; run stop again.' }
    Remove-Item -LiteralPath $stateFile
    Write-Host 'Launcher-managed demo processes stopped.'
}

function Save-Process($name, $process) {
    $script:entries += [pscustomobject]@{
        name = $name
        id = $process.Id
        startTicks = $process.StartTime.ToUniversalTime().Ticks
    }
    ConvertTo-Json -InputObject @($script:entries) | Set-Content -LiteralPath $stateFile -Encoding utf8
}

function Wait-ForUrl($url, $process, $seconds) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        if ($process.HasExited) { throw "Process exited before $url became available." }
        try {
            return Invoke-RestMethod -Uri $url -TimeoutSec 2
        } catch {
            Start-Sleep -Milliseconds 500
        }
        $process.Refresh()
    }
    throw "Timed out waiting for $url."
}

function Ensure-Dependencies($directory, $packages, $nodeCheck = $null) {
    Push-Location $directory
    try {
        $missing = $false
        foreach ($package in $packages) {
            & $node -e "require.resolve(process.argv[1])" $package 2>$null
            if ($LASTEXITCODE -ne 0) { $missing = $true; break }
        }
        if (-not $missing -and $nodeCheck) {
            & $node -e $nodeCheck 2>$null
            if ($LASTEXITCODE -ne 0) { $missing = $true }
        }
        if ($missing) {
            Write-Host "Installing dependencies in $directory ..."
            & npm.cmd install --workspaces=false --legacy-peer-deps --ignore-scripts --package-lock=false --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed in $directory." }
            if ($nodeCheck) {
                & $node -e $nodeCheck 2>$null
                if ($LASTEXITCODE -ne 0) { throw "Dependency verification failed in $directory." }
            }
        }
    } finally {
        Pop-Location
    }
}

try {
    if ($Action -eq 'stop') {
        Stop-Demo
        exit 0
    }

    if (Test-Path -LiteralPath $stateFile) {
        $existing = @(Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json)
        if (@($existing | Where-Object { $null -ne (Get-OwnedProcess $_) }).Count -gt 0) {
            throw 'Demo already running or partly running. Use stop-mock-demo.bat first.'
        }
        Remove-Item -LiteralPath $stateFile
    }
    if ($MockPort -eq $FrontendPort) { throw 'Mock and frontend ports must be different.' }
    foreach ($port in $MockPort, $FrontendPort) {
        if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
            throw "Port $port is already in use. Stop the existing service and try again."
        }
    }

    $node = (Get-Command node.exe -ErrorAction Stop).Source
    if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw 'npm.cmd was not found on PATH.' }
    Ensure-Dependencies (Join-Path $PSScriptRoot 'mock-server') @('ws') 'if (!/^8\./.test(require("ws/package.json").version)) process.exit(1)'
    Ensure-Dependencies (Join-Path $PSScriptRoot 'frontend') @('@rsbuild/core', '@rsbuild/plugin-react', '@fontsource/noto-sans-sc/400.css', 'oidc-client-ts', 'react', 'three')
    New-Item -ItemType Directory -Path $stateDir -Force | Out-Null
    $script:entries = @()
    $env:EARLY_WARNING_MOCK_PORT = "$MockPort"
    $env:EARLY_WARNING_MOCK_HOST = '127.0.0.1'
    $env:EARLY_WARNING_PORT = "$FrontendPort"
    $env:EARLY_WARNING_MOCK_URL = "http://127.0.0.1:$MockPort"

    $mock = Start-Process -FilePath $node -ArgumentList 'server.mjs' -WorkingDirectory (Join-Path $PSScriptRoot 'mock-server') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $stateDir 'mock.out.log') -RedirectStandardError (Join-Path $stateDir 'mock.err.log')
    Save-Process 'mock server' $mock
    $health = Wait-ForUrl "http://127.0.0.1:$MockPort/health" $mock 20
    if (-not $health.ok -or $health.service -ne 'early-warning-mock-server') { throw 'Unexpected mock server health response.' }

    $frontend = Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c npm run dev:standalone' -WorkingDirectory (Join-Path $PSScriptRoot 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $stateDir 'frontend.out.log') -RedirectStandardError (Join-Path $stateDir 'frontend.err.log')
    Save-Process 'frontend' $frontend
    $null = Wait-ForUrl "http://127.0.0.1:$FrontendPort/api/v1/early-warning/screens" $frontend 90
    $null = Wait-ForUrl "http://127.0.0.1:$FrontendPort/" $frontend 90
    $null = Wait-ForUrl "http://127.0.0.1:$FrontendPort/static/js/main.js" $frontend 90
    Write-Host "Mock demo is ready: http://localhost:$FrontendPort/"
    Write-Host "Mock backend: http://127.0.0.1:$MockPort/"
    Write-Host "Mock health:  http://127.0.0.1:$MockPort/health"
    Write-Host "Logs: $stateDir"
    Write-Host 'Use stop-mock-demo.bat to stop it.'
    if (-not $NoBrowser) {
        try {
            Start-Process "http://localhost:$FrontendPort/"
        } catch {
            Write-Warning "Could not open the browser. Open http://localhost:$FrontendPort/ manually."
        }
    }
} catch {
    Write-Host "Error: $($_.Exception.Message)"
    if ($Action -eq 'start' -and $script:entries.Count -gt 0) {
        try { Stop-Demo } catch { Write-Warning $_.Exception.Message }
    }
    Write-Host "Check logs in $stateDir and the mock data user guide."
    exit 1
}
