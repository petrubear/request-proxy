---
description: "Tareas para el visor web de capturas"
---

# Tasks: Visor web de capturas

**Input**: `specs/002-capture-viewer/` (plan, spec, research, data-model, contracts, quickstart, design)

**Tests**: obligatorias (constitución, principio VI). Escribirlas primero y ver que fallan.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: paralelizable (archivos distintos, sin dependencias pendientes)
- **[Story]**: US1, US2 o US3 de spec.md

Reglas para todas: datos de prueba sintéticos, nunca capturas reales; las pruebas usan
carpetas temporales; en el navegador solo `textContent`, sin `innerHTML` ni atributos `style`.

## Phase 1: Setup

- [ ] T001 Añadir el script `ui`=`tsx src/viewer/cli.ts` en `package.json`
- [ ] T002 [P] Activar `allowJs` y `checkJs` en `tsconfig.json` para que `npm run typecheck` cubra `src/viewer/public/`; crear `tsconfig.web.json` solo si eso falla

---

## Phase 2: Foundational (bloquea todas las historias)

El acceso seguro va aquí para que el visor nunca sirva capturas sin protección.

- [ ] T003 [P] Crear generador de capturas sintéticas (`.md`, `request.json`, `response.json` según `specs/001-proxy-capture/contracts/capture-files.md`, con las formas de mensaje de research.md §3) en `tests/helpers/fake-logs.ts`
- [ ] T004 [P] Pruebas de acceso en `tests/integration/viewer-security.test.ts`: solo `127.0.0.1`; `Host`, `Origin` y `Sec-Fetch-Site` ajenos dan 403; métodos distintos de GET y HEAD dan 405; rutas estáticas con `..` dan 404; CSP, `nosniff`, `no-store` y ausencia de CORS en todas las respuestas
- [ ] T005 Implementar servidor con esos controles y los archivos estáticos en `src/viewer/server.ts`
- [ ] T006 Implementar en `src/viewer/app.ts` una función que reciba `logDir` (argumentos, puerto 8790, mensaje de arranque, puerto ocupado, carpeta ilegible), dejar `src/viewer/cli.ts` mínimo y crear `tests/helpers/run-viewer.ts` para arrancar con una carpeta de prueba; prueba en `tests/integration/viewer-cli.test.ts`

---

## Phase 3: User Story 1 - Sesiones, turnos y peticiones (P1) 🎯 MVP

**Goal**: recorrer sesión, turno y petición y leer sus bloques en vista Visual.

**Independent Test**: quickstart.md, pasos 1 y 2 con la vista Visual.

### Tests (MANDATORY) ⚠️

- [ ] T007 [P] [US1] Unitarias en `tests/unit/viewer-turns.test.ts`: ancla con cadena y con bloque `text`; recordatorios, mensajes `system`, `tool_result` e interrupciones no inician turno; dos "continúa" dan dos turnos; sugerencia y título marcados y asignados; sin ancla queda sin clasificar; cada captura exactamente una vez
- [ ] T008 [P] [US1] Unitarias en `tests/unit/viewer-blocks.test.ts`: tipos y zonas de data-model.md, historial en un bloque plegado, sistema y herramientas plegados, razonamiento vacío, respuesta `null`, `_proxy.raw`, vista previa de 20 000 caracteres
- [ ] T009 [P] [US1] Integración en `tests/integration/viewer-library.test.ts`: sesiones por id completo y orden; dos ids con los mismos 8 caracteres separados; `sin-sesion`; una cabecera de sesión imitada dentro del contenido se ignora; `.md` ausente, JSON dañado y formato `.bin` señalados; `logs/` vacía o inexistente; en las rutas de capturas y bloques un id válido da 200 y uno inválido, inexistente o enlace simbólico da 404; 1000 capturas de 150 KB listan en menos de 2 s; contenido de `logs/` idéntico tras usar todas las rutas
- [ ] T010 [P] [US1] Unitarias en `tests/unit/viewer-render.test.ts` con un documento simulado: contenido con `<script>` queda como texto; tipo escrito en cada bloque; turnos y bloques plegables con `aria-expanded`; selección por botones

### Implementation

- [ ] T011 [P] [US1] Implementar ancla, turnos y auxiliares como funciones puras en `src/viewer/turns.ts`
- [ ] T012 [P] [US1] Implementar bloques y vista previa en `src/viewer/blocks.ts`
- [ ] T013 [US1] Implementar lectura de `logs/` (inicio del `.md`, nombre de sesión, caché por archivo, tamaño y fecha) en `src/viewer/library.ts`
- [ ] T014 [US1] Añadir `/api/sessions`, `/api/sessions/<key>`, `/api/captures/<id>` y `/api/captures/<id>/blocks/<n>` en `src/viewer/server.ts`
- [ ] T015 [US1] Crear la página de tres zonas, apilables en ancho estrecho, en `src/viewer/public/index.html`
- [ ] T016 [US1] Implementar pintado de sesiones, turnos, peticiones con su tira y bloques en `src/viewer/public/render.js`
- [ ] T017 [US1] Implementar carga y selección en `src/viewer/public/app.js`
- [ ] T018 [P] [US1] Crear estilos PetruTheme oscuro y claro según `specs/002-capture-viewer/design/maqueta-a.dc.html`, con clases y foco visible, en `src/viewer/public/theme.css`
- [ ] T019 [US1] Añadir botón de tema con elección recordada en `src/viewer/public/app.js`
- [ ] T020 [US1] Abrir el visor en el navegador con datos sintéticos (`npx tsx tests/helpers/run-viewer.ts <carpeta>`) y con `logs/` (`npm run ui`), en ambos temas y ancho estrecho, comparar con la maqueta y corregir

**Checkpoint**: MVP utilizable.

---

## Phase 4: User Story 2 - Texto y Raw (P2)

**Goal**: ver el documento legible y los datos completos.

**Independent Test**: comparar ambas vistas con los archivos de una captura.

### Tests (MANDATORY) ⚠️

- [ ] T021 [P] [US2] Integración en `tests/integration/viewer-files.test.ts`: `/api/captures/<id>/files/<md|request|response>` devuelve con 200 bytes idénticos como `text/plain`; otro nombre, un id inválido y un enlace simbólico dan 404
- [ ] T022 [P] [US2] Unitarias en `tests/unit/viewer-views.test.ts`: tres vistas; contenido grande muestra el principio y "ver completo" lo pinta entero por partes

### Implementation

- [ ] T023 [US2] Añadir la ruta de archivos en `src/viewer/server.ts`
- [ ] T024 [US2] Implementar selector Visual, Texto y Raw y pintado por partes en `src/viewer/public/render.js` y `src/viewer/public/app.js`

**Checkpoint**: historias 1 y 2 completas.

---

## Phase 5: User Story 3 - Lo que salió mal (P3)

**Goal**: reconocer errores, cortes, truncados y omisiones.

**Independent Test**: capturas sintéticas de cada caso, identificables sin abrir archivos.

### Tests (MANDATORY) ⚠️

- [ ] T025 [P] [US3] Ampliar `tests/unit/burst.test.ts`, `tests/integration/volume.test.ts` y `tests/integration/privacy.test.ts`: la sesión entra en la clave y `omitted.log` escribe `sesion=<id>` antes de `omitidas=N`
- [ ] T026 [P] [US3] Unitarias en `tests/unit/viewer-omitted.test.ts`: líneas nuevas, antiguas y dañadas
- [ ] T027 [P] [US3] Ampliar `tests/unit/viewer-render.test.ts`: problemas con texto además de color en petición y turno; truncado y no interpretado en el detalle; omisiones por sesión

### Implementation

- [ ] T028 [US3] Incluir la sesión saneada en la clave, en `Episode` y en `omitted.log` en `src/server.ts`, `src/burst.ts` y `src/store.ts`
- [ ] T029 [US3] Actualizar el formato en `specs/001-proxy-capture/contracts/capture-files.md` y `README.md`
- [ ] T030 [US3] Leer omisiones en `src/viewer/omitted.ts` y exponerlas desde `src/viewer/library.ts`
- [ ] T031 [US3] Mostrar estados, avisos y omisiones en `src/viewer/public/render.js`

**Checkpoint**: las tres historias completas.

---

## Phase 6: Polish

- [ ] T032 [P] Pruebas de rendimiento en `tests/integration/viewer-performance.test.ts`: 1 MB abre en menos de 1 s y 20 MB en menos de 5 s; medir y anotar el tiempo de abrir una sesión con 1000 capturas (la especificación no fija límite)
- [ ] T033 [P] Documentar `npm run ui` en `README.md`
- [ ] T034 Ejecutar `npm run typecheck`, `npm test` y `specs/002-capture-viewer/quickstart.md`, incluido abrir la captura de 20 MB en el navegador sin que la página se bloquee y los casos sin evidencia (subagente, `/compact`, skill y mensaje durante una herramienta); ajustar `src/viewer/turns.ts` y `research.md` según el resultado

---

## Dependencies & Execution Order

- Setup → Foundational → US1 → US2 → US3 → Polish.
- US2 y US3 comparten `render.js` y `server.ts`: van en orden.
- US3 cambia el proxy (T028): reiniciarlo para que registre la sesión.
- Dentro de cada fase: pruebas, después implementación.

## Parallel Examples

- US1: T007 a T010 juntas; después T011, T012 y T018.
- US2: T021 y T022.
- US3: T025, T026 y T027.

## Implementation Strategy

1. **MVP**: fases 1 a 3 (T001-T020). Parar y revisar la interfaz con el usuario.
2. Añadir Texto y Raw (US2).
3. Añadir estados y omisiones (US3).
4. Rendimiento, documentación y validación.
5. Commit cuando el usuario lo pida.
