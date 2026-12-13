/* Service worker de Eventos.
 * Subir VERSION cada vez que cambie el shell (HTML/CSS/JS/iconos) para forzar la actualizacion.
 * events.json no necesita cambio de version: va network-first.
 */
const VERSION = 'eventos-v11';
const SHELL_CACHE = `shell-${VERSION}`;
const DATA_CACHE = 'data-v1';
const FONT_CACHE = 'fonts-v1';
const KEEP = [SHELL_CACHE, DATA_CACHE, FONT_CACHE];

const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // cache: 'reload' evita llenar el precache con copias viejas del cache HTTP
      await cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })));
      // Datos: intento de precarga, sin bloquear la instalacion si falla
      try {
        const res = await fetch('./events.json', { cache: 'no-store' });
        if (res.ok) await (await caches.open(DATA_CACHE)).put('./events.json', res);
      } catch (_) { /* sin red: se cachea en el primer fetch */ }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => !KEEP.includes(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin && url.pathname.endsWith('/events.json')) {
    event.respondWith(networkFirst(req));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(event, req));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // El shell de la app sale del cache. Las páginas del sitio (/barrio/..., /evento/..., /hoy/)
  // y el resto de archivos van por la red, para no mostrar agendas viejas.
  if (SHELL_PATHS.has(url.pathname)) {
    event.respondWith(cacheFirst(req));
  } else if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match('./index.html')) || Response.error()));
  }
});

const SHELL_PATHS = new Set(SHELL.map((u) => new URL(u, self.location).pathname));

// Una sola clave para events.json (ignora ?v=... u otros query params de cache-busting)
const DATA_KEY = new URL('./events.json', self.location).href;

async function networkFirst(req) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const res = await fetch(req, { cache: 'no-store' });
    if (res.ok) await cache.put(DATA_KEY, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(DATA_KEY);
    if (cached) return cached;
    throw err;
  }
}

async function staleWhileRevalidate(event, req) {
  const cache = await caches.open(FONT_CACHE);
  const cached = await cache.match(req);
  const network = fetch(req)
    .then((res) => {
      // res.ok o respuesta opaca (no-cors): ambas sirven para fuentes
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    })
    .catch(() => undefined);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const res = await network;
  return res || Response.error();
}

async function cacheFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch (err) {
    if (req.mode === 'navigate') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    throw err;
  }
}
