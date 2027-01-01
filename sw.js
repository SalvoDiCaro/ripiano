// Ripiano: l'app si apre anche senza rete. I cataloghi restano nella cache dell'app (IndexedDB), qui solo pagina, script e stili.
const V = 'ripiano-53b0e600c4', SHELL = ["./", "app.js?v=53b0e600c4", "scopri.js?v=53b0e600c4", "extra.js?v=53b0e600c4", "numeri.js?v=53b0e600c4", "importa.js?v=53b0e600c4", "standalone.js?v=53b0e600c4", "scopri.css?v=53b0e600c4", "motion.css?v=53b0e600c4", "extra.css?v=53b0e600c4", "standalone.css?v=53b0e600c4", "stasera.js?v=53b0e600c4", "stasera.css?v=53b0e600c4", "calendario.js?v=53b0e600c4", "calendario.css?v=53b0e600c4", "anno.js?v=53b0e600c4", "anno.css?v=53b0e600c4", "tavolo.js?v=53b0e600c4", "tavolo.css?v=53b0e600c4", "cerca.js?v=53b0e600c4", "cerca.css?v=53b0e600c4", "liste.js?v=53b0e600c4", "liste.css?v=53b0e600c4", "traguardi.js?v=53b0e600c4", "traguardi.css?v=53b0e600c4", "guida.js?v=53b0e600c4", "guida.css?v=53b0e600c4", "uscite.js?v=53b0e600c4", "uscite.css?v=53b0e600c4", "wow.js?v=53b0e600c4", "wow.css?v=53b0e600c4", "manifest.webmanifest", "icon-192.png"];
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
