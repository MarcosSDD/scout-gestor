#!/usr/bin/env bash
# Ejecutar en el VPS desde /opt/scout-gestor/<stage|production>/deploy.
set -Eeuo pipefail

if (($# != 2)); then
  echo "Uso: $0 BACKEND_IMAGE@sha256:... FRONTEND_IMAGE@sha256:..." >&2
  exit 64
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
root_dir=$(cd -- "$script_dir/.." && pwd)
env_file="$root_dir/.env"
release_file="$root_dir/.release.env"
previous_release_file="$root_dir/.release.previous.env"

[[ -r "$env_file" ]] || { echo "Falta $env_file" >&2; exit 1; }

env_value() {
  sed -n "s/^$1=//p" "$env_file" | tail -n 1
}

missing=()
for name in DEPLOY_ENV CADDY_PROXY_NETWORK FRONTEND_ORIGIN API_ORIGIN POSTGRES_DB POSTGRES_USER \
  DJANGO_SECRET_KEY_FILE POSTGRES_PASSWORD_FILE EMAIL_HOST_PASSWORD_FILE DJANGO_ALLOWED_HOSTS \
  DJANGO_CORS_ALLOWED_ORIGINS DJANGO_CSRF_TRUSTED_ORIGINS INVITATION_CONFIRMATION_URL \
  PASSWORD_RESET_URL DEFAULT_FROM_EMAIL EMAIL_HOST EMAIL_PORT EMAIL_HOST_USER EMAIL_USE_TLS EMAIL_USE_SSL; do
  [[ -n "$(env_value "$name")" ]] || missing+=("$name")
done
if ((${#missing[@]})); then
  printf 'Faltan variables en %s: %s\n' "$env_file" "${missing[*]}" >&2
  exit 1
fi

deploy_env=$(env_value DEPLOY_ENV)
[[ "$deploy_env" == "stage" || "$deploy_env" == "production" ]] || {
  echo "DEPLOY_ENV debe ser stage o production" >&2
  exit 1
}

backend_image=$1
frontend_image=$2
image_regex='^docker\.io/[a-z0-9._-]+/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$'
[[ "$backend_image" =~ $image_regex ]] || { echo "Digest backend inválido" >&2; exit 1; }
[[ "$frontend_image" =~ $image_regex ]] || { echo "Digest frontend inválido" >&2; exit 1; }

python3 - "$(env_value FRONTEND_ORIGIN)" "$(env_value API_ORIGIN)" \
  "$(env_value INVITATION_CONFIRMATION_URL)" "$(env_value PASSWORD_RESET_URL)" <<'PY'
import sys
import ipaddress
from urllib.parse import urlsplit

frontend, api, invitation, reset = sys.argv[1:]

def origin(value):
    parsed = urlsplit(value)
    hostname = parsed.hostname or ""
    try:
        address = ipaddress.ip_address(hostname)
    except ValueError:
        address = None
    return (
        parsed.scheme == "https"
        and bool(hostname)
        and parsed.path in ("", "/")
        and not parsed.query
        and not parsed.fragment
        and parsed.username is None
        and parsed.password is None
        and hostname != "localhost"
        and not hostname.endswith(".localhost")
        and not (
            address is not None
            and (address.is_loopback or address.is_private or address.is_unspecified)
        )
    )

if not origin(frontend) or not origin(api):
    raise SystemExit("FRONTEND_ORIGIN y API_ORIGIN deben ser orígenes HTTPS públicos")
if invitation != frontend.rstrip("/") + "/confirm/":
    raise SystemExit("INVITATION_CONFIRMATION_URL debe terminar en /confirm/")
if reset != frontend.rstrip("/") + "/reset-password":
    raise SystemExit("PASSWORD_RESET_URL debe terminar en /reset-password")
PY

tls=$(env_value EMAIL_USE_TLS)
ssl=$(env_value EMAIL_USE_SSL)
case "$tls:$ssl" in
  true:false|True:False|1:0|false:true|False:True|0:1) ;;
  *) echo "Debe habilitarse exactamente uno de EMAIL_USE_TLS y EMAIL_USE_SSL" >&2; exit 1 ;;
esac

for variable in DJANGO_SECRET_KEY_FILE POSTGRES_PASSWORD_FILE EMAIL_HOST_PASSWORD_FILE; do
  secret=$(env_value "$variable")
  [[ "$secret" = /* && -r "$secret" ]] || { echo "$variable no apunta a un archivo absoluto legible" >&2; exit 1; }
  [[ "$(stat -c '%U:%G' "$secret")" == "$(id -un):$(id -gn)" ]] || {
    echo "El secreto de $variable debe pertenecer al usuario de despliegue" >&2
    exit 1
  }
  mode=$((8#$(stat -c '%a' "$secret")))
  (( (mode & 0077) == 0 )) || { echo "El secreto de $variable permite acceso a grupo/otros" >&2; exit 1; }
done

proxy_network=$(env_value CADDY_PROXY_NETWORK)
docker network inspect "$proxy_network" >/dev/null 2>&1 || {
  echo "No existe la red externa de Caddy: $proxy_network" >&2
  exit 1
}

compose=(docker compose --project-name "scout-gestor-$deploy_env" --env-file "$env_file" --env-file "$release_file" -f "$script_dir/compose.production.yml")
switched=false

rollback_on_error() {
  status=$?
  if ((status == 0)); then
    return
  fi
  echo "El despliegue falló (estado $status)." >&2
  if [[ -s "$previous_release_file" ]]; then
    cp "$previous_release_file" "$release_file"
    if [[ "$switched" == true ]]; then
      echo "Restaurando las imágenes anteriores; las migraciones de base de datos no se revierten automáticamente." >&2
      "${compose[@]}" up -d --remove-orphans --wait --wait-timeout 120 || true
    fi
  fi
  exit "$status"
}

(
  flock -n 9 || { echo "Ya hay un despliegue en curso" >&2; exit 75; }
  trap rollback_on_error ERR
  umask 077

  if [[ -s "$release_file" ]]; then
    cp "$release_file" "$previous_release_file"
  else
    rm -f "$previous_release_file"
  fi
  cat > "$release_file" <<EOF
BACKEND_IMAGE=$backend_image
FRONTEND_IMAGE=$frontend_image
EOF

  "${compose[@]}" config --quiet
  "${compose[@]}" pull
  "${compose[@]}" up -d --wait --wait-timeout 120 db

  "$script_dir/backup.sh" pre-deploy

  # Los volúmenes Docker nacen como root; el backend corre con UID/GID 10001.
  "${compose[@]}" run --rm --no-deps --user 0 -e RUN_AS_ROOT=1 backend \
    sh -c 'mkdir -p /data/private_media /data/staticfiles && chown -R 10001:10001 /data/private_media /data/staticfiles'

  "${compose[@]}" run --rm backend python manage.py check --deploy
  "${compose[@]}" run --rm backend python manage.py migrate --plan

  # Evita que una versión anterior atienda tráfico mientras cambia el esquema.
  "${compose[@]}" stop backend frontend >/dev/null 2>&1 || true
  switched=true
  "${compose[@]}" run --rm backend python manage.py migrate --noinput
  "${compose[@]}" run --rm backend python manage.py seed_catalogos
  "${compose[@]}" run --rm backend python manage.py collectstatic --noinput
  "${compose[@]}" up -d --remove-orphans --wait --wait-timeout 180

  curl --fail --silent --show-error --retry 5 --retry-delay 3 \
    "$(env_value FRONTEND_ORIGIN)/healthz" >/dev/null
  curl --fail --silent --show-error --retry 5 --retry-delay 3 \
    "$(env_value API_ORIGIN)/api/v1/health/ready/" >/dev/null

  trap - ERR
  echo "Despliegue $deploy_env completado con imágenes inmutables."
) 9>"$root_dir/.deploy.lock"
