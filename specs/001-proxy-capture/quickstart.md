# Quickstart: validación

## Requisitos
Node 22.15+, `npm install`, Claude Code y Codex con sesión iniciada.

## Automática
```bash
npm run typecheck
npm test
```
Cubre con un proveedor simulado: respuesta idéntica en bytes, ocultación (valores centinela
buscados en `logs/` y consola), 100 peticiones distintas, cortes de proveedor, agente y
cierre, bucle de 1000, puerto ocupado, proveedor caído, `logs/` sin permisos y body grande.

## Manual: Claude Code
1. `npm start` (todos los agentes) o `npm start -- claude`
2. En otra terminal, ejecutar la orden que se muestra y pedir algo que use una herramienta.
3. Esperado: la respuesta aparece a medida que llega y en `logs/` hay un `.md` legible con
   sus archivos `.request.json` y `.response.json`, sin credenciales en el `.md`.

## Manual: Codex
1. `npm start -- codex` (o `codex-api`)
2. Ejecutar la orden mostrada y hacer una petición.
3. Esperado: aviso de WebSocket rechazado (si lo intenta), respuesta normal y captura
   legible. Después, `codex` sin la opción `-c` funciona como antes.

Formato en [contracts/capture-files.md](./contracts/capture-files.md).
