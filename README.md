# Planazos (antes "Planazo" y "Eventos para hacer")

App instalable (PWA) con los eventos de los próximos 30 días en CABA y zona norte.

- `public/`: la app (sin build). `public/events.json` tiene los datos.
- `scripts/validate-events.mjs`: valida `events.json` (`node scripts/validate-events.mjs public/events.json [--prune AAAA-MM-DD]`).
- Tests: `node --test 'scripts/*.test.mjs'`.
- Se publica en Vercel (proyecto `eventos-para-hacer`, carpeta `public/`) en https://planazos.com.ar (www redirige al dominio sin www).

Cada 15 días una tarea programada investiga los eventos de los próximos 30 días, reescribe `public/events.json`, lo valida y hace push a `main`.
Si cambian `index.html`, `styles.css`, `app.js` o los íconos, subí `VERSION` en `public/sw.js`.
