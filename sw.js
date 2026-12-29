// Ripiano: l'app si apre anche senza rete. I cataloghi restano nella cache dell'app (IndexedDB), qui solo pagina, script e stili.
const V = 'ripiano-342678bd6d', SHELL = ["./", "index.html", "app.js", "scopri.js", "extra.js", "numeri.js", "importa.js", "standalone.js", "scopri.css", "motion.css", "extra.css", "standalone.css", "manifest.webmanifest", "icon-192.png"];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\.txt(\.gz)?$/.test(u.pathname)) return;
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
