# Contrato: archivos de captura

Carpeta `logs/` en la raíz del proyecto (permisos solo del propietario).

```text
<id>.md              documento legible (texto plano UTF-8)
<id>.request.bin     body enviado, byte a byte (puede venir comprimido)
<id>.response.bin    body recibido, byte a byte (puede venir comprimido)
omitted.log          una línea por episodio de bucle
```

`<id>`: `2026-12-21T15-04-05-123Z-a1b2c3`. Los archivos se crean sin sobrescribir.

El documento empieza con un bloque de metadatos de formato estable:

```text
---
id: ...
target: claude
started: ...
duration_ms: ...
method: POST
path: /v1/messages?beta=true
status: 200
outcome: complete
---
```

Después, en este orden: cabeceras de petición, instrucciones de sistema, herramientas,
mensajes, cabeceras de respuesta y respuesta reconstruida. Lo que no se pueda interpretar
se muestra tal cual, con una nota.

`omitted.log`: hora de inicio, hora de fin, método, ruta oculta, estado y número omitido.
