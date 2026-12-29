// Ripiano: l'app si apre anche senza rete. I cataloghi restano nella cache dell'app (IndexedDB), qui solo pagina, script e stili.
const V = 'ripiano-7081937bc0', SHELL = ["./", "index.html", "app.js", "scopri.js", "extra.js", "numeri.js", "importa.js", "standalone.js", "scopri.css", "motion.css", "extra.css", "standalone.css", "manifest.webmanifest", "icon-192.png"];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\.txt(\.gz)?$/.test(u.pathname)) return;
  e.respondWith(caches.open(V).then(async c => {
    // prima la rete (sempre la versione più recente), con 3 secondi di attesa; senza rete, la copia salvata
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    return Promise.race([net.catch(() => hit), new Promise(z => setTimeout(() => z(hit), 3000))]);
  }));
});
