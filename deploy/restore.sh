#!/usr/bin/env bash
set -Eeuo pipefail

if (($# < 2 || $# > 3)) || [[ ${1:-} != "--yes" ]]; then
  echo "Uso: $0 --yes BACKUP.postgres.dump [BACKUP.private-media.tar.gz]" >&2
  exit 64
fi

database_file=$(realpath "$2")
media_file=""
if (($# == 3)); then
  media_file=$(realpath "$3")
fi
[[ -r "$database_file" ]] || { echo "Backup PostgreSQL ilegible" >&2; exit 1; }
[[ -z "$media_file" || -r "$media_file" ]] || { echo "Backup de media ilegible" >&2; exit 1; }

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
root_dir=$(cd -- "$script_dir/.." && pwd)
env_file="$root_dir/.env"
release_file="$root_dir/.release.env"
[[ -r "$env_file" && -r "$release_file" ]] || { echo "Faltan .env o .release.env" >&2; exit 1; }

env_value() {
  sed -n "s/^$1=//p" "$env_file" | tail -n 1
}

deploy_env=$(env_value DEPLOY_ENV)
postgres_user=$(env_value POSTGRES_USER)
postgres_db=$(env_value POSTGRES_DB)
[[ "$deploy_env" == "stage" || "$deploy_env" == "production" ]] || { echo "DEPLOY_ENV inválido" >&2; exit 1; }

compose=(docker compose --project-name "scout-gestor-$deploy_env" --env-file "$env_file" --env-file "$release_file" -f "$script_dir/compose.production.yml")
echo "Restaurando $deploy_env. La aplicación quedará temporalmente detenida."
"${compose[@]}" stop frontend backend >/dev/null 2>&1 || true
"${compose[@]}" up -d --wait --wait-timeout 120 db

if ! "${compose[@]}" exec -T db pg_restore --clean --if-exists --no-owner --no-privileges \
  --exit-on-error -U "$postgres_user" -d "$postgres_db" < "$database_file"; then
  echo "Falló la restauración PostgreSQL; la aplicación permanece detenida" >&2
  exit 1
fi

if [[ -n "$media_file" ]]; then
  "${compose[@]}" run -T --rm --no-deps --user 0 -e RUN_AS_ROOT=1 backend \
    sh -c 'find /data/private_media -mindepth 1 -delete && tar -C /data/private_media -xzf - && chown -R 10001:10001 /data/private_media' \
    < "$media_file"
fi

"${compose[@]}" up -d --remove-orphans --wait --wait-timeout 180
echo "Restauración completada. Verifica la aplicación y ejecuta un backup nuevo."
