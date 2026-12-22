# Data Model

## Capture
| Campo | Regla |
|-------|-------|
| id | hora de inicio UTC ordenable más sufijo aleatorio; nunca se sobrescribe |
| startedAt, durationMs | obligatorios |
| target | `claude`, `codex` |
| method, path | ruta con los valores de query ocultos |
| status | código HTTP; vacío si no hubo respuesta |
| outcome | `complete`, `upstream-cut`, `client-cut`, `shutdown`, `upstream-error` |
| requestHeaders, responseHeaders | ocultadas antes de guardarse |
| requestBody, responseBody | contenido completo como JSON, descomprimido y reensamblado |

Estados: `en curso` -> uno de los valores de `outcome`. Todo intercambio capturable termina
en una captura, salvo los omitidos por el freno o un fallo de escritura (avisado en consola).

## Target
`name`, `upstreamHost`, `launchCommand(baseUrl)`, `isCapturable(method, path)`, `render`.

## BurstEpisode
Clave (método, ruta, hash del body, resultado), primera y última vez, número omitido.
Se abre al superar 20 en 2 s; se cierra tras 2 s en calma o al apagar el proxy.
