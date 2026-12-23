#!/bin/sh
set -eu

# Docker Compose implementa los secretos locales como bind mounts y conserva el
# modo 600 del host. Se copian como root al almacenamiento efímero del contenedor y se bajan
# privilegios antes de ejecutar Django/Gunicorn.
if [ "${RUN_AS_ROOT:-0}" = "1" ]; then
    exec "$@"
fi

install -d -m 700 -o app -g app /run/app-secrets

copy_secret() {
    variable=$1
    filename=$2
    source_file="/run/secrets/$filename"
    target_file="/run/app-secrets/$filename"
    if [ -f "$source_file" ]; then
        install -m 400 -o app -g app "$source_file" "$target_file"
        eval "export ${variable}_FILE=\$target_file"
    fi
}

copy_secret DJANGO_SECRET_KEY django_secret_key
copy_secret POSTGRES_PASSWORD postgres_password
copy_secret EMAIL_HOST_PASSWORD smtp_password

exec gosu app "$@"
