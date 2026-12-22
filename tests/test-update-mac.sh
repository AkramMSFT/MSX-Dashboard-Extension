#!/bin/bash
# Tests the published file list and the Mac updater, using a temporary folder (left in place) and temporary signing keys.
set -uo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
failed=0
n=0

check() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected '$3', got '$2'"; failed=$((failed + 1)); fi; }
version() { plutil -extract version raw -o - "$1/extension/manifest.json"; }
set_version() { sed -i '' "s/\"version\": \"[^\"]*\"/\"version\": \"$2\"/" "$1/extension/manifest.json"; }
installed() { # version, updater: sets DIR
  n=$((n + 1)); DIR="$WORK/installed $n"
  mkdir -p "$DIR/extension"
  cp "$REPO/extension/"* "$DIR/extension/"
  set_version "$DIR" "$1"
  echo '{}' > "$DIR/extension/helper.json"
  echo '//' > "$DIR/extension/old-file.js"
  cp "$2" "$DIR/update-mac.sh"
}
update() { /bin/bash "$DIR/update-mac.sh" "file://$1" > "$WORK/out.txt" 2>&1; echo "$? $(version "$DIR")"; }
entry() { printf '{"path":"%s","sha256":"%s"}' "$1" "$(shasum -a 256 "$FEED/$1" 2>/dev/null | cut -d ' ' -f 1)"; }
write_list() { # version, extra path
  local list="$(entry Update.ps1)" f
  for f in "$FEED/extension/"*; do list="$list,$(entry "extension/$(basename "$f")")"; done
  if [ -n "${2:-}" ]; then list="$list,$(entry "$2")"; fi
  printf '{"version":"%s","files":[%s],"mac":[%s]}' "$1" "$list" "$(entry update-mac.sh)" > "$FEED/latest.json"
  openssl dgst -sha256 -sign "$WORK/test.key" "$FEED/latest.json" | openssl base64 -A > "$FEED/latest.json.sig"
}

current="$(version "$REPO")"
installed 0.1 "$REPO/update-mac.sh"
check 'published files install over an old version' "$(update "$REPO")" "0 $current"
check 'helper marker kept' "$(ls "$DIR/extension/helper.json" 2>/dev/null)" "$DIR/extension/helper.json"
check 'unlisted files gone' "$(ls "$DIR/extension/old-file.js" 2>/dev/null)" ''
check 'installed files are identical' "$(diff -r -x helper.json "$REPO/extension" "$DIR/extension")" ''
check 'updater runs again after replacing itself' "$(update "$REPO")" "0 $current"

openssl genrsa -out "$WORK/test.key" 2048 2>/dev/null
openssl rsa -in "$WORK/test.key" -pubout -out "$WORK/test.pem" 2>/dev/null
awk -v pem="$WORK/test.pem" '/BEGIN PUBLIC KEY/ { printf "PUBLIC_KEY=\047"; while ((getline line < pem) > 0) text = text (text ? "\n" : "") line; print text "\047"; skip = 1 } !skip { print } /END PUBLIC KEY/ { skip = 0 }' "$REPO/update-mac.sh" > "$WORK/update-mac.sh"
FEED="$WORK/feed"
mkdir -p "$FEED/extension"
cp "$REPO/extension/"* "$FEED/extension/"
cp "$REPO/Update.ps1" "$WORK/update-mac.sh" "$FEED/"
set_version "$FEED" 99.10
write_list 99.10

installed 1.0 "$REPO/update-mac.sh"
check 'a list signed with another key is refused' "$(update "$FEED")" '1 1.0'
installed 99.9 "$WORK/update-mac.sh"
check 'a newer signed version installs (99.10 over 99.9)' "$(update "$FEED")" '0 99.10'
installed 100.0 "$WORK/update-mac.sh"
check 'an older version is never installed' "$(update "$FEED")" '0 100.0'
installed 1.0 "$WORK/update-mac.sh"
check 'no connection leaves the installed version' "$(update "$WORK/missing")" '1 1.0'
echo '//changed' >> "$FEED/extension/background.js"
check 'a changed file is refused' "$(update "$FEED")" '1 1.0'
write_list 99.10 ../outside.txt
check 'a path outside the folder is refused' "$(update "$FEED")" '1 1.0'
check 'nothing was changed by refused updates' "$(ls "$DIR/extension/old-file.js")" "$DIR/extension/old-file.js"

echo "Test folder: $WORK"
if [ "$failed" -gt 0 ]; then echo "$failed failed"; exit 1; fi
echo 'All tests passed.'
