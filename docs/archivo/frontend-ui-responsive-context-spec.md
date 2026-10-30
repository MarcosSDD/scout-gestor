# Frontend UI Responsive Context Spec

> **Archivo histórico (2026-10-30).** Documento conservado como referencia; puede incluir propuestas o estados superados. La fuente activa de contratos, decisiones y trabajo pendiente es [../backlog.md](../backlog.md).

Este documento define el contexto visual y responsive a reutilizar desde `sitio/` para las vistas React de SCOUTS-GESTOR, manteniendo patrones de layout e interaccion, pero adaptando identidad visual a tonos verdes scout.

## Objetivo

- Reutilizar patrones de diseño y comportamiento responsive del template `sitio/`.
- Evitar copiar dependencias legacy (jQuery/Bootstrap JS) y reimplementar interacciones con estado React.
- Dejar una guia concreta para construir vistas consistentes (login, dashboard, grupos, personas, unidades).

## Estado actual

- Login implementado con layout inspirado en `sitio/login.html`: columna visual desktop, formulario centrado y version compacta mobile.
- App autenticada inicial implementada en `frontend/src/app-shell/`, inspirada en `sitio/default.html`.
- Paginas de error frontend implementadas para `403` y `404`, reutilizando el estilo de card centrada de sesion.
- Public images del frontend viven en `frontend/public/images/` (`scout.png`, `login-bg.jpg`).
- El CSS legacy de `sitio/css/style.css` no debe importarse en Vite; se replica el lenguaje visual con CSS propio en `frontend/src/index.css`.

## Fuentes Revisadas

- `sitio/default.html`
- `sitio/login.html`
- `sitio/index.html`
- `sitio/css/style.css`
- `sitio/css/style-rtl.css`
- `sitio/js/scripts.js`

## Estructura Base de Layout

Patron principal observado en paginas internas:

```text
main-wrapper
  nav-header
  navigation
  main-content
  right-chat
  app-footer
  app-header-search
```

Interpretacion para React:

- `AppShell` como contenedor principal.
- `AppHeader` fijo superior.
- `Sidebar` izquierda (desktop fija, mobile off-canvas).
- `MainContent` con scroll y espaciados segun breakpoint.
- `MobileBottomNav` para navegacion rapida en mobile.

Implementado:
- `AppShell` compone `AppHeader`, `Sidebar`, contenido principal y `MobileBottomNav`.
- `DashboardPage` ocupa el contenido inicial autenticado con KPIs reales y alertas de cumpleanos desde `/api/v1/dashboard/grupo/{id}/`.
- `ForbiddenPage` y `NotFoundPage` usan layout centrado con CTA de retorno a `/app`.
- Sidebar, header y nav mobile usan un modelo unico de navegacion filtrado por RBAC visual.
- Rutas placeholder protegidas usan textos de “proximamente” y no mencionan numeros de entrega en la UI.
- `GruposPage` y `GrupoDetailPage` implementan listado, ficha y estructura visible con cards responsive y arbol basado en `<details>/<summary>`.
- Personas y unidades usan listados responsive: filas en grid desktop que se reorganizan como cards, con filtros, paginacion y navegacion interna de personas. Esta capacidad de lectura corresponde a Entrega 8 (implementada).

## Patrones Reutilizables

### Header

- Header fijo con logo, perfil y acciones disponibles.
- Desktop: identidad y acciones de sesion disponibles.
- Mobile: boton de menu y sidebar off-canvas.

Implementado:
- Desktop: logo scout + texto `We Lemu` a la izquierda y acciones de sesion disponibles a la derecha.
- Mobile: logo compacto, boton de menu y sidebar off-canvas.

### Sidebar Izquierdo

- Secciones agrupadas con titulo (`nav-caption`) e items con icono.
- Item activo claramente distinguible.
- Soporte para badges numéricos.
- Estado colapsado en desktop.
- Estado off-canvas en mobile.

Implementado:
- Secciones `Gestion`, `Operativo` y `Cuenta` con iconos SVG estilo Feather.
- En `< 992px`, el sidebar entra como off-canvas controlado por estado React.
- Items filtrados segun `is_staff`, `is_superuser`, `responsable_grupo_ids`, `unidad_roles`, `is_apoderado` y `persona_id`.

### Main Content

- Tarjetas como unidad visual principal.
- Jerarquia por spacing, radios altos (`rounded-xxl`) y sombras suaves (`shadow-xss`).
- Plantillas de contenido recomendadas:
  - feed/listado,
  - KPIs,
  - formularios,
  - paneles de configuracion.

Implementado para dashboard inicial:
- Hero card con nombre del grupo, estado de vigencia y selector cuando hay multiples grupos accesibles.
- Grid de KPI cards con dos columnas en desktop y una columna en mobile.
- Barra de progreso CSS para porcentajes de formacion y apoderados activos.
- Card de alertas de cumpleanos con lista compacta y empty state.

### Panel contextual futuro

- El template contiene chat/contactos, pero SCOUTS-GESTOR no muestra panel de actividad hasta contar con contratos de alertas o tareas reales.
- Las acciones sin backend no se presentan como controles operativos.

### Login

- Layout dividido en desktop:
  - columna visual izquierda,
  - formulario centrado derecha.
- Layout compacto en mobile.
- Inputs con icono y CTA principal fuerte.

Implementado:
- Logo de grupo en header, imagen scout propia, input de password con boton mostrar/ocultar, errores accesibles y toast.

## Estados de Interaccion a Mapear en React

En `scripts.js` se alternan clases sobre DOM. En React estas clases deben derivar de estado.

```text
.navigation.nav-active            -> isSidebarOpen
.navigation.menu-active           -> isSidebarCollapsed
.main-content.menu-active         -> isSidebarCollapsed
body.theme-dark                   -> isDarkMode
body.color-theme-*                -> themeColor
body.loaded                       -> appLoaded
```

## Breakpoints y Reglas Responsive

Breakpoints base observados:

- `< 576px` mobile pequeno
- `< 768px` mobile
- `< 992px` tablet/mobile
- `>= 992px` desktop
- `>= 1200px` desktop amplio
- `>= 1400px` desktop grande

Reglas funcionales:

- En `< 992px`: sidebar off-canvas + nav inferior mobile.
- En `>= 992px`: sidebar fija y header completo.

## Sistema Visual Scout (Verde)

Paleta sugerida para adaptar el template:

- `--color-primary: #2E7D32`
- `--color-primary-dark: #1B5E20`
- `--color-accent: #66BB6A`
- `--color-soft-bg: #F1F8E9`
- `--color-success: #43A047`
- `--color-warning: #F9A825`
- `--color-danger: #C62828`

Aplicacion sugerida:

- Header, botones primarios, links activos: `primary`.
- Hover/focus: `primary-dark`.
- Fondos de modulos suaves: `soft-bg` + blanco.
- Badges de estado: `success/warning/danger`.

## Componentes React Objetivo

- `AppShell`
- `AppHeader`
- `Sidebar`
- `MobileBottomNav`
- `Card`
- `KpiCard`
- `AuthLayout`
- `LoginForm`
- `DashboardPage`

## Lo Que No Se Debe Copiar Tal Cual

- jQuery (`scripts.js`) y manipulacion directa de DOM.
- Owl Carousel legacy dependiente de jQuery.
- Bootstrap JS con `data-toggle`/`data-bs-toggle` mezclado.
- CSS monolitico sin modularizacion.

Nota verificada:
- Importar `sitio/css/style.css` o CSS de Owl en Vite puede romper el build por sintaxis legacy; copiar solo patrones visuales y reescribir estilos propios.

## Recomendaciones de Implementacion

- Mantener layout y comportamiento, reescribir interacciones con React hooks/context.
- Centralizar estado UI de shell en un store (Context o Zustand).
- Definir tokens CSS (`:root`) para colores, radios, sombras y spacing.
- Usar componentes accesibles para dropdowns/modales/menus (Headless UI).
- Aplicar reglas RBAC solo para UX en frontend; seguridad real en backend.

## Criterios de Aceptacion Visual (para primeras vistas)

- Header responsive consistente en desktop y mobile.
- Sidebar funcional (desktop fija + mobile off-canvas).
- Main content con cards coherentes al estilo base.
- Login responsive con identidad scout.
- Modo mobile usable con bottom navigation.
- Paleta verde aplicada sin romper contraste y legibilidad.

## Plan de Adopcion

1. Implementar `AppShell` (header + sidebar + main + mobile nav). Estado: implementado como base visual.
2. Aplicar tokens de color y tipografia scout. Estado: implementado en `frontend/src/index.css`.
3. Crear `AuthLayout` y `LoginForm` con estilo adaptado. Estado: login implementado.
4. Crear dashboard inicial y primeras KPI cards. Estado: implementado en `DashboardPage`, consumiendo `/api/v1/grupos/` y `/api/v1/dashboard/grupo/{id}/`.
5. Extender a vistas de grupos/personas/unidades manteniendo el mismo lenguaje visual. Estado: grupos, personas y unidades implementados en lectura con filtros y paginacion (Entrega 8); fichas individuales, perfil propio, estados de detalle y primitives accesibles de formulario (9B); formularios de Persona, Beneficiario, asignacion, certificado y progresiones (9C); paneles operativos de unidades, subgrupos, membresias y asignaciones adultas (9D); y skip link, dialogos nativos, foco, contraste y estados de error consistentes (Entrega 10).
