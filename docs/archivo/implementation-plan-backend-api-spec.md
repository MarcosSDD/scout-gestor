# Plan de Implementacion Backend + API

> **Archivo histórico (2026-10-30).** Documento conservado como referencia; puede incluir propuestas o estados superados. La fuente activa de contratos, decisiones y trabajo pendiente es [../backlog.md](../backlog.md).

Este plan toma como base `project-spec.md` y el estado actual del repositorio (Django con modelado/admin de etapa inicial).

El alcance posterior a Entrega 10 se define en `post-entrega-10-implementation-plan-spec.md`.

## Objetivo inicial
- Habilitar autenticacion de usuarios para backend/API.
- Exponer endpoints de consulta prioritarios.
- Implementar en incrementos cortos con validacion por etapa.

## Etapa 0 - Base tecnica y hardening inicial (implementada)
- Agregar dependencias para API y auth (`djangorestframework`, `djangorestframework-simplejwt`).
- Configurar `INSTALLED_APPS`, ajustes DRF y versionado `/api/v1/`.
- Crear estructura API por dominio (serializers, views, permissions, urls).
- Definir formato consistente de respuestas y errores.
- Agregar entorno Docker de desarrollo con servicio Django y PostgreSQL.
- Verificar: `python backend/manage.py migrate` y endpoint health.

## Etapa 1 - Autenticacion API (prioridad alta, implementada)
- Implementar login para usuarios internos (admin ASI, responsable grupo, responsable unidad).
- Endpoints minimos:
  - `POST /api/v1/auth/token/`
  - `POST /api/v1/auth/token/refresh/`
  - `GET /api/v1/auth/me/`
  - `POST /api/v1/auth/logout/` (si se habilita revocacion/blacklist)
- Tests de auth: acceso valido/invalido, refresh y rutas protegidas.

## Etapa 2 - API de catalogos (lectura, implementada)
- Exponer:
  - `GET /api/v1/catalogos/zonas/`
  - `GET /api/v1/catalogos/distritos/?zona_id=...`
  - `GET /api/v1/catalogos/ramas/`
- Agregar filtros, busqueda y paginacion base.
- Tests de filtros y respuesta.

## Etapa 3 - API de grupos scout (implementada)
- CRUD de grupos:
  - `GET/POST /api/v1/grupos/`
  - `GET/PATCH /api/v1/grupos/{id}/`
- Endpoint critico:
  - `POST /api/v1/grupos/{id}/calcular-minimo/`
- Incluir validaciones de zona/distrito y campos de logo (URL o ruta servidor).
- Tests de CRUD + RN-02.

## Etapa 4 - API de personas y validaciones (implementada)
- Exponer CRUD base para personas, adultos, beneficiarios y apoderados.
- Endpoint critico:
  - `POST /api/v1/personas/validar-rut/`
- Soportar foto opcional en `Persona` mediante archivo subido al backend (`multipart/form-data`).
- Validar fotos de persona: JPG/PNG/WebP y maximo 2 MB.
- Separar progresion scout de `Beneficiario` a registros periodicos:
  - catalogo `AreaDesarrollo` con Corporalidad, Creatividad, Caracter, Afectividad, Sociabilidad y Espiritualidad.
  - `RegistroProgresionScout` con beneficiario, fecha, tipo, texto y una o mas areas.
  - tipos: `INICIO_CICLO`, `DURANTE_CICLO`, `FINAL_CICLO`.
  - endpoints: `GET /api/v1/personas/areas-desarrollo/` y CRUD base en `/api/v1/personas/progresiones/`.
- Validar certificado vigente para adultos y reglas de relacion apoderado-beneficiario.
- Reglas de negocio implementadas en modelo/API:
  - `Adulto` debe ser mayor o igual a 18 anos.
  - Un `Beneficiario` no puede registrarse como adulto con rol de dirigencia (`GUIA`, `DIRIGENTE`, `RESP_GRUPO`).
  - Si `Adulto.rol_principal = APODERADO`, se crea automaticamente el perfil `Apoderado`.
  - `Apoderado` debe ser mayor o igual a 18 anos.
- Tests de flujo de alta completo.

## Etapa 5 - API de unidades y estructura (implementada)
- CRUD de unidades/subgrupos.
- Endpoint de estructura:
  - `GET /api/v1/grupos/{id}/estructura/`
- Aplicar reglas de composicion y alertas etarias.
- Tests jerarquicos y reglas RN-04/RN-05.

## Etapa 6 - Dashboard y KPIs (implementada)
- Endpoint:
  - `GET /api/v1/dashboard/grupo/{id}/`
- KPIs minimos:
  - total miembros,
  - % adultos con formacion,
  - % beneficiarios con apoderado activo.
- Alertas operativas:
  - cumpleanos de beneficiarios y adultos activos del grupo en los proximos 7 dias.
  - ordenar por dias restantes, apellidos y nombres.
- Tests de calculo con fixtures y alertas de cumpleanos.

## Etapa 7 - Permisos por objeto y seguridad (implementada)
- Implementar una capa RBAC simple antes de `django-guardian`, compatible con migracion futura.
- Definir alcance por usuario:
  - `is_superuser`/`is_staff`: acceso total.
  - Responsable de grupo: solo su `GrupoScout` via `ConsejoGrupo`.
  - Responsable/dirigente de unidad: solo su `Unidad` via `AdultoUnidadRol`.
  - Apoderado: solo su persona/apoderado y beneficiarios relacionados via `ApoderadoBeneficiario`.
- Decisiones de permisos para implementacion:
  - Responsable de grupo puede crear/editar todos los datos de su grupo.
  - Adulto de unidad con rol `RESPONSABLE` o `ASISTENTE` puede editar beneficiarios/progresiones de su unidad.
  - Adulto de unidad con rol `COLABORADOR` solo tiene lectura de su unidad.
  - Apoderado puede editar solo sus datos personales y ver solo datos de beneficiarios relacionados.
  - Dashboard de grupo visible para adultos de unidad del grupo.
- Crear permisos DRF por objeto:
  - `CanAccessGrupo`.
  - `CanAccessUnidad`.
  - `CanAccessPersona`.
- Centralizar helpers de alcance en una capa reusable (ej. `api/v1/access.py`) para que luego pueda delegar en `django-guardian` sin reescribir views.
- Filtrar `get_queryset()` segun usuario; no basta con `has_object_permission` porque las listas no deben exponer objetos fuera del alcance.
- Aplicar alcance en endpoints de grupos/estructura/dashboard, personas, adultos, beneficiarios, apoderados, unidades, roles adultos, subgrupos y miembros de subgrupo.
- En `GET /api/v1/grupos/{id}/estructura/`, staff/superuser y responsable de grupo reciben todas las unidades; adultos de unidad reciben solo las asignadas mediante `AdultoUnidadRol`, sin PII de unidades ajenas.
- Restringir acceso a datos sensibles (certificados/archivos).
- Los serializers de listados de personas minimizan PII y no exponen rutas de certificados; los certificados tampoco se sirven desde `/media/` durante desarrollo.
- Tests de autorizacion y denegacion:
  - usuario A no ve ni modifica datos del grupo/unidad de usuario B.
  - staff si accede.
  - apoderado no puede ver personas no relacionadas.

## Etapa 8 - Auditoria y trazabilidad (implementada como Entrega 9A)
- Integrar `django-simple-history` para Persona, Adulto, Beneficiario, Apoderado, relacion apoderado-beneficiario, progresion, unidad, roles adultos, subgrupos y miembros de subgrupo.
- Configurar `HistoryRequestMiddleware` para atribuir `history_user` a las escrituras autenticadas.
- Registrar cambios M2M de `RegistroProgresionScout.areas`.
- Definir eventos auditables de cambios de estado, progresion, asignacion de roles y estructura; no exponer aun una UI/API de historial.
- Mantener la descarga de archivos como evento de seguridad separado del historial de cambios; su persistencia queda para una etapa posterior.
- Tests de registro historico, actor, cambios M2M y denegacion de actores fuera de alcance.

## Etapa 9 - Hardening de despliegue y abuso de API (implementada como Entrega 10)
- La autenticacion activa de API es JWT; OAuth2 no tiene rutas montadas ni autenticacion DRF habilitada.
- Cuando `DJANGO_DEBUG=false`, exigir `DJANGO_SECRET_KEY` y `DJANGO_ALLOWED_HOSTS` por variables de entorno.
- Configurar HTTPS, cookies seguras, HSTS, encabezados defensivos, CORS/CSRF opt-in y una imagen Docker no-root con Gunicorn.
- Limitar login, refresh y mutaciones de archivos mediante throttles DRF; probar respuestas `429` reales.
- Mantener `docker-compose.yml` exclusivamente para desarrollo y validar despliegue con `scripts/check_deploy.sh` y variables productivas.

## Orden sugerido por sprint
- Sprint 1: Etapa 0 + Etapa 1
- Sprint 2: Etapa 2 + Etapa 3
- Sprint 3: Etapa 4 + Etapa 5
- Sprint 4: Etapa 6 + Etapa 7 + Etapa 8

## Checklist de cierre por etapa
- Migraciones limpias y aplicadas.
- Tests unitarios/integracion en verde.
- Endpoints documentados (OpenAPI/Swagger).
- Validaciones de negocio cubiertas en tests.
- Prueba manual de flujos con perfiles de usuario reales.

## Estado actual (resumen)
- Etapas 0-8 implementadas en backend/API; la Etapa 8 se completo como Entrega 9A antes de habilitar formularios de escritura. Como soporte de fichas de Entrega 9B, los detalles de Persona, Adulto, Beneficiario, Apoderado y Unidad incluyen capacidades `meta.permissions` calculadas en backend y flags seguros de disponibilidad de archivos, sin exponer rutas de storage.
- Etapa 7 implementada con RBAC simple y sin bypass legacy para usuarios autenticados sin `Persona`.
- Docker de desarrollo implementado con `backend/Dockerfile`, `frontend/Dockerfile` y `docker-compose.yml`; `backend` corre en host `8007`, `frontend` en `5173`, PostgreSQL en host `5432`, y `backend` ejecuta `migrate` + `seed_catalogos` antes de iniciar.
- En personas/adultos/apoderados, las reglas de mayoria de edad y auto-creacion de apoderado ya estan cubiertas por tests de modelo y API.
- `Persona.foto` esta implementado como `ImageField` opcional con upload backend, validacion JPG/PNG/WebP y maximo 2 MB.
- `Beneficiario.progresion_scout` fue reemplazado por registros historicos en `RegistroProgresionScout`.
- Dashboard de grupo esta implementado con KPIs minimos y alertas de cumpleanos en los proximos 7 dias.
- Coleccion Postman actualizada con dashboard y upload de foto de persona por `multipart/form-data`.
- Frontend React/Vite existe en `frontend/` y esta implementado hasta Entrega 10: login, sesion, `/me`, logout, restauracion con refresh rotado, interceptor `401`, `AppShell` con RBAC visual, dashboard, grupos/estructura, formularios, accesibilidad y estados de error normalizados.
- Entrega 9 se ejecuto en cuatro cortes: 9A hardening de mutaciones, archivos privados y auditoria; 9B infraestructura de formularios y detalles; 9C personas/fotos/certificados/progresiones; 9D unidades/subgrupos/asignaciones. Entrega 10 completo accesibilidad, contratos frontend, configuracion productiva y throttling.

## Como levantar el proyecto completo en desarrollo

Backend local:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
set -a && source .env && set +a
python backend/manage.py migrate
python backend/manage.py seed_catalogos
python backend/manage.py runserver 8007
```

Backend con Docker:

```bash
docker compose up --build
```

Frontend local (`Node 24.16.0`):

```bash
cd frontend
npm install
npm run dev
```

El frontend usa proxy de Vite para `/api` y `/media` hacia `http://localhost:8007`.

## Hardening final de despliegue (RBAC)
- 1) Inventario de usuarios:
  - listar usuarios autenticables sin `Persona` y clasificar si son operativos o tecnicos.
- 2) Vinculacion obligatoria:
  - asociar `Persona.usuario` en usuarios operativos antes de pasar a produccion.
- 3) Excepciones explicitas:
  - mantener solo `is_staff`/`is_superuser` sin `Persona` cuando sea necesario.
- 4) Validacion previa al release:
  - correr `python3 manage.py test api.tests` y `python3 manage.py test`.
- 5) Verificacion post-deploy:
  - usuario autenticado sin `Persona` no ve listas de dominio y recibe denegacion en detalle/dashboard.
