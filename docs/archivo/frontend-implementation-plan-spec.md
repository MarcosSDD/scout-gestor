# Plan de Implementacion Frontend (Vite + React + TypeScript)

> **Archivo histórico (2026-10-30).** Documento conservado como referencia; puede incluir propuestas o estados superados. La fuente activa de contratos, decisiones y trabajo pendiente es [../backlog.md](../backlog.md).

Este plan organiza el inicio del frontend en entregas pequenas, revisables y alineadas al backend Django/DRF ya implementado.

Las Entregas 11 a 19 se detallan en `post-entrega-10-implementation-plan-spec.md`.

## Estado actual

- Entregas 0 a 10 implementadas en `frontend/`.
- Stack activo: React 19, Vite 8, TypeScript 6, React Router 7, Axios, TanStack Query, React Toastify y Vitest con `jsdom`.
- Node requerido: `24.16.0` (`.node-version`, `frontend/.node-version`, `frontend/package.json`). `jsdom@29` puede fallar con Node 22 antiguo (`ERR_REQUIRE_ESM`).
- Scripts frontend no envuelven `mise exec`; el runtime Node 24 se gestiona localmente.
- Validacion actual: `npm run test:run`, `npm run build`, `npm run lint` desde `frontend/`.

## Stack y librerias propuestas

- `react`, `react-dom`, `typescript`, `vite`
- `react-router-dom`
- `axios`
- `@tanstack/react-query`
- `zod`
- `react-hook-form` y `@hookform/resolvers` (planificados para Entrega 9B)
- `@headlessui/react`
- `@heroicons/react`
- `react-toastify`
- `apexcharts` (evaluar solo cuando una visualizacion grafica real lo justifique)

## Principios de implementacion

- Empezar por autenticacion y sesion antes de vistas de negocio.
- Mantener backend en `backend/` y frontend en `frontend/`.
- Usar proxy de Vite a Django para desarrollo local.
- Tratar permisos frontend como UX; la seguridad real la impone el backend RBAC.
- Implementar entregas pequenas con criterio de aceptacion por etapa.

## Estructura inicial sugerida

```text
frontend/
  package.json
  vite.config.ts
  .env.example
  src/
    app/
    api/
    auth/
    pages/
    components/
    features/
    utils/
```

## Entregas por pasos

### Entrega 0 - Scaffold Frontend (implementada)

- Crear `frontend/` con Vite + React + TypeScript.
- Configurar proxy en `vite.config.ts`:
  - `/api -> http://localhost:8007`
- Crear `.env.example`:
  - `VITE_API_BASE_URL=/api/v1`
- Crear estructura base de carpetas.

Criterio de aceptacion:
- Frontend levanta en `localhost:5173`.
- Build local compila sin errores.

### Entrega 1 - Cliente API y contrato base (implementada)

- Configurar `axios` en `src/api/httpClient.ts`.
- Crear tipos base de respuestas:
  - `ApiSuccess<T>`
  - `ApiError`
  - `PaginatedMeta`
- Configurar `@tanstack/react-query` provider global.
- Manejo centralizado de errores de API.

Criterio de aceptacion:
- Se consume `GET /api/v1/health/` desde frontend con respuesta tipada.

### Entrega 2 - Login MVP (implementada)

- Crear `LoginPage`.
- Consumir `POST /api/v1/auth/token/`.
- Guardar `access` en memoria.
- Guardar `refresh` temporalmente en `sessionStorage`.
- Mostrar errores backend con `react-toastify`.

Criterio de aceptacion:
- Login exitoso con usuario real.
- Error visible en credenciales invalidas.

Implementado:
- `LoginPage` y `LoginForm` en `frontend/src/features/auth/`.
- `POST /api/v1/auth/token/` mediante `frontend/src/api/authApi.ts`.
- `access` en memoria y `refresh` en `sessionStorage`.
- Errores visibles en formulario y toast.
- Layout inspirado en `sitio/login.html`, con imagen scout en `frontend/public/images/login-bg.jpg` y logo en `frontend/public/images/scout.png`.

### Entrega 3 - Sesion, /me y logout (implementada)

- Implementar `AuthProvider` y `useAuth`.
- Consumir `GET /api/v1/auth/me/` al iniciar sesion.
- Implementar `POST /api/v1/auth/logout/`.
- Limpiar estado local siempre al cerrar sesion.

Criterio de aceptacion:
- Flujo completo login -> sesion activa -> logout.
- Sesion se restaura correctamente al recargar si hay refresh vigente.

Implementado:
- `AuthProvider`, `AuthContext`, `useAuth` y `RequireAuth` en `frontend/src/features/auth/`.
- Bootstrap de sesion: lee `refresh` desde `sessionStorage`, llama `/auth/token/refresh/`, reemplaza refresh rotado y luego carga usuario desde `/auth/me/`.
- Logout llama `/auth/logout/` con el refresh vigente cuando existe y limpia estado local siempre, incluso si el backend falla.
- Ruta protegida `/app` con `AppShell`; `/sesion-iniciada` redirige a `/app`.
- `AppShell` inicial en `frontend/src/app-shell/`: header, sidebar, main content, right panel, mobile search y footer mobile.

### Entrega 4 - Refresh y rutas protegidas (implementada)

- Interceptor para `401` con refresh automatico.
- Evitar refresh concurrente multiple.
- Implementar `ProtectedRoute`.
- Crear paginas `Forbidden` y `NotFound`.

Nota de alcance:
- La proteccion basica de ruta ya existe con `RequireAuth`; Entrega 4 debe enfocarse en interceptor `401 -> refresh -> retry once`, control de refresh concurrente y paginas `Forbidden`/`NotFound`.

Criterio de aceptacion:
- Access expirado intenta refresh y reintenta request.
- Si refresh falla, redirecciona a login y limpia sesion.

Implementado:
- Interceptor Axios en `frontend/src/api/authInterceptor.ts` para `401 -> refresh -> retry once`.
- Control de refresh concurrente con una promesa compartida para evitar multiples refresh simultaneos.
- Refresh fallido limpia tokens locales y header `Authorization`.
- `RequireAuth` mantiene la proteccion de `/app` y exporta alias `ProtectedRoute`.
- Paginas `ForbiddenPage` (`/403`) y `NotFoundPage` (`*`) en `frontend/src/features/errors/`.
- Tests de interceptor, rutas protegidas, `403` y `404` agregados.

### Entrega 5 - Layout autenticado y RBAC visual (implementada)

- Crear layout principal (header/sidebar/contenido).
- Mostrar menu segun datos de `/auth/me`:
  - `is_staff`
  - `is_superuser`
  - `responsable_grupo_ids`
  - `unidad_roles`
  - `is_apoderado`

Criterio de aceptacion:
- Usuarios con distintos roles ven navegacion distinta.
- Acciones sin permiso muestran UX de denegacion.

Nota de alcance:
- `AppShell` visual ya existe como base. Entrega 5 debe conectar navegacion/acciones a RBAC visual usando datos de `/auth/me`, sin tratarlo como seguridad real.

Implementado:
- RBAC visual centralizado en `frontend/src/features/auth/rbac.ts` usando datos de `/auth/me`.
- Modelo unico de navegacion en `frontend/src/app-shell/navigation.ts` para sidebar, header, nav mobile y panel derecho.
- Rutas placeholder protegidas: `/app/grupos`, `/app/personas`, `/app/unidades`, `/app/formacion` y `/app/perfil`.
- Placeholders con textos visibles de “proximamente”, sin referencias a numeros de entrega.
- Acceso directo a rutas ocultas por RBAC visual muestra UX `403`; el backend sigue siendo autoridad real.
- Tests de helpers RBAC, shell, menus responsivos y rutas protegidas agregados.

### Entrega 6 - Dashboard inicial (implementada)

- Consumir `GET /api/v1/dashboard/grupo/{id}/`.
- Mostrar KPIs y alertas de cumpleanos.
- Integrar `apexcharts` si se decide visualizacion grafica.

Criterio de aceptacion:
- Dashboard carga para usuarios con alcance permitido.
- Errores `403/404` manejados correctamente.

Implementado:
- `/app` renderiza `DashboardPage` y reemplaza el placeholder inicial.
- El frontend consume primero `GET /api/v1/grupos/` y toma automaticamente el primer grupo accesible como dashboard inicial.
- Si hay mas de un grupo accesible, muestra selector para cambiar de grupo sin obligar seleccion previa.
- Consume `GET /api/v1/dashboard/grupo/{id}/` mediante React Query.
- Muestra KPIs iniciales: miembros, beneficiarios, adultos, formacion de adultos y beneficiarios con apoderado activo.
- Muestra alertas de cumpleanos de la semana y empty state cuando no existen alertas.
- Maneja estados de carga, sin grupos accesibles, error general, `permission_denied` y `not_found`.
- No se incorpora `apexcharts` todavia; la visualizacion inicial usa cards y barras de progreso CSS.
- Tests de API, dashboard y rutas actualizados.

### Entrega 7 - Grupos y estructura (implementada)

- Lista de grupos accesibles.
- Detalle de grupo.
- Vista de estructura:
  - ramas
  - unidades
  - subgrupos
  - miembros
  - alertas etarias RN-05

Criterio de aceptacion:
- No se muestran grupos fuera de alcance RBAC.

Implementado:
- `/app/grupos` consume la lista backend filtrada por alcance, con busqueda, estado de vigencia y paginacion.
- `/app/grupos/:grupoId` concentra ficha y estructura visible, con detalle y arbol nativo accesible de ramas, unidades, subgrupos, miembros, equipo adulto y alertas RN-05.
- `frontend/src/api/gruposApi.ts` tipa lista, detalle y estructura; React Query maneja estados de carga/error y no reintenta errores normalizados `401`, `403` o `404`.
- Grupos se muestra visualmente a adultos de unidad, pero el backend conserva la autorizacion real.
- Staff/superuser y responsables ven estructura completa; adultos de unidad ven solo sus unidades asignadas.
- Tests de API, listado, detalle, RBAC visual y rutas agregados.

### Entrega 8 - Personas y unidades (lectura, implementada)

- Listados con filtros y paginacion:
  - personas
  - adultos
  - beneficiarios
  - apoderados
  - unidades

Criterio de aceptacion:
- Filtros funcionales y estados de carga/error consistentes.

Implementado:
- Subrutas de personas: `/app/personas`, `/app/personas/adultos`, `/app/personas/beneficiarios` y `/app/personas/apoderados`; unidades en `/app/unidades`.
- Listados paginados de solo lectura, con filtros server-side, URL compartible, carga, vacio, error y reintento consistentes.
- Contratos frontend tipados para personas y unidades; los listados solo muestran PII minima.
- Backend corrige alcance acumulativo de usuarios hibridos, oculta co-apoderados a apoderados puros y elimina rutas de certificados de respuestas de lectura.
- Tests de API y vistas de listados agregados.

### Entrega 9 - Formularios, detalles, archivos y trazabilidad (implementada)

La Entrega 9 se ejecuta como una iniciativa unica dividida en cortes revisables 9A a 9D. Las Entregas 0 a 8 permanecen implementadas. Los cortes 9A, 9B, 9C y 9D estan implementados.

Decisiones de alcance:

- El apoderado puede editar solo sus datos personales; no accede a progresiones.
- Solo staff/superuser y responsables del grupo correspondiente pueden descargar certificados de inhabilidades.
- Las altas compuestas de `Persona + Beneficiario/Adulto/Apoderado` se postergan hasta definir endpoints transaccionales.
- No se incluyen eliminaciones generales, drag-and-drop, UI de historial, formacion ni `django-guardian`.
- Los permisos visuales siguen siendo UX; Django/DRF valida siempre el objeto actual y cualquier destino solicitado.

#### Entrega 9A - Seguridad, contratos y auditoria backend (implementada)

- Corregir validacion y RBAC de todas las mutaciones existentes antes de exponerlas en UI:
  - `PATCH` debe ejecutar `full_clean()` tambien en beneficiarios.
  - Validar objeto actual y FK de destino en beneficiarios, progresiones, unidades, subgrupos, miembros de subgrupo y asignaciones adultas.
  - Mantener inmutables las relaciones estructurales cuando no exista un flujo transaccional explicito.
- Reemplazar los serializers universales de detalle por contratos que minimicen PII segun actor.
- Eliminar el servido publico de fotos y crear entrega autenticada por persona autorizada.
- Implementar certificado como archivo PDF real: validacion de extension, MIME, firma, tamano y vigencia; almacenamiento privado y descarga autenticada como adjunto.
- Integrar `django-simple-history` con atribucion de `history_user` para Persona, Adulto, Beneficiario, Apoderado, relacion apoderado-beneficiario, progresion, unidad, rol adulto-unidad, subgrupo y miembro de subgrupo.
- Registrar cambios M2M de las areas de progresion; no exponer historial en frontend todavia.

Criterio de aceptacion 9A:

- Ninguna mutacion puede mover datos a un grupo/unidad no autorizado mediante IDs manipulados.
- Fotos y certificados no son accesibles por `/media/` ni URL publica.
- Los detalles y archivos respetan alcance RBAC y PII minima.
- Los cambios criticos registran usuario, fecha y tipo de cambio en historial.

Implementado:

- Se bloquearon cambios `PATCH` de relaciones estructurales sin flujo transaccional y se restauro `full_clean()` en actualizaciones de beneficiarios.
- Los detalles minimizan PII por actor; apoderados no reciben progresiones.
- Fotos y certificados se entregan solo mediante endpoints autenticados y autorizados, sin rutas publicas de storage.
- Certificados aceptan PDF real validado con limite de 5 MB; fotos verifican contenido, dimensiones y limite de 2 MB.
- Se integro `django-simple-history`, incluyendo usuario autenticado y M2M de areas de progresion.
- La suite backend de cierre de 9A tiene 91 pruebas en verde y no hay migraciones pendientes.

#### Entrega 9B - Base de formularios y detalles individuales (implementada)

- Agregar `react-hook-form` y `@hookform/resolvers`; reutilizar Zod 4 ya instalado.
- Crear componentes compartidos de campo, selector, checkbox, archivo, acciones y resumen de errores.
- Convertir `{ error: { details } }` de DRF en errores de campo y `non_field_errors` mediante `setError`.
- Crear APIs tipadas, claves React Query, hooks de detalle y mutaciones para las entidades cubiertas.
- Incorporar fichas individuales y rutas de edicion para Persona, Adulto, Beneficiario, Apoderado y Unidad.
- Mostrar acciones desde capacidades RBAC visuales, pero tratar `401`, `403` y `404` como respuestas autoritativas del backend.
- Aplicar accesibilidad: labels visibles, `aria-invalid`, resumen `role="alert"`, foco al primer error, prevencion de doble envio y confirmacion de salida con cambios.

Criterio de aceptacion 9B:

- Los detalles se cargan por endpoints especificos, no desde payloads de lista.
- Formularios comparten validacion, errores backend y estados de envio accesibles.
- La experiencia es usable en movil y desktop, sin importar CSS/JS legacy de `sitio/`.

Implementado:

- Se agregaron `react-hook-form` y `@hookform/resolvers`, con primitives reutilizables de campo, selector, checkbox, archivo, acciones, resumen y mapeo seguro de errores DRF.
- Los errores de servidor se aplican solo sobre una lista permitida de campos; los errores globales, anidados o desconocidos se muestran en el resumen sin convertirse en paths de formulario.
- Se corrigio la sincronizacion de sesion expirada: un refresh fallido limpia tokens, usuario y cache React Query, y `RequireAuth` redirige a login.
- Se agregaron fichas de Persona, Adulto, Beneficiario, Apoderado y Unidad, con APIs y React Query de detalle tipados para PII opcional segun actor.
- `/app/perfil` ahora carga la Persona asociada a `persona_id` desde `/auth/me`; no reutiliza datos de listas ni JWT.
- Los listados incorporan enlaces accesibles a fichas individuales y las rutas invalidas, `403` y `404` tienen estados diferenciados.
- Los detalles consumen `meta.permissions` calculado por backend; es UX y no reemplaza la autorizacion DRF.
- La foto privada se carga como blob autenticado y revocable, sin `/media/`, URL de storage, cache React Query ni UI de certificado.
- Se eliminaron placeholders obsoletos de perfil/sesion y no se introdujeron nombres de codigo ligados a entregas.
- La suite de cierre tiene 85 pruebas frontend en verde, junto con build y lint.

#### Entrega 9C - Personas, fotos, certificados y progresiones (implementada)

- Editar Persona existente con esquema Zod y `PATCH` JSON o `multipart/form-data` segun incluya foto.
- Validar foto en cliente (JPG/PNG/WebP, maximo 2 MB), mostrar preview local y permitir reemplazar la seleccion antes de guardar.
- No implementar eliminacion de foto persistida sin contrato backend explicito.
- Renovar certificado de Adulto existente y permitir su descarga solo a staff/superuser o responsable autorizado.
- Restringir la edicion de campos de comite de Apoderado a staff/responsable; el apoderado actualiza contacto mediante su Persona.
- Editar Beneficiario existente con validacion de rama, unidad, composicion y relaciones de subgrupo.
- Crear y editar progresiones desde la ficha de beneficiario: fecha no futura, tipo, texto obligatorio y una o mas areas de desarrollo.
- Denegar lectura y escritura de progresiones a apoderados y colaboradores.

Criterio de aceptacion 9C:

- Las personas autorizadas actualizan sus datos sin exponer archivos ni PII fuera de alcance.
- Una foto o certificado invalido recibe error local claro y validacion definitiva del backend.
- Responsables y asistentes de unidad gestionan progresiones solo dentro de sus unidades autorizadas.

Implementado:

- Persona se actualiza con JSON o `multipart/form-data`; foto tiene preview local, validacion cliente de formato/tamano y validacion definitiva backend. No existe baja de foto persistida.
- El apoderado solo puede actualizar direccion, telefono, correo y foto de su propia Persona; la API rechaza los campos de identidad y estado fuera de su alcance.
- Beneficiario separa el cambio de fecha de ingreso de la reasignacion explicita de rama/unidad. Esta ultima valida origen, destino, composicion, alcance RBAC y no permite dejar membresias o liderazgos de subgrupo inconsistentes.
- El certificado se renueva por un endpoint multipart dedicado que solo acepta documento PDF y fecha de vigencia; staff/superuser y responsables autorizados pueden renovarlo, y la descarga continua como adjunto privado autenticado.
- Las progresiones permiten listar, crear y editar con tipo, texto, fecha no futura y una o mas areas. No hay eliminacion; apoderados y colaboradores no reciben acceso.
- Los formularios usan schemas Zod, errores DRF con allowlist, estados `401`/`403`/`404`, prevencion de doble envio y confirmacion de cambios antes de abandonar la pagina.
- Las mutaciones invalidan fichas, listados y, cuando corresponde, estructura de grupos y dashboard; no usan actualizaciones optimistas para archivos ni progresiones.
- Fotos y certificados se descargan como blobs autenticados sin URLs de storage ni cache persistente, con revocacion de object URLs.

#### Entrega 9D - Unidades, subgrupos y asignaciones (implementada)

- Crear y editar Unidades para staff/responsable de grupo, sin permitir mover una unidad entre grupos.
- Crear y editar Subgrupos; su unidad queda inmutable despues de creada y el lider juvenil debe pertenecer a ella.
- Crear membresias de subgrupo y reasignarlas mediante formulario explicito, no drag-and-drop; validar unidad, unicidad y destino autorizado.
- Crear asignaciones de adultos a unidades y editar solo su rol; adulto y unidad quedan inmutables en edicion.
- Mantener las reglas de certificado vigente, composicion y unico responsable de unidad como validaciones backend.
- Invalidar detalles, listados, estructura del grupo y dashboard afectados despues de cada mutacion.

Criterio de aceptacion 9D:

- Las operaciones estructurales no permiten escalamiento entre grupos/unidades.
- La estructura de grupo se refresca tras cambios autorizados.
- Formularios de subgrupos y asignaciones son accesibles por teclado y responsive.

Implementado:

- Unidades se crean y editan con grupo y rama inmutables despues de la creacion; cupo maximo y composicion se validan contra los integrantes y equipo existentes.
- Los subgrupos se crean sin lider y el lider juvenil se asigna solo despues de ser miembro efectivo del mismo subgrupo.
- Las membresias se crean y reasignan mediante comandos explicitos; la reasignacion puede cambiar unidad autorizada de forma atomica y actualiza rama/unidad del beneficiario, sin drag-and-drop ni eliminacion.
- Las asignaciones de adultos permiten alta y cambio de rol; adulto y unidad son inmutables en edicion, existe un unico rol por adulto/unidad y un unico responsable por unidad.
- Las mutaciones estructurales validan origen, destino, cupo, composicion, certificado, liderazgo y RBAC en backend, con bloqueos transaccionales y auditoria de actor.
- Los selectores de opciones son paginados, buscables y con PII minima; los responsables solo ven adultos ya vinculados de manera segura a su grupo, mientras staff realiza el bootstrap inicial.
- Se incorporaron formularios y rutas responsive para unidades, subgrupos, membresias, reasignaciones y roles adultos; se cargan bajo demanda y usan confirmacion de navegacion con cambios sin guardar.
- Las mutaciones invalidan fichas, listas, estructura de grupos, datos de personas y dashboard afectados.

#### Entrega 10 - Cierre tecnico, accesibilidad y hardening (implementada)

- El guard de ruta permite a Apoderados llegar por URL directa a fichas de Beneficiarios relacionados; la API conserva la autorizacion definitiva.
- Se agregaron skip link, foco de contenido tras navegacion, contraste AA para texto auxiliar, movimiento reducido y dialogos nativos con foco restaurado.
- Estados `401`, `403`, `404` y errores recuperables se clasifican de manera reutilizable en dashboard, fichas y estados de grupos.
- Se eliminaron controles visuales sin capacidad real (busqueda, notificaciones, configuracion, recordarme y recuperacion de contrasena).
- Se corrigieron contratos de opciones de membresia y se agregaron pruebas de throttling, accesibilidad, foco y RBAC UX.
- El backend usa JWT como autenticacion API activa, configura hardening productivo por variables de entorno y ofrece `scripts/check_deploy.sh`.

#### Backlog posterior a Entrega 10

1. Altas transaccionales de Persona con Beneficiario, Adulto o Apoderado y relaciones iniciales; un Beneficiario debe incluir al menos un Apoderado en la misma transaccion.
2. Bajas logicas temporales de Persona, foto, relaciones, Subgrupos y asignaciones, con motivo, vigencia y reactivacion controlada.
3. Formacion Scout: API, fichas y registros de grado por Adulto.
4. UI/API de historial, comparacion, reversion acotada y auditoria persistente de accesos a archivos.
5. Storage privado S3 o equivalente, manteniendo archivos fuera de serializers y cache frontend.
6. Drag-and-drop progresivo que use la reasignacion existente y conserve el formulario accesible.
7. Importacion masiva con staging, simulacion, idempotencia y reutilizacion de servicios transaccionales.
8. Reportes/exportaciones con alcance backend, PII minima y auditoria.
9. Migracion posterior a `django-guardian`, conservando `api/v1/access.py` como fachada.

Criterio global de aceptacion:

- Validacion frontend coherente con backend, sin reemplazar reglas de negocio de Django.
- Mensajes de error claros y accionables.
- `python backend/manage.py test`, `python backend/manage.py makemigrations --check`, `npm run test:run`, `npm run build` y `npm run lint` en verde.

### Checklist manual de auth + RBAC

- Login, restauracion con refresh rotado y logout limpian tokens, usuario y cache.
- Access expirado intenta refresh una sola vez; refresh fallido redirige a login.
- `401`, `403` y `404` muestran estados diferenciados y no reintentan peticiones autoritativas.
- Responsable de Grupo, adulto de Unidad, colaborador y Apoderado ven solo sus rutas y datos autorizados.
- Un Apoderado accede a un Beneficiario relacionado por URL directa y recibe denegacion de backend para uno ajeno.
- Formularios y dialogos se usan con teclado, Escape, foco visible y retorno de foco.

Criterio de aceptacion:
- Flujo local reproducible para backend y frontend.
- Documentacion actualizada para onboarding.

## Checklist de seguridad minima para frontend

- No guardar `access` en `localStorage`.
- Usar `sessionStorage` solo como paso temporal para `refresh`.
- Limpiar tokens y estado ante logout o refresh fallido.
- No confiar en permisos frontend como control de seguridad.
- Manejar 401/403 de forma consistente en toda la app.

## Comandos frontend

Ejecutar desde `frontend/` con Node `24.16.0`:

```bash
npm install
npm run dev
npm run test:run
npm run build
npm run lint
```

El proxy de Vite envia `/api` y `/media` a `http://localhost:8007`; levantar backend en ese puerto para desarrollo fullstack local.

## Orden sugerido de implementacion

1. Entrega 0
2. Entrega 1
3. Entrega 2
4. Entrega 3
5. Entrega 4
6. Entrega 5
7. Entrega 6
8. Entrega 7
9. Entrega 8
10. Entrega 9
11. Entrega 10
