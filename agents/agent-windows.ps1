# OrgInventory Windows Agent
# Collects system info, compliance status, and software inventory.

$API_KEY = "__API_KEY__"
$API_URL = "__API_URL__/checkin"

# ── Collect system info ──────────────────────────────────────────────────────
$CS   = Get-CimInstance Win32_ComputerSystem
$BIOS = Get-CimInstance Win32_BIOS
$OS   = Get-CimInstance Win32_OperatingSystem
$CPU  = Get-CimInstance Win32_Processor | Select-Object -First 1
$Net  = Get-CimInstance Win32_NetworkAdapterConfiguration |
        Where-Object { $_.IPEnabled } |
        Select-Object -First 1

$Hostname     = $env:COMPUTERNAME
$SerialNumber = $BIOS.SerialNumber
$Model        = $CS.Model
$Manufacturer = $CS.Manufacturer
$CpuName      = $CPU.Name
$RamGB        = "$([math]::Round($CS.TotalPhysicalMemory / 1GB))GB"
$OsVersion    = $OS.Caption
$CurrentUser  = $env:USERNAME
$IpAddress    = if ($Net -and $Net.IPAddress) { [string](@($Net.IPAddress | Where-Object { $_ -match '^\d+\.\d+' })[0]) } else { "" }
$MacAddress   = if ($Net) { [string]$Net.MACAddress } else { "" }

# OS install date (proxy for purchase/setup date)
$SetupDate    = $OS.InstallDate.ToString("yyyy-MM-dd")

# ── Compliance checks ────────────────────────────────────────────────────────
# BitLocker
$BitLocker = "off"
try {
    $bl = Get-BitLockerVolume -MountPoint "C:" -ErrorAction Stop
    if ($bl.ProtectionStatus -eq "On") { $BitLocker = "on" }
} catch {
    try {
        $blRaw = manage-bde -status C: 2>$null | Select-String "Protection Status"
        if ($blRaw -match "Protection On") { $BitLocker = "on" }
    } catch {}
}

# Windows Firewall (Domain + Private + Public — all must be on)
$Firewall = "off"
try {
    $fwProfiles = Get-NetFirewallProfile -ErrorAction Stop
    if (($fwProfiles | Where-Object { $_.Enabled -eq $true }).Count -eq $fwProfiles.Count) {
        $Firewall = "on"
    }
} catch {}

# Windows Defender real-time protection
$Defender = "off"
try {
    $mpStatus = Get-MpComputerStatus -ErrorAction Stop
    if ($mpStatus.RealTimeProtectionEnabled) { $Defender = "on" }
} catch {}

# Screen lock / require password on wake (registry check)
$ScreenLock = "0"
try {
    $sl = Get-ItemProperty -Path "HKCU:\Control Panel\Desktop" -Name "ScreenSaveActive" -ErrorAction Stop
    $sp = Get-ItemProperty -Path "HKCU:\Control Panel\Desktop" -Name "ScreenSaverIsSecure" -ErrorAction Stop
    if ($sl.ScreenSaveActive -eq "1" -and $sp.ScreenSaverIsSecure -eq "1") { $ScreenLock = "1" }
} catch {}

# Windows Auto Update (AU policy)
$AutoUpdate = "0"
try {
    $au = Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update" -Name "AUOptions" -ErrorAction Stop
    # AUOptions 3 = auto-download/prompt, 4 = fully automatic
    if ($au.AUOptions -ge 3) { $AutoUpdate = "1" }
} catch {
    # If key doesn't exist, Windows Update may be managed via Windows Update for Business (default enabled)
    $AutoUpdate = "1"
}

# Remote Desktop
$RemoteDesktop = "off"
try {
    $rd = Get-ItemProperty -Path "HKLM:\System\CurrentControlSet\Control\Terminal Server" -Name "fDenyTSConnections" -ErrorAction Stop
    if ($rd.fDenyTSConnections -eq 0) { $RemoteDesktop = "on" }
} catch {}

$Compliance = @{
    bitLocker     = $BitLocker
    firewall      = $Firewall
    defender      = $Defender
    screenLock    = $ScreenLock
    autoUpdate    = $AutoUpdate
    remoteDesktop = $RemoteDesktop
}

# ── Installed Software ────────────────────────────────────────────────────────
$SoftwareList = [System.Collections.Generic.List[object]]::new()
$RegPaths = @(
    "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*"
)
$Seen = @{}
foreach ($path in $RegPaths) {
    try {
        $items = Get-ItemProperty $path -ErrorAction SilentlyContinue |
                 Where-Object { $_.DisplayName -and $_.DisplayName -ne "" }
        foreach ($item in $items) {
            $name = [string]$item.DisplayName.Trim()
            if ($name -and -not $Seen.ContainsKey($name)) {
                $Seen[$name] = $true
                $SoftwareList.Add([PSCustomObject]@{
                    name    = $name
                    version = if ($item.DisplayVersion) { [string]$item.DisplayVersion } else { "" }
                })
            }
        }
    } catch {}
}
# Sort, cap at 200, and force array type for JSON serialization
$Software = @($SoftwareList | Sort-Object name | Select-Object -First 200)

# ── Send to OrgInventory ────────────────────────────────────────────────────
$Body = @{
    apiKey       = $API_KEY
    hostname     = $Hostname
    serialNumber = $SerialNumber
    model        = $Model
    type         = "windows"
    manufacturer = $Manufacturer
    cpu          = $CpuName
    ram          = $RamGB
    osVersion    = $OsVersion
    currentUser  = $CurrentUser
    ipAddress    = $IpAddress
    macAddress   = $MacAddress
    setupDate    = $SetupDate
    compliance   = $Compliance
    software     = $Software
} | ConvertTo-Json -Depth 5

try {
    $Response = Invoke-RestMethod -Uri $API_URL -Method POST -Body $Body -ContentType "application/json"
    Write-Host "[$(Get-Date)] OrgInventory checkin OK - action: $($Response.action)"
} catch {
    Write-Host "[$(Get-Date)] OrgInventory checkin FAILED - $_"
}
