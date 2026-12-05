// Funciones locales v3: guardar, ocultar, filtros persistentes, compartir, .ics con aviso.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:8765/';
const EVENTS = JSON.parse(fs.readFileSync(__dirname + '/site/events.json', 'utf8'));
let fails = 0;
function ok(c, m){ console.log((c?'PASS ':'FAIL ') + m); if(!c) fails++; }
const wait = (p, ms) => p.waitForTimeout(ms);

// navigator.share controlable desde el test: window.__shareMode = 'none' | 'ok' | 'abort'
const SHARE_STUB = `
  Object.defineProperty(Navigator.prototype, 'share', { configurable: true, get(){
    if(!window.__shareMode || window.__shareMode === 'none') return undefined;
    return function(d){ window.__shared = d;
      return window.__shareMode === 'abort' ? Promise.reject(new DOMException('cancel', 'AbortError')) : Promise.resolve(); };
  }});`;

async function ctx(b, opts, init){
  const c = await b.newContext({ viewport:{width:390,height:844}, deviceScaleFactor:1, serviceWorkers:'block',
    permissions:['clipboard-read','clipboard-write'], ...opts });
  const p = await c.newPage();
  const errs = [];
  p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  p.on('pageerror', e => errs.push(String(e)));
  await p.clock.setFixedTime(new Date('2026-12-05T12:00:00-03:00'));
  await p.addInitScript(SHARE_STUB);
  if (init) await p.addInitScript(init);
  return { c, p, errs };
}
const item = id => `.agenda .item:has(a.row[href="#evento-${id}"])`;
const store = p => p.evaluate(() => JSON.parse(localStorage.getItem('eventos:v1') || 'null'));
const toastOn = p => p.$eval('#toast', e => !e.hidden && e.classList.contains('show'));
async function load(p, url){ await p.goto(url || BASE); await p.waitForSelector('.agenda .row'); await wait(p, 500); }
async function day(p, d){ await p.click(`.day[data-d="${d}"]`); await wait(p, 450); }

(async () => {
  const b = await chromium.launch();
  for (const opts of [{colorScheme:'light'},{colorScheme:'dark'},{colorScheme:'light', reducedMotion:'reduce'}]) {
    console.log('--- ', JSON.stringify(opts));
    const { c, p, errs } = await ctx(b, opts);
    await load(p);

    // --- Mis planes vacío
    ok(await p.isVisible('#tabPlanes') && await p.$eval('#planesN', e => e.hidden), 'planes button, no badge when empty');
    await p.click('#tabPlanes'); await wait(p, 350);
    ok(await p.isVisible('#planes') && await p.isHidden('#lista'), 'Mis planes view opens');
    ok(/Todavía no guardaste planes/.test(await p.$eval('#planes', e => e.textContent)), 'empty state copy');
    await p.keyboard.press('Escape'); await wait(p, 350);
    ok(await p.isVisible('#lista') && await p.isHidden('#planes'), 'Esc closes Mis planes');

    // --- Guardar desde la fila sin abrir el detalle
    const mk = item('nelken-line') + ' .mark';
    ok(await p.$eval(mk, e => e.getAttribute('aria-pressed')) === 'false', 'row bookmark unpressed');
    await p.click(mk); await wait(p, 60);
    if (!opts.reducedMotion) ok(await p.$eval(mk + ' svg', e => e.getAnimations().length > 0), 'bookmark scale feedback animates');
    await wait(p, 250);
    ok(!/#evento/.test(p.url()) && await p.isHidden('#detalle'), 'save from row does not open detail');
    ok(await p.$eval(mk, e => e.getAttribute('aria-pressed')) === 'true', 'row bookmark pressed');
    ok(await toastOn(p) && await p.$eval('#toastMsg', e => e.textContent) === 'Guardado en Mis planes'
       && await p.$eval('#toastAct', e => e.textContent) === 'Ver', 'toast Guardado en Mis planes + Ver');
    ok(await p.$eval('#planesN', e => !e.hidden && e.textContent) === '1', 'badge count 1');
    let s = await store(p);
    ok(s && s.guardados['nelken-line'] && s.guardados['nelken-line'].ev.t && s.guardados['nelken-line'].guardadoEl, 'stored full copy');
    ok(s && !('_hora' in s.guardados['nelken-line'].ev), 'copy has no internal cache keys');
    await wait(p, 2800);
    ok(!(await toastOn(p)), 'toast hides by itself after 2.5s');

    // --- Toast "Ver" y quitar con Deshacer desde Mis planes
    await p.click(item('naesqui') + ' .mark'); await wait(p, 300);
    await p.click('#toastAct'); await wait(p, 400);
    ok(await p.isVisible('#planes'), 'toast Ver opens Mis planes');
    ok(await p.$eval('#planesN', e => e.textContent) === '2', 'badge count 2');
    const ids = await p.$$eval('#planes .row', els => els.map(e => e.getAttribute('href')));
    ok(ids.length === 2 && ids.includes('#evento-nelken-line') && ids.includes('#evento-naesqui'), 'Mis planes lists saved: ' + ids);
    ok((await p.$$('#planes .res-day')).length >= 1, 'Mis planes grouped by date');
    await p.click('#planes .item:has(a.row[href="#evento-naesqui"]) .mark'); await wait(p, 300);
    ok((await p.$$('#planes .row')).length === 1 && await p.$eval('#toastMsg', e => e.textContent) === 'Quitado de Mis planes'
       && await p.$eval('#toastAct', e => e.textContent) === 'Deshacer', 'unsave -> Quitado + Deshacer');
    await p.click('#toastAct'); await wait(p, 300);
    ok((await p.$$('#planes .row')).length === 2, 'Deshacer restores saved');
    // detalle desde Mis planes y volver
    await p.click('#planes a.row[href="#evento-naesqui"]'); await wait(p, 450);
    ok(await p.isVisible('#detalle'), 'detail from Mis planes');
    ok(await p.$eval('#save', e => e.getAttribute('aria-pressed') === 'true' && /Guardado/.test(e.textContent)), 'detail Guardado state');
    await p.click('#back'); await wait(p, 450);
    ok(await p.isVisible('#planes'), 'back returns to Mis planes');
    await p.click('#tabAgenda'); await wait(p, 350);
    ok(await p.isVisible('#lista'), 'Agenda tab closes Mis planes');

    // --- Persiste al recargar
    await load(p);
    ok(await p.$eval(item('nelken-line') + ' .mark', e => e.getAttribute('aria-pressed')) === 'true'
       && await p.$eval('#planesN', e => e.textContent) === '2', 'saved persists across reload');

    // --- Sobrevive si sale de events.json; la copia se refresca si sigue
    const mod = JSON.parse(JSON.stringify(EVENTS));
    mod.eventos = mod.eventos.filter(e => e.id !== 'nelken-line');
    mod.eventos.forEach(e => { if (e.id === 'naesqui') e.t = 'Naesqui renovado'; });
    await p.route('**/events.json', r => r.fulfill({ contentType:'application/json', body: JSON.stringify(mod) }));
    await load(p);
    ok((await p.$$(item('nelken-line'))).length === 0, 'removed event not in agenda');
    await p.click('#tabPlanes'); await wait(p, 350);
    const gone = await p.$eval('#planes .item:has(a.row[href="#evento-nelken-line"])', e => e.textContent).catch(() => '');
    ok(/Ya no figura en la agenda actual/.test(gone), 'removed saved still shown with note');
    s = await store(p);
    ok(s.guardados['naesqui'].ev.t === 'Naesqui renovado', 'saved copy refreshed from new events.json');
    await p.click('#planes a.row[href="#evento-nelken-line"]'); await wait(p, 450);
    ok(await p.isVisible('#detalle') && /Nelken/i.test(await p.$eval('#detalle h1', e => e.textContent)), 'detail opens from copy');
    await p.unroute('**/events.json');
    await load(p, BASE);

    // --- Ocultar desde el detalle
    await day(p, '2026-12-13');
    ok(await p.$eval('.day[data-d="2026-12-13"]', e => e.classList.contains('has')), 'Dec 13 has dot before hide');
    await p.click('a.row[href="#evento-muestras-centros"]'); await wait(p, 450);
    ok(await p.$eval('#hide', e => e.textContent) === 'No me interesa', 'No me interesa button');
    await p.click('#hide'); await wait(p, 450);
    ok(await p.isVisible('#lista') && (await p.$$('a.row[href="#evento-muestras-centros"]')).length === 0, 'hidden gone from agenda');
    ok(/^Ocultaste /.test(await p.$eval('#toastMsg', e => e.textContent)) && await p.$eval('#toastAct', e => e.textContent) === 'Deshacer', 'toast Ocultaste + Deshacer');
    const otros13 = EVENTS.eventos.some(e => e.id !== 'muestras-centros' && e.ini <= '2026-12-13' && '2026-12-13' <= e.fin && (Date.parse(e.fin) - Date.parse(e.ini)) / 864e5 + 1 < 7);
    ok((await p.$eval('.day[data-d="2026-12-13"]', e => e.classList.contains('has'))) === otros13, 'hidden removed from dots');
    await p.click('#toastAct'); await wait(p, 450);
    ok(await p.$eval('.day[data-d="2026-12-13"]', e => e.classList.contains('has')) && (await p.$$('a.row[href="#evento-muestras-centros"]')).length === 1, 'Deshacer unhides');
    await p.click('a.row[href="#evento-muestras-centros"]'); await wait(p, 450);
    await p.click('#hide'); await wait(p, 450);
    await p.click('#tabBuscar'); await p.fill('#q', 'muestras'); await wait(p, 200);
    ok((await p.$$('a.row[href="#evento-muestras-centros"]')).length === 0, 'hidden gone from search');
    await p.click('#closeSearch'); await wait(p, 200);
    await day(p, '2026-12-13');
    const lnk = p.locator('.ocultos summary');
    ok(/Mostrar 1 oculto/.test(await lnk.textContent()), 'Mostrar 1 oculto link');
    await lnk.click(); await wait(p, 200);
    await p.click('.ocultos [data-unhide="muestras-centros"]'); await wait(p, 450);
    ok((await p.$$('a.row[href="#evento-muestras-centros"]')).length === 1 && (await p.$$('.ocultos')).length === 0, 'Volver a mostrar restores');
    // ocultos fuera de "También abiertos"
    await day(p, '2026-12-05');
    await p.goto(BASE + '#evento-villa-ocampo'); await wait(p, 500);
    await p.click('#hide'); await wait(p, 450);
    await day(p, '2026-12-06'); await day(p, '2026-12-05');
    const ab = await p.$$eval('.abiertos .row-c', els => els.map(e => e.getAttribute('href')));
    ok(!ab.includes('#evento-villa-ocampo'), 'hidden gone from También abiertos');
    s = await store(p);
    ok(s.ocultos['villa-ocampo'] === '2026-12-31', 'ocultos stores fin');
    // guardar gana: guardar un oculto lo des-oculta
    await p.goto(BASE + '#evento-villa-ocampo'); await wait(p, 500);
    await p.click('#save'); await wait(p, 300);
    s = await store(p);
    ok(!s.ocultos['villa-ocampo'] && s.guardados['villa-ocampo'], 'saving a hidden one unhides it');
    await p.click('#save'); await wait(p, 300);
    await p.click('#back'); await wait(p, 450);

    // --- Filtros persistentes
    await day(p, '2026-12-06');
    await p.click('#seg [data-z="CABA"]'); await p.click('.switch');
    await p.click('#openSheet'); await wait(p, 400); await p.click('.grp[data-g="ferias"]'); await p.keyboard.press('Escape'); await wait(p, 400);
    await load(p);
    ok(await p.$eval('#seg [data-z="CABA"]', e => e.getAttribute('aria-checked')) === 'true'
       && await p.$eval('#gratis', e => e.checked) && await p.$eval('#queTxt', e => e.textContent) === 'Qué hacer · 1', 'filters restored on reload');
    ok(await p.$eval('.day[aria-selected=true]', e => e.dataset.d) === '2026-12-05', 'chosen day not persisted');
    s = await store(p);
    ok(s.filtros && s.filtros.donde === 'CABA' && s.filtros.gratis === true && s.filtros.cats.join() === 'ferias' && s.filtros.sanIsidro === false, 'filtros shape ' + JSON.stringify(s.filtros));
    await p.click('#clear'); await wait(p, 200);
    await load(p);
    ok(await p.$eval('#seg [data-z="todo"]', e => e.getAttribute('aria-checked')) === 'true'
       && !(await p.$eval('#gratis', e => e.checked)) && await p.$eval('#queTxt', e => e.textContent) === 'Qué hacer', 'Limpiar clears saved filters');
    await p.click('#seg [data-z="Zona norte"]'); await p.click('#siRow'); await load(p);
    ok(await p.$eval('#si', e => e.checked) && await p.isVisible('#siRow'), 'Solo San Isidro restored');
    await p.click('#clear'); await wait(p, 200);
    await day(p, '2026-12-05');

    // --- Compartir
    await p.click('a.row[href="#evento-nelken-line"]'); await wait(p, 450);
    const lay = await p.$$eval('#detalle .actions', rows => rows.map(r => [...r.querySelectorAll('.act')].map(a => a.id).join(',')));
    ok(lay[0] === 'ics,maps' && lay[1] === 'save,share', 'actions layout ' + JSON.stringify(lay));
    await p.evaluate(() => { window.__shareMode = 'none'; });
    await p.click('#share'); await wait(p, 300);
    ok(await p.$eval('#toastMsg', e => e.textContent) === 'Link copiado', 'share fallback toast Link copiado');
    ok(await p.evaluate(() => navigator.clipboard.readText()) === BASE + '#evento-nelken-line', 'clipboard has event url');
    await p.evaluate(() => { window.__shareMode = 'ok'; });
    await p.click('#share'); await wait(p, 200);
    const sh = await p.evaluate(() => window.__shared);
    const ev = EVENTS.eventos.find(e => e.id === 'nelken-line');
    ok(sh && sh.url === BASE + '#evento-nelken-line' && sh.title === ev.t && sh.text === ev.res + ' · ' + ev.cuando + ' · ' + ev.lugarCorto, 'navigator.share called with right data');
    await p.evaluate(() => { window.__shareMode = 'abort'; });
    await p.click('#share'); await wait(p, 300);

    // --- .ics
    const icsOf = async () => decodeURIComponent((await p.$eval('#ics', e => e.getAttribute('href'))).split(',').slice(1).join(',')).replace(/\r\n /g, '');
    let ics = await icsOf();
    ok(ics.includes('DTSTART;TZID=America/Argentina/Buenos_Aires:20261205T190000') && ics.includes('DTEND;TZID=America/Argentina/Buenos_Aires:20261205T210000'), 'timed DTSTART/DTEND with TZID');
    ok(ics.includes('BEGIN:VTIMEZONE') && ics.includes('TZOFFSETTO:-0300'), 'VTIMEZONE Buenos Aires');
    ok(/BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:[^\r]+\r\nTRIGGER:-PT2H\r\nEND:VALARM/.test(ics), 'VALARM -PT2H');
    ok(ics.includes('URL:' + BASE + '#evento-nelken-line'), 'URL line');
    await p.goto(BASE + '#evento-lerner-si'); await wait(p, 500);
    ics = await icsOf();
    ok(ics.includes('DTSTART;VALUE=DATE:20261206') && ics.includes('TRIGGER;RELATED=START:-PT15H') && !ics.includes('VTIMEZONE') && !ics.includes('TRIGGER:-PT2H'), 'all-day with -PT15H');
    await p.click('#back'); await wait(p, 450);

    // --- Limpieza de vencidos y "Ya pasaron"
    await p.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('eventos:v1'));
      s.guardados['viejo'] = { ev: { id:'viejo', t:'Muy viejo', ini:'2026-11-20', fin:'2026-11-20', lugarCorto:'X', precio:'gratis', cuando:'20 h', cat:'Música', zona:'CABA' }, guardadoEl:'2026-11-01T00:00:00Z' };
      s.guardados['reciente'] = { ev: { id:'reciente', t:'Hace poco', ini:'2026-12-01', fin:'2026-12-01', lugarCorto:'Y', precio:'gratis', cuando:'20 h', cat:'Música', zona:'CABA' }, guardadoEl:'2026-11-01T00:00:00Z' };
      s.ocultos['oculto-viejo'] = '2026-11-01';
      localStorage.setItem('eventos:v1', JSON.stringify(s));
    });
    await load(p);
    s = await store(p);
    ok(!s.guardados['viejo'] && !s.ocultos['oculto-viejo'] && s.guardados['reciente'], 'cleanup removes > 7 days old');
    await p.click('#tabPlanes'); await wait(p, 350);
    ok(await p.$eval('#planes details.pasaron', e => !e.open && /Ya pasaron/.test(e.textContent) && /Hace poco/.test(e.textContent)), 'Ya pasaron collapsed block');
    ok(await p.$eval('#planesN', e => e.textContent) === '2', 'badge counts upcoming only');
    await p.keyboard.press('Escape'); await wait(p, 300);

    ok(errs.length === 0, 'zero console errors ' + JSON.stringify(errs));
    await c.close();
  }

  // --- localStorage que tira error
  console.log('--- localStorage throws');
  for (const init of [
    `Object.defineProperty(window, 'localStorage', { configurable:true, get(){ throw new DOMException('denied', 'SecurityError'); } });`,
    `Storage.prototype.getItem = function(){ throw new Error('nope'); }; Storage.prototype.setItem = function(){ throw new DOMException('quota', 'QuotaExceededError'); };`
  ]) {
    const { c, p, errs } = await ctx(b, { colorScheme:'light' }, init);
    await load(p);
    await p.click(item('nelken-line') + ' .mark'); await wait(p, 300);
    ok(await p.$eval(item('nelken-line') + ' .mark', e => e.getAttribute('aria-pressed')) === 'true' && await toastOn(p), 'save works without storage');
    await p.click('#seg [data-z="CABA"]'); await wait(p, 200);
    ok(await p.$eval('#seg [data-z="CABA"]', e => e.getAttribute('aria-checked')) === 'true', 'filters work without storage');
    ok(errs.length === 0, 'zero console errors ' + JSON.stringify(errs));
    await c.close();
  }
  await b.close();
  console.log(fails ? fails + ' FAILURES' : 'ALL PASS');
})();
