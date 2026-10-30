# Backlog consolidado — SCOUTS-GESTOR

Actualizado: 2026-10-30. Documento activo de producto, contratos y planificación.

Este backlog sustituye los cinco documentos de especificación y planes anteriores, conservados en [archivo/](archivo/). Consolida sus requisitos sin considerar que una intención histórica ya esté implementada. Las decisiones acordadas aquí prevalecen sobre propuestas contradictorias del archivo; los cambios funcionales descritos como pendientes **todavía no cambian el comportamiento del sistema**.

## 1. Objetivo y uso

**Prioridad: completar desde la interfaz el CRUD de beneficiarios, apoderados, dirigentes/guiadoras, unidades y subgrupos, con alcance backend y bajas lógicas.** La experiencia crea directamente el perfil elegido, nunca exige crear primero una Persona y luego asignarle un rol.

- Mantener `Persona` como identidad común y perfiles relacionados; no confundir perfil de dominio, cargo operativo y cuenta de acceso.
- Entregar cortes verticales backend + frontend + pruebas. No retrasar el CRUD por una reorganización masiva de carpetas.
- Estados: **Pendiente**, **Bloqueado** (decisión o dependencia sin resolver), **En curso**, **Hecho** (criterios verificados). Todos los tickets siguientes parten pendientes o bloqueados; esta consolidación documental no los completa.
- Prioridades: **P0** habilita/completa el CRUD seguro; **P1** mantenibilidad y operación posterior; **P2** evolución tras estabilizarlo.
- Actualizar este archivo al cerrar cada ticket: estado, evidencia de pruebas y cambios de contrato. No mantener roadmaps paralelos en el archivo.
- Setup cotidiano: [README del repositorio](../README.md). Convenciones de contribución: [AGENTS.md](../AGENTS.md).

## 2. Línea base existente, no trabajo por repetir

Las entregas históricas 0–10 están registradas como implementadas. La revisión de código confirma capacidades base, pero no sustituye una ejecución actual de las suites ni certifica cobertura total de cada regla.

| Área | Capacidad existente | Brecha que sigue abierta |
|---|---|---|
| Plataforma | Django 5.2/DRF en `backend/`, React 19/Vite 8/TypeScript en `frontend/`; PostgreSQL y Compose de desarrollo; SQLite local alternativo | Verificar reproducibilidad y puertos en B00 |
| Auth | JWT, login por correo, `/auth/me/`, logout, refresh rotado/blacklist, interceptor y guards | Baja y revocación efectiva ligadas a vigencia en B12 |
| API/RBAC | `/api/v1/`, envelopes centrales, alcance en `api/v1/access.py`, listas paginadas y PII mínima | Completar matriz de gestión y permisos explícitos en B11-01 |
| Personas | Perfiles, listados/fichas, edición de Persona/Beneficiario, asignación, certificados y progresiones | Altas base separadas reservadas a staff; no equivalen a alta compuesta ni CRUD completo para los roles solicitados |
| Estructura | Crear/editar unidades y subgrupos, membresías, reasignación y asignaciones adultas mediante servicios/formularios | Gestión estructural restringida principalmente a responsable de grupo; falta alcance nuevo de dirigentes y ciclo de bajas |
| Archivos | Foto y certificado privados, descarga autenticada; validación backend | Retirada de foto persistida, retención, auditoría persistente de accesos y storage externo |
| Auditoría | `django-simple-history`, actor y M2M de áreas de progresión | API/UI de historial y reversión acotada |
| UI | Feature-first, shell responsive, estados normalizados, formularios RHF/Zod, navegación con cambios sin guardar, mejoras de foco/contraste/teclado | Refactor incremental y validación continua; no implica certificación automática WCAG |
| Grupos/dashboard | Consulta de grupos, árbol scoped, KPIs y cumpleaños próximos a siete días; escrituras API de grupos | No confundir estas capacidades con UI completa de gobernanza |
| Formación | Modelos y migraciones | URLs API intencionalmente vacías y pantalla placeholder |
| Hardening | Configuración productiva por variables, throttling, comprobación de despliegue, imagen backend no-root/Gunicorn | Revalidar por release; Compose sigue siendo de desarrollo |

No conservar como métricas actuales los recuentos históricos de tests, líneas o el chunk inicial aproximado de 585 kB: deben medirse nuevamente en B00.

## 3. Decisiones funcionales acordadas

### 3.1 Matriz objetivo de administración

| Recurso | Dirigente / Guiadora autorizado | Representante / Responsable de grupo |
|---|---|---|
| Beneficiario | Crear, ver, editar y dar de baja dentro de sus unidades asignadas | Mismas operaciones en todas las ramas de su grupo |
| Apoderado | Crear, ver y editar datos autorizados de su alcance; retirar solo vínculos de ese alcance | Gestión dentro de su grupo, sin afectar vínculos externos |
| Dirigente / Guiadora | No administrar otros adultos ni sus asignaciones | Crear, ver, editar y dar de baja al equipo de su grupo |
| Unidad | Ver, editar y dar de baja las asignadas; crear con autoasignación bajo la regla siguiente | Gestión completa en todas las ramas de su grupo |
| Subgrupo | Crear, ver, editar y dar de baja dentro de sus unidades asignadas | Gestión completa dentro de su grupo |

1. **Unidad, no rama completa:** compartir rama no concede acceso a otras unidades. Una asignación habilitante debe estar vigente; `RESPONSABLE` y `ASISTENTE` administran, `COLABORADOR` mantiene solo lectura. Un nombre de perfil por sí solo no concede permisos.
2. **Representante = responsable actual:** autoridad derivada de `ConsejoGrupo.responsable_grupo`, limitada a su grupo; no convertirlo en staff ni crear un cargo paralelo. Los alcances válidos de personas con varios roles se combinan sin habilitar acciones ajenas.
3. **Crear unidad con autoasignación:** el dirigente/guiadora solo crea en el mismo grupo y rama de una asignación habilitante vigente. Crear la unidad y su asignación inicial es una sola transacción, respetando certificado, composición y cargo válido. No usarlo como vía de acceso a otro grupo/rama.
4. **Eliminar = baja lógica:** conservar trazabilidad y reactivar con autorización; sin borrado físico general.
5. **Apoderado compartido:** un dirigente retira únicamente relaciones de sus unidades. Nunca desactiva globalmente la identidad o el perfil compartido ni deja un beneficiario activo sin apoderado activo.
6. **Administración completa no significa saltarse integridad:** proteger el único responsable, liderazgos, cupos, composición, otras unidades/grupos y cuentas privilegiadas.
7. **Portal del apoderado:** conservar edición de su propio contacto/foto y lectura de beneficiarios relacionados; no progresiones ni terceros. Un rol adicional solo amplía acceso por sus asignaciones autorizadas, no por ser apoderado.
8. **Certificados:** solo staff/superuser y responsable del grupo correspondiente pueden descargar/renovar. Ampliar CRUD no concede a dirigentes acceso a certificados ajenos.

### 3.2 Altas y edición desde el perfil

- **Nuevo beneficiario:** identidad + fecha de ingreso + unidad autorizada, rama derivada de la unidad y al menos un apoderado activo. Puede vincular uno existente autorizado o crear uno con sus datos y parentesco/autorizaciones en la misma operación.
- **Nuevo apoderado:** identidad + perfil + una o más relaciones con beneficiarios autorizados. No crear `Adulto` ni exigir su certificado por el solo hecho de ser apoderado.
- **Nuevo dirigente / Nueva guiadora:** identidad + `Adulto` con perfil explícito + certificado vigente + `AdultoUnidadRol` en una **unidad inicial obligatoria y autorizada de su grupo** cuando lo crea el representante. No basta enviar un grupo ni crear un adulto sin asignación. Staff puede tener un bootstrap separado y controlado.
- Mantener páginas independientes por flujo; compartir campos de identidad, no un megaformulario polimórfico. No derivar el perfil del sexo de la persona.
- Editar desde la ficha del perfil los datos personales y operativos autorizados. Si un guardado abarca varias entidades, debe ser atómico en backend, no una cadena de PATCH desde React.
- Crear perfiles no crea cuentas automáticamente. Vincular `Persona.usuario` solo por activación/invitación controlada; nunca aceptar `user_id` libre.
- Nombrar/reemplazar responsable de grupo es una operación de gobernanza separada, no una opción abierta del alta general de adultos.

### 3.3 Decisiones aún abiertas (no tratarlas como aprobadas)

| Decisión | Propuesta inicial / límite seguro | Ticket que debe resolverla |
|---|---|---|
| RUT existente y perfiles adicionales | Rechazar duplicado con conflicto controlado, sin revelar PII ajena; no fusionar ni adjuntar automáticamente | B11-02 |
| Editar identidad/contacto compartidos entre perfiles, unidades o grupos | Definir campos y autoridad; autorización sobre un vínculo no habilita editar todos los perfiles ni sus campos privilegiados. Ante ambigüedad, denegar | B11-01 / B11-04 |
| Cargo de autoasignación al crear unidad | Propuesta: responsable inicial, decidido en servidor y cumpliendo unicidad; confirmar antes del código | B11-06 |
| Retención, baja global, reactivación y sesiones | Definir plazos, actores, efecto sobre datos históricos y cuentas; baja de vínculo no desactiva toda la Persona | B12-01 |
| Incorporar perfiles a identidades existentes y activar cuentas | Flujo autorizado separado, sin búsqueda global por RUT ni aceptación arbitraria de cuentas | F-GOB |

## 4. Contratos e invariantes que deben preservarse

### Arquitectura y seguridad

- JWT es la autenticación API montada; no planificar OAuth2 como si existieran rutas `/o/`. Access en memoria, refresh en `sessionStorage`, reemplazo tras rotación, usuario desde `/auth/me/`; logout limpia usuario, tokens y caché incluso si falla la llamada.
- DRF es autoridad: permisos explícitos en endpoints protegidos, querysets scoped y validación de cada FK, origen y destino. `meta.permissions` refleja capacidades para UX, no autorización real. Sin Persona vinculada no hay acceso operativo no-staff.
- Éxito `{success, message, data, meta?}` y error `{success: false, error: {code, message, details}}` mediante `responses.py`/`exceptions.py`. Sin mensajes internos, stack traces ni información sensible.
- Lógica compuesta en servicios, `transaction.atomic()`, `full_clean()` antes de `save()`, atribución de historial y bloqueos PostgreSQL cuando haya competencia. Recalcular con `GrupoScout.recalcular_minimo_miembros()`.
- Base de datos y storage no comparten transacción: manejar limpieza de archivos ante rollback y eliminación de reemplazos después de commit; probar fallos intermedios.
- Listas, opciones, historial y reportes minimizan PII: no RUT, contacto o URLs privadas por defecto. Descargas autorizadas, `private, no-store`, sin blobs/URLs privadas en React Query, persistencia o analytics.
- No registrar tokens, cookies, RUT, payloads sensibles ni rutas/URLs de archivos; secretos fuera del repositorio. Throttling y errores `429` cubiertos cuando corresponda.

### Reglas de negocio heredadas

| ID | Contrato vigente / objetivo a cubrir |
|---|---|
| RN-01 | Grupo con al menos una rama activa; verificar enforcement y excepciones de bootstrap, no asumirlo implementado (F-GOB) |
| RN-02 | Mínimo 20 miembros activos: beneficiarios + adultos distintos; recalcular y advertir/estado Observación cuando sea menor |
| RN-03 | Adulto solo asignable con certificado vigente |
| RN-04 | Respetar composición configurada de unidad/rama para beneficiarios y adultos |
| RN-05 | Edad fuera del rango de rama produce alerta, no bloqueo estricto |
| RN-06 | Beneficiario activo con al menos un apoderado activo; cerrar brechas de altas, bajas y escrituras alternativas |
| RN-07 | Comité solo con apoderados de beneficiarios activos |
| RN-08 | Adulto de 18 años o más |
| RN-09 | Beneficiario incompatible con perfil adulto de dirigencia: `GUIADORA`, `DIRIGENTE`, `RESP_GRUPO` |
| RN-10 | `Adulto.rol_principal = APODERADO` exige perfil `Apoderado` |
| RN-11 | Apoderado de 18 años o más |

- RUT chileno normalizado y único. Foto opcional JPG/PNG/WebP, máximo 2 MB y validación real de contenido/dimensiones; certificado PDF validado por contenido, tipo, tamaño (máximo actual 5 MB) y vigencia.
- Progresión vive en `RegistroProgresionScout`: fecha no futura, tipo inicio/durante/final de ciclo, texto obligatorio y una o más áreas (Corporalidad, Creatividad, Carácter, Afectividad, Sociabilidad, Espiritualidad). No convertirla en un campo único de Beneficiario.
- Un responsable por unidad; un cargo vigente por adulto/unidad; beneficiario miembro de un solo subgrupo vigente de la unidad. Líder juvenil miembro efectivo de ese subgrupo. Aplicar cupo y coherencia rama/unidad en todas las operaciones.
- Mantener relaciones estructurales inmutables por PATCH genérico cuando exista comando específico de reasignación. Estados y bajas no deben poder modificarse por rutas alternativas que omitan integridad.

### Frontend y experiencia

- Mantener feature-first, tests co-localizados, transporte central en `api/`, shell transversal e imports directos. Subcarpetas `pages/` y `components/` solo donde el volumen lo justifique.
- Props privadas junto al TSX; extraer DTOs, entidades y contratos públicos reutilizados. Query keys pertenecen a su dominio: su exportación pública es válida, no justificar duplicarlas o moverlas todas a `shared/`.
- TanStack Query para consultas/catálogos, RHF/Zod para formularios, backend como validación definitiva. Catálogos con loading, error, reintento y vacío diferenciados; no convertir errores en `[]` silenciosamente.
- Sin borradores sensibles en storage del navegador. Invalidar detalles, listas, selectores, estructura y dashboard afectados; limpiar caché al cambiar sesión o perder alcance.
- Estados loading/empty/400/401/403/404/5xx/429; evitar reintentos autoritativos y doble envío. Errores DRF con allowlist de campos y resumen seguro para errores anidados/desconocidos.
- Objetivo WCAG 2.2 AA: labels, foco visible/al primer error, skip link, diálogos con Escape y retorno de foco, movimiento reducido, contraste y feedback textual. Mantener guard de cambios sin guardar y acceso por URL directa autorizado.
- Preservar identidad verde scout y tokens CSS, cards y navegación consistente; sidebar off-canvas/nav inferior bajo 992 px y desktop desde 992 px. Validar 320/576/768/992/1200/1600 px, sin depender solo del color.
- `sitio/` es referencia visual: no importar JS jQuery/Bootstrap/Owl ni CSS legacy completo. No mostrar búsqueda, chat o notificaciones sin funcionalidad real.

## 5. Secuencia priorizada del trabajo

Las entregas **11 (altas)** y **12 (bajas)** se conservan y amplían con los acuerdos anteriores. Los prefijos B11/B12 son cortes de esas entregas, no pruebas de que ya estén implementadas.

| Orden | ID | Prioridad | Estado | Resultado | Depende de |
|---|---|---|---|---|---|
| 1 | B00 | P0 | Pendiente | Línea base verificable | — |
| 2 | B11-01 | P0 | Pendiente | Matriz RBAC y campos autorizados | B00 |
| 3 | R01 | P0 | Pendiente | Refactor mínimo habilitante | B00 |
| 4 | B11-02 | P0 | Bloqueado | Servicios/contratos de altas | B11-01; decisión de RUT |
| 5 | B11-03 | P0 | Pendiente | Alta directa de beneficiarios y apoderados | B11-02, R01 |
| 6 | B11-04 | P0 | Bloqueado | Edición integral autorizada por perfil | B11-01, B11-03; política de identidad compartida |
| 7 | B11-05 | P0 | Pendiente | CRUD parcial de dirigentes/guiadoras para representante | B11-02, B11-04; baja en B12 |
| 8 | B11-06 | P0 | Bloqueado | Gestión de unidades/subgrupos y autoasignación | B11-01, R01; decisión de cargo inicial |
| 9 | B12-01 | P0 | Bloqueado | Política y esquema de vigencias | B11; retención/reactivación/sesiones |
| 10 | B12-02 | P0 | Pendiente | Comandos seguros de baja/reactivación | B12-01 |
| 11 | B12-03 | P0 | Pendiente | UI de bajas y cierre CRUD end-to-end | B12-02 |
| 12 | R02 | P1 | Pendiente | Dividir páginas/formularios | B12-03 |
| 13 | R03 | P1 | Pendiente | Rutas modulares y lazy-loading | R02 |
| 14 | R04 | P1 | Pendiente | CSS por capas y limpieza confirmada | R02 |
| 15 | E13–E19 | P1/P2 | Bloqueado | Roadmap posterior | CRUD cerrado y gates particulares |

`B11` en dependencias significa B11-01 a B11-06 completos. La política de B12 puede discutirse antes; no ejecutar migraciones destructivas ni habilitar bajas con decisiones abiertas. R02–R04 pueden adelantarse en porciones pequeñas si desbloquean el CRUD, sin convertirse en requisito de reorganizar todo.

### B00 — Línea base y mapa de cobertura

- Ejecutar checks backend/frontend, medir bundle inicial y registrar evidencias; inventariar rutas y contratos actuales frente a la matriz objetivo.
- Detectar pruebas faltantes y datos legados que incumplan RN-06; definir saneamiento previo, no inventar vínculos ni eliminar registros automáticamente.
- Verificar Node 24.16.0, Docker/PostgreSQL y proxy. Incidencia operativa conocida: Vite escucha en `4000` con puerto estricto, Compose publica `5173:5173` y Dockerfile expone `5173`; el acceso frontend por el puerto publicado está bloqueado hasta alinear el contrato. La corrección requiere un cambio acotado propio de B00, no un efecto lateral del refactor; preservar cambios locales ajenos.
- Comprobar que Compose sirve frontend en el puerto publicado y que `/api/v1/health/` funciona mediante su proxy, no solo directamente contra Django.
- **Aceptación:** resultados reproducibles, brechas y fallos previos documentados; sin atribuirles métricas históricas ni declararlos resueltos por esta documentación.

### B11-01 — Autorización por operación y campo

- Centralizar `view/create/change/deactivate/restore` y capacidades de opciones/archivos en la fachada RBAC; consultas scoped, permisos DRF explícitos y validación en servicios.
- Ampliar las capacidades actuales para dirigente/guiadora habilitado y representante, sin ascender colaboradores ni aceptar cargos privilegiados del cliente.
- Resolver identidad/contacto compartidos: distinguir campos comunes de datos de cada perfil, permisos de comité, usuario/rol, certificado y vínculos. Definir conflicto/derivación cuando editar afecte ámbitos no administrados.
- Capacidad de creación calculada desde contexto autorizado, no desde un objeto aún inexistente; devolverla en `meta.permissions` con contrato acordado. Alinear opciones y frontend con las mismas reglas.
- **Aceptación:** matriz positiva/negativa por acción, otra unidad de la misma rama, otro grupo, usuario sin Persona, roles híbridos e IDs manipulados. Ningún permiso de vínculo permite modificar perfiles ajenos.

### R01 — Refactor mínimo sin cambio funcional

- Sustituir `DataListPage → GrupoStateCard` por estado genérico; mover forms/listado/detalle a `shared/` solo después de quitar dependencias de dominio.
- Mantener `PrivatePhoto` en personas y componerlo en la vista genérica. Unificar `useRamasQuery`, parámetros y key de catálogo, eliminando el `useEffect` duplicado que oculta errores.
- Separar campos personales reutilizables y contratos públicos de opciones. Formalizar invalidación entre dominios mediante APIs explícitas, no hooks internos ni cadenas de keys duplicadas.
- **Aceptación:** mismas URLs, permisos, fotos privadas y estados; una sola caché por consulta equivalente, errores visibles y suites sin regresiones.

### B11-02 — Contratos de altas transaccionales (Entrega 11)

- Conservar el namespace previsto: `POST /api/v1/personas/altas/beneficiario/`, `adulto/` y `apoderado/`. Son contratos por implementar, no endpoints actualmente disponibles.
- Servicios de dominio para identidad + perfil + relaciones. Beneficiario incluye apoderados activos; adulto del representante exige `unidad` inicial autorizada y crea `AdultoUnidadRol` en ella; apoderado incluye vínculos autorizados. El alta adulta del representante sin unidad se rechaza; cualquier excepción de bootstrap staff es separada y no concede permisos a actores no-staff.
- Resolver RUT duplicado antes de implementar; validar todos los IDs, cupos, certificado y reglas RN; normalizar conflictos concurrentes sin filtración de identidad.
- Bloqueos donde haya competencia, historial con actor, recálculo de grupo y limpieza de archivos ante rollback. Determinar tratamiento de los POST base existentes para que no permitan eludir RN-06 ni el nuevo alcance; compatibilidad documentada y probada.
- **Aceptación:** fallos inyectados no dejan Persona, perfil, relación o archivo parcial; concurrencia probada en PostgreSQL; RN-03/04/06/08–11 con casos válidos e inválidos.

### B11-03 — Beneficiarios y apoderados: alta usable

- Páginas independientes «Nuevo beneficiario» y «Nuevo apoderado», accesibles desde listados y unidades autorizadas; APIs, schemas y mutaciones tipados.
- Unidad preseleccionada por contexto sin confiar en ella como permiso; rama coherente derivada de la unidad. Apoderado nuevo o existente autorizado, parentesco y autorizaciones.
- Opciones paginadas/buscables con PII mínima; sin búsqueda global que revele un RUT existente. Errores anidados con allowlist, conservar datos ante fallo y no persistir borradores sensibles.
- **Aceptación:** dirigente crea beneficiario completo en su unidad sin pasar por Persona genérica ni Django admin; no crea en otra unidad aunque comparta rama; listas, fichas, opciones, árbol y KPIs se actualizan.

### B11-04 — Edición completa desde la ficha de perfil

- Editar identidad/contacto permitidos y datos operativos de beneficiario/apoderado desde su flujo, con guardado compuesto atómico cuando corresponda; archivos por su contrato específico.
- Gestionar relaciones apoderado-beneficiario sin acceso a terceros, sin transferir administración global de identidad y sin tocar comité/cargos desde permisos de dirigente.
- Mantener reasignaciones explícitas con autorización de origen/destino, cupo, composición, membresías y liderazgo; no habilitar cambios de FK por PATCH genérico.
- **Aceptación:** no hay guardados parcialmente aplicados; apoderados compartidos, varios perfiles y varios grupos tienen pruebas de denegación y conflicto; portal del apoderado no gana permisos administrativos.

### B11-05 — Equipo adulto del representante

- «Nuevo dirigente» y «Nueva guiadora» usan alta adulta con perfil explícito; compartir componentes sin megaformulario. Crear identidad, certificado válido y primera asignación `AdultoUnidadRol` de forma atómica; selector de unidad inicial obligatorio y limitado a las unidades administrables del grupo.
- Permitir consultar/editar el equipo del grupo y gestionar asignaciones; resolver el bootstrap actual que exige vínculo previo sin abrir un selector global de adultos.
- No asignar responsable de grupo, staff, cuentas o perfiles privilegiados desde este formulario. No confundir asignar un adulto existente con crearlo.
- **Aceptación:** representante administra su equipo sin staff ni admin Django; dirigente no administra otros adultos; IDs de otro grupo, ausencia de unidad inicial y certificados inválidos se rechazan sin dejar adulto parcial. La unidad propia autorizada produce alta y asignación en una transacción. Baja/reactivación se completa en B12.

### B11-06 — Unidades, subgrupos y autoasignación

- Ampliar edición estructural/subgrupos a responsables y asistentes autorizados de las unidades asignadas; representación conserva alcance del grupo.
- Crear unidad solo en grupo/rama de una asignación vigente del creador y crear su cargo inicial en la misma transacción. Confirmar cargo antes de implementar; el cliente no elige permisos arbitrarios.
- Mantener reglas de composición, certificado, responsable único, cupos, liderazgo efectivo y relaciones inmutables; revisar opciones de líderes/miembros que hoy exigen responsable de grupo.
- **Aceptación:** creador accede inmediatamente a la nueva unidad, nunca a otra rama/grupo; creación fallida no deja unidad huérfana; mismo criterio de alcance en opciones, detalle, árbol y comandos. Baja en B12.

### B12-01 — Política de ciclo de vida y migraciones (Entrega 12)

- Resolver retención, actores de reactivación, motivo obligatorio y diferencia entre baja de vínculo, retiro de perfil y baja global de Persona/cuenta. No retirar roles externos al alcance.
- Incorporar vigencia, fecha/motivo/actor de baja a `ApoderadoBeneficiario`, `AdultoUnidadRol`, `SubgrupoMiembro`, `Subgrupo` y perfiles si la política lo exige. `Persona` y `Unidad` ya tienen estado: reutilizarlo y completar metadatos, no crear estados contradictorios.
- Migrar filas actuales y revisar datos inválidos; ajustar unicidad a filas activas donde corresponda, incluyendo responsable único y membresías. Revisar todas las consultas de acceso, modelos, conteos, opciones y KPIs que deben ignorar relaciones inactivas.
- **Aceptación:** política cerrada, migraciones y saneamiento ensayados sin pérdida histórica; asignaciones/relaciones inactivas ya no conceden permisos. Reactivar no restaura cargos sin nueva validación.

### B12-02 — Baja y reactivación mediante comandos

- Implementar comandos explícitos para Persona cuando proceda, perfiles, relación apoderado-beneficiario, unidad, subgrupo, membresía y asignación adulta. Base heredada: `POST .../{id}/baja/` y `reactivacion/`, con `{motivo}` y resumen seguro; concretar rutas por recurso antes de programar.
- Bloquear estados por PATCH alternativo que omita el servicio. Definir reintento/idempotencia y autorización de ambos comandos sobre el alcance histórico necesario, sin hacer visibles todos los inactivos.
- No retirar último apoderado activo ni único responsable sin reemplazo. Limpiar/reemplazar liderazgo en la transacción. Cerrar unidad/subgrupo exige resolver miembros y asignaciones; no cascadas silenciosas.
- Revocar capacidades inmediatamente: blacklist de refresh no invalida por sí sola access JWT ya emitidos; validar estado vigente del usuario/Persona/asignaciones según política. Baja de vínculo no equivale a desactivar cuenta global.
- Retirada de foto persistida por endpoint dedicado con retención definida; no añadir borrado físico general.
- **Aceptación:** pruebas de concurrencia, rollback, doble envío, último apoderado/responsable, identidades compartidas y JWT previamente emitido; reactivación respeta cupo, certificado, composición, unicidad y RN-06.

### B12-03 — UI de bajas y cierre funcional

- Acciones desde capacidades backend; diálogo accesible con motivo, consecuencias, cancelar y foco restaurado. Usar «Dar de baja»/«Desvincular» según efecto real, no un «Eliminar» ambiguo.
- Vista autorizada de inactivos y reactivación; limpiar datos que perdieron alcance, actualizar navegación, opciones, listas, árbol y dashboard.
- **Aceptación de cierre del CRUD:** un dirigente/guiadora completa altas, consultas, edición y bajas de su alcance, incluida creación de unidad con autoasignación; un representante hace lo mismo en todas las ramas de su grupo y gestiona equipo adulto. Sin admin Django, sin afectar otras unidades/grupos y con pruebas por URL directa.

### R02–R04 — Mantenibilidad después del CRUD

- **R02:** dividir `PersonaForms.tsx`, `PersonasPages.tsx`, `PersonaDetailPages.tsx`, `ProgresionPages.tsx` y `StructuralForms.tsx` en páginas por ruta; mover tests con ellas. Mantener schemas/keys/contratos del dominio y extraer solo reutilización real. Sacar consultas del módulo de mutaciones cuando corresponda.
- **R03:** rutas por dominio en `app/routes/`; centralizar composición de auth/layout sin romper el acceso directo autorizado de apoderados a beneficiarios. Distinguir el contenedor `PersonasPage` local de `App.tsx` del listado homónimo. Lazy-loading por imports estáticos de páginas/dominios, fallback accesible y error recuperable de carga; medir bundle contra B00, sin objetivo arbitrario ni imports eager que anulen la división.
- **R04:** extraer estilos base/tokens, shell, auth y formularios manteniendo clases y orden de cascada al principio. Retirar `.gitkeep` redundantes y directorios vacíos confirmados. Revisar consumidores productivos/tests de `RightPanel`, `MobileSearchOverlay` y listado `PersonasPage` antes de retirar; no borrar el contenedor de rutas por coincidencia de nombre.
- **Aceptación:** mismos contratos, URLs, layout, RBAC, guards de formularios y fotos privadas; medición de carga y pruebas responsive sin regresiones. Evitar mezclar movimientos masivos con cambios funcionales.

## 6. Roadmap posterior preservado (Entregas 13–19)

No iniciar implementación con sus decisiones abiertas. Mantener orden de despliegue E13 → E19 del plan heredado; contratos/investigación pueden prepararse antes sin desplazar el CRUD prioritario. La refactorización P1 no convierte estas iniciativas en parte de las altas/bajas.

| ID / prioridad | Alcance sintetizado | Gate y aceptación mínima |
|---|---|---|
| E13 / P1 — Formación | API `/api/v1/formacion/grados/` y `registros/`, historial, fecha no futura, unicidad activa, lista/ficha/alta y KPI consistente. Staff administra catálogo; responsable registra adultos de su grupo | CRUD estabilizado; definir alcance, evidencias, emisor/vencimiento. Primera versión sin adjuntos; no duplicar grados activos ni exponer otros grupos |
| E14 / P1 — Auditoría | 14A historial/comparación paginados con DTO seguro, no tablas internas; 14B eventos append-only de acceso a archivos permitidos/denegados; 14C reversión allowlist con motivo y concurrencia, escribiendo revisión nueva | Política PII histórica y visibilidad tras traslados. No revertir archivos, bajas ni relaciones complejas; no URLs/paths/tokens/RUT en eventos. Revalidar reglas actuales; apoderados sin historia de terceros/progresiones |
| E15 / P1 — Storage privado S3 | Bucket privado/IAM mínimo/cifrado, descargas autorizadas, migración con conteo/tamaño/checksum y rollback; mantener serializers sin URLs de storage | Definir proveedor/región/retención/backups y broker frente a URL firmada de TTL breve. No cachear blobs/URLs; revocación impide nuevas emisiones. Emisión de URL no prueba descarga final |
| E16 / P2 — Drag-and-drop | Mejora sobre comando de reasignación existente, no nuevas reglas; conservar formulario, teclado/móvil, anuncios de resultado/cancelación; sin optimismo | Reasignación/bajas estables. Destinos autorizados y compatibles; todo movimiento posible sin puntero; manipular `DataTransfer` no altera permisos |
| E17 / P2 — Importaciones | CSV versionado sin adjuntos, staging privado por lote/fila, dry-run, aplicar/cancelar, plantilla y errores minimizados; servicios B11, no `bulk_create()` de dominio | Definir tipos y atomicidad (propuesta: fila autocontenida). Límites de tamaño/filas/encoding/tiempo, duplicados e idempotencia. Staff/representante autorizado; reintento no duplica y lote ajeno no revela PII |
| E18 / P2 — Reportes/exportación | Miembros por unidad, adultos con/sin formación, apoderados/RN-06 y agregados distrito/zona para staff; selectors scoped sin N+1 y DTOs específicos | Definir campos/volumen por rol; exportar es permiso distinto de leer. CSV/PDF privados, temporales, auditados y contra formula injection; jobs con doble autorización si volumen lo exige; totales consistentes |
| E19 / P2 — Guardian | Migración interna detrás de `access.py`, backfill idempotente desde consejo/asignaciones/relaciones, reconciliación e invalidación de permisos derivados | Matriz estable y paridad de view/create/change/deactivate/restore/download/import/export/history/revert. Transición por intersección, nunca fallback permisivo; mantener scopes en listas y contratos públicos |

### Requisitos de producto preservados sin entrega comprometida

No desaparecen al archivar la especificación, pero requieren refinamiento antes de entrar a implementación:

- **F-GOB / P2 — Gobernanza y organización:** completar UI de gestión de grupos (nombre único, zona/distrito coherentes, tipo/religión, domicilio/comuna, geolocalización opcional, logo y vigencia); instituciones patrocinantes, contactos y convenios/vencimientos; consejo/acta y nombramiento/reemplazo de responsable; comité/cargos y RN-07; verificación RN-01 y bootstrap seguro. Usar relaciones reales de modelos, no referencias históricas a `Persona.rol`.
- **F-CAT / P2 — Catálogos administrativos:** UI de zonas/distritos/ramas para staff; rangos, composición y nomenclaturas (seisenas/patrullas/equipos); lectura API/seed ya existe. No asumir que el admin Django equivale a UI React completa.
- **F-PORTAL / sin prioridad asignada:** asistencia simple, calendario, autorización de actividades y comunicación interna mencionados en la visión original. Sin contratos operativos actuales: no activar controles ni incorporar chat, notificaciones o integraciones como efecto lateral.
- **F-OPS / P1 — Calidad y operación:** evaluar CI reproducible para los checks existentes, presupuesto de bundle y documentación/OpenAPI de contratos reales; no declararlos existentes por aparecer en un checklist antiguo. Workers, OCR o antivirus requieren requisitos propios.
- Fuera de alcance sin nueva política: eliminación física general/anonimización legal, reversión genérica e importación de adjuntos. Retención aprobada es prerrequisito para cualquier purga futura.

## 7. Definición de terminado y evidencias

Por ticket, ejecutar los checks relevantes y registrar resultados reales, fecha y restricciones del entorno. Un mock frontend no demuestra seguridad del backend y SQLite no demuestra bloqueos PostgreSQL.

**Backend** (entorno local preparado; Django no carga `.env` automáticamente):

```bash
source .venv/bin/activate
set -a && source .env && set +a
python backend/manage.py check
python backend/manage.py makemigrations --check
python backend/manage.py test api.tests
python backend/manage.py test
```

Con servicios de desarrollo en ejecución, validar también en PostgreSQL:

```bash
docker compose exec backend python manage.py makemigrations --check
docker compose exec backend python manage.py test
```

**Frontend** (Node 24.16.0):

```bash
npm --prefix frontend run test:run
npm --prefix frontend run lint
npm --prefix frontend run build
git diff --check
```

**Checklist de cierre:**

- RBAC positivo/negativo, opciones y detalle; otra unidad de la misma rama/otro grupo, colaboradores, roles híbridos y usuario sin Persona; IDs manipulados sin filtración de existencia/PII.
- Transacción/rollback, concurrencia, archivos, historial con actor, migraciones y datos previos. Reactivación y sesión efectiva cuando corresponda; sin saltarse servicios por endpoints base.
- Login → refresh rotado/reintento único → `/me` → logout; refresh fallido limpia sesión/caché. Certificados y fotos nunca públicos.
- Estados de error, invalidación y pérdida de alcance; formularios sucios, doble envío, teclado/diálogos/foco/contraste y viewports indicados. No prometer WCAG por tests unitarios solamente.
- Hardening afectado: ejecutar `backend/scripts/check_deploy.sh` en el entorno documentado con configuración productiva real y secretos no versionados; probar `429` cuando aplique. Compose no es configuración de producción.
- Sin `.env`, media, PDFs, bases locales, resultados de importación, tokens o URLs privadas en commits. No borrar volúmenes locales para validar.
- Revisión independiente fullstack para cambios que crucen API/RBAC/UI o sean sensibles. Para refactor solo frontend, revisión frontend; separar correcciones de movimientos.
- Ticket actualizado con evidencia y pendientes explícitos; no marcar un CRUD completo si falta su baja/reactivación segura.

## 8. Archivo y trazabilidad documental

Los originales se conservan con aviso histórico, sin reescribir su contenido técnico. Sus enlaces relativos entre sí siguen resolviendo dentro de `archivo/`. No usarlos como autoridad de estado actual ni duplicar allí futuras actualizaciones.

| Documento archivado | Contenido vigente consolidado aquí |
|---|---|
| [project-spec.md](archivo/project-spec.md) | Objetivo, entidades/reglas RN, matriz, backlog de gobernanza y funcionalidades no comprometidas |
| [implementation-plan-backend-api-spec.md](archivo/implementation-plan-backend-api-spec.md) | Línea base API, invariantes, JWT/RBAC, auditoría y gates backend |
| [frontend-implementation-plan-spec.md](archivo/frontend-implementation-plan-spec.md) | Base frontend 0–10, auth, formularios, capacidades, pruebas y roadmap pendiente |
| [frontend-ui-responsive-context-spec.md](archivo/frontend-ui-responsive-context-spec.md) | Identidad visual, shell, responsive, accesibilidad y límites del template legacy |
| [post-entrega-10-implementation-plan-spec.md](archivo/post-entrega-10-implementation-plan-spec.md) | B11/B12 ampliados, E13–E19 y gates de privacidad/operación |

Las marcas históricas «CRUD implementado» describían operaciones base, no garantizan alta compuesta, baja lógica o autorización para todos los roles. El scaffold global `pages/components/utils/auth` del plan inicial no es la arquitectura objetivo: mantener feature-first. Para ejecutar el proyecto, usar README y configuración actual, no puertos o comandos históricos del archivo.
