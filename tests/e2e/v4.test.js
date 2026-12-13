// Barra inferior v4: Agenda, Buscar y Mis planes.
const { chromium } = require('playwright');
const BASE = 'http://localhost:8765/';
let fails = 0;
function ok(c, m){ console.log((c?'PASS ':'FAIL ') + m); if(!c) fails++; }
const wait = (p, ms) => p.waitForTimeout(ms);
const rect = (p, sel) => p.$eval(sel, e => { const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height, top:r.top, bottom:r.bottom}; });
const current = p => p.$$eval('#tabs .tab', els => els.filter(e => e.getAttribute('aria-current') === 'page').map(e => e.dataset.tab).join());
const selDay = p => p.$eval('.day[aria-selected=true]', e => e.dataset.d);
const item = id => `.agenda .item:has(a.row[href="#evento-${id}"])`;

(async () => {
  const b = await chromium.launch();
  for (const opts of [{colorScheme:'light'},{colorScheme:'dark'},{colorScheme:'light', reducedMotion:'reduce'}]) {
    console.log('--- ', JSON.stringify(opts));
    const c = await b.newContext({ viewport:{width:390,height:844}, deviceScaleFactor:1, serviceWorkers:'block', ...opts });
    const p = await c.newPage();
    const errs = [];
    p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
    p.on('pageerror', e => errs.push(String(e)));
    await p.clock.setFixedTime(new Date('2026-12-05T12:00:00-03:00'));
    await p.goto(BASE); await p.waitForSelector('.agenda .row'); await wait(p, 600);

    // --- Estructura
    ok(await p.$eval('#tabs', e => e.tagName === 'NAV' && e.getAttribute('aria-label') === 'Secciones'), 'nav aria-label Secciones');
    const labels = await p.$$eval('#tabs .tab', els => els.map(e => e.querySelector('.tab-txt').textContent));
    ok(labels.join('|') === 'Agenda|Buscar|Mis planes', 'three tabs: ' + labels.join('|'));
    ok(await current(p) === 'agenda', 'Agenda is aria-current');
    ok(await p.$$eval('#tabs .tab', els => els.every(e => e.tagName === 'BUTTON' && e.getBoundingClientRect().height >= 48)), 'tabs are buttons >= 48px tall');
    const bar = await rect(p, '#tabs');
    ok(Math.abs(bar.h - 57) <= 1 && Math.abs(bar.bottom - 844) < 1, 'bar ~56px + hairline at bottom: ' + bar.h);
    const st = await p.$eval('#tabs', e => { const s = getComputedStyle(e); return {bg:s.backgroundColor, sh:s.boxShadow, bt:s.borderTopWidth, body:getComputedStyle(document.body).backgroundColor}; });
    ok(st.bg === st.body && st.sh === 'none' && st.bt === '1px', 'paper bg, no shadow, 1px hairline ' + JSON.stringify(st));
    const tabSt = await p.$$eval('#tabs .tab', els => els.map(e => { const s = getComputedStyle(e); return [s.color, s.fontWeight, s.backgroundColor, s.fontSize]; }));
    const ink = await p.evaluate(() => { const d = document.createElement('div'); d.style.color = 'var(--ink)'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    ok(tabSt[0][0] === ink && tabSt[0][1] === '600' && tabSt[1][0] !== ink && tabSt[1][1] === '500', 'active ink/600, inactive muted/500');
    ok(tabSt.every(t => t[2] === 'rgba(0, 0, 0, 0)' && t[3] === '12px'), 'no fill behind tabs, 12px labels');
    ok(await p.$eval('#headTitle', e => e.querySelectorAll('button').length === 0) && await p.$('#openSearch') === null && await p.$('#openPlanes') === null, 'header has no icon buttons');
    ok(await p.isHidden('#sub'), 'header shows no update date once loaded');

    // --- Última fila y pie no quedan tapados
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await wait(p, 200);
    const rows = await p.$$('.agenda .row');
    const lastRow = await rows[rows.length - 1].boundingBox();
    const foot = await rect(p, '#foot');
    const barTop = (await rect(p, '#tabs')).top;
    ok(lastRow.y + lastRow.height <= barTop && foot.bottom <= barTop, 'last row and footer above bar ' + [lastRow.y + lastRow.height, foot.bottom, barTop]);

    // --- Agenda activa: tocar de nuevo sube arriba
    await p.click('#tabAgenda'); await wait(p, 900);
    ok(await p.evaluate(() => window.scrollY) === 0, 'tapping active Agenda scrolls to top');

    // --- Buscar: foco en el input; Cancelar y Esc vuelven a Agenda con el mismo día y filtros
    await p.click('.day[data-d="2026-12-06"]'); await wait(p, 450);
    await p.click('#seg [data-z="CABA"]'); await wait(p, 200);
    await p.click('#tabBuscar'); await wait(p, 60);
    // También con movimiento reducido: solo opacidad.
    const anim = await p.$eval('#lista', e => e.getAnimations().map(a => a.effect.getKeyframes().map(k => [k.opacity, k.transform || ''])));
    ok(anim.length === 1 && +anim[0][0][0] === 0 && +anim[0][1][0] === 1 && anim[0].every(k => !k[1]), 'tab switch: opacity only ' + JSON.stringify(anim));
    await wait(p, 200);
    ok(await p.evaluate(() => document.activeElement && document.activeElement.id) === 'q', 'Buscar focuses search input');
    ok(await current(p) === 'buscar' && await p.isHidden('#headTitle'), 'Buscar is aria-current, search bar replaces header');
    await p.fill('#q', 'feria'); await wait(p, 200);
    ok((await p.$$('.res-day')).length > 0, 'search shows results');
    await p.click('#closeSearch'); await wait(p, 250);
    ok(await current(p) === 'agenda' && await p.isVisible('#headTitle') && await p.$eval('#q', e => e.value) === '', 'Cancelar returns to Agenda');
    ok(await selDay(p) === '2026-12-06' && await p.$eval('#seg [data-z="CABA"]', e => e.getAttribute('aria-checked')) === 'true', 'same day and filters after Cancelar');
    await p.click('#tabBuscar'); await wait(p, 200);
    await p.keyboard.type('tigre'); await p.keyboard.press('Escape'); await wait(p, 250);
    ok(await current(p) === 'agenda' && await p.isVisible('#strip') && await selDay(p) === '2026-12-06', 'Esc returns to Agenda with same day');
    // Tocar Agenda con la búsqueda abierta también vuelve
    await p.click('#tabBuscar'); await wait(p, 200);
    await p.click('#tabAgenda'); await wait(p, 250);
    ok(await current(p) === 'agenda' && await p.isVisible('#headTitle'), 'Agenda tab closes search');

    // --- Mis planes: contador y vista
    ok(await p.$eval('#planesN', e => e.hidden), 'no count when nothing saved');
    await p.click('#seg [data-z="todo"]'); await wait(p, 200);
    await p.click('.day[data-d="2026-12-05"]'); await wait(p, 450);
    await p.click(item('nelken-line') + ' .mark'); await wait(p, 300);
    ok(await p.$eval('#tabPlanes #planesN', e => !e.hidden && e.textContent) === '1', 'count lives in Mis planes tab');
    ok(await p.$eval('#tabPlanes', e => e.getAttribute('aria-label')) === 'Mis planes, 1 guardado', 'tab aria-label with count');
    ok(await p.$eval('#planesN', e => getComputedStyle(e).animationName === 'none' && e.getAnimations().length === 0), 'count does not animate');

    // --- Aviso por encima de la barra
    ok(await p.$eval('#toast', e => !e.hidden && e.classList.contains('show')), 'toast visible');
    await wait(p, 250);
    const t = await rect(p, '#toast'), bt = (await rect(p, '#tabs')).top;
    ok(t.bottom <= bt - 8 && t.h > 0, 'toast above bar ' + t.bottom + ' <= ' + bt);
    const zT = await p.evaluate(() => [getComputedStyle(document.getElementById('toast')).zIndex, getComputedStyle(document.getElementById('tabs')).zIndex].map(Number));
    ok(zT[0] > zT[1], 'toast z-index above bar ' + zT);
    await wait(p, 2700);

    await p.click('#tabPlanes'); await wait(p, 350);
    ok(await p.isVisible('#planes') && await p.isHidden('#lista') && await current(p) === 'planes', 'Mis planes tab opens view');
    ok((await p.$$('#planes .row')).length === 1, 'Mis planes lists the saved one');
    await p.click('#tabBuscar'); await wait(p, 250);
    ok(await p.isVisible('#lista') && await current(p) === 'buscar' && await p.evaluate(() => document.activeElement.id) === 'q', 'Buscar from Mis planes opens search');
    await p.click('#tabPlanes'); await wait(p, 300);
    await p.click('#tabAgenda'); await wait(p, 300);
    ok(await p.isVisible('#lista') && await current(p) === 'agenda' && await p.isVisible('#headTitle') && await selDay(p) === '2026-12-05', 'Agenda from Mis planes keeps day');

    // --- Detalle: la barra se oculta y vuelve
    await p.click('.agenda .row >> nth=1'); await wait(p, 500);
    ok(await p.isVisible('#detalle') && await p.isHidden('#tabs'), 'bar hidden in detail');
    await p.click('#share').catch(() => {}); await wait(p, 300);
    if (await p.$eval('#toast', e => !e.hidden)) {
      const td = await rect(p, '#toast');
      ok(844 - td.bottom <= 20, 'toast drops to bottom edge in detail ' + td.bottom);
    }
    await p.click('#back'); await wait(p, 500);
    ok(await p.isVisible('#lista') && await p.isVisible('#tabs') && await current(p) === 'agenda', 'bar back after detail');
    await p.click('#tabPlanes'); await wait(p, 300);
    await p.click('#planes a.row'); await wait(p, 500);
    ok(await p.isHidden('#tabs'), 'bar hidden in detail from Mis planes');
    await p.click('#back'); await wait(p, 500);
    ok(await p.isVisible('#planes') && await p.isVisible('#tabs') && await current(p) === 'planes', 'back to Mis planes with bar');
    await p.click('#tabAgenda'); await wait(p, 300);

    // --- Hoja "Qué hacer" por encima de la barra
    await p.click('#openSheet'); await wait(p, 450);
    const hit = await p.evaluate(() => { const r = document.getElementById('tabs').getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return el && !!el.closest('#sheetWrap'); });
    ok(hit, 'sheet/backdrop covers the bar');
    const hitSide = await p.evaluate(() => { const r = document.getElementById('tabs').getBoundingClientRect();
      const el = document.elementFromPoint(r.left + 4, r.top + 8); return el && !!el.closest('#sheetWrap'); });
    ok(hitSide, 'bar not clickable under sheet');
    const sh = await rect(p, '#sheet');
    ok(Math.abs(sh.bottom - 844) < 1, 'sheet reaches bottom edge over the bar');
    await p.keyboard.press('Escape'); await wait(p, 400);

    // --- Teclado
    await p.focus('#tabBuscar'); await p.keyboard.press('Enter'); await wait(p, 250);
    ok(await current(p) === 'buscar' && await p.evaluate(() => document.activeElement.id) === 'q', 'Enter on Buscar tab opens search');
    await p.keyboard.press('Escape'); await wait(p, 250);
    ok(await p.evaluate(() => document.activeElement.id) === 'tabBuscar', 'focus returns to Buscar tab after Esc');
    await p.keyboard.press('Tab'); await p.keyboard.press('Space'); await wait(p, 350);
    ok(await current(p) === 'planes', 'Tab + Space reaches and opens Mis planes');
    await p.keyboard.press('Escape'); await wait(p, 350);
    ok(await current(p) === 'agenda' && await p.isVisible('#lista'), 'Esc closes Mis planes back to Agenda');

    ok(errs.length === 0, 'zero console errors ' + JSON.stringify(errs));
    await c.close();
  }

  // --- Pantalla ancha: la barra queda abajo, el contenido centrado en 640
  const c = await b.newContext({ viewport:{width:1024,height:800}, serviceWorkers:'block' });
  const p = await c.newPage();
  await p.clock.setFixedTime(new Date('2026-12-05T12:00:00-03:00'));
  await p.goto(BASE); await p.waitForSelector('.row');
  const bar = await rect(p, '#tabs'), inner = await rect(p, '#tabs .tabs-in');
  ok(bar.w === 1024 && Math.abs(bar.bottom - 800) < 1, 'wide: bar full width at bottom');
  ok(inner.w === 640 && Math.abs(inner.x - 192) < 1, 'wide: bar content centered in 640 column ' + [inner.x, inner.w]);
  await c.close();
  await b.close();
  console.log(fails ? fails + ' FAILURES' : 'ALL PASS');
})();
