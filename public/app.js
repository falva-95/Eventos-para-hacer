/* Eventos: lista de los próximos 30 días + ficha de detalle con hash routing (#evento-<id>).
   Todo dato de events.json se escapa con esc() antes de entrar a innerHTML. */
(function(){
'use strict';

var DATA = null;        // events.json completo
var EVENTOS = [];       // eventos vigentes (fin >= hoy), ordenados por día de agrupación
var VISIBLES = [];      // EVENTOS con filtro y búsqueda aplicados
var filtro = 'todos';
var query = '';
var listScroll = 0;
var desdeLista = false; // si llegamos al detalle tocando una tarjeta, "volver" usa history.back()

var $ = function(id){ return document.getElementById(id); };
var elLista = $('lista'), elDet = $('detalle'), elResults = $('results'), elCount = $('count'),
    elSub = $('sub'), elFoot = $('foot'), elBanners = $('banners'), elQ = $('q');

/* ---------- utilidades ---------- */
function esc(v){
  return String(v == null ? '' : v)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function safeUrl(u){
  var s = String(u || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}
function D(s){ var p = String(s).split('-'); return new Date(+p[0], +p[1]-1, +p[2]); }
function iso(d){
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function hoy(){ var d = new Date(); d.setHours(0,0,0,0); return d; }
function addDays(d, n){ var x = new Date(d); x.setDate(x.getDate()+n); return x; }
function fmt(s, opts){ return D(s).toLocaleDateString('es-AR', opts); }
function fmtDia(s){ return fmt(s, {weekday:'long', day:'numeric', month:'long'}); }
function fmtCorta(s){ return fmt(s, {day:'numeric', month:'long'}); }
function fmtLarga(s){ return fmt(s, {day:'numeric', month:'long', year:'numeric'}); }
function norm(s){
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}

/* ---------- estado de cada evento ---------- */
/* Multi-día que ya arrancó (hoy incluido) y todavía no terminó. */
function enCurso(e){ var h = hoy(); return e.ini !== e.fin && D(e.ini) <= h && h <= D(e.fin); }
function diaGrupo(e){ var h = iso(hoy()); return e.ini < h ? h : e.ini; }

/* Fin de semana: el actual si hoy es sábado o domingo, si no el próximo. */
function finde(){
  var h = hoy(), dow = h.getDay(), sab;
  if(dow === 6) sab = h;
  else if(dow === 0) sab = addDays(h, -1);
  else sab = addDays(h, 6 - dow);
  return [iso(sab), iso(addDays(sab, 1))];
}

var PCLS = {gratis:'p-gratis', confirmar:'p-confirmar', pago:'p-pago'};
var PTXT = {gratis:'Gratis', confirmar:'Precio sin confirmar', pago:'Paga'};
function pill(e){
  return '<span class="pill ' + (PCLS[e.precio] || 'p-confirmar') + '">' + esc(e.pill || PTXT[e.precio] || 'Precio sin confirmar') + '</span>';
}
function estadoPill(e){ return enCurso(e) ? '<span class="pill now"><span class="live" aria-hidden="true"></span>En curso</span>' : ''; }
/* Hoja de calendario: número del día y mes abreviado, la firma visual de la app. */
function hoja(s){
  var d = D(s), mes = d.toLocaleDateString('es-AR', {month:'short'}).replace('.', '');
  return '<span class="hoja" aria-hidden="true"><b>' + d.getDate() + '</b><i>' + esc(mes) + '</i></span>';
}
function rotuloDia(s){
  var h = iso(hoy()), m = iso(addDays(hoy(), 1));
  var dia = fmt(s, {weekday:'long'});
  var extra = s === h ? 'Hoy' : s === m ? 'Mañana' : '';
  return '<h2><span class="sr-only">' + esc(fmtDia(s)) + '</span><span aria-hidden="true">' + esc(dia) + '</span></h2>' +
    (extra ? '<span class="cuando-rel">' + extra + '</span>' : '');
}
var ICO = {
  izq: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  der: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>'
};

function pasa(e){
  if(filtro === 'gratis' && e.precio !== 'gratis') return false;
  if(filtro === 'sanisidro' && e.muni !== 'San Isidro') return false;
  if((filtro === 'CABA' || filtro === 'Zona norte') && e.zona !== filtro) return false;
  if(filtro === 'finde'){
    var f = finde();
    if(!(e.ini <= f[1] && e.fin >= f[0])) return false;
  }
  if(query){
    var hay = norm([e.t, e.res, e.lugarCorto, e.cat].join(' '));
    var words = norm(query).split(/\s+/).filter(Boolean);
    for(var i = 0; i < words.length; i++) if(hay.indexOf(words[i]) < 0) return false;
  }
  return true;
}

/* ---------- avisos ---------- */
function banners(){
  if(!DATA){ elBanners.innerHTML = ''; return; }
  var h = '';
  if(navigator.onLine === false){
    h += '<p class="banner off" role="status">Sin conexión. Mostrás los datos del ' + esc(fmtCorta(DATA.actualizado)) + '.</p>';
  }
  var dias = Math.round((hoy() - D(DATA.actualizado)) / 864e5);
  if(dias > 20){
    h += '<p class="banner" role="status">Estos datos tienen más de 20 días. Se actualizan solos cada 15 días.</p>';
  }
  elBanners.innerHTML = h;
}

/* ---------- lista ---------- */
function renderLista(){
  VISIBLES = EVENTOS.filter(pasa);
  var n = VISIBLES.length;
  elCount.textContent = n === 1 ? '1 evento' : n + ' eventos';

  var h = '';
  if(!n){
    h += '<div class="empty"><p>' + (query
      ? 'No encontramos eventos para «' + esc(query) + '». Probá con otra palabra o sacá el filtro.'
      : 'No hay eventos con este filtro. Probá con otro o mirá todos.') + '</p>' +
      '<button type="button" class="btn-plain" data-reset>Ver todos los eventos</button></div>';
  }
  var last = '';
  VISIBLES.forEach(function(e, idx){
    var g = diaGrupo(e);
    if(g !== last){
      last = g;
      h += '<div class="day">' + hoja(g) + rotuloDia(g) + '</div><div class="list">';
    }
    h += '<a class="ev" href="#evento-' + encodeURIComponent(e.id) + '" data-go>' +
      '<div class="t">' + esc(e.t) + '</div>' +
      '<div class="r">' + esc(e.res) + '</div>' +
      '<div class="m">' + esc(e.cuando) + '</div><div class="m">' + esc(e.lugarCorto) + '</div>' +
      '<div class="row">' + pill(e) + '<span class="tag">' + esc(e.zona) + ' · ' + esc(e.cat) + '</span>' + estadoPill(e) + '</div></a>';
    var nxt = VISIBLES[idx+1];
    if(!nxt || diaGrupo(nxt) !== g) h += '</div>';
  });
  elResults.innerHTML = h;

  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function(c){
    c.setAttribute('aria-pressed', String(c.dataset.f === filtro));
  });
}

function renderHeader(){
  elSub.textContent = (DATA.zonas || 'CABA y zona norte') + ', del ' + fmtCorta(DATA.desde) + ' al ' + fmtCorta(DATA.hasta) + '.';
  elFoot.innerHTML = '<p>Actualizado el ' + esc(fmtLarga(DATA.actualizado)) + '.</p>' +
    (DATA.nota ? '<p>' + esc(DATA.nota) + '</p>' : '');
}

/* ---------- .ics ---------- */
function icsText(s){
  return String(s || '').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');
}
function fold(line){
  // RFC 5545: líneas de hasta 75 octetos; continuación con un espacio.
  var enc = new TextEncoder(), out = [], cur = '', len = 0;
  for(var ch of line){
    var b = enc.encode(ch).length;
    if(len + b > (out.length ? 74 : 75)){ out.push(cur); cur = ''; len = 0; }
    cur += ch; len += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}
function icsHref(e){
  var stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
  var lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Eventos//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + icsText(e.id) + '-' + e.ini.replace(/-/g,'') + '@eventos',
    'DTSTAMP:' + stamp,
    'DTSTART;VALUE=DATE:' + e.ini.replace(/-/g,''),
    'DTEND;VALUE=DATE:' + iso(addDays(D(e.fin), 1)).replace(/-/g,''),
    'SUMMARY:' + icsText(e.t),
    'LOCATION:' + icsText(e.dir),
    'DESCRIPTION:' + icsText((e.res || '') + '\n' + (e.cuando || '')),
    'END:VEVENT', 'END:VCALENDAR'
  ];
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(lines.map(fold).join('\r\n') + '\r\n');
}
function mapsHref(e){
  var dir = String(e.dir || '').trim();
  if(!dir || dir === 'No figura') return '';
  // Si "dir" no es una dirección (p. ej. "Ver cada fecha"), se busca por el lugar.
  var q = /^(ver |el listado)/i.test(dir) ? e.lugar : dir;
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
}

/* ---------- detalle ---------- */
function navList(e){ return VISIBLES.indexOf(e) > -1 ? VISIBLES : EVENTOS; }

function renderDetalle(e){
  var list = navList(e), idx = list.indexOf(e);
  var h = '<button type="button" class="back" id="back">' + ICO.izq + 'Todos los eventos</button>';
  h += '<span class="tag">' + esc(e.zona) + ' · ' + esc(e.cat) + '</span><h1>' + esc(e.t) + '</h1>';
  h += '<div class="pills">' + pill(e) + estadoPill(e) + '</div>';

  var maps = mapsHref(e);
  h += '<div class="actions">' +
    '<a class="act act-main" href="' + esc(icsHref(e)) + '" download="' + esc(e.id) + '.ics" id="ics">Agregar al calendario</a>' +
    (maps ? '<a class="act act-alt" href="' + esc(maps) + '" target="_blank" rel="noopener noreferrer" id="maps">Cómo llegar</a>' : '') +
    '</div>';

  h += '<dl class="facts">' +
    '<div class="fact"><dt>Cuándo</dt><dd>' + esc(e.cuando) + '</dd></div>' +
    '<div class="fact"><dt>Dónde</dt><dd>' + esc(e.lugar) + '</dd></div>' +
    '<div class="fact"><dt>Dirección</dt><dd>' + esc(e.dir) + '</dd></div>' +
    '<div class="fact"><dt>Precio</dt><dd>' + esc(e.precioTxt) + '</dd></div></dl>';
  h += '<h3>De qué se trata</h3><p>' + esc(e.desc) + '</p>';
  var prog = Array.isArray(e.prog) ? e.prog : [];
  if(prog.length){
    h += '<h3>Programa</h3><ul class="prog">' + prog.map(function(x){
      return '<li><b>' + esc(x && x[0]) + '</b>' + esc(x && x[1]) + '</li>';
    }).join('') + '</ul>';
  }
  if(e.nota) h += '<div class="note"><b>Para confirmar:</b> ' + esc(e.nota) + '</div>';
  var fuentes = Array.isArray(e.fuentes) ? e.fuentes : [];
  if(fuentes.length){
    h += '<h3>Fuentes</h3><ul class="srcs">' + fuentes.map(function(s){
      var u = safeUrl(s && s[0]), name = esc((s && s[1]) || u);
      return '<li>' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + name + '</a>' : name) + '</li>';
    }).join('') + '</ul>';
  }
  h += '<div class="nav"><button type="button" id="prev"' + (idx <= 0 ? ' disabled' : '') + '>' + ICO.izq + 'Anterior</button>' +
    '<button type="button" id="next"' + (idx >= list.length-1 ? ' disabled' : '') + '>Siguiente' + ICO.der + '</button></div>';
  elDet.innerHTML = h;
  document.title = e.t + ' · Eventos';
}

/* ---------- router ---------- */
function actual(){
  var m = location.hash.match(/^#evento-(.+)$/);
  if(!m) return null;
  var id = decodeURIComponent(m[1]);
  return EVENTOS.filter(function(x){ return x.id === id; })[0] || null;
}
function render(){
  if(!DATA) return;
  var e = actual();
  if(e){
    renderDetalle(e);
    elLista.hidden = true; elDet.hidden = false;
    window.scrollTo(0, 0);
  } else {
    desdeLista = false;
    document.title = 'Eventos';
    elDet.hidden = true; elLista.hidden = false;
    window.scrollTo(0, listScroll);
  }
}
function go(id){ location.hash = 'evento-' + encodeURIComponent(id); }
function volver(){
  if(desdeLista){ history.back(); return; }
  history.pushState(null, '', location.pathname + location.search);
  render();
}

/* ---------- eventos de UI ---------- */
document.querySelector('.filters').addEventListener('click', function(ev){
  var c = ev.target.closest('.chip'); if(!c) return;
  filtro = c.dataset.f; renderLista();
});
elQ.addEventListener('input', function(){ query = elQ.value.trim(); renderLista(); });
elResults.addEventListener('click', function(ev){
  if(ev.target.closest('[data-reset]')){
    filtro = 'todos'; query = ''; elQ.value = ''; renderLista(); return;
  }
  if(ev.target.closest('[data-go]')){ listScroll = window.scrollY; desdeLista = true; }
});
elDet.addEventListener('click', function(ev){
  var t = ev.target.closest('button'); if(!t) return;
  if(t.id === 'back'){ volver(); return; }
  var e = actual(); if(!e) return;
  var list = navList(e), i = list.indexOf(e);
  if(t.id === 'prev' && i > 0){ history.replaceState(null, '', '#evento-' + encodeURIComponent(list[i-1].id)); render(); }
  if(t.id === 'next' && i < list.length-1){ history.replaceState(null, '', '#evento-' + encodeURIComponent(list[i+1].id)); render(); }
});
window.addEventListener('hashchange', render);
window.addEventListener('online', banners);
window.addEventListener('offline', banners);

/* ---------- carga ---------- */
function cargar(){
  elSub.textContent = 'Cargando eventos…';
  elResults.innerHTML = '';
  fetch('./events.json', {cache: 'no-cache'})
    .then(function(r){ if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function(d){
      DATA = d;
      var h = iso(hoy());
      EVENTOS = (Array.isArray(d.eventos) ? d.eventos : [])
        .filter(function(e){ return e && e.id && e.ini && e.fin && e.fin >= h; })
        .sort(function(a, b){
          var ga = diaGrupo(a), gb = diaGrupo(b);
          return ga < gb ? -1 : ga > gb ? 1 : (a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : 0);
        });
      renderHeader(); banners(); renderLista(); render();
    })
    .catch(function(){
      elSub.textContent = 'CABA y zona norte.';
      elCount.textContent = '';
      elResults.innerHTML = '<div class="empty"><p>No pudimos cargar los eventos. Revisá tu conexión y volvé a intentar.</p>' +
        '<button type="button" class="btn-plain" id="retry">Volver a intentar</button></div>';
      $('retry').addEventListener('click', cargar);
    });
}
cargar();

if('serviceWorker' in navigator){
  window.addEventListener('load', function(){
    navigator.serviceWorker.register('./sw.js').catch(function(){});
  });
}
})();
