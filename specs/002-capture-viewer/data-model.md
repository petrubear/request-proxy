# Data Model

Todo se deriva de `logs/`; el visor no guarda nada.

## Session
| Campo | Regla |
|-------|-------|
| key | id completo de la cabecera de sesión; `sin-sesion` si no hay |
| name | título, primer mensaje o identificador |
| startedAt, lastAt | de sus capturas; se ordenan por `lastAt` descendente |
| count, problems, omitted | totales |
| agents | agentes presentes: `claude`, `codex`, `codex-api` |

## Turn
`number`, `prompt`, `durationMs` (suma), `requests` en orden cronológico. Solo existen turnos
con capturas: no se numeran los anteriores a la primera.

## Request
`id`, `startedAt`, `title` (resumen de lo nuevo), `model`, `status`, `outcome`, `durationMs`,
`aux` (`title`, `suggestion`, `probe` o ninguno), `strip` (tipo y tamaño de cada bloque), `issue`
(archivo ausente, dañado o formato anterior).

## Block
`zone` (`req`, `res`), `kind` (`system`, `tools`, `history`, `user`, `tool_use`,
`tool_result`, `thinking`, `text`, `error`, `other`), `label`, `bytes`, `preview`,
`truncated`, `collapsed`. `history` reúne los mensajes anteriores al ancla.

## Omission
`from`, `to`, `method`, `path`, `status`, `count`, `session` (puede faltar).

## Reglas
- La petición de título de Codex llega con otra sesión. Se une como auxiliar solo si una única
  sesión de Codex empezó a menos de 60 s y su primer mensaje aparece en ella; si no, queda
  aparte (excepción a FR-002).
- Cada id presente en `logs/` aparece en exactamente una `Request` o en "sin clasificar".
- Problema: `status` 400 o más, o `outcome` distinto de `complete`. En Codex, también una
  respuesta fallida o incompleta dentro de un 200; el total de la sesión no la cuenta, porque
  la lista solo lee los `.md`.
