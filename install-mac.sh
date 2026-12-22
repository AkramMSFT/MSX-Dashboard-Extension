#!/bin/bash
# Installs the MSX dashboard extension files for the current Mac user and a daily launch agent that keeps them up to date.
# Usage: bash install-mac.sh [--uninstall]
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin

HERE="$(cd "$(dirname "$0")" && pwd)"
FOLDER="$HOME/MSX-Dashboard-Extension"
LABEL='com.github.akrammsft.msx-dashboard'
AGENT="$HOME/Library/LaunchAgents/$LABEL.plist"

if [ "$(uname)" != Darwin ]; then echo 'This installer is for macOS. On Windows, use Install.cmd.'; exit 1; fi
if [ "$(id -u)" = 0 ]; then echo 'Run this without sudo.'; exit 1; fi

if [ "${1:-}" = --uninstall ]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$AGENT" "$FOLDER/update-mac.sh" "$FOLDER/update.log"
  rm -rf "$FOLDER/extension"
  rmdir "$FOLDER" 2>/dev/null || true
  echo 'The files and the update task are removed. Also remove MSX dashboard on the extensions page of each browser.'
  exit 0
fi

if [ "$HERE" = "$FOLDER" ]; then echo "Move the extracted folder somewhere other than $FOLDER, then run the installer again."; exit 1; fi
mkdir -p "$FOLDER/extension" "$HOME/Library/LaunchAgents"
cp -f "$HERE/extension/"* "$FOLDER/extension/"
cp -f "$HERE/update-mac.sh" "$FOLDER/update-mac.sh"
echo '{"helper":true}' > "$FOLDER/extension/helper.json"
xattr -dr com.apple.quarantine "$FOLDER" 2>/dev/null || true

echo 'Checking for the latest version...'
checked=yes
/bin/bash "$FOLDER/update-mac.sh" || checked=no

plutil -create xml1 "$AGENT"
plutil -insert Label -string "$LABEL" "$AGENT"
plutil -insert ProgramArguments -json '["/bin/bash"]' "$AGENT"
plutil -insert ProgramArguments.1 -string "$FOLDER/update-mac.sh" "$AGENT"
plutil -insert RunAtLoad -bool true "$AGENT"
plutil -insert StartCalendarInterval -json '{"Hour":10,"Minute":0}' "$AGENT"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
automatic=yes
if ! launchctl bootstrap "gui/$(id -u)" "$AGENT"; then
  automatic=no
  rm -f "$FOLDER/extension/helper.json" "$AGENT"
fi
printf '%s' "$FOLDER/extension" | pbcopy 2>/dev/null || true

echo
echo "Installed in $FOLDER"
if [ "$automatic" = no ]; then echo 'macOS did not allow the daily update task, so updates are not automatic. The dashboard says when there is a new version.'
elif [ "$checked" = no ]; then echo 'The update check did not work just now. It runs again every day; see update.log in that folder.'; fi
cat <<EOF

Finish in each browser you use for MSX (once):
  1. Open edge://extensions in Edge, or chrome://extensions in Chrome.
  2. If an older MSX dashboard is listed, remove it. Your account lists are kept.
  3. Turn on Developer mode, and leave it on.
  4. Click Load unpacked. Press Command+Shift+G, paste (the folder is on your clipboard), press Return and click Select:
     $FOLDER/extension
  5. Pin MSX dashboard from the puzzle-piece icon in the toolbar, and click it.
EOF
