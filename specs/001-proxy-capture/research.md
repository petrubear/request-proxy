# Research: Proxy con captura

## 1. Ejecución y dependencias
- **Decision**: Node 22.15+, `tsx` para ejecutar, `node:test` para probar.
- **Rationale**: cubre zstd y evita librerías de ejecución.
- **Alternatives**: ejecución nativa de TypeScript (exige Node 22.18+); compilar antes de
  ejecutar (un paso más); Vitest y librerías de asistente (innecesarios).
- zstd se detecta comprobando que la función existe, con import por defecto de `node:zlib`.

## 2. Reenvío
- **Decision**: reenviar todas las cabeceras salvo las de salto (`connection` y las que
  nombre, `keep-alive`, `transfer-encoding`, `upgrade`, `proxy-connection`) y `host`.
  `accept-encoding` se conserva. Los bodies pasan como bytes, con contrapresión.
- **Rationale**: principio I. La herramienta de referencia quita `accept-encoding` y
  convierte la respuesta a texto, lo que puede alterar bytes.
- **Alternatives**: pedir respuesta sin comprimir (cambia la petición).
- Cortes: si falla el proveedor, se destruye la conexión del agente (cerrarla con normalidad
  haría pasar la respuesta por completa). Si el agente cancela, se aborta hacia el proveedor.

## 3. Destinos

| Destino | Proveedor | Cómo se conecta el agente |
|---------|-----------|---------------------------|
| Claude Code | `api.anthropic.com` | `ANTHROPIC_BASE_URL=http://127.0.0.1:8787 ENABLE_TOOL_SEARCH=true claude` |
| Codex, suscripción | `chatgpt.com` | `codex -c openai_base_url='http://127.0.0.1:8787/backend-api/codex'` |
| Codex, clave API | `api.openai.com` | `codex -c openai_base_url='http://127.0.0.1:8787/openai/v1'` |

- **Claude Code**: probado por el usuario con la herramienta de referencia.
- **Codex con suscripción**: verificado el 2026-12-22 con `codex exec` 0.179.0.
  - `-c openai_base_url` redirige, aunque la ayuda marca `-c` como obsoleto: si una versión
    futura lo quita, hay que buscar otra forma por ejecución.
  - Intenta WebSocket, recibe 426 y sigue por HTTP sin intervención.
  - `POST /backend-api/codex/responses`, body en zstd, respuesta SSE sin comprimir.
  - La sesión llega en `session-id`.
  - El body no trae `instructions` ni `tools`: las instrucciones son mensajes `developer` y las
    herramientas un elemento `additional_tools` dentro de `input`.
  - `x-codex-turn-state` es un estado opaco del servidor y se oculta.
  - `GET /models` también pasa por el proxy y no se captura.
  - En la primera ejecución una petición tardó 202 s y varias consultas `GET /models` quedaron
    sin respuesta. Durante ese rato `curl` directo respondía en 0,4 s, pero fallaron por tiempo
    una consulta a través del proxy y la primera de un script de Node que no usaba el proxy.
    Apunta a las conexiones salientes de Node o a la red en ese momento; causa desconocida.
  - Ya recuperado, 12 consultas por el proxy tardaron 0,15 a 0,4 s (igual que directo), y en dos
    ejecuciones más las peticiones `/responses` tardaron 1,7 a 2,8 s.
- **Codex con clave API**: **sin verificar** (la sesión del usuario es de ChatGPT).
- `-c` vale para una sola ejecución: no cambia la configuración del usuario (FR-018).
- El prefijo va dentro de la dirección, así que el proxy no reescribe rutas.

## 4. Selección del destino
- **Decision**: argumento al arrancar, sin asistente ni preferencia guardada. Desde el
  2026-12-22 es opcional: sin él, la ruta decide el destino (nunca las cabeceras, para no
  enviar credenciales a otro proveedor).
- **Rationale**: lo más simple; recordar la elección es opcional en la spec.

## 5. Qué se captura
- **Decision**: POST cuya ruta (sin query) termina en `/v1/messages`, `/responses` o
  `/responses/compact`. Lo demás se reenvía y se anota en consola.
- **Rationale**: el conteo de tokens y las consultas auxiliares quedan fuera sin lista negra.

## 6. Freno de bucles
- **Decision**: un contador por clave (método, ruta, hash del body, resultado). Con más de
  20 en 2 s se omite hasta que la clave pase 2 s en calma. El total omitido se escribe al
  terminar el episodio y al cerrar.
- **Alternatives**: un único contador global, como la referencia: se reinicia en cada
  ventana y al intercalarse otra petición.

## 7. Ocultación
- **Decision**: ocultar `authorization`, `proxy-authorization`, `cookie`, `set-cookie`,
  `x-api-key`, `chatgpt-account-id` y nombres terminados en `-token`, `-key` o `-secret`.
  En la URL se ocultan todos los valores salvo `beta`.
- **Rationale**: un patrón amplio ocultaría cabeceras útiles sobre límites de tokens.

## 8. Escritura
- **Decision**: E/S y descompresión asíncronas, después de terminar la respuesta.
- **Rationale**: no detener otros streams. No se usan hilos aparte mientras la prueba de
  body grande pase.

## 9. Formato de captura
- **Decision**: `.md`, `.request.json` y `.response.json`; no se guardan los bytes transmitidos.
- **Rationale**: pedido por el usuario tras la primera prueba: los `.bin` venían comprimidos y
  no se podían leer. Cambió el principio III (constitución 2.0.0).
- **Alternatives**: conservar además los `.bin`; guardar el SSE sin reensamblar.
