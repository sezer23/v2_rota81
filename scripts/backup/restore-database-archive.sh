#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# -ne 4 ]]; then
  echo 'Usage: restore-database-archive.sh ENCRYPTED_ARCHIVE PUBLIC_CERTIFICATE PRIVATE_KEY NEW_OUTPUT_DIRECTORY' >&2
  exit 2
fi

workspace="$(mktemp -d)"
trap 'rm -rf -- "$workspace"' EXIT
openssl cms -decrypt -binary -inform DER -in "$1" -recip "$2" -inkey "$3" -out "$workspace/database.tar.gz"

files=(roles.sql schema.sql data.sql auth-storage-reference.sql)
(
  cd -- "$workspace"
  for file in "${files[@]}" SHA256SUMS; do
    tar -xOzf database.tar.gz -- "$file" > "$file"
    [[ -s "$file" ]]
  done
  # Git Bash and Linux can use different mode markers for identical bytes.
  marker='s/^([[:xdigit:]]{64} )\*/\1 /'
  sed -E "$marker" SHA256SUMS > EXPECTED-SHA256SUMS
  sha256sum --binary "${files[@]}" | sed -E "$marker" > VERIFIED-SHA256SUMS
  cmp EXPECTED-SHA256SUMS VERIFIED-SHA256SUMS
)

mkdir -- "$4"
for file in "${files[@]}" SHA256SUMS; do
  cp -- "$workspace/$file" "$4/$file"
done
echo 'Archive decrypted and all database files verified.'
