# Eventos PWA — Plan de implementación

> Para agentes: usar superpowers:subagent-driven-development. Tareas 1–3 tocan archivos distintos y corren en paralelo; la 4 integra y verifica.

**Objetivo:** app instalable en el teléfono (PWA) con el mismo diseño del artefacto "Eventos de diciembre", que lee `events.json` y muestra los eventos de los próximos 30 días, offline.

**Arquitectura:** sitio estático sin build (HTML + CSS + JS vanilla). Los datos viven en `public/events.json`; un service worker cachea la app (cache-first) y los datos (network-first con caída a caché). Publicado en Vercel (team Alvarado Digital). Cada 15 días una tarea programada de Claude investiga los eventos, reescribe `events.json`, lo valida con `scripts/validate-events.mjs` y vuelve a publicar.

**Stack:** HTML/CSS/JS sin dependencias, Node 22 (`node:test`) para validar datos, Playwright (preinstalado) para verificar.

**Spec:** artefacto 08612eec-7f98-4f17-a55b-18e9248f7d52 + `public/events.json` (semilla con 42 eventos).

## Restricciones globales
- Todo el texto en español rioplatense (vos), sin emojis.
- Mantener paleta, tipografías (Bricolage Grotesque + Source Sans 3) y modo oscuro del artefacto.
- Sin frameworks ni paso de build; todas las rutas relativas (`./`).
- Formato de `events.json`: `{actualizado, desde, hasta, zonas, nota, eventos:[{id,t,zona,lugarCorto,cat,ini,fin,cuando,lugar,dir,precio:'gratis'|'confirmar'|'pago',pill?,precioTxt,res,desc,prog:[[str,str]],nota,fuentes:[[url,nombre]],muni?}]}`.
- Contenido de datos se inserta escapado (nunca HTML crudo de events.json).

## Foco de revisión
1. Sin conexión en el primer uso después de instalar: la app abre con los datos cacheados y avisa "Sin conexión, datos del <fecha>".
2. Datos viejos (actualizado hace más de 20 días): aviso visible.
3. Eventos que ya terminaron se ocultan; los multi-día en curso muestran "En curso".
4. Filtro sin resultados muestra mensaje vacío.
5. events.json con un evento malformado: el validador lo rechaza antes de publicar.

---

### Tarea 1: UI de la app (subagente, frontend-design)
**Archivos:** `public/index.html`, `public/styles.css`, `public/app.js`
- Lista por día + ficha de detalle con hash routing (`#evento-<id>`), anterior/siguiente, como el artefacto.
- Filtros: Todos, Este finde, CABA, Zona norte, San Isidro, Gratis confirmado. Buscador por texto.
- Encabezado "Próximos 30 días" + rango de fechas; pie con "Actualizado el <fecha>".
- En la ficha: botón "Agregar al calendario" (.ics generado en el cliente) y "Cómo llegar" (Google Maps con `dir`).
- Registra `./sw.js`. Muestra banner offline / datos viejos.
**Verificación:** Playwright a 390×844 en claro y oscuro, sin errores de consola.

### Tarea 2: Capa PWA (subagente)
**Archivos:** `public/manifest.webmanifest`, `public/sw.js`, `public/icons/*` (192, 512, maskable 512, apple-touch 180), `scripts/make-icons.mjs` (talón de Planazos; antes `make-icons.py`)
- manifest: name "Eventos", short_name "Eventos", lang es-AR, display standalone, start_url `./`, theme `#0d6b6b`, bg `#f4f1ec`.
- sw.js: precache shell versionado; network-first para `events.json`; stale-while-revalidate para Google Fonts.
**Verificación:** Playwright: tras primera carga, `context.setOffline(true)` y recarga muestra eventos.

### Tarea 3: Validador de datos (subagente, TDD)
**Archivos:** `scripts/validate-events.mjs`, `scripts/validate-events.test.mjs`
- `validate(data) -> string[]` (errores) y `prune(data, hoy) -> data` (saca eventos con `fin < hoy`, ordena por `ini`). CLI: `node scripts/validate-events.mjs public/events.json` sale con código 1 si hay errores.
**Verificación:** `node --test 'scripts/*.test.mjs'`.

### Tarea 4: Integración, revisión y publicación (agente principal)
- Revisión de código completa, Playwright end-to-end, deploy a Vercel, link a Fran.
