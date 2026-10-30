# Requerimientos: Sistema de Gestión para Grupos Scouts de Chile (Sistema SCOUTS-GESTOR )

> **Archivo histórico (2026-10-30).** Documento conservado como referencia; puede incluir propuestas o estados superados. La fuente activa de contratos, decisiones y trabajo pendiente es [../backlog.md](../backlog.md).

## Stack Tecnológico:

* Backend (Django + DRF + JWT)
* Frontend (React 19 + Vite + TypeScript)
* Base de Datos (PostgreSQL en Docker, SQLite local si no hay `POSTGRES_DB`)
* Desarrollo local contenerizado con Docker Compose: servicios Django, React/Vite y PostgreSQL.

## Estado actual de implementacion

El roadmap detallado de Entregas 11 a 19 vive en `post-entrega-10-implementation-plan-spec.md`.

* Backend/API implementado hasta Etapa 8: autenticacion JWT, catalogos, grupos, personas, unidades, dashboard, RBAC simple y auditoria/trazabilidad con `django-simple-history`.
* Frontend implementado hasta Entrega 10: health, login, sesion, `/me`, logout, refresh automatico, `AppShell` con RBAC visual, dashboard, grupos, listados, fichas, formularios de personas, unidades, subgrupos, membresias, asignaciones adultas, archivos y progresiones; incluye accesibilidad, guards UX y estados de error normalizados.
* `formacion` tiene modelos/migraciones, pero `/api/v1/formacion/` sigue sin endpoints funcionales.
* Entorno Docker: `backend` corre en host `8007`, `frontend` en `5173`, PostgreSQL publica `5432`, y `backend` ejecuta migraciones + `seed_catalogos` al iniciar.
* Frontend local requiere Node `24.16.0`; Vite proxy envia `/api` y `/media` a `http://localhost:8007`.

## Roadmap inmediato: Entregas 9 y 10 (implementadas)

La Entrega 9 se divide en 9A-9D para habilitar escrituras de forma segura y revisable:

* **9A (implementada):** hardening de mutaciones reasignables, detalles con PII por actor, entrega autenticada de fotos/certificados y auditoria tecnica con `django-simple-history`.
* **9B (implementada):** infraestructura React de formularios con Zod, React Hook Form, errores DRF, rutas de detalle, perfil propio, foto privada y accesibilidad.
* **9C (implementada):** edicion de personas y beneficiarios existentes, foto, renovacion/descarga controlada de certificados y progresiones.
* **9D (implementada):** unidades, subgrupos, membresias y asignaciones adultas mediante formularios accesibles.
* **10 (implementada):** cierre tecnico de frontend, accesibilidad WCAG 2.2 AA, hardening de configuracion productiva y pruebas de throttling.

Decisiones vigentes:

* No se incluyen aun altas compuestas de Persona con perfiles, eliminaciones fisicas generales, drag-and-drop, UI de historial, formacion ni `django-guardian`.
* Certificados: descarga solo para staff/superuser y responsable del grupo correspondiente.
* Apoderados: editan sus propios datos personales y no acceden a progresiones.

## VISION
Crear una plataforma digital integral para la gestión de los grupos scout de Chile, centralizando la información de unidades, responsables y beneficiarios. El sistema permitirá una administración eficiente, garantizando la trazabilidad y el cumplimiento de normativas internas, al tiempo que fortalecerá la coordinación entre los distintos niveles y ramas del movimiento scout.


### **Módulo 1: Organización y Gobernanza (Entidades Legales)**

**1.1. Grupo Scout (Entidad Legal Completa)**
*   **CRUD de Grupos:**
    *   `Nombre Oficial` (único, string)
    *   `Distrito` (Catálogo precargado de ASI)
    *   `Zona` (Catálogo precargado de ASI)
    *   `Tipo de Grupo`: Confesional / Pluriconfesional (con campo opcional `Religión` si es Confesional)
    *   `Estado de Vigencia`: Activo / Suspendido / Disuelto
    *   `Mínimo de Miembros (Calculado)`: **Regla de negocio:** `>= 20` (suma de beneficiarios activos + adultos activos). El sistema debe alertar si baja de 20.
    *   `Lugar de Funcionamiento`: Dirección, Comuna, Referencia (Geolocalización opcional)
*   **Institución Patrocinante:**
    *   Nombre, Tipo (Escuela, Parroquia, Junta de Vecinos, etc.)
    *   Datos de contacto del representante.
    *   Fecha de inicio y fin del convenio (alertas de vencimiento).
*   **Consejo de Grupo:**
    *   Relación con el Responsable de Grupo (FK a `Persona.rol = 'RESP_GRUPO'`).
    *   Acta digital de nombramiento (subida de PDF).
*   **Comité de Grupo (Padres):**
    *   Roles: Presidente, Secretario/a, Tesorero/a.
    *   Cada rol lo ocupa un Apoderado (FK a `Apoderado`).

---

### **Módulo 2: Gestión de Personas y Roles (Personas Unificadas)**

**2.1. Modelo Unificado de Persona (Herencia o Perfiles)**
*   `RUT` (único, validación chilena)
*   `Nombres`, `Apellidos`, `Fecha de Nacimiento`, `Sexo` (Masculino/Femenino/No binario/Otro), `Dirección`, `Teléfono`, `Email`
*   `Foto` opcional (archivo subido al backend): formatos permitidos JPG, PNG o WebP; tamaño máximo 2 MB.
*   `Estado`: Activo / Inactivo (baja lógica)
*   **Rol Principal (Polimórfico):** La misma persona puede ser:
    *   **Beneficiario** (niño/a, adolescente)
    *   **Adulto** (Guía/Dirigente/Apoderado/Responsable Grupo) -> Obligatorio: `Certificado de Inhabilidades` (archivo PDF + fecha de vigencia). El sistema no permite registrar a un adulto sin este certificado vigente.
        *   Regla implementada: un `Adulto` debe ser mayor o igual a 18 años.
        *   Regla implementada: si una persona ya es `Beneficiario`, no puede registrarse como adulto con rol de dirigencia (`GUIA`, `DIRIGENTE`, `RESP_GRUPO`).
    *   **Apoderado** (puede no ser adulto guía)
        *   Regla implementada: al crear/actualizar un `Adulto` con rol principal `APODERADO`, el perfil `Apoderado` se crea automáticamente.

**2.2. Beneficiario (hereda de Persona)**
*   `Rama Actual` (FK a Rama)
*   `Unidad` (FK a Manada/Tropa/Compañía/Avanzada/Clan)
*   `FechaIngreso` al movimiento
*   `Progresión Scout` se registra como historial periódico en tabla aparte, no como texto único del beneficiario.
    *   Cada registro tiene beneficiario, fecha, tipo, texto y una o más áreas de desarrollo.
    *   Tipos: Inicio Ciclo, Durante el ciclo, Final de Ciclo.
    *   Áreas de desarrollo: Corporalidad, Creatividad, Carácter, Afectividad, Sociabilidad, Espiritualidad.

**2.3. Apoderado (hereda de Persona)**
*   Relación con Beneficiario: `Parentesco` (Padre, Madre, Tutor, Abuelo, etc.)
*   `Autoriza salidas a terreno` (Checkbox + fecha de autorización)
*   `Es miembro del Comité` (Boolean + rol en comité)
*   Regla implementada: un `Apoderado` debe ser mayor o igual a 18 años.

---

### **Módulo 3: Estructura Organizativa (Ramas y Unidades)**

**3.1. Catálogo de Ramas (Configurable por Admin)**
*   Rama: Bandada (Golondrinas), Manada, Compañía, Tropa, Avanzada, Clan
*   `Rango Etario Mínimo` / `Máximo` (configurable)
*   `Composición permitida`: Mixta / Solo Hombres / Solo Mujeres
*   `Nomenclatura de subgrupos`:
    *   Manada -> Seisenas
    *   Tropa/Compañía -> Patrullas
    *   Avanzada -> Unidades
    *   Clan -> Equipos/Clanes

**3.2. Unidad (instancia concreta de una Rama dentro de un Grupo)**
*   `Grupo Scout` (FK)
*   `Rama` (FK)
*   `Nombre de la Unidad` (Ej: "Manada Corazón de León")
*   `Tipo composición` (hereda de la rama, pero se puede forzar en admin)
*   `Estado`: Activa / Inactiva
*   `Cupo máximo` (opcional)

**3.3. Subgrupos (Seisenas/Patrullas/Unidades/Equipos)**
*   `Nombre` (Ej: "Seisena Roja")
*   `Unidad Padre` (FK a Unidad)
*   `Miembros` (lista de Beneficiarios)
*   `Guía/Patrullero/Líder juvenil` (Beneficiario con rol dentro del subgrupo)

---

### **Módulo 4: Equipo de Adultos (Guias y Dirigentes)**

**4.1. Rol de Adulto en Unidad**
*   Cada `Unidad` tiene un equipo de adultos:
    *   `Responsable de Unidad` (1 por unidad, puede ser Hombre o Mujer según la rama)
    *   `Asistentes` (N ilimitado)
    *   `Colaboradores` (padres/apoderados que ayudan sin ser dirigentes formados)

**4.2. Formación Scout (Grado)**
*   Tabla `GradoFormacion`:
    *   Nivel: (Básico, Intermedio, Avanzado, Woodbadge, etc.)
    *   Especialidad: (Manada, Tropa, Clan, Gestión, etc.)
*   Cada adulto (Guía/Dirigente) tiene uno o varios grados de formación.
*   `Fecha de obtención` del grado.

**4.3. Responsable de Grupo**
*   Es un `Adulto` con rol = `RESP_GRUPO`.
*   Puede ser también `Responsable de Unidad` (modelado como relación 1:1 opcional).
*   Es miembro nato del `Consejo de Grupo`.

---

### **Módulo 5: Reglas de Negocio y Validaciones**

*   **RN-01:** Un `Grupo Scout` debe tener al menos 1 Rama activa (configurable en admin).
*   **RN-02:** El `Mínimo de Miembros` (20) se calcula automáticamente: `total_beneficiarios_activos + total_adultos_activos`. Si es <20, el grupo pasa a estado "Observación".
*   **RN-03:** Un `Adulto` no puede ser asignado a una `Unidad` si su `Certificado de Inhabilidades` está vencido.
*   **RN-04:** La `Composición` de una unidad debe respetar la regla de género configurada (ej: Tropa solo hombres → no se puede asignar una Guía mujer).
*   **RN-05:** Un `Beneficiario` no puede pertenecer a una `Unidad` si su edad está fuera del `Rango Etario` de la rama (alerta, no bloqueo estricto por casos especiales).
*   **RN-06:** Todo `Beneficiario` debe tener al menos 1 `Apoderado` asociado.
*   **RN-07:** El `Comité de Grupo` solo puede estar compuesto por `Apoderados` de beneficiarios activos.
*   **RN-08:** Un `Adulto` debe ser mayor o igual a 18 años.
*   **RN-09:** Si una persona es `Beneficiario`, no puede asumir rol de dirigencia (`GUIA`, `DIRIGENTE`, `RESP_GRUPO`) como `Adulto`.
*   **RN-10:** Cuando `Adulto.rol_principal = APODERADO`, el perfil `Apoderado` debe existir (creación automática si no existe).
*   **RN-11:** Un `Apoderado` debe ser mayor o igual a 18 años.

---

### **Módulo 6: Endpoints Críticos para API (Django REST Framework)**

*   `GET /api/v1/grupos/` → Lista de grupos con conteo de miembros y estado de vigencia.
*   `POST /api/v1/grupos/{id}/calcular-minimo/` → Trigger para recalcular mínimo de miembros.
*   `GET /api/v1/grupos/{id}/estructura/` → Devuelve el árbol: Grupo → Ramas → Unidades → Subgrupos → Miembros, con alertas etarias RN-05. Staff/superuser y responsable de grupo reciben el árbol completo; adultos de unidad solo reciben sus unidades asignadas y sus datos asociados.
*   Los listados de personas, adultos, beneficiarios, apoderados y unidades usan paginación y filtros server-side según alcance RBAC, y exponen solo PII mínima de lectura.
*   `POST /api/v1/personas/validar-rut/` → Validación instantánea.
*   `POST /api/v1/personas/` y `PATCH /api/v1/personas/{id}/` → CRUD de persona; soporta `multipart/form-data` para subir `foto`.
*   `GET /api/v1/personas/areas-desarrollo/` → Catálogo de áreas de desarrollo para progresión scout.
*   `GET/POST /api/v1/personas/progresiones/` → Historial periódico de progresión scout por beneficiario.
*   `GET /api/v1/dashboard/grupo/{id}/` → KPIs: total miembros, % adultos con formación, % beneficiarios con apoderado activo, y alertas de cumpleaños en los próximos 7 días.

---

### **Módulo 6.1: Seguridad y Alcance de Datos (RBAC Simple)**

*   Capa RBAC previa a `django-guardian`, compatible con migración futura a permisos por objeto.
*   Alcance por usuario:
    *   `is_superuser` / `is_staff`: acceso total.
    *   Responsable de grupo: solo su `GrupoScout` vía `ConsejoGrupo`.
    *   Responsable/dirigente de unidad: solo su `Unidad` vía `AdultoUnidadRol`.
    *   Apoderado: solo su propia persona/apoderado y beneficiarios relacionados vía `ApoderadoBeneficiario`.
*   Permisos DRF esperados:
    *   `CanAccessGrupo`.
    *   `CanAccessUnidad`.
    *   `CanAccessPersona`.
*   Los listados deben filtrar `get_queryset()` por alcance; no basta con validar permisos por objeto en detalle.
*   Las fotos de persona y certificados deben respetar el mismo alcance que la entidad dueña del archivo.
*   Los certificados de inhabilidades no se exponen como URL en serializers de lectura ni se sirven desde `/media/` en desarrollo.
*   Decisiones funcionales de alcance:
    *   Responsable de grupo: puede crear/editar todos los datos de su grupo.
    *   Adulto de unidad con rol `RESPONSABLE` o `ASISTENTE`: puede editar beneficiarios y progresiones de su unidad.
    *   Adulto de unidad con rol `COLABORADOR`: solo lectura sobre su unidad.
    *   Apoderado: puede editar solo sus datos personales y solo ver los datos del beneficiario relacionado.
    *   Dashboard de grupo: visible para adultos de unidad del grupo.
*   Endurecimiento RBAC (post-transicion):
    *   Se elimina la compatibilidad para usuarios autenticados sin `Persona` vinculada.
    *   Todo usuario operativo no-staff debe tener `Persona.usuario` asociado para acceder a datos de dominio.
    *   `is_staff`/`is_superuser` pueden operar sin `Persona` como excepcion explicita de administracion.

---

### **Módulo 7: Frontend React (Vistas Mínimas Requeridas)**

Estado actual frontend:

* `frontend/src/api/`: cliente Axios, tipos de envelope API y APIs de health, auth, grupos y dashboard.
* `frontend/src/features/auth/`: login, `AuthProvider`, `useAuth`, `RequireAuth`, manejo de tokens, refresh automatico y logout.
* `frontend/src/app-shell/`: base visual autenticada inspirada en `sitio/default.html` con header, sidebar, contenido principal, navegacion mobile y footer mobile.
* `frontend/src/features/dashboard/`: dashboard inicial con KPIs, cumpleanos, estados de carga/error y seleccion de grupo cuando existe mas de uno accesible.
* `frontend/src/features/grupos/`: listado paginado y filtrable, ficha de grupo y arbol de estructura visible con alertas RN-05.
* `frontend/src/features/personas/` y `frontend/src/features/unidades/`: listados paginados de lectura con filtros, estados consistentes y PII mínima.
* `frontend/public/images/`: imagenes publicas del frontend (`scout.png`, `login-bg.jpg`).
* `sitio/` es solo referencia visual; no se deben importar sus scripts jQuery/Bootstrap/Owl ni su CSS legacy completo en Vite.

**7.1. Panel de Admin (Superusuario ASI / Regional)**
*   CRUD de Distritos, Zonas, Ramas (rangos etarios, composición).
*   Reportes agregados por Zona/Distrito.

**7.2. Panel de Grupo (Responsable de Grupo)**
*   Dashboard del Grupo.
*   Gestión de Miembros (ABM de Personas, asignación de roles).
*   Gestión de Unidades y Subgrupos (arrastrar y soltar beneficiarios entre subgrupos).
*   Gestión de Comité de Grupo y Consejo.
*   Subida y control de vencimiento de certificados.
*   Reportes: Listado de miembros por unidad, adultos por formación, apoderados por beneficiario.

**7.3. Panel de Unidad (Responsable de Unidad)**
*   Vista de su unidad (lista de beneficiarios y subgrupos).
*   Registro de asistencia (simple).
*   Progresión scout (anotar hitos, fechas de promesa, etc.).
*   Comunicación interna (chat o muro simple).

**7.4. Portal del Apoderado**
*   Ver datos de su hijo/a (beneficiario).
*   Autorizar actividades (futuro).
*   Ver calendario del grupo.
*   Actualizar sus propios datos de contacto.

---

### **Recomendaciones Técnicas Adicionales**

* Permisos:** Evaluar `Django Guardian` como migracion posterior cuando la matriz RBAC actual este estable; mientras tanto `api/v1/access.py` es la fachada de autorizacion.
* Seguridad:** Los certificados de inhabilidades deben almacenarse fuera de la carpeta estática (ej: S3 o media protegida) y no ser accesibles públicamente.
* Auditoría:** Usa `django-simple-history` para rastrear quién cambió el estado de un miembro o asignó un rol.
* Docker:** El entorno de desarrollo puede levantarse con `docker compose up --build`; Django corre en host `8007`, Vite en `5173`, PostgreSQL se publica en host `5432`, y el servicio `backend` ejecuta migraciones + `seed_catalogos` antes de iniciar.
