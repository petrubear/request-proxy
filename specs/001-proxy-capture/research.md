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
| Codex, clave API | `api.openai.com` | `codex -c openai_base_url='http://127.0.0.1:8787/v1'` |

- **Claude Code**: probado por el usuario con la herramienta de referencia.
- **Codex**: ajuste y paso a HTTP tras el 426 tomados de la herramienta de referencia;
  **sin verificar** con codex-cli 0.179.0. Se comprueba al empezar su fase.
- `-c` vale para una sola ejecución: no cambia la configuración del usuario (FR-018).
- El prefijo va dentro de la dirección, así que el proxy no reescribe rutas.

## 4. Selección del destino
- **Decision**: argumento al arrancar, sin asistente ni preferencia guardada.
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
