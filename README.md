# SCOUTS-GESTOR

Sistema de gestión para grupos scouts de Chile. Es un monorepo con Django/DRF en `backend/` y React/Vite en `frontend/`.

## Estructura

```text
backend/    # Django, API, migraciones, media y colección Postman
frontend/   # React, Vite y pruebas de interfaz
docs/       # Backlog activo y archivo de especificaciones históricas
```

La configuración compartida (`docker-compose.yml`, `.env.example` y archivos de herramientas) permanece en la raíz.

## Desarrollo con Docker (recomendado)

Requiere Docker Compose. Crea el entorno local y levanta PostgreSQL, Django y Vite con recarga en caliente:

```bash
test -f .env || cp .env.example .env
docker compose up --build
```

Servicios de desarrollo:

- Frontend Docker: <http://localhost:5173> (Compose fija `--port 5173`; Vite local conserva `4000`).
- Backend/admin: <http://localhost:8007/admin/>
- API health: <http://localhost:8007/api/v1/health/>
- PostgreSQL: `localhost:5432`

El navegador solicita `/api` y `/media` al origen del frontend, y el proxy de Vite los reenvía al servicio `backend`. Compose añade el host exacto `backend` a `DJANGO_ALLOWED_HOSTS` para ese proxy; no habilita comodines ni CORS. Comprobar <http://localhost:5173/api/v1/health/> además del health directo de Django. El Dockerfile prepara `/app` para instalar dependencias y ejecutar Vite como usuario `node`, no root.

El backend ejecuta `migrate` y `seed_catalogos` antes de iniciar. Los datos PostgreSQL y los archivos subidos persisten en los volúmenes `postgres_data` y `media_data`.

Comandos útiles:

```bash
docker compose exec backend python manage.py test
docker compose exec backend python manage.py makemigrations --check
docker compose exec backend python manage.py createsuperuser
docker compose exec frontend npm run test:run
docker compose down
```

No uses `docker compose down -v` salvo que quieras eliminar explícitamente las bases y archivos locales persistidos.

> El Compose incluido es solo para desarrollo local. No usar Vite, `runserver`, credenciales de ejemplo ni PostgreSQL publicado para producción.

## Desarrollo sin Docker

### Backend

Requiere Python 3.13+. Django no carga `.env` automáticamente. Para SQLite local, sin interpretar `.env` como código shell:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
unset POSTGRES_DB
export DJANGO_DEBUG=true
python backend/manage.py migrate
python backend/manage.py seed_catalogos
python backend/manage.py runserver 8007
```

Si `POSTGRES_DB` no está definido, Django usa `backend/db.sqlite3`. Los comandos `migrate` y `seed_catalogos` escriben en la base elegida: confirmar su destino antes de ejecutarlos sobre datos existentes.

Para PostgreSQL, preferir los comandos dentro de Compose o proporcionar las variables `POSTGRES_*` y `DJANGO_*` desde un gestor de entorno seguro (en el host, `POSTGRES_HOST` debe resolver desde el host, no usar ciegamente `db`). Un `.env` válido para Compose no necesariamente es válido para Bash: **no ejecutar `source .env` indiscriminadamente** ni imprimirlo al diagnosticar errores. Las claves sin comillas con metacaracteres pueden fallar y aparecer en el mensaje de Bash. No sobrescribir el archivo existente para resolverlo.

### Frontend

Requiere Node `24.16.0`:

```bash
npm --prefix frontend ci
npm --prefix frontend run dev
```

Vite local usa `http://localhost:4000` con puerto estricto. Fuera de Docker, el proxy apunta a `http://localhost:8007`. Dentro de Compose apunta a `http://backend:8007` y el servidor escucha en `5173` por su argumento de arranque.

## Grupo demo local y RBAC

Solo para SQLite local con `DJANGO_DEBUG=true`:

```bash
unset POSTGRES_DB
export DJANGO_DEBUG=true
python backend/manage.py migrate
python backend/manage.py seed_grupo_demo
```

Para reconstruir los datos demo identificados:

```bash
python backend/manage.py seed_grupo_demo --reset --no-input
```

No se permite ejecutar este comando con PostgreSQL ni con `DEBUG=false`.

## Validación

```bash
python backend/manage.py check
python backend/manage.py test
python backend/manage.py test api.tests
python backend/manage.py makemigrations --check
npm --prefix frontend run test:run
npm --prefix frontend run build
npm --prefix frontend run lint
```

## Diagnóstico de integridad (solo lectura)

Sobre una base existente con su esquema aplicado, el comando emite JSON con conteos y totales, sin nombres, RUT, contactos ni archivos:

```bash
# SQLite local: no cargar .env ni cambiar a PostgreSQL implícitamente.
env -u POSTGRES_DB DJANGO_DEBUG=true .venv/bin/python backend/manage.py audit_domain_integrity

# PostgreSQL del entorno Compose elegido:
docker compose exec backend python manage.py audit_domain_integrity
```

SQLite se abre con `mode=ro` (un archivo ausente no se crea); PostgreSQL usa una transacción independiente de solo lectura. No repara ni da de baja registros. Exit 0 significa que se obtuvo el diagnóstico, no que todos sus conteos sean cero. Las incidencias requieren revisión y saneamiento manual autorizado; no publicar reportes de una base real. El diagnóstico cubre las comprobaciones enumeradas en B00, no certifica todas las reglas del sistema.

## Seguridad y API

- API base: `/api/v1/`; usa JWT exclusivamente.
- La autorización crítica y el RBAC se aplican en Django/DRF; el frontend solo refleja permisos para UX.
- Las respuestas exitosas usan `{success, message, data, meta?}`; los errores usan `{success: false, error: {code, message, details}}`.
- Los archivos privados se descargan por endpoints DRF autorizados; no se publica `MEDIA_ROOT` genéricamente.
- Nunca subir `.env` ni reutilizar valores de desarrollo en entornos compartidos.

## Documentación

- [Backlog consolidado y contratos vigentes](docs/backlog.md): estado de partida, CRUD por perfil, matriz de permisos, prioridades, criterios de aceptación y roadmap.
- [Archivo histórico](docs/archivo/): especificaciones y planes anteriores, preservados para trazabilidad; no son la planificación activa.
