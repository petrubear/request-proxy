# Contrato: línea de comandos

```text
npm start -- [claude|codex|codex-api] [--port N] [--no-ui]
```

`codex` usa la suscripción de ChatGPT y `codex-api` la clave API. Sin destino atiende a los
tres y decide solo por la ruta: `/backend-api/` (codex), `/openai/` (codex-api, el prefijo no
se reenvía) y el resto Anthropic.

- Puerto por defecto: 8787. Escucha solo en `127.0.0.1`.
- Levanta el visor en el 8790 como proceso aparte, salvo con `--no-ui`. Si el visor no puede
  arrancar, el proxy sigue.
- Al arrancar muestra: dirección, carpeta de capturas y orden para lanzar el agente.
- Una línea por intercambio: destino, método, ruta oculta, estado y archivo (o "no capturada").
- Ctrl+C: guarda como `shutdown` las respuestas en curso, anota omisiones y termina.

| Situación | Comportamiento |
|-----------|----------------|
| Destino desconocido | muestra el uso y sale con código 1 |
| Puerto ocupado | lo dice, sugiere `--port` y sale con código 1 |
| Node sin zstd o anterior a 22.15 | indica la versión necesaria y sale con código 1 |
| Proveedor inaccesible | 502 JSON con `"source": "request-proxy"` y la causa en consola |
| Intento de WebSocket | 426 y aviso en consola |
| No se puede escribir en `logs/` | reenvía igual y avisa de la captura perdida |
| Body que no se puede decodificar | lo guarda en base64 en el JSON y lo indica en el documento |
