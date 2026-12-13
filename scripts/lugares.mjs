// Listas fijas de barrios, localidades y categorías. ESM, sin dependencias.
// Las URLs del sitio salen de acá, nunca del texto libre de events.json:
// el agente que actualiza los eventos tiene que elegir valores de estas listas
// (o de sus alias) y el validador frena lo que no encaja.

/** Minúsculas, sin tildes ni signos, espacios simples. */
export function norm(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
export const slug = (s) => norm(s).replace(/ /g, '-');

/* ---------- CABA: los 48 barrios oficiales ---------- */
export const BARRIOS_CABA = [
  'Agronomía', 'Almagro', 'Balvanera', 'Barracas', 'Belgrano', 'Boedo', 'Caballito', 'Chacarita',
  'Coghlan', 'Colegiales', 'Constitución', 'Flores', 'Floresta', 'La Boca', 'La Paternal', 'Liniers',
  'Mataderos', 'Monte Castro', 'Monserrat', 'Nueva Pompeya', 'Núñez', 'Palermo', 'Parque Avellaneda',
  'Parque Chacabuco', 'Parque Chas', 'Parque Patricios', 'Puerto Madero', 'Recoleta', 'Retiro',
  'Saavedra', 'San Cristóbal', 'San Nicolás', 'San Telmo', 'Vélez Sarsfield', 'Versalles',
  'Villa Crespo', 'Villa del Parque', 'Villa Devoto', 'Villa General Mitre', 'Villa Lugano',
  'Villa Luro', 'Villa Ortúzar', 'Villa Pueyrredón', 'Villa Real', 'Villa Riachuelo',
  'Villa Santa Rita', 'Villa Soldati', 'Villa Urquiza',
];

/** Nombres de uso común que no son barrios oficiales, con el barrio al que pertenecen.
 *  Solo los que no dejan dudas: "Costanera" o "Costanera Norte" no están porque
 *  cruzan varios barrios (elegí el barrio por la dirección). */
export const ALIAS_CABA = {
  'Microcentro': 'San Nicolás', 'Centro': 'San Nicolás', 'Tribunales': 'San Nicolás',
  'Abasto': 'Balvanera', 'Once': 'Balvanera',
  'Costanera Sur': 'Puerto Madero',
  'Palermo Soho': 'Palermo', 'Palermo Hollywood': 'Palermo', 'Palermo Chico': 'Palermo',
  'Palermo Viejo': 'Palermo', 'Las Cañitas': 'Palermo', 'Botánico': 'Palermo',
  'Barrio Norte': 'Recoleta',
  'Bajo Belgrano': 'Belgrano', 'Belgrano R': 'Belgrano', 'Belgrano C': 'Belgrano',
  'Montserrat': 'Monserrat', 'Paternal': 'La Paternal', 'Boca': 'La Boca', 'Pompeya': 'Nueva Pompeya',
  'Villa Pueyrredon': 'Villa Pueyrredón',
};

/* ---------- Zona norte: partidos y sus localidades ---------- */
export const PARTIDOS = [
  { nombre: 'Vicente López', localidades: ['Vicente López', 'Olivos', 'La Lucila', 'Florida', 'Florida Oeste', 'Munro', 'Carapachay', 'Villa Martelli', 'Villa Adelina'] },
  { nombre: 'San Isidro', localidades: ['San Isidro', 'Martínez', 'Acassuso', 'Beccar', 'Boulogne', 'Villa Adelina'] },
  { nombre: 'San Fernando', localidades: ['San Fernando', 'Victoria', 'Virreyes'] },
  { nombre: 'Tigre', localidades: ['Tigre', 'Nordelta', 'Don Torcuato', 'General Pacheco', 'Benavídez', 'Rincón de Milberg', 'El Talar', 'Troncos del Talar'] },
  { nombre: 'Escobar', localidades: ['Belén de Escobar', 'Ingeniero Maschwitz', 'Garín', 'Matheu'] },
  { nombre: 'Pilar', localidades: ['Pilar', 'Del Viso', 'Manuel Alberti', 'Villa Rosa', 'Fátima', 'Presidente Derqui'] },
];
export const ALIAS_NORTE = {
  'Boulogne Sur Mer': 'Boulogne', 'Pacheco': 'General Pacheco', 'Escobar': 'Belén de Escobar',
  'Maschwitz': 'Ingeniero Maschwitz', 'Derqui': 'Presidente Derqui', 'Delta': 'Tigre', 'Delta de Tigre': 'Tigre',
};

/** Valor especial para eventos sin un lugar único (varias sedes, "iglesias de la Ciudad"). */
export const VARIOS = 'Varios';

/* Barrios y localidades que tienen página propia aunque en una quincena haya pocos planes
 * (los de docs/GUSTOS.md). El resto aparece cuando tiene al menos un evento. */
export const FOCO_CABA = ['Palermo', 'Recoleta', 'Retiro', 'Belgrano', 'Núñez', 'Saavedra', 'Villa Urquiza', 'Colegiales', 'Villa Crespo', 'San Telmo'];

/* ---------- índices ---------- */
const CABA_POR_NORM = new Map();
for (const b of BARRIOS_CABA) CABA_POR_NORM.set(norm(b), b);
for (const [a, b] of Object.entries(ALIAS_CABA)) CABA_POR_NORM.set(norm(a), b);

const LOC_POR_NORM = new Map(); // norm(localidad o alias) -> nombre oficial
const PARTIDOS_DE = new Map(); // nombre oficial -> [partidos]
for (const p of PARTIDOS) {
  for (const l of p.localidades) {
    LOC_POR_NORM.set(norm(l), l);
    PARTIDOS_DE.set(l, [...(PARTIDOS_DE.get(l) || []), p.nombre]);
  }
}
for (const [a, l] of Object.entries(ALIAS_NORTE)) LOC_POR_NORM.set(norm(a), l);

/**
 * Ubica un evento. Devuelve {zona, barrio, partido, varios} con nombres oficiales,
 * o {error} con un mensaje para el validador.
 *  - CABA: barrio = uno de los 48 (o alias), partido = null.
 *  - Zona norte: barrio = localidad oficial, partido = su partido. Si la localidad
 *    está en dos partidos (Villa Adelina), decide "muni"; sin "muni", el primero.
 */
export function ubicar(e) {
  const b = e?.barrio;
  if (typeof b !== 'string' || !b.trim()) return { error: 'falta el campo "barrio".' };
  if (norm(b) === norm(VARIOS)) return { zona: e.zona, barrio: VARIOS, partido: null, varios: true };
  const enCaba = CABA_POR_NORM.get(norm(b));
  const enNorte = LOC_POR_NORM.get(norm(b));
  if (e.zona === 'CABA') {
    if (enCaba) return { zona: 'CABA', barrio: enCaba, partido: null, varios: false };
    if (enNorte) return { error: `"${b}" es de zona norte pero el evento dice zona "CABA".` };
    return { error: `"${b}" no es un barrio de CABA. Usá uno de los 48 barrios oficiales (por ejemplo "San Nicolás" en vez de "Microcentro"), o "${VARIOS}" si el evento no tiene un lugar único.` };
  }
  if (e.zona === 'Zona norte') {
    if (enNorte) {
      const partidos = PARTIDOS_DE.get(enNorte);
      const partido = partidos.length > 1 && partidos.includes(e.muni) ? e.muni : partidos[0];
      return { zona: 'Zona norte', barrio: enNorte, partido, varios: false };
    }
    if (enCaba) return { error: `"${b}" es un barrio de CABA pero el evento dice zona "Zona norte".` };
    return { error: `"${b}" no es una localidad de zona norte de la lista (${PARTIDOS.map((p) => p.nombre).join(', ')}). Usá la localidad (por ejemplo "Olivos" o "Martínez") o "${VARIOS}".` };
  }
  return { error: `la zona tiene que ser "CABA" o "Zona norte" (vino ${JSON.stringify(e.zona)}).` };
}

/* ---------- categorías ---------- */
/** Tipos de plan: cada categoría pertenece a uno solo. El slug es la URL /planes/<slug>/. */
export const TIPOS = [
  { slug: 'musica-y-recitales', nombre: 'Música y recitales', titulo: 'Recitales y música en vivo', cats: ['Música', 'Recital', 'Concierto'] },
  { slug: 'teatro-danza-y-humor', nombre: 'Teatro, danza y humor', titulo: 'Teatro, danza y humor', cats: ['Teatro', 'Danza', 'Baile', 'Humor'] },
  { slug: 'cine', nombre: 'Cine', titulo: 'Cine y funciones especiales', cats: ['Cine'] },
  { slug: 'muestras-y-museos', nombre: 'Muestras, museos y libros', titulo: 'Muestras, museos y libros', cats: ['Muestras', 'Museo y paseo', 'Arte y libros'] },
  { slug: 'gastronomia-y-ferias', nombre: 'Gastronomía y ferias', titulo: 'Gastronomía, ferias y catas', cats: ['Gastronomía', 'Feria', 'Cata'] },
  { slug: 'salidas-distintas', nombre: 'Salidas distintas', titulo: 'Fiestas y salidas distintas', cats: ['Fiesta', 'Alternativo', 'Juegos'] },
  { slug: 'aire-libre-y-deporte', nombre: 'Aire libre y deporte', titulo: 'Planes al aire libre y deporte', cats: ['Paseo', 'Ambiente', 'Running', 'Deporte'] },
  { slug: 'festivales-y-talleres', nombre: 'Festivales, fiestas de fin de año y talleres', titulo: 'Festivales, fin de año y talleres', cats: ['Festival', 'Navidad', 'Taller'] },
];
export const CATEGORIAS = TIPOS.flatMap((t) => t.cats);
const CAT_POR_NORM = new Map(CATEGORIAS.map((c) => [norm(c), c]));
const TIPO_DE = new Map(TIPOS.flatMap((t) => t.cats.map((c) => [c, t])));

/** Nombre oficial de la categoría (tolera tildes y mayúsculas) o null. */
export const categoria = (cat) => CAT_POR_NORM.get(norm(cat)) || null;
/** Tipo de plan de una categoría oficial. */
export const tipoDe = (cat) => TIPO_DE.get(categoria(cat)) || null;
