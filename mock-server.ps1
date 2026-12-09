param(
    [Parameter(Mandatory)]
    [ValidateSet('start', 'stop')]
    [string]$Action,
    [ValidateRange(1, 65535)][int]$Port = 8299
)

$ErrorActionPreference = 'Stop'
$stateDir = Join-Path $PSScriptRoot 'logs\mock-server'
$stateFile = Join-Path $stateDir 'process.json'

function Get-OwnedProcess($entry) {
    $process = Get-Process -Id $entry.id -ErrorAction SilentlyContinue
    if ($null -ne $process -and $process.StartTime.ToUniversalTime().Ticks -eq [long]$entry.startTicks) {
        return $process
    }
    return $null
}

try {
    if ($Action -eq 'stop') {
        if (-not (Test-Path -LiteralPath $stateFile)) {
            Write-Host 'No launcher-managed mock server found.'
            exit 0
        }
        $entry = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
        $process = Get-OwnedProcess $entry
        if ($null -ne $process) {
            Stop-Process -Id $process.Id -ErrorAction Stop
            $process.WaitForExit()
        }
        Remove-Item -LiteralPath $stateFile
        Write-Host 'Launcher-managed mock server stopped.'
        exit 0
    }

    if (Test-Path -LiteralPath $stateFile) {
        $entry = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
        if ($null -ne (Get-OwnedProcess $entry)) {
            throw 'Mock server is already running. Use stop-mock-server.bat first.'
        }
        Remove-Item -LiteralPath $stateFile
    }
    $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    try {
        $probe.Start()
    } catch {
        throw "Port $Port is unavailable. Check whether another service is using it."
    } finally {
        $probe.Stop()
    }

    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $serverDir = Join-Path $PSScriptRoot 'mock-server'
    Push-Location $serverDir
    try {
        & $node -e 'if (!/^8\./.test(require("ws/package.json").version)) process.exit(1)' 2>$null
        if ($LASTEXITCODE -ne 0) {
            if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw 'npm.cmd was not found on PATH.' }
            Write-Host 'Installing mock server dependencies...'
            & npm.cmd install --workspaces=false --legacy-peer-deps --ignore-scripts --package-lock=false --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw 'Mock server dependency installation failed.' }
            & $node -e 'if (!/^8\./.test(require("ws/package.json").version)) process.exit(1)' 2>$null
            if ($LASTEXITCODE -ne 0) { throw 'Mock server dependency verification failed.' }
        }
    } finally {
        Pop-Location
    }

    New-Item -ItemType Directory -Path $stateDir -Force | Out-Null
    $env:EARLY_WARNING_MOCK_PORT = "$Port"
    $env:EARLY_WARNING_MOCK_HOST = '127.0.0.1'
    $process = Start-Process -FilePath $node -ArgumentList 'server.mjs' -WorkingDirectory $serverDir -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $stateDir 'server.out.log') -RedirectStandardError (Join-Path $stateDir 'server.err.log')
    @{ id = $process.Id; startTicks = $process.StartTime.ToUniversalTime().Ticks } | ConvertTo-Json | Set-Content -LiteralPath $stateFile -Encoding utf8

    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline) {
        $process.Refresh()
        if ($process.HasExited) { throw 'Mock server exited before becoming ready.' }
        try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/health" -TimeoutSec 2
            if ($health.ok -and $health.service -eq 'early-warning-mock-server') {
                Write-Host "Mock server ready: http://127.0.0.1:$Port/health"
                Write-Host 'Use stop-mock-server.bat to stop it.'
                exit 0
            }
        } catch { }
        Start-Sleep -Milliseconds 500
    }
    throw 'Timed out waiting for the mock server.'
} catch {
    if ($Action -eq 'start' -and $null -ne $process) {
        $process.Refresh()
        if (-not $process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue }
        if (Test-Path -LiteralPath $stateFile) { Remove-Item -LiteralPath $stateFile }
    }
    Write-Host "Error: $($_.Exception.Message)"
    Write-Host "Check logs in $stateDir."
    exit 1
}
