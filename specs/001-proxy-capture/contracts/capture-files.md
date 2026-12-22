# Contrato: archivos de captura

Carpeta `logs/` en la raíz del proyecto (permisos solo del propietario).

```text
<id>.md              documento legible (texto plano UTF-8)
<id>.request.json    body enviado, descomprimido y con sangría
<id>.response.json   respuesta, descomprimida y, si fue SSE, reensamblada
omitted.log          una línea por episodio de bucle
```

`<id>`: `2026-12-21T15-04-05-123Z-a1b2c3_64175175` (hora, sufijo al azar y los primeros 8
caracteres de la sesión; `sin-sesion` si el agente no la envía). Los archivos se crean sin sobrescribir.

El documento empieza con un bloque de metadatos de formato estable:

```text
---
id: ...
target: claude            # o codex, codex-api
started: ...
duration_ms: ...
method: POST
path: /v1/messages?beta=true
status: 200
outcome: complete
---
```

Después, en este orden: cabeceras de petición, parámetros, instrucciones de sistema, herramientas,
mensajes, cabeceras de respuesta y respuesta reconstruida. Lo que no se pueda interpretar
se muestra tal cual, con una nota.

Los JSON contienen solo el body, nunca cabeceras. Sin body: `null`. La clave `_proxy` aparece
solo cuando hace falta: `truncated`, `unhandled` (eventos sin interpretar), `raw` (no era JSON
ni SSE), `encoding` y `base64` (no se pudo descomprimir) o `metadata` (eventos
`response.metadata` de Codex).

`omitted.log`: hora de inicio, hora de fin, método, ruta oculta, estado, sesión (si llegó) y
número omitido:

```text
<desde> <hasta> <método> <ruta> <estado> <resultado> [sesion=<id>] omitidas=<n>
```

Cada sesión cuenta sus repeticiones por separado.
