#!/usr/bin/env node
// Arma el sitio estático en dist/: copia public/ (la app) y genera, desde
// public/events.json, páginas HTML reales para buscadores y asistentes de IA:
// una por evento, por barrio o localidad, por partido, por tipo de plan, "hoy" y
// "este finde", más sitemap.xml, robots.txt y llms.txt. Sin dependencias.
//
// Uso: node scripts/build-site.mjs [--hoy AAAA-MM-DD] [--out dist]
// En Vercel corre en cada deploy (vercel.json > buildCommand).

import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from './validate-events.mjs';
import { ubicar, tipoDe, TIPOS, PARTIDOS, FOCO_CABA, slug, norm } from './lugares.mjs';

export const SITIO = 'https://planazos.com.ar';
/** Autoría: va en metadatos (meta author, JSON-LD, llms.txt, humans.txt), nunca en la parte visible. */
export const AUTOR = {
  nombre: 'Francisco Alvarado',
  perfiles: ['https://www.linkedin.com/in/francisco-alvarado-/', 'https://github.com/falva-95'], // sumar otros perfiles acá
};
const PERSONA = { '@type': 'Person', '@id': `${SITIO}/#autor`, name: AUTOR.nombre, sameAs: AUTOR.perfiles };
export const LD_SITIO = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITIO}/#sitio`, name: 'Planazos', url: `${SITIO}/`, inLanguage: 'es-AR', description: 'Agenda de salidas de los próximos 30 días en CABA y zona norte.', creator: { '@id': `${SITIO}/#autor` }, publisher: { '@id': `${SITIO}/#org` } },
    { '@type': 'Organization', '@id': `${SITIO}/#org`, name: 'Planazos', url: `${SITIO}/`, logo: `${SITIO}/icons/icon-512.png`, founder: { '@id': `${SITIO}/#autor` } },
    PERSONA,
  ],
};
export const headAutor = () => `<meta name="author" content="${esc(AUTOR.nombre)}">\n<link rel="author" href="/humans.txt">\n${jsonLd(LD_SITIO)}`;
export const humansTxt = () => `/* TEAM */\nHecho por: ${AUTOR.nombre}\n${AUTOR.perfiles.map((u) => `Perfil: ${u}`).join('\n')}\nDesde: Buenos Aires, Argentina\n\n/* SITE */\nIdioma: español rioplatense\nHecho con: HTML, CSS y JavaScript sin frameworks, Vercel\n`;

export const MIN_INDEXAR = 3; // menos planes que esto: la página existe pero no se indexa
const INDEXNOW_KEY = '5f3c9a1e7b2d4c8e9a6f1b3d5e7c9a2b';
const TZ = 'America/Argentina/Buenos_Aires';

/* ---------- utilidades ---------- */
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jsonLd = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const D = (s) => new Date(`${s}T12:00:00Z`);
const fmt = (s, o) => D(s).toLocaleDateString('es-AR', { timeZone: 'UTC', ...o });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const diaLargo = (s) => cap(fmt(s, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ''));
const diaMes = (s) => fmt(s, { day: 'numeric', month: 'long' });
const sumarDias = (s, n) => new Date(D(s).getTime() + n * 864e5).toISOString().slice(0, 10);
export const hoyBA = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const largo = (e) => (D(e.fin) - D(e.ini)) / 864e5 + 1 >= 7;

export function rangoTexto(e) {
  if (e.ini === e.fin) return diaLargo(e.ini);
  return `Del ${diaMes(e.ini)} al ${diaMes(e.fin)}`;
}

/** "12 y 13 de diciembre" o "31 de enero y 1 de febrero". */
export const dosDias = (a, b) => (a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)} y ${diaMes(b)}` : `${diaMes(a)} y ${diaMes(b)}`);

/** Fin de semana: el actual si hoy es sábado o domingo, si no el próximo (igual que la app). */
export function finde(hoy) {
  const dow = D(hoy).getUTCDay();
  const sab = dow === 6 ? hoy : dow === 0 ? sumarDias(hoy, -1) : sumarDias(hoy, 6 - dow);
  return [sab, sumarDias(sab, 1)];
}

/* Primera hora de "cuando" (misma lógica que la app). */
const RX_HORA = [
  /(?<!\d)(\d{1,2})(?::(\d{2}))?\s*(?:a|y|o)\s+\d{1,2}(?::\d{2})?(?!\s*de\b)(?:\s*(?:h|hs)\b)?/g,
  /(?<!\d)(\d{1,2}):(\d{2})/g,
  /(?<!\d)(\d{1,2})(?::(\d{2}))?\s*(?:h|hs)\b/g,
  /desde las (\d{1,2})(?::(\d{2}))?/gi,
];
export function horaDe(e) {
  const s = String(e.cuando || '');
  let best = null;
  for (const rx of RX_HORA) {
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(s))) {
      const h = +m[1], mi = m[2] ? +m[2] : 0;
      if (h <= 24 && mi < 60) { if (!best || m.index < best.i) best = { i: m.index, h, m: mi }; break; }
    }
  }
  return best ? { txt: `${best.h}:${String(best.m).padStart(2, '0')}`, min: best.h * 60 + best.m } : null;
}

const PTXT = { gratis: 'Gratis', confirmar: 'Precio sin confirmar', pago: 'Paga' };
const precioHtml = (e) => `<span class="${e.precio === 'gratis' ? 'p-gratis' : e.precio === 'pago' ? 'p-pago' : 'p-confirmar'}">${esc(e.pill || PTXT[e.precio] || PTXT.confirmar)}</span>`;
const mapsHref = (e) => {
  const dir = String(e.dir || '').trim();
  if (!dir || dir === 'No figura') return '';
  const q = /^(ver |el listado)/i.test(dir) ? e.lugar : dir;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
};
/** Monto en pesos de "pill" ("$15.000") si hay uno solo; si no, null. */
const montoPill = (e) => {
  const m = String(e.pill || '').match(/^\$\s?([\d.]+)$/);
  return m ? Number(m[1].replace(/\./g, '')) : null;
};

/* ---------- modelo ---------- */
/**
 * Prepara los eventos: agrega ubicación oficial, tipo y URL.
 * vigentes: fin >= hoy. pasados: terminaron (de events.json y de data/pasados.json), para el cartel "Ya pasó".
 */
export function preparar(data, pasadosArchivo, hoy) {
  const enriquecer = (e) => {
    const u = ubicar(e);
    if (u.error) throw new Error(`Evento "${e.id}": ${u.error}`);
    return { ...e, u, tipo: tipoDe(e.cat), url: `/evento/${e.id}/` };
  };
  const vigentes = data.eventos.filter((e) => e.fin >= hoy).map(enriquecer);
  const ids = new Set(vigentes.map((e) => e.id));
  const pasados = new Map();
  for (const e of [...(pasadosArchivo?.eventos || []), ...data.eventos.filter((e) => e.fin < hoy)]) {
    if (ids.has(e.id) || e.fin < sumarDias(hoy, -30)) continue;
    try { pasados.set(e.id, enriquecer(e)); } catch { /* datos viejos fuera de la lista: no se publican */ }
  }
  return { vigentes, pasados: [...pasados.values()] };
}

export function ordenar(a, b) {
  if (a.ini !== b.ini) return a.ini < b.ini ? -1 : 1;
  const ha = horaDe(a), hb = horaDe(b);
  if (ha && hb && ha.min !== hb.min) return ha.min - hb.min;
  if (ha && !hb) return -1;
  if (!ha && hb) return 1;
  return a.t.localeCompare(b.t, 'es');
}

/* ---------- piezas de HTML ---------- */
const LOGO = '<svg class="logo" viewBox="10 22 82 58" aria-hidden="true" focusable="false"><defs><mask id="logoMask"><rect width="100" height="100" fill="#fff"/><g transform="rotate(-9 50 50)"><circle cx="16" cy="51" r="5"/><circle cx="84" cy="51" r="5"/><circle cx="63" cy="31" r="3"/><circle cx="63" cy="71" r="3"/></g></mask></defs><g mask="url(#logoMask)"><g transform="rotate(-9 50 50)"><rect class="logo-sombra" x="18" y="34" width="68" height="40" rx="5"/><rect class="logo-papel" x="16" y="31" width="68" height="40" rx="5"/></g></g><g transform="rotate(-9 50 50)"><line class="logo-troquel" x1="63" y1="35" x2="63" y2="67" stroke-width="1.6" stroke-dasharray="2.2 2.6"/><text class="logo-tinta" x="40.5" y="57.5" text-anchor="middle">hoy</text><circle class="logo-tinta" cx="73.5" cy="44" r="2.2"/><circle class="logo-tinta" cx="73.5" cy="51" r="2.2"/><circle cx="73.5" cy="58" r="2.2" fill="#e2553f"/></g></svg>';

function fila(e, hoy) {
  const h = horaDe(e);
  const hasta = e.fin > e.ini && e.fin >= hoy ? `<span class="hasta">Hasta el ${esc(diaMes(e.fin))}</span>` : '';
  return `<li class="item"><a class="row" href="${e.url}"><span class="hora${h ? '' : ' sin'}">${h ? esc(h.txt) : '—'}</span><span class="body"><span class="t">${esc(e.t)}</span>${e.res ? `<span class="r">${esc(e.res)}</span>` : ''}<span class="m"><span>${esc(e.lugarCorto)}</span> · ${precioHtml(e)}${hasta}</span></span></a></li>`;
}

/** Agenda agrupada por día de inicio; lo que dura 7 días o más va aparte, como en la app. */
export function agenda(eventos, hoy) {
  const cortos = eventos.filter((e) => !largo(e)).sort(ordenar);
  const largos = eventos.filter(largo).sort((a, b) => (a.fin < b.fin ? -1 : a.fin > b.fin ? 1 : a.t.localeCompare(b.t, 'es')));
  const porDia = new Map();
  for (const e of cortos) {
    const d = e.ini < hoy ? hoy : e.ini;
    porDia.set(d, [...(porDia.get(d) || []), e]);
  }
  let html = '';
  for (const [d, evs] of [...porDia].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const rel = d === hoy ? '<span class="rel">Hoy</span>' : d === sumarDias(hoy, 1) ? '<span class="rel">Mañana</span>' : '';
    html += `<section class="dia"><div class="day-head"><h2>${esc(diaLargo(d))}</h2>${rel}<span class="count">${plural(evs.length, 'plan', 'planes')}</span></div><ol class="agenda">${evs.map((e) => fila(e, hoy)).join('')}</ol></section>`;
  }
  if (largos.length) {
    html += `<section class="dia"><div class="day-head"><h2>Muestras y temporadas</h2><span class="count">${plural(largos.length, 'plan', 'planes')}</span></div><ol class="agenda">${largos.map((e) => fila(e, hoy)).join('')}</ol></section>`;
  }
  return html || '<p class="vacio">No hay planes cargados para esta selección en esta quincena.</p>';
}

/** Párrafo de resumen armado con los datos (no lo escribe el agente). */
export function resumen(eventos, donde, hoy, hasta) {
  if (!eventos.length) return `Esta quincena no encontramos planes ${donde}. Mirá las zonas vecinas o la agenda completa.`;
  const gratis = eventos.filter((e) => e.precio === 'gratis').length;
  const [sab, dom] = finde(hoy);
  const enFinde = eventos.filter((e) => e.ini <= dom && e.fin >= sab).length;
  const tipos = new Map();
  for (const e of eventos) tipos.set(e.tipo.nombre, (tipos.get(e.tipo.nombre) || 0) + 1);
  const top = [...tipos].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n.toLowerCase());
  let s = `Hay ${plural(eventos.length, 'plan', 'planes')} ${donde} entre el ${diaMes(hoy)} y el ${diaMes(hasta)}`;
  s += gratis ? `, ${gratis === eventos.length ? (gratis === 1 ? 'y es gratis' : 'todos gratis') : `${gratis} ${gratis === 1 ? 'gratis' : 'gratis'}`}.` : '.';
  if (top.length) s += ` Lo que más hay: ${top.join(', seguido de ')}.`;
  if (enFinde) s += ` Este fin de semana (${dosDias(sab, dom)}): ${plural(enFinde, 'plan', 'planes')}.`;
  return s;
}

/* ---------- páginas ---------- */
function shell({ path, title, description, index = true, h1, cuerpo, ld = [], crumbs = [], tipoOg = 'website', fecha }) {
  const url = SITIO + path;
  const migas = crumbs.length
    ? `<nav class="migas" aria-label="Estás en"><ol>${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<li aria-current="page">${esc(c.n)}</li>` : `<li><a href="${c.p}">${esc(c.n)}</a></li>`)).join('')}</ol></nav>`
    : '';
  const ldMigas = crumbs.length
    ? [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.n, item: SITIO + c.p })) }]
    : [];
  return `<!DOCTYPE html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
${index ? '' : '<meta name="robots" content="noindex, follow">\n'}<meta property="og:type" content="${tipoOg}">
<meta property="og:site_name" content="Planazos">
<meta property="og:locale" content="es_AR">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITIO}/icons/icon-512.png">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#f4f1ec" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#12191d" media="(prefers-color-scheme: dark)">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,500;12..96,600;12..96,800&family=Source+Sans+3:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/web.css">
<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
<script defer src="/_vercel/insights/script.js"></script>
${headAutor()}
${[...ldMigas, ...ld].map(jsonLd).join('\n')}
</head>
<body class="web">
<main class="wrap">
<header class="web-head"><a class="marca" href="/">${LOGO}<span>Planazos</span></a><a class="abrir" href="/">Abrir la agenda</a></header>
${migas}
<h1>${esc(h1)}</h1>
${cuerpo}
${pie(fecha)}
</main>
</body>
</html>
`;
}

let NAV_PIE = '';
function pie(fecha) {
  return `<footer class="foot web-foot">${NAV_PIE}<p>Planazos junta salidas de los próximos 30 días en CABA y zona norte, con datos de agendas oficiales, municipios y medios. ${fecha ? `Actualizado el ${esc(diaMes(fecha))}. ` : ''}Antes de ir, confirmá en la fuente de cada plan. <a href="/sobre/">Cómo armamos la agenda</a>.</p></footer>`;
}

function paginaListado({ path, title, description, h1, eventos, donde, hoy, hasta, crumbs, extra = '', forzarIndex = null, actualizado, intro }) {
  const index = forzarIndex ?? eventos.length >= MIN_INDEXAR;
  const ld = eventos.length
    ? [{ '@context': 'https://schema.org', '@type': 'ItemList', name: h1, numberOfItems: eventos.length, itemListElement: [...eventos].sort(ordenar).map((e, i) => ({ '@type': 'ListItem', position: i + 1, url: SITIO + e.url, name: e.t })) }]
    : [];
  const cuerpo = `<p class="intro">${esc(intro ?? resumen(eventos, donde, hoy, hasta))}</p>${extra}${agenda(eventos, hoy)}`;
  return { path, index, html: shell({ path, title, description, index, h1, cuerpo, ld, crumbs, fecha: actualizado }) };
}

function eventoLd(e) {
  const h = horaDe(e);
  const fecha = (d) => (h && e.ini === e.fin ? `${d}T${h.txt.padStart(5, '0')}:00-03:00` : d);
  const o = {
    '@context': 'https://schema.org', '@type': 'Event', name: e.t,
    description: [e.res, e.desc].filter(Boolean).join(' '),
    startDate: fecha(e.ini), endDate: e.ini === e.fin ? fecha(e.fin) : e.fin,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place', name: e.lugar,
      address: {
        '@type': 'PostalAddress', streetAddress: e.dir, addressLocality: e.u.barrio,
        addressRegion: e.u.zona === 'CABA' ? 'Ciudad Autónoma de Buenos Aires' : 'Buenos Aires', addressCountry: 'AR',
      },
    },
    url: SITIO + e.url,
  };
  if (e.precio === 'gratis') {
    o.isAccessibleForFree = true;
    o.offers = { '@type': 'Offer', price: 0, priceCurrency: 'ARS', availability: 'https://schema.org/InStock', url: SITIO + e.url };
  } else if (montoPill(e)) {
    o.offers = { '@type': 'Offer', price: montoPill(e), priceCurrency: 'ARS', url: e.fuentes?.[0]?.[0] || SITIO + e.url };
  }
  return o;
}

/** ¿Tiene un lugar físico concreto? Google pide dirección real para la marca de Evento. */
const lugarConcreto = (e) => !e.u.varios && !/^(ver |el listado|no figura)/i.test(String(e.dir).trim());

function migasDe(e) {
  const c = [{ n: 'Planazos', p: '/' }];
  if (e.u.zona === 'CABA') {
    c.push({ n: 'CABA', p: '/caba/' });
    if (!e.u.varios && CON_PAGINA.has(e.u.barrio)) c.push({ n: e.u.barrio, p: rutaBarrio(e.u.barrio) });
  } else {
    c.push({ n: 'Zona norte', p: '/zona-norte/' });
    if (e.u.partido) c.push({ n: e.u.partido, p: rutaPartido(e.u.partido) });
  }
  return c;
}
let CON_PAGINA = new Set(); // barrios de CABA con página en este armado
const rutaBarrio = (b) => `/barrio/${slug(b)}/`;
const rutaPartido = (p) => `/zona-norte/${slug(p)}/`;
const rutaLocalidad = (p, l) => `/zona-norte/${slug(p)}/${slug(l)}/`;

function paginaEvento(e, { hoy, vigentes, pasado, actualizado }) {
  const cercanos = vigentes
    .filter((x) => x.id !== e.id && (e.u.varios ? x.u.zona === e.u.zona : x.u.barrio === e.u.barrio || (e.u.partido && x.u.partido === e.u.partido)))
    .sort(ordenar).slice(0, 6);
  const donde = e.u.varios ? (e.u.zona === 'CABA' ? 'CABA' : 'zona norte') : e.u.barrio;
  const maps = mapsHref(e);
  const crumbs = [...migasDe(e), { n: e.t, p: e.url }];
  const cuerpo = `<article class="det web-det">
${pasado ? `<p class="banner">Este plan ya pasó (terminó el ${esc(diaMes(e.fin))}). Abajo tenés otros parecidos que siguen en pie.</p>` : ''}
<p class="tag">${esc(e.cat)} · ${esc(donde)}</p>
<p class="det-meta"><span>${esc(e.cuando)}</span></p>
${e.res ? `<p class="lead">${esc(e.res)}</p>` : ''}
${pasado ? '' : `<div class="actions"><a class="act act-main" href="/#evento-${encodeURIComponent(e.id)}">Ver en la agenda y guardar</a>${maps ? `<a class="act act-alt" href="${esc(maps)}" rel="noopener" target="_blank">Cómo llegar</a>` : ''}</div>`}
<dl class="facts">
${e.ini !== e.fin ? `<div class="fact"><dt>Cuándo</dt><dd>${esc(rangoTexto(e))}</dd></div>` : ''}
<div class="fact"><dt>Dónde</dt><dd>${esc(e.lugar)}${e.dir && e.dir !== e.lugar ? `<br>${esc(e.dir)}` : ''}</dd></div>
<div class="fact"><dt>Precio</dt><dd>${e.precioTxt && norm(e.precioTxt).startsWith(norm(e.pill || PTXT[e.precio])) ? esc(e.precioTxt) : `${precioHtml(e)}${e.precioTxt ? `. ${esc(e.precioTxt)}` : ''}`}</dd></div>
</dl>
${e.desc ? `<h2>Sobre el plan</h2><p>${esc(e.desc)}</p>` : ''}
${e.prog?.length ? `<h2>Programa</h2><ul class="prog">${e.prog.map(([h, t]) => `<li><strong>${esc(h)}</strong> ${esc(t)}</li>`).join('')}</ul>` : ''}
${e.nota ? `<h2>Para confirmar</h2><p>${esc(e.nota)}</p>` : ''}
<h2>Fuentes</h2><ul class="fuentes">${e.fuentes.map(([u, n]) => `<li><a href="${esc(u)}" rel="noopener" target="_blank">${esc(n)}</a></li>`).join('')}</ul>
</article>
${cercanos.length ? `<section class="dia"><div class="day-head"><h2>Más planes ${e.u.varios ? 'en ' + esc(donde) : 'cerca'}</h2></div><ol class="agenda">${cercanos.map((x) => fila(x, hoy)).join('')}</ol></section>` : ''}`;
  const title = `${e.t}: ${pasado ? 'ya pasó' : e.ini === e.fin ? diaMes(e.ini) : `hasta el ${diaMes(e.fin)}`}, ${e.lugarCorto} | Planazos`;
  const description = [e.res, `${rangoTexto(e)}. ${e.lugar}.`, e.precio === 'gratis' ? 'Gratis.' : ''].filter(Boolean).join(' ').slice(0, 300);
  const index = !pasado;
  return {
    path: e.url, index,
    html: shell({ path: e.url, title, description, index, h1: e.t, cuerpo, crumbs, tipoOg: 'article', fecha: actualizado, ld: !pasado && lugarConcreto(e) ? [eventoLd(e)] : [] }),
  };
}

function enlaces(items) {
  return `<ul class="enlaces">${items.map((i) => `<li><a href="${i.p}">${esc(i.n)}</a>${i.c != null ? ` <span class="c">${i.c}</span>` : ''}</li>`).join('')}</ul>`;
}

/* ---------- armado ---------- */
export function construirPaginas(data, pasadosArchivo, hoy) {
  const { vigentes, pasados } = preparar(data, pasadosArchivo, hoy);
  const hasta = data.hasta > hoy ? data.hasta : sumarDias(hoy, 30);
  const act = data.actualizado;
  const paginas = [];
  const cuenta = (f) => vigentes.filter(f).length;

  // Barrios de CABA: los que tienen planes y los de foco.
  const barriosCaba = [...new Set([...FOCO_CABA, ...vigentes.filter((e) => e.u.zona === 'CABA' && !e.u.varios).map((e) => e.u.barrio)])]
    .sort((a, b) => a.localeCompare(b, 'es'));
  CON_PAGINA = new Set(barriosCaba);
  const linksBarrios = barriosCaba.map((b) => ({ n: b, p: rutaBarrio(b), c: cuenta((e) => e.u.barrio === b && e.u.zona === 'CABA') }));
  const linksPartidos = PARTIDOS.map((p) => ({ n: p.nombre, p: rutaPartido(p.nombre), c: cuenta((e) => e.u.partido === p.nombre) }));
  const linksTipos = TIPOS.map((t) => ({ n: t.nombre, p: `/planes/${t.slug}/`, c: cuenta((e) => e.tipo === t) }));
  const [sab, dom] = finde(hoy);
  const enFinde = (e) => e.ini <= dom && e.fin >= sab && e.fin >= hoy;
  const linksMomento = [
    { n: 'Hoy', p: '/hoy/', c: cuenta((e) => e.ini <= hoy && e.fin >= hoy) },
    { n: 'Este finde', p: '/este-finde/', c: cuenta(enFinde) },
    { n: 'Gratis', p: '/planes/gratis/', c: cuenta((e) => e.precio === 'gratis') },
  ];
  NAV_PIE = `<nav class="explorar" aria-label="Explorar"><h2>Cuándo</h2>${enlaces(linksMomento)}<h2>Qué</h2>${enlaces(linksTipos)}<h2>CABA</h2>${enlaces(linksBarrios.filter((l) => l.c))}<h2>Zona norte</h2>${enlaces(linksPartidos.filter((l) => l.c))}</nav>`;

  const base = { hoy, hasta, actualizado: act };
  const raiz = { n: 'Planazos', p: '/' };

  // Zonas
  const caba = vigentes.filter((e) => e.u.zona === 'CABA');
  paginas.push(paginaListado({ ...base, path: '/caba/', h1: 'Qué hacer en CABA', title: 'Qué hacer en Buenos Aires (CABA): agenda de los próximos 30 días | Planazos', description: `Agenda de salidas en la Ciudad de Buenos Aires: ${plural(caba.length, 'plan', 'planes')} hasta el ${diaMes(hasta)}, por barrio y por día.`, eventos: caba, donde: 'en CABA', crumbs: [raiz, { n: 'CABA', p: '/caba/' }], extra: `<h2 class="sub-h">Por barrio</h2>${enlaces(linksBarrios.filter((l) => l.c))}` }));
  const norte = vigentes.filter((e) => e.u.zona === 'Zona norte');
  paginas.push(paginaListado({ ...base, path: '/zona-norte/', h1: 'Qué hacer en zona norte', title: 'Qué hacer en zona norte: Vicente López, San Isidro, Tigre y Pilar | Planazos', description: `Agenda de salidas en zona norte del Gran Buenos Aires: ${plural(norte.length, 'plan', 'planes')} hasta el ${diaMes(hasta)}.`, eventos: norte, donde: 'en zona norte', crumbs: [raiz, { n: 'Zona norte', p: '/zona-norte/' }], extra: `<h2 class="sub-h">Por partido</h2>${enlaces(linksPartidos)}` }));

  // Barrios de CABA
  for (const b of barriosCaba) {
    const evs = vigentes.filter((e) => e.u.zona === 'CABA' && e.u.barrio === b);
    const vecinos = linksBarrios.filter((l) => l.n !== b && l.c).sort((x, y) => y.c - x.c).slice(0, 8);
    paginas.push(paginaListado({ ...base, path: rutaBarrio(b), h1: `Qué hacer en ${b}`, title: `Qué hacer en ${b}: planes y salidas de los próximos 30 días | Planazos`, description: `Salidas en ${b}, CABA: ${plural(evs.length, 'plan', 'planes')} hasta el ${diaMes(hasta)}, con horarios, precios y cómo llegar.`, eventos: evs, donde: `en ${b}`, crumbs: [raiz, { n: 'CABA', p: '/caba/' }, { n: b, p: rutaBarrio(b) }], extra: evs.length < MIN_INDEXAR && vecinos.length ? `<p class="vecinos">Otros barrios con planes:</p>${enlaces(vecinos)}` : '' }));
  }

  // Partidos y localidades de zona norte
  for (const p of PARTIDOS) {
    const evs = vigentes.filter((e) => e.u.partido === p.nombre);
    const locs = p.localidades
      .filter((l) => l !== p.nombre)
      .map((l) => ({ n: l, p: rutaLocalidad(p.nombre, l), c: evs.filter((e) => e.u.barrio === l).length }))
      .filter((l) => l.c);
    paginas.push(paginaListado({ ...base, path: rutaPartido(p.nombre), h1: `Qué hacer en ${p.nombre}`, title: `Qué hacer en ${p.nombre}: agenda de salidas | Planazos`, description: `Salidas en el partido de ${p.nombre} (${p.localidades.slice(0, 4).join(', ')}): ${plural(evs.length, 'plan', 'planes')} hasta el ${diaMes(hasta)}.`, eventos: evs, donde: `en ${p.nombre}`, crumbs: [raiz, { n: 'Zona norte', p: '/zona-norte/' }, { n: p.nombre, p: rutaPartido(p.nombre) }], extra: locs.length ? `<h2 class="sub-h">Por localidad</h2>${enlaces(locs)}` : '' }));
    for (const l of locs) {
      const evl = evs.filter((e) => e.u.barrio === l.n);
      paginas.push(paginaListado({ ...base, path: l.p, h1: `Qué hacer en ${l.n}`, title: `Qué hacer en ${l.n} (${p.nombre}): planes y salidas | Planazos`, description: `Salidas en ${l.n}, partido de ${p.nombre}: ${plural(evl.length, 'plan', 'planes')} hasta el ${diaMes(hasta)}.`, eventos: evl, donde: `en ${l.n}`, crumbs: [raiz, { n: 'Zona norte', p: '/zona-norte/' }, { n: p.nombre, p: rutaPartido(p.nombre) }, { n: l.n, p: l.p }] }));
    }
  }

  // Tipos de plan
  for (const t of TIPOS) {
    const evs = vigentes.filter((e) => e.tipo === t);
    paginas.push(paginaListado({ ...base, path: `/planes/${t.slug}/`, h1: `${t.titulo} en Buenos Aires`, title: `${t.titulo} en CABA y zona norte: próximos 30 días | Planazos`, description: `${t.titulo} en Buenos Aires y zona norte: ${plural(evs.length, 'plan', 'planes')} hasta el ${diaMes(hasta)}, con horarios y precios.`, eventos: evs, donde: `de ${t.nombre.toLowerCase()}`, crumbs: [raiz, { n: t.nombre, p: `/planes/${t.slug}/` }] }));
  }
  const gratis = vigentes.filter((e) => e.precio === 'gratis');
  paginas.push(paginaListado({ ...base, path: '/planes/gratis/', h1: 'Planes gratis en Buenos Aires', title: 'Planes gratis en CABA y zona norte: próximos 30 días | Planazos', description: `Salidas gratis en Buenos Aires y zona norte: ${plural(gratis.length, 'plan', 'planes')} con entrada libre confirmada hasta el ${diaMes(hasta)}.`, eventos: gratis, donde: 'gratis', crumbs: [raiz, { n: 'Gratis', p: '/planes/gratis/' }] }));

  // Momentos (se regeneran todos los días con el redeploy diario)
  const deHoy = vigentes.filter((e) => e.ini <= hoy && e.fin >= hoy);
  paginas.push(paginaListado({ ...base, actualizado: hoy, path: '/hoy/', h1: `Qué hacer hoy, ${fmt(hoy, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}`, title: 'Qué hacer hoy en Buenos Aires y zona norte | Planazos', description: `Planes para hoy en CABA y zona norte: ${plural(deHoy.length, 'salida', 'salidas')}, con horario, lugar y precio.`, eventos: deHoy, donde: 'para hoy', crumbs: [raiz, { n: 'Hoy', p: '/hoy/' }], intro: deHoy.length ? `Hoy hay ${plural(deHoy.length, 'plan', 'planes')} en CABA y zona norte, ${deHoy.filter((e) => e.precio === 'gratis').length} gratis.` : undefined, forzarIndex: true }));
  const delFinde = vigentes.filter(enFinde);
  paginas.push(paginaListado({ ...base, actualizado: hoy, path: '/este-finde/', h1: `Qué hacer este finde (${dosDias(sab, dom)})`, title: 'Qué hacer este fin de semana en Buenos Aires y zona norte | Planazos', description: `Planes para el fin de semana del ${dosDias(sab, dom)} en CABA y zona norte: ${plural(delFinde.length, 'salida', 'salidas')}.`, eventos: delFinde, donde: 'para el finde', crumbs: [raiz, { n: 'Este finde', p: '/este-finde/' }], intro: delFinde.length ? `El sábado ${diaMes(sab)} y el domingo ${diaMes(dom)} hay ${plural(delFinde.length, 'plan', 'planes')} en CABA y zona norte, ${delFinde.filter((e) => e.precio === 'gratis').length} gratis.` : undefined, forzarIndex: true }));

  // Eventos
  for (const e of vigentes) paginas.push(paginaEvento(e, { hoy, vigentes, pasado: false, actualizado: act }));
  for (const e of pasados) paginas.push(paginaEvento(e, { hoy, vigentes, pasado: true, actualizado: act }));

  // Sobre
  paginas.push({
    path: '/sobre/', index: true,
    html: shell({
      path: '/sobre/', h1: 'Cómo armamos Planazos', title: 'Sobre Planazos: cómo armamos la agenda | Planazos',
      description: 'Qué es Planazos, de dónde salen los eventos y cada cuánto se actualiza la agenda de salidas de CABA y zona norte.',
      crumbs: [raiz, { n: 'Sobre Planazos', p: '/sobre/' }], fecha: act,
      ld: [{ '@context': 'https://schema.org', '@type': 'AboutPage', name: 'Sobre Planazos', url: `${SITIO}/sobre/` }],
      cuerpo: `<div class="det web-det"><p class="lead">Planazos es una agenda de salidas para los próximos 30 días en la Ciudad de Buenos Aires y zona norte: recitales, teatro, cine, muestras, ferias, gastronomía, planes al aire libre y salidas distintas.</p>
<h2>De dónde salen los eventos</h2><p>Revisamos la agenda oficial de la Ciudad, las agendas de los municipios de zona norte (Vicente López, San Isidro, Tigre, San Fernando, Escobar y Pilar), medios y sitios de entradas. Cada plan enlaza a la fuente donde lo encontramos.</p>
<h2>Cada cuánto se actualiza</h2><p>La agenda se rehace cada 15 días con los planes de los 30 días siguientes. La última actualización fue el ${esc(diaMes(act))}.</p>
<h2>Qué tener en cuenta</h2><p>Marcamos como gratis solo lo que la fuente confirma. Si un horario o un precio no figura, lo decimos en la ficha del plan. Antes de ir, confirmá en la fuente: los organizadores cambian cosas sin aviso.</p>
<h2>La app</h2><p>Planazos se puede instalar en el teléfono desde el navegador. Ahí podés filtrar por zona y tipo de plan, guardar planes y agregarlos al calendario, sin crear una cuenta.</p></div>`,
    }),
  });

  return { paginas, vigentes, pasados, links: { linksBarrios, linksPartidos, linksTipos, linksMomento }, hasta };
}

/* Bloque de enlaces que se inyecta en la home (el HTML de la app). */
function explorarHome({ linksBarrios, linksPartidos, linksTipos, linksMomento }, vigentes, hasta) {
  return `<nav class="explorar" aria-labelledby="explorarTitulo"><h2 id="explorarTitulo">Explorá la agenda</h2><p>${plural(vigentes.length, 'plan', 'planes')} en CABA y zona norte hasta el ${esc(diaMes(hasta))}.</p>${enlaces(linksMomento)}<h3>Por tipo de plan</h3>${enlaces(linksTipos)}<h3>Barrios de CABA</h3>${enlaces(linksBarrios.filter((l) => l.c))}<h3>Zona norte</h3>${enlaces(linksPartidos.filter((l) => l.c))}<p><a href="/sobre/">Cómo armamos la agenda</a></p></nav>`;
}

export function sitemap(paginas, act, hoy) {
  const urls = [{ path: '/', lastmod: act }, ...paginas.filter((p) => p.index).map((p) => ({ path: p.path, lastmod: ['/hoy/', '/este-finde/'].includes(p.path) ? hoy : act }))];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${SITIO}${u.path}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`;
}

export const ROBOTS = `# Planazos: bienvenidos buscadores y asistentes de IA.
# Todo el sitio se puede leer, incluidos los robots de búsqueda y de IA
# (Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, GPTBot, PerplexityBot,
# Claude-SearchBot, ClaudeBot, Applebot, Google-Extended).
User-agent: *
Allow: /

Sitemap: ${SITIO}/sitemap.xml
`;

export function llmsTxt({ linksBarrios, linksPartidos, linksTipos, linksMomento }, vigentes, act, hasta) {
  const l = (x) => `- [${x.n}](${SITIO}${x.p}): ${plural(x.c, 'plan', 'planes')}`;
  return `# Planazos

> Agenda curada de salidas en la Ciudad de Buenos Aires (CABA) y zona norte del Gran Buenos Aires para los próximos 30 días: recitales, teatro, cine, muestras, ferias, gastronomía, planes al aire libre y salidas distintas. Se actualiza cada 15 días; cada evento enlaza a su fuente.

Última actualización: ${act}. Hoy hay ${plural(vigentes.length, 'plan', 'planes')} hasta el ${hasta}. Cada evento tiene su página en ${SITIO}/evento/<id>/ con fecha, horario, lugar, dirección, precio y fuentes.

## Cuándo
${linksMomento.map(l).join('\n')}

## Por tipo de plan
${linksTipos.map(l).join('\n')}

## Barrios de CABA
${linksBarrios.filter((x) => x.c).map(l).join('\n')}

## Zona norte
${linksPartidos.filter((x) => x.c).map(l).join('\n')}

## Datos
- [events.json](${SITIO}/events.json): todos los eventos vigentes en JSON (id, título, zona, barrio, categoría, fechas, horario, lugar, dirección, precio, resumen, fuentes).
- [Cómo armamos la agenda](${SITIO}/sobre/)

## Autor
Hecho por ${AUTOR.nombre}: ${AUTOR.perfiles.join(', ')}.
`;
}

const PAGINA_404 = () => shell({
  path: '/404', index: false, h1: 'Este plan ya no está', title: 'No encontramos esta página | Planazos',
  description: 'La página no existe o el plan ya salió de la agenda.',
  cuerpo: '<p class="intro">Puede que el plan haya terminado o que lo hayamos sacado de la agenda en la última actualización.</p><div class="actions"><a class="act act-main" href="/">Ver la agenda</a><a class="act act-alt" href="/hoy/">Qué hacer hoy</a></div>',
});

/* ---------- IndexNow (Bing, que usa ChatGPT para buscar) ---------- */
async function avisarIndexNow(urls) {
  if (process.env.VERCEL_ENV !== 'production' || !urls.length) return;
  try {
    const r = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(SITIO).host, key: INDEXNOW_KEY, keyLocation: `${SITIO}/${INDEXNOW_KEY}.txt`, urlList: urls.slice(0, 10000) }),
      signal: AbortSignal.timeout(8000),
    });
    console.log(`IndexNow: ${r.status} (${urls.length} URLs)`);
  } catch (e) { console.warn(`IndexNow no respondió: ${e.message}`); }
}

/* ---------- main ---------- */
export async function build({ raiz, out, hoy }) {
  const pub = join(raiz, 'public');
  const data = JSON.parse(readFileSync(join(pub, 'events.json'), 'utf8'));
  const errores = validate(data);
  if (errores.length) throw new Error(`events.json no valida:\n- ${errores.join('\n- ')}`);
  const archivoPasados = join(raiz, 'data', 'pasados.json');
  const pasadosArchivo = existsSync(archivoPasados) ? JSON.parse(readFileSync(archivoPasados, 'utf8')) : null;

  const r = construirPaginas(data, pasadosArchivo, hoy);
  rmSync(out, { recursive: true, force: true });
  cpSync(pub, out, { recursive: true });
  for (const p of r.paginas) {
    const f = join(out, p.path, 'index.html');
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, p.html);
  }
  const home = readFileSync(join(pub, 'index.html'), 'utf8');
  for (const m of ['<!--explorar-->', '<!--autor-->']) if (!home.includes(m)) throw new Error(`public/index.html no tiene el marcador ${m}`);
  writeFileSync(join(out, 'index.html'), home.replace('<!--explorar-->', explorarHome(r.links, r.vigentes, r.hasta)).replace('<!--autor-->', headAutor()));
  writeFileSync(join(out, 'humans.txt'), humansTxt());
  writeFileSync(join(out, '404.html'), PAGINA_404());
  writeFileSync(join(out, 'sitemap.xml'), sitemap(r.paginas, data.actualizado, hoy));
  writeFileSync(join(out, 'robots.txt'), ROBOTS);
  writeFileSync(join(out, 'llms.txt'), llmsTxt(r.links, r.vigentes, data.actualizado, r.hasta));
  writeFileSync(join(out, `${INDEXNOW_KEY}.txt`), INDEXNOW_KEY);

  const indexables = r.paginas.filter((p) => p.index).length;
  console.log(`Sitio armado en ${out} para el ${hoy}: ${r.paginas.length} páginas (${indexables} indexables), ${r.vigentes.length} eventos vigentes, ${r.pasados.length} pasados.`);
  // El día del refresco se avisa todo; los demás días, solo lo que cambia a diario.
  const cambian = data.actualizado === hoy ? ['/', ...r.paginas.filter((p) => p.index).map((p) => p.path)] : ['/', '/hoy/', '/este-finde/'];
  await avisarIndexNow(cambian.map((p) => SITIO + p));
  return r;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n, def) => { const i = args.indexOf(n); return i === -1 ? def : args[i + 1]; };
  const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  build({ raiz, out: resolve(raiz, opt('--out', 'dist')), hoy: opt('--hoy', process.env.BUILD_DATE || hoyBA()) })
    .catch((e) => { console.error(e.message); process.exitCode = 1; });
}
