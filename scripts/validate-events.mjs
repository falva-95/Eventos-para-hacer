#!/usr/bin/env node
// Validador y podador de public/events.json. ESM, Node 22, sin dependencias.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { ubicar, categoria, CATEGORIAS, norm } from './lugares.mjs';

const CAMPOS_TEXTO = ['id', 't', 'zona', 'lugarCorto', 'cat', 'cuando', 'lugar', 'dir', 'precioTxt', 'res', 'desc'];
const PRECIOS = ['gratis', 'confirmar', 'pago'];
const ID_RE = /^[a-z0-9-]+$/;

export function esFecha(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const textoNoVacio = (v) => typeof v === 'string' && v.trim() !== '';
const esPar = (p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string';
const esUrlHttp = (u) => {
  try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; }
};

function validarEvento(e, i, vistos) {
  const errores = [];
  if (!e || typeof e !== 'object' || Array.isArray(e)) return [`Evento #${i + 1}: no es un objeto.`];
  const nombre = textoNoVacio(e.id) ? `"${e.id}"` : `#${i + 1} (sin id)`;
  const err = (m) => errores.push(`Evento ${nombre}: ${m}`);

  for (const c of CAMPOS_TEXTO) {
    if (!(c in e)) err(`falta el campo "${c}".`);
    else if (!textoNoVacio(e[c])) err(`el campo "${c}" tiene que ser un texto no vacío.`);
  }
  if (textoNoVacio(e.id)) {
    if (!ID_RE.test(e.id)) err('el campo "id" solo puede tener minúsculas, números y guiones.');
    if (vistos.has(e.id)) err('el id está duplicado.');
    vistos.add(e.id);
  }

  const iniOk = esFecha(e.ini);
  const finOk = esFecha(e.fin);
  if (!iniOk) err(`el campo "ini" no es una fecha válida AAAA-MM-DD (${JSON.stringify(e.ini)}).`);
  if (!finOk) err(`el campo "fin" no es una fecha válida AAAA-MM-DD (${JSON.stringify(e.fin)}).`);
  if (iniOk && finOk && e.ini > e.fin) err(`"ini" (${e.ini}) es posterior a "fin" (${e.fin}).`);

  if (textoNoVacio(e.cat) && !categoria(e.cat)) {
    err(`la categoría ${JSON.stringify(e.cat)} no está en la lista. Usá una de: ${CATEGORIAS.join(', ')}.`);
  }
  if (textoNoVacio(e.zona)) {
    const u = ubicar(e);
    if (u.error) err(u.error);
    else if (u.partido === 'San Isidro' && e.muni !== 'San Isidro') err('es del partido de San Isidro: agregá "muni": "San Isidro".');
    else if (e.muni && u.partido && e.muni !== u.partido) err(`"muni" dice ${JSON.stringify(e.muni)} pero ${u.barrio} es del partido de ${u.partido}.`);
    else if (e.muni && !u.partido && !u.varios) err('"muni" solo va en eventos de zona norte.');
  }

  if (!PRECIOS.includes(e.precio)) err(`el campo "precio" tiene que ser ${PRECIOS.join(', ')} (vino ${JSON.stringify(e.precio)}).`);

  for (const c of ['pill', 'muni']) {
    if (c in e && e[c] !== undefined && typeof e[c] !== 'string') err(`el campo opcional "${c}" tiene que ser texto.`);
  }
  if (typeof e.nota !== 'string') err('el campo "nota" tiene que ser texto (puede estar vacío).');

  if (!Array.isArray(e.prog)) err('el campo "prog" tiene que ser una lista.');
  else e.prog.forEach((p, j) => { if (!esPar(p)) err(`"prog" ítem ${j + 1} tiene que ser [texto, texto].`); });

  if (!Array.isArray(e.fuentes) || e.fuentes.length === 0) err('el campo "fuentes" tiene que ser una lista con al menos una fuente.');
  else e.fuentes.forEach((f, j) => {
    if (!esPar(f)) err(`fuente ${j + 1} tiene que ser [url, nombre].`);
    else {
      if (!esUrlHttp(f[0])) err(`fuente ${j + 1} tiene una URL que no es http(s): ${JSON.stringify(f[0])}.`);
      if (!textoNoVacio(f[1])) err(`fuente ${j + 1} no tiene nombre.`);
    }
  });
  return errores;
}

export function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ['El archivo no es un objeto JSON.'];
  const errores = [];
  for (const c of ['actualizado', 'desde', 'hasta']) {
    if (!esFecha(data[c])) errores.push(`El campo "${c}" no es una fecha válida AAAA-MM-DD (${JSON.stringify(data[c])}).`);
  }
  if (esFecha(data.desde) && esFecha(data.hasta) && data.desde > data.hasta) {
    errores.push(`"desde" (${data.desde}) es posterior a "hasta" (${data.hasta}).`);
  }
  if (!Array.isArray(data.eventos) || data.eventos.length === 0) {
    errores.push('El campo "eventos" tiene que ser una lista con al menos un evento.');
    return errores;
  }
  const vistos = new Set();
  data.eventos.forEach((e, i) => errores.push(...validarEvento(e, i, vistos)));
  return errores;
}

export function prune(data, hoy) {
  if (!esFecha(hoy)) throw new Error(`Fecha de poda inválida: ${hoy}`);
  const eventos = data.eventos
    .filter((e) => e.fin >= hoy && e.ini <= data.hasta)
    .map((e) => structuredClone(e))
    .sort((a, b) => (a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : a.t.localeCompare(b.t, 'es')));
  return { ...structuredClone(data), eventos };
}

/** Eventos que pasan al archivo al podar: los que ya terminaron. */
export function terminados(data, hoy) {
  return data.eventos.filter((e) => e.fin < hoy);
}

const restarDias = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);

/**
 * Archivo de eventos pasados (data/pasados.json): el sitio les mantiene la página
 * unos 30 días con el cartel "Ya pasó". Suma los nuevos terminados y descarta los
 * que terminaron hace más de 30 días.
 */
export function archivar(pasados, nuevos, hoy) {
  const porId = new Map((pasados?.eventos || []).map((e) => [e.id, e]));
  for (const e of nuevos) porId.set(e.id, structuredClone(e));
  const limite = restarDias(hoy, 30);
  const eventos = [...porId.values()].filter((e) => e.fin >= limite).sort((a, b) => (a.fin < b.fin ? -1 : a.fin > b.fin ? 1 : 0));
  return { actualizado: hoy, eventos };
}

/**
 * Avisos (no errores) cuando un evento que ya estaba aparece con otro id: la página
 * /evento/<id>/ cambia de dirección y Google pierde lo que había indexado.
 */
export function avisosIds(anterior, actual) {
  if (!anterior?.eventos) return [];
  const clave = (e) => `${norm(e.t)}|${norm(e.lugarCorto)}`;
  const previos = new Map(anterior.eventos.map((e) => [clave(e), e.id]));
  const ids = new Set(anterior.eventos.map((e) => e.id));
  const avisos = [];
  for (const e of actual.eventos) {
    const antes = previos.get(clave(e));
    if (antes && antes !== e.id && !ids.has(e.id)) avisos.push(`"${e.t}" antes tenía id "${antes}" y ahora "${e.id}". Si es el mismo evento, conservá "${antes}".`);
  }
  return avisos;
}

function leerVersionGit(archivo) {
  try {
    const dir = dirname(resolve(archivo));
    const raiz = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const rel = relative(raiz, resolve(archivo)).split('\\').join('/');
    return JSON.parse(execFileSync('git', ['show', `HEAD:${rel}`], { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }));
  } catch { return null; }
}

function main(argv) {
  const args = argv.slice(2);
  const i = args.indexOf('--prune');
  let hoy = null;
  if (i !== -1) {
    hoy = args[i + 1];
    args.splice(i, 2);
    if (!esFecha(hoy)) { console.error('Uso: --prune AAAA-MM-DD'); return 1; }
  }
  const archivo = args[0];
  if (!archivo) { console.error('Uso: node scripts/validate-events.mjs <archivo> [--prune AAAA-MM-DD]'); return 1; }

  let data;
  try { data = JSON.parse(readFileSync(archivo, 'utf8')); }
  catch (e) { console.error(`No se pudo leer ${archivo}: ${e.message}`); return 1; }

  const errores = validate(data);
  if (errores.length) {
    console.error(`${errores.length} error(es) en ${archivo}:`);
    for (const e of errores) console.error(`- ${e}`);
    return 1;
  }
  for (const a of avisosIds(leerVersionGit(archivo), data)) console.warn(`Aviso: ${a}`);
  if (hoy) {
    const archivoPasados = resolve(dirname(resolve(archivo)), '..', 'data', 'pasados.json');
    let pasados = null;
    try { pasados = JSON.parse(readFileSync(archivoPasados, 'utf8')); } catch { /* todavía no existe */ }
    const nuevo = archivar(pasados, terminados(data, hoy), hoy);
    mkdirSync(dirname(archivoPasados), { recursive: true });
    writeFileSync(archivoPasados, JSON.stringify(nuevo, null, 1) + '\n');
    data = prune(data, hoy);
    writeFileSync(archivo, JSON.stringify(data, null, 1) + '\n');
  }
  console.log(`OK: ${data.eventos.length} eventos`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv);
}
