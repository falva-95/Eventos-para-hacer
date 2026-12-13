#!/usr/bin/env node
// Genera los iconos de Planazos (el talón: entrada con troquel que dice "hoy").
// Uso: node scripts/make-icons.mjs   (escribe en public/icons/; usa el Chromium de Playwright
// y la fuente Bricolage Grotesque de Google Fonts para el "hoy").
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Playwright puede estar instalado global (require respeta NODE_PATH; import no).
const { chromium } = createRequire(import.meta.url)('playwright');

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const TEAL = '#0d6b6b', SHADOW = '#0a5050', CREAM = '#f4f1ec', CORAL = '#e2553f';

// Talón en un lienzo de 100x100. scale achica el dibujo (maskable necesita margen).
function talon(scale) {
  const t = `translate(50 50) scale(${scale}) translate(-50 -50) rotate(-9 50 50)`;
  return `
  <defs><mask id="m"><rect width="100" height="100" fill="#fff"/><g transform="${t}">
    <circle cx="16" cy="51" r="5"/><circle cx="84" cy="51" r="5"/><circle cx="63" cy="31" r="3"/><circle cx="63" cy="71" r="3"/>
  </g></mask></defs>
  <g mask="url(#m)"><g transform="${t}">
    <rect x="18" y="34" width="68" height="40" rx="5" fill="${SHADOW}"/>
    <rect x="16" y="31" width="68" height="40" rx="5" fill="${CREAM}"/>
  </g></g>
  <g transform="${t}">
    <line x1="63" y1="35" x2="63" y2="67" stroke="${TEAL}" stroke-width="1.6" stroke-dasharray="2.2 2.6"/>
    <text x="40.5" y="57.5" text-anchor="middle" font-family="Bricolage Grotesque" font-weight="800" font-size="18" fill="${TEAL}">hoy</text>
    <circle cx="73.5" cy="44" r="2.2" fill="${TEAL}"/><circle cx="73.5" cy="51" r="2.2" fill="${TEAL}"/><circle cx="73.5" cy="58" r="2.2" fill="${CORAL}"/>
  </g>`;
}

function svg({ rounded, scale }) {
  const bg = rounded ? `<rect width="100" height="100" rx="22" fill="${TEAL}"/>` : `<rect width="100" height="100" fill="${TEAL}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">${bg}${talon(scale)}</svg>`;
}

const ICONS = [
  { file: 'icon-192.png', size: 192, rounded: true, scale: 1 },
  { file: 'icon-512.png', size: 512, rounded: true, scale: 1 },
  // maskable: el dibujo entra en el círculo seguro del 80% central
  { file: 'icon-maskable-512.png', size: 512, rounded: false, scale: 0.78 },
  // iOS aplica su propia máscara y no admite transparencia
  { file: 'apple-touch-icon.png', size: 180, rounded: false, scale: 1 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<!DOCTYPE html><html><head>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&display=swap" rel="stylesheet">
<style>html,body{margin:0;background:transparent}#c{width:100px;height:100px}</style></head>
<body><div id="c"></div></body></html>`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.load('800 18px "Bricolage Grotesque"'));
const ok = await page.evaluate(() => document.fonts.check('800 18px "Bricolage Grotesque"'));
if (!ok) throw new Error('No cargó Bricolage Grotesque: el "hoy" saldría con otra fuente');
for (const ic of ICONS) {
  await page.setViewportSize({ width: ic.size, height: ic.size });
  await page.evaluate(([html, s]) => { const c = document.getElementById('c'); c.style.width = c.style.height = s + 'px'; c.innerHTML = html; }, [svg(ic), ic.size]);
  await page.locator('#c').screenshot({ path: path.join(OUT, ic.file), omitBackground: ic.rounded });
}
await browser.close();
console.log('Iconos escritos en', OUT);
