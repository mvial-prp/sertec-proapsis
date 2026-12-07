/* Service worker: guarda la app en el teléfono para abrirla sin señal
   y envía las actas pendientes en segundo plano (Android). */
importScripts('config.js', 'sync.js');
const CACHE = 'sertec-' + self.SERTEC_VERSION;
const ARCHIVOS = ['./', 'index.html', 'app.js', 'sync.js', 'config.js', 'manifest.webmanifest',
  'lib/jspdf.umd.min.js', 'img/logo.png', 'img/logo-pdf.jpg', 'img/icon-192.png', 'img/icon-512.png',
  'img/icon-maskable-512.png', 'img/apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARCHIVOS); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('message', function (e) { if (e.data === 'activar') self.skipWaiting(); });
self.addEventListener('fetch', function (e) {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // el motor siempre va a la red
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(function (r) {
    return r || fetch(e.request).catch(function () { return caches.match('index.html'); });
  }));
});
self.addEventListener('sync', function (e) {
  if (e.tag === 'enviar-actas') e.waitUntil(self.SERTEC.sincronizar().then(function (r) {
    if (r.pendientes && !r.enviados) throw new Error('reintentar');   // el navegador reintenta más tarde
  }));
});
