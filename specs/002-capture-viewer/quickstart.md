# Quickstart: validación

## Automática
```bash
npm run typecheck
npm test
```
Cubre: turnos y auxiliares con datos sintéticos, cada captura una sola vez, controles de
acceso, `logs/` sin cambios tras el uso, pintado sin HTML, 1000 capturas y 20 MB.

## Manual
1. `npm start` (proxy y visor) o `npm run ui` (solo visor) y abrir la dirección del visor.
2. Recorrer sesión, turno y petición; alternar Visual, Texto y Raw; comparar con los archivos.
3. Cambiar de tema, recargar y comprobar que se recuerda. Probar en ancho estrecho y solo
   con teclado.
4. `npx tsx tests/helpers/run-viewer.ts <carpeta>` con capturas que contengan `<script>` e
   `<img onerror>`: se ven como texto y
   la consola del navegador no muestra ejecuciones ni peticiones externas.
5. Probar casos sin evidencia (research.md §3): un subagente, `/compact`, una skill y un
   mensaje enviado durante una herramienta.

Contrato en [contracts/http-api.md](./contracts/http-api.md).
