# Plan de Implementacion Posterior a Entrega 10

> **Archivo histórico (2026-10-30).** Documento conservado como referencia; puede incluir propuestas o estados superados. La fuente activa de contratos, decisiones y trabajo pendiente es [../backlog.md](../backlog.md).

Este documento es la fuente de planificacion para las Entregas 11 a 19. Complementa `project-spec.md`, `implementation-plan-backend-api-spec.md`, `frontend-implementation-plan-spec.md` y `frontend-ui-responsive-context-spec.md`; no reemplaza sus contratos vigentes.

## Estado de partida

- Entregas 0 a 10 estan implementadas.
- La API usa JWT exclusivamente. El RBAC simple vive detras de `api/v1/access.py`; el frontend solo refleja capacidades para UX.
- Archivos privados se obtienen mediante endpoints autenticados; no se devuelven URLs de storage ni se almacenan blobs en React Query.
- Escrituras estructurales existentes usan services, `transaction.atomic()`, `full_clean()`, bloqueos PostgreSQL y `django-simple-history`.
- `formacion` tiene modelos (`GradoFormacion`, `AdultoGradoFormacion`) pero no endpoints.
- No se permiten eliminaciones fisicas generales, drag-and-drop sin alternativa accesible ni reversion generica.

## Principios no negociables

1. Django/DRF es autoridad de autenticacion, RBAC, PII, archivos y reglas de negocio.
2. Cada endpoint protegido declara permisos DRF explicitos y filtra sus querysets por alcance.
3. Operaciones compuestas se implementan como comandos de dominio transaccionales, no como una cadena de POST desde React.
4. Las escrituras programaticas llaman `full_clean()` antes de `save()` y atribuyen `_history_user`.
5. Las respuestas siguen `{success, message, data, meta?}` y los errores el envelope centralizado.
6. Listas, historial y reportes minimizan PII; RUT, contacto, archivos y URLs no se exponen por defecto.
7. Formulario accesible, teclado y feedback textual son equivalentes funcionales obligatorios de cualquier UI por puntero.
8. No se registran tokens, cookies, RUT, cuerpos sensibles, blobs, paths ni URLs firmadas en logs.

## Orden, dependencias y gates

| Entrega | Iniciativa | Prerrequisito |
|---|---|---|
| 11 | Altas transaccionales | Decisiones de identidad y perfiles iniciales |
| 12 | Bajas logicas y vigencia | Politica de retencion y reactivacion |
| 13 | Formacion Scout | Politica de catalogo y alcance de registros |
| 14 | Historial, auditoria y reversion acotada | Cobertura historica y politica PII historica |
| 15 | Storage privado compatible S3 | Cuenta, bucket, IAM y operacion definidos |
| 16 | Drag-and-drop progresivo | Reasignacion y bajas estabilizadas |
| 17 | Importacion masiva | Altas, RBAC y contratos estables |
| 18 | Reportes y exportaciones | Formacion, politicas PII y auditoria |
| 19 | Migracion a django-guardian | Matriz RBAC estable y cobertura de paridad |

No se inicia una entrega si sus decisiones previas siguen abiertas. Las Entregas 13 y 14 pueden preparar contratos en paralelo despues de Entrega 11, pero sus despliegues deben conservar el orden de la tabla.

---

## Entrega 11 — Altas transaccionales de Personas

### Objetivo

Crear una Persona junto a su perfil y relaciones iniciales sin estados intermedios invalidos.

### Decisiones obligatorias antes de codigo

- RUT ya existente: rechazar, adjuntar solo un perfil faltante autorizado o iniciar revision manual. La primera version recomendada rechaza y devuelve conflicto accionable.
- Asociacion `Persona.usuario`: solo invitacion/activacion controlada; nunca aceptar un `user_id` libre desde el cliente.
- Adulto: confirmar si toda alta debe incluir asignacion inicial de Unidad. Staff puede hacer bootstrap sin asignacion; Responsable de Grupo solo dentro de su grupo.
- Responsable de Grupo: se implementa en un comando posterior separado; no se mezcla con el alta general de Adulto.

### Contratos API

Namespace: `/api/v1/personas/altas/`.

| Ruta | Comando | Resultado minimo |
|---|---|---|
| `POST beneficiario/` | Persona + Beneficiario + uno o mas Apoderados | Persona, Beneficiario y relaciones |
| `POST adulto/` | Persona + Adulto + certificado vigente + asignacion opcional | Persona, Adulto y asignacion |
| `POST apoderado/` | Persona + Apoderado + relaciones autorizadas | Persona, Apoderado y relaciones |

El alta de Beneficiario debe incluir al menos una relacion `ApoderadoBeneficiario` activa en la misma transaccion (RN-06). Un Apoderado puede ser existente autorizado o crearse con datos completos.

### Backend

- Crear services `create_beneficiario_with_guardians`, `create_adulto_with_initial_assignment` y `create_apoderado_with_relationships`.
- Validar alcance de cada Grupo, Unidad, Beneficiario y Apoderado de origen/destino antes de escribir.
- Aplicar `select_for_update()` donde cupo, relaciones o responsables puedan competir.
- Ejecutar `full_clean()`, normalizar `IntegrityError` y limpiar archivos subidos si hay rollback.
- Atribuir historial y recalcular minimo de miembros de los Grupos afectados.
- Exponer capacidades solo como `meta.permissions`; no usar IDs del formulario como autorizacion.

### Frontend

- Rutas independientes para Beneficiario, Adulto y Apoderado; no megaformulario polimorfico.
- React Hook Form + Zod por perfil, con selector paginado y PII minima.
- Certificado PDF se valida localmente por tipo/tamano, pero el backend determina validez definitiva.
- Sin borradores sensibles en `localStorage` o `sessionStorage`.
- Invalidar detalle, listas, estructura y dashboard afectados despues del exito.

### Aceptacion

- Ningun fallo deja Persona, perfil, archivo o relacion parcial.
- No se crea Beneficiario activo sin Apoderado activo.
- IDs manipulados de otro Grupo/Unidad producen denegacion o validacion sin filtracion de PII.
- RN-03, RN-04, RN-06 y RN-08 a RN-11 tienen pruebas positivas y negativas.

---

## Entrega 12 — Bajas logicas y ciclo de vida

### Objetivo

Retirar entidades o relaciones sin perder trazabilidad ni impedir reingresos validos.

### Modelo y migraciones

Agregar estado, fecha de baja, motivo y, si se requieren consultas por periodo, `vigente_desde`/`vigente_hasta` a:

- `ApoderadoBeneficiario`;
- `AdultoUnidadRol`;
- `SubgrupoMiembro`;
- `Subgrupo`;
- cargos de Comite cuando entren en alcance.

Cambiar constraints unicas por constraints condicionales sobre filas activas y migrar registros actuales como activos. Persona usa su estado existente y no se elimina fisicamente.

### Comandos API

- `POST /api/v1/personas/{id}/baja/` y `reactivacion/`.
- `POST /api/v1/personas/apoderados-beneficiarios/{id}/baja/` y, si procede, `reactivacion/`.
- `POST /api/v1/unidades/adultos-roles/{id}/baja/`.
- `POST /api/v1/unidades/subgrupos-miembros/{id}/baja/`.
- `POST /api/v1/unidades/subgrupos/{id}/baja/`.
- Endpoint dedicado para retirar foto persistida, con politica de retencion definida.

Todos reciben `{motivo}` y devuelven un resumen seguro de efectos.

### Reglas de integridad

- No retirar al unico Responsable de Unidad sin reemplazo valido.
- Retirar un lider juvenil exige limpiar o reemplazar liderazgo en la misma transaccion.
- Cerrar Subgrupo con miembros activos exige traslado o baja previa.
- No dejar Beneficiario activo sin Apoderado activo.
- Baja de Persona revoca capacidades operativas y refresh sessions segun politica de sesion; certificado historico queda inaccesible salvo actores autorizados.

### Frontend y aceptacion

- `DangerZone` y dialogo nativo reutilizable con motivo, consecuencias, cancelacion y retorno de foco.
- Ninguna accion destructiva se muestra sin capacidad backend.
- Estructura, dashboard y listas excluyen filas inactivas salvo vista historica autorizada.
- Debe ser posible reactivar/reasignar sin violar unicidad ni dejar datos sensibles en cache.

---

## Entrega 13 — Formacion Scout

### Objetivo y decisiones

Habilitar el modulo actualmente modelado, definiendo que staff administra `GradoFormacion` y que Responsable de Grupo registra formacion solo para Adultos de su alcance. Debe decidirse si existen evidencias, institucion emisora o vencimiento; la primera version no incorpora archivos adicionales.

### Backend

- Implementar `/api/v1/formacion/grados/` y `/api/v1/formacion/registros/` con filtros, paginacion y envelopes existentes.
- Agregar `clean()` para fecha no futura y reglas de unicidad activa.
- Añadir `HistoricalRecords` a ambos modelos y migrations correspondientes.
- Crear selectors scoped por actor y services de crear, editar y baja logica si se adopta.
- Staff administra catalogo; Apoderados no acceden; adultos no ven datos ajenos sin una regla funcional explicita.
- Mantener el KPI de formacion del dashboard basado en esta fuente de verdad.

### Frontend

- Sustituir placeholder `/app/formacion` solo al existir API.
- Lista con filtros por nivel, especialidad, Grupo y Unidad autorizados.
- Ficha/alta desde Adulto con capacidades backend y estados estandar.
- Cargar cualquier visualizacion pesada de forma diferida; preferir CSS/SVG para indicadores simples.

### Aceptacion

- No se duplica un grado activo de un Adulto.
- Un Responsable no registra ni lista formacion de otro Grupo.
- Dashboard, ficha y futuro reporte presentan conteos consistentes.

---

## Entrega 14 — Historial, auditoria y reversion acotada

### 14A: lectura de historial

- No exponer tablas internas de `django-simple-history`.
- Crear `/api/v1/auditoria/historial/{recurso}/{id}/` paginado y `/comparacion/` entre revisiones.
- Cada evento expone fecha, actor minimizado, tipo, campos modificados y resumen; snapshots sensibles se ocultan por defecto.
- Definir visibilidad historica tras traslado entre Grupos: staff puede ver historia completa; otros actores solo eventos dentro del alcance autorizado definido.

### 14B: eventos de acceso a archivos

- Crear modelo append-only `EventoAccesoArchivo`: actor, recurso interno, tipo de archivo, accion, resultado, instante y correlacion de request si existe.
- No guardar URL, key, ruta, token, RUT ni contenido. IP/User-Agent solo con politica de privacidad y retencion aprobada.
- Registrar accesos permitidos y denegados despues de evaluar autorizacion.

### 14C: reversion

- La reversion es un comando `POST /api/v1/auditoria/{recurso}/{id}/revertir/` con `history_id`, motivo y control de concurrencia.
- Solo una allowlist inicial: campos de Persona, Beneficiario no estructural, Progresion, configuracion de Unidad y rol Adulto-Unidad.
- No revertir archivos, bajas, relaciones complejas o eventos de auditoria en la primera version.
- El service bloquea, revalida reglas actuales, ejecuta `full_clean()` y escribe una revision nueva; nunca modifica la historia.

### Frontend y aceptacion

- Timeline semantico, diff textual, filtros y paginacion server-side.
- Colores complementados por texto e iconos; dialogo de reversion requiere motivo.
- Apoderado no ve progresiones ni historia de terceros; ninguna consulta revela PII hoy no visible.

---

## Entrega 15 — Storage privado compatible S3

### Decisiones previas

- Proveedor, region, cuenta, bucket, cifrado, retencion, backup y responsable operacional.
- Definir broker Django frente a URL firmada. La recomendacion es autorizar en Django y emitir URL de TTL breve solo si se necesita descarga directa.
- Acordar semantica: se audita emision/entrega autorizada; una URL emitida no prueba descarga final sin logs del proveedor.

### Backend

- Bucket privado, bloqueo de acceso publico, IAM minimo y credenciales fuera de imagen/repositorio.
- Resolver archivo desde modelo autorizado; nunca aceptar key de storage del cliente.
- Mantener contratos actuales de disponibilidad y descarga; serializers no devuelven URLs firmadas.
- URLs firmadas: objeto exacto, TTL corto, `Cache-Control: private, no-store` y `Content-Disposition: attachment` para certificados.
- Migracion verificada por conteo, tamano y checksum, con rollback mientras coexistan storages.

### Frontend y aceptacion

- Conservar abstraccion de descarga autenticada; no persistir URL/blobs en React Query, storage, logs o analytics.
- Revocar rol impide nuevas emisiones. Bucket no lista ni lee publicamente.

---

## Entrega 16 — Drag-and-drop progresivo

### Alcance

Es una mejora de interaccion, no una nueva regla de negocio. Debe invocar el comando de reasignacion existente y conservar el formulario explicito.

### Requisitos

- Operacion equivalente por teclado, formulario, puntero y movil.
- Anunciar origen, destino, resultado, error y cancelacion mediante texto/region viva.
- Destinos no autorizados, llenos, incompatibles o con liderazgo conflictivo no son soltables ni seleccionables.
- No usar actualizacion optimista; refrescar estructura desde backend tras resultado.

### Aceptacion

Todo movimiento realizable con puntero puede completarse sin puntero. Modificar `DataTransfer` o IDs no altera el RBAC del comando backend.

---

## Entrega 17 — Importacion masiva

### Primera version

CSV versionado, sin fotos ni certificados. No usar `bulk_create()` sobre modelos de dominio porque omite validacion, services y auditoria.

### Modelo y flujo

Nueva app `importaciones` con `ImportacionLote` e `ImportacionFila` privadas.

Estados: `CARGADO -> VALIDANDO -> LISTO_PARA_APLICAR -> APLICANDO -> COMPLETADO|PARCIAL|FALLIDO|CANCELADO`.

Rutas:

- crear lote y subir CSV;
- validar/dry-run;
- obtener detalle y filas de error;
- aplicar o cancelar;
- descargar plantilla por tipo.

### Seguridad y servicio

- Limites de tamano, filas, columnas, encoding y tiempo; no aceptar comprimidos sin necesidad.
- Detectar RUT duplicado dentro/fuera del archivo y sanitizar valores que luego pudieran exportarse como formulas CSV.
- Validar sin escrituras; aplicar mediante los services de Entrega 11.
- Definir atomicidad de lote antes: recomendada por fila autocontenida, registrando resultado y sin parcialidad dentro de cada fila.
- Staff ve todos los lotes; Responsable solo los de su Grupo; otros roles no importan.

### Frontend y aceptacion

- Carga, progreso, preview minimizado, errores por fila/campo y confirmacion explicita.
- Reintentar no duplica entidades. Un lote fuera de alcance no revela filas ni PII.

---

## Entrega 18 — Reportes y exportaciones

### Orden funcional

1. Miembros por Unidad.
2. Adultos con/sin Formacion.
3. Apoderados por Beneficiario y cumplimiento RN-06.
4. Agregados por Grupo, Distrito y Zona para staff.

### Backend

- Crear selectors de reporte que comienzan con queryset RBAC-scoped y agregan en base de datos sin N+1.
- Vistas en pantalla paginadas y DTOs especificos; no reutilizar serializers de detalle.
- `export` es permiso separado de lectura. Campos PII y volumen se definen por rol.
- Para volumen alto, exportacion como job privado con propietario, expiracion y doble autorizacion al crear/descargar.
- CSV/PDF privado, temporal, auditado y protegido de formula injection.

### Frontend y aceptacion

- Filtros URL-compartibles, preview, vacio/error y descarga privada.
- Un Responsable no infiere otro Grupo mediante filtros o agregados.
- Totales de Formacion coinciden con dashboard.

---

## Entrega 19 — Migracion a django-guardian

### Objetivo

Reemplazar gradualmente la resolucion interna del RBAC simple sin cambiar contratos publicos ni crear doble autoridad permisiva.

### Pasos backend

1. Formalizar matriz `view`, `create`, `change`, `deactivate`, `restore`, `download`, `import`, `export`, `view_history` y `revert` por objeto.
2. Mantener `api/v1/access.py` como fachada; vistas y serializers no consultan Guardian directamente.
3. Implementar backfill idempotente desde ConsejoGrupo, AdultoUnidadRol y ApoderadoBeneficiario.
4. Crear comando de reconciliacion y pruebas de paridad contra RBAC actual.
5. Durante transicion, exigir interseccion de ambas capas; nunca fallback permisivo.
6. Invalidar permisos derivados al cambiar consejo, rol, relacion, baja o restauracion.

### Aceptacion

- Paridad demostrada para staff, Responsable, Asistente, Colaborador, Apoderado y usuario sin Persona.
- Listas conservan filtros scoped y no dependen solo de permisos de objeto.
- Sin regresion en archivos privados, historial, reportes ni operaciones transaccionales.

## Gates transversales por entrega

### Backend

```bash
docker compose run --rm backend python manage.py makemigrations --check
docker compose run --rm backend python manage.py test
docker compose run --rm -e DJANGO_DEBUG=false -e DJANGO_SECRET_KEY='<secreto>' -e DJANGO_ALLOWED_HOSTS='<host>' backend ./scripts/check_deploy.sh
```

Incluir pruebas PostgreSQL de concurrencia, transaccion, RBAC positivo/negativo, IDs manipulados, PII, archivos, `429` y auditoria cuando apliquen.

### Frontend

```bash
npm run test:run
npm run build
npm run lint
```

Incluir estados loading/empty/400/401/403/404/5xx, invalidacion de query keys, teclado, foco, contraste AA, viewport 320/576/768/992/1200/1600 y acceso directo por URL para cada rol.

### Release

- `git diff --check` limpio.
- Sin `.env`, PDFs, media, secretos, URLs firmadas o resultados de importacion versionados.
- Revisión manual de matriz RBAC y checklist de auth.
- Revisión independiente fullstack para cambios transversales o sensibles.

## Fuera de alcance hasta nueva decision

- Eliminacion fisica masiva o anonimización legal sin politica de retencion.
- Reversion generica de archivos, relaciones o cualquier fila historica.
- Importacion de archivos adjuntos en la primera version.
- Workers, OCR, antivirus, chat, calendario, notificaciones, busqueda global o integraciones externas sin requisitos funcionales y operacionales propios.
