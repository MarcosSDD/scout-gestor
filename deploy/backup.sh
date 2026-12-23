#!/usr/bin/env bash
set -Eeuo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
root_dir=$(cd -- "$script_dir/.." && pwd)
env_file="$root_dir/.env"
release_file="$root_dir/.release.env"
backup_dir="$root_dir/backups"
prefix=${1:-manual}

[[ "$prefix" =~ ^[a-z0-9-]+$ ]] || { echo "Prefijo de backup inválido" >&2; exit 64; }
[[ -r "$env_file" && -r "$release_file" ]] || { echo "Faltan .env o .release.env" >&2; exit 1; }

env_value() {
  sed -n "s/^$1=//p" "$env_file" | tail -n 1
}

deploy_env=$(env_value DEPLOY_ENV)
postgres_user=$(env_value POSTGRES_USER)
postgres_db=$(env_value POSTGRES_DB)
retention=$(env_value BACKUP_RETENTION_DAYS)
retention=${retention:-30}
[[ "$deploy_env" == "stage" || "$deploy_env" == "production" ]] || { echo "DEPLOY_ENV inválido" >&2; exit 1; }
[[ "$retention" =~ ^[0-9]+$ ]] || { echo "BACKUP_RETENTION_DAYS debe ser entero" >&2; exit 1; }

compose=(docker compose --project-name "scout-gestor-$deploy_env" --env-file "$env_file" --env-file "$release_file" -f "$script_dir/compose.production.yml")
"${compose[@]}" up -d --wait --wait-timeout 120 db >/dev/null

umask 077
mkdir -p "$backup_dir"
timestamp=$(date -u +%Y%m%dT%H%M%SZ)
database_file="$backup_dir/$prefix-$timestamp.postgres.dump"
media_file="$backup_dir/$prefix-$timestamp.private-media.tar.gz"

if ! "${compose[@]}" exec -T db pg_dump -Fc -U "$postgres_user" "$postgres_db" > "$database_file.tmp"; then
  rm -f "$database_file.tmp"
  echo "Falló el backup PostgreSQL" >&2
  exit 1
fi
mv "$database_file.tmp" "$database_file"

if ! "${compose[@]}" run -T --rm --no-deps backend \
  tar -C /data/private_media -czf - . > "$media_file.tmp"; then
  rm -f "$media_file.tmp"
  echo "Falló el backup de archivos privados" >&2
  exit 1
fi
mv "$media_file.tmp" "$media_file"

find "$backup_dir" -type f \( -name '*.postgres.dump' -o -name '*.private-media.tar.gz' \) \
  -mtime "+$retention" -delete

echo "Backup creado: $database_file"
echo "Backup creado: $media_file"
