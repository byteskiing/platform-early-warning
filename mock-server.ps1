param(
    [Parameter(Mandatory)]
    [ValidateSet('start', 'stop')]
    [string]$Action,
    [ValidateRange(1, 65535)][int]$Port = 8299
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'mock-port.ps1')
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
        $ok = $true
        if (Test-Path -LiteralPath $stateFile) {
            $entry = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
            $process = Get-OwnedProcess $entry
            if ($null -ne $process) {
                try {
                    Stop-Process -Id $process.Id -ErrorAction Stop
                    $process.WaitForExit()
                    Write-Host 'Launcher-managed mock server stopped.'
                } catch {
                    Write-Warning "Could not stop the launcher-managed mock server: $($_.Exception.Message)"
                    $ok = $false
                }
            } else {
                Write-Host 'Cleared a stale launcher record.'
            }
            Remove-Item -LiteralPath $stateFile
        } else {
            Write-Host 'No launcher-managed mock server found.'
        }
        if (-not (Stop-PortOwner -Port $Port)) {
            Write-Warning "Port $Port is still in use."
            $ok = $false
        }
        if (-not $ok) { exit 1 }
        exit 0
    }

    if (Test-Path -LiteralPath $stateFile) {
        Remove-Item -LiteralPath $stateFile
    }
    Stop-PortOwner -Port $Port | Out-Null
    $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    try {
        $probe.Start()
    } catch {
        throw "Port $Port could not be freed. Run as administrator if the holding process runs elevated."
    } finally {
        $probe.Stop()
    }

    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $serverDir = Join-Path $PSScriptRoot 'mock-server'
    if (-not (Test-Path -LiteralPath (Join-Path $serverDir 'node_modules\ws'))) {
        Push-Location $serverDir
        try {
            & npm.cmd ci --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw "Failed to install mock-server dependencies (exit code $LASTEXITCODE)." }
        } finally {
            Pop-Location
        }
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
