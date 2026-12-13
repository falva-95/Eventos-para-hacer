import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, prune, archivar, avisosIds } from './validate-events.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const samplePath = join(here, '..', 'public', 'events.json');
const cliPath = join(here, 'validate-events.mjs');
const loadSample = () => JSON.parse(readFileSync(samplePath, 'utf8'));

function ev(over = {}) {
  return {
    id: 'evento-a', t: 'Evento A', zona: 'CABA', lugarCorto: 'Plaza', cat: 'Festival',
    ini: '2026-12-10', fin: '2026-12-10', cuando: 'Jueves 10', lugar: 'Plaza X',
    dir: 'Calle 1', barrio: 'Palermo', precio: 'gratis', precioTxt: 'Gratis.', res: 'Resumen', desc: 'Descripción',
    prog: [['18 h', 'Show']], nota: '', fuentes: [['https://example.com/a', 'Fuente A']],
    ...over,
  };
}
function data(eventos, over = {}) {
  return { actualizado: '2026-12-05', desde: '2026-12-05', hasta: '2027-01-04', zonas: 'CABA', nota: '', eventos, ...over };
}
const hasErrorFor = (errs, id, re) => errs.some((e) => e.includes(id) && re.test(e));

test('el archivo real de ejemplo es válido', () => {
  assert.deepEqual(validate(loadSample()), []);
});

test('un evento mínimo correcto es válido', () => {
  assert.deepEqual(validate(data([ev()])), []);
});

test('falta un campo obligatorio', () => {
  const e = ev(); delete e.lugar;
  const errs = validate(data([e]));
  assert.ok(hasErrorFor(errs, 'evento-a', /lugar/), errs.join('\n'));
});

test('campo obligatorio vacío', () => {
  const errs = validate(data([ev({ t: '  ' })]));
  assert.ok(hasErrorFor(errs, 'evento-a', /\bt\b/), errs.join('\n'));
});

test('id duplicado', () => {
  const errs = validate(data([ev(), ev({ t: 'Otro' })]));
  assert.ok(hasErrorFor(errs, 'evento-a', /duplicad/i), errs.join('\n'));
});

test('id con formato inválido', () => {
  const errs = validate(data([ev({ id: 'Evento A' })]));
  assert.ok(hasErrorFor(errs, 'Evento A', /id/), errs.join('\n'));
});

test('precio inválido', () => {
  const errs = validate(data([ev({ precio: 'barato' })]));
  assert.ok(hasErrorFor(errs, 'evento-a', /precio/), errs.join('\n'));
});

test('ini posterior a fin', () => {
  const errs = validate(data([ev({ ini: '2026-12-12', fin: '2026-12-10' })]));
  assert.ok(hasErrorFor(errs, 'evento-a', /ini/), errs.join('\n'));
});

test('fecha inexistente', () => {
  const errs = validate(data([ev({ ini: '2026-02-30', fin: '2026-03-01' })]));
  assert.ok(hasErrorFor(errs, 'evento-a', /ini/), errs.join('\n'));
});

test('fuente sin http(s)', () => {
  const errs = validate(data([ev({ fuentes: [['ftp://example.com', 'X']] })]));
  assert.ok(hasErrorFor(errs, 'evento-a', /fuente/i), errs.join('\n'));
});

test('fuentes vacías', () => {
  const errs = validate(data([ev({ fuentes: [] })]));
  assert.ok(hasErrorFor(errs, 'evento-a', /fuentes/), errs.join('\n'));
});

test('prog mal formado', () => {
  const errs = validate(data([ev({ prog: [['solo uno']] })]));
  assert.ok(hasErrorFor(errs, 'evento-a', /prog/), errs.join('\n'));
});

test('nota debe ser string (puede ser vacía)', () => {
  const e = ev(); delete e.nota;
  assert.ok(hasErrorFor(validate(data([e])), 'evento-a', /nota/));
});

test('pill y muni opcionales deben ser string si están', () => {
  assert.deepEqual(validate(data([ev({ pill: 'Gratis', zona: 'Zona norte', barrio: 'Martínez', muni: 'San Isidro' })])), []);
  assert.ok(hasErrorFor(validate(data([ev({ pill: 3 })])), 'evento-a', /pill/));
});

test('encabezado: fechas inválidas y desde > hasta', () => {
  assert.ok(validate(data([ev()], { actualizado: '5/12/2026' })).some((e) => /actualizado/.test(e)));
  assert.ok(validate(data([ev()], { desde: '2027-02-01' })).some((e) => /desde/.test(e)));
});

test('eventos vacío o no array', () => {
  assert.ok(validate(data([])).some((e) => /eventos/.test(e)));
  assert.ok(validate({ ...data([]), eventos: null }).some((e) => /eventos/.test(e)));
});

test('prune saca pasados y posteriores a hasta, y ordena por ini y t', () => {
  const d = data([
    ev({ id: 'b', t: 'Beta', ini: '2026-12-08', fin: '2026-12-08' }),
    ev({ id: 'pasado', ini: '2026-12-01', fin: '2026-12-04' }),
    ev({ id: 'en-curso', ini: '2026-12-01', fin: '2026-12-06' }),
    ev({ id: 'a', t: 'Alfa', ini: '2026-12-08', fin: '2026-12-09' }),
    ev({ id: 'lejano', ini: '2027-01-05', fin: '2027-01-05' }),
    ev({ id: 'ultimo', ini: '2027-01-04', fin: '2027-01-04' }),
  ]);
  const out = prune(d, '2026-12-05');
  assert.deepEqual(out.eventos.map((e) => e.id), ['en-curso', 'a', 'b', 'ultimo']);
  assert.equal(out.hasta, d.hasta);
});

test('prune no muta la entrada', () => {
  const d = data([ev({ id: 'z', ini: '2026-12-09', fin: '2026-12-09' }), ev({ id: 'pasado', ini: '2026-12-01', fin: '2026-12-01' })]);
  const copia = structuredClone(d);
  const out = prune(d, '2026-12-05');
  assert.deepEqual(d, copia);
  assert.notEqual(out, d);
  assert.notEqual(out.eventos, d.eventos);
});

test('CLI: archivo válido imprime OK y sale con 0', () => {
  const out = execFileSync(process.execPath, [cliPath, samplePath], { encoding: 'utf8' });
  assert.match(out, /^OK: \d+ eventos/m);
});

test('CLI: archivo inválido sale con 1 y no escribe con --prune', () => {
  const dir = mkdtempSync(join(tmpdir(), 'val-'));
  const f = join(dir, 'e.json');
  const bad = JSON.stringify(data([ev({ precio: 'x' })]));
  writeFileSync(f, bad);
  const r = spawnSync(process.execPath, [cliPath, f, '--prune', '2026-12-05'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /evento-a/);
  assert.equal(readFileSync(f, 'utf8'), bad);
});

test('CLI: --prune reescribe el archivo y archiva los terminados', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'val-'));
  const dir = join(raiz, 'public');
  mkdirSync(dir);
  const f = join(dir, 'e.json');
  writeFileSync(f, JSON.stringify(data([ev({ id: 'x', ini: '2026-12-09', fin: '2026-12-09' }), ev({ id: 'viejo', ini: '2026-12-01', fin: '2026-12-01' })])));
  const r = spawnSync(process.execPath, [cliPath, f, '--prune', '2026-12-05'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /OK: 1 eventos/);
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')).eventos.map((e) => e.id), ['x']);
  const pasados = JSON.parse(readFileSync(join(raiz, 'data', 'pasados.json'), 'utf8'));
  assert.deepEqual(pasados.eventos.map((e) => e.id), ['viejo']);
});

test('barrio: obligatorio, de la lista y coherente con la zona', () => {
  const sinBarrio = ev(); delete sinBarrio.barrio;
  assert.ok(hasErrorFor(validate(data([sinBarrio])), 'evento-a', /barrio/));
  assert.ok(hasErrorFor(validate(data([ev({ barrio: 'Costanera' })])), 'evento-a', /no es un barrio/));
  assert.ok(hasErrorFor(validate(data([ev({ barrio: 'Olivos' })])), 'evento-a', /zona norte/));
  assert.ok(hasErrorFor(validate(data([ev({ zona: 'Zona norte', barrio: 'Villa Urquiza' })])), 'evento-a', /CABA/));
  assert.deepEqual(validate(data([ev({ barrio: 'Microcentro' })])), [], 'alias aceptado');
  assert.deepEqual(validate(data([ev({ barrio: 'nunez' })])), [], 'sin tildes ni mayúsculas');
  assert.deepEqual(validate(data([ev({ barrio: 'Varios' })])), []);
  assert.deepEqual(validate(data([ev({ zona: 'Zona norte', barrio: 'Olivos' })])), []);
});

test('muni: obligatorio en San Isidro y coherente con el partido', () => {
  assert.ok(hasErrorFor(validate(data([ev({ zona: 'Zona norte', barrio: 'Beccar' })])), 'evento-a', /muni/));
  assert.ok(hasErrorFor(validate(data([ev({ zona: 'Zona norte', barrio: 'Olivos', muni: 'San Isidro' })])), 'evento-a', /muni/));
  assert.ok(hasErrorFor(validate(data([ev({ muni: 'San Isidro' })])), 'evento-a', /muni/));
  assert.deepEqual(validate(data([ev({ zona: 'Zona norte', barrio: 'Villa Adelina' })])), [], 'Villa Adelina de Vicente López');
  assert.deepEqual(validate(data([ev({ zona: 'Zona norte', barrio: 'Villa Adelina', muni: 'San Isidro' })])), [], 'Villa Adelina de San Isidro');
});

test('categoría: de la lista cerrada', () => {
  assert.ok(hasErrorFor(validate(data([ev({ cat: 'Sin confirmar' })])), 'evento-a', /categoría/));
  assert.deepEqual(validate(data([ev({ cat: 'musica' })])), []);
});

test('archivar: suma terminados, pisa por id y descarta los de hace más de 30 días', () => {
  const previo = { eventos: [ev({ id: 'muy-viejo', ini: '2026-10-01', fin: '2026-10-01' }), ev({ id: 'a', t: 'Viejo título', fin: '2026-12-01', ini: '2026-12-01' })] };
  const out = archivar(previo, [ev({ id: 'a', ini: '2026-12-01', fin: '2026-12-02' }), ev({ id: 'b', ini: '2026-12-03', fin: '2026-12-03' })], '2026-12-16');
  assert.deepEqual(out.eventos.map((e) => [e.id, e.t]), [['a', 'Evento A'], ['b', 'Evento A']]);
  assert.equal(out.actualizado, '2026-12-16');
});

test('avisosIds: avisa cuando el mismo evento cambia de id', () => {
  const antes = data([ev({ id: 'tango-x', t: 'Tango X', lugarCorto: 'Club' })]);
  assert.equal(avisosIds(antes, data([ev({ id: 'tango-x-2', t: 'Tango X', lugarCorto: 'club' })])).length, 1);
  assert.equal(avisosIds(antes, data([ev({ id: 'tango-x', t: 'Tango X', lugarCorto: 'Club' })])).length, 0);
  assert.equal(avisosIds(null, data([ev()])).length, 0);
});
