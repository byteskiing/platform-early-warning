function Install-MissingMockDependencies {
    param(
        [Parameter(Mandatory)][string]$Root,
        [Parameter(Mandatory)][string[]]$Projects
    )

    $markers = @{
        'frontend' = 'node_modules/.bin/rsbuild.cmd'
        'mock-server' = 'node_modules/ws/package.json'
    }
    foreach ($project in $Projects) {
        if (-not $markers.ContainsKey($project)) { throw "Unknown dependency project: $project" }
        $projectPath = Join-Path $Root $project
        $marker = Join-Path $projectPath $markers[$project]
        if (Test-Path -LiteralPath $marker) { continue }

        $npm = Get-Command npm.cmd -ErrorAction Stop
        Write-Host "Installing missing $project dependencies from package-lock.json..."
        Push-Location -LiteralPath $projectPath
        try {
            & $npm ci --workspaces=false --legacy-peer-deps --ignore-scripts --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw "npm ci failed for $project (exit code $LASTEXITCODE)." }
        } catch {
            throw "Could not install $project dependencies. Check npm/network access or restore an offline archive with mock-dependencies.ps1. $($_.Exception.Message)"
        } finally {
            Pop-Location
        }
        if (-not (Test-Path -LiteralPath $marker)) {
            throw "Dependency installation for $project completed, but $($markers[$project]) is missing."
        }
    }
}
