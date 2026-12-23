# Despliegue de SCOUTS-GESTOR en welemu.org

Esta carpeta despliega el proyecto real del repositorio: **Django 5.2/DRF +
React/Vite + PostgreSQL**, mediante Docker Compose, Docker Hub privado, Caddy,
Cloudflare y GitHub Actions.

El VPS es compartido. Estas instrucciones **no reemplazan** Caddy ni los sitios
de `fronterax.cl`: agregan dos redes y cinco sitios de Welemu.

## Arquitectura y dominios

| Entorno | Frontend y API relativa | API directa |
|---|---|---|
| Producción | `https://welemu.org` | `https://api.welemu.org` |
| Demo (`stage`) | `https://demo.welemu.org` | `https://api-demo.welemu.org` |

`https://www.welemu.org` redirige permanentemente a `https://welemu.org`.
En los dominios frontend, Caddy envía `/api/*` y `/admin/*` a Django y el resto
al frontend. `/static/*` se sirve desde Nginx para el admin. Los archivos
privados de `media` nunca se publican como una ruta genérica: se descargan solo
por endpoints DRF autorizados.

Cada entorno tiene su propia base, red privada, volúmenes, secretos, backups y
red externa hacia Caddy. PostgreSQL y Gunicorn no publican puertos del host.

## 1. Cloudflare

1. Crear registros `A` (o `AAAA` cuando corresponda) hacia el VPS para:
   `welemu.org`, `www`, `api`, `demo` y `api-demo`.
2. Configurar **SSL/TLS → Full (strict)**. Nunca usar Flexible.
3. Mantener fuera de caché `/api/*`, `/admin/*`, respuestas autenticadas y
   descargas privadas. Los assets con hash del frontend sí pueden cachearse.
4. No activar HSTS para todos los subdominios ni preload hasta comprobar que
   todos los subdominios presentes y futuros funcionan permanentemente por HTTPS.

## 2. Preparación única del VPS compartido

Instalar Docker Engine, el plugin Compose, `curl`, `rsync`, `flock`, `gzip` y
Python 3. El usuario de despliegue debe ser dedicado, usar una clave SSH propia y
pertenecer al grupo que administra Docker. Ese acceso equivale a privilegios de
root; desactivar login SSH por contraseña y limitar la clave.

Crear redes separadas y los directorios persistentes:

```bash
docker network create welemu_stage_proxy
docker network create welemu_production_proxy

sudo install -d -m 750 -o deploy -g deploy /opt/scout-gestor/stage
sudo install -d -m 750 -o deploy -g deploy /opt/scout-gestor/production
sudo install -d -m 700 -o deploy -g deploy /opt/scout-gestor/stage/secrets
sudo install -d -m 700 -o deploy -g deploy /opt/scout-gestor/production/secrets
```

Reemplazar `deploy` por el usuario real.

### Conectar el Caddy existente

Agregar ambas redes al servicio Caddy, conservando las redes que ya utiliza:

```yaml
services:
  caddy:
    networks:
      - fronterax_proxy
      - welemu_stage_proxy
      - welemu_production_proxy

networks:
  fronterax_proxy:
    external: true
  welemu_stage_proxy:
    external: true
  welemu_production_proxy:
    external: true
```

Agregar —no sustituir— los bloques de [`Caddyfile.example`](Caddyfile.example)
al Caddyfile activo. Validar y recargar usando el Compose del proxy:

```bash
docker compose exec caddy caddy validate --config /etc/caddy/Caddyfile
docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile
```

Caddy debe seguir siendo el único stack que publica `80` y `443`. El firewall
del VPS debe permitir únicamente SSH y esos dos puertos públicos.

## 3. Variables y secretos del VPS

GitHub Actions sincroniza solamente el contenido versionado de `deploy/`. El
`.env`, `.release.env`, secretos, backups y volúmenes se mantienen en el VPS.

Después de la primera sincronización, crear cada configuración:

```bash
cp /opt/scout-gestor/stage/deploy/.env.stage.example /opt/scout-gestor/stage/.env
cp /opt/scout-gestor/production/deploy/.env.production.example /opt/scout-gestor/production/.env
chmod 600 /opt/scout-gestor/stage/.env /opt/scout-gestor/production/.env
```

Editar los dos archivos y reemplazar SMTP y cualquier placeholder. No ejecutar
`source .env`: son archivos de configuración de Compose, no scripts shell.

### Variables principales

| Variable | Demo | Producción |
|---|---|---|
| `DEPLOY_ENV` | `stage` | `production` |
| `CADDY_PROXY_NETWORK` | `welemu_stage_proxy` | `welemu_production_proxy` |
| `FRONTEND_ORIGIN` | `https://demo.welemu.org` | `https://welemu.org` |
| `API_ORIGIN` | `https://api-demo.welemu.org` | `https://api.welemu.org` |
| `POSTGRES_DB` | `scout_gestor_stage` | `scout_gestor_production` |
| `POSTGRES_USER` | `scout_stage` | `scout_production` |
| `DJANGO_ALLOWED_HOSTS` | `demo.welemu.org,api-demo.welemu.org` | `welemu.org,api.welemu.org` |
| `DJANGO_CORS_ALLOWED_ORIGINS` | `https://demo.welemu.org` | `https://welemu.org` |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | ambos orígenes de demo | ambos orígenes productivos |
| `INVITATION_CONFIRMATION_URL` | `https://demo.welemu.org/confirm/` | `https://welemu.org/confirm/` |
| `PASSWORD_RESET_URL` | `https://demo.welemu.org/reset-password` | `https://welemu.org/reset-password` |

`EMAIL_USE_TLS` y `EMAIL_USE_SSL` son mutuamente excluyentes. Debe estar activo
exactamente uno. Configurar `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER` y un
`DEFAULT_FROM_EMAIL` autorizado por el proveedor SMTP.

### Crear secretos

Crear valores distintos para demo y producción:

```bash
openssl rand -base64 64 > /opt/scout-gestor/stage/secrets/django_secret_key
openssl rand -base64 32 > /opt/scout-gestor/stage/secrets/postgres_password
printf '%s' 'CONTRASENA_SMTP_REAL' > /opt/scout-gestor/stage/secrets/smtp_password
chmod 600 /opt/scout-gestor/stage/secrets/*
```

Repetir bajo `/opt/scout-gestor/production/secrets/` con valores nuevos. Los
archivos deben pertenecer al usuario de despliegue y no ser legibles por grupo u
otros; `deploy.sh` lo comprueba sin imprimir su contenido.

Autenticar el VPS en Docker Hub una vez con un token **solo lectura** sobre las
dos imágenes privadas:

```bash
docker login docker.io
```

Rotar `postgres_password` en un clúster existente también exige ejecutar
`ALTER ROLE` dentro de PostgreSQL; reemplazar el archivo por sí solo rompe la
conexión. Rotar la clave Django invalida tokens firmados existentes. Después de
rotar SMTP o Django, volver a desplegar o recrear el backend.

## 4. GitHub Actions

Los workflows están en:

- `.github/workflows/pipeline-stage.yml`: push a `dev` → valida, publica y
  despliega demo.
- `.github/workflows/pipeline-prod.yml`: pull request a `main` → solo valida;
  push/merge a `main` → publica y despliega producción.

### Secrets del repositorio

| Nombre | Uso |
|---|---|
| `DOCKERHUB_USERNAME` | Usuario que publica imágenes |
| `DOCKERHUB_TOKEN` | Token de mínimo privilegio con push sobre ambos repositorios |

### Variables del repositorio

Los valores no llevan el prefijo `docker.io/`:

| Nombre | Ejemplo |
|---|---|
| `BACKEND_IMAGE_REPOSITORY` | `mi-organizacion/scout-gestor-backend` |
| `FRONTEND_IMAGE_REPOSITORY` | `mi-organizacion/scout-gestor-frontend` |

### Environments

Crear GitHub Environments llamados exactamente `stage` y `production`.

Secrets en **cada** Environment:

| Nombre | Contenido |
|---|---|
| `SSH_HOST` | IP o hostname del VPS |
| `SSH_USER` | Usuario dedicado de despliegue |
| `SSH_PRIVATE_KEY` | Clave privada dedicada, sin reutilizar una clave personal |
| `SSH_KNOWN_HOSTS` | Línea verificada de `known_hosts`; no obtenerla a ciegas dentro del workflow |

Variables en cada Environment:

| Nombre | `stage` | `production` |
|---|---|---|
| `DEPLOY_PATH` | `/opt/scout-gestor/stage` | `/opt/scout-gestor/production` |
| `SSH_PORT` | puerto SSH real, normalmente `22` | puerto SSH real |

Exigir aprobación manual de revisores para `production`, no para `stage`.
Proteger `main`: prohibir pushes directos y requerir los checks **Backend tests**
y **Frontend tests** de Production pipeline.

Los secretos de aplicación, base de datos y SMTP no se almacenan en GitHub.

## 5. Comportamiento de un despliegue

Actions construye imágenes separadas para backend y frontend, las publica y
entrega al VPS referencias inmutables `docker.io/...@sha256:...`. `deploy.sh`:

1. valida variables, URLs, secretos, red y digests;
2. bloquea despliegues concurrentes del mismo entorno;
3. descarga las imágenes y arranca PostgreSQL;
4. crea backups consistentes de PostgreSQL y archivos privados;
5. ejecuta `check --deploy`, plan de migraciones, migraciones, `seed_catalogos`
   idempotente y `collectstatic`;
6. espera healthchecks del backend, base y frontend;
7. comprueba HTTPS por los dominios públicos.

No ejecuta `down -v`, no borra volúmenes y no publica PostgreSQL. Si falla la
activación, intenta restaurar las imágenes anteriores. **Las migraciones no se
revierten automáticamente**; cada migración debe ser compatible con rollback de
aplicación o contar con un procedimiento específico.

Tras el primer despliegue, crear el administrador de forma interactiva:

```bash
cd /opt/scout-gestor/production
docker compose --project-name scout-gestor-production \
  --env-file .env --env-file .release.env \
  -f deploy/compose.production.yml exec backend python manage.py createsuperuser
```

## 6. Backups, restauración y rollback

Backup manual del entorno actual:

```bash
/opt/scout-gestor/production/deploy/backup.sh manual
```

Genera en `backups/` un dump PostgreSQL custom y un archivo comprimido de media
privada, ambos con permisos restrictivos. `BACKUP_RETENTION_DAYS` elimina solo
copias locales antiguas creadas por estos scripts.

Copiar ambos archivos periódicamente a almacenamiento externo cifrado. Una
copia en el mismo VPS **no es recuperación ante desastres**. Probar la
restauración periódicamente en un entorno aislado.

Restaurar explícitamente base y media:

```bash
/opt/scout-gestor/production/deploy/restore.sh --yes \
  /ruta/backup.postgres.dump \
  /ruta/backup.private-media.tar.gz
```

La restauración detiene frontend/backend y reemplaza los datos. Usar una imagen
compatible con el esquema restaurado y ejecutar luego el despliegue requerido.
Para volver solo a código anterior, ejecutar `deploy.sh` con los dos digests
anteriores; esto no restaura ni revierte la base.

## 7. Verificación operativa

Después de cada alta inicial o cambio de infraestructura verificar:

```bash
curl -I https://welemu.org
curl -I https://www.welemu.org
curl -fsS https://api.welemu.org/api/v1/health/ready/
curl -I https://demo.welemu.org
curl -fsS https://api-demo.welemu.org/api/v1/health/ready/
```

Además:

- iniciar sesión, renovar JWT y cerrar sesión;
- probar invitación y recuperación de contraseña por correo;
- abrir `/admin/` y confirmar que carga CSS;
- cargar y descargar un archivo privado con autorización, y confirmar `403/404`
  sin permiso;
- recrear backend/frontend y comprobar persistencia de PostgreSQL y media;
- revisar `docker compose ps`, healthchecks y logs sin tokens ni datos personales;
- restaurar una copia en un entorno aislado.

Para diagnóstico en producción:

```bash
cd /opt/scout-gestor/production
docker compose --project-name scout-gestor-production \
  --env-file .env --env-file .release.env \
  -f deploy/compose.production.yml ps
docker compose --project-name scout-gestor-production \
  --env-file .env --env-file .release.env \
  -f deploy/compose.production.yml logs --tail=200 backend
```

Nunca pegar `.env`, secretos, tokens, RUT ni payloads privados en tickets o
logs compartidos.

## 8. Límites antes de usar datos reales

La infraestructura no resuelve por sí sola políticas de privacidad. El backlog
mantiene pendiente la aprobación de retención/supresión y controles asociados,
especialmente para datos personales, archivos y fichas médicas. No considerar
este despliegue como autorización para operar esos datos reales hasta cerrar los
gates funcionales, legales y operativos correspondientes.
