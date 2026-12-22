# Feature Specification: Proxy con captura

**Feature Branch**: `001-proxy-capture`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "el proxy con captura, destino texto plano en una carpeta "logs" la ui se hara despues"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Usar el agente a través del proxy y ver lo capturado (Priority: P1)

Una persona arranca el proxy, conecta su agente de código siguiendo las instrucciones que
aparecen en pantalla y trabaja como siempre. Después abre la carpeta `logs` y lee en texto
plano qué se envió al modelo y qué respondió.

**Why this priority**: es el valor central de la herramienta. Sin esto no hay nada que ver.

**Independent Test**: arrancar el proxy, hacer una pregunta con el agente y comprobar que la
respuesta llega igual que sin proxy y que aparece una captura legible en `logs`.

**Acceptance Scenarios**:

1. **Given** el proxy en marcha y el agente conectado, **When** el agente hace una petición al
   modelo, **Then** recibe la misma respuesta que recibiría sin proxy, entregada a medida que
   llega.
2. **Given** una petición terminada, **When** la persona abre `logs`, **Then** encuentra un
   documento legible con fecha, destino, resultado, cabeceras, instrucciones de sistema,
   herramientas, mensajes y respuesta reconstruida, junto con lo enviado y lo
   recibido en archivos JSON.
3. **Given** una respuesta comprimida o con un formato que no se reconoce, **When** se guarda
   la captura, **Then** el contenido se conserva completo en el JSON y el documento legible muestra lo que se
   pueda, indicando qué no se pudo interpretar.
4. **Given** Claude Code o Codex, **When** la persona lo elige al
   arrancar y sigue las instrucciones, **Then** puede trabajar a través del proxy y sus
   intercambios con el modelo quedan capturados y legibles.

---

### User Story 2 - Confiar en las capturas (Priority: P2)

La persona puede usar las capturas para analizar el comportamiento del agente sabiendo que no
faltan datos sin aviso, que ninguna pisa a otra y que las credenciales de cabeceras y
direcciones no quedaron escritas.

**Why this priority**: corrige los fallos conocidos de la herramienta de referencia. Una
captura incompleta o con credenciales es un riesgo.

**Independent Test**: con un proveedor simulado, lanzar peticiones simultáneas, cortar
respuestas a mitad y repetir una petición en bucle; revisar `logs` y la consola.

**Acceptance Scenarios**:

1. **Given** una petición con credenciales en cabeceras, cookies o en la dirección, **When**
   se revisan `logs` y la consola, **Then** los valores aparecen ocultos y el proveedor los
   recibió intactos.
2. **Given** dos o más peticiones en el mismo instante, **When** terminan, **Then** cada una
   tiene su propia captura.
3. **Given** una respuesta en curso, **When** el proveedor o el agente cortan la conexión,
   **Then** el otro extremo se cierra y la captura queda marcada como incompleta con lo
   recibido hasta ese momento.
4. **Given** un agente atrapado en un bucle de la misma petición fallida, **When** se supera
   el umbral, **Then** se dejan de guardar capturas mientras dure el bucle, las peticiones se
   siguen reenviando y queda registrado cuántas se omitieron.

---

### User Story 3 - Entender el arranque y los fallos (Priority: P3)

La persona sabe desde el primer momento cómo conectar su agente y, si algo falla, entiende si
el problema es del proxy, del agente o del proveedor.

**Why this priority**: evita perder tiempo diagnosticando, pero la captura funciona sin ello.

**Independent Test**: arrancar el proxy con el puerto ocupado, con el proveedor inaccesible y
sin permiso de escritura en `logs`, y leer los mensajes.

**Acceptance Scenarios**:

1. **Given** un arranque correcto, **When** el proxy queda escuchando, **Then** muestra la
   dirección, la carpeta de capturas y la orden exacta para lanzar el agente a través de él.
2. **Given** el puerto ocupado, **When** se arranca el proxy, **Then** informa del conflicto y
   de cómo usar otro puerto, sin mostrar un rastro de error sin explicación.
3. **Given** un proveedor inaccesible, **When** el agente hace una petición, **Then** recibe
   un error que identifica al proxy como origen del aviso y la consola explica la causa.
4. **Given** que no se puede escribir en `logs`, **When** llega una petición, **Then** se
   reenvía igualmente y la consola avisa de que la captura se perdió.

### Edge Cases

- Peticiones y respuestas muy grandes (conversaciones largas, imágenes).
- El proveedor responde con un error: la captura se guarda igual, con su resultado.
- El proxy se detiene mientras hay respuestas en curso: se guardan como incompletas.
- La carpeta `logs` no existe: se crea.
- El agente intenta abrir un canal persistente (WebSocket): se rechaza con un aviso para que
  use peticiones normales.
- Peticiones que no son de generación del modelo (por ejemplo, conteo de tokens): se
  reenvían sin capturar.

## Requirements *(mandatory)*

### Functional Requirements

**Reenvío**

- **FR-001**: El sistema MUST reenviar cada petición al proveedor con la autenticación y el
  contenido intactos, ajustando solo lo necesario para el transporte.
- **FR-002**: El sistema MUST entregar la respuesta al agente a medida que llega, con el mismo
  resultado y contenido que envía el proveedor.
- **FR-003**: El reenvío MUST NOT depender de que la captura tenga éxito ni esperar a que
  termine.
- **FR-004**: El sistema MUST aceptar conexiones solo desde la propia máquina.
- **FR-005**: El sistema MUST rechazar los intentos de canal persistente (WebSocket) con un
  aviso en consola, para que el agente use peticiones normales.
- **FR-006**: El sistema MUST funcionar con Claude Code y Codex, cada uno contra su
  proveedor habitual y con su forma de autenticación habitual (suscripción o clave).
- **FR-017**: El sistema MUST mostrar una vista legible del formato de ambos, incluidas las respuestas que no viajan como texto.
- **FR-018**: Conectar un agente MUST NOT cambiar su configuración de forma permanente sin
  aviso; si hace falta cambiarla, el sistema MUST indicar cómo deshacerlo.

**Captura**

- **FR-007**: El sistema MUST guardar en la carpeta `logs` cada petición de generación del
  modelo y su respuesta.
- **FR-008**: Cada captura MUST incluir un documento de texto plano legible y, por separado,
  en archivos JSON, el contenido enviado y recibido,
  descomprimido y, si hubo streaming, reensamblado, sin descartar datos.
- **FR-009**: Cada captura MUST tener un identificador único que además permita ordenarlas
  cronológicamente.
- **FR-019**: El nombre de los archivos de una captura MUST incluir la sesión del agente
  cuando este la envíe.
- **FR-010**: Las credenciales en cabeceras (incluidas cookies), en la dirección y en las
  cabeceras de respuesta MUST aparecer ocultas en `logs` y en consola.
- **FR-011**: Si el proveedor, el agente o el cierre del proxy cortan una respuesta, el
  sistema MUST cerrar la conexión afectada y guardar la captura marcada como incompleta, con
  la causa.
- **FR-012**: Cuando haya más de 20 peticiones con el mismo destino, contenido y resultado en
  2 segundos, el sistema MUST dejar de capturar esas repeticiones hasta que pasen 2 segundos
  sin ellas, y MUST registrar cuántas omitió. Las peticiones distintas se siguen capturando.
- **FR-013**: Las capturas SHOULD ser legibles solo por el usuario que ejecuta el proxy.

**Arranque y errores**

- **FR-014**: Al arrancar, el sistema MUST mostrar la dirección local, la carpeta de capturas
  y cómo lanzar el agente a través del proxy.
- **FR-015**: Los usuarios MUST poder cambiar el puerto.
- **FR-016**: Un puerto ocupado, un proveedor inaccesible, un contenido que no se puede
  interpretar, un fallo de escritura o un requisito del sistema no cumplido MUST producir un
  mensaje que diga qué pasó y qué hacer.

### Key Entities

- **Captura**: registro de un intercambio. Identificador, momento, destino, resultado, estado
  (completa o incompleta y causa), documento legible y JSON de petición y respuesta.
- **Destino**: agente y proveedor a los que sirve el proxy, con las instrucciones para
  conectar el agente.
- **Registro de omisiones**: cuántas repeticiones no se capturaron, de qué petición y cuándo.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona pasa de arrancar el proxy a leer su primera captura en menos de 2
  minutos, con cualquiera de los dos agentes.
- **SC-002**: En el 100% de los casos de prueba, el agente recibe el mismo resultado y
  contenido con proxy y sin él.
- **SC-003**: 0 credenciales de cabeceras o direcciones visibles en `logs` o en consola.
- **SC-004**: 100 peticiones simultáneas producen 100 capturas distintas.
- **SC-005**: El 100% de las respuestas cortadas quedan registradas como incompletas.
- **SC-006**: Un bucle de 1000 peticiones idénticas seguidas genera como máximo 20 capturas y
  un registro de las omitidas.
- **SC-007**: Con proxy, la primera parte de una respuesta aparece sin demora perceptible
  (menos de 100 ms añadidos).

## Assumptions

- Lo usa una sola persona en su propia máquina.
- La interfaz web se hará en una funcionalidad posterior y queda fuera de este alcance.
- Quedan fuera el acceso remoto y la edición o el reenvío de capturas.
- Orden de construcción: primero Claude Code, ya probado con un agente real en la
  herramienta de referencia; después Codex.
- El soporte de Codex queda pospuesto (2026-12-21). Lo que FR-006, FR-017 y SC-001 piden
  para Codex no forma parte de la entrega actual.
- Kiro CLI queda fuera de esta versión. Cuando el proxy funcione se probará si permite
  redirigir su tráfico (no está comprobado) y, si es así, se especificará aparte.
- Otros agentes y destinos personalizados quedan fuera de esta versión.
- La persona elige el destino al arrancar y el proxy puede recordar la elección.
- El contenido de las peticiones y respuestas puede incluir secretos escritos en la
  conversación; no se garantiza que las capturas estén saneadas.
- No hay borrado automático de capturas; la persona gestiona la carpeta `logs`.
- El rechazo de WebSocket es una excepción conocida al principio I (proxy transparente) y
  debe registrarse en el plan.
