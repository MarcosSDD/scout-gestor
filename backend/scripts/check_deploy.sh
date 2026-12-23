#!/usr/bin/env sh
set -eu

if [ -z "${DJANGO_SECRET_KEY:-}" ] && [ -z "${DJANGO_SECRET_KEY_FILE:-}" ]; then
    echo "DJANGO_SECRET_KEY or DJANGO_SECRET_KEY_FILE must be set" >&2
    exit 1
fi
: "${DJANGO_ALLOWED_HOSTS:?DJANGO_ALLOWED_HOSTS must be set}"

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

if [ "${DJANGO_DEBUG:-true}" != "false" ]; then
    echo "DJANGO_DEBUG must be false for deployment checks" >&2
    exit 1
fi

python "$SCRIPT_DIR/../manage.py" check --deploy
