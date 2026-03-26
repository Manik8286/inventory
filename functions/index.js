const functions = require('firebase-functions');
const admin = require('firebase-admin');
const sgMail = require('@sendgrid/mail');

admin.initializeApp();
const db = admin.firestore();

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// Find a person in the people collection matching the logged-in username.
// Matches against: email prefix (john.doe@co.com → "john.doe"), name (case-insensitive).
async function findPersonByUsername(username) {
  if (!username) return null;
  const lower = username.toLowerCase();

  const snap = await db.collection('people').get();
  for (const doc of snap.docs) {
    const p = doc.data();
    const emailPrefix = (p.email || '').split('@')[0].toLowerCase();
    const name = (p.name || '').toLowerCase();
    if (emailPrefix === lower || name === lower || name.includes(lower) || lower.includes(name.split(' ')[0])) {
      return { id: doc.id, ...p };
    }
  }
  return null;
}

// ── Compliance Evaluation ─────────────────────────────────────────────────────
function evaluateCompliance(raw, deviceType) {
  if (!raw || typeof raw !== 'object') return null;

  const checks = {};

  if (deviceType === 'mac') {
    checks.fileVault   = { label: 'FileVault Encryption', status: raw.fileVault === 'on' ? 'pass' : 'fail' };
    checks.firewall    = { label: 'Firewall',              status: raw.firewall === 'on' ? 'pass' : 'fail' };
    checks.sip         = { label: 'System Integrity Protection', status: raw.sip === 'enabled' ? 'pass' : 'fail' };
    checks.gatekeeper  = { label: 'Gatekeeper',            status: raw.gatekeeper === 'enabled' ? 'pass' : 'fail' };
    checks.screenLock  = { label: 'Screen Lock',           status: raw.screenLock === '1' || raw.screenLock === 1 ? 'pass' : 'warning' };
    checks.autoUpdate  = { label: 'Automatic Updates',     status: raw.autoUpdate === '1' || raw.autoUpdate === 1 ? 'pass' : 'warning' };
    checks.remoteLogin = { label: 'Remote Login (SSH)',    status: raw.remoteLogin === 'off' ? 'pass' : 'warning' };
  } else if (deviceType === 'windows') {
    checks.bitLocker     = { label: 'BitLocker Encryption',        status: raw.bitLocker === 'on' ? 'pass' : 'fail' };
    checks.firewall      = { label: 'Windows Firewall',            status: raw.firewall === 'on' ? 'pass' : 'fail' };
    checks.defender      = { label: 'Windows Defender',            status: raw.defender === 'on' ? 'pass' : 'fail' };
    checks.screenLock    = { label: 'Screen Lock',                 status: raw.screenLock === '1' || raw.screenLock === 1 ? 'pass' : 'warning' };
    checks.autoUpdate    = { label: 'Automatic Updates',           status: raw.autoUpdate === '1' || raw.autoUpdate === 1 ? 'pass' : 'warning' };
    checks.remoteDesktop = { label: 'Remote Desktop',              status: raw.remoteDesktop === 'off' ? 'pass' : 'warning' };
  } else {
    return null;
  }

  const statuses = Object.values(checks).map((c) => c.status);
  let overall = 'compliant';
  if (statuses.includes('fail')) overall = 'non_compliant';
  else if (statuses.includes('warning')) overall = 'warning';

  return { overall, checks, raw, evaluatedAt: new Date().toISOString() };
}

// ── Warranty Check ────────────────────────────────────────────────────────────
const https = require('https');

function dellApiRequest(serialNumber, dellApiKey) {
  return new Promise((resolve, reject) => {
    const url = `https://apigtwb2c.us.dell.com/PROD/support/contractandwarranty/contracts?servicetags=${serialNumber}&apikey=${dellApiKey}`;
    https.get(url, { headers: { Accept: 'application/json' } }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch { reject(new Error('Invalid Dell API response')); }
      });
    }).on('error', reject);
  });
}

exports.checkWarranty = functions.https.onRequest(async (req, res) => {
  Object.entries(CORS_HEADERS).forEach(([k, v]) => res.set(k, v));
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { apiKey, assetId } = req.body;
  if (!apiKey || !assetId) return res.status(400).json({ error: 'apiKey and assetId are required' });

  const settingsDoc = await db.collection('settings').doc('config').get();
  if (!settingsDoc.exists || settingsDoc.data().apiKey !== apiKey) {
    return res.status(401).json({ error: 'Invalid API key' });
  }

  const assetDoc = await db.collection('assets').doc(assetId).get();
  if (!assetDoc.exists) return res.status(404).json({ error: 'Asset not found' });

  const asset = assetDoc.data();
  const manufacturer = (asset.manufacturer || '').toLowerCase();
  const serial = asset.serialNumber;
  const now = admin.firestore.FieldValue.serverTimestamp();

  if (manufacturer.includes('dell')) {
    const dellApiKey = settingsDoc.data().dellApiKey;
    if (!dellApiKey) {
      return res.json({ success: false, reason: 'no_dell_key', message: 'Dell API key not configured in Settings.' });
    }
    try {
      const data = await dellApiRequest(serial, dellApiKey);
      const contracts = data?.[0]?.entitlements || [];
      const warranty = contracts
        .filter((c) => c.serviceLevelDescription?.toLowerCase().includes('warranty') || c.serviceLevelCode === 'ND')
        .sort((a, b) => new Date(b.endDate) - new Date(a.endDate))[0];

      if (!warranty) return res.json({ success: false, reason: 'not_found', message: 'No warranty found for this serial number.' });

      const expiryDate = warranty.endDate?.split('T')[0];
      await assetDoc.ref.update({ warrantyExpiry: expiryDate, warrantySource: 'dell_api', updatedAt: now });
      await db.collection('auditLogs').add({
        assetId, assetName: asset.name, action: 'updated', field: 'warrantyExpiry',
        previousValue: asset.warrantyExpiry || null, newValue: expiryDate,
        performedBy: 'warranty-check', performedByEmail: 'system', performedAt: now,
      });
      return res.json({ success: true, warrantyExpiry: expiryDate, source: 'dell_api' });
    } catch (e) {
      return res.json({ success: false, reason: 'api_error', message: `Dell API error: ${e.message}` });
    }
  }

  return res.json({ success: false, reason: 'unsupported', message: `Automatic warranty check is not available for ${asset.manufacturer || 'this vendor'}.` });
});

// ── Device Checkin ────────────────────────────────────────────────────────────
exports.checkin = functions.https.onRequest(async (req, res) => {
  Object.entries(CORS_HEADERS).forEach(([k, v]) => res.set(k, v));

  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const {
    apiKey, hostname, serialNumber, model, type, manufacturer,
    cpu, ram, osVersion, currentUser, ipAddress, macAddress, setupDate,
    compliance: rawCompliance, software,
  } = req.body;

  if (!apiKey || !serialNumber) {
    return res.status(400).json({ error: 'apiKey and serialNumber are required' });
  }

  // Validate API key
  const settingsDoc = await db.collection('settings').doc('config').get();
  if (!settingsDoc.exists || settingsDoc.data().apiKey !== apiKey) {
    return res.status(401).json({ error: 'Invalid API key' });
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const assetName = hostname || model || serialNumber;

  // Evaluate compliance
  const complianceResult = evaluateCompliance(rawCompliance, type);

  // Resolve logged-in user to a person in the People collection
  const matchedPerson = await findPersonByUsername(currentUser);

  // Look for existing asset by serial number
  const existing = await db.collection('assets').where('serialNumber', '==', serialNumber).limit(1).get();

  if (!existing.empty) {
    const assetDoc = existing.docs[0];
    const assetData = assetDoc.data();

    const updates = {
      lastSeen: now,
      currentUser: currentUser || null,
      ipAddress: ipAddress || null,
      macAddress: macAddress || null,
      osVersion: osVersion || null,
      cpu: cpu || assetData.cpu || null,
      ram: ram || assetData.ram || null,
      status: 'active',
      updatedAt: now,
    };

    if (complianceResult) {
      updates.compliance = complianceResult;
    }

    // Auto-populate purchase date and warranty expiry from setup date if not already set
    if (setupDate) {
      if (!assetData.purchaseDate) {
        updates.purchaseDate = setupDate;
      }
      if (!assetData.warrantyExpiry) {
        const expiry = new Date(setupDate);
        expiry.setFullYear(expiry.getFullYear() + 1);
        updates.warrantyExpiry = expiry.toISOString().split('T')[0];
        updates.warrantySource = 'estimated_from_setup_date';
      }
    }

    // Auto-assign if unassigned and we found a matching person
    let autoAssigned = false;
    if (!assetData.assignedTo && matchedPerson) {
      updates.assignedTo = matchedPerson.id;
      updates.assignedToName = matchedPerson.name;
      updates.assignedAt = now;
      autoAssigned = true;
    }

    await assetDoc.ref.update(updates);

    // Store software inventory separately
    if (Array.isArray(software) && software.length > 0) {
      await db.collection('softwareInventory').doc(assetDoc.id).set({
        assetId: assetDoc.id,
        apps: software.slice(0, 200),
        updatedAt: now,
      });
    }

    await db.collection('auditLogs').add({
      assetId: assetDoc.id,
      assetName: assetData.name,
      action: 'checkin',
      field: null,
      previousValue: null,
      newValue: `${currentUser || 'unknown'} @ ${ipAddress || 'unknown IP'}`,
      performedBy: 'agent',
      performedByEmail: `agent@${hostname || serialNumber}`,
      performedAt: now,
    });

    if (autoAssigned) {
      await db.collection('auditLogs').add({
        assetId: assetDoc.id,
        assetName: assetData.name,
        action: 'assigned',
        field: 'assignedTo',
        previousValue: null,
        newValue: matchedPerson.name,
        performedBy: 'agent',
        performedByEmail: `agent@${hostname || serialNumber}`,
        performedAt: now,
      });
    }

    return res.json({ success: true, action: 'updated', assetId: assetDoc.id, autoAssigned, assignedTo: matchedPerson?.name || null });
  }

  // Create new asset
  const newAsset = {
    name: assetName,
    type: type || 'other',
    serialNumber,
    model: model || '',
    manufacturer: manufacturer || '',
    cpu: cpu || '',
    ram: ram || '',
    osVersion: osVersion || '',
    status: 'active',
    location: '',
    notes: `Auto-discovered by agent on ${new Date().toUTCString()}`,
    assignedTo: matchedPerson ? matchedPerson.id : null,
    assignedToName: matchedPerson ? matchedPerson.name : null,
    assignedAt: matchedPerson ? now : null,
    purchaseDate: setupDate || null,
    warrantyExpiry: setupDate ? (() => { const d = new Date(setupDate); d.setFullYear(d.getFullYear() + 1); return d.toISOString().split('T')[0]; })() : null,
    warrantySource: setupDate ? 'estimated_from_setup_date' : null,
    compliance: complianceResult || null,
    currentUser: currentUser || null,
    ipAddress: ipAddress || null,
    macAddress: macAddress || null,
    lastSeen: now,
    createdBy: 'agent',
    createdByEmail: `agent@${hostname || serialNumber}`,
    createdAt: now,
    updatedAt: now,
  };

  const newDoc = await db.collection('assets').add(newAsset);

  // Store software inventory
  if (Array.isArray(software) && software.length > 0) {
    await db.collection('softwareInventory').doc(newDoc.id).set({
      assetId: newDoc.id,
      apps: software.slice(0, 200),
      updatedAt: now,
    });
  }

  await db.collection('auditLogs').add({
    assetId: newDoc.id,
    assetName: assetName,
    action: 'created',
    field: null,
    previousValue: null,
    newValue: `Auto-discovered: ${serialNumber}`,
    performedBy: 'agent',
    performedByEmail: `agent@${hostname || serialNumber}`,
    performedAt: now,
  });

  if (matchedPerson) {
    await db.collection('auditLogs').add({
      assetId: newDoc.id,
      assetName: assetName,
      action: 'assigned',
      field: 'assignedTo',
      previousValue: null,
      newValue: matchedPerson.name,
      performedBy: 'agent',
      performedByEmail: `agent@${hostname || serialNumber}`,
      performedAt: now,
    });
  }

  return res.json({ success: true, action: 'created', assetId: newDoc.id, autoAssigned: !!matchedPerson, assignedTo: matchedPerson?.name || null });
});

// ── Installer Generator ───────────────────────────────────────────────────────
function buildMacInstaller(apiKey, checkinBase) {
  const agent = `#!/bin/bash
API_KEY="${apiKey}"
API_URL="${checkinBase}/checkin"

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
    print(f"[{ts}] OrgInventory checkin OK")
except Exception as e:
    print(f"[{ts}] OrgInventory checkin FAILED — {e}", file=sys.stderr)

PYEOF`;

  return `#!/bin/bash
# OrgInventory Mac Self-Install — double-click, no password required.
set -e

AGENT_DIR="$HOME/Library/Scripts"
AGENT_DEST="$AGENT_DIR/org-inventory-agent.sh"
PLIST_PATH="$HOME/Library/LaunchAgents/com.orginventory.agent.plist"
LOG_FILE="$HOME/Library/Logs/org-inventory-agent.log"

mkdir -p "$AGENT_DIR" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"

cat > "$AGENT_DEST" << 'AGENTEOF'
${agent}
AGENTEOF

chmod 755 "$AGENT_DEST"

cat > "$PLIST_PATH" << PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key><string>com.orginventory.agent</string>
    <key>ProgramArguments</key>
    <array><string>/bin/bash</string><string>$AGENT_DEST</string></array>
    <key>StartCalendarInterval</key>
    <dict><key>Hour</key><integer>8</integer><key>Minute</key><integer>0</integer></dict>
    <key>RunAtLoad</key><true/>
    <key>StandardOutPath</key><string>$LOG_FILE</string>
    <key>StandardErrorPath</key><string>$LOG_FILE</string>
</dict>
</plist>
PLISTEOF

launchctl unload "$PLIST_PATH" 2>/dev/null || true
launchctl load -w "$PLIST_PATH"

echo ""
echo "OrgInventory installed for $USER — running first checkin..."
bash "$AGENT_DEST"`;
}

function buildWindowsInstaller(apiKey, checkinBase) {
  const agent = `# OrgInventory Windows Agent
$API_KEY = "${apiKey}"
$API_URL = "${checkinBase}/checkin"

$CS=$null; $BIOS=$null; $OS=$null; $CPU=$null; $Net=$null
try { $CS=Get-CimInstance Win32_ComputerSystem } catch {}
try { $BIOS=Get-CimInstance Win32_BIOS } catch {}
try { $OS=Get-CimInstance Win32_OperatingSystem } catch {}
try { $CPU=Get-CimInstance Win32_Processor | Select-Object -First 1 } catch {}
try { $Net=Get-CimInstance Win32_NetworkAdapterConfiguration | Where-Object { $_.IPEnabled } | Select-Object -First 1 } catch {}

$Hostname=$env:COMPUTERNAME; $SerialNumber=if($BIOS){$BIOS.SerialNumber}else{""}
$Model=if($CS){$CS.Model}else{""}; $Manufacturer=if($CS){$CS.Manufacturer}else{""}
$CpuName=if($CPU){$CPU.Name}else{""}
$RamGB=if($CS){"$([math]::Round($CS.TotalPhysicalMemory/1GB))GB"}else{""}
$OsVersion=if($OS){$OS.Caption}else{""}; $CurrentUser=$env:USERNAME
$IpAddress=if($Net -and $Net.IPAddress){[string](@($Net.IPAddress|Where-Object{$_ -match '^\d+\.\d+'})[0])}else{""}
$MacAddress=if($Net){[string]$Net.MACAddress}else{""}
$SetupDate=if($OS){$OS.InstallDate.ToString("yyyy-MM-dd")}else{""}

$BitLocker="off"; try{if((Get-BitLockerVolume -MountPoint "C:" -EA Stop).ProtectionStatus -eq "On"){$BitLocker="on"}}catch{}
$Firewall="off"; try{$fp=Get-NetFirewallProfile -EA Stop;if(($fp|Where-Object{$_.Enabled}).Count -eq $fp.Count){$Firewall="on"}}catch{}
$Defender="off"; try{if((Get-MpComputerStatus -EA Stop).RealTimeProtectionEnabled){$Defender="on"}}catch{}
$ScreenLock="0"
try{$sl=Get-ItemProperty "HKCU:\Control Panel\Desktop" -Name ScreenSaveActive -EA Stop
    $sp=Get-ItemProperty "HKCU:\Control Panel\Desktop" -Name ScreenSaverIsSecure -EA Stop
    if($sl.ScreenSaveActive -eq "1" -and $sp.ScreenSaverIsSecure -eq "1"){$ScreenLock="1"}}catch{}
$AutoUpdate="1"
try{$au=Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update" -Name AUOptions -EA Stop
    $AutoUpdate=if($au.AUOptions -ge 3){"1"}else{"0"}}catch{}
$RemoteDesktop="off"
try{if((Get-ItemProperty "HKLM:\System\CurrentControlSet\Control\Terminal Server" -Name fDenyTSConnections -EA Stop).fDenyTSConnections -eq 0){$RemoteDesktop="on"}}catch{}

$Compliance=@{bitLocker=$BitLocker;firewall=$Firewall;defender=$Defender;screenLock=$ScreenLock;autoUpdate=$AutoUpdate;remoteDesktop=$RemoteDesktop}

$SoftwareList=[System.Collections.Generic.List[object]]::new(); $Seen=@{}
@("HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
  "HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*",
  "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*") | ForEach-Object {
    try{Get-ItemProperty $_ -EA SilentlyContinue|Where-Object{$_.DisplayName}|ForEach-Object{
        $n=[string]$_.DisplayName.Trim()
        if($n -and -not $Seen[$n]){$Seen[$n]=$true;$SoftwareList.Add([PSCustomObject]@{name=$n;version=if($_.DisplayVersion){[string]$_.DisplayVersion}else{""}})}
    }}catch{}
}
$Software=@($SoftwareList|Sort-Object name|Select-Object -First 200)

$Body=@{apiKey=$API_KEY;hostname=$Hostname;serialNumber=$SerialNumber;model=$Model;type="windows"
    manufacturer=$Manufacturer;cpu=$CpuName;ram=$RamGB;osVersion=$OsVersion
    currentUser=$CurrentUser;ipAddress=$IpAddress;macAddress=$MacAddress
    setupDate=$SetupDate;compliance=$Compliance;software=$Software}|ConvertTo-Json -Depth 5

try{$r=Invoke-RestMethod -Uri $API_URL -Method POST -Body $Body -ContentType "application/json"
    Write-Host "[$(Get-Date)] OrgInventory checkin OK - action: $($r.action)"}
catch{Write-Host "[$(Get-Date)] OrgInventory checkin FAILED - $_"}`;

  return `@echo off
set ORINV_SELF=%~f0
set ORINV_TMP=%TEMP%\\oi%RANDOM%.ps1
powershell -NoProfile -Command "(Get-Content $env:ORINV_SELF)[5..99999] | Set-Content -Encoding UTF8 $env:ORINV_TMP"
powershell -NoProfile -ExecutionPolicy Bypass -File "%ORINV_TMP%" & del "%ORINV_TMP%" 2>nul & exit /b
# OrgInventory Windows Self-Install
$AgentDir="$env:APPDATA\\OrgInventory"; $AgentPath="$AgentDir\\agent.ps1"
if(-not(Test-Path $AgentDir)){New-Item -ItemType Directory -Path $AgentDir|Out-Null}
$AgentContent=@'
${agent}
'@
Set-Content -Path $AgentPath -Value $AgentContent -Encoding UTF8
$AgentArg="-NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "+$AgentPath
$action=New-ScheduledTaskAction -Execute "powershell.exe" -Argument $AgentArg
$trigger=New-ScheduledTaskTrigger -Daily -At "08:00"
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable
Register-ScheduledTask -TaskName "OrgInventoryAgent" -Action $action -Trigger $trigger -Settings $settings -Force|Out-Null
Write-Host ""; Write-Host "OrgInventory installed for $env:USERNAME"; Write-Host "Running first checkin..."
& powershell.exe -ExecutionPolicy Bypass -File $AgentPath
Read-Host "Press Enter to close"`;
}

// ── Download Installer (serves file via secure token — no email attachments) ──
exports.downloadInstaller = functions.https.onRequest(async (req, res) => {
  const { token, platform } = req.query;
  if (!token || !platform) return res.status(400).send('Missing token or platform.');

  const tokenDoc = await db.collection('installerTokens').doc(token).get();
  if (!tokenDoc.exists) return res.status(404).send('Download link is invalid or has already expired.');

  const data = tokenDoc.data();
  if (data.expiresAt.toDate() < new Date()) {
    return res.status(410).send('This download link has expired. Please ask IT to resend the installer email.');
  }

  const content = platform === 'mac'
    ? buildMacInstaller(data.apiKey, data.checkinBase)
    : buildWindowsInstaller(data.apiKey, data.checkinBase);

  const filename = platform === 'mac' ? 'org-inventory-install.command' : 'org-inventory-install.bat';

  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.send(content);
});

// ── Send Installer via Email ──────────────────────────────────────────────────
exports.sendInstaller = functions.https.onRequest(async (req, res) => {
  Object.entries(CORS_HEADERS).forEach(([k, v]) => res.set(k, v));
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { apiKey, personName, personEmail } = req.body;
  if (!apiKey || !personEmail) return res.status(400).json({ error: 'apiKey and personEmail are required' });

  const settingsDoc = await db.collection('settings').doc('config').get();
  if (!settingsDoc.exists || settingsDoc.data().apiKey !== apiKey) {
    return res.status(401).json({ error: 'Invalid API key' });
  }

  const cfg = settingsDoc.data();
  if (!cfg.sendgridKey) return res.status(400).json({ error: 'SendGrid API key not configured in Settings.' });
  if (!cfg.fromEmail)   return res.status(400).json({ error: 'From email not configured in Settings.' });

  const projectId = process.env.GCLOUD_PROJECT;
  const checkinBase = `https://us-central1-${projectId}.cloudfunctions.net`;
  const fnBase = `https://us-central1-${projectId}.cloudfunctions.net`;

  // Create a secure download token valid for 7 days
  const crypto = require('crypto');
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await db.collection('installerTokens').doc(token).set({
    apiKey: cfg.apiKey,
    checkinBase,
    expiresAt: admin.firestore.Timestamp.fromDate(expiresAt),
    createdFor: personEmail,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  const macUrl     = `${fnBase}/downloadInstaller?token=${token}&platform=mac`;
  const windowsUrl = `${fnBase}/downloadInstaller?token=${token}&platform=windows`;

  sgMail.setApiKey(cfg.sendgridKey);

  const firstName = (personName || personEmail).split(' ')[0];

  const html = `
<div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#111;padding:24px">
  <h2 style="color:#4f46e5;margin-top:0">Set up OrgInventory on your device</h2>
  <p>Hi ${firstName},</p>
  <p>Your IT team uses <strong>OrgInventory</strong> to manage company devices. Please install the agent on your computer by clicking the button for your device below.</p>

  <table style="border-collapse:collapse;width:100%;margin:28px 0">
    <tr>
      <td style="padding:8px" align="center">
        <a href="${macUrl}" style="display:inline-block;background:#1d1d1f;color:#fff;text-decoration:none;padding:14px 28px;border-radius:10px;font-size:15px;font-weight:600">
           Download for Mac
        </a>
        <div style="font-size:12px;color:#888;margin-top:8px">Double-click the downloaded file</div>
      </td>
      <td style="padding:8px" align="center">
        <a href="${windowsUrl}" style="display:inline-block;background:#0078d4;color:#fff;text-decoration:none;padding:14px 28px;border-radius:10px;font-size:15px;font-weight:600">
           Download for Windows
        </a>
        <div style="font-size:12px;color:#888;margin-top:8px">Double-click the downloaded file</div>
      </td>
    </tr>
  </table>

  <p style="font-size:13px;color:#64748b">A Terminal or Command Prompt window will open briefly and close automatically. Your device will check in to the inventory every day at 8 AM.</p>
  <p style="font-size:13px;color:#64748b">Download links expire in 7 days. If you need a new link, contact IT.</p>
</div>`;

  try {
    await sgMail.send({
      to: personEmail,
      from: cfg.fromEmail,
      subject: 'Action required: Install OrgInventory on your device',
      html,
    });

    return res.json({ success: true });
  } catch (e) {
    console.error('SendGrid error:', e.response?.body || e.message);
    return res.status(500).json({ error: `Email failed: ${e.message}` });
  }
});
