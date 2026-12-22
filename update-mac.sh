#!/bin/bash
# Brings the installed MSX dashboard extension up to the published version. Runs daily from the launch agent made by install-mac.sh.
# Nothing is changed unless the published file list carries a valid signature and every file matches its hash.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin LC_ALL=C

SOURCE="${1:-https://raw.githubusercontent.com/AkramMSFT/MSX-GBB-Dashboard-Extension/main}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
LOG="$ROOT/update.log"
PUBLIC_KEY='-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAuedDREzquR7UM/Z6Ad8s
637nEyqauVykc72FKKC0ce1BzrSV6p2d1m0d1ZytdIgfsPUX+XVI5WZHv/mU3kIm
jfnSfwgns4Iazw8LNdMdfYxoykSf1Ksv0a8v9g9LDiDgHdMu7TyigZ5n0fuylPe9
v9t74yhv135tTZWSeIA2ygm/5YAU8VjPevyTZscr82DcDsTr5oWUnkZkRSo1T8WY
bkxR2Tm11+qFRN20i0k/hQS7ZYCMoHNNRCHAIxW0hMBVmVEJwNHfJe7S4ILYURPi
zf9oZa2QWaI2voVWibC+YyoawI8T5nE4IEwVPNC8hdQrUYbBNPX/9oSVFawYhdp9
ISHNHeqBhRX7LZQAid07Y5LVo4gonuFpb2BrEub3NHieb8Cunrd8uw4cIYmTl+E9
xIgdsKCMBkxAlX5H4DtXNTfAGcIpx3ZRyuynQ/nmBbvaHgidfu1zKJM2F+C9J/z2
7SK+zvJvIBqUVe/bfirWKab78xZMgPYL8+cfgr5PVKalAgMBAAE=
-----END PUBLIC KEY-----'

log() {
  local kept=''
  if [ -f "$LOG" ]; then kept="$(tail -n 99 "$LOG")"; fi
  printf '%s\n' ${kept:+"$kept"} "$(date '+%Y-%m-%d %H:%M')  $1" > "$LOG"
  echo "$1"
}
fail() { log "Not updated: $1"; exit 1; }
value() { plutil -extract "$2" raw -o - "$1" 2>/dev/null; }
download() { curl --fail --silent --show-error --location --max-time 60 --output "$2" "$SOURCE/$1" 2>/dev/null || fail "$1 could not be downloaded."; }

is_newer() {
  local IFS=. i
  local -a a b
  read -r -a a <<< "$1"
  read -r -a b <<< "$2"
  for i in 0 1 2 3; do
    if (( 10#${a[$i]:-0} != 10#${b[$i]:-0} )); then (( 10#${a[$i]:-0} > 10#${b[$i]:-0} )); return; fi
  done
  return 1
}

# Downloads the files of one list in latest.json and checks each against its signed hash.
fetch_list() {
  local key="$1" allowed="$2" count i path hash
  count="$(value "$STAGE/latest.json" "$key")" || fail "The published list has no $key entry."
  for (( i = 0; i < count; i++ )); do
    path="$(value "$STAGE/latest.json" "$key.$i.path")"
    hash="$(value "$STAGE/latest.json" "$key.$i.sha256")"
    if [ "$path" = 'Update.ps1' ]; then continue; fi
    if ! [[ "$path" =~ $allowed ]]; then fail "Unexpected file name in the list: $path"; fi
    download "$path" "$STAGE/$path"
    if [ "$(shasum -a 256 "$STAGE/$path" | cut -d ' ' -f 1)" != "$hash" ]; then
      fail "$path does not match the signed list. GitHub may still be publishing the new version; it is tried again at the next run."
    fi
  done
}

main() {
  STAGE="$(mktemp -d "${TMPDIR:-/tmp}/msx-dashboard.XXXXXX")"
  trap 'rm -rf "$STAGE"' EXIT
  mkdir "$STAGE/extension"

  download latest.json "$STAGE/latest.json"
  download latest.json.sig "$STAGE/latest.json.sig"
  printf '%s\n' "$PUBLIC_KEY" > "$STAGE/key.pem"
  openssl base64 -d -A -in <(tr -d '\r\n' < "$STAGE/latest.json.sig") -out "$STAGE/signature" 2>/dev/null || fail 'The signature cannot be read.'
  openssl dgst -sha256 -verify "$STAGE/key.pem" -signature "$STAGE/signature" "$STAGE/latest.json" > /dev/null 2>&1 || fail 'The published file list is not signed by the author.'

  local installed latest name
  installed="$(value "$ROOT/extension/manifest.json" version)" || fail 'The installed version cannot be read.'
  latest="$(value "$STAGE/latest.json" version)"
  if ! [[ "$latest" =~ ^[0-9]+(\.[0-9]+){1,3}$ ]]; then fail 'The published version cannot be read.'; fi
  if ! is_newer "$latest" "$installed"; then log "Version $installed is the latest."; return; fi

  fetch_list files '^extension/[A-Za-z0-9][A-Za-z0-9._-]*$'
  fetch_list mac '^update-mac\.sh$'
  if [ "$(value "$STAGE/extension/manifest.json" version)" != "$latest" ]; then fail "The extension is not version $latest."; fi

  for name in "$ROOT/extension/"*; do
    name="$(basename "$name")"
    if [ "$name" != helper.json ] && [ ! -e "$STAGE/extension/$name" ]; then rm -f "$ROOT/extension/$name"; fi
  done
  # The manifest goes last: the extension restarts itself when it sees a newer version there.
  for name in "$STAGE/extension/"*; do
    if [ "$(basename "$name")" != manifest.json ]; then mv -f "$name" "$ROOT/extension/"; fi
  done
  if [ -f "$STAGE/update-mac.sh" ]; then mv -f "$STAGE/update-mac.sh" "$ROOT/update-mac.sh"; fi
  mv -f "$STAGE/extension/manifest.json" "$ROOT/extension/"
  log "Updated from $installed to $latest. It is used the next time the dashboard opens."
}
main
exit 0
