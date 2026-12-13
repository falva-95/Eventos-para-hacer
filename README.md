# Planazos (antes "Planazo" y "Eventos para hacer")

App instalable (PWA) con los eventos de los próximos 30 días en CABA y zona norte.

- `public/`: la app. `public/events.json` tiene los datos.
- `scripts/build-site.mjs`: arma `dist/` (lo que publica Vercel): copia `public/` y genera las páginas para buscadores e IA (una por evento, barrio, partido, tipo de plan, `/hoy/` y `/este-finde/`), `sitemap.xml`, `robots.txt` y `llms.txt`. Probalo con `node scripts/build-site.mjs --hoy AAAA-MM-DD`. Detalle en `docs/SEO.md`.
- `scripts/lugares.mjs`: listas fijas de barrios, localidades, partidos y categorías. Las URLs salen de acá.
- `data/pasados.json`: eventos terminados en los últimos 30 días (los escribe la poda del validador).
- `scripts/validate-events.mjs`: valida `events.json` (`node scripts/validate-events.mjs public/events.json [--prune AAAA-MM-DD]`).
- Tests: `node --test 'scripts/*.test.mjs'`.
- Se publica en Vercel (proyecto `eventos-para-hacer`, build `node scripts/build-site.mjs`, carpeta `dist/`) en https://planazos.com.ar (www redirige al dominio sin www).

Cada 15 días una tarea programada investiga los eventos de los próximos 30 días, reescribe `public/events.json`, lo valida y hace push a `main`.
Si cambian `index.html`, `styles.css`, `app.js` o los íconos, subí `VERSION` en `public/sw.js`.
