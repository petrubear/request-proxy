<!--
Sync Impact Report
- Version change: plantilla sin completar -> 1.0.0
- Principios modificados: ninguno (adopción inicial)
- Secciones añadidas: Core Principles (I a VI), Restricciones técnicas,
  Flujo de desarrollo y puertas de calidad, Governance
- Secciones eliminadas: ninguna
- Plantillas:
  - ✅ .specify/templates/plan-template.md (puertas de Constitution Check)
  - ✅ .specify/templates/tasks-template.md (las pruebas pasan a ser obligatorias)
  - ✅ .specify/templates/spec-template.md (revisada, sin cambios)
  - ✅ .claude/skills/speckit-tasks/SKILL.md (las pruebas pasan a ser obligatorias)
  - ✅ resto de .claude/skills/speckit-*/SKILL.md (sin conflictos encontrados)
- TODOs pendientes: ninguno
-->

# request-proxy Constitution

request-proxy es un proxy HTTP local que se coloca entre un agente de código y la API del
modelo, guarda lo enviado y lo recibido, y expone una UI web para consultar lo capturado.

## Core Principles

### I. Proxy transparente

- El proxy MUST reenviar la autenticación y el body de cada petición sin modificarlos. Solo
  puede ajustar las cabeceras necesarias para el transporte.
- El proxy MUST entregar la respuesta en streaming, a medida que llega.
- Un fallo en la captura, el formateo o la UI MUST NOT alterar ni bloquear el tráfico
  reenviado, y el reenvío MUST NOT esperar a que terminen la captura, el formateo o la UI.

**Justificación**: el agente debe comportarse igual con o sin el proxy. Si no, lo capturado
no representa la realidad.

### II. Local y privado por defecto

- El proxy y la UI MUST escuchar explícitamente en loopback. El acceso remoto queda fuera
  del alcance.
- Las credenciales en cabeceras (incluidas las cookies) y en la URL (por ejemplo `?key=`)
  MUST ocultarse en todo lo que se persiste como metadato, se muestra en la UI o se escribe
  en consola. El reenvío al proveedor no se ve afectado (principio I).
- Los bodies capturados MUST tratarse como datos sensibles: pueden contener secretos dentro
  de los prompts y no se garantiza que estén saneados. Sus archivos SHOULD ser legibles solo
  por el usuario propietario.
- Las capturas MUST NOT versionarse ni enviarse a servicios externos.

**Justificación**: el proxy ve credenciales y el contenido completo de las conversaciones.

### III. Capturas completas y sin pérdidas

- Cada captura MUST tener un identificador único; dos peticiones simultáneas MUST NOT
  sobrescribirse.
- Si el proveedor o el cliente cortan el stream, el proxy MUST cerrar la conexión del otro
  extremo y guardar la captura marcada como incompleta.
- Los bytes capturados MUST conservarse tal como se recibieron; la descompresión y el
  formateo se aplican solo a las vistas derivadas.
- Ante un bucle de peticiones repetidas, el número de capturas MUST tener un límite efectivo
  mientras dure el bucle, no uno que se reinicie en cada ventana. Las capturas omitidas
  MUST quedar registradas.

**Justificación**: una herramienta de observación que pierde datos en silencio no es fiable.

### IV. La UI web solo observa y desconfía del contenido

- La UI MUST mostrar lo capturado sin modificarlo ni reenviar peticiones al proveedor.
- Todo contenido capturado MUST tratarse como no confiable: se escapa o sanea y nunca se
  ejecuta como HTML o script.
- La UI MUST validar las cabeceras `Host` y `Origin` para impedir que otros sitios web lean
  las capturas a través del navegador. Escuchar en loopback no basta.
- La UI MUST NOT cargar recursos de terceros.
- Las rutas de la UI MUST NOT interferir con las rutas que se reenvían al proveedor.

**Justificación**: los prompts y las respuestas pueden incluir código o marcado hostil.

### V. Errores explícitos

- Un puerto ocupado, un error del proveedor, una codificación no soportada o una versión de
  Node insuficiente MUST producir un mensaje claro que indique qué pasó y qué hacer.
- Los errores MUST NOT silenciarse ni terminar el proceso con un rastro sin explicación.

**Justificación**: el usuario debe distinguir un fallo del proxy de un fallo del agente o
del proveedor.

### VI. Pruebas y simplicidad

- Todo comportamiento nuevo MUST tener pruebas automatizadas, y ninguna tarea está terminada
  hasta que pasan.
- Cada defecto conocido de la herramienta de referencia que aquí se corrige MUST tener una
  prueba que falle sin la corrección.
- La solución MUST ser la más simple que cumpla la especificación; no se añaden funciones
  especulativas.
- Cada dependencia MUST justificarse en el plan, y la documentación MUST NOT declarar "cero
  dependencias" si las hay.

**Justificación**: el proyecto corrige fallos concretos y eso debe poder demostrarse.

## Restricciones técnicas

- Lenguaje y runtime: TypeScript sobre Node.js 22.15 o superior (requerido para zstd).
- El código MUST reimplementarse. La herramienta de referencia no incluye archivo de
  licencia, por lo que MUST NOT copiarse su código.
- El proyecto MUST NOT enlazar ni depender del repositorio de la herramienta de referencia
  (por ejemplo, URLs para reportar problemas).
- El framework de la UI, el formato de almacenamiento, los puertos y los agentes y
  proveedores soportados se deciden en la especificación y el plan de cada funcionalidad.

## Flujo de desarrollo y puertas de calidad

- Cada funcionalidad sigue el flujo de Spec Kit: especificación, plan, tareas e
  implementación.
- El plan MUST superar la sección Constitution Check antes de investigar y después de
  diseñar. Toda excepción se registra en Complexity Tracking.
- Antes de dar un cambio por terminado MUST pasar la comprobación de tipos y las pruebas.

## Governance

Esta constitución prevalece sobre otras prácticas del proyecto.

- **Enmiendas**: se proponen como cambio a este archivo, con su motivo y el informe de
  impacto, y requieren la aprobación del propietario del proyecto.
- **Versionado**: semántico. MAJOR si se elimina o redefine un principio de forma
  incompatible; MINOR si se añade o amplía de forma material; PATCH para aclaraciones.
- **Cumplimiento**: cada plan y cada revisión de código verifican estos principios.

**Version**: 1.0.0 | **Ratified**: 2026-12-21 | **Last Amended**: 2026-12-21
