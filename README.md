# request-proxy

Proxy HTTP local que se coloca entre Claude Code o Codex y su API y guarda en `logs/`
lo enviado y lo recibido.

## Requisitos

Node.js 22.15 o superior y Claude Code o Codex.

## Uso

```bash
npm install
npm start                        # todos los agentes, puerto 8787
npm start -- --port 8788         # otro puerto
npm start -- claude              # solo uno: claude, codex o codex-api
```

Sin argumentos el proxy decide el proveedor solo por la ruta: `/backend-api/` va a
chatgpt.com, `/openai/` a api.openai.com y el resto a Anthropic.

En otra terminal, ejecuta la orden que muestra el proxy para tu agente:

```bash
ANTHROPIC_BASE_URL=http://127.0.0.1:8787 ENABLE_TOOL_SEARCH=true claude
```

Ctrl+C guarda las respuestas en curso como `shutdown` y termina.

### Codex

```bash
npm start                # o: npm start -- codex (suscripción) o codex-api (clave API, sin verificar)
```

Ejecuta la orden que muestra el proxy, por ejemplo:

```bash
codex -c openai_base_url='http://127.0.0.1:8787/backend-api/codex'
```

`-c` vale solo para esa ejecución y no cambia `~/.codex/config.toml`. Codex intenta primero un
WebSocket; el proxy lo rechaza y sigue por HTTP. El visor marca cada sesión con su agente y
separa turnos y bloques también para Codex.

## Ver las capturas

`npm start` levanta también el visor en `http://127.0.0.1:8790` y lo cierra al terminar. Si ese
puerto está ocupado, lo avisa y el proxy sigue funcionando. Con `--no-ui` no se levanta:

```bash
npm start -- claude --no-ui
```

También se puede abrir solo, sin el proxy:

```bash
npm run ui               # http://127.0.0.1:8790
npm run ui -- --port 8791
```

El visor es de solo lectura, escucha solo en `127.0.0.1` y funciona con o sin el proxy en
marcha. Muestra las capturas de Claude Code y de Codex por sesión y turno, indica qué agente fue
cada una y ofrece vistas Visual, Texto y Raw, avisos de errores, cortes y peticiones omitidas,
tema oscuro o claro, inglés o español y actualización automática cada 5, 10 o 30 segundos.

Codex pide el título de la sesión en un hilo aparte. El visor lo une a su sesión solo cuando
no hay duda de cuál lo pidió. No se han probado subagentes ni compactación de Codex.

## Qué se guarda

Solo las peticiones de generación (`POST /v1/messages`, y con Codex `/responses` y
`/responses/compact`). El resto se reenvía y se anota en
consola.

| Archivo | Contenido |
|---------|-----------|
| `<id>.md` | Documento legible: metadatos, cabeceras, petición y respuesta |
| `<id>.request.json` | Body enviado, descomprimido |
| `<id>.response.json` | Respuesta; si fue streaming, reensamblada en un mensaje |
| `omitted.log` | Una línea por cada bucle de peticiones repetidas, con su sesión |

`<id>` es la hora, un sufijo al azar y los primeros 8 caracteres de la sesión
(`sin-sesion` si no llega).

- `outcome`: `complete`, `upstream-cut`, `client-cut`, `shutdown` o `upstream-error`.
- La clave `_proxy` de un JSON señala lo incompleto o no interpretado. La excepción es
  `_proxy.metadata`, que Codex trae en respuestas completas.
- Con más de 20 peticiones idénticas en 2 segundos se deja de capturar hasta que haya
  2 segundos de calma. Las peticiones se siguen reenviando.

## Privacidad

El proxy escucha solo en `127.0.0.1` y oculta las credenciales de cabeceras y URL.
**Los archivos contienen la conversación completa**, incluidos los secretos que aparezcan en
ella: revísalos antes de compartirlos. No se borran solos y `logs/` crece rápido, porque cada
petición repite el historial.

## Desarrollo

```bash
npm test
npm run typecheck
```

Sin dependencias de ejecución aparte de Node. Para arrancar y desarrollar se usan `tsx`,
`typescript` y `@types/node`.
