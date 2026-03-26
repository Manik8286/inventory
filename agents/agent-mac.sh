#!/bin/bash
# OrgInventory Mac Agent — collects hardware, compliance, and software info.
API_KEY="oESdApC8eX0A33oBCWu0JF6q6aPj6XOjxuhs2ihNPVfmQu7H"
API_URL="https://us-central1-inventory-saas-5848d.cloudfunctions.net/checkin"

python3 - "$API_KEY" "$API_URL" << 'PYEOF'
import sys, os, json, subprocess, plistlib, urllib.request, ssl
from datetime import datetime

# Use macOS system CA bundle so SSL verification works without extra packages
_ssl_ctx = ssl.create_default_context(cafile='/etc/ssl/cert.pem')

API_KEY, API_URL = sys.argv[1], sys.argv[2]

def run(cmd, default=''):
    try:
        return subprocess.check_output(cmd, shell=True, stderr=subprocess.DEVNULL, timeout=10).decode('utf-8', errors='replace').strip()
    except:
        return default

# ── Hardware ──────────────────────────────────────────────────────────────────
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

# ── Compliance ────────────────────────────────────────────────────────────────
filevault   = "on" if "FileVault is On" in run("fdesetup status") else "off"
fw_raw      = run("defaults read /Library/Preferences/com.apple.alf globalstate", "0")
firewall    = "on" if fw_raw.isdigit() and int(fw_raw) > 0 else "off"
sip         = "enabled" if "enabled" in run("csrutil status") else "disabled"
gatekeeper  = "enabled" if "enabled" in run("spctl --status") else "disabled"
screen_lock = run("defaults read com.apple.screensaver askForPassword", "0")
auto_update = run("defaults read /Library/Preferences/com.apple.SoftwareUpdate AutomaticCheckEnabled", "0")
remote_login = "on" if "On" in run("systemsetup -getremotelogin 2>/dev/null") else "off"

# ── Installed Software ────────────────────────────────────────────────────────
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

# ── Build & Send Payload ──────────────────────────────────────────────────────
payload = {
    'apiKey': API_KEY,
    'hostname': hostname,
    'serialNumber': serial,
    'model': model,
    'type': 'mac',
    'manufacturer': 'Apple',
    'cpu': cpu,
    'ram': ram,
    'osVersion': f'macOS {os_ver}',
    'currentUser': current_user,
    'ipAddress': ip,
    'macAddress': mac_addr,
    'setupDate': setup_date,
    'compliance': {
        'fileVault': filevault,
        'firewall': firewall,
        'sip': sip,
        'gatekeeper': gatekeeper,
        'screenLock': screen_lock,
        'autoUpdate': auto_update,
        'remoteLogin': remote_login,
    },
    'software': apps[:200],
}

ts = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
try:
    req = urllib.request.Request(
        API_URL,
        json.dumps(payload).encode(),
        {'Content-Type': 'application/json'},
        method='POST'
    )
    resp = urllib.request.urlopen(req, context=_ssl_ctx, timeout=30)
    print(f"[{ts}] OrgInventory checkin OK — {resp.read().decode()}")
except Exception as e:
    print(f"[{ts}] OrgInventory checkin FAILED — {e}", file=sys.stderr)

PYEOF
