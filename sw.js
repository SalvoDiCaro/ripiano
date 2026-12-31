// Ripiano: l'app si apre anche senza rete. I cataloghi restano nella cache dell'app (IndexedDB), qui solo pagina, script e stili.
const V = 'ripiano-7bce415f68', SHELL = ["./", "app.js?v=7bce415f68", "scopri.js?v=7bce415f68", "extra.js?v=7bce415f68", "numeri.js?v=7bce415f68", "importa.js?v=7bce415f68", "standalone.js?v=7bce415f68", "scopri.css?v=7bce415f68", "motion.css?v=7bce415f68", "extra.css?v=7bce415f68", "standalone.css?v=7bce415f68", "stasera.js?v=7bce415f68", "stasera.css?v=7bce415f68", "calendario.js?v=7bce415f68", "calendario.css?v=7bce415f68", "anno.js?v=7bce415f68", "anno.css?v=7bce415f68", "tavolo.js?v=7bce415f68", "tavolo.css?v=7bce415f68", "wow.js?v=7bce415f68", "wow.css?v=7bce415f68", "manifest.webmanifest", "icon-192.png"];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
// solo le cache di Ripiano: sullo stesso indirizzo possono esserci altre app
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ripiano-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\.txt(\.gz)?$|\/sw\.js$/.test(u.pathname)) return;
  e.respondWith(caches.open(V).then(async c => {
    const keep = r => { if (r.ok) c.put(e.request, r.clone()); return r; };
    if (u.searchParams.has('v')) return (await c.match(e.request)) || fetch(e.request).then(keep); // file con la versione nell'indirizzo: non cambiano mai
    // pagina: prima la rete, con 3 secondi di attesa; senza rete, la copia salvata
    const hit = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    const net = fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request.mode === 'navigate' ? './' : e.request, r.clone()); return r; });
    if (!hit) return net;
    return Promise.race([net.catch(() => hit), new Promise(z => setTimeout(() => z(hit), 3000))]);
  }));
});
