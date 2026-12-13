import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, finde, dosDias, resumen, construirPaginas, esc, SITIO } from './build-site.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOY = '2026-12-13';
let out;
let r;

before(async () => {
  out = mkdtempSync(join(tmpdir(), 'sitio-'));
  r = await build({ raiz, out, hoy: HOY });
});

const leer = (p) => readFileSync(join(out, p), 'utf8');
function htmls(dir = out) {
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? htmls(f) : n.endsWith('.html') ? [f] : [];
  });
}
const ldDe = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));

test('finde: sábado y domingo actuales o próximos', () => {
  assert.deepEqual(finde('2026-12-13'), ['2026-12-12', '2026-12-13']); // domingo
  assert.deepEqual(finde('2026-12-12'), ['2026-12-12', '2026-12-13']); // sábado
  assert.deepEqual(finde('2026-12-14'), ['2026-12-19', '2026-12-20']); // lunes
  assert.equal(dosDias('2026-12-12', '2026-12-13'), '12 y 13 de diciembre');
  assert.equal(dosDias('2027-01-31', '2027-02-01'), '31 de enero y 1 de febrero');
});

test('resumen: cuenta planes y gratis sin inventar nada', () => {
  const tipo = { nombre: 'Cine' };
  const evs = [
    { ini: '2026-12-14', fin: '2026-12-14', precio: 'gratis', tipo },
    { ini: '2026-12-19', fin: '2026-12-19', precio: 'pago', tipo },
  ];
  const s = resumen(evs, 'en Palermo', '2026-12-14', '2027-01-13');
  assert.match(s, /^Hay 2 planes en Palermo entre el 14 de diciembre y el 13 de enero, 1 gratis\./);
  assert.match(s, /Lo que más hay: cine\./);
  assert.match(s, /Este fin de semana \(19 y 20 de diciembre\): 1 plan\./);
  assert.match(resumen([], 'en Coghlan', '2026-12-14', '2027-01-13'), /no encontramos planes en Coghlan/);
});

test('genera las páginas fijas y la home con los enlaces', () => {
  for (const p of ['index.html', '404.html', 'caba/index.html', 'zona-norte/index.html', 'barrio/palermo/index.html',
    'zona-norte/san-isidro/index.html', 'planes/cine/index.html', 'planes/gratis/index.html', 'hoy/index.html',
    'este-finde/index.html', 'sobre/index.html', 'sitemap.xml', 'robots.txt', 'llms.txt', 'events.json', 'app.js', 'web.css']) {
    assert.ok(existsSync(join(out, p)), `falta ${p}`);
  }
  const home = leer('index.html');
  assert.ok(!home.includes('<!--explorar-->'));
  assert.match(home, /<nav class="explorar"[^>]*>.*href="\/barrio\/palermo\/"/s);
});

test('una página por evento vigente, con datos de Evento válidos cuando hay lugar concreto', () => {
  const data = JSON.parse(leer('events.json'));
  const vigentes = data.eventos.filter((e) => e.fin >= HOY);
  for (const e of vigentes) assert.ok(existsSync(join(out, 'evento', e.id, 'index.html')), e.id);
  const html = leer('evento/belkis-ayon-malba/index.html');
  const ev = ldDe(html).find((o) => o['@type'] === 'Event');
  assert.ok(ev, 'tiene Event');
  for (const k of ['name', 'startDate', 'location']) assert.ok(ev[k], k);
  assert.equal(ev.location.address.addressLocality, 'Palermo');
  assert.equal(ev.url, `${SITIO}/evento/belkis-ayon-malba/`);
  assert.ok(ldDe(html).some((o) => o['@type'] === 'BreadcrumbList'));
  assert.match(html, /<link rel="canonical" href="https:\/\/planazos.com.ar\/evento\/belkis-ayon-malba\/">/);
  assert.doesNotMatch(html, /noindex/);
  // Sin lugar concreto: página sí, marca de Evento no.
  const varios = data.eventos.find((e) => e.barrio === 'Varios' && e.fin >= HOY);
  if (varios) assert.ok(!ldDe(leer(`evento/${varios.id}/index.html`)).some((o) => o['@type'] === 'Event'));
});

test('eventos pasados: cartel, noindex y fuera del sitemap', () => {
  const p = r.pasados[0];
  assert.ok(p, 'hay al menos un pasado con los datos de ejemplo');
  const html = leer(`evento/${p.id}/index.html`);
  assert.match(html, /Este plan ya pasó/);
  assert.match(html, /<meta name="robots" content="noindex, follow">/);
  assert.ok(!leer('sitemap.xml').includes(`/evento/${p.id}/`));
});

test('páginas flacas: existen pero no se indexan ni van al sitemap', () => {
  const flaca = r.paginas.find((p) => !p.index && p.path.startsWith('/barrio/'));
  assert.ok(flaca, 'hay algún barrio con pocos planes');
  assert.match(flaca.html, /noindex, follow/);
  assert.ok(!leer('sitemap.xml').includes(`<loc>${SITIO}${flaca.path}</loc>`));
  assert.ok(leer('sitemap.xml').includes(`<loc>${SITIO}/barrio/palermo/</loc>`));
});

test('todos los enlaces internos apuntan a algo que existe', () => {
  const rotos = new Set();
  for (const f of htmls()) {
    for (const [, href] of readFileSync(f, 'utf8').matchAll(/href="(\/[^"#]*)/g)) {
      const p = href.split('?')[0];
      const destino = p.endsWith('/') ? join(out, p, 'index.html') : join(out, p);
      if (!p.startsWith('/_vercel/') && !existsSync(destino)) rotos.add(`${f.slice(out.length)} -> ${href}`);
    }
  }
  assert.deepEqual([...rotos], []);
});

test('autoría solo en metadatos: meta author, JSON-LD, llms.txt y humans.txt', () => {
  for (const p of ['index.html', 'barrio/palermo/index.html', 'evento/belkis-ayon-malba/index.html']) {
    const html = leer(p);
    assert.match(html, /<meta name="author" content="Francisco Alvarado">/, p);
    const persona = ldDe(html).flatMap((o) => o['@graph'] || [o]).find((o) => o['@type'] === 'Person');
    assert.equal(persona?.name, 'Francisco Alvarado', p);
    assert.ok(persona.sameAs.includes('https://www.linkedin.com/in/francisco-alvarado-/'));
    const body = html.slice(html.indexOf('<body'));
    assert.ok(!body.includes('Francisco Alvarado'), `no se ve en la página: ${p}`);
  }
  assert.ok(!leer('index.html').includes('<!--autor-->'));
  assert.match(leer('humans.txt'), /Hecho por: Francisco Alvarado/);
  assert.match(leer('llms.txt'), /Hecho por Francisco Alvarado/);
});

test('sitemap, robots y llms.txt', () => {
  const sm = leer('sitemap.xml');
  assert.match(sm, /^<\?xml/);
  assert.ok(sm.includes(`<loc>${SITIO}/</loc>`));
  assert.ok(sm.includes(`<loc>${SITIO}/hoy/</loc><lastmod>${HOY}</lastmod>`));
  assert.match(leer('robots.txt'), /Sitemap: https:\/\/planazos.com.ar\/sitemap.xml/);
  assert.match(leer('robots.txt'), /User-agent: \*\nAllow: \//);
  const llms = leer('llms.txt');
  assert.match(llms, /^# Planazos\n\n> /);
  assert.match(llms, /\(https:\/\/planazos.com.ar\/barrio\/palermo\/\)/);
});

test('escapa el texto de los eventos', () => {
  assert.equal(esc('<b>"x" & \'y\'</b>'), '&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;');
  const data = {
    actualizado: HOY, desde: HOY, hasta: '2027-01-12', eventos: [{
      id: 'xss', t: '<script>alert(1)</script>', zona: 'CABA', barrio: 'Palermo', lugarCorto: 'Lugar', cat: 'Cine',
      ini: HOY, fin: HOY, cuando: 'Hoy 20 h', lugar: 'Lugar', dir: 'Calle 1', precio: 'gratis', precioTxt: 'Gratis.',
      res: 'R', desc: 'D', prog: [], nota: '', fuentes: [['https://example.com', 'F']],
    }],
  };
  const { paginas } = construirPaginas(data, null, HOY);
  const ev = paginas.find((p) => p.path === '/evento/xss/').html;
  assert.ok(!ev.includes('<script>alert(1)</script>'));
  assert.ok(ev.includes('"name":"\\u003cscript>alert(1)\\u003c/script>"'), 'JSON-LD sin </script> literal');
});

test('el horario entra en startDate solo si el evento es de un día', () => {
  const html = leer('evento/belkis-ayon-malba/index.html');
  const ev = ldDe(html).find((o) => o['@type'] === 'Event');
  assert.match(ev.startDate, /^\d{4}-\d{2}-\d{2}$/);
  const unDia = r.vigentes.find((e) => e.ini === e.fin && /\d{1,2}(:\d{2})?\s*h\b/.test(e.cuando) && e.dir && e.u.barrio !== 'Varios');
  const ld = ldDe(leer(`evento/${unDia.id}/index.html`)).find((o) => o['@type'] === 'Event');
  assert.match(ld.startDate, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00-03:00$/);
});
