// Ripiano: l'app si apre anche senza rete. I cataloghi restano nella cache dell'app (IndexedDB), qui solo pagina, script e stili.
const V = 'ripiano-fbeac751ee', SHELL = ["./", "app.js?v=fbeac751ee", "scopri.js?v=fbeac751ee", "extra.js?v=fbeac751ee", "numeri.js?v=fbeac751ee", "importa.js?v=fbeac751ee", "standalone.js?v=fbeac751ee", "scopri.css?v=fbeac751ee", "motion.css?v=fbeac751ee", "extra.css?v=fbeac751ee", "standalone.css?v=fbeac751ee", "stasera.js?v=fbeac751ee", "stasera.css?v=fbeac751ee", "calendario.js?v=fbeac751ee", "calendario.css?v=fbeac751ee", "anno.js?v=fbeac751ee", "anno.css?v=fbeac751ee", "tavolo.js?v=fbeac751ee", "tavolo.css?v=fbeac751ee", "cerca.js?v=fbeac751ee", "cerca.css?v=fbeac751ee", "liste.js?v=fbeac751ee", "liste.css?v=fbeac751ee", "traguardi.js?v=fbeac751ee", "traguardi.css?v=fbeac751ee", "guida.js?v=fbeac751ee", "guida.css?v=fbeac751ee", "uscite.js?v=fbeac751ee", "uscite.css?v=fbeac751ee", "wow.js?v=fbeac751ee", "wow.css?v=fbeac751ee", "manifest.webmanifest", "icon-192.png"];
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
