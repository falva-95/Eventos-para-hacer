/* Eventos: cartelera por día. Tira de fechas, agenda del día ordenada por hora, filtros,
   búsqueda y ficha de detalle con hash routing (#evento-<id>).
   Todo dato de events.json se escapa con esc() antes de entrar a innerHTML. */
(function(){
'use strict';

var DATA = null;        // events.json completo
var EVENTOS = [];       // eventos vigentes (fin >= hoy)
var DIAS = [];          // días de la tira, en ISO
var NAV = [];           // lista que recorren anterior/siguiente
var dia = '';           // día elegido
var zona = 'todo';      // 'todo' | 'CABA' | 'Zona norte'
var soloSI = false;     // dentro de Zona norte, solo San Isidro
var gratis = false;
var cats = {};          // grupos de categoría elegidos (clave -> true)
var query = '';
var listScroll = 0;
var desdeLista = false; // si llegamos al detalle tocando una fila, "volver" usa history.back()
var primeraVez = true;  // la entrada escalonada de filas solo corre una vez
var swapToken = 0;
var vista = 'lista';    // 'lista' | 'planes': qué se muestra cuando no hay detalle abierto
var planesScroll = 0;
var EN_DATOS = {};      // ids presentes en events.json (vigentes o no)

var $ = function(id){ return document.getElementById(id); };
var elPlanes = $('planes'), elPlanesList = $('planesList');
var elLista = $('lista'), elDet = $('detalle'), elResults = $('results'), elSub = $('sub'),
    elFoot = $('foot'), elBanners = $('banners'), elQ = $('q'), elDays = $('days'),
    elTrack = $('daysTrack'), elSel = $('sel'), elStrip = $('strip'), elFilters = $('filters'),
    elSheetWrap = $('sheetWrap'), elSheet = $('sheet'), elGroups = $('groups');

var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : {matches:false};
var EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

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
function fmtCorta(s){ return fmt(s, {day:'numeric', month:'long'}); }
function fmtLarga(s){ return fmt(s, {day:'numeric', month:'long', year:'numeric'}); }
function norm(s){
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}
function cap(s){ return s.charAt(0).toUpperCase() + s.slice(1); }
var INI = ['D','L','M','M','J','V','S'];
var DOW = ['dom','lun','mar','mié','jue','vie','sáb'];
var MES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function diaLargo(s){ return cap(fmt(s, {weekday:'long', day:'numeric', month:'long'})).replace(',', ''); }
function diaCorto(s){ var d = D(s); return DOW[d.getDay()] + ' ' + d.getDate(); }
function diaMes(s){ var d = D(s); return d.getDate() + ' ' + MES[d.getMonth()]; }

/* ---------- almacenamiento local ----------
   Una sola clave. Si localStorage no está (modo privado, cuota, bloqueado), la app sigue sin persistir. */
var KEY = 'eventos:v1';
var ST = {guardados:{}, ocultos:{}, filtros:null};
function esObj(o){ return !!o && typeof o === 'object' && !Array.isArray(o); }
function leer(){
  try{
    var o = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if(!esObj(o)) return;
    if(esObj(o.guardados)) Object.keys(o.guardados).forEach(function(id){
      var g = o.guardados[id];
      if(esObj(g) && esObj(g.ev) && g.ev.id === id && g.ev.ini && g.ev.fin) ST.guardados[id] = g;
    });
    if(esObj(o.ocultos)) Object.keys(o.ocultos).forEach(function(id){
      if(typeof o.ocultos[id] === 'string') ST.ocultos[id] = o.ocultos[id];
    });
    if(esObj(o.filtros)) ST.filtros = o.filtros;
    if(o.pidioPersist) ST.pidioPersist = true;
  }catch(_){}
}
function escribir(){
  // Las claves internas de los eventos (_hora) no se guardan.
  try{ window.localStorage.setItem(KEY, JSON.stringify(ST, function(k, v){ return k.charAt(0) === '_' ? undefined : v; })); }catch(_){}
}
/* Al iniciar: se borra lo que terminó hace más de 7 días. */
function limpiarVencidos(){
  var corte = iso(addDays(hoy(), -7));
  Object.keys(ST.ocultos).forEach(function(id){ if(ST.ocultos[id] < corte) delete ST.ocultos[id]; });
  Object.keys(ST.guardados).forEach(function(id){ if(ST.guardados[id].ev.fin < corte) delete ST.guardados[id]; });
}
/* Copia limpia del evento: sin las claves internas (_hora). */
function copia(e){
  var o = {};
  Object.keys(e).forEach(function(k){ if(k.charAt(0) !== '_') o[k] = e[k]; });
  return o;
}
function guardado(id){ return !!ST.guardados[id]; }
function oculto(e){ return !!ST.ocultos[e.id]; }
function pedirPersistencia(){
  if(ST.pidioPersist) return;
  ST.pidioPersist = true;
  try{ var s = navigator.storage; if(s && s.persist) s.persist().catch(function(){}); }catch(_){}
}

/* Feriados fijos de diciembre y enero (mes-día) y días puntuales por fecha completa. */
var FERIADOS = {'12-08':'Feriado', '12-25':'Feriado', '01-01':'Feriado'};
var DIAS_ESPECIALES = {'2026-12-07':'No laborable'};
function rotuloEspecial(s){ return DIAS_ESPECIALES[s] || FERIADOS[s.slice(5)] || ''; }

/* ---------- categorías ---------- */
var GRUPOS = [
  {k:'musica', n:'Música y shows', c:['Música','Recital','Concierto','Espectáculo','Teatro musical','Teatro','Humor','Danza','Baile']},
  {k:'salidas', n:'Salidas distintas', c:['Fiesta','Alternativo','Juegos','Cata']},
  {k:'ferias', n:'Ferias y comida', c:['Feria','Gastronomía']},
  {k:'arte', n:'Arte, libros y cine', c:['Arte y libros','Libros','Libros y música','Muestras','Cine','Casa museo','Museo y paseo']},
  {k:'aire', n:'Aire libre y deporte', c:['Paseo','Ambiente','Running','Deporte']},
  {k:'navidad', n:'Navidad y talleres', c:['Navidad','Taller','Festival']},
  {k:'otros', n:'Otros', c:[]}
];
var CAT2G = {};
GRUPOS.forEach(function(g){ g.c.forEach(function(c){ CAT2G[norm(c)] = g.k; }); });
function grupo(e){ return CAT2G[norm(e.cat)] || 'otros'; }
function nCats(){ return Object.keys(cats).length; }

/* ---------- hora ---------- */
/* Primera hora que aparece en "cuando": rangos ("14 a 20 h", "16:30 o 17"), "19:30", "19 h", "desde las 18". */
var RX_HORA = [
  /(?<!\d)(\d{1,2})(?::(\d{2}))?\s*(?:a|y|o)\s+\d{1,2}(?::\d{2})?(?!\s*de\b)(?:\s*(?:h|hs)\b)?/g,
  /(?<!\d)(\d{1,2}):(\d{2})/g,
  /(?<!\d)(\d{1,2})(?::(\d{2}))?\s*(?:h|hs)\b/g,
  /desde las (\d{1,2})(?::(\d{2}))?/gi
];
function horaDe(e){
  if(e._hora !== undefined) return e._hora;
  var s = String(e.cuando || ''), best = null;
  RX_HORA.forEach(function(rx){
    rx.lastIndex = 0;
    var m;
    while((m = rx.exec(s))){
      var h = +m[1], mi = m[2] ? +m[2] : 0;
      if(h <= 24 && mi < 60){
        if(!best || m.index < best.i) best = {i:m.index, h:h, m:mi};
        break;
      }
    }
  });
  e._hora = best ? {txt: best.h + ':' + String(best.m).padStart(2,'0'), min: best.h*60 + best.m} : null;
  return e._hora;
}
function largo(e){ return (D(e.fin) - D(e.ini)) / 864e5 + 1 >= 7; }
function diaGrupo(e){ var h = DIAS[0] || iso(hoy()); return e.ini < h ? h : e.ini; }

/* Fin de semana: el actual si hoy es sábado o domingo, si no el próximo. */
function finde(){
  var h = hoy(), dow = h.getDay(), sab;
  if(dow === 6) sab = h;
  else if(dow === 0) sab = addDays(h, -1);
  else sab = addDays(h, 6 - dow);
  return [iso(sab), iso(addDays(sab, 1))];
}

/* ---------- filtros ---------- */
function pasaDonde(e){
  if(zona !== 'todo' && e.zona !== zona) return false;
  if(zona === 'Zona norte' && soloSI && e.muni !== 'San Isidro') return false;
  return true;
}
function pasa(e, sinCats, conOcultos){
  if(!conOcultos && oculto(e)) return false;
  if(!pasaDonde(e)) return false;
  if(gratis && e.precio !== 'gratis') return false;
  if(!sinCats && nCats() && !cats[grupo(e)]) return false;
  return true;
}
function pasaQuery(e){
  if(!query) return true;
  var hay = norm([e.t, e.res, e.lugarCorto, e.lugar, e.cat, e.zona, e.barrio || ''].join(' '));
  var words = norm(query).split(/\s+/).filter(Boolean);
  for(var i = 0; i < words.length; i++) if(hay.indexOf(words[i]) < 0) return false;
  return true;
}
function porHora(a, b){
  var ha = horaDe(a), hb = horaDe(b);
  if(ha && hb && ha.min !== hb.min) return ha.min - hb.min;
  if(ha && !hb) return -1;
  if(!ha && hb) return 1;
  return a.t.localeCompare(b.t, 'es');
}
function delDia(d){
  var agenda = [], abiertos = [];
  EVENTOS.forEach(function(e){
    if(e.ini <= d && d <= e.fin && pasa(e)) (largo(e) ? abiertos : agenda).push(e);
  });
  agenda.sort(porHora); abiertos.sort(porHora);
  return {agenda: agenda, abiertos: abiertos};
}
function ocultosDelDia(d){
  return EVENTOS.filter(function(e){ return oculto(e) && e.ini <= d && d <= e.fin && pasa(e, false, true); }).sort(porHora);
}
function hayPlanes(d){ return delDia(d).agenda.length > 0; }

/* ---------- piezas ---------- */
var PTXT = {gratis:'Gratis', confirmar:'Precio sin confirmar', pago:'Paga'};
function precio(e){
  var cls = e.precio === 'gratis' ? 'p-gratis' : e.precio === 'pago' ? 'p-pago' : 'p-confirmar';
  return '<span class="' + cls + '">' + esc(e.pill || PTXT[e.precio] || 'Precio sin confirmar') + '</span>';
}
function hastaNota(e, d){ return e.fin > d ? '<span class="hasta">Hasta el ' + esc(diaCorto(e.fin)) + '</span>' : ''; }
var ICO = {
  izq: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  der: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>',
  abajo: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  cal: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  mapa: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.25"/></svg>',
  marca: '<svg class="ico ico-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.75h10a1 1 0 011 1V20.5l-6-4.25-6 4.25V4.75a1 1 0 011-1z"/></svg>',
  share: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.75M7.75 8L12 3.75 16.25 8"/><path d="M8 11H6.5a1.5 1.5 0 00-1.5 1.5v6A1.5 1.5 0 006.5 20h11a1.5 1.5 0 001.5-1.5v-6a1.5 1.5 0 00-1.5-1.5H16"/></svg>'
};
function botonMarca(e){
  var on = guardado(e.id);
  return '<button type="button" class="mark" data-save="' + esc(e.id) + '" aria-pressed="' + on + '" aria-label="Guardar ' + esc(e.t) + '">' + ICO.marca + '</button>';
}
function fila(e, d){
  var h = horaDe(e);
  return '<div class="item"><a class="row" href="#evento-' + encodeURIComponent(e.id) + '" data-go>' +
    '<span class="hora' + (h ? '' : ' sin') + '">' + (h ? esc(h.txt) : '—') + '</span>' +
    '<span class="body">' +
      '<span class="t">' + esc(e.t) + '</span>' +
      (e.res ? '<span class="r">' + esc(e.res) + '</span>' : '') +
      '<span class="m"><span>' + esc(e.lugarCorto) + '</span> · ' + precio(e) + hastaNota(e, d) + '</span>' +
      (EN_DATOS[e.id] ? '' : '<span class="gone">Ya no figura en la agenda actual</span>') +
    '</span></a>' + botonMarca(e) + '</div>';
}
function htmlOcultos(d){
  var oc = ocultosDelDia(d);
  if(!oc.length) return '';
  return '<details class="ocultos"><summary>Mostrar ' + oc.length + (oc.length === 1 ? ' oculto' : ' ocultos') + '</summary>' +
    oc.map(function(e){
      return '<div class="row-o"><span class="t">' + esc(e.t) + '</span><span class="m">' + esc(e.lugarCorto) + '</span>' +
        '<button type="button" class="text-btn" data-unhide="' + esc(e.id) + '">Volver a mostrar</button></div>';
    }).join('') + '</details>';
}
function filaCorta(e){
  return '<a class="row-c" href="#evento-' + encodeURIComponent(e.id) + '" data-go>' +
    '<span class="t">' + esc(e.t) + '</span>' +
    '<span class="m">' + esc(e.lugarCorto) + '</span>' +
    '<span class="f">Hasta el ' + esc(diaMes(e.fin)) + '</span></a>';
}

/* ---------- avisos ---------- */
function banners(){
  if(!DATA){ elBanners.innerHTML = ''; return; }
  var h = '';
  if(navigator.onLine === false){
    h += '<p class="banner off" role="status">Sin conexión. Mostrás los datos del ' + esc(fmtCorta(DATA.actualizado)) + '</p>';
  }
  var dias = Math.round((hoy() - D(DATA.actualizado)) / 864e5);
  if(dias > 20){
    h += '<p class="banner" role="status">Estos datos tienen más de 20 días. Se actualizan solos cada 15 días</p>';
  }
  elBanners.innerHTML = h;
}

/* ---------- tira de fechas ---------- */
function armarTira(){
  var h = iso(hoy()), html = '';
  DIAS.forEach(function(s, i){
    var d = D(s), dow = d.getDay();
    if(i === 0 || d.getDate() === 1) html += '<span class="mes" aria-hidden="true">' + MES[d.getMonth()] + '</span>';
    html += '<button type="button" class="day' + (dow === 0 || dow === 6 ? ' we' : '') + (s === h ? ' today' : '') +
      '" role="option" data-d="' + s + '" aria-selected="false" aria-label="' + esc(diaLargo(s)) + '">' +
      '<span class="ini">' + INI[dow] + '</span><span class="num">' + d.getDate() + '</span><span class="dot"></span></button>';
  });
  elTrack.innerHTML = '<span class="sel" id="sel" aria-hidden="true"></span>' + html;
  elSel = $('sel');
}
function puntos(){
  Array.prototype.forEach.call(elTrack.querySelectorAll('.day'), function(b){
    b.classList.toggle('has', hayPlanes(b.dataset.d));
  });
}
function botonDia(s){ return elTrack.querySelector('.day[data-d="' + s + '"]'); }
function moverIndicador(scroll){
  var b = botonDia(dia); if(!b) return;
  Array.prototype.forEach.call(elTrack.querySelectorAll('.day'), function(x){
    x.setAttribute('aria-selected', String(x === b));
    x.tabIndex = x === b ? 0 : -1;
  });
  elSel.style.transform = 'translateX(' + b.offsetLeft + 'px)';
  if(scroll){
    var left = b.offsetLeft, w = b.offsetWidth, vw = elDays.clientWidth, sl = elDays.scrollLeft;
    var target = null;
    if(scroll === 'start') target = Math.max(0, left - 32);
    else if(left < sl + 8) target = Math.max(0, left - 32);
    else if(left + w > sl + vw - 8) target = left + w - vw + 32;
    if(target !== null){
      elDays.scrollTo({left: target, behavior: scroll === 'start' || reduce.matches ? 'auto' : 'smooth'});
    }
  }
}

/* ---------- lista ---------- */
function renderHeader(){
  // Sin fecha arriba: leía como app abandonada. La fecha queda en el pie y el aviso de +20 días.
  elSub.textContent = ''; elSub.hidden = true;
  elFoot.innerHTML = '<p>Actualizado el ' + esc(fmtLarga(DATA.actualizado)) + '</p>' +
    (DATA.nota ? '<p>' + esc(DATA.nota) + '</p>' : '');
}
function renderControles(){
  Array.prototype.forEach.call($('seg').querySelectorAll('[data-z]'), function(b){
    b.setAttribute('aria-checked', String(b.dataset.z === zona));
  });
  $('siRow').hidden = zona !== 'Zona norte';
  $('si').checked = soloSI;
  $('gratis').checked = gratis;
  var n = nCats();
  $('queTxt').textContent = n ? 'Qué hacer · ' + n : 'Qué hacer';
  $('openSheet').classList.toggle('on', n > 0);
  $('clear').hidden = !(n || gratis || zona !== 'todo');
}
function htmlDia(d){
  var r = delDia(d), h = iso(hoy()), m = iso(addDays(hoy(), 1));
  var rel = [];
  if(d === h) rel.push('Hoy'); else if(d === m) rel.push('Mañana');
  if(rotuloEspecial(d)) rel.push(rotuloEspecial(d));
  var n = r.agenda.length;
  var html = '<div class="day-head"><h2>' + esc(diaLargo(d)) + '</h2>' +
    (rel.length ? '<span class="rel">' + rel.join(' · ') + '</span>' : '') +
    '<span class="count">' + (n === 1 ? '1 plan' : n ? n + ' planes' : '') + '</span></div>';
  if(n){
    html += '<div class="agenda">' + r.agenda.map(function(e){ return fila(e, d); }).join('') + '</div>';
  } else {
    var hay = DIAS.some(hayPlanes);
    html += '<div class="empty"><p>No hay planes para este día con estos filtros</p>' +
      (hay ? '<button type="button" class="btn-line" data-next>Ver el próximo día con planes</button>'
           : '<button type="button" class="btn-line" data-reset>Limpiar filtros</button>') + '</div>';
  }
  if(r.abiertos.length){
    html += '<details class="abiertos"><summary><span>También abiertos estos días (' + r.abiertos.length + ')</span>' + ICO.abajo + '</summary>' +
      '<div class="abiertos-body">' + r.abiertos.map(filaCorta).join('') + '</div></details>';
  }
  html += htmlOcultos(d);
  NAV = r.agenda.concat(r.abiertos);
  return html;
}
function renderBusqueda(){
  var res = EVENTOS.filter(function(e){ return pasa(e) && pasaQuery(e); })
    .sort(function(a, b){
      var ga = diaGrupo(a), gb = diaGrupo(b);
      return ga < gb ? -1 : ga > gb ? 1 : porHora(a, b);
    });
  NAV = res;
  if(!res.length){
    elResults.innerHTML = '<div class="empty"><p>No encontramos planes para «' + esc(query) + '». Probá con otra palabra o sacá los filtros</p></div>';
    return;
  }
  var html = '<p class="count search-count">' + (res.length === 1 ? '1 resultado' : res.length + ' resultados') + '</p>', last = '';
  res.forEach(function(e){
    var g = diaGrupo(e);
    if(g !== last){
      if(last) html += '</div>';
      last = g;
      html += '<h3 class="res-day">' + esc(diaLargo(g)) + '</h3><div class="agenda">';
    }
    html += fila(e, g);
  });
  elResults.innerHTML = html + '</div>';
}
function renderLista(dir){
  renderControles();
  if(query){
    elStrip.hidden = true;
    renderBusqueda();
    return;
  }
  elStrip.hidden = false;
  puntos();
  var html = htmlDia(dia);
  if(!dir){ elResults.innerHTML = '<div class="day-view">' + html + '</div>'; entradaInicial(); return; }
  cambiarDia(html, dir);
}
/* Cambio de día: el contenido sale hacia un lado y el nuevo entra desde el otro. */
function cambiarDia(html, dir){
  var tok = ++swapToken, old = elResults.querySelector('.day-view');
  var poner = function(){
    if(tok !== swapToken) return;
    elResults.innerHTML = '<div class="day-view">' + html + '</div>';
    var nv = elResults.firstChild;
    if(reduce.matches) nv.animate([{opacity:0},{opacity:1}], {duration:120, easing:'linear'});
    else nv.animate([{opacity:0, transform:'translateX(' + (12*dir) + 'px)'},{opacity:1, transform:'none'}],
      {duration:180, easing:EASE_OUT});
  };
  if(!old || !old.animate){ poner(); return; }
  var a = reduce.matches
    ? old.animate([{opacity:1},{opacity:0}], {duration:60, fill:'forwards'})
    : old.animate([{opacity:1, transform:'none'},{opacity:0, transform:'translateX(' + (-12*dir) + 'px)'}],
      {duration:90, easing:EASE_OUT, fill:'forwards'});
  a.onfinish = poner;
}
function entradaInicial(){
  if(!primeraVez) return;
  primeraVez = false;
  var rows = elResults.querySelectorAll('.agenda .row');
  for(var i = 0; i < rows.length && i < 8; i++){
    if(!rows[i].animate) break;
    if(reduce.matches) rows[i].animate([{opacity:0},{opacity:1}], {duration:120, fill:'backwards'});
    else rows[i].animate([{opacity:0, transform:'translateY(8px)'},{opacity:1, transform:'none'}],
      {duration:280, delay:i*40, easing:EASE_OUT, fill:'backwards'});
  }
}
function elegirDia(s, opts){
  if(!s || DIAS.indexOf(s) < 0) return;
  var dir = s > dia ? 1 : s < dia ? -1 : 0;
  dia = s;
  moverIndicador(true);
  if(dir) renderLista(dir); else if(opts && opts.force) renderLista();
}
function proximoConPlanes(desde){
  var i = DIAS.indexOf(desde);
  for(var j = i + 1; j < DIAS.length; j++) if(hayPlanes(DIAS[j])) return DIAS[j];
  for(var k = i - 1; k >= 0; k--) if(hayPlanes(DIAS[k])) return DIAS[k];
  return null;
}
function guardarFiltros(){
  var def = zona === 'todo' && !soloSI && !gratis && !nCats();
  ST.filtros = def ? null : {donde: zona, sanIsidro: soloSI, cats: Object.keys(cats), gratis: gratis};
  escribir();
}
function restaurarFiltros(){
  var f = ST.filtros; if(!f) return;
  if(['todo','CABA','Zona norte'].indexOf(f.donde) > -1) zona = f.donde;
  soloSI = zona === 'Zona norte' && f.sanIsidro === true;
  gratis = f.gratis === true;
  cats = {};
  if(Array.isArray(f.cats)) f.cats.forEach(function(k){
    if(GRUPOS.some(function(g){ return g.k === k; })) cats[k] = true;
  });
}
function filtrosCambiaron(){
  guardarFiltros();
  renderLista();
  renderGrupos();
}

/* ---------- Mis planes ---------- */
function buscarEv(id){
  return EVENTOS.filter(function(x){ return x.id === id; })[0] || (ST.guardados[id] && ST.guardados[id].ev) || null;
}
function listaGuardados(){
  var h = iso(hoy()), prox = [], pasados = [];
  Object.keys(ST.guardados).forEach(function(id){
    var e = buscarEv(id);
    if(e) (e.fin >= h ? prox : pasados).push(e);
  });
  prox.sort(function(a, b){
    var ga = diaGrupo(a), gb = diaGrupo(b);
    return ga < gb ? -1 : ga > gb ? 1 : porHora(a, b);
  });
  pasados.sort(function(a, b){ return a.fin < b.fin ? 1 : a.fin > b.fin ? -1 : porHora(a, b); });
  return {prox: prox, pasados: pasados};
}
function renderBadge(){
  var n = listaGuardados().prox.length, b = $('planesN');
  b.hidden = !n; b.textContent = n ? String(n) : '';
  $('tabPlanes').setAttribute('aria-label', n ? 'Mis planes, ' + n + (n === 1 ? ' guardado' : ' guardados') : 'Mis planes');
}
function renderPlanes(){
  var g = listaGuardados();
  NAV = g.prox.concat(g.pasados);
  if(!NAV.length){
    elPlanesList.innerHTML = '<div class="empty"><p>Todavía no guardaste planes. Tocá el marcador de un evento para tenerlo acá</p></div>';
    return;
  }
  var html = '', last = '';
  g.prox.forEach(function(e){
    var d = diaGrupo(e);
    if(d !== last){
      if(last) html += '</div>';
      last = d;
      html += '<h3 class="res-day">' + esc(diaLargo(d)) + '</h3><div class="agenda">';
    }
    html += fila(e, d);
  });
  if(last) html += '</div>';
  if(g.pasados.length){
    html += '<details class="abiertos pasaron"><summary><span>Ya pasaron (' + g.pasados.length + ')</span>' + ICO.abajo + '</summary>' +
      '<div class="abiertos-body agenda">' + g.pasados.map(function(e){ return fila(e, e.fin); }).join('') + '</div></details>';
  }
  elPlanesList.innerHTML = html;
}
function abrirPlanes(){
  vista = 'planes'; planesScroll = 0;
  if(!elDet.hidden){
    if(desdeLista){ history.back(); return; }
    history.pushState(null, '', location.pathname + location.search);
    transicion('back', render);
    return;
  }
  listScroll = window.scrollY;
  fundido(render);
}
function cerrarPlanes(){
  vista = 'lista';
  renderLista();
  fundido(render);
  $('tabPlanes').focus({preventScroll:true});
}
/* Vuelve a dibujar las listas después de guardar, quitar u ocultar. */
function refrescarListas(){
  if(!DATA) return;
  renderLista();
  if(vista === 'planes') renderPlanes();
  renderBadge();
}

/* ---------- aviso (toast) ---------- */
var elToast = $('toast'), toastTimer = 0, toastFn = null;
function toast(msg, accion, fn){
  clearTimeout(toastTimer);
  $('toastMsg').textContent = msg;
  var b = $('toastAct');
  b.hidden = !accion; b.textContent = accion || '';
  toastFn = fn || null;
  if(elToast.hidden){ elToast.hidden = false; elToast.getBoundingClientRect(); }
  elToast.classList.add('show');
  toastTimer = setTimeout(cerrarToast, 2500);
}
function cerrarToast(){
  clearTimeout(toastTimer);
  elToast.classList.remove('show');
  toastTimer = setTimeout(function(){ elToast.hidden = true; }, 200);
}
$('toastAct').addEventListener('click', function(){ var fn = toastFn; cerrarToast(); if(fn) fn(); });
// Con el foco adentro (teclado) el aviso no se va solo.
elToast.addEventListener('focusin', function(){ clearTimeout(toastTimer); });
elToast.addEventListener('focusout', function(){ if(elToast.classList.contains('show')) toastTimer = setTimeout(cerrarToast, 2500); });

/* ---------- guardar, ocultar, compartir ---------- */
function marcar(e, on, previo){
  if(on){
    ST.guardados[e.id] = previo || {ev: copia(e), guardadoEl: new Date().toISOString()};
    delete ST.ocultos[e.id]; // guardar gana
    pedirPersistencia();
  } else delete ST.guardados[e.id];
  escribir();
}
function sincronizarMarcas(id){
  var on = guardado(id);
  Array.prototype.forEach.call(document.querySelectorAll('.mark'), function(m){
    if(m.dataset.save === id) m.setAttribute('aria-pressed', String(on));
  });
  var sv = $('save');
  if(sv && sv.dataset.id === id){
    sv.setAttribute('aria-pressed', String(on));
    sv.lastChild.textContent = on ? 'Guardado' : 'Guardar';
  }
}
/* Feedback al guardar: el ícono vuelve de 0.85 a 1. */
function latido(btn){
  var svg = btn && btn.querySelector('svg');
  if(!svg || !svg.animate || reduce.matches) return;
  svg.animate([{transform:'scale(.85)'},{transform:'scale(1)'}], {duration:200, easing:EASE_OUT});
}
function alternarGuardado(e, btn){
  var on = !guardado(e.id), estabaOculto = oculto(e), previo = ST.guardados[e.id];
  marcar(e, on);
  sincronizarMarcas(e.id);
  if(on){
    latido(btn);
    toast('Guardado en Mis planes', 'Ver', abrirPlanes);
  } else {
    toast('Quitado de Mis planes', 'Deshacer', function(){ marcar(e, true, previo); sincronizarMarcas(e.id); refrescarListas(); });
  }
  if(estabaOculto || vista === 'planes') refrescarListas(); else renderBadge();
}
function ocultar(e){
  ST.ocultos[e.id] = e.fin; escribir();
  refrescarListas();
  volver();
  toast('Ocultaste ' + e.t, 'Deshacer', function(){ mostrar(e.id); });
}
function mostrar(id){ delete ST.ocultos[id]; escribir(); refrescarListas(); }
/* Link público del evento: su página estática (con vista previa al compartir). */
function urlEvento(e){ return location.origin + '/evento/' + encodeURIComponent(e.id) + '/'; }
function copiarLink(url){
  var c = navigator.clipboard;
  if(c && c.writeText) c.writeText(url).then(function(){ toast('Link copiado'); }, function(){ toast('No pudimos copiar el link'); });
  else toast('No pudimos copiar el link');
}
function compartir(e){
  var url = urlEvento(e);
  if(typeof navigator.share === 'function'){
    var p;
    try{ p = navigator.share({title: e.t, text: [e.res, e.cuando, e.lugarCorto].filter(Boolean).join(' · '), url: url}); }
    catch(_){ copiarLink(url); return; }
    if(p && p.catch) p.catch(function(err){ if(!err || err.name !== 'AbortError') copiarLink(url); });
    return;
  }
  copiarLink(url);
}
function clickMarca(ev){
  var m = ev.target.closest('[data-save]'); if(!m) return false;
  ev.preventDefault(); ev.stopPropagation();
  var e = buscarEv(m.dataset.save); if(e) alternarGuardado(e, m);
  return true;
}

/* ---------- hoja "Qué hacer" ---------- */
function renderGrupos(){
  var html = '';
  GRUPOS.forEach(function(g){
    var n = EVENTOS.filter(function(e){ return pasa(e, true) && grupo(e) === g.k; }).length;
    var on = !!cats[g.k];
    html += '<button type="button" class="grp" role="checkbox" aria-checked="' + on + '" data-g="' + g.k + '">' +
      '<span class="box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' +
      '<span class="n">' + esc(g.n) + '</span><span class="c">' + n + '</span></button>';
  });
  elGroups.innerHTML = html;
}
var sheetTimer = 0;
function abrirHoja(){
  clearTimeout(sheetTimer);
  renderGrupos();
  elSheetWrap.hidden = false;
  elSheet.style.transform = '';
  elSheetWrap.getBoundingClientRect();
  elSheetWrap.classList.remove('closing');
  elSheetWrap.classList.add('open');
  document.body.classList.add('locked');
  var first = elGroups.querySelector('.grp'); if(first) first.focus({preventScroll:true});
}
function cerrarHoja(){
  if(elSheetWrap.hidden) return;
  elSheetWrap.classList.add('closing');
  elSheetWrap.classList.remove('open');
  elSheet.style.transform = '';
  document.body.classList.remove('locked');
  sheetTimer = setTimeout(function(){ elSheetWrap.hidden = true; elSheetWrap.classList.remove('closing'); }, 260);
  $('openSheet').focus({preventScroll:true});
}
/* Arrastrar hacia abajo para cerrar: umbral 80px o velocidad > 0.11 px/ms. */
(function(){
  var y0 = 0, t0 = 0, dy = 0, drag = false, pid = null;
  function down(ev){
    if(drag || ev.target.closest('button')) return;
    drag = true; pid = ev.pointerId; y0 = ev.clientY; t0 = performance.now(); dy = 0;
    elSheet.classList.add('dragging');
    try{ ev.currentTarget.setPointerCapture(pid); }catch(_){}
  }
  function move(ev){
    if(!drag || ev.pointerId !== pid) return;
    var d = ev.clientY - y0;
    dy = d < 0 ? -Math.sqrt(-d) * 2 : d; // fricción hacia arriba
    elSheet.style.transform = 'translateY(' + dy + 'px)';
  }
  function up(ev){
    if(!drag || ev.pointerId !== pid) return;
    drag = false;
    elSheet.classList.remove('dragging');
    var v = dy / Math.max(1, performance.now() - t0);
    if(dy >= 80 || v > 0.11) cerrarHoja();
    else elSheet.style.transform = '';
  }
  [$('grip'), elSheet.querySelector('.sheet-head')].forEach(function(h){
    h.addEventListener('pointerdown', down);
    h.addEventListener('pointermove', move);
    h.addEventListener('pointerup', up);
    h.addEventListener('pointercancel', up);
  });
})();

/* ---------- búsqueda ---------- */
function buscando(){ return !$('searchBar').hidden; }
function abrirBusqueda(){
  $('headTitle').hidden = true; $('searchBar').hidden = false;
  window.scrollTo(0, 0);
  elQ.focus();
  marcarTabs();
}
function cerrarBusqueda(foco){
  query = ''; elQ.value = '';
  $('searchBar').hidden = true; $('headTitle').hidden = false;
  renderLista();
  moverIndicador('start');
  marcarTabs();
  if(foco !== false) $('tabBuscar').focus({preventScroll:true});
}

/* ---------- barra inferior ---------- */
var elTabs = $('tabs');
function tabActual(){
  if(vista === 'planes') return 'planes';
  return buscando() ? 'buscar' : 'agenda';
}
function marcarTabs(){
  var t = tabActual();
  Array.prototype.forEach.call(elTabs.querySelectorAll('.tab'), function(b){
    if(b.dataset.tab === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}
/* Cambio de pestaña: el contenido aparece con opacidad, sin desplazamiento (también con movimiento reducido). */
function fundido(fn){
  fn();
  var v = !elPlanes.hidden ? elPlanes : elLista;
  if(v.animate) v.animate([{opacity:0},{opacity:1}], {duration:150, easing:EASE_OUT});
}
function arriba(){ window.scrollTo({top:0, behavior: reduce.matches ? 'auto' : 'smooth'}); }
function irAgenda(){
  if(vista === 'planes'){
    vista = 'lista';
    fundido(function(){ render(); if(buscando()) cerrarBusqueda(false); });
    return;
  }
  if(buscando()){ fundido(function(){ cerrarBusqueda(false); }); return; }
  arriba();
}
function irBuscar(){
  if(vista === 'planes'){
    vista = 'lista';
    fundido(function(){ render(); abrirBusqueda(); });
    return;
  }
  if(buscando()){ elQ.focus(); return; }
  fundido(abrirBusqueda);
}
function irPlanes(){
  if(!DATA) return;
  if(vista === 'planes'){ arriba(); return; }
  abrirPlanes();
}
elTabs.addEventListener('click', function(ev){
  var b = ev.target.closest('.tab'); if(!b) return;
  if(b.dataset.tab === 'agenda') irAgenda();
  else if(b.dataset.tab === 'buscar') irBuscar();
  else irPlanes();
});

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
var TZID = 'America/Argentina/Buenos_Aires';
/* Fecha-hora local "YYYYMMDDTHHMM00" (aritmética en UTC para no depender del huso del navegador). */
function icsHora(ini, min){
  var p = ini.split('-'), t = new Date(Date.UTC(+p[0], +p[1]-1, +p[2]) + min * 6e4);
  var z = function(n){ return String(n).padStart(2,'0'); };
  return t.getUTCFullYear() + z(t.getUTCMonth()+1) + z(t.getUTCDate()) + 'T' + z(t.getUTCHours()) + z(t.getUTCMinutes()) + '00';
}
function icsHref(e){
  var stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
  // Con hora legible: primer día a esa hora, 2 h de duración y aviso 2 h antes.
  // Sin hora: día completo y aviso a las 9 del día anterior.
  var h = largo(e) ? null : horaDe(e);
  if(h && h.min >= 24*60) h = null;
  var tz = h ? ['BEGIN:VTIMEZONE', 'TZID:' + TZID, 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
    'TZOFFSETFROM:-0300', 'TZOFFSETTO:-0300', 'TZNAME:-03', 'END:STANDARD', 'END:VTIMEZONE'] : [];
  var cuando = h
    ? ['DTSTART;TZID=' + TZID + ':' + icsHora(e.ini, h.min), 'DTEND;TZID=' + TZID + ':' + icsHora(e.ini, h.min + 120)]
    : ['DTSTART;VALUE=DATE:' + e.ini.replace(/-/g,''), 'DTEND;VALUE=DATE:' + iso(addDays(D(e.fin), 1)).replace(/-/g,'')];
  var lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Eventos//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'
  ].concat(tz, [
    'BEGIN:VEVENT',
    'UID:' + icsText(e.id) + '-' + e.ini.replace(/-/g,'') + '@eventos',
    'DTSTAMP:' + stamp
  ], cuando, [
    'SUMMARY:' + icsText(e.t),
    'LOCATION:' + icsText(e.dir),
    'DESCRIPTION:' + icsText((e.res || '') + '\n' + (e.cuando || '')),
    'URL:' + urlEvento(e),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(e.t),
    h ? 'TRIGGER:-PT2H' : 'TRIGGER;RELATED=START:-PT15H',
    'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ]);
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
function navList(e){ return NAV.indexOf(e) > -1 ? NAV : EVENTOS; }

function renderDetalle(e){
  var list = navList(e), idx = list.indexOf(e), h = largo(e) ? null : horaDe(e);
  var html = '<button type="button" class="back" id="back">' + ICO.izq + 'Volver</button>';
  html += '<p class="tag">' + esc(e.cat) + ' · ' + esc(e.zona) + '</p><h1>' + esc(e.t) + '</h1>';
  html += '<p class="det-meta">' + (h ? '<span>' + esc(h.txt) + '</span> · ' : '') + '<span>' + esc(e.lugarCorto) + '</span> · ' + precio(e) + '</p>';
  if(!EN_DATOS[e.id]) html += '<p class="gone">Ya no figura en la agenda actual</p>';

  var maps = mapsHref(e), on = guardado(e.id);
  html += '<div class="actions">' +
    '<a class="act act-main" href="' + esc(icsHref(e)) + '" download="' + esc(e.id) + '.ics" id="ics">' + ICO.cal + 'Agregar al calendario</a>' +
    (maps ? '<a class="act act-alt" href="' + esc(maps) + '" target="_blank" rel="noopener noreferrer" id="maps">' + ICO.mapa + 'Cómo llegar</a>' : '') +
    '</div><div class="actions actions-2">' +
    '<button type="button" class="act act-alt act-save" id="save" data-id="' + esc(e.id) + '" aria-pressed="' + on + '">' + ICO.marca + '<span>' + (on ? 'Guardado' : 'Guardar') + '</span></button>' +
    '<button type="button" class="act act-alt" id="share">' + ICO.share + 'Compartir</button>' +
    '</div>' +
    '<button type="button" class="text-btn hide-btn" id="hide">' + (oculto(e) ? 'Volver a mostrar' : 'No me interesa') + '</button>';

  html += '<dl class="facts">' +
    '<div class="fact"><dt>Cuándo</dt><dd>' + esc(e.cuando) + '</dd></div>' +
    '<div class="fact"><dt>Dónde</dt><dd>' + esc(e.lugar) + '</dd></div>' +
    '<div class="fact"><dt>Dirección</dt><dd>' + esc(e.dir) + '</dd></div>' +
    '<div class="fact"><dt>Precio</dt><dd>' + esc(e.precioTxt) + '</dd></div></dl>';
  html += '<h3>De qué se trata</h3><p>' + esc(e.desc) + '</p>';
  var prog = Array.isArray(e.prog) ? e.prog : [];
  if(prog.length){
    html += '<h3>Programa</h3><ul class="prog">' + prog.map(function(x){
      return '<li><b>' + esc(x && x[0]) + '</b><span>' + esc(x && x[1]) + '</span></li>';
    }).join('') + '</ul>';
  }
  if(e.nota) html += '<div class="note"><b>Para confirmar</b><p>' + esc(e.nota) + '</p></div>';
  var fuentes = Array.isArray(e.fuentes) ? e.fuentes : [];
  if(fuentes.length){
    html += '<h3>Fuentes</h3><ul class="srcs">' + fuentes.map(function(s){
      var u = safeUrl(s && s[0]), name = esc((s && s[1]) || u);
      return '<li>' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + name + '</a>' : name) + '</li>';
    }).join('') + '</ul>';
  }
  html += '<div class="nav"><button type="button" id="prev"' + (idx <= 0 ? ' disabled' : '') + '>' + ICO.izq + 'Anterior</button>' +
    '<span class="pos">' + (idx + 1) + ' de ' + list.length + '</span>' +
    '<button type="button" id="next"' + (idx >= list.length-1 ? ' disabled' : '') + '>Siguiente' + ICO.der + '</button></div>';
  elDet.innerHTML = html;
  document.title = e.t + ' · Planazos';
}

/* ---------- router ---------- */
function actual(){
  var m = location.hash.match(/^#evento-(.+)$/);
  if(!m) return null;
  var id;
  try{ id = decodeURIComponent(m[1]); }catch(_){ return null; }
  return buscarEv(id);
}
function render(){
  if(!DATA) return;
  var e = actual();
  if(e){
    renderDetalle(e);
    elLista.hidden = true; elPlanes.hidden = true; elDet.hidden = false;
    elTabs.hidden = true;
    window.scrollTo(0, 0);
  } else {
    desdeLista = false;
    elDet.hidden = true;
    elTabs.hidden = false;
    marcarTabs();
    if(vista === 'planes'){
      document.title = 'Mis planes · Planazos';
      renderPlanes();
      elLista.hidden = true; elPlanes.hidden = false;
      window.scrollTo(0, planesScroll);
    } else {
      document.title = 'Planazos';
      elPlanes.hidden = true; elLista.hidden = false;
      moverIndicador(false);
      window.scrollTo(0, listScroll);
    }
  }
}
/* Lista -> detalle entra desde la derecha; volver entra desde la izquierda. */
function transicion(dir, fn){
  var root = document.documentElement;
  if(document.startViewTransition){
    root.dataset.nav = dir;
    document.startViewTransition(fn);
    return;
  }
  fn();
  var v = !elDet.hidden ? elDet : !elPlanes.hidden ? elPlanes : elLista;
  if(!v.animate) return;
  if(reduce.matches) v.animate([{opacity:0},{opacity:1}], {duration:120});
  else v.animate([{opacity:0, transform:'translateX(' + (dir === 'back' ? -24 : 24) + 'px)'},{opacity:1, transform:'none'}],
    {duration:240, easing:EASE_OUT});
}
function volver(){
  if(desdeLista){ history.back(); return; }
  history.pushState(null, '', location.pathname + location.search);
  transicion('back', render);
}

/* ---------- eventos de UI ---------- */
elTrack.addEventListener('click', function(ev){
  var b = ev.target.closest('.day'); if(b) elegirDia(b.dataset.d);
});
elDays.addEventListener('keydown', function(ev){
  if(ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
  ev.preventDefault();
  var i = DIAS.indexOf(dia) + (ev.key === 'ArrowRight' ? 1 : -1);
  if(DIAS[i]){ elegirDia(DIAS[i]); var b = botonDia(DIAS[i]); if(b) b.focus(); }
});
$('finde').addEventListener('click', function(){
  var f = finde(), s = DIAS.indexOf(f[0]) > -1 ? f[0] : DIAS.indexOf(f[1]) > -1 ? f[1] : null;
  if(s) elegirDia(s);
});
$('seg').addEventListener('click', function(ev){
  var b = ev.target.closest('[data-z]'); if(!b || b.dataset.z === zona) return;
  zona = b.dataset.z; if(zona !== 'Zona norte') soloSI = false;
  filtrosCambiaron();
});
$('si').addEventListener('change', function(){ soloSI = this.checked; filtrosCambiaron(); });
$('gratis').addEventListener('change', function(){ gratis = this.checked; filtrosCambiaron(); });
function limpiar(){ zona = 'todo'; soloSI = false; gratis = false; cats = {}; filtrosCambiaron(); }
$('clear').addEventListener('click', limpiar);
$('openSheet').addEventListener('click', abrirHoja);
$('backdrop').addEventListener('click', cerrarHoja);
$('sheetGo').addEventListener('click', cerrarHoja);
$('sheetClear').addEventListener('click', function(){ cats = {}; filtrosCambiaron(); });
elGroups.addEventListener('click', function(ev){
  var b = ev.target.closest('.grp'); if(!b) return;
  if(cats[b.dataset.g]) delete cats[b.dataset.g]; else cats[b.dataset.g] = true;
  guardarFiltros();
  renderLista(); // la hoja queda abierta; solo se actualiza el botón
  b.setAttribute('aria-checked', String(!!cats[b.dataset.g]));
});
document.addEventListener('keydown', function(ev){
  if(ev.key !== 'Escape') return;
  if(!elSheetWrap.hidden && elSheetWrap.classList.contains('open')){ cerrarHoja(); return; }
  if(!elPlanes.hidden){ cerrarPlanes(); return; }
  if(!$('searchBar').hidden && !elLista.hidden) cerrarBusqueda();
});
elPlanesList.addEventListener('click', function(ev){
  if(clickMarca(ev)) return;
  if(ev.target.closest('[data-go]')){ planesScroll = window.scrollY; desdeLista = true; }
});
$('closeSearch').addEventListener('click', cerrarBusqueda);
$('searchBar').addEventListener('submit', function(ev){ ev.preventDefault(); elQ.blur(); });
elQ.addEventListener('input', function(){
  var was = !!query;
  query = elQ.value.trim();
  renderLista();
  if(was && !query) moverIndicador('start');
});
elResults.addEventListener('click', function(ev){
  if(clickMarca(ev)) return;
  var u = ev.target.closest('[data-unhide]');
  if(u){ mostrar(u.dataset.unhide); return; }
  if(ev.target.closest('[data-reset]')){ limpiar(); return; }
  if(ev.target.closest('[data-next]')){ elegirDia(proximoConPlanes(dia)); return; }
  if(ev.target.closest('[data-go]')){ listScroll = window.scrollY; desdeLista = true; }
});
elDet.addEventListener('click', function(ev){
  var t = ev.target.closest('button'); if(!t) return;
  if(t.id === 'back'){ volver(); return; }
  var e = actual(); if(!e) return;
  if(t.id === 'save'){ alternarGuardado(e, t); return; }
  if(t.id === 'share'){ compartir(e); return; }
  if(t.id === 'hide'){ if(oculto(e)){ mostrar(e.id); t.textContent = 'No me interesa'; } else ocultar(e); return; }
  var list = navList(e), i = list.indexOf(e), j = t.id === 'prev' ? i - 1 : t.id === 'next' ? i + 1 : -1;
  if(j < 0 || j >= list.length) return;
  transicion(j > i ? 'fwd' : 'back', function(){
    history.replaceState(null, '', '#evento-' + encodeURIComponent(list[j].id));
    render();
  });
});
window.addEventListener('hashchange', function(){ transicion(actual() ? 'fwd' : 'back', render); });
window.addEventListener('online', banners);
window.addEventListener('offline', banners);
window.addEventListener('resize', function(){ if(!elLista.hidden) moverIndicador(false); });

/* ---------- carga ---------- */
function cargar(){
  elSub.textContent = 'Cargando eventos…'; elSub.hidden = false;
  elResults.innerHTML = '';
  fetch('./events.json', {cache: 'no-cache'})
    .then(function(r){ if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function(d){
      DATA = d;
      var h = iso(hoy()), todos = (Array.isArray(d.eventos) ? d.eventos : [])
        .filter(function(e){ return e && e.id && e.ini && e.fin; });
      // Los guardados que siguen en events.json se refrescan con la versión nueva.
      EN_DATOS = {};
      todos.forEach(function(e){
        EN_DATOS[e.id] = true;
        if(ST.guardados[e.id]) ST.guardados[e.id].ev = copia(e);
      });
      escribir();
      EVENTOS = todos.filter(function(e){ return e.fin >= h; });
      var ini = d.desde && d.desde > h ? d.desde : h, fin = d.hasta || iso(addDays(hoy(), 30));
      if(ini > fin) ini = d.desde || h;
      DIAS = [];
      for(var x = D(ini); iso(x) <= fin && DIAS.length < 120; x = addDays(x, 1)) DIAS.push(iso(x));
      dia = DIAS[0] || h;
      if(!hayPlanes(dia)) dia = proximoConPlanes(dia) || dia;
      armarTira();
      renderHeader(); banners(); renderLista(); renderBadge();
      moverIndicador('start');
      requestAnimationFrame(function(){ elStrip.classList.add('ready'); });
      render();
    })
    .catch(function(){
      elSub.textContent = '';
      elStrip.hidden = true; elFilters.hidden = true;
      elResults.innerHTML = '<div class="empty"><p>No pudimos cargar los eventos. Revisá tu conexión y volvé a intentar</p>' +
        '<button type="button" class="btn-line" id="retry">Volver a intentar</button></div>';
      $('retry').addEventListener('click', function(){ elStrip.hidden = false; elFilters.hidden = false; cargar(); });
    });
}
leer();
limpiarVencidos();
restaurarFiltros();
cargar();

if('serviceWorker' in navigator){
  window.addEventListener('load', function(){
    navigator.serviceWorker.register('./sw.js').catch(function(){});
  });
}
})();
