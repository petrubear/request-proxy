# Implementation Plan: Visor web de capturas

**Branch**: `main` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-capture-viewer/spec.md`

## Summary

Un proceso local aparte del proxy lee `logs/`, organiza las capturas por sesión y turno y
sirve una página estática de tres paneles (maqueta A, colores PetruTheme). La lógica vive en
el servidor, en TypeScript; el navegador solo pinta.

## Technical Context

**Language/Version**: TypeScript sobre Node.js 22.15 o superior; en el navegador, JavaScript
comprobado con `checkJs`

**Primary Dependencies**: ninguna nueva. `node:http` y archivos estáticos

**Storage**: lectura de `logs/`; caché en memoria

**Testing**: `node:test`; el pintado se prueba con un documento simulado propio

**Target Platform**: macOS y Linux, navegador actual en la misma máquina

**Project Type**: web-service local con página estática

**Performance Goals**: lista de sesiones con 1000 capturas en menos de 2 s; petición de 1 MB
en menos de 1 s y de 20 MB en menos de 5 s sin bloquear la página

**Constraints**: solo lectura, solo loopback, sin recursos de terceros

**Scale/Scope**: un usuario, miles de capturas

## Constitution Check

*GATE: evaluado antes de la investigación y de nuevo tras el diseño.*

| Principio | Antes | Después | Cómo se cumple |
|-----------|-------|---------|----------------|
| I. Proxy transparente | Cumple | Cumple | Proceso separado; el único cambio en el proxy es `omitted.log` |
| II. Local y privado | Cumple | Cumple | `127.0.0.1`; muestra solo lo ya ocultado por el proxy |
| III. Capturas completas | Cumple | Cumple | Cada captura aparece una vez; omisiones con sesión |
| IV. UI web | Cumple | Cumple | Solo `GET`, `textContent`, CSP, `Host`/`Origin`, sin terceros |
| V. Errores explícitos | Cumple | Cumple | Puerto ocupado, archivos dañados o ausentes señalados |
| VI. Pruebas y simplicidad | Cumple | Cumple | Sin dependencias nuevas; pruebas de modelo, servidor y pintado |

## Project Structure

### Documentation (this feature)

```text
specs/002-capture-viewer/
├── plan.md, research.md, data-model.md, quickstart.md
├── contracts/http-api.md
├── design/              # maqueta aprobada
└── tasks.md             # lo crea /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── burst.ts, store.ts, server.ts   # sesión en omitted.log
└── viewer/
    ├── cli.ts           # punto de entrada
    ├── app.ts           # argumentos y arranque; recibe la carpeta
    ├── server.ts        # API, archivos estáticos y controles de acceso
    ├── library.ts       # lectura de logs/ y caché
    ├── turns.ts         # turnos y auxiliares (funciones puras)
    ├── blocks.ts        # bloques de una captura
    ├── codex.ts         # turnos y bloques del formato de Codex
    ├── omitted.ts       # lectura de omitted.log
    ├── child.ts         # visor lanzado por el proxy
    └── public/          # index.html, app.js, render.js, theme.css

tests/
├── unit/viewer-*.test.ts
└── integration/viewer-*.test.ts
```

**Structure Decision**: mismo proyecto; el visor queda aislado en `src/viewer/`.

## Orden de entrega

1. Historia 1: modelo, servidor seguro y vista Visual.
2. Historia 2: vistas Texto y Raw.
3. Historia 3: estados, truncados y omisiones (incluye el cambio en el proxy).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Restricción TypeScript: JavaScript en `public/` | El navegador no ejecuta TypeScript | Compilar añade un paso y una herramienta; `checkJs` mantiene la comprobación de tipos |
