[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('Pack', 'Restore')]
    [string]$Action,
    [Parameter(Mandatory)]
    [string]$Archive
)

$ErrorActionPreference = 'Stop'
$archivePath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Archive)
$npm = (Get-Command npm.cmd -ErrorAction Stop).Source
$node = (Get-Command node.exe -ErrorAction Stop).Source
$runtime = & $node -p 'process.platform + "-" + process.arch + "-node" + process.versions.node.split(".")[0]'
if ($runtime -ne 'win32-x64-node24') { throw 'The offline dependency package requires Windows x64 and Node.js 24.' }
if ([IO.Path]::GetExtension($archivePath) -ne '.zip') { throw 'Specify a .zip archive.' }

$projects = 'frontend', 'mock-server'
$fingerprints = @{ runtime = $runtime }
foreach ($project in $projects) {
    $fingerprints[$project] = (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot "$project/package-lock.json")).Hash
}

$scratch = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ("ew-npm-" + [guid]::NewGuid().ToString('N')))
try {
    if ($Action -eq 'Pack' -and (Test-Path -LiteralPath $archivePath)) {
        throw 'Choose a new archive path.'
    }
    $cache = Join-Path $scratch.FullName 'cache'
    if ($Action -eq 'Restore') {
        Expand-Archive -LiteralPath $archivePath -DestinationPath $cache
        $manifest = Get-Content -LiteralPath (Join-Path $cache 'manifest.json') -Raw | ConvertFrom-Json -AsHashtable
        foreach ($key in $fingerprints.Keys) {
            if ($manifest[$key] -ne $fingerprints[$key]) { throw "The dependency archive does not match $key." }
        }
    }
    foreach ($project in $projects) {
        $projectPath = Join-Path $PSScriptRoot $project
        $networkOption = '--offline'
        if ($Action -eq 'Pack') {
            $networkOption = '--prefer-online'
            $projectPath = (New-Item -ItemType Directory -Path (Join-Path $scratch.FullName $project)).FullName
            foreach ($manifestFile in 'package.json', 'package-lock.json') {
                Copy-Item -LiteralPath (Join-Path $PSScriptRoot "$project/$manifestFile") -Destination $projectPath
            }
        }
        Push-Location -LiteralPath $projectPath
        try {
            & $npm ci --workspaces=false --legacy-peer-deps --ignore-scripts --no-audit --no-fund --cache $cache $networkOption
            if ($LASTEXITCODE -ne 0) { throw "Installing locked dependencies failed for $project." }
        } finally {
            Pop-Location
        }
    }
    if ($Action -eq 'Pack') {
        $manifestPath = Join-Path $cache 'manifest.json'
        $fingerprints | ConvertTo-Json | Set-Content -LiteralPath $manifestPath -Encoding utf8
        Compress-Archive -LiteralPath @($manifestPath, (Join-Path $cache '_cacache')) -DestinationPath $archivePath
        Write-Host "Offline dependencies packaged at $archivePath"
    } else {
        Write-Host 'Offline dependencies restored. Start with start-mock-demo.bat.'
    }
} finally {
    $resolved = (Resolve-Path -LiteralPath $scratch.FullName).Path
    if ($resolved -eq $scratch.FullName -and
        [IO.Path]::GetDirectoryName($resolved) -eq ([IO.Path]::GetTempPath().TrimEnd('\', '/')) -and
        [IO.Path]::GetFileName($resolved) -match '^ew-npm-[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
