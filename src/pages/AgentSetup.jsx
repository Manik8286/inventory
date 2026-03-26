import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Check, Download, Monitor, Apple, AlertCircle, UserPlus, Server, Laptop } from 'lucide-react';
import { getSettings, getFunctionBaseUrl } from '../services/settings';

function useClipboard() {
  const [copied, setCopied] = useState('');
  const copy = async (text, id) => {
    await navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(''), 2000);
  };
  return { copied, copy };
}

function downloadFile(content, filename) {
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AgentSetup() {
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('mac');
  const [mode, setMode] = useState('self'); // 'self' | 'it'
  const { copied, copy } = useClipboard();
  const functionBaseUrl = getFunctionBaseUrl();

  useEffect(() => {
    getSettings().then((s) => { setSettings(s); setLoading(false); });
  }, []);

  const apiKey = settings.apiKey || '__PASTE_YOUR_API_KEY__';
  const checkinUrl = functionBaseUrl;

  // ── Mac agent script ──────────────────────────────────────────────────────
  const macScript = `#!/bin/bash
# OrgInventory Mac Agent — collects hardware, compliance, and software info.
API_KEY="${apiKey}"
API_URL="${checkinUrl}/checkin"

python3 - "$API_KEY" "$API_URL" << 'PYEOF'
import sys, os, json, subprocess, plistlib, urllib.request, ssl
from datetime import datetime

_ssl_ctx = ssl.create_default_context(cafile='/etc/ssl/cert.pem')
API_KEY, API_URL = sys.argv[1], sys.argv[2]

def run(cmd, default=''):
    try:
        return subprocess.check_output(cmd, shell=True, stderr=subprocess.DEVNULL, timeout=10).decode('utf-8', errors='replace').strip()
    except:
        return default

hw = run("system_profiler SPHardwareDataType")
def hw_get(key):
    for line in hw.splitlines():
        if key in line and ':' in line:
            return line.split(':', 1)[1].strip()
    return ''

hostname     = run("hostname -s")
serial       = hw_get("Serial Number")
model        = hw_get("Model Name") or hw_get("Model Identifier")
cpu          = hw_get("Chip") or hw_get("Processor Name")
ram          = hw_get("Memory")
os_ver       = run("sw_vers -productVersion")
current_user = run("stat -f '%Su' /dev/console") or os.environ.get("USER", "")
ip           = run("ipconfig getifaddr en0") or run("ipconfig getifaddr en1")
mac_addr     = run("ifconfig en0 2>/dev/null | awk '/ether/{print $2}'")
setup_date   = run("mdls -name kMDItemFSCreationDate /private/var/db/.AppleSetupDone 2>/dev/null | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}'")

filevault    = "on" if "FileVault is On" in run("fdesetup status") else "off"
fw_raw       = run("defaults read /Library/Preferences/com.apple.alf globalstate", "0")
firewall     = "on" if fw_raw.isdigit() and int(fw_raw) > 0 else "off"
sip          = "enabled" if "enabled" in run("csrutil status") else "disabled"
gatekeeper   = "enabled" if "enabled" in run("spctl --status") else "disabled"
screen_lock  = run("defaults read com.apple.screensaver askForPassword", "0")
auto_update  = run("defaults read /Library/Preferences/com.apple.SoftwareUpdate AutomaticCheckEnabled", "0")
remote_login = "on" if "On" in run("systemsetup -getremotelogin 2>/dev/null") else "off"

apps = []
for base in ['/Applications', '/System/Applications']:
    try:
        for item in sorted(os.listdir(base)):
            if item.endswith('.app') and not item.startswith('.'):
                name = item[:-4]
                version = ''
                try:
                    info = plistlib.load(open(f"{base}/{item}/Contents/Info.plist", 'rb'))
                    version = str(info.get('CFBundleShortVersionString', ''))
                except:
                    pass
                apps.append({'name': name, 'version': version})
    except:
        pass

payload = {
    'apiKey': API_KEY, 'hostname': hostname, 'serialNumber': serial,
    'model': model, 'type': 'mac', 'manufacturer': 'Apple',
    'cpu': cpu, 'ram': ram, 'osVersion': f'macOS {os_ver}',
    'currentUser': current_user, 'ipAddress': ip, 'macAddress': mac_addr,
    'setupDate': setup_date,
    'compliance': {
        'fileVault': filevault, 'firewall': firewall, 'sip': sip,
        'gatekeeper': gatekeeper, 'screenLock': screen_lock,
        'autoUpdate': auto_update, 'remoteLogin': remote_login,
    },
    'software': apps[:200],
}

ts = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
try:
    req = urllib.request.Request(API_URL, json.dumps(payload).encode(), {'Content-Type': 'application/json'}, method='POST')
    resp = urllib.request.urlopen(req, context=_ssl_ctx, timeout=30)
    print(f"[{ts}] OrgInventory checkin OK — {resp.read().decode()}")
except Exception as e:
    print(f"[{ts}] OrgInventory checkin FAILED — {e}", file=sys.stderr)

PYEOF`;

  // ── Mac: employee self-install (.command — double-click, no sudo) ─────────
  const macSelfInstall = `#!/bin/bash
# OrgInventory Mac Self-Install
# Double-click this file — no password required.
set -e

AGENT_DIR="$HOME/Library/Scripts"
AGENT_DEST="$AGENT_DIR/org-inventory-agent.sh"
PLIST_PATH="$HOME/Library/LaunchAgents/com.orginventory.agent.plist"
LOG_FILE="$HOME/Library/Logs/org-inventory-agent.log"

mkdir -p "$AGENT_DIR" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"

cat > "$AGENT_DEST" << 'AGENTEOF'
${macScript}
AGENTEOF

chmod 755 "$AGENT_DEST"

cat > "$PLIST_PATH" << PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.orginventory.agent</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>$AGENT_DEST</string>
    </array>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key>
        <integer>8</integer>
        <key>Minute</key>
        <integer>0</integer>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>StandardOutPath</key>
    <string>$LOG_FILE</string>
    <key>StandardErrorPath</key>
    <string>$LOG_FILE</string>
</dict>
</plist>
PLISTEOF

launchctl unload "$PLIST_PATH" 2>/dev/null || true
launchctl load -w "$PLIST_PATH"

echo ""
echo "OrgInventory installed for $USER — running first checkin..."
echo "(You can close this window when done)"
echo ""
bash "$AGENT_DEST"`;

  // ── Mac: IT system-level installer (sudo, LaunchDaemon) ───────────────────
  const macInstaller = `#!/bin/bash
# OrgInventory Mac Installer (IT / System-level)
# Usage: sudo bash org-inventory-install.sh
set -e

AGENT_DEST="/usr/local/bin/org-inventory-agent.sh"
PLIST_PATH="/Library/LaunchDaemons/com.orginventory.agent.plist"
LOG_FILE="/var/log/org-inventory-agent.log"

if [ "$EUID" -ne 0 ]; then
  echo "Error: Please run as root: sudo bash org-inventory-install.sh"
  exit 1
fi

cat > "$AGENT_DEST" << 'AGENTEOF'
${macScript}
AGENTEOF

chmod 755 "$AGENT_DEST"

cat > "$PLIST_PATH" << 'PLISTEOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key><string>com.orginventory.agent</string>
    <key>ProgramArguments</key>
    <array><string>/bin/bash</string><string>/usr/local/bin/org-inventory-agent.sh</string></array>
    <key>StartCalendarInterval</key>
    <dict><key>Hour</key><integer>8</integer><key>Minute</key><integer>0</integer></dict>
    <key>RunAtLoad</key><true/>
    <key>StandardOutPath</key><string>/var/log/org-inventory-agent.log</string>
    <key>StandardErrorPath</key><string>/var/log/org-inventory-agent.log</string>
</dict>
</plist>
PLISTEOF

chmod 644 "$PLIST_PATH"
launchctl unload "$PLIST_PATH" 2>/dev/null || true
launchctl load -w "$PLIST_PATH"
echo "OrgInventory Agent installed (system-level). Log: $LOG_FILE"`;

  // ── Windows agent script ──────────────────────────────────────────────────
  const windowsScript = `# OrgInventory Windows Agent
$API_KEY = "${apiKey}"
$API_URL = "${checkinUrl}/checkin"

$CS   = Get-CimInstance Win32_ComputerSystem
$BIOS = Get-CimInstance Win32_BIOS
$OS   = Get-CimInstance Win32_OperatingSystem
$CPU  = Get-CimInstance Win32_Processor | Select-Object -First 1
$Net  = Get-CimInstance Win32_NetworkAdapterConfiguration |
        Where-Object { $_.IPEnabled } | Select-Object -First 1

$Hostname = $env:COMPUTERNAME; $SerialNumber = $BIOS.SerialNumber; $Model = $CS.Model
$Manufacturer = $CS.Manufacturer; $CpuName = $CPU.Name
$RamGB = "$([math]::Round($CS.TotalPhysicalMemory / 1GB))GB"
$OsVersion = $OS.Caption; $CurrentUser = $env:USERNAME
$IpAddress = if ($Net -and $Net.IPAddress) { [string](@($Net.IPAddress | Where-Object { $_ -match '^\\d+\\.\\d+' })[0]) } else { "" }
$MacAddress = if ($Net) { [string]$Net.MACAddress } else { "" }; $SetupDate = $OS.InstallDate.ToString("yyyy-MM-dd")

$BitLocker = "off"
try { if ((Get-BitLockerVolume -MountPoint "C:" -ErrorAction Stop).ProtectionStatus -eq "On") { $BitLocker = "on" } } catch {}
$Firewall = "off"
try { $fp = Get-NetFirewallProfile -ErrorAction Stop; if (($fp | Where-Object { $_.Enabled }).Count -eq $fp.Count) { $Firewall = "on" } } catch {}
$Defender = "off"
try { if ((Get-MpComputerStatus -ErrorAction Stop).RealTimeProtectionEnabled) { $Defender = "on" } } catch {}
$ScreenLock = "0"
try {
    $sl = Get-ItemProperty "HKCU:\\Control Panel\\Desktop" -Name ScreenSaveActive -ErrorAction Stop
    $sp = Get-ItemProperty "HKCU:\\Control Panel\\Desktop" -Name ScreenSaverIsSecure -ErrorAction Stop
    if ($sl.ScreenSaveActive -eq "1" -and $sp.ScreenSaverIsSecure -eq "1") { $ScreenLock = "1" }
} catch {}
$AutoUpdate = "1"
try {
    $au = Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update" -Name AUOptions -ErrorAction Stop
    $AutoUpdate = if ($au.AUOptions -ge 3) { "1" } else { "0" }
} catch {}
$RemoteDesktop = "off"
try { if ((Get-ItemProperty "HKLM:\\System\\CurrentControlSet\\Control\\Terminal Server" -Name fDenyTSConnections -ErrorAction Stop).fDenyTSConnections -eq 0) { $RemoteDesktop = "on" } } catch {}

$Compliance = @{ bitLocker=$BitLocker; firewall=$Firewall; defender=$Defender; screenLock=$ScreenLock; autoUpdate=$AutoUpdate; remoteDesktop=$RemoteDesktop }

$SoftwareList = [System.Collections.Generic.List[object]]::new(); $Seen = @{}
@("HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*",
  "HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*",
  "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*") | ForEach-Object {
    try { Get-ItemProperty $_ -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | ForEach-Object {
        $n = [string]$_.DisplayName.Trim()
        if ($n -and -not $Seen[$n]) { $Seen[$n]=$true; $SoftwareList.Add([PSCustomObject]@{ name=$n; version=if($_.DisplayVersion){[string]$_.DisplayVersion}else{""} }) }
    }} catch {}
}
$Software = @($SoftwareList | Sort-Object name | Select-Object -First 200)

$Body = @{ apiKey=$API_KEY; hostname=$Hostname; serialNumber=$SerialNumber; model=$Model; type="windows"
    manufacturer=$Manufacturer; cpu=$CpuName; ram=$RamGB; osVersion=$OsVersion
    currentUser=$CurrentUser; ipAddress=$IpAddress; macAddress=$MacAddress
    setupDate=$SetupDate; compliance=$Compliance; software=$Software } | ConvertTo-Json -Depth 5

try {
    $r = Invoke-RestMethod -Uri $API_URL -Method POST -Body $Body -ContentType "application/json"
    Write-Host "[$(Get-Date)] OrgInventory checkin OK - action: $($r.action)"
} catch { Write-Host "[$(Get-Date)] OrgInventory checkin FAILED - $_" }`;

  // ── Windows: employee self-install (.bat — double-click, no admin needed) ─
  // Polyglot file: CMD header extracts PS1 lines and runs them via PowerShell.
  const windowsSelfInstall = `@echo off
set ORINV_SELF=%~f0
set ORINV_TMP=%TEMP%\\oi%RANDOM%.ps1
powershell -NoProfile -Command "(Get-Content $env:ORINV_SELF)[5..99999] | Set-Content -Encoding UTF8 $env:ORINV_TMP"
powershell -NoProfile -ExecutionPolicy Bypass -File "%ORINV_TMP%" & del "%ORINV_TMP%" 2>nul & exit /b
# OrgInventory Windows Self-Install — PowerShell (no admin required)
$AgentDir  = "$env:APPDATA\\OrgInventory"
$AgentPath = "$AgentDir\\agent.ps1"

if (-not (Test-Path $AgentDir)) { New-Item -ItemType Directory -Path $AgentDir | Out-Null }

$AgentContent = @'
${windowsScript}
'@
Set-Content -Path $AgentPath -Value $AgentContent -Encoding UTF8

$AgentArg = "-NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File " + $AgentPath
$action   = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $AgentArg
$trigger  = New-ScheduledTaskTrigger -Daily -At "08:00"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable
Register-ScheduledTask -TaskName "OrgInventoryAgent" -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null

Write-Host ""
Write-Host "OrgInventory installed for $env:USERNAME"
Write-Host "  Agent : $AgentPath"
Write-Host "  Runs  : Daily at 8:00 AM (running first checkin now...)"
Write-Host ""
& powershell.exe -ExecutionPolicy Bypass -File $AgentPath
Read-Host "Press Enter to close"`;

  // ── Windows: IT system-level installer ────────────────────────────────────
  const windowsInstaller = `# OrgInventory Windows Installer (IT / System-level)
# Run as Administrator
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error "Please run as Administrator."; exit 1
}
$AgentDir = "$env:ProgramData\\OrgInventory"; $AgentPath = "$AgentDir\\agent.ps1"
New-Item -ItemType Directory -Force -Path $AgentDir | Out-Null
$AgentContent = @'
${windowsScript}
'@
Set-Content -Path $AgentPath -Value $AgentContent -Encoding UTF8
$AgentArg  = "-NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File " + $AgentPath
$action    = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $AgentArg
$trigger   = New-ScheduledTaskTrigger -Daily -At "08:00"
$settings  = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 1) -StartWhenAvailable
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -RunLevel Highest
Register-ScheduledTask -TaskName "OrgInventoryAgent" -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "OrgInventory Agent installed (system-level). Running first checkin..."
& powershell.exe -ExecutionPolicy Bypass -File $AgentPath`;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  const isMac = tab === 'mac';
  const isSelf = mode === 'self';

  const downloadFile_ = isMac
    ? (isSelf ? macSelfInstall : macInstaller)
    : (isSelf ? windowsSelfInstall : windowsInstaller);

  const downloadName = isMac
    ? (isSelf ? 'org-inventory-install.command' : 'org-inventory-install.sh')
    : (isSelf ? 'org-inventory-install.bat' : 'org-inventory-install.ps1');

  return (
    <div className="p-8 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Agent Setup</h1>
        <p className="text-gray-500 mt-1">Install a lightweight agent on each device to auto-populate your inventory</p>
      </div>

      {!settings.apiKey && (
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6">
          <AlertCircle size={18} className="text-amber-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-amber-800">
            No API key found.{' '}
            <Link to="/settings" className="font-semibold underline">Go to Settings</Link>{' '}
            to generate one first.
          </p>
        </div>
      )}

      {/* Mode toggle */}
      <div className="flex gap-2 mb-6 bg-gray-100 p-1 rounded-xl w-fit">
        {[
          { id: 'self', icon: Laptop, label: 'Employee Self-Install', sub: 'Double-click — no password' },
          { id: 'it',   icon: Server, label: 'IT Deploy',             sub: 'Sudo / Admin required' },
        ].map(({ id, icon: Icon, label, sub }) => (
          <button
            key={id}
            onClick={() => setMode(id)}
            className={`flex items-center gap-2.5 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all ${
              mode === id ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <Icon size={16} />
            <span>
              {label}
              <span className={`block text-xs font-normal ${mode === id ? 'text-gray-400' : 'text-gray-400'}`}>{sub}</span>
            </span>
          </button>
        ))}
      </div>

      {/* Self-install info */}
      {isSelf && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-5 mb-6">
          <div className="flex items-center gap-2 mb-3">
            <UserPlus size={16} className="text-indigo-600" />
            <h2 className="font-semibold text-indigo-900">New Employee Onboarding — 3 steps</h2>
          </div>
          <div className="grid grid-cols-3 gap-3 mb-4">
            {[
              { n: '1', t: 'Add employee to People', d: 'Name + email in the People page' },
              { n: '2', t: 'Send them the installer', d: 'Download below — one file, key baked in' },
              { n: '3', t: 'They double-click it', d: 'Mac: opens Terminal  •  Windows: opens cmd' },
            ].map(({ n, t, d }) => (
              <div key={n} className="bg-white rounded-lg p-3 border border-indigo-100">
                <div className="w-6 h-6 bg-indigo-600 text-white rounded-full flex items-center justify-center text-xs font-bold mb-2">{n}</div>
                <p className="text-xs font-semibold text-gray-900">{t}</p>
                <p className="text-xs text-gray-500 mt-0.5">{d}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-indigo-700 bg-indigo-100 px-3 py-2 rounded-lg">
            Device auto-registers and assigns to the employee (name matched from People list).
            Some compliance checks need IT install for full system-level access.
          </p>
        </div>
      )}

      {/* IT deploy info */}
      {!isSelf && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 mb-6">
          <div className="flex items-center gap-2 mb-2">
            <Server size={16} className="text-slate-600" />
            <h2 className="font-semibold text-slate-900">IT / MDM Deployment</h2>
          </div>
          <p className="text-sm text-slate-600">
            Runs as system/root — full compliance checks, persistent across all users.
            Upload to <strong>Jamf</strong>, <strong>Mosyle</strong>, <strong>Kandji</strong>, or <strong>Intune</strong> as a Script Policy
            to deploy automatically on device enrollment.
          </p>
        </div>
      )}

      {/* Platform tabs */}
      <div className="flex gap-2 mb-6">
        {[{ id: 'mac', label: 'Mac', Icon: Apple }, { id: 'windows', label: 'Windows', Icon: Monitor }].map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
              tab === id ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
            }`}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>

      {/* Download card */}
      <div className="bg-indigo-600 rounded-xl p-5 mb-6 flex items-center justify-between">
        <div className="text-white">
          <p className="font-semibold text-lg">{downloadName}</p>
          <p className="text-sm opacity-80 mt-0.5">
            {isSelf
              ? isMac
                ? 'Double-click to install — opens Terminal automatically'
                : 'Double-click to install — opens Command Prompt automatically'
              : isMac
                ? 'Run with: sudo bash org-inventory-install.sh'
                : 'Run as Administrator in PowerShell'}
          </p>
        </div>
        <button
          onClick={() => downloadFile(downloadFile_, downloadName)}
          className="flex items-center gap-2 bg-white text-indigo-700 px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-indigo-50 transition-colors flex-shrink-0"
        >
          <Download size={15} />
          Download
        </button>
      </div>

      {/* Install steps */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 mb-6">
        <h2 className="font-semibold text-gray-900 mb-4">
          {isSelf ? 'What the employee does' : 'Installation steps'}
        </h2>
        <div className="space-y-3">
          {(isMac
            ? isSelf
              ? [
                  { n: '1', t: 'Receive the file', d: 'Via Slack, email, or AirDrop from IT' },
                  { n: '2', t: 'Double-click org-inventory-install.command', d: 'Terminal opens and runs automatically' },
                  { n: '3', t: 'Close the window when done', d: 'Agent is installed — runs every day at 8 AM' },
                ]
              : [
                  { n: '1', t: 'Download the installer', d: 'Click Download above' },
                  { n: '2', t: 'Run on target Mac', d: 'sudo bash org-inventory-install.sh' },
                  { n: '3', t: 'Or deploy via MDM', d: 'Upload as Script Policy in Jamf / Mosyle / Kandji' },
                ]
            : isSelf
              ? [
                  { n: '1', t: 'Receive the file', d: 'Via email or file share from IT' },
                  { n: '2', t: 'Double-click org-inventory-install.bat', d: 'Command Prompt opens and runs automatically' },
                  { n: '3', t: 'Press Enter when done', d: 'Agent is installed — runs every day at 8 AM' },
                ]
              : [
                  { n: '1', t: 'Download the installer', d: 'Click Download above' },
                  { n: '2', t: 'Run as Administrator', d: 'Right-click → Run as Administrator' },
                  { n: '3', t: 'Or deploy via MDM', d: 'Upload as Platform Script in Intune or Jamf' },
                ]
          ).map(({ n, t, d }) => (
            <div key={n} className="flex gap-4">
              <div className="w-7 h-7 bg-indigo-100 text-indigo-700 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0">{n}</div>
              <div>
                <p className="font-medium text-gray-900 text-sm">{t}</p>
                <p className="text-xs text-gray-500 mt-0.5">{d}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Data collected */}
      <div className="bg-gray-50 rounded-xl border border-gray-200 p-5">
        <h2 className="font-semibold text-gray-900 mb-3">Data collected by agent</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {[
            'Hostname & Serial Number', 'Model & CPU', 'RAM & OS Version',
            'IP & MAC Address', 'Logged-in User', 'Setup Date',
            isMac ? 'FileVault & SIP' : 'BitLocker',
            'Firewall', isMac ? 'Gatekeeper' : 'Windows Defender',
            'Screen Lock', 'Auto Update',
            'Installed Apps (up to 200)',
          ].map((item) => (
            <div key={item} className="flex items-center gap-2 text-sm text-gray-700">
              <div className="w-1.5 h-1.5 bg-indigo-400 rounded-full flex-shrink-0" />
              {item}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
