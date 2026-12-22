# Research: Visor web de capturas

## 1. Proceso y arranque
- **Decision**: `npm run ui -- [--port N]`, puerto 8790, proceso independiente del proxy. Desde el
  2026-12-22 `npm start` también lo lanza, como proceso hijo.
- **Rationale**: un fallo del visor no toca el tráfico y se puede abrir sin el proxy.
- **Alternatives**: servirlo desde el proxy (mezcla rutas y riesgos).

## 2. Dónde vive la lógica
- **Decision**: turnos, bloques y nombres en el servidor; el navegador pinta.
- **Rationale**: se prueba sin navegador y no se envían cuerpos enteros para listar.
- **Alternatives**: framework o empaquetador (dependencias y paso de compilación).

## 3. Turnos
Observado en capturas reales:
- El mismo mensaje puede llegar como bloque `text` y después como cadena.
- El primer mensaje trae recordatorios `<system-reminder>` junto al texto de la persona.
- Hay mensajes con rol `system` intercalados.
- La sugerencia automática añade un mensaje `[SUGGESTION MODE:` que no queda en el historial.

- **Decision**: el ancla de una petición es el último mensaje `user` con texto propio
  (normalizado a cadena), sin contar resultados de herramientas, recordatorios ni marcas de
  interrupción. Clave del turno: posición del ancla y su texto, dentro de la sesión.
- **Auxiliares**: `[SUGGESTION MODE:` va al turno anterior. Petición sin herramientas que
  responde `{"title": ...}`: va al turno que empieza con ella o, si no, al más cercano.
- **Sin clasificar**: sin `request.json` legible o sin ancla. Nunca se ocultan.
- **Sin evidencia todavía**: subagentes, compactación del historial, carga de skills y
  mensajes enviados mientras corre una herramienta. Se prueban a mano; si fallan, se ajusta
  la regla. Una compactación puede partir un turno en dos.

### Codex
Observado en capturas reales (2026-12-22), sin más heurísticas que estas:
- La sesión llega en `session-id`; el turno en `client_metadata.turn_id` y en cada elemento.
- `content_item_kinds` marca cada parte: solo `user.text` es de la persona. AGENTS.md y el
  entorno llegan como otras partes del mensaje `user`.
- Las herramientas van en elementos `additional_tools` dentro de `input`.
- El título se pide en un hilo aparte (`thread_source: thread_title`) con esquema `{title}`.
- **Sin evidencia todavía**: subagentes y compactación.

## 4. Sesiones y rendimiento
- **Decision**: para listar se lee solo el inicio de cada `.md`, hasta `## Parámetros`
  (metadatos y cabecera de sesión). Nada de más abajo, porque el contenido podría imitarla.
- Nombre: el título se busca solo en `response.json` de menos de 2 KB; si no hay, primer
  mensaje de la captura más antigua de la sesión (se lee un único `request.json`).
- Los turnos se calculan al abrir la sesión. Caché por archivo, tamaño y fecha.
- Se mide con 1000 capturas de unos 150 KB. Medido (2026-12-21): abrir una sesión con 1000
  capturas tarda 560 a 855 ms la primera vez y unos 47 ms repetida.

## 5. Contenido grande
- Vista previa de 20 000 caracteres por bloque; el resto se pide al desplegarlo.
- Texto y Raw muestran el principio y un botón "ver completo", que pinta por partes.
- Medido en el navegador con una captura de 20 MB: abre en 65 ms, pintarla entera tarda 1.1 a
  1.5 s y la pausa más larga es de 40 ms.

## 6. Seguridad
- Escucha en `127.0.0.1`; solo `GET` y `HEAD`.
- `Host` igual a `127.0.0.1:<puerto>` o `localhost:<puerto>`; se rechaza otro `Origin` y
  `Sec-Fetch-Site: cross-site`. Sin cabeceras CORS.
- CSP `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self';
  frame-ancestors 'none'; base-uri 'none'; form-action 'none'`, `nosniff`, `no-store`.
  Sin atributos `style`: se usan clases.
- El contenido se inserta solo con `textContent`.
- IDs validados con patrón estricto; solo archivos regulares, sin enlaces simbólicos.

## 7. Omisiones por sesión
- **Decision**: la sesión entra en la clave del freno y se escribe `sesion=<id>` antes de
  `omitidas=N`. El lector acepta líneas antiguas sin sesión.

## 8. Pruebas del pintado
- **Decision**: `render.js` recibe el documento; las pruebas usan uno simulado mínimo.
- **Alternatives**: happy-dom o un navegador automatizado (dependencias nuevas).
