// Ripiano: l'app si apre anche senza rete. I cataloghi restano nella cache dell'app (IndexedDB), qui solo pagina, script e stili.
const V = 'ripiano-d4b44756cf', SHELL = ["./", "app.js?v=d4b44756cf", "scopri.js?v=d4b44756cf", "extra.js?v=d4b44756cf", "numeri.js?v=d4b44756cf", "importa.js?v=d4b44756cf", "standalone.js?v=d4b44756cf", "scopri.css?v=d4b44756cf", "motion.css?v=d4b44756cf", "extra.css?v=d4b44756cf", "standalone.css?v=d4b44756cf", "stasera.js?v=d4b44756cf", "stasera.css?v=d4b44756cf", "calendario.js?v=d4b44756cf", "calendario.css?v=d4b44756cf", "anno.js?v=d4b44756cf", "anno.css?v=d4b44756cf", "tavolo.js?v=d4b44756cf", "tavolo.css?v=d4b44756cf", "wow.js?v=d4b44756cf", "wow.css?v=d4b44756cf", "manifest.webmanifest", "icon-192.png"];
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
