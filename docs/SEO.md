# Planazos en buscadores y asistentes de IA

La app es una sola página que arma todo con JavaScript, y los robots de ChatGPT, Claude y Perplexity no ejecutan JavaScript. Por eso, en cada deploy, `scripts/build-site.mjs` genera HTML real desde `public/events.json`. No hay servidor: todo es estático (más rápido, más barato y sin nada que se caiga). El plan completo está en el doc "Planazos: plan de SEO y visibilidad en IA".

## Qué se genera (en `dist/`)
| URL | Qué es | Se indexa |
|---|---|---|
| `/` | La app, con un bloque "Explorá la agenda" agregado en el build | sí |
| `/evento/<id>/` | Ficha de cada evento vigente, con datos estructurados `Event` si tiene lugar concreto | sí |
| `/evento/<id>/` de eventos terminados | Cartel "Ya pasó" y planes parecidos, 30 días | no |
| `/caba/`, `/zona-norte/` | Agenda por zona | sí |
| `/barrio/<barrio>/` | Barrios de CABA con planes, más los de foco (`FOCO_CABA`) | si tiene 3 planes o más |
| `/zona-norte/<partido>/` y `/zona-norte/<partido>/<localidad>/` | Partidos (siempre) y localidades con planes | si tiene 3 planes o más |
| `/planes/<tipo>/`, `/planes/gratis/` | Por tipo de plan (`TIPOS` en `scripts/lugares.mjs`) | si tiene 3 planes o más |
| `/hoy/`, `/este-finde/` | Según la fecha del build | sí |
| `/sobre/` | Cómo se arma la agenda | sí |
| `sitemap.xml`, `robots.txt`, `llms.txt`, `404.html` | | |

Los textos de resumen salen de plantillas con los datos (`resumen()`), no los escribe el agente.

## Reglas para que las URLs no se muevan
- Barrio y categoría salen de listas cerradas (`scripts/lugares.mjs`); el validador rechaza lo demás.
- El `id` de un evento que sigue vigente no se cambia (el validador avisa).
- Si un barrio tiene pocos planes, su página sigue existiendo pero con `noindex`.

## Redeploy diario
`/hoy/` y `/este-finde/` dependen de la fecha. Un cron de Vercel (`vercel.json`) llama a `/api/redeploy` todos los días a las 06:00 UTC (03:00 en Buenos Aires), que dispara un Deploy Hook. Necesita en Vercel (Settings > Environment Variables, Production):
- `DEPLOY_HOOK_URL`: crear en Settings > Git > Deploy Hooks, rama `main`.
- `CRON_SECRET`: un texto largo al azar.

## Avisos a buscadores
- Bing (que usa ChatGPT para buscar) recibe un aviso por IndexNow en cada build de producción: todo el sitio el día del refresco, y solo `/`, `/hoy/` y `/este-finde/` el resto de los días. La clave está en `scripts/build-site.mjs` y se publica en `/<clave>.txt`.
- Google: dar de alta `planazos.com.ar` en Search Console y enviar `https://planazos.com.ar/sitemap.xml`. Lo mismo en Bing Webmaster Tools.
