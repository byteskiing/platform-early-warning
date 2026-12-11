param(
    [Parameter(Mandatory)]
    [ValidateSet('start', 'stop')]
    [string]$Action,
    [switch]$NoBrowser,
    [ValidateRange(1, 65535)][int]$MockPort = 8299,
    [ValidateRange(1, 65535)][int]$FrontendPort = 5199
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'mock-dependency-check.ps1')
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
        $serverState = Join-Path $PSScriptRoot 'logs\mock-server\process.json'
        if (Test-Path -LiteralPath $serverState) {
            $serverEntry = Get-Content -LiteralPath $serverState -Raw | ConvertFrom-Json
            if ($null -ne (Get-OwnedProcess $serverEntry)) {
                Write-Host 'A mock server started by start-mock-server.bat is still running. Use stop-mock-server.bat to stop it.'
            }
        }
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

function Wait-ForUrl($url, $process, $seconds, $headers = @{}) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        if ($process.HasExited) { throw "Process exited before $url became available." }
        try {
            return Invoke-RestMethod -Uri $url -Headers $headers -TimeoutSec 2
        } catch {
            Start-Sleep -Milliseconds 500
        }
        $process.Refresh()
    }
    throw "Timed out waiting for $url."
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
    Install-MissingMockDependencies -Root $PSScriptRoot -Projects @('mock-server', 'frontend')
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
    $demoUrl = "http://127.0.0.1:$FrontendPort/early-warning/screens/coal-to-olefins"
    # Rsbuild applies its SPA fallback to browser navigation requests.
    $null = Wait-ForUrl $demoUrl $frontend 90 -Headers @{ Accept = 'text/html' }
    $null = Wait-ForUrl "http://127.0.0.1:$FrontendPort/static/js/main.js" $frontend 90
    Write-Host "Mock demo is ready: $demoUrl"
    Write-Host "Mock backend: http://127.0.0.1:$MockPort/"
    Write-Host "Mock health:  http://127.0.0.1:$MockPort/health"
    Write-Host "Logs: $stateDir"
    Write-Host 'Use stop-mock-demo.bat to stop it.'
    if (-not $NoBrowser) {
        try {
            Start-Process $demoUrl
        } catch {
            Write-Warning "Could not open the browser. Open $demoUrl manually."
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
