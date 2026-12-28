// Service worker del Dashboard AMD: permite instalarlo como app y abrirlo sin internet.
// Solo guarda el "cascarón" (página, íconos y librerías). Los datos NO pasan por aquí:
// los guarda Firestore en el dispositivo, y únicamente después de iniciar sesión.
const VERSION = 'v1';
const PREFIJO = 'amd-shell:' + new URL(self.registration.scope).pathname + ':';
const CACHE = PREFIJO + VERSION;
const PAGINA = './index.html';
const PROPIOS = [PAGINA, './manifest.json', './icon-192.png', './icon-512.png'];
const LIBRERIAS = [
  'https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js',
  'https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];

async function guardar(cache, url, opciones){
  const r = await fetch(url, opciones);
  if(!r.ok) throw new Error(url + ' ' + r.status);
  await cache.put(url, r);
}
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(PROPIOS.map(u => guardar(cache, u, { cache: 'no-cache' })));
    // Si alguna librería falla ahora, se guarda la próxima vez que se use.
    await Promise.allSettled(LIBRERIAS.map(u => guardar(cache, u, { mode: 'cors', credentials: 'omit' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for(const k of await caches.keys()) if(k.startsWith(PREFIJO) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Página: primero internet (para recibir cambios); si no hay o tarda más de 5 s, la copia guardada.
async function pagina(event){
  const cache = await caches.open(CACHE);
  const red = fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(async r => { if(r.ok) await cache.put(PAGINA, r.clone()); return r; });
  event.waitUntil(red.catch(() => {}));
  const espera = new Promise(res => setTimeout(res, 5000, null));
  const r = await Promise.race([red.catch(() => null), espera]);
  if(r && r.ok) return r;
  return (await cache.match(PAGINA)) || red;
}
async function libreria(url){
  const cache = await caches.open(CACHE);
  const c = await cache.match(url); if(c) return c;
  const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if(r.ok) await cache.put(url, r.clone());
  return r;
}
async function propio(request){
  const cache = await caches.open(CACHE);
  try{ return await fetch(request); }catch(e){ const c = await cache.match(request, { ignoreSearch: true }); if(c) return c; throw e; }
}
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if(request.method !== 'GET') return;
  const url = new URL(request.url), base = new URL(self.registration.scope).pathname;
  if(request.mode === 'navigate'){
    if(url.origin === location.origin && (url.pathname === base || url.pathname === base + 'index.html')) event.respondWith(pagina(event));
    return;
  }
  if(LIBRERIAS.includes(request.url)){ event.respondWith(libreria(request.url)); return; }
  if(url.origin === location.origin && PROPIOS.some(p => new URL(p, self.registration.scope).pathname === url.pathname)) event.respondWith(propio(request));
});
