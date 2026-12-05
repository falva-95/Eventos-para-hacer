const { chromium } = require('playwright');
const EVENTS = JSON.parse(require('fs').readFileSync(__dirname + '/site/events.json', 'utf8'));
const largo = e => (new Date(e.fin) - new Date(e.ini)) / 864e5 + 1 >= 7;
const CATS_FA = ['Feria','Gastronomía','Arte y libros','Libros','Libros y música','Muestras','Cine','Casa museo','Museo y paseo'];
const catDe = h => (EVENTS.eventos.find(e => '#evento-' + e.id === h) || {}).cat;
// primer día (después del 5) sin planes cortos gratis en CABA, para probar el estado vacío
const DIA_VACIO = (() => { for (let t = Date.parse('2026-12-06'); t <= Date.parse('2027-01-04'); t += 864e5) { const d = new Date(t).toISOString().slice(0,10); if (!EVENTS.eventos.some(e => e.ini <= d && d <= e.fin && !largo(e) && e.zona === 'CABA' && e.precio === 'gratis')) return d; } })();
let fails = 0;
function ok(c, m){ console.log((c?'PASS ':'FAIL ') + m); if(!c) fails++; }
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
    await p.goto('http://localhost:8765/');
    await p.waitForSelector('.agenda .row');
    await p.waitForTimeout(600);
    const days = await p.$$eval('.day', els => els.map(e => e.dataset.d));
    ok(days[0]==='2026-12-05' && days[days.length-1]==='2027-01-04' && days.length===31, 'strip Dec 5 -> Jan 4 ('+days.length+')');
    ok(await p.$eval('.day[aria-selected=true]', e=>e.dataset.d) === '2026-12-05', 'today selected');
    const selX = () => p.$eval('#sel', e => e.style.transform);
    const x0 = await selX();
    const title0 = await p.$eval('.day-head h2', e=>e.textContent);
    ok(/Sábado 5 de diciembre/.test(title0), 'title '+title0);
    ok(await p.$eval('.day-head .rel', e=>e.textContent)==='Hoy', 'Hoy label');
    // long-running only in abiertos
    const agendaIds = await p.$$eval('.agenda .row', els=>els.map(e=>decodeURIComponent(e.getAttribute('href'))));
    const abIds = await p.$$eval('.abiertos .row-c', els=>els.map(e=>decodeURIComponent(e.getAttribute('href'))));
    ok(!agendaIds.some(h=>/villa-ocampo|feria-plaza-mitre|talleres-si/.test(h)), 'long events not in agenda');
    ok(['villa-ocampo','feria-plaza-mitre','talleres-si'].every(id=>abIds.includes('#evento-'+id)), 'long events in abiertos: '+abIds.length);
    // hours sorted
    const horas = await p.$$eval('.agenda .row .hora', els=>els.map(e=>e.textContent));
    ok(horas.length > 0 && horas.join(',')===[...horas].sort((a,b)=>(a==='—')-(b==='—')|| (+a.split(':')[0]*60+ +a.split(':')[1])-(+b.split(':')[0]*60+ +b.split(':')[1])).join(','), 'hours sorted '+horas.join(' '));
    // details toggle
    await p.click('.abiertos summary'); await p.waitForTimeout(250);
    ok(await p.$eval('.abiertos', e=>e.open), 'abiertos opens');
    // tap another day
    await p.click('.day[data-d="2026-12-06"]'); await p.waitForTimeout(450);
    ok(/Domingo 6 de diciembre/.test(await p.$eval('.day-head h2', e=>e.textContent)), 'day change -> Domingo 6');
    ok(await p.$eval('.day-head .rel', e=>e.textContent)==='Mañana', 'Mañana label');
    ok((await selX()) !== x0, 'indicator moved '+x0+' -> '+await selX());
    const ag6 = await p.$$eval('.agenda .row', els=>els.length);
    ok(ag6 > 0, 'Dec 6 agenda rows '+ag6);
    // Dec 8 feriado
    await p.click('.day[data-d="2026-12-08"]'); await p.waitForTimeout(450);
    ok(/Feriado/.test(await p.$eval('.day-head .rel', e=>e.textContent)), 'Feriado label Dec 8');
    // Finde
    await p.click('#finde'); await p.waitForTimeout(450);
    ok(await p.$eval('.day[aria-selected=true]', e=>e.dataset.d)==='2026-12-05', 'Finde -> Sat 5');
    // Dónde
    const nAll = await p.$$eval('.agenda .row', els=>els.length);
    await p.click('#seg [data-z="CABA"]'); await p.waitForTimeout(200);
    const rowsCABA = await p.$$eval('.agenda .row .m span:first-child', els=>els.map(e=>e.textContent));
    ok(rowsCABA.length>0 && rowsCABA.length < nAll && !rowsCABA.some(t=>/Nordelta|Tigre|Vicente/.test(t)), 'CABA filter '+rowsCABA.length+'/'+nAll);
    ok(await p.isHidden('#siRow'), 'SI row hidden for CABA');
    await p.click('#seg [data-z="Zona norte"]'); await p.waitForTimeout(200);
    ok(await p.isVisible('#siRow'), 'SI row visible for Zona norte');
    await p.click('#siRow'); await p.waitForTimeout(200);
    const si = await p.$eval('.day-view', e=>e.textContent);
    ok(await p.$eval('#si', e=>e.checked), 'solo San Isidro on');
    // dots differ
    const dotsZN = await p.$$eval('.day.has', els=>els.map(e=>e.dataset.d).join());
    await p.click('#seg [data-z="todo"]'); await p.waitForTimeout(200);
    const dotsAll = await p.$$eval('.day.has', els=>els.map(e=>e.dataset.d).join());
    ok(dotsZN !== dotsAll, 'dots update with Dónde');
    // gratis
    await p.click('.switch'); await p.waitForTimeout(200);
    ok(await p.$eval('#gratis', e=>e.checked), 'gratis on');
    const dotsG = await p.$$eval('.day.has', els=>els.map(e=>e.dataset.d).join());
    ok(dotsG !== dotsAll, 'dots update with gratis');
    await p.click('.day[data-d="2026-12-06"]'); await p.waitForTimeout(450);
    const prices = await p.$$eval('.agenda .row .m', els=>els.map(e=>e.textContent));
    ok(prices.every(t=>/Gratis/.test(t)), 'only gratis rows ('+prices.length+')');
    ok(await p.isVisible('#clear'), 'Limpiar visible');
    await p.click('#clear'); await p.waitForTimeout(200);
    ok(!(await p.$eval('#gratis', e=>e.checked)) && await p.isHidden('#clear'), 'Limpiar resets');
    // sheet
    await p.click('#openSheet'); await p.waitForTimeout(450);
    ok(await p.$eval('#sheetWrap', e=>!e.hidden && e.classList.contains('open')), 'sheet open');
    await p.click('.grp[data-g="ferias"]'); await p.click('.grp[data-g="arte"]'); await p.waitForTimeout(100);
    ok(await p.$eval('#queTxt', e=>e.textContent)==='Qué hacer · 2', 'count on button: '+await p.$eval('#queTxt', e=>e.textContent));
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    ok(await p.$eval('#sheetWrap', e=>e.hidden), 'sheet closes on Esc');
    const cats6 = await p.$$eval('.agenda .row', els=>els.map(e=>decodeURIComponent(e.getAttribute('href'))));
    ok(cats6.length>0 && cats6.every(h=>CATS_FA.includes(catDe(h))), 'category groups filter: '+cats6.join(' '));
    // drag to close
    await p.click('#openSheet'); await p.waitForTimeout(450);
    const g = await p.$eval('#grip', e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});
    await p.mouse.move(g.x,g.y); await p.mouse.down(); await p.mouse.move(g.x,g.y+60,{steps:3}); await p.mouse.move(g.x,g.y+140,{steps:3}); await p.mouse.up();
    await p.waitForTimeout(400);
    ok(await p.$eval('#sheetWrap', e=>e.hidden), 'sheet closes by drag');
    await p.click('#openSheet'); await p.waitForTimeout(450);
    await p.click('#backdrop', {position:{x:50,y:50}}); await p.waitForTimeout(400);
    ok(await p.$eval('#sheetWrap', e=>e.hidden), 'sheet closes on backdrop');
    await p.click('#clear'); await p.waitForTimeout(200);
    // empty state: Zona norte + gratis on Dec 9?
    await p.click('#seg [data-z="CABA"]'); await p.click('.switch');
    await p.click('.day[data-d="'+DIA_VACIO+'"]'); await p.waitForTimeout(450);
    const emp = await p.$('.empty [data-next]');
    ok(!!emp, 'empty state shown on '+DIA_VACIO+' CABA+gratis');
    if (emp) { await emp.click(); await p.waitForTimeout(450);
      const d = await p.$eval('.day[aria-selected=true]', e=>e.dataset.d);
      ok(d > DIA_VACIO && (await p.$$('.agenda .row')).length>0, 'empty button -> next day with plans '+d); }
    await p.click('#clear'); await p.waitForTimeout(200);
    // search
    await p.click('.day[data-d="2026-12-05"]'); await p.waitForTimeout(450);
    await p.click('#tabBuscar');
    ok(await p.isVisible('#q') && await p.isHidden('#headTitle'), 'search bar replaces header');
    await p.fill('#q', 'concierto'); await p.waitForTimeout(200);
    const groups = await p.$$eval('.res-day', els=>els.map(e=>e.textContent));
    ok(groups.length > 2 && await p.isHidden('#strip'), 'search groups by date: '+groups.length);
    // detail from search, prev/next across results
    await p.click('.agenda .row >> nth=0'); await p.waitForTimeout(500);
    ok(await p.isVisible('#detalle') && await p.$eval('#prev', e=>e.disabled), 'detail from search, prev disabled');
    const t1 = await p.$eval('#detalle h1', e=>e.textContent);
    await p.click('#next'); await p.waitForTimeout(500);
    ok(await p.$eval('#detalle h1', e=>e.textContent) !== t1, 'next in search results');
    await p.click('#back'); await p.waitForTimeout(500);
    ok(await p.isVisible('#lista') && await p.$eval('#q', e=>e.value)==='concierto', 'back to search results');
    await p.click('#closeSearch'); await p.waitForTimeout(200);
    ok(await p.isVisible('#strip') && await p.isVisible('#headTitle') && (await p.$$('.day-head')).length===1, 'cancel returns to day view');
    await p.click('#tabBuscar'); await p.fill('#q', 'tigre'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok(await p.isVisible('#headTitle'), 'Esc closes search');
    // detail from day
    await p.click('.agenda .row >> nth=2'); await p.waitForTimeout(500);
    ok(/#evento-/.test(p.url()), 'hash routing '+p.url().split('#')[1]);
    const ics = await p.$eval('#ics', e=>e.getAttribute('href'));
    ok(ics.startsWith('data:text/calendar') && decodeURIComponent(ics).includes('BEGIN:VEVENT'), '.ics link present');
    ok(!!(await p.$('#maps')), 'maps link present');
    ok(/·/.test(await p.$eval('.det-meta', e=>e.textContent)), 'meta line');
    const pos = await p.$eval('.nav .pos', e=>e.textContent);
    await p.click('#prev'); await p.waitForTimeout(500);
    ok(await p.$eval('.nav .pos', e=>e.textContent) !== pos, 'prev works '+pos);
    await p.click('#next'); await p.waitForTimeout(500);
    ok(await p.$eval('.nav .pos', e=>e.textContent) === pos, 'next works');
    await p.click('#back'); await p.waitForTimeout(500);
    ok(await p.isVisible('#lista') && !/#evento/.test(p.url()), 'back to list');
    // direct deep link
    await p.goto('http://localhost:8765/#evento-villa-ocampo'); await p.waitForTimeout(500);
    ok(await p.$eval('#detalle h1', e=>e.textContent)==='Villa Ocampo' || await p.isVisible('#detalle'), 'deep link detail');
    await p.click('#back'); await p.waitForTimeout(500);
    ok(await p.isVisible('#lista'), 'back from deep link');
    ok(errs.length===0, 'zero console errors '+JSON.stringify(errs));
    await c.close();
  }
  // wide
  const c = await b.newContext({ viewport:{width:1024,height:800}, serviceWorkers:'block' });
  const p = await c.newPage();
  await p.clock.setFixedTime(new Date('2026-12-05T12:00:00-03:00'));
  await p.goto('http://localhost:8765/'); await p.waitForSelector('.row');
  const box = await p.$eval('#app', e=>{const r=e.getBoundingClientRect(); return [r.x, r.width];});
  ok(box[1]===640 && Math.abs(box[0]-192)<1, '1024 centered 640: '+box);
  // SW registration
  const c2 = await b.newContext(); const p2 = await c2.newPage();
  await p2.goto('http://localhost:8765/'); await p2.waitForTimeout(1500);
  ok(await p2.evaluate(()=>navigator.serviceWorker.getRegistrations().then(r=>r.length))>0, 'service worker registered');
  await b.close();
  console.log(fails ? fails+' FAILURES' : 'ALL PASS');
})();
