// Ripiano: l'app si apre anche senza rete. I cataloghi restano nella cache dell'app (IndexedDB), qui solo pagina, script e stili.
const V = 'ripiano-dfb60592a5', SHELL = ["./", "app.js?v=dfb60592a5", "scopri.js?v=dfb60592a5", "extra.js?v=dfb60592a5", "numeri.js?v=dfb60592a5", "importa.js?v=dfb60592a5", "standalone.js?v=dfb60592a5", "scopri.css?v=dfb60592a5", "motion.css?v=dfb60592a5", "extra.css?v=dfb60592a5", "standalone.css?v=dfb60592a5", "stasera.js?v=dfb60592a5", "stasera.css?v=dfb60592a5", "calendario.js?v=dfb60592a5", "calendario.css?v=dfb60592a5", "anno.js?v=dfb60592a5", "anno.css?v=dfb60592a5", "tavolo.js?v=dfb60592a5", "tavolo.css?v=dfb60592a5", "cerca.js?v=dfb60592a5", "cerca.css?v=dfb60592a5", "liste.js?v=dfb60592a5", "liste.css?v=dfb60592a5", "traguardi.js?v=dfb60592a5", "traguardi.css?v=dfb60592a5", "guida.js?v=dfb60592a5", "guida.css?v=dfb60592a5", "uscite.js?v=dfb60592a5", "uscite.css?v=dfb60592a5", "wow.js?v=dfb60592a5", "wow.css?v=dfb60592a5", "manifest.webmanifest", "icon-192.png"];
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
