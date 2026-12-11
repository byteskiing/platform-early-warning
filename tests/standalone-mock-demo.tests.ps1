param(
    [ValidateRange(1, 65535)][int]$FrontendPort = 5199,
    [ValidateRange(1, 65535)][int]$MockPort = 8299
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path -Parent $PSScriptRoot
$scratch = [IO.Directory]::CreateTempSubdirectory('ew-standalone-').FullName
$clone = Join-Path $scratch 'early-warning'
$results = Join-Path $root 'frontend/test-results/standalone-mock'
try {
    # Exercise tracked edits before commit, without bringing along ignored files or sibling checkouts.
    git clone --quiet --no-hardlinks -- $root $clone
    $patch = Join-Path $scratch 'working-tree.diff'
    git -C $root diff --binary --no-ext-diff --output=$patch HEAD
    git -C $clone apply --allow-empty $patch

    # npm run adds ancestor workspaces' executables to PATH.
    $env:NODE_PATH = $null
    $env:PATH = ($env:PATH -split ';' | Where-Object { $_ -notmatch '[/\\]node_modules[/\\]\.bin[/\\]?$' }) -join ';'
    Push-Location -LiteralPath $clone
    try {
        $portArgs = @()
        if ($PSBoundParameters.ContainsKey('FrontendPort')) { $portArgs += '-FrontendPort', $FrontendPort }
        if ($PSBoundParameters.ContainsKey('MockPort')) { $portArgs += '-MockPort', $MockPort }
        & .\start-mock-demo.bat -NoBrowser @portArgs
        $env:EARLY_WARNING_E2E_FRONTEND_PORT = "$FrontendPort"
        $env:EARLY_WARNING_E2E_DEMO_STARTED = '1'
        $cli = Join-Path $clone 'frontend/node_modules/@playwright/test/cli.js'
        $config = Join-Path $clone 'frontend/playwright.config.ts'
        node $cli test --config $config --grep '@standalone-mock' --output $results
    } finally {
        Pop-Location
        $launcher = Join-Path $clone 'mock-demo.ps1'
        pwsh -NoProfile -ExecutionPolicy Bypass -File $launcher -Action stop @portArgs
    }
} finally {
    # Keep the launcher's process record available if shutdown itself failed.
    if (Test-Path -LiteralPath (Join-Path $clone 'logs/mock-demo/processes.json')) {
        Write-Warning "Demo cleanup incomplete. Run stop-mock-demo.bat in $clone."
    } elseif ((Resolve-Path -LiteralPath $scratch).Path -eq $scratch -and
        [IO.Path]::GetDirectoryName($scratch) -eq [IO.Path]::GetTempPath().TrimEnd('\', '/') -and
        [IO.Path]::GetFileName($scratch).StartsWith('ew-standalone-')) {
        Remove-Item -LiteralPath $scratch -Recurse -Force
    }
}
