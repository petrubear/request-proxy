# Contrato: visor

```bash
npm run ui -- [--port N]
```

Puerto 8790 por defecto, solo `127.0.0.1`. Imprime la dirección. Puerto ocupado o carpeta
ilegible: mensaje claro y código 1.

## Rutas (solo `GET` y `HEAD`)

| Ruta | Respuesta |
|------|-----------|
| `/`, `/app.js`, `/render.js`, `/i18n.js`, `/refresh.js`, `/theme.css` | página estática |
| `/api/sessions` | `sessions` y `omissions` sin sesión conocida |
| `/api/sessions/<key>` | `turns`, `unassigned`, `omissions` |
| `/api/captures/<id>` | metadatos y bloques con vista previa |
| `/api/captures/<id>/blocks/<n>` | texto completo de un bloque |
| `/api/captures/<id>/files/<md\|request\|response>` | archivo como `text/plain` |

| Situación | Código |
|-----------|--------|
| `Host`, `Origin` o `Sec-Fetch-Site` no permitidos | 403 |
| Otro método | 405 |
| Id o ruta no válidos o inexistentes | 404 |

`Sec-Fetch-Site` solo puede faltar o ser `none` o `same-origin`.

Cada sesión trae `agents`; cada petición y detalle, `agent`.

Cabeceras de seguridad en todas las respuestas (research.md §6). Sin CORS.

## Cambio en `omitted.log`

```text
<desde> <hasta> <método> <ruta> <estado> <resultado> [sesion=<id>] omitidas=<n>
```

Los textos de interfaz viajan como claves (`{key, name, n}` y códigos de aviso); los traduce
el navegador.
