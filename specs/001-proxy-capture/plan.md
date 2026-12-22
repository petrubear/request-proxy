# Implementation Plan: Proxy con captura

**Branch**: `main` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-proxy-capture/spec.md`

## Summary

Proxy HTTP local que reenvía las peticiones de Claude Code y Codex a su proveedor, copia los
cuerpos en ambos sentidos y, al terminar cada intercambio, escribe en `logs/` un documento
legible y dos archivos JSON (petición y respuesta). Primero Claude Code, después Codex.

## Technical Context

**Language/Version**: TypeScript sobre Node.js 22.15 o superior

**Primary Dependencies**: ninguna en ejecución aparte de Node. Para desarrollo y arranque:
`tsx` (ejecutar TypeScript), `typescript` (comprobar tipos), `@types/node`

**Storage**: archivos en `logs/`

**Testing**: `node:test` con un proveedor simulado local

**Target Platform**: macOS y Linux, máquina del usuario

**Project Type**: cli

**Performance Goals**: menos de 100 ms añadidos a la primera parte de la respuesta

**Constraints**: solo loopback; la captura nunca bloquea el reenvío

**Scale/Scope**: un usuario, hasta 100 peticiones simultáneas, bodies de varios MB

## Constitution Check

*GATE: evaluado antes de la investigación y de nuevo tras el diseño.*

| Principio | Antes | Después | Cómo se cumple |
|-----------|-------|---------|----------------|
| I. Proxy transparente | Con excepción | Con excepción | Bytes sin tocar en ambos sentidos; excepción WebSocket abajo |
| II. Local y privado | Cumple | Cumple | `127.0.0.1`, ocultación central, archivos solo del propietario |
| III. Capturas completas | Cumple | Cumple | ID único, estado incompleto, contenido completo en JSON, freno por clave |
| IV. UI web | No aplica | No aplica | No hay UI en esta funcionalidad |
| V. Errores explícitos | Cumple | Cumple | Mensajes definidos en `contracts/cli.md` |
| VI. Pruebas y simplicidad | Cumple | Cumple | Regresión por cada defecto corregido; sin dependencias de ejecución |

## Project Structure

### Documentation (this feature)

```text
specs/001-proxy-capture/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── cli.md
│   └── capture-files.md
└── tasks.md             # lo crea /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── cli.ts               # argumentos, requisitos, arranque y cierre
├── server.ts            # reenvío, cortes, rechazo de WebSocket
├── targets.ts           # Claude Code y Codex: proveedor, rutas, orden de lanzamiento
├── redact.ts            # ocultación de cabeceras y URL
├── burst.ts             # freno de bucles
├── store.ts             # identificadores y escritura de archivos
└── render/
    ├── document.ts      # documento legible y descompresión
    ├── anthropic.ts
    └── openai.ts

tests/
├── unit/
└── integration/
```

**Structure Decision**: proyecto único. La UI futura leerá `logs/`.

## Orden de entrega

El punto 4 (Codex) está pospuesto por decisión del usuario (2026-12-21).

1. Claude Code: reenvío y captura (historia 1).
2. Fiabilidad: ocultación, cortes, identificadores, freno (historia 2).
3. Arranque y errores (historia 3).
4. Codex. Primera tarea: comprobar con codex-cli que la redirección y el paso a HTTP
   funcionan, con suscripción. La ruta con clave API se comprueba si hay clave disponible.

## Notas de verificación

- SC-004 (100 peticiones, 100 capturas) se prueba con contenidos distintos; con contenidos
  idénticos se aplica el límite de FR-012.
- Una prueba envía un body grande mientras otro stream está activo y mide que no se detiene.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Principio I: se responde 426 a WebSocket | Permite capturar Codex por HTTP | Reenviar WebSocket exige otro formato de captura y mucho más código |
