// Ripiano: l'app si apre anche senza rete. I cataloghi restano nella cache dell'app (IndexedDB), qui solo pagina, script e stili.
const V = 'ripiano-ef9a3c6808', SHELL = ["./", "app.js?v=ef9a3c6808", "scopri.js?v=ef9a3c6808", "extra.js?v=ef9a3c6808", "numeri.js?v=ef9a3c6808", "importa.js?v=ef9a3c6808", "standalone.js?v=ef9a3c6808", "scopri.css?v=ef9a3c6808", "motion.css?v=ef9a3c6808", "extra.css?v=ef9a3c6808", "standalone.css?v=ef9a3c6808", "stasera.js?v=ef9a3c6808", "stasera.css?v=ef9a3c6808", "calendario.js?v=ef9a3c6808", "calendario.css?v=ef9a3c6808", "anno.js?v=ef9a3c6808", "anno.css?v=ef9a3c6808", "tavolo.js?v=ef9a3c6808", "tavolo.css?v=ef9a3c6808", "cerca.js?v=ef9a3c6808", "cerca.css?v=ef9a3c6808", "liste.js?v=ef9a3c6808", "liste.css?v=ef9a3c6808", "traguardi.js?v=ef9a3c6808", "traguardi.css?v=ef9a3c6808", "guida.js?v=ef9a3c6808", "guida.css?v=ef9a3c6808", "wow.js?v=ef9a3c6808", "wow.css?v=ef9a3c6808", "manifest.webmanifest", "icon-192.png"];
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
