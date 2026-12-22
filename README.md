# request-proxy

Proxy HTTP local que se coloca entre Claude Code y la API de Anthropic y guarda en `logs/`
lo enviado y lo recibido. Codex todavía no está soportado.

## Requisitos

Node.js 22.15 o superior y Claude Code.

## Uso

```bash
npm install
npm start -- claude              # puerto 8787
npm start -- claude --port 8788  # otro puerto
```

En otra terminal, ejecuta la orden que muestra el proxy:

```bash
ANTHROPIC_BASE_URL=http://127.0.0.1:8787 ENABLE_TOOL_SEARCH=true claude
```

Ctrl+C guarda las respuestas en curso como `shutdown` y termina.

## Ver las capturas

```bash
npm run ui               # http://127.0.0.1:8790
npm run ui -- --port 8791
```

El visor es de solo lectura, escucha solo en `127.0.0.1` y funciona con o sin el proxy en
marcha. Muestra las capturas por sesión y turno, con vistas Visual, Texto y Raw, avisos de
errores, cortes y peticiones omitidas, tema oscuro o claro, inglés o español y actualización
automática cada 5, 10 o 30 segundos.

## Qué se guarda

Solo las peticiones de generación (`POST /v1/messages`). El resto se reenvía y se anota en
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
- La clave `_proxy` de un JSON señala lo incompleto o no interpretado.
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
