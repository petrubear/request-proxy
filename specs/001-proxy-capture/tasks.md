---
description: "Tareas para el proxy con captura"
---

# Tasks: Proxy con captura

**Input**: `specs/001-proxy-capture/` (plan, spec, research, data-model, contracts, quickstart)

**Tests**: obligatorias (constitución, principio VI). Escribirlas primero y ver que fallan.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: paralelizable (archivos distintos, sin dependencias pendientes)
- **[Story]**: US1, US2 o US3 de spec.md

El código se reimplementa desde estos documentos; no se copia de la herramienta de
referencia ni se enlaza su repositorio.

## Phase 1: Setup

- [X] T001 Crear `package.json` (type module, engines node >=22.15, scripts `start`=`tsx src/cli.ts`, `test`=`node --import tsx --test "tests/**/*.test.ts"`, `typecheck`=`tsc --noEmit`) con devDependencies `tsx`, `typescript`, `@types/node`, e instalar
- [X] T002 [P] Crear `tsconfig.json` estricto (module nodenext, incluye `src/` y `tests/`)

---

## Phase 2: Foundational (bloquea todas las historias)

Ocultación e identificadores van aquí para que ninguna captura real se guarde sin ellos.

- [X] T003 [P] Crear proveedor simulado (responde en trozos controlables, comprime, corta, registra los bytes y cabeceras recibidos) en `tests/helpers/fake-upstream.ts`
- [X] T004 [P] Pruebas de ocultación en `tests/unit/redact.test.ts`: lista y sufijos de research.md §7, `cookie`, `set-cookie`, query `?key=` oculta, `beta` visible, cabeceras de límites de tokens visibles
- [X] T005 [P] Pruebas de almacenamiento en `tests/unit/store.test.ts`: ID ordenable, 1000 IDs del mismo milisegundo distintos, no sobrescribe, permisos 0700/0600, crea `logs/`
- [X] T006 [P] Implementar `redactHeaders` y `redactPath` en `src/redact.ts`
- [X] T007 [P] Implementar identificadores y escritura asíncrona de los tres archivos (flag `wx`) en `src/store.ts`
- [X] T008 [P] Definir el tipo `Target` y el destino `claude` (proveedor, `launchCommand`, `isCapturable` por pathname) en `src/targets.ts`, con prueba en `tests/unit/targets.test.ts`

---

## Phase 3: User Story 1 - Claude Code a través del proxy (P1) 🎯 MVP

**Goal**: usar Claude Code sin diferencias y leer cada intercambio en `logs/`.

**Independent Test**: quickstart.md, "Manual: Claude Code".

### Tests (MANDATORY) ⚠️

- [X] T009 [P] [US1] Integración en `tests/integration/forward.test.ts`: cabeceras (incluido `accept-encoding`) y body llegan intactos; respuesta idéntica byte a byte, también comprimida; el primer trozo llega antes de que termine la respuesta y con menos de 100 ms añadidos; solo escucha en `127.0.0.1`; con un agente que lee lento y una respuesta grande, el proveedor deja de poder enviar hasta que se vuelve a leer; tras una cancelación del agente y un proveedor caído, atiende la petición siguiente
- [X] T010 [P] [US1] Integración en `tests/integration/capture.test.ts`: tres archivos según contracts/capture-files.md, `request.json` y `response.json` con el contenido completo, sin valores centinela de credenciales en el `.md`; conteo de tokens reenviado y no capturado; error del proveedor capturado
- [X] T011 [P] [US1] Unitarias en `tests/unit/render-anthropic.test.ts`: SSE y JSON con texto, thinking, tool_use por fragmentos y usage; SSE truncado; formato desconocido; gzip, br, zstd y codificación no soportada

### Implementation

- [X] T012 [US1] Implementar `createProxy({ target, logDir, port, upstream? })` en `src/server.ts`: escucha en `127.0.0.1`, quita solo cabeceras de salto y `host`, reenvía petición y respuesta como bytes respetando contrapresión, copia ambos y captura tras terminar sin bloquear el reenvío; los errores de petición, respuesta y captura se atienden cerrando el otro extremo, sin terminar el proceso (depende de T006-T008)
- [X] T013 [P] [US1] Implementar descompresión asíncrona (`zlib` como import por defecto) y documento con bloque de metadatos y orden de secciones en `src/render/document.ts`
- [X] T014 [P] [US1] Implementar vista de Anthropic (system, tools, mensajes, respuesta reensamblada) en `src/render/anthropic.ts`
- [X] T015 [US1] Conectar el formateo en `src/server.ts`; si falla, guardar igualmente los JSON y un `.md` con la nota
- [X] T016 [US1] Implementar arranque mínimo `claude [--port N]` que imprime dirección, carpeta y orden de lanzamiento, y una línea por intercambio, en `src/cli.ts`
- [X] T017 [US1] Ejecutar la prueba manual de Claude Code de `specs/001-proxy-capture/quickstart.md` con el usuario y corregir lo que aparezca

**Checkpoint**: MVP utilizable con Claude Code.

---

## Phase 4: User Story 2 - Confiar en las capturas (P2)

**Goal**: sin credenciales escritas, sin sobrescrituras, cortes marcados y bucles acotados.

**Independent Test**: las pruebas de esta fase con el proveedor simulado.

### Tests (MANDATORY) ⚠️

- [X] T018 [P] [US2] Integración en `tests/integration/cuts.test.ts`: corte del proveedor destruye la conexión del agente; cancelación del agente aborta hacia el proveedor; cierre del proxy; las tres capturas con su `outcome` y lo recibido
- [X] T019 [P] [US2] Unitarias en `tests/unit/burst.test.ts` con reloj inyectado: más de 20 en 2 s se omiten mientras dure el bucle (no se reinicia a los 2 s), otra clave intercalada no lo reinicia, termina tras 2 s en calma
- [X] T020 [P] [US2] Integración en `tests/integration/volume.test.ts`: 100 peticiones simultáneas distintas dan 100 capturas; bucle de 1000 idénticas da como máximo 20 y una línea en `omitted.log`; un body de 20 MB no detiene otro stream activo
- [X] T021 [P] [US2] Integración en `tests/integration/privacy.test.ts`: valores centinela en cabeceras, cookies, `set-cookie` y URL ausentes de `.md`, `omitted.log` y consola, e intactos en el proveedor

### Implementation

- [X] T022 [US2] Implementar manejo de cortes y `outcome` (`upstream-cut`, `client-cut`, `upstream-error`, `shutdown`) y un `close()` que guarda lo pendiente en `src/server.ts`
- [X] T023 [P] [US2] Implementar el freno por clave (método, ruta, hash del body, resultado) con episodios en `src/burst.ts`
- [X] T024 [US2] Integrar el freno en `src/server.ts` y escribir `omitted.log` al cerrar cada episodio y al apagar, en `src/store.ts`
- [X] T025 [US2] Atender SIGINT y SIGTERM llamando a `close()` en `src/cli.ts`

**Checkpoint**: historias 1 y 2 completas.

---

## Phase 5: User Story 3 - Arranque y fallos claros (P3)

**Goal**: cada fallo dice qué pasó y qué hacer.

**Independent Test**: tabla de `contracts/cli.md`.

### Tests (MANDATORY) ⚠️

- [X] T026 [P] [US3] Integración en `tests/integration/cli.test.ts`: uso sin destino, puerto ocupado, `--port`, salida de arranque, sin rastros de pila, requisito zstd ausente
- [X] T027 [P] [US3] Integración en `tests/integration/errors.test.ts`: proveedor inaccesible da 502 con `"source": "request-proxy"`; `logs/` sin permisos sigue reenviando y avisa; WebSocket recibe 426 con aviso

### Implementation

- [X] T028 [US3] Implementar respuesta 502, rechazo 426 en el evento `upgrade` y aviso de captura perdida en `src/server.ts`
- [X] T029 [US3] Implementar uso, puerto ocupado y comprobación de requisitos antes de arrancar en `src/cli.ts`

**Checkpoint**: Claude Code completo.

---

## Phase 6: User Story 1 (ampliación) - Codex

Retomada el 2026-12-22. Falta T035: la prueba interactiva con el usuario.

**Goal**: la historia 1 también con Codex, con suscripción o clave API.

**Independent Test**: quickstart.md, "Manual: Codex".

- [X] T030 [P] [US1] Casos `codex` y `codex-api` en `tests/unit/targets.test.ts`
- [X] T031 [US1] Añadir destinos `codex` (`chatgpt.com`) y `codex-api` (`api.openai.com`) en `src/targets.ts` y `src/cli.ts`
- [X] T032 [US1] Verificar con codex-cli y el proxy que `-c openai_base_url=...` redirige, que tras el 426 usa HTTP, la ruta y la codificación reales (bastan los JSON y el `.md` con la nota de formato no interpretado); anotar el resultado en `specs/001-proxy-capture/research.md`. Si falla, detenerse y consultar al usuario
- [X] T033 [US1] Unitarias en `tests/unit/render-openai.test.ts` según el formato observado (SSE, JSON, llamadas a herramientas, body zstd), con datos sintéticos y nunca con capturas reales
- [X] T034 [US1] Implementar vista de OpenAI Responses en `src/render/openai.ts`
- [ ] T035 [US1] Ejecutar la prueba manual de Codex de `specs/001-proxy-capture/quickstart.md`; la ruta con clave API solo si hay clave, y si no, anotarla como no verificada
  - 2026-12-22: hay capturas de la TUI (`originator: codex-tui`) con herramientas y una
    cancelación. Solo falta confirmar que `codex` sin `-c` sigue funcionando.

---

## Phase 7: Polish

- [X] T036 [P] Crear `README.md`: requisitos, uso, archivos generados, dependencias de desarrollo y aviso de que los bodies pueden contener secretos
- [X] T037 Ejecutar `npm run typecheck`, `npm test` y la validación de `specs/001-proxy-capture/quickstart.md`, incluido el tiempo hasta la primera captura (menos de 2 minutos) (sin la parte de Codex, entonces pospuesta; el tiempo hasta la primera captura no se cronometró)

---

## Dependencies & Execution Order

- Setup → Foundational → US1 (Claude) → US2 → US3 → US1 (Codex) → Polish.
- US2 y US3 modifican `src/server.ts` y `src/cli.ts`: van en orden, no a la vez.
- US3 no depende de US2 para probarse.
- Codex requiere el rechazo 426 de US3 (T028).
- Dentro de cada fase: pruebas, después implementación.

## Parallel Examples

- Foundational: T003, T004, T005 juntas; luego T006, T007, T008.
- US1: T009, T010, T011; después T013 y T014.
- US2: T018 a T021.
- US3: T026 y T027.
- Codex: ninguna; va en orden porque las pruebas de formato dependen de la verificación real.

## Implementation Strategy

1. **MVP**: fases 1 a 3 (T001-T017). Parar y validar con Claude Code real.
2. Añadir fiabilidad (US2) y mensajes de error (US3).
3. Añadir Codex.
4. Commit al cerrar cada fase, cuando el usuario lo pida.

Kiro CLI no tiene tareas: se probará aparte cuando el proxy funcione.
