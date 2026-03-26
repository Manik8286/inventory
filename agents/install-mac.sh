#!/bin/bash
# OrgInventory Mac Agent Installer
# Usage: sudo bash install-mac.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENT_DEST="/usr/local/bin/org-inventory-agent.sh"
PLIST_PATH="/Library/LaunchDaemons/com.orginventory.agent.plist"
LOG_FILE="/var/log/org-inventory-agent.log"

if [ "$EUID" -ne 0 ]; then
  echo "Error: Please run as root: sudo bash install-mac.sh"
  exit 1
fi

echo "Installing OrgInventory Agent..."

# Copy agent script
cp "$SCRIPT_DIR/agent-mac.sh" "$AGENT_DEST"
chmod 755 "$AGENT_DEST"

# Create LaunchDaemon — runs daily at 8 AM and at load
cat > "$PLIST_PATH" << PLIST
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
PLIST

chmod 644 "$PLIST_PATH"

# Load daemon (unload first if already loaded)
launchctl unload "$PLIST_PATH" 2>/dev/null || true
launchctl load -w "$PLIST_PATH"

echo ""
echo "OrgInventory Agent installed successfully!"
echo "  Script : $AGENT_DEST"
echo "  Log    : $LOG_FILE"
echo "  Schedule: Daily at 8:00 AM (also ran now)"
echo ""
echo "To uninstall:"
echo "  sudo launchctl unload $PLIST_PATH"
echo "  sudo rm $PLIST_PATH $AGENT_DEST"
