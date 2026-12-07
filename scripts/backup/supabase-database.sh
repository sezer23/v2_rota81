#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${PGHOST:?Set PGHOST for the backup source}"
: "${PGUSER:?Set PGUSER for the backup source}"
: "${PGPASSWORD:?Set PGPASSWORD for the backup source}"
: "${SUPABASE_CA_CERTIFICATE:?Set SUPABASE_CA_CERTIFICATE to the Supabase CA file}"
: "${BACKUP_CERTIFICATE:?Set BACKUP_CERTIFICATE to the public recovery certificate path}"

if [[ $# -ne 1 || ! -r "$BACKUP_CERTIFICATE" || ! -r "$SUPABASE_CA_CERTIFICATE" ]]; then
  echo 'Usage: supabase-database.sh NEW_OUTPUT_DIRECTORY (with readable CA and recovery certificates)' >&2
  exit 2
fi

for command in supabase docker openssl tar sha256sum awk; do
  command -v "$command" >/dev/null || { echo "Missing command: $command" >&2; exit 2; }
done

certificate="$(cd -- "$(dirname -- "$BACKUP_CERTIFICATE")" && pwd -P)/$(basename -- "$BACKUP_CERTIFICATE")"
ca="$(cd -- "$(dirname -- "$SUPABASE_CA_CERTIFICATE")" && pwd -P)/$(basename -- "$SUPABASE_CA_CERTIFICATE")"
image='public.ecr.aws/supabase/postgres@sha256:1fe65f6411963e7aee04b9bbf4dbec784879cf179e447ca54b040454bb01e6a7'
workspace="$(mktemp -d)"
trap 'rm -rf -- "$workspace"' EXIT
mkdir -- "$1"
output="$(cd -- "$1" && pwd -P)"

database_client() {
  local entrypoint="$1"
  shift
  docker run --rm -i --entrypoint "$entrypoint" \
    --mount "type=bind,source=$ca,target=/run/rota81/supabase-ca.crt,readonly" \
    --env PGHOST --env PGUSER --env PGPASSWORD \
    --env "PGPORT=${PGPORT:-5432}" --env "PGDATABASE=${PGDATABASE:-postgres}" \
    --env PGSSLMODE=verify-full --env PGSSLROOTCERT=/run/rota81/supabase-ca.crt \
    --env PGCONNECT_TIMEOUT=15 "$image" "$@"
}

dump() {
  local filename="$1"
  shift
  # Render the pinned Supabase CLI's dump filters with a dummy URL. Its generated
  # connection exports are removed so only Docker's verified TLS settings apply.
  if ! supabase db dump --remote=postgresql://fixture:fixture@example.invalid/postgres --dry-run "$@" \
    >"$workspace/template.sh" 2>/dev/null ||
    ! awk '
      /^export PG(HOST|PORT|USER|PASSWORD|DATABASE)=/ { removed[$2]++; total++; next }
      { print }
      END { if (total != 5 || length(removed) != 5) exit 1 }
    ' "$workspace/template.sh" >"$workspace/dump.sh"; then
    echo "Could not render the Supabase dump template for $filename." >&2
    exit 1
  fi
  if ! database_client bash -s <"$workspace/dump.sh" >"$workspace/$filename" 2>/dev/null; then
    echo "Verified TLS database dump failed for $filename." >&2
    exit 1
  fi
  if [[ ! -s "$workspace/$filename" ]]; then
    echo "Supabase returned an empty $filename." >&2
    exit 1
  fi
}

dump roles.sql --role-only
dump schema.sql
dump data.sql --data-only --use-copy -x storage.buckets_vectors -x storage.vector_indexes

if ! database_client pg_dump --no-password --schema-only --schema auth --schema storage \
  >"$workspace/auth-storage-reference.sql" 2>/dev/null || [[ ! -s "$workspace/auth-storage-reference.sql" ]]; then
  echo 'Could not capture the Auth and Storage schema reference.' >&2
  exit 1
fi

(
  cd -- "$workspace"
  sha256sum roles.sql schema.sql data.sql auth-storage-reference.sql > SHA256SUMS
  tar -czf database.tar.gz roles.sql schema.sql data.sql auth-storage-reference.sql SHA256SUMS
  openssl cms -encrypt -binary -aes-256-gcm -in database.tar.gz \
    -out database.tar.gz.cms -outform DER "$certificate"
)

cp -- "$workspace/database.tar.gz.cms" "$output/.database.tar.gz.cms.partial"
mv -- "$output/.database.tar.gz.cms.partial" "$output/database.tar.gz.cms"
echo 'Encrypted database archive created.'
