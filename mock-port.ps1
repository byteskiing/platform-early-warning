function Stop-PortOwner {
    param(
        [Parameter(Mandatory)][ValidateRange(1, 65535)][int]$Port
    )

    $owners = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess | Sort-Object -Unique)
    foreach ($ownerId in $owners) {
        if ($ownerId -eq 0) { continue }
        $owner = Get-Process -Id $ownerId -ErrorAction SilentlyContinue
        if ($null -eq $owner) { continue }
        Write-Host "Port $Port is held by process $ownerId ($($owner.ProcessName)). Stopping it."
        try {
            & taskkill.exe /PID $ownerId /T /F | Out-Null
        } catch {
            Write-Warning "Could not stop process ${ownerId}: $($_.Exception.Message)"
        }
    }
    if ($owners.Count -eq 0) { return $true }

    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-Date) -lt $deadline) {
        if (-not (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)) {
            return $true
        }
        Start-Sleep -Milliseconds 300
    }
    return $false
}