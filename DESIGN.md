# DESIGN — SCOUTS-GESTOR

Guía visual · versión 1.0 · 2026-11-05

## 1. Propósito y alcance

Conservar la identidad de Scout-Gestor y documentar un lenguaje visual consistente, tomando el template HTML5/CSS3 de `sitio/` como referencia. El verde identifica el producto; azul y morado amplían sus recursos visuales sin sustituirlo.

Este documento **no modifica la interfaz ni implementa modo oscuro**. Tampoco constituye un roadmap funcional: los contratos y prioridades siguen en [docs/backlog.md](docs/backlog.md).

Convenciones utilizadas:

- **Actual:** observado en el código del frontend; puede tener variantes según componente y breakpoint.
- **Referencia:** observado en `sitio/`; no implica que deba copiarse.
- **Propuesto:** regla objetivo para nuevas implementaciones, aún no aplicada al producto.

Las tablas de tokens nuevos y las recetas de componentes son **propuestas**, salvo indicación de estado actual. Ante diferencias, preservar el comportamiento existente hasta realizar una adopción explícita y validada.

### Principios

1. Identidad scout: verde dominante, superficies tranquilas, contenido legible y cercano.
2. Continuidad: mantener marca, navegación, formularios y estructura actual; no rediseñar por importar el template.
3. Jerarquía: una acción principal por sección, separación clara entre datos, ayuda y acciones.
4. Suavidad: cards redondeadas, sombras discretas y contornos limpios.
5. Accesibilidad: color acompañado por texto/iconos, foco visible y adaptación móvil.
6. Independencia técnica: no importar CSS monolítico, Bootstrap ni JavaScript legacy de `sitio/` en Vite.

## 2. Fuentes y trazabilidad

| Fuente | Uso en esta guía |
|---|---|
| [frontend/src/index.css](frontend/src/index.css) | Colores actuales, familias declaradas, formularios, botones, cards, shell y breakpoints |
| [frontend/index.html](frontend/index.html) | Entrada HTML; no declara carga de Montserrat/Roboto |
| [frontend/src/features/dashboard/KpiCard.tsx](frontend/src/features/dashboard/KpiCard.tsx) | Card KPI con tonos primary/success/warning y progreso opcional |
| [frontend/src/features/grupos/GrupoStateCard.tsx](frontend/src/features/grupos/GrupoStateCard.tsx) | Estados de error, acceso y reintento |
| [sitio/css/style.css](sitio/css/style.css) | Escalas utilitarias, colores azul/morado, radios y reglas `.theme-dark` |
| [sitio/index.html](sitio/index.html) | Landing de demostración: no confundir sus titulares grandes con la interfaz administrativa |
| [sitio/default-settings.html](sitio/default-settings.html) | Cabecera, búsqueda, iconos circulares y notificaciones |
| [docs/archivo/frontend-ui-responsive-context-spec.md](docs/archivo/frontend-ui-responsive-context-spec.md) | Antecedente histórico de adaptación del template; no contrato activo |

`sitio/css/style.css` está minificado y contiene reglas repetidas y dependientes de contexto. Para una futura implementación, inspeccionar estilos computados de las páginas representativas —login, grupos, perfiles y configuración— antes de copiar una medida. La landing usa reglas propias: por ejemplo, su `.rounded-3` es 15 px, mientras el CSS compartido declara `.rounded-3` como `.3rem`.

## 3. Paleta de colores

### 3.1 Identidad actual: conservar

| Variable actual | Valor | Función |
|---|---|---|
| `--color-primary` | `#2E7D32` | Verde de marca |
| `--color-primary-dark` | `#1B5E20` | Acción principal y énfasis |
| `--color-accent` | `#66BB6A` | Acento decorativo verde |
| `--color-soft-bg` | `#F1F8E9` | Superficie verde suave |
| `--color-success` | `#43A047` | Estado positivo; no asumir contraste para texto blanco pequeño |
| `--color-warning` | `#F9A825` | Advertencia; acompañar con texto oscuro |
| `--color-danger` | `#C62828` | Error y acción destructiva |
| `--color-text` | `#111111` | Texto principal |
| `--color-grey-700` | `#495057` | Texto secundario legible |
| `--color-grey-900` | `#212529` | Texto de alto énfasis |
| `--color-muted` | `#ADB5BD` | Existente; no usar como texto informativo sobre blanco |
| `--color-border` | `#EEEEEE` | Separadores decorativos, no único límite de un control |
| `--color-surface` | `#FFFFFF` | Cards y superficies |

Hay colores directos fuera de estas variables, como `body { color: #515184; }`. Los tokens actuales no describen por sí solos todo el resultado renderizado.

### 3.2 Ampliación azul y morada — propuesta

| Token nuevo | Valor | Origen / uso |
|---|---|---|
| `--color-blue` | `#1E74FD` | Primario de `sitio`; aquí solo acento complementario |
| `--color-blue-strong` | `#2754E6` | Info de `sitio`; enlaces informativos y texto sobre azul suave |
| `--color-blue-soft` | `#E8F1FA` | `.bg-lightblue` del template; badges y bloques informativos |
| `--color-purple` | `#673BB7` | Secundario del template; categorías y acentos |
| `--color-purple-strong` | `#542E98` | Propuesto para hover/énfasis morado |
| `--color-purple-soft` | `#F0EAF8` | Propuesto para superficies moradas suaves |

Reglas de uso:

- Verde: acción principal, selección de navegación y marca.
- Azul: información, ayudas, enlaces contextuales y gráficos secundarios.
- Morado: categorías, insignias o agrupaciones; no asignarlo a un rol o permiso sin decisión funcional.
- Rojo/ámbar/verde de estado mantienen su significado; no usar azul o morado para disimular errores.
- No colorear toda una página de azul/morado ni introducir un degradado morado como identidad global.
- En una card, preferir un único acento sobre superficie neutra. En gráficos, sumar etiquetas o patrones; nunca depender solo del color.

### 3.3 Tokens semánticos por tema — propuesta

Estos nombres describen función, no un tono fijo. Los colores de marca de la sección anterior se conservan como primitivas.

| Token | Claro | Oscuro | Aplicación |
|---|---|---|---|
| `--ui-bg` | `#F5F7FB` | `#1A2236` | Fondo general |
| `--ui-surface` | `#FFFFFF` | `#293145` | Card, header, diálogo |
| `--ui-surface-raised` | `#FFFFFF` | `#344057` | Superficie elevada |
| `--ui-text` | `#111111` | `#F3F5FA` | Texto principal |
| `--ui-text-secondary` | `#495057` | `#C3CBD9` | Descripción y metadatos |
| `--ui-border` | `#DEE5DF` | `#46536A` | Separador decorativo |
| `--ui-control-border` | `#68736C` | `#8995A8` | Contorno identificable de controles |
| `--ui-primary` | `#1B5E20` | `#81C784` | Acción sólida principal |
| `--ui-on-primary` | `#FFFFFF` | `#172019` | Texto/icono sobre acción principal |
| `--ui-link` | `#2754E6` | `#8CB8FF` | Enlace, con subrayado en texto corrido |
| `--ui-purple` | `#673BB7` | `#C4A7EF` | Acento morado legible sobre superficie |
| `--ui-focus` | `#166534` | `#81C784` | Anillo de foco sobre superficies neutras |

### 3.4 Contraste comprobado

Ratios calculados con luminancia relativa sRGB, colores opacos, redondeados a dos decimales. Estos pares superan 4.5:1 para texto normal, salvo los marcados como insuficientes. No certifican automáticamente una pantalla ni estados con opacidad.

| Primer plano / fondo | Ratio | Decisión |
|---|---:|---|
| `#FFFFFF` / `#2E7D32` | 5.13:1 | Apto para texto de botón |
| `#FFFFFF` / `#1B5E20` | 7.87:1 | Acción principal actual |
| `#FFFFFF` / `#1E74FD` | 4.22:1 | **No** para texto normal pequeño; usar azul fuerte o superficie suave |
| `#2754E6` / `#E8F1FA` | 5.26:1 | Información azul |
| `#673BB7` / `#F0EAF8` | 6.18:1 | Badge morado |
| `#FFFFFF` / `#673BB7` | 7.28:1 | Variante morada sólida |
| `#495057` / `#FFFFFF` | 8.18:1 | Texto secundario claro |
| `#ADB5BD` / `#FFFFFF` | 2.07:1 | **No** para ayuda, placeholder esencial o metadatos |
| `#F3F5FA` / `#1A2236` | 14.52:1 | Texto sobre fondo oscuro |
| `#F3F5FA` / `#293145` | 11.89:1 | Texto sobre card oscura |
| `#C3CBD9` / `#293145` | 7.94:1 | Texto secundario oscuro |
| `#81C784` / `#293145` | 6.44:1 | Énfasis verde oscuro |
| `#8CB8FF` / `#293145` | 6.43:1 | Enlace oscuro |
| `#C4A7EF` / `#293145` | 6.25:1 | Acento morado oscuro |
| `#172019` / `#81C784` | 8.30:1 | Botón principal oscuro |

Contornos propuestos: `#68736C` sobre blanco obtiene 4.93:1; `#8995A8` sobre `#293145`, 4.28:1. Superan 3:1 para límites funcionales de controles en esos fondos. Recalcular sobre otras superficies, especialmente elevadas, hover y errores.

## 4. Tipografía

### Base actual y referencia

Scout-Gestor declara `--font-sans: Montserrat, system-ui, ...` y `--font-body: Roboto, system-ui, ...`. Mantener ambas familias: Montserrat para identidad, títulos y acciones; Roboto para lectura y descripciones.

**Declarar una familia no garantiza su carga:** `frontend/index.html` no incluye enlaces a estas fuentes y el CSS revisado no contiene `@font-face` ni `@import`. Verificar la fuente efectivamente renderizada antes de comparaciones visuales. Una adopción futura deberá resolver archivos, licencias y pesos disponibles; evitar nuevas dependencias externas por defecto.

El template incluye Montserrat, Roboto, Open Sans y Fredoka One. **No incorporar Open Sans ni Fredoka One**: preservar la marca actual, no el logotipo de la demo.

### Escala objetivo — propuesta

Equivalencias con raíz de 16 px; no fijar el tamaño raíz para impedir preferencias del usuario.

| Token | rem / px | Peso | Interlineado | Uso |
|---|---|---|---|---|
| `--text-xs` | `.75rem` / 12 | 500 | 1.5 | Metadatos secundarios, no texto principal |
| `--text-sm` | `.875rem` / 14 | 400–600 | 1.5 | Ayuda, tablas, etiquetas |
| `--text-md` | `1rem` / 16 | 400 | 1.5 | Cuerpo y controles nuevos |
| `--text-lg` | `1.125rem` / 18 | 600 | 1.4 | Introducción o subtítulo |
| `--text-xl` | `1.25rem` / 20 | 700 | 1.3 | Título de card |
| `--text-2xl` | `1.5rem` / 24 | 700 | 1.25 | Título de sección |
| `--text-3xl` | `2rem` / 32 | 700 | 1.2 | Título de página |
| `--text-display` | `clamp(2rem, 5vw, 3.4rem)` | 700 | 1.1 | Hero excepcional, no todas las fichas |

Referencia de `sitio`: `.font-xsssss` 10 px, `.font-xssss` 12 px, `.font-xsss` 14 px, `.font-xss` 16 px, `.font-xs` 18 px, `.font-xl` 28 px y `.font-xxl` 32 px. No trasladar sus nombres crípticos ni adoptar 10 px para información esencial.

Excepciones actuales: `.home-card--hero h1` usa `clamp(2rem, 5vw, 3.4rem)`, interlineado 1 y tracking `-.055em`; login usa 2.25rem en su base y otras medidas en móvil. No normalizar estos titulares silenciosamente. Los formularios tienen etiquetas `.86rem`/800 y errores `.82rem`/700: son valores actuales, no la escala objetivo.

Usar máximo aproximado de 65–75 caracteres por línea para párrafos largos. No usar mayúsculas sostenidas en explicaciones; reservar tracking negativo para titulares, no cuerpo ni campos.

## 5. Espaciado y densidad

Escala propuesta, con base de 4 px:

| Token | rem / px | Uso típico |
|---|---|---|
| `--space-1` | `.25rem` / 4 | Icono pequeño y etiqueta |
| `--space-2` | `.5rem` / 8 | Ayuda de campo, contenido compacto |
| `--space-3` | `.75rem` / 12 | Grupos de acciones, padding compacto |
| `--space-4` | `1rem` / 16 | Gap de formulario y margen móvil |
| `--space-5` | `1.25rem` / 20 | Bloques internos |
| `--space-6` | `1.5rem` / 24 | Padding de cards nuevas |
| `--space-8` | `2rem` / 32 | Separación de secciones |
| `--space-10` | `2.5rem` / 40 | Bloques amplios |
| `--space-12` | `3rem` / 48 | Separación excepcional |

Reglas: contenido relacionado a 8–12 px; campos y cards a 16–24 px; secciones a 32 px. Preferir `gap` a márgenes acumulados. No imponer altura fija a texto, cards o mensajes.

Actual: `.form-grid` tiene gap 16 px; `.form-control` gap 6 px; `.home-card` padding 26 px; diálogo padding 28 px (22 px en móvil). Conservar estas excepciones durante la adopción incremental: no afirmar que el producto ya sigue una cuadrícula uniforme.

## 6. Radios, bordes, sombras e iconos

| Token propuesto | Valor | Uso / situación actual |
|---|---|---|
| `--radius-sm` | 8 px | Badge rectangular propuesto |
| `--radius-control` | 12 px | Campos y botones del diálogo actuales |
| `--radius-button` | 16 px | Botón principal actual |
| `--radius-dialog` | 20 px | Diálogo de cambios sin guardar actual |
| `--radius-card` | 24 px | `.home-card`, cards de navegación y panel lateral actuales |
| `--radius-pill` | 999 px | Búsqueda, avatar e iconos circulares |
| `--shadow-card` | `0 8px 30px rgb(15 35 20 / 6%)` | Sombra actual de cards/header |
| `--shadow-dialog` | `0 1.5rem 4rem rgb(15 35 20 / 28%)` | Diálogo actual |

Referencia de `sitio`: radios 10, 15 y 30 px, además de círculo y pill. No reemplazar por ellos los 12/16/20/24 px de Scout-Gestor.

Contornos funcionales: 1 px sólido con contraste suficiente. Foco: 3 px y offset 3 px, siguiendo el patrón actual. En superficies coloreadas, usar anillo doble o color alternativo validado.

Iconografía actual del shell: SVG de 20 px, `stroke-width: 2`, extremos redondeados, sin relleno. Mantener ese lenguaje; no mezclar familias decorativas del template. Iconos de acción de 20–24 px dentro de área clicable de al menos 44 px; iconos sin texto necesitan nombre accesible.

## 7. Layouts y responsive

### Shell autenticado actual

```text
Cabecera fija
├── Marca y búsqueda
└── Navegación / acciones
Sidebar izquierda │ Contenido principal │ Panel complementario
                  └── Hero, filtros, cards, listas o formularios
Móvil: cabecera compacta + navegación lateral desplegable + footer
```

| Elemento | Base actual de escritorio |
|---|---|
| Header | Altura mínima 96 px; padding horizontal 28 px; z-index 50 |
| Sidebar | Ancho 280 px; top 96 px; z-index 40 |
| Panel derecho | Ancho 300 px; top 106 px; right 12 px; z-index 35 |
| Main | Padding `112px 330px 32px 300px` |
| Contenido interior | Ancho completo, máximo 980 px, centrado |
| Cards | Fondo blanco, radio 24 px, sombra suave |

No confundir con `sitio`, que tiene referencias de header de 90 px y sidebar de 280 px. Los valores de Scout-Gestor prevalecen.

### Breakpoints actuales y reglas de adaptación

- Hasta **1599.98 px**: el panel derecho sale del flujo visual y puede activarse; el contenido reduce su padding derecho a 32 px.
- Hasta **1199.98 px**: la portada y la card de login reducen altura y solapamiento; en el shell, el panel derecho sale del flujo visual y el contenido reduce su padding derecho a 32 px.
- Hasta **991.98 px**: header del shell de 78 px; sidebar desplegable, backdrop desde 78 px; main con padding `96px 16px 98px`; se oculta panel derecho, aparece footer móvil; formularios y grids principales pasan a una columna; la portada de login se compacta.
- Hasta **767.98 px**: ajustes adicionales de login, títulos y padding; la card ocupa casi todo el ancho disponible.
- Hasta **575.98 px**: portada de login más baja, marca y titulares reducidos, card compacta y acciones de diálogo a ancho completo.

La portada de login es distinta del shell autenticado: sus alturas no deben intercambiarse. No ocultar información crítica al compactarla: el formulario, el error y la marca deben permanecer en el flujo principal.

### Acceso actual

`LoginPage` y `LoginForm` usan CSS Modules (`LoginPage.module.css`, `LoginForm.module.css`). La pantalla compone una portada superior con `login-bg.jpg` y degradado verde de marca, y una card blanca superpuesta con el formulario. La portada es decorativa y no sustituye el nombre accesible de la página; el único `h1` es “Ingresa a tu cuenta”.

No incluye login social, divisor “or”, “recordarme” ni recuperación de contraseña mientras no existan contratos funcionales. Las etiquetas de los campos son visibles y el foco, el error y el botón deshabilitado mantienen contraste y estados textuales. La card no usa altura fija: a 320 px y con zoom al 200 % debe fluir debajo de la portada sin solaparse con el formulario.

### Recetas propuestas

- **Listado:** título + acción autorizada → filtros → resultados → paginación. Mantener búsqueda/estado cerca de los resultados. Bajo `991.98px`, `FilterForm` presenta los filtros dentro de un disclosure inicialmente cerrado; al aplicar, vuelve a cerrarse y conserva el foco en su control.
- **Ficha:** encabezado de identidad → resumen → secciones de detalle → acciones contextuales. Las secciones “Información”, “Subgrupos” y “Equipo adulto” siguen las recetas **Ficha — Información** y **Ficha — Secciones de lista** de 8.2.
- **Formulario:** título e instrucciones → grupos de campos → resumen de errores si procede → cancelar/guardar. Dos columnas solo cuando el contenido lo permita. Los formularios de unidad siguen la receta **Formulario — Encabezado y secciones** de 8.3.
- **Acceso/sesión:** portada de marca + card de login; no convertirlo en una landing comercial ni añadir proveedores sociales sin contrato funcional.
- **Tablas extensas:** scroll horizontal localizado con nombre accesible o representación en cards que conserve encabezados; no scroll horizontal de toda la página.

Validar a 320, 375, 768, 992, 1280 y 1600 px, y cerca de cada breakpoint. Comprobar zoom al 200% y reflow equivalente a 320 CSS px; los valores de escritorio son referencias, no permisos para recortar contenido.

## 8. Catálogo de componentes

### 8.1 Botones y enlaces de acción

Actual: `.primary-button` mide 60 px de alto, ancho 100%, radio 16 px, texto `.82rem`/600, fondo verde oscuro; hover verde principal y deshabilitado con opacidad `.68`. Es una base usada en formularios y acciones, **no la medida obligatoria de todos los botones**. El acceso usa su propio botón de 52 px en `LoginForm.module.css`.

Contrato propuesto para nuevos botones:

| Variante | Aspecto | Uso |
|---|---|---|
| Primario | `--ui-primary` + `--ui-on-primary` | Guardar, continuar, crear |
| Secundario | Superficie neutra, contorno, texto principal/verde | Cancelar, volver, alternativa |
| Terciario | Transparente, texto legible, hover suave | Acción de baja prioridad |
| Destructivo | Rojo con etiqueta explícita | Baja o retirada; confirmación según impacto |
| Informativo | Azul fuerte o texto azul sobre azul suave | Acción informativa, no sustituye el CTA principal |
| Icono | Área circular 44–48 px, SVG 20–24 px | Acciones compactas con nombre accesible |

Tamaños propuestos: compacto 44 px, estándar 48 px, acceso 60 px; padding horizontal 16/20/24 px, gap de icono 8 px, texto 14–16 px. Usar `min-height` para nuevos controles, permitir envoltura. Botones accionan; enlaces navegan.

Estados: hover cambia fondo/borde; pressed aumenta énfasis sin desplazar layout; foco siempre visible; disabled realmente no interactuable; loading conserva etiqueta y ancho, comunica estado y evita envíos duplicados. No confiar solo en bajar opacidad para explicar por qué una acción no está disponible.

**Acciones inline de fila:** las tarjetas operativas de una ficha usan dos variantes scoped
(`.rowAction` en `UnidadDetailPage.module.css`): *secundaria suave* para la acción principal
de la tarjeta (fondo `--color-soft-bg`, texto `--color-primary-dark`) y *terciaria* para
acciones de baja prioridad (fondo transparente, hover suave). Ambas conservan
`min-height: 44px`, radio 12 px, texto 13 px/600, icono de 18 px y foco visible. No son un
botón global todavía; ver **Ficha — Secciones de lista** en 8.2.

#### BackLink — implementación actual

`frontend/src/features/ui/BackLink.tsx` es el estándar para volver a una sección conocida.
Reemplaza los usos dispersos de `grupos-back-link` en fichas, formularios, progresión, acceso
denegado y operaciones de unidad.

- Usa el icono Font Awesome `fa-circle-arrow-left` mediante `react-icons/fa6`; se representa
  como SVG decorativo (`aria-hidden`) para no depender de la hoja de estilos legacy de Font
  Awesome ni repetir el texto del enlace.
- La variante de navegación requiere un destino React Router explícito y admite etiqueta,
  rutas relativas y opciones de navegación. No usa `history.back()` porque no garantiza un
  destino dentro de la aplicación.
- La variante botón conserva el mismo aspecto y se reserva para flujos que confirman cambios
  sin guardar; la pantalla mantiene el diálogo, la decisión y la restauración de foco.
- Fondo verde suave, texto verde oscuro, radio de 12 px, icono de 20 px, separación de 8 px,
  altura mínima de 44 px y foco visible. No trunca etiquetas extensas.

### 8.2 Cards

Mantener la base actual de radio 24 px y sombra discreta. Padding actual 26 px; receta nueva 24 px en escritorio y 16–20 px en móvil.

- **Contenido:** título, texto y acciones separadas por 12–16 px.
- **KPI:** etiqueta, valor, detalle y progreso opcional; conservar tonos actuales primary/success/warning. Azul/morado serán extensiones explícitas, no variantes existentes.
- **Estado vacío:** título, explicación y acción pertinente; no simular datos.
- **Error:** mensaje comprensible y reintento cuando proceda; diferenciar acceso denegado, sesión y recurso inexistente.
- **Navegación:** selección verde suave con texto/icono verde oscuro.

No hacer toda una card clicable si incluye acciones independientes anidadas. Mantener título semántico y foco en enlaces reales.

#### PersonCard — implementación actual

Referencia: card de miembro de `sitio/default-member.html`. Implementación aislada en
`frontend/src/features/ui/PersonCard.tsx` y `PersonCard.module.css`, sin importar Bootstrap
ni assets de demostración. Integrada en los listados de beneficiarios, apoderados y adultos
mediante `renderItem` de `DataListPage`; las otras listas mantienen su presentación.

- Composición centrada sin cover: foto circular de 65 px, nombre, rol y enlace con ojo + “Ver”.
- Superficie blanca, radio de 24 px, sombra suave y padding de 24 px vertical/16 px horizontal.
- Nombre de 14 px/700; rol de 12 px/500 con gris legible, en lugar del texto de 10 px del template.
- Acción verde oscuro/blanco, texto de 14 px, icono de 20 px y altura mínima de 44 px.
- Usa tokens existentes con fallback; no implementa modo oscuro por sí sola.
- `name`, `role`, `avatarSrc` y `avatarAlt` configuran contenido; `to` o `href` define navegación.
  `headingAs` permite h2/h3/h4 (h4 por defecto); el consumidor debe elegir la jerarquía correcta.
- Imagen ausente o fallida: respaldo configurable y finalmente iniciales, sin bucles;
  una nueva fuente permite volver a intentar la imagen. Las listas de personas usan
  `/images/avatar-default.svg`, un avatar neutro local, como respaldo.
- Foco visible, icono decorativo, nombre accesible “Ver ficha de …” y movimiento reducido.
- Sin alturas fijas para textos ni truncamiento; el contenedor define columnas y separación.
- Las fotografías deben llegar autorizadas desde el consumidor; no hay consultas ni lógica RBAC.
- El adaptador de personas descarga fotos privadas mediante el cliente autenticado solo si
  los metadatos de la página confirman disponibilidad y permiso. No guarda blobs en caché
  persistente ni React Query, y libera las URLs temporales al dejar de utilizarlas.
- En las listas, el nombre es h4 y el rol es el principal del adulto, el rol de comité del
  apoderado (o “Apoderado”) o “Beneficiario”. Solo hay acción ojo + “Ver”; no lápiz.
  La ruta de ficha usa el ID del perfil, mientras que la foto usa el ID de Persona.
- La cuadrícula pertenece a la página y se adapta al ancho disponible; filtros, paginación
  y estados compartidos siguen en `DataListPage`. Los detalles adicionales se consultan
  en las fichas, no se añaden datos personales para llenar las tarjetas.

Pruebas automatizadas cubren contenido, enlaces, teclado, fallback y múltiples instancias.
Pendiente: comparación visual en navegador con el template, textos largos, zoom y tamaños
de viewport de la sección 7. Las pruebas DOM no certifican reflow ni equivalencia visual.

#### ProfileHeaderCard — implementación actual

Referencia: cabecera de autor de `sitio/author-page.html`. Implementación reutilizable en
`frontend/src/features/ui/ProfileHeaderCard.tsx` y `ProfileHeaderCard.module.css`, sin
Bootstrap, JavaScript legacy ni contenido de demostración. Está preparada para la futura
ficha de unidad, pero todavía no sustituye `DetailView` ni está integrada en una página.

- Estructura: portada de hasta 240 px, avatar cuadrado redondeado superpuesto, título,
  subtítulo opcional, indicadores, acciones y navegación inferior opcional.
- `title` identifica la card y se representa como h2 por defecto; `headingAs` admite h1–h4.
  `subtitle`, imágenes, respaldos, indicadores, acciones y enlaces se proporcionan como props.
- Las imágenes siguen la cadena fuente → respaldo → avatar con iniciales / portada neutra,
  sin reintentos; las fuentes nuevas reinician el intento. El consumidor debe proporcionar
  únicamente imágenes que pueda mostrar de forma autorizada.
- Los indicadores son pares valor/etiqueta semánticos. Un valor `0` es válido y no se oculta.
- Las acciones pueden ser enlace interno, externo o botón, con variante primaria, secundaria
  o destructiva. Las acciones de icono solo deben declarar un nombre accesible; permisos,
  confirmaciones, mutaciones y menús pertenecen al consumidor.
- La navegación inferior representa rutas y marca el enlace actual con `aria-current="page"`;
  no usa `tablist`, porque no controla paneles. El consumidor implementará tabs reales solo
  cuando también gestione sus paneles y teclado.
- En anchos reducidos, indicadores y acciones pasan al flujo bajo la identidad; nunca quedan
  superpuestos al título. Controles interactivos mantienen al menos 44 px y foco visible.

Las pruebas cubren contenido configurable, indicador cero, acciones, navegación por teclado,
estados deshabilitados y recuperaciones de imagen. Pendiente: validación visual en los
viewports, zoom y textos extensos indicados en la sección 7.

#### PersonProfileHeaderCard — implementación actual

Referencia: cabecera de perfil de `sitio/user-page.html`. Implementación reutilizable en
`frontend/src/features/ui/PersonProfileHeaderCard.tsx` y su CSS Module, sin Bootstrap,
JavaScript legacy ni contenido de demostración. La ficha de beneficiario es su primera
integración; por sí misma no consulta ni modifica datos.

- Estructura: portada con margen interior, avatar superpuesto circular por defecto (o cuadrado
  redondeado), nombre, rol, acciones autorizadas y navegación inferior opcional.
- Las imágenes usan fuente → respaldo → iniciales para el avatar y una portada neutra para la
  portada. El consumidor entrega únicamente URLs de imágenes autorizadas y libera sus URLs
  temporales; la card no descarga archivos privados ni gestiona tokens.
- Las acciones son explícitas y opcionales. Pueden ser enlaces internos, externos o botones y
  admiten variantes primaria, secundaria y destructiva. Las acciones secundarias pueden vivir
  en un menú accesible de “Más acciones”; no existen acciones predeterminadas de editar,
  eliminar ni progresión.
- La navegación son enlaces de ruta o anclas con `aria-current`, no un `tablist`: solo usar tabs
  reales cuando la pantalla propietaria controle los paneles y teclado correspondientes.
- En móvil, identidad, acciones y navegación permanecen en el flujo y los controles conservan
  una superficie interactiva mínima de 44 px, foco visible y textos sin truncar.

La ficha de beneficiario mantiene el retorno explícito, usa el nombre como único `h1` y presenta
la información personal y scout en una sección visible “Información”. Editar beneficiario y
Asignar unidad aparecen únicamente cuando sus capacidades propias lo autorizan; Progresiones es
un enlace de navegación únicamente con `can_manage_progression`. Su adaptador de foto privada
descarga por ID de Persona solo con disponibilidad y permiso, no guarda blobs en caché y libera
la URL temporal al cambiar identidad, permiso o versión.

#### Ficha de unidad — integración actual

`frontend/src/features/unidades/UnidadDetailPage.tsx` usa `ProfileHeaderCard` como cabecera
de la ficha. La portada y el avatar proceden de `branchAppearance.ts`; Lobatos y Golondrinas
usan sus recursos públicos, y los recursos ausentes de otras ramas vuelven a la apariencia
predeterminada del componente.

- El encabezado es h1; muestra el nombre de unidad, la rama y los indicadores autorizados de
  beneficiarios activos, subgrupos y equipo adulto. Los indicadores los entrega el detalle de
  unidad: nunca se derivan de listas paginadas en el cliente.
- Editar unidad, Nuevo subgrupo y Asignar adulto solo se presentan cuando `meta.permissions`
  entrega la capacidad correspondiente. No hay acción de baja en esta cabecera.
- La navegación inferior enlaza Información, Subgrupos y Equipo adulto mediante anclas. Son
  secciones visibles, no pestañas; el enlace de la ubicación actual usa `aria-current="location"`
  y las secciones admiten foco y margen frente a la cabecera fija.
- Cada sección comunica carga, error o ausencia de datos de forma explícita. Las operaciones
  sobre subgrupos, integrantes y adultos permanecen junto al recurso que afectan.
  Subgrupos y Equipo adulto siguen la receta **Ficha — Secciones de lista** (8.2): encabezado
  con chip, tarjetas de recurso, acciones autorizadas inline, jerarquía `h2` → `h3` y estados
  con reintento.
- La sección Información usa `<dl>` y nunca muestra códigos crudos de API: `tipo_composicion`
  y `estado` se traducen con los mapas de `frontend/src/features/unidades/unitLabels.ts`
  (`MIXTA` → “Mixta”, `SOLO_HOMBRES` → “Solo hombres”, `ACTIVA` → “Activa”). Cualquier código
  nuevo cae en un humanizador que quita guiones bajos y aplica sentence case.
  `cupo_maximo` se presenta como “N personas” o “Sin límite”. El rol del equipo adulto se
  traduce con `formatRolUnidad` (`RESPONSABLE` → “Responsable de unidad”), nunca crudo.

#### Ficha — Información (receta)

Patrón para la sección “Información” de una ficha, implementado primero en unidades y reutilizado
en personas mediante `SectionHeader` y `DetailFields`. Las páginas aportan el título y los iconos
de sus datos, sin duplicar estructura ni estilos entre fichas personales.

```text
[chip 40] Información de la unidad            ← encabezado
┌──────────────────────────────────────────┐
│ [36]  Grupo            Grupo Mapu        │  ← fila con borde
│ [36]  Rama             Lobatos           │
│ [36]  Composición      Mixta             │
│ [36]  Estado           (●) Activa        │
│ [36]  Cupo máximo      30 personas       │
└──────────────────────────────────────────┘
```

- **Encabezado:** chip de 40×40 px, radio 12 px, fondo `--color-soft-bg` e icono de 20 px en
  `--color-primary-dark`; `h2` en Montserrat 600, `1.125rem`. No usar `shell-panel-caption`
  uppercase como rótulo principal de una ficha.
- **Filas:** `<dl>` semántico; cada dato es un `<div>` con `dt` (icono + etiqueta) y `dd`.
  Borde de 1 px `--color-border`, radio 14 px, `min-height: 58px`, padding `10px 14px`,
  separación de 10 px y fondo de superficie.
- **Iconos:** `react-icons/fi` de 18–20 px dentro de un chip de 36×36 px (radio 10 px,
  `--color-soft-bg`, `--color-primary-dark`), decorativos con `aria-hidden`. Un icono
  distintivo por campo; no repetir el mismo icono para datos distintos.
- **Etiqueta (`dt`):** Roboto `0.8125rem`/500, `#56615b`, sentence case, sin `uppercase` ni
  `letter-spacing`.
- **Valor (`dd`):** Montserrat 600 `0.95rem`, `#172019`, alineado a la derecha y con
  `overflow-wrap: anywhere` para nombres largos.
- **Estados:** pill con punto sólido de 8 px y texto sentence case, nunca solo color.
  Activa: texto `--color-primary-dark`, fondo `--color-soft-bg`, punto `--color-success`.
  Inactiva: texto `--color-danger`, fondo rojo suave. Un valor desconocido usa un tono
  neutro en lugar de fingir un estado.
- **Normalización obligatoria:** los enums de API se traducen antes de renderizar. Nada de
  `MIXTA`, `ACTIVA` ni guiones bajos visibles. El fallback humaniza el código
  (`SOLO_OTROS` → “Solo otros”); los valores numéricos llevan unidad legible
  (`30 personas`, `null` → “Sin límite”).
- **Accesibilidad:** se conservan `id` + `aria-labelledby` en la sección, `tabIndex={-1}`
  para el foco por hash, orden de lectura etiqueta → valor y contraste AA en etiquetas y
  valores.
- **Responsive:** bajo `575.98px` cada fila pasa a una columna con el valor debajo de la
  etiqueta, alineado a la izquierda; los iconos permanecen junto a su etiqueta.
- `DetailFields` admite un icono opcional por dato; se conserva como `<dl>` semántico y los
  iconos se marcan como decorativos. No reutilizar el estilo `.detail-list` de `index.css`
  (tiles con captions uppercase) para fichas nuevas: representa otra generación visual.

**Apoderados en ficha de beneficiario:** la sección se compone de una tarjeta por apoderado, con
un `h3` de nombre y `DetailFields` para sus datos y los de la relación. La relación se consulta
primero y la ficha completa se muestra solo si el backend autoriza su detalle; si no, se conserva
el nombre permitido y un aviso genérico, sin revelar datos adicionales. Las funciones aún no
implementadas, como Ficha médica, usan un panel `role="status"` con icono y estado explícito
“En construcción…”, no campos ficticios.

#### Ficha — Secciones de lista (receta)

Patrón para secciones operativas de una ficha donde cada recurso se puede editar o ampliar
(implementado en `UnidadDetailPage.tsx` para Subgrupos y Equipo adulto). Reutiliza el
encabezado de **Ficha — Información** y añade tarjetas de recurso, filas y acciones.

```text
[chip 40] Subgrupos
┌──────────────────────────────────────────┐
│ [36] Patrulla Águila          [Editar]   │
│      4 integrantes      [+ Integrante]   │
│ ──────────────────────────────────────── │
│ [32] Ana Soto                  Reasignar │
│ [32] Juan Pérez                Reasignar │
└──────────────────────────────────────────┘
```

- **Encabezado:** el mismo `SectionHeader` local que Información: chip 40×40, icono de 20 px
  y `h2` Montserrat 600 de `1.125rem`. Iconos por sección: `FiGrid` para Subgrupos y
  `FiUserCheck` para Equipo adulto; no reutilizar `FiSliders` de Información.
- **Jerarquía:** `h2` para la sección y `h3` para el nombre de cada recurso. No saltar a `h4`
  mientras no exista un `h3` intermedio.
- **Tarjeta de recurso:** borde de 1 px `--color-border`, radio 14 px, padding 14 px y 12 px
  de separación entre tarjetas. Cada tarjeta vive en un `<li>` de una `<ul>` sin viñetas.
- **Identidad:** chip de 36×36 px (`--color-soft-bg`, `--color-primary-dark`), título y una
  meta breve (“4 integrantes”, “1 integrante”). El chip de integrante es neutro de 32×32 px
  para marcar jerarquía. Todos los iconos son decorativos (`aria-hidden`).
- **Acciones:** *secundaria suave* para la acción principal de la tarjeta (“Agregar
  integrante”) y *terciaria* para editar y reasignar. Solo aparecen con la capacidad
  correspondiente (`can_assign_leader`, `can_manage_memberships`, `can_reassign`,
  `can_edit_role`) y conservan las rutas existentes. `min-height: 44px`, texto 13 px/600,
  iconos de 18 px y foco visible; no son enlaces subrayados sin superficie.
- **Filas de integrantes:** `<ul>` interno separado por un borde superior; el nombre viene de
  la lista paginada y el permiso `can_reassign` se confirma con el detalle del integrante.
  “Reasignar” es terciaria y se alinea a la derecha.
- **Rol de adulto:** `rol` llega como código (`RESPONSABLE`, `ASISTENTE`, `COLABORADOR`) y se
  traduce con `formatRolUnidad` de `unitLabels.ts` (“Responsable de unidad”, “Asistente”,
  “Colaborador”); nunca se muestra crudo. Se presenta como pill verde suave con punto de 6 px.
- **Estados:** carga con `role="status"` e icono `FiLoader` animado (sin animación con
  `prefers-reduced-motion`); error con `role="alert"`, `FiAlertCircle` y botón **Reintentar**
  que ejecuta `refetch()`; vacío con `FiInbox`, borde discontinuo y texto explícito (“No hay
  subgrupos registrados.”, “No hay adultos asignados.”). Los integrantes tienen sus propios
  estados de carga, error y vacío dentro de la tarjeta.
- **Responsive:** bajo `575.98px` las acciones de la tarjeta pasan a ancho completo bajo la
  identidad, los botones de fila quedan a la izquierda y el texto conserva
  `overflow-wrap: anywhere`. El contador no se muestra hasta que la lista de integrantes
  termina de cargar, para no afirmar un dato falso.
- **Deuda conocida:** cada subgrupo consulta su detalle y sus integrantes, y cada integrante
  su detalle para conocer `can_reassign`; Equipo adulto hace lo propio con `can_edit_role`.
  Se mantiene el contrato actual; resolverlo exige exponer permisos por ítem en los listados.

### 8.3 Formularios

Actual: campos de altura mínima 44 px, radio 12 px, padding horizontal 12 px; textarea de al menos 110 px y redimensionable verticalmente; grid de dos columnas/gap 16 px y una columna en móvil.

Propuesta: cuerpo de control 16 px; etiqueta 14 px/600; ayuda y error 14 px. Bordes funcionales según tokens semánticos. Label visible y asociado al control, ayuda enlazada con `aria-describedby`, errores con `aria-invalid` y explicación textual. Placeholder nunca sustituye al label. No marcar solo en rojo.

Select, checkbox, radio y switch deben soportar teclado y foco. No copiar el tamaño de un icono como área de interacción; ampliar la etiqueta clicable. Diferenciar solo lectura de deshabilitado. Conservar datos introducidos si falla el envío.

#### Formulario — Encabezado y secciones (receta)

Patrón para las tarjetas de formulario del dominio de unidades (implementado en
`frontend/src/features/unidades/StructuralForms.tsx` + `StructuralForms.module.css`).

```text
[chip 40] Nueva unidad
──────────────────────────────────────────
[28] Contexto de la unidad
  (grupo)  (Rama)
┌ [28] Datos de la unidad ───────────────┐
│  Nombre        Estado                  │
│  Composición   Cupo máximo             │
└────────────────────────────────────────┘
```

- **Encabezado:** chip de 40×40 px, radio 12 px, `--color-soft-bg` e icono de 20 px en
  `--color-primary-dark`; `h1` Montserrat 600 de `1.25rem`, `#172019`, sin margen. Debajo,
  borde de 1 px `--color-border`; el formulario conserva su separación de 20 px.
- **Iconos:** `FiFlag` unidad, `FiGrid` subgrupo, `FiUser` membresía y `FiUserCheck` rol
  adulto; decorativos con `aria-hidden`.
- **Secciones:** divisor con icono (`FiInfo` contexto, `FiClipboard` datos, `FiEdit3`
  captura) en chip de 28×28 px, Roboto `0.8125rem`/600 y `#334137`. Cada bloque agrupa
  etiqueta y campos con 16 px; el formulario mantiene 22 px entre bloques.
- **Fieldsets:** solo cuando el bloque contiene controles simples (Unidad → “Datos de la
  unidad”): borde 1 px `--color-border`, radio 16 px, padding 16 px y `<legend>` con el mismo
  divisor-icono. No anidar un `PaginatedOptionPicker`: ya es un `fieldset` con leyenda.
- **Datos fijos de la unidad:** Grupo y Rama se muestran con el patrón de filas de
  información de §8.2 (`dl` + filas con borde, chip de 36×36, `FiFlag`/`FiGitBranch`) porque
  no son editables aquí; no llevan aviso adicional de solo lectura.
- **Contexto de solo lectura:** para notas explicativas (Subgrupo, Membresía, Rol adulto) se
  usa un callout `role="note"` con fondo `--color-soft-bg`, radio 14 px, padding `12px 16px`,
  icono de 18 px y texto `0.875rem`. Sustituye al antiguo `.form-context`.
- **Botones:** se conservan `FormActions` y `.primary-button` (§8.1); no se introducen
  variantes nuevas en formularios.
- **Selector con búsqueda remota:** los catálogos amplios usan `AsyncOptionSelect`, basado en
  `react-select` y `react-select-async-paginate`. Mantiene etiqueta visible, control mínimo de
  44 px y menú con foco/selección distinguibles; busca en el servidor tras 300 ms y carga la
  siguiente página al llegar al final del menú. Debe usar `inputId`/`htmlFor`, `aria-invalid`,
  `aria-errormessage` y mensajes de carga/sin resultados en español. Para campos obligatorios
   no se ofrece limpieza del valor. `PaginatedOptionPicker` se conserva temporalmente en los
   flujos que todavía no hayan sido migrados. Para un valor inicial conocido, proveer
   `initialOption` con su id y etiqueta, por ejemplo al recibir ambos mediante parámetros de URL.
   Al editar una asignación existente, el valor inicial procede del detalle autorizado: así se
   conserva visible aunque no pertenezca a la primera página de resultados o ya no esté activo.
   Para altas con varias relaciones, como Apoderado, el selector agrega inmediatamente la
   opción elegida a las tarjetas de relación y vuelve a quedar disponible para otra búsqueda;
   no se duplica una lista manual con paginación propia.
- **Accesibilidad:** `id="structural-title"` + `aria-labelledby` en la sección; `legend`
  nativa cuando hay fieldset; callout con `role="note"`; iconos decorativos y contraste AA.
- **Responsive:** bajo `575.98px` el fieldset reduce padding a 14 px y el encabezado alinea
  arriba sin recortar el chip; los textos conservan `overflow-wrap`.
- No migrar de golpe los demás formularios de la app: la receta queda disponible para
  `PersonaForms` y las altas de persona.

### 8.4 Navegación, pestañas y badges

- Navegación actual: selección verde suave, iconos redondeados y sidebar agrupada en cards.
- Pestañas propuestas: altura mínima 44 px, padding 12–16 px, texto 14 px/600; activo con indicador además del color. Distinguir enlaces de rutas de tabs que cambian paneles.
- Badge propuesto: texto 12–14 px/600, padding `4px 8px`, pill o radio 8 px. Azul/morado suaves para categorías; estado con texto explícito.
- Avatar actual del shell: 42 px circular. Propuesta de escala adicional: 32/48/64 px; iniciales como fallback, no descargar fotos privadas sin autorización.

### 8.5 Tablas, listas y paginación — propuesta

Texto de 14–16 px; celdas con padding `12px 16px`; cabeceras 14 px/600, alineación consistente y números alineados a la derecha cuando facilite comparación. Evitar altura fija si una celda envuelve texto. Hover no sustituye selección; selección necesita indicador adicional.

Paginación con controles de al menos 44 px, página actual identificada y estados anterior/siguiente no disponibles. Conservar filtros al navegar. No añadir datos personales a listados para llenar espacio visual.

### 8.6 Diálogos, alertas y carga

Referencia actual: diálogo de cambios sin guardar de máximo 32rem, radio 20 px, padding 28 px y backdrop `rgb(15 35 20 / 58%)`; acciones con altura mínima 44 px y radio 12 px. En móvil, padding 22 px y botones apilados.

Propuesta: diálogos con título accesible, foco inicial apropiado, foco contenido y restauración al cerrar. Escape cuando sea seguro; cancelación clara y acción destructiva explícita. Usar top layer nativo cuando corresponda, no escalar arbitrariamente z-index.

**Implementación actual para confirmaciones:** usar `frontend/src/features/ui/ConfirmationDialog.tsx` en vez de crear overlays, `z-index` o diálogos locales. Renderiza un `<dialog>` nativo mediante portal a `document.body`, por lo que cubre shell, header y sidebar usando la top layer del navegador. Está destinado a acciones consecuentes y reversibles solo mediante una nueva operación, como el relevo de responsable.

```tsx
<ConfirmationDialog
  open={isOpen}
  title="Cambiar responsable de la unidad"
  confirmLabel="Confirmar cambio"
  pendingLabel="Cambiando…"
  isPending={mutation.isPending}
  onCancel={() => setIsOpen(false)}
  onConfirm={submitChange}
>
  <p>Explicar con claridad qué cambiará y sus consecuencias.</p>
</ConfirmationDialog>
```

Reglas de uso:

- Abrirlo solo después de que el backend o el estado local haya determinado el contexto autorizado; el diálogo no sustituye la autorización del servidor.
- Entregar siempre un título, descripción concreta, acción de cancelación y etiquetas que describan la consecuencia.
- Reflejar el estado pendiente mediante `isPending`, bloquear ambas acciones mientras se guarda y cerrar solo ante cancelación o éxito.
- No usarlo para errores informativos, carga, formularios completos ni para navegar: usar los estados y componentes específicos de cada caso.
- Mantener Escape y clic sobre backdrop como cancelación únicamente cuando la operación todavía no está pendiente.

Alertas: icono + título/mensaje; `role="alert"` para errores urgentes y `role="status"` para actualizaciones no urgentes. Carga: skeleton fiel al espacio del contenido o indicador acompañado de texto; respetar movimiento reducido y no anunciar cada bloque decorativo.

## 9. Modo oscuro — especificación propuesta, no implementada

No se encontró un tema oscuro en `frontend/src/index.css`; `--color-primary-dark` es un tono verde, **no un tema**.

Referencia de `sitio`: fondo `#1A2236`, cards/header/navegación `#293145`, titulares blancos. Hay reglas `.theme-dark` repetidas, incluyendo otro fondo `#132977`: no copiar la cascada entera. Se eligen las superficies azul pizarra para acompañar los verdes sin oscurecer todo con negro puro.

Contrato objetivo:

1. Preferencia `claro`, `oscuro` o `sistema`; sistema sigue `prefers-color-scheme`.
2. Selección explícita prevalece sobre sistema; persistir solo la preferencia visual, nunca mezclarla con tokens de autenticación.
3. Aplicar tema en la raíz, con `color-scheme` coherente para controles nativos y evitando destello de tema incorrecto.
4. Cada superficie, texto, borde, foco, placeholder, estado y backdrop debe usar un token compatible. Un cambio solo en `body` es insuficiente.
5. Cards delimitadas por superficie/borde; sombras oscuras más discretas. No invertir fotos, escudos ni logos automáticamente.
6. Enlaces azul claro y acentos morados claros sobre cards oscuras; botón primario verde claro con texto oscuro, según pares verificados.
7. Estados success/warning/danger, hover y disabled necesitan variantes y contraste validados antes de implementar el tema completo. No asumir que los colores claros originales sirven sin cambios.

## 10. Tokens de referencia y ejemplo de uso

**Ejemplo documental parcial:** no copiarlo como tema completo. Muestra la separación entre primitivas y roles; la tabla de la sección 3.3 define el conjunto objetivo.

```css
:root {
  --color-primary: #2e7d32; /* conservar marca */
  --color-blue: #1e74fd;
  --color-purple: #673bb7;
  --ui-bg: #f5f7fb;
  --ui-surface: #ffffff;
  --ui-text: #111111;
  --ui-primary: #1b5e20;
  --ui-on-primary: #ffffff;
  --ui-focus: #166534;
  --radius-card: 1.5rem;
  --space-6: 1.5rem;
}

/* La futura resolución de preferencia asignaría este atributo. */
:root[data-theme="dark"] {
  color-scheme: dark;
  --ui-bg: #1a2236;
  --ui-surface: #293145;
  --ui-text: #f3f5fa;
  --ui-primary: #81c784;
  --ui-on-primary: #172019;
  --ui-focus: #81c784;
}

.example-card {
  padding: var(--space-6);
  border-radius: var(--radius-card);
  background: var(--ui-surface);
  color: var(--ui-text);
}
```

En React/Vite, centralizar tokens antes de extender componentes; no copiar valores hexadecimales en cada JSX. Mantener las clases actuales durante una migración incremental y no agregar Bootstrap solo para reutilizar una clase visual.

## 11. Accesibilidad y validación

Objetivo: WCAG 2.2 AA; esta guía no certifica conformidad del producto.

- Texto normal ≥4.5:1; texto grande ≥3:1; límites de controles e indicadores necesarios ≥3:1 contra colores adyacentes. Texto grande: al menos 24 CSS px regular o aproximadamente 18.67 CSS px en negrita.
- Área de interacción objetivo del proyecto: 44×44 px o mayor. Es una recomendación de comodidad más exigente que el mínimo AA de 24×24 px con sus excepciones.
- Foco visible y no oculto por header/footer; orden de teclado coherente, skip link conservado y etiquetas accesibles.
- No desactivar zoom ni copiar `maximum-scale=1` de la landing de `sitio`.
- Estados vacíos, carga, error y éxito comprobados; nunca usar color como única señal.
- Respetar `prefers-reduced-motion`; transición propuesta 160–180 ms para fondo/borde/opacidad, no animaciones continuas obligatorias. El frontend ya contiene reglas de movimiento reducido.
- Mantener autorización en backend: mostrar u ocultar botones por capacidades de API es UX, no seguridad. La guía visual no cambia RBAC, JWT, endpoints ni archivos privados.

### Lista de aceptación para adopciones futuras

- [ ] Comparar login, dashboard, listado, ficha, formulario y diálogo con el estilo actual.
- [ ] Verificar fuente renderizada y pesos disponibles; no validar solo el nombre declarado.
- [ ] Probar tamaños de viewport de la sección 7, zoom y textos largos en español.
- [ ] Recorrer con teclado y lector de pantalla navegación, formularios y diálogos.
- [ ] Medir contraste de cada par efectivo, incluyendo estados, opacidad y superficies elevadas.
- [ ] Probar claro/oscuro/sistema y persistencia de preferencia cuando se implemente.
- [ ] Ejecutar tests, build y lint del frontend cuando cambie código; añadir pruebas de interacción y capturas comparativas según alcance.

## 12. Decisiones pendientes y mantenimiento

- **Fuentes:** confirmar carga real y resolver distribución/licencias antes de afirmar equivalencia visual con el template.
- **Modo oscuro:** pendiente de implementación, estados semánticos completos y revisión visual.
- **Uniformidad:** padding 26 px, gaps 6/10/14 px y pesos 800 actuales no desaparecen por definir una escala nueva. Adoptar gradualmente sin un rediseño global.
- **Contraste existente:** revisar usos informativos de `--color-muted`, bordes demasiado suaves y otros colores directos. Los pares aprobados aquí no corrigen automáticamente esos usos.
- **Template local:** `sitio/` estaba sin seguimiento en Git al redactar esta guía; sus rutas pueden no estar disponibles en otro checkout. Los valores esenciales se reproducen aquí. No añadir sus assets al repositorio ni redistribuirlos sin revisar su licencia.
- **Evidencia:** se inspeccionaron fuentes y se calcularon los ratios documentados; no se ejecutó una auditoría visual en navegador ni una certificación WCAG.

Actualizar este documento al aprobar una nueva decisión visual: registrar origen, valor, uso, tema, estado de implementación y validación. No convertirlo en backlog paralelo ni presentar una propuesta como funcionalidad existente.
