# Feature Specification: Visor web de capturas

**Feature Branch**: `002-capture-viewer`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "UI web de solo lectura para ver las capturas de logs/, siguiendo la maqueta A (explorador de tres paneles) con colores PetruTheme y agrupación por sesión y turnos"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Recorrer sesiones, turnos y peticiones (Priority: P1)

Una persona abre el visor en su navegador, elige una sesión, ve sus turnos (cada mensaje suyo
y las peticiones que generó) y abre una petición para leer sus bloques de forma visual.

**Why this priority**: es el valor central. Hoy hay que leer archivos sueltos.

**Independent Test**: con capturas de ejemplo de dos sesiones y varios turnos, abrir el visor
y llegar a cualquier petición en tres selecciones como máximo.

**Acceptance Scenarios**:

1. **Given** capturas de varias sesiones, **When** la persona abre el visor, **Then** ve las
   sesiones de la más reciente a la más antigua, cada una con su nombre, identificador, fecha
   y número de peticiones.
2. **Given** una sesión con varios mensajes suyos, **When** la selecciona, **Then** ve un
   grupo por turno con el mensaje, el número de peticiones y la duración total, y puede
   plegarlo.
3. **Given** una petición seleccionada, **When** mira su detalle, **Then** ve los bloques
   enviados y recibidos, cada uno con su tipo escrito, su color y su tamaño, y puede plegarlos.
4. **Given** las llamadas automáticas del agente (título, sugerencia), **When** aparecen en un
   turno, **Then** se marcan como auxiliares.

---

### User Story 2 - Leer la captura como texto o en crudo (Priority: P2)

Desde el detalle, la persona alterna entre la vista visual, el documento legible y los datos
completos de petición y respuesta.

**Why this priority**: la vista visual resume; para depurar hace falta el contenido completo.

**Independent Test**: en una petición, alternar las tres vistas y comparar Texto y Raw con los
archivos de la captura.

**Acceptance Scenarios**:

1. **Given** una petición abierta, **When** elige "Texto", **Then** ve el documento legible de
   la captura, incluidas las cabeceras con las credenciales ocultas.
2. **Given** una petición abierta, **When** elige "Raw", **Then** ve el contenido completo de
   la petición y de la respuesta, sin recortes.

---

### User Story 3 - Reconocer lo que salió mal (Priority: P3)

La persona detecta de un vistazo errores del proveedor, respuestas cortadas o incompletas y
peticiones repetidas que no se capturaron.

**Why this priority**: es útil para diagnosticar, pero el visor sirve sin ello.

**Independent Test**: con capturas de ejemplo de cada caso, identificarlos sin abrir archivos.

**Acceptance Scenarios**:

1. **Given** una petición con error, cancelada, cortada o cerrada por el proxy, **When** se
   muestra la lista, **Then** la petición y su turno lo señalan con texto además de color.
2. **Given** una respuesta truncada o con partes no interpretadas, **When** se abre, **Then**
   el detalle lo indica y muestra lo recibido.
3. **Given** repeticiones omitidas en una sesión, **When** se selecciona, **Then** se indica
   cuántas fueron.

### Edge Cases

- No hay capturas o la carpeta no existe: se explica cómo generarlas.
- Captura a medio escribir, con un archivo ausente o dañado: las demás se siguen viendo y
  esa se señala.
- Archivos de un formato anterior o sin sesión: se agrupan en "Sin sesión" o se indica que no
  se pueden mostrar.
- Sin respuesta, respuesta vacía o razonamiento sin texto visible: se dice expresamente.
- Dos sesiones cuyo identificador corto coincide: se mantienen separadas.
- Sesión sin petición de título: se nombra con el primer mensaje disponible o su identificador.
- La primera captura de una sesión ya trae historial: esos turnos anteriores no se presentan
  como capturados.
- Una petición no se puede asignar a un turno: queda visible en un grupo señalado.
- Capturas de unos 20 MB y carpetas con miles de capturas.

## Requirements *(mandatory)*

### Functional Requirements

**Navegación**

- **FR-001**: El visor MUST mostrar tres zonas: sesiones, turnos con sus peticiones y detalle,
  con la disposición de la maqueta aprobada, y apilarlas en pantallas estrechas.
- **FR-002**: El visor MUST agrupar las capturas por sesión usando el identificador completo.
- **FR-003**: El visor MUST agrupar las peticiones de una sesión por turno. Un turno empieza
  con un mensaje nuevo escrito por la persona; los resultados de herramientas y el texto que
  añade el propio agente no inician turnos.
- **FR-004**: Cada captura legible MUST aparecer exactamente una vez.
- **FR-005**: Las peticiones automáticas del agente SHOULD marcarse como auxiliares; ante la
  duda se muestran como normales. Nunca se ocultan.

**Detalle**

- **FR-006**: La vista Visual MUST mostrar por separado lo enviado y lo recibido, en bloques
  con tipo (sistema, herramientas, historial, usuario, llamada, resultado, razonamiento,
  respuesta, error u otro), tamaño y contenido, plegables.
- **FR-007**: Al abrir una petición MUST aparecer plegados todos los bloques salvo lo escrito
  por la persona y el texto de la respuesta; el historial anterior se reúne en un solo bloque.
- **FR-019**: La interfaz MUST estar en inglés por defecto, permitir cambiar a español y
  recordar la elección. El contenido capturado no se traduce.
- **FR-020**: El visor MUST ofrecer actualización automática cada 5, 10 o 30 segundos, apagada
  por defecto, sin perder la sesión, la petición ni los bloques abiertos.
- **FR-021**: El visor MUST mostrar las capturas de Claude Code y de Codex con sus turnos y
  bloques, y decir con texto qué agente fue.
- **FR-008**: El visor MUST ofrecer las vistas Visual, Texto y Raw.
- **FR-009**: El visor MUST mostrar de cada petición hora, modelo, duración, estado, resultado
  e identificador, y una tira con la proporción de sus bloques en la lista.
- **FR-010**: El contenido muy grande SHOULD mostrarse recortado con la opción de verlo entero.

**Apariencia**

- **FR-011**: El visor MUST usar la paleta PetruTheme, abrir en tema oscuro, permitir cambiar
  a claro y recordar la elección.
- **FR-012**: Ningún tipo de bloque ni estado MUST distinguirse solo por color, y todo MUST
  poder usarse con teclado.

**Seguridad y convivencia**

- **FR-013**: El visor MUST ser de solo lectura: no modifica capturas ni envía peticiones al
  proveedor.
- **FR-014**: El visor MUST ser accesible solo desde la propia máquina y MUST impedir que otros
  sitios web lean las capturas a través del navegador.
- **FR-015**: El contenido capturado MUST mostrarse sin ejecutarse nunca, y el visor MUST NOT
  cargar recursos externos.
- **FR-016**: Un fallo del visor MUST NOT afectar al proxy ni al agente.
- **FR-017**: El visor MUST explicar cómo abrirlo al arrancar, e informar con claridad si no
  puede iniciarse o leer las capturas.

**Cambio en la captura**

- **FR-018**: El registro de omisiones MUST incluir la sesión, para poder mostrarlas en ella.
  Las líneas anteriores sin sesión se muestran como omisiones sin sesión.

### Key Entities

- **Sesión**: conversación del agente. Identificador, nombre, fechas, turnos y omisiones.
- **Turno**: un mensaje de la persona y las peticiones que generó.
- **Petición**: una captura. Metadatos, resultado, si es auxiliar y sus bloques.
- **Bloque**: parte de lo enviado o recibido. Tipo, tamaño y contenido.
- **Omisión**: repeticiones no capturadas, con su sesión, momento y cantidad.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Desde que abre el visor, la persona llega a cualquier petición en 3 selecciones o
  menos.
- **SC-002**: El 100% de las capturas legibles aparece una sola vez.
- **SC-003**: 0 contenido capturado ejecutado y 0 conexiones a terceros.
- **SC-004**: Con 1000 capturas, la lista de sesiones aparece en menos de 2 segundos.
- **SC-005**: Una petición de hasta 1 MB se abre en menos de 1 segundo, y una de 20 MB en
  menos de 5 sin bloquear la página.
- **SC-006**: 0 archivos de `logs/` creados, cambiados o borrados por el visor.

## Assumptions

- Lo usa una sola persona en su propia máquina.
- Las capturas nuevas aparecen al recargar la página o con la actualización automática.
- El visor puede abrirse sin que el proxy esté en marcha.
- Las capturas no traen identificador de turno: se deduce, y la regla exacta se valida en el
  plan con capturas reales.
- El visor no oculta nada más que lo que el proxy ya ocultó; los contenidos pueden incluir
  secretos escritos en la conversación.
- Fuera de alcance: buscar, filtrar, editar, borrar, exportar, reenviar, acceso remoto,
  actualización instantánea (sin intervalo).
- La referencia visual está en [design/](./design/README.md).
