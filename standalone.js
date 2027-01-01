'use strict';
/* Ripiano, versione indipendente (fuori da Claude). Caricato dopo tutti gli altri script, SOLO nel sito autonomo.
   - Serie: stagioni, episodi, date e locandina da TVmaze (api.tvmaze.com, senza chiave).
   - Scheda completa: trama da Wikipedia in italiano, regia e cast da Wikidata, personaggi da TVmaze.
   - Immagini: locandine dalle pagine di Wikipedia (film e serie), foto dei giochi da Wikimedia Commons, caricate dal dispositivo quando servono.
   - Dati: restano su questo dispositivo (localStorage); "Copia dei dati" li esporta e li ripristina. */
(function () {
  const TVM = 'https://api.tvmaze.com', SPARQL = 'https://query.wikidata.org/sparql?format=json&query=';
  const KEY = 'ripiano.';
  const ls = { get(k) { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; } catch (e) { return false; } } };
  // richiesta con scadenza: una rete che si blocca a metà non deve lasciare l'app in attesa per sempre
  async function timed(url, opt, ms, read) {
    const c = new AbortController(), out = opt.signal, stop = () => c.abort(), t = setTimeout(stop, ms);
    if (out) { if (out.aborted) c.abort(); else out.addEventListener('abort', stop); }
    try { const r = await fetch(url, Object.assign({}, opt, { signal: c.signal })); return [r, await read(r)]; }
    finally { clearTimeout(t); if (out) out.removeEventListener('abort', stop); }
  }
  async function getJSON(url, signal, head) {
    let r, tx;
    try { [r, tx] = await timed(url, { signal, headers: Object.assign({ Accept: 'application/json' }, head) }, 25000, x => x.text()); }
    catch (e) { if (signal && signal.aborted) throw { code: 'cancelled' }; throw { code: 'net' }; }
    if (r.status === 404) return null;
    if (r.status === 429) throw { code: 'rate_limited' };
    if (!r.ok) throw { code: 'net' };
    try { return JSON.parse(tx); } catch (e) { throw { code: 'invalid_json' }; }
  }
  const strip = s => { try { return (new DOMParser().parseFromString(String(s || ''), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) { return ''; } };
  const isImdb = x => typeof x === 'string' && /^tt\d{5,10}$/.test(x);
  const day = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const isDate = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const https = u => typeof u === 'string' ? u.replace(/^http:\/\//, 'https://') : '';

  // ---------- serie: TVmaze ----------
  function cleanTitle(t) { return String(t || '').split(' / ')[0].replace(/\s*\((\d{4})?\)\s*$/, '').trim(); }
  async function tvFind(title, ctx, signal) {
    if (ctx && Number.isInteger(ctx.tvmaze)) { const s = await getJSON(TVM + '/shows/' + ctx.tvmaze, signal); if (s) return s; }
    const imdb = ctx && (isImdb(ctx.imdb) ? ctx.imdb : isImdb(ctx.id) ? ctx.id : null);
    if (imdb) { const s = await getJSON(TVM + '/lookup/shows?imdb=' + imdb, signal); if (s && s.id) return s; }
    const names = [cleanTitle(title)], ym = String(title || '').match(/\((\d{4})\)\s*$/), year = (ctx && Number(ctx.year)) || (ym ? Number(ym[1]) : 0);
    const near = x => !year || !isDate(x.premiered) || Math.abs(Number(x.premiered.slice(0, 4)) - year) <= 1;
    const alt = String(title || '').split(' / ')[1]; if (alt) names.push(cleanTitle(alt));
    if (ctx && ctx.orig) names.push(String(ctx.orig));
    for (const q of names) { if (!q) continue; const s = await getJSON(TVM + '/singlesearch/shows?q=' + encodeURIComponent(q), signal);
      if (!s || !s.id) continue;
      if (near(s)) return s;
      // omonima di un altro anno: si cerca quella giusta tra i risultati, altrimenti meglio niente che la serie sbagliata
      const l = await getJSON(TVM + '/search/shows?q=' + encodeURIComponent(q), signal), ok = (Array.isArray(l) ? l : []).map(x => x && x.show).find(x => x && x.id && near(x));
      if (ok) return ok;
    }
    return null;
  }
  function tvRaw(s, eps, title) {
    const t = day(), by = {};
    for (const e of Array.isArray(eps) ? eps : []) {
      if (!e || !(e.season > 0) || !(e.number > 0) || (e.type && e.type !== 'regular')) continue;
      (by[e.season] = by[e.season] || []).push(e);
    }
    const seasons = Object.keys(by).map(Number).sort((a, b) => a - b).map(n => {
      const list = by[n].sort((a, b) => a.number - b.number), dates = list.map(e => isDate(e.airdate) ? e.airdate : null), known = dates.filter(Boolean);
      return { n, episodes: list.length, start: known[0] || null, end: known.length === dates.length ? known[known.length - 1] : null, dates };
    });
    const aired = seasons.some(x => x.dates.some(d => d && d <= t));
    const status = s.status === 'Ended' ? 'ended' : aired ? 'running' : 'upcoming';
    const ch = s.webChannel || s.network || {};
    return { found: seasons.length > 0, title: title || s.name, originalTitle: s.name, year: isDate(s.premiered) ? Number(s.premiered.slice(0, 4)) : null, network: ch.name || '', status, seasons, next: null, alternatives: [],
      source: https(s.url), tvmaze: s.id, imdb: s.externals && isImdb(s.externals.imdb) ? s.externals.imdb : undefined, img: s.image ? https(s.image.medium || s.image.original) : undefined };
  }
  async function lookup(title, exact, signal, ctx) {
    const s = await tvFind(title, ctx, signal);
    let alternatives = [];
    if (!exact && !(ctx && ctx.id)) {
      try { const more = await getJSON(TVM + '/search/shows?q=' + encodeURIComponent(cleanTitle(title)), signal);
        alternatives = (more || []).map(x => x && x.show).filter(x => x && x.name && (!s || x.id !== s.id)).slice(0, 4).map(x => x.name + (isDate(x.premiered) ? ' (' + x.premiered.slice(0, 4) + ')' : '')); } catch (e) { if (e && e.code === 'cancelled') throw e; }
    }
    if (!s) return { raw: { found: false, alternatives }, web: true };
    const eps = await getJSON(TVM + '/shows/' + s.id + '/episodes', signal);
    // dal catalogo si tiene il titolo scelto dall'utente; altrimenti quello di TVmaze
    const raw = tvRaw(s, eps, ctx && typeof ctx.name === 'string' && !Array.isArray(ctx.seasons) ? ctx.name : '');
    raw.alternatives = alternatives;
    return { raw, web: true };
  }

  // ---------- scheda completa: Wikidata + Wikipedia + TVmaze ----------
  async function sparql(q, signal) { const d = await getJSON(SPARQL + encodeURIComponent(q), signal); return d && d.results ? d.results.bindings : []; }
  const val = (b, k) => b && b[k] ? b[k].value : '';
  async function wikiFacts(imdb, signal) {
    const q = 'SELECT ?it ?en (GROUP_CONCAT(DISTINCT ?dl; separator="|") AS ?dir) (GROUP_CONCAT(DISTINCT ?cl; separator="|") AS ?cast) WHERE { ?f wdt:P345 "' + imdb + '". ' +
      'OPTIONAL { ?a schema:about ?f; schema:isPartOf <https://it.wikipedia.org/>; schema:name ?it } OPTIONAL { ?b schema:about ?f; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?en } ' +
      'OPTIONAL { ?f wdt:P57 ?d. ?d rdfs:label ?dl FILTER(lang(?dl)="en") } OPTIONAL { ?f wdt:P161 ?c. ?c rdfs:label ?cl FILTER(lang(?cl)="en") } } GROUP BY ?it ?en LIMIT 1';
    const b = (await sparql(q, signal))[0];
    return b ? { it: val(b, 'it'), en: val(b, 'en'), dir: val(b, 'dir').split('|').filter(Boolean), cast: val(b, 'cast').split('|').filter(Boolean) } : null;
  }
  async function wikiSummary(lang, title, signal) {
    if (!title) return null;
    const d = await getJSON('https://' + lang + '.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_')), signal).catch(e => { if (e && e.code === 'cancelled') throw e; return null; });
    return d && d.extract ? { text: d.extract, url: d.content_urls && d.content_urls.desktop ? d.content_urls.desktop.page : '' } : null;
  }
  // la trama vera: la sezione "Trama" della voce di Wikipedia (italiana, poi inglese), accorciata a fine frase
  async function wikiPlot(lang, title, signal) {
    if (!title) return null;
    const d = await getJSON('https://' + lang + '.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=extracts&explaintext=1&exsectionformat=wiki&titles=' + encodeURIComponent(title), signal).catch(e => { if (e && e.code === 'cancelled') throw e; return null; });
    const pg = d && d.query && d.query.pages ? Object.values(d.query.pages)[0] : null, tx = pg && typeof pg.extract === 'string' ? pg.extract : '';
    const m = tx.match(/^==\s*(Trama|Sinossi|Plot|Premise|Synopsis|Plot summary|Overview)\s*==\s*$/mi); if (!m) return null;
    let body = tx.slice(m.index + m[0].length); const end = body.search(/^==[^=]/m); if (end >= 0) body = body.slice(0, end);
    body = body.replace(/^=+.*=+\s*$/gm, ' ').replace(/\s+/g, ' ').trim(); if (body.length < 80) return null;
    if (body.length > 900) { const cut = body.slice(0, 900), i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? ')); body = (i > 300 ? cut.slice(0, i + 1) : cut.replace(/\s+\S*$/, '') + '…'); }
    return { text: body, url: 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent((pg.title || title).replace(/ /g, '_')) };
  }
  async function full(m, signal) {
    const out = { found: true, plot: '', directors: [], cast: [], streaming: [], rent: [], ratings: {}, reviews: [], sources: [] };
    let imdb = isImdb(m.imdb) ? m.imdb : '', tv = null, down = null; // down: la rete o un servizio non rispondono
    if (m.kind !== 'films') {
      try { tv = await tvFind(m.name + (m.alt ? ' / ' + m.alt : ''), { imdb }, signal); } catch (e) { if (e && e.code === 'cancelled') throw e; down = e; }
      if (tv) {
        if (!imdb && tv.externals && isImdb(tv.externals.imdb)) imdb = tv.externals.imdb;
        try { const c = await getJSON(TVM + '/shows/' + tv.id + '/cast', signal); out.cast = (c || []).slice(0, 10).map(x => ({ name: x.person && x.person.name, role: x.character && x.character.name })).filter(x => x.name); } catch (e) { if (e && e.code === 'cancelled') throw e; }
        if (tv.url) out.sources.push(https(tv.url));
      }
    }
    let w = null;
    if (imdb) { try { w = await wikiFacts(imdb, signal); } catch (e) { if (e && e.code === 'cancelled') throw e; down = e; } }
    if (w) {
      out.directors = w.dir.slice(0, 4);
      if (!out.cast.length) out.cast = w.cast.slice(0, 10).map(name => ({ name, role: '' }));
      const s = (await wikiPlot('it', w.it, signal)) || (await wikiSummary('it', w.it, signal)) || (await wikiPlot('en', w.en, signal)) || (await wikiSummary('en', w.en, signal));
      if (s) { out.plot = s.text; if (s.url) out.sources.unshift(s.url); }
    }
    if (!out.plot && tv && tv.summary) out.plot = strip(tv.summary);
    if (!out.plot && !out.cast.length) { if (down) throw down; return { found: false }; }
    return out;
  }

  // ---------- immagini vere sopra le copertine ----------
  const ART = ls.get('art2') || {};            // 'tipo:id' -> indirizzo ('' = cercata, non trovata)
  const TMP = new Set(); // immagini di ripiego trovate mentre BoardGameGeek non rispondeva: valgono solo per questa apertura
  let artDirty = 0;
  if (ls.get('artv') !== 5) { for (const k in ART) if (k.startsWith('games:')) delete ART[k]; ls.set('artv', 5); ls.set('art2', ART); }
  function artSave() { clearTimeout(artDirty); artDirty = setTimeout(() => { const k = Object.keys(ART); if (k.length > 4000) for (const x of k.slice(0, k.length - 4000)) delete ART[x]; if (!TMP.size) { ls.set('art2', ART); return; } const o = Object.assign({}, ART); for (const x of TMP) delete o[x]; ls.set('art2', o); }, 1500); }
  const okImg = u => typeof u === 'string' && /^https:\/\/(upload\.wikimedia\.org|thumb\.wikimedia\.org|commons\.wikimedia\.org|static\.tvmaze\.com|cf\.geekdo-images\.com)\//.test(u);
  // immagine scelta da chi usa l'app per un gioco (foto propria o indirizzo incollato): vince su quelle trovate e si condivide con i dati
  const okOwn = u => typeof u === 'string' && (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u) ? u.length < 120000 : /^https:\/\/[^\s"'<>]{4,600}$/.test(u));
  function ownPic(key) {
    if (!key || !key.startsWith('games:') || typeof S === 'undefined') return '';
    const g = S.games[key.slice(6)]; if (!g) return '';
    return okOwn(g.pic) ? g.pic : okOwn(g.picUrl) ? g.picUrl : '';
  }
  function paint(el, url, own) {
    if (own) { const old = el.querySelector('.sc-art'); if (old && old.dataset.own === url) return; if (old) old.remove(); }
    if (!(own ? okOwn(url) : okImg(url)) || el.querySelector('.sc-art')) return;
    const img = new Image(); img.className = 'sc-art'; img.alt = ''; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    img.onerror = () => { img.remove(); el.classList.remove('has-art'); };
    img.onload = () => el.classList.add('has-art');
    if (own) img.dataset.own = url;
    img.src = url; el.append(img);
  }
  // film e serie: id IMDb -> titolo della pagina inglese di Wikipedia (Wikidata) -> immagine della pagina.
  // giochi: id BoardGameGeek -> foto libera su Commons, altrimenti immagine della pagina inglese di Wikipedia.
  const wait = { tt: new Map(), ti: new Map(), t1: 0, t2: 0, b1: false, b2: false };
  const add = (map, k, key) => { if (!map.has(k)) map.set(k, new Set()); map.get(k).add(key); };
  function askImdb(imdb, key) { add(wait.tt, imdb, key); clearTimeout(wait.t1); wait.t1 = setTimeout(flushImdb, 250); }
  function askPage(title, key) { add(wait.ti, title, key); clearTimeout(wait.t2); wait.t2 = setTimeout(flushPages, 250); }
  function repaint() { document.querySelectorAll('.sc-cov[data-art]').forEach(el => { const u = ART[el.dataset.art]; if (u) paint(el, u); }); }
  async function flushImdb() {
    if (wait.b1) { wait.t1 = setTimeout(flushImdb, 400); return; }
    const ids = [...wait.tt.keys()].slice(0, 40); if (!ids.length) return;
    const keys = new Map(ids.map(i => [i, wait.tt.get(i)])); ids.forEach(i => wait.tt.delete(i));
    wait.b1 = true;
    try {
      const rows = await sparql('SELECT ?id ?en WHERE { VALUES ?id { ' + ids.map(i => '"' + i + '"').join(' ') + ' } ?f wdt:P345 ?id. ?a schema:about ?f; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?en }');
      const en = {}; for (const b of rows) en[val(b, 'id')] = val(b, 'en');
      for (const [imdb, ks] of keys) for (const k of ks) { if (en[imdb]) askPage(en[imdb], k); else ART[k] = ''; }
      artSave();
    } catch (e) { /* rete assente o limite: si riprova quando la copertina torna in vista */ }
    wait.b1 = false;
    if (wait.tt.size) wait.t1 = setTimeout(flushImdb, 600);
  }
  async function flushPages() {
    if (wait.b2) { wait.t2 = setTimeout(flushPages, 400); return; }
    const titles = [...wait.ti.keys()].slice(0, 40); if (!titles.length) return;
    const keys = new Map(titles.map(t => [t, wait.ti.get(t)])); titles.forEach(t => wait.ti.delete(t));
    wait.b2 = true;
    try {
      const d = await getJSON('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=240&pilicense=any&pilimit=50&titles=' + encodeURIComponent(titles.join('|')));
      const back = {}, q = (d && d.query) || {};
      for (const n of q.normalized || []) back[n.to] = n.from;
      for (const n of q.redirects || []) back[n.to] = back[n.from] || n.from;
      const found = {};
      for (const p of Object.values(q.pages || {})) if (p.thumbnail && okImg(p.thumbnail.source)) found[back[p.title] || p.title] = p.thumbnail.source;
      for (const [t, ks] of keys) for (const k of ks) ART[k] = found[t] || '';
      artSave(); repaint();
    } catch (e) {}
    wait.b2 = false;
    if (wait.ti.size) wait.t2 = setTimeout(flushPages, 600);
  }
  // ---------- immagini dei giochi ----------
  // In ordine: foto libera di Wikidata (Commons); immagine della voce di Wikipedia in una delle lingue collegate al gioco;
  // voce di Wikipedia trovata col nome (solo se la descrizione dice che è un gioco); foto su Wikimedia Commons trovata col nome
  // (scatola, tabellone o componenti). Una ricerca alla volta, solo per le copertine in vista; il risultato resta in memoria.
  const WL = ['en', 'it', 'de', 'fr', 'es', 'nl', 'pl', 'ja', 'ru'];
  let gamesP = null;
  function gamesArt() {
    if (gamesP) return gamesP;
    const c = ls.get('gart2');
    if (c && c.t && Date.now() - c.t < 30 * 864e5 && c.img && c.wl) return (gamesP = Promise.resolve(c));
    const empty = { img: {}, wl: {} };
    gamesP = Promise.all([
      sparql('SELECT ?id ?img WHERE { ?g wdt:P2339 ?id; wdt:P18 ?img }').catch(() => []),
      sparql('SELECT ?id ?w ?t WHERE { ?g wdt:P2339 ?id. ?a schema:about ?g; schema:isPartOf ?w; schema:name ?t. FILTER(?w IN (' + WL.map(l => '<https://' + l + '.wikipedia.org/>').join(',') + ')) }').catch(() => [])
    ]).then(([imgs, links]) => {
      if (!imgs.length && !links.length) { gamesP = null; return c && c.img && c.wl ? c : empty; }
      const m = { t: Date.now(), img: {}, wl: {} };
      for (const b of imgs) { const id = val(b, 'id'), f = val(b, 'img').split('Special:FilePath/')[1]; if (f && !m.img[id]) m.img[id] = f; }
      for (const b of links) { const id = val(b, 'id'), l = (val(b, 'w').match(/\/\/([a-z]+)\./) || [])[1], t = val(b, 't'); if (l && t) (m.wl[id] = m.wl[id] || []).push([l, t]); }
      for (const id in m.wl) m.wl[id].sort((x, y) => WL.indexOf(x[0]) - WL.indexOf(y[0]));
      ls.set('gart2', m); return m;
    });
    return gamesP;
  }
  const gnorm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const GAMEW = /\b(game|gioco|spiel|jeu|juego|spel|gra)\b/i;
  async function wikiThumb(lang, title) {
    const d = await getJSON('https://' + lang + '.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=240&pilicense=any&titles=' + encodeURIComponent(title));
    const p = d && d.query && d.query.pages ? Object.values(d.query.pages)[0] : null;
    return p && p.thumbnail && okImg(p.thumbnail.source) ? p.thumbnail.source : '';
  }
  async function wikiByName(name, lang, word) {
    const d = await getJSON('https://' + lang + '.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=5&gsrsearch=' + encodeURIComponent('intitle:"' + name.replace(/"/g, '') + '" ' + word) + '&prop=pageimages|description&piprop=thumbnail&pithumbsize=240&pilicense=any');
    const n = gnorm(name), n0 = gnorm(name.split(/[:\u2013(]/)[0]);
    const ps = Object.values((d && d.query && d.query.pages) || {}).sort((a, b) => a.index - b.index);
    for (const p of ps) {
      const t = gnorm(String(p.title).replace(/\s*\([^)]*\)\s*$/, '')), desc = String(p.description || '');
      if ((t === n || (n0.length >= 5 && t === n0)) && GAMEW.test(desc + ' ' + p.title) && !/video ?game|videospiel|computerspiel/i.test(desc) && p.thumbnail && okImg(p.thumbnail.source)) return p.thumbnail.source;
    }
    return '';
  }
  async function commonsByName(name) {
    const n = gnorm(name.split(/[:\u2013(]/)[0]); if (n.length < 4) return '';
    const d = await getJSON('https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=' + encodeURIComponent('"' + name.split(/[:\u2013(]/)[0].replace(/"/g, '').trim() + '" game filetype:bitmap') + '&prop=imageinfo|categories&iiprop=url|mime&iiurlwidth=240&cllimit=500&clshow=!hidden');
    const ps = Object.values((d && d.query && d.query.pages) || {}).sort((a, b) => a.index - b.index);
    // la foto deve parlare di un gioco: una parola da gioco nel nome del file o in una categoria, oppure una categoria col nome del gioco
    const GW = /\b(game|games|spiel|spiele|brettspiel|kartenspiel|board|boardgame|boardgames|jeu|jeux|gioco|giochi|juego|card game|tabletop|meeple|meeples|spel)\b/;
    for (const p of ps) {
      const f = gnorm(String(p.title).replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '')), ii = p.imageinfo && p.imageinfo[0];
      if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime || '') || !okImg(ii.thumburl)) continue;
      if (!f.includes(n)) continue;
      const cats = (p.categories || []).map(c => gnorm(String(c.title).replace(/^Category:/, '')));
      if (!GW.test(f) && !cats.some(c => GW.test(c) || c === n || c.replace(/ (board |card )?(game|spiel)$/, '') === n)) continue;
      return ii.thumburl;
    }
    return '';
  }
  // Prima di tutto la scatola da BoardGameGeek, chiesta alla nostra funzione su Supabase (il codice d'accesso resta là): fino a 20 giochi
  // per richiesta, e ogni gioco una volta sola. Se BGG non risponde o non ha l'immagine si passa alle fonti libere qui sotto.
  const bq = { map: new Map(), t: 0, off: 0 };
  function askGame(id, key, name) {
    if (gq.seen.has(key)) return; gq.seen.add(key);
    if (Date.now() < bq.off || !/^\d{1,7}$/.test(id)) { free(id, key, name); return; }
    bq.map.set(id, [key, name]); clearTimeout(bq.t); bq.t = setTimeout(bggRun, 200);
  }
  function free(id, key, name, tmp) { if (ART[key]) return; gq.list.push([id, key, name, tmp]); gameRun(); }
  async function bggRun() {
    const part = [...bq.map].slice(0, 20); if (!part.length) return;
    for (const [id] of part) bq.map.delete(id);
    if (bq.map.size) bq.t = setTimeout(bggRun, 300);
    let d = null;
    try { d = await getJSON(SB.url + '/functions/v1/bgg-img?ids=' + part.map(x => x[0]).join(','), undefined, { apikey: SB.key }); } catch (e) {}
    const img = (d && d.img) || {}, down = !d || !!d.wait; let ok = 0;
    if (down) bq.off = Date.now() + 120000; // non disponibile: per due minuti solo fonti libere
    for (const [id, [key, name]] of part) {
      if (okImg(img[id])) { ART[key] = img[id]; ok++; } else free(id, key, name, down && !(id in img)); // tmp: risultato non definitivo, si richiederà a BGG
    }
    if (ok) { artSave(); repaint(); }
  }
  const gq = { list: [], run: 0, seen: new Set() };
  async function gameRun() {
    if (gq.run >= 2) return; gq.run++;
    while (gq.list.length) {
      const [id, key, name, tmp] = gq.list.shift(); let url = '', fail = false;
      try {
        const m = await gamesArt();
        if (m.img[id]) url = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + m.img[id] + '?width=240';
        for (const [l, t] of (m.wl[id] || []).slice(0, 5)) { if (url) break; url = await wikiThumb(l, t); }
        if (!url && name && !(m.wl[id] || []).some(x => x[0] === 'en')) url = await wikiByName(name, 'en', 'game');
        if (!url && name && !(m.wl[id] || []).some(x => x[0] === 'de')) url = await wikiByName(name, 'de', 'Spiel');
        if (!url && name) url = await commonsByName(name);
      } catch (e) { fail = true; }
      if (fail) { gq.seen.delete(key); await new Promise(r => setTimeout(r, 3000)); continue; } // rete assente: si riprova quando torna in vista
      ART[key] = url; if (tmp) TMP.add(key); artSave(); if (url) repaint();
      await new Promise(r => setTimeout(r, 120));
    }
    gq.run--;
  }
  // serie: locandina da TVmaze cercata con l'id IMDb, una richiesta alla volta (limite del servizio); se manca, Wikipedia
  const tvq = { list: [], busy: false, seen: new Map() };
  function askTv(imdb, key) {
    if (tvq.seen.has(imdb)) { tvq.seen.get(imdb).add(key); return; }
    tvq.seen.set(imdb, new Set([key])); tvq.list.push(imdb); tvRun();
  }
  async function tvRun() {
    if (tvq.busy) return; tvq.busy = true;
    while (tvq.list.length) {
      const imdb = tvq.list.shift(), keys = tvq.seen.get(imdb); let url = '', fail = false;
      try { const r = await fetch(TVM + '/lookup/shows?imdb=' + imdb, { headers: { Accept: 'application/json' } }); if (r.ok) { const d = await r.json(); url = d && d.image && okImg(d.image.medium) ? d.image.medium : ''; } else if (r.status !== 404) fail = true; } catch (e) { fail = true; }
      if (fail) { tvq.seen.delete(imdb); await new Promise(r => setTimeout(r, 4000)); continue; }
      if (url) { for (const k of keys) ART[k] = url; artSave(); repaint(); } else for (const k of keys) askImdb(imdb, k);
      await new Promise(r => setTimeout(r, 550));
    }
    tvq.busy = false;
  }
  function want(el) {
    const key = el.dataset.art; if (!key) return;
    { const o = ownPic(key); if (o) return paint(el, o, true); }
    const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
    if (kind === 'show') {
      const sh = typeof S !== 'undefined' && S.shows[id];
      if (sh && okImg(sh.img)) return paint(el, sh.img);
      // serie aggiunte prima (senza id): si prova l'abbinamento con il catalogo, se è già in memoria
      let tt = sh && isImdb(sh.imdb) ? sh.imdb : '';
      if (sh && !tt && window.Scopri && Scopri.findSeries && typeof CAT !== 'undefined' && CAT.series && CAT.series.rows) { try { const i = Scopri.findSeries(sh); if (i >= 0) tt = CAT.series.rows[i].id; } catch (e) {} }
      if (tt) { if (ART[key]) return paint(el, ART[key]); if (ART[key] !== '') askTv(tt, key); }
      return;
    }
    if (ART[key]) return paint(el, ART[key]);
    if (ART[key] === '') return;
    if (kind === 'games') { askGame(id, key, el.dataset.t || ''); return; }
    if (isImdb(id)) { if (kind === 'series') askTv(id, key); else askImdb(id, key); }
  }
  // Si osserva la card (il contenuto delle card fuori vista non viene disegnato e non si può osservare), con un anticipo di circa una schermata:
  // scorrendo in fretta le immagini sono già pronte e nessuna resta indietro.
  const seenBy = es => { for (const e of es) if (e.isIntersecting) { e.target.__io.unobserve(e.target); if (e.target.matches('.sc-cov')) want(e.target); else e.target.querySelectorAll('.sc-cov[data-art]').forEach(want); } };
  const hasIO = 'IntersectionObserver' in window, MAIN = document.getElementById('main');
  const io = hasIO ? new IntersectionObserver(seenBy, { rootMargin: '300px' }) : null, ioM = hasIO && MAIN ? new IntersectionObserver(seenBy, { root: MAIN, rootMargin: '700px 0px' }) : null;
  const watchEl = el => { const card = ioM && MAIN.contains(el) ? el.closest('.card') || el : null, t = card || el; t.__io = card ? ioM : io; t.__io.observe(t); };
  function scan(root) {
    const list = root.matches && root.matches('.sc-cov[data-art]') ? [root] : root.querySelectorAll ? root.querySelectorAll('.sc-cov[data-art]') : [];
    for (const el of list) { const o = ownPic(el.dataset.art); if (o) { paint(el, o, true); continue; } const u = ART[el.dataset.art]; if (u) paint(el, u); else if (io) watchEl(el); else want(el); }
  }
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n); }).observe(document.body, { childList: true, subtree: true });
  scan(document.body);

  // ---------- "Powered by BGG", richiesto dalle condizioni d'uso: nella sezione Giochi e nella scheda di ogni gioco ----------
  const bggLogo = id => h('a', { class: 'sa-bgg', href: 'https://boardgamegeek.com/' + (id ? 'boardgame/' + id : ''), target: '_blank', rel: 'noopener', 'aria-label': 'Dati e immagini di BoardGameGeek: apri il sito' },
    h('img', { src: 'https://cf.geekdo-images.com/HZy35cmzmmyV9BarSuk6ug__small/img/gbE7sulIurZE_Tx8EQJXnZSKI6w=/fit-in/200x150/filters:strip_icc()/pic7779581.png', alt: 'Powered by BGG', width: 136, height: 40, loading: 'lazy' }));
  function bggFoot() { const v = document.getElementById('view'); if (!v) return; const on = S.tab === 'giochi', el = v.parentNode.querySelector(':scope > .sa-bggfoot'); if (on && !el) v.after(h('div', { class: 'sa-bggfoot' }, bggLogo())); else if (!on && el) el.remove(); }

  // app lasciata aperta oltre la mezzanotte: episodi usciti, "domani", "tra 3 giorni" si ricalcolano
  let dayNow = day();
  const newDay = () => { if (document.hidden) return; const d = day(); if (d === dayNow) return; dayNow = d; render(true); if (typeof sheet !== 'undefined' && sheet && sheet.type === 'show') renderSheet(); };
  document.addEventListener('visibilitychange', newDay); addEventListener('focus', newDay); setInterval(newDay, 60000);

  // ---------- immagine propria nella scheda di un gioco ----------
  function repaintOwn(key) { document.querySelectorAll('.sc-cov[data-art="' + key + '"]').forEach(el => { const o = ownPic(key), old = el.querySelector('.sc-art'); if (o) paint(el, o, true); else if (old && old.dataset.own) { old.remove(); el.classList.remove('has-art'); want(el); } }); }
  function shrink(file) {
    return new Promise((res, rej) => {
      const img = new Image(), u = URL.createObjectURL(file);
      img.onload = () => { try {
        const k = Math.min(1, 300 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        let q = 0.78, d = c.toDataURL('image/jpeg', q); while (d.length > 32000 && q > 0.4) { q -= 0.12; d = c.toDataURL('image/jpeg', q); }
        res(d);
      } catch (e) { rej(e); } };
      img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('img')); };
      img.src = u;
    });
  }
  if (typeof HOOKS !== 'undefined') {
    HOOKS.keep.push((kind, d) => kind === 'games' && !!(d && (d.pic || d.picUrl)));
    HOOKS.item.push((body, x) => {
      if (x.kind !== 'games') return;
      const key = 'games:' + x.id, cur = ownPic(key), msg = h('p', { class: 'note', role: 'status' }, '');
      const put = patch => { setItem('games', x.id, { name: x.name, year: x.year }, patch); repaintOwn(key); if (typeof renderSheet === 'function' && sheet) renderSheet(); };
      const file = h('input', { type: 'file', accept: 'image/*', class: 'sa-file', 'aria-label': 'Foto del gioco', onchange: async e => {
        const f = e.target.files && e.target.files[0]; if (!f) return;
        try { put({ pic: await shrink(f), picUrl: null }); } catch (err) { msg.textContent = 'Non riesco a leggere questa foto. Provane un\'altra.'; }
      } });
      const link = h('input', { class: 'field', type: 'url', inputmode: 'url', autocomplete: 'off', placeholder: 'https://… indirizzo di un\'immagine', 'aria-label': 'Indirizzo di un\'immagine' });
      if (/^\d{1,7}$/.test(String(x.id))) body.append(bggLogo(x.id));
      body.append(...[h('h2', { class: 'sec' }, 'Immagine'),
        h('p', { class: 'note' }, cur ? 'Stai usando un\'immagine scelta da te.' : 'Manca la scatola, o vuoi cambiarla? Fotografala, oppure incolla l\'indirizzo di un\'immagine trovata online.'),
        h('label', { class: 'btn ghost sa-pick' }, 'Scatta o scegli una foto', file),
        h('div', { class: 'bar' }, link, h('button', { class: 'btn ghost', type: 'button', onclick: () => {
          const u = link.value.trim(); if (!/^https:\/\//.test(u) || !okOwn(u)) { msg.textContent = 'Serve un indirizzo che inizia con https:// e porta a un\'immagine.'; return; }
          put({ picUrl: u, pic: null });
        } }, 'Usa')),
        cur ? h('button', { class: 'btn ghost small', type: 'button', onclick: () => put({ pic: null, picUrl: null }) }, 'Togli la mia immagine') : null,
        msg].filter(Boolean));
    });
  }

  // ---------- copia dei dati (esporta e ripristina) ----------
  const SKIP = ['autoref', 'art2', 'gart', 'gart2', 'artv', 'space', 'tomb'];
  function dump() { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(KEY) && !SKIP.includes(k.slice(KEY.length))) o[k.slice(KEY.length)] = localStorage.getItem(k); } return { app: 'ripiano', v: 1, at: new Date().toISOString(), data: o }; }
  function sheetDati(body) {
    $('sheet-title').textContent = 'Dati e condivisione';
    const n = k => Object.keys((typeof S !== 'undefined' && S[k]) || {}).length;
    const msg = h('p', { class: 'note', role: 'status', id: 'dati-msg' }, sheet.msg || '');
    body.append(...shareBox(), ...[
      h('h2', { class: 'sec' }, 'Copia su file'),
      h('p', { class: 'note' }, 'Una copia su file mette i dati al sicuro, anche senza condivisione.'),
      h('p', { class: 'num' }, n('shows') + ' serie · ' + n('films') + ' film · ' + n('games') + ' giochi'),
      h('button', { class: 'btn', type: 'button', onclick: () => {
        const blob = new Blob([JSON.stringify(dump())], { type: 'application/json' }), a = h('a', { href: URL.createObjectURL(blob), download: 'ripiano-' + day() + '.json' });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        sheet.msg = 'Copia scaricata: la trovi tra i download.'; msg.textContent = sheet.msg;
      } }, 'Scarica una copia'),
      h('h2', { class: 'sec' }, 'Ripristina'),
      h('p', { class: 'note' }, 'Scegli un file scaricato da Ripiano. I dati di questo telefono vengono sostituiti da quelli della copia.'),
      h('input', { class: 'field', type: 'file', id: 'dati-file', accept: '.json,application/json', 'aria-label': 'File della copia', onchange: async e => {
        const f = e.target.files && e.target.files[0]; if (!f) return;
        try {
          const o = JSON.parse(await f.text());
          if (!o || o.app !== 'ripiano' || !o.data || typeof o.data !== 'object') throw 0;
          for (const k of ['shows', 'films', 'games']) if (k in o.data) JSON.parse(o.data[k]);
          sheet.pending = o; sheet.msg = 'Copia del ' + String(o.at || '').slice(0, 10) + ' pronta. Tocca Sostituisci per usarla.'; renderSheet();
        } catch (x) { sheet.pending = null; sheet.msg = 'Questo file non è una copia di Ripiano.'; renderSheet(); }
      } }),
      sheet.pending ? h('button', { class: 'btn ghost danger', type: 'button', onclick: () => {
        try { for (const k in sheet.pending.data) if (typeof sheet.pending.data[k] === 'string') localStorage.setItem(KEY + k, sheet.pending.data[k]); localStorage.removeItem(KEY + 'dirty'); localStorage.removeItem(KEY + 'tomb'); if (SPACE) linkTo(SPACE); else location.reload(); }
        catch (x) { sheet.msg = 'Spazio insufficiente su questo telefono.'; renderSheet(); }
      } }, 'Sostituisci i dati di questo telefono') : null,
      msg].filter(Boolean));
  }

  // ---------- scaffale condiviso tra più telefoni ----------
  // Un codice segreto (lo "scaffale") scelto sul primo telefono e inserito sugli altri: chi ha il codice legge e scrive gli stessi dati.
  // I dati stanno in un database Supabase, raggiunto solo con due funzioni (leggi dal numero di revisione, scrivi un documento).
  const SB = { url: 'https://qmllgvmqwunbxajkfrqy.supabase.co', key: 'sb_publishable_raYQz2Rm5ZVgWuMflbTISQ_sGWYC4B7' };
  const SPACE = (() => { const v = ls.get('space'); return typeof v === 'string' && /^[A-Z2-9]{24,40}$/.test(v) ? v : ''; })();
  const sbOn = /^https:/.test(SB.url);
  async function rpc(fn, args) {
    let r, d = null;
    try { [r, d] = await timed(SB.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }, 20000, async x => { const t = await x.text(); try { return JSON.parse(t); } catch (e) { return null; } }); }
    catch (e) { throw { code: 'unavailable' }; }
    if (!r.ok) throw { code: /quota/.test((d && d.message) || '') ? 'quota_exceeded' : r.status >= 500 || r.status === 429 ? 'unavailable' : 'error' };
    if (d == null) throw { code: 'unavailable' };
    return d;
  }
  // La stessa serie aggiunta su due telefoni prima di collegarli ha due schede: se ne tiene una (la più vecchia), con gli episodi visti di entrambe.
  // La scelta dipende solo dagli id, quindi i due telefoni arrivano allo stesso risultato anche se lo fanno insieme.
  function dedupe() {
    if (SPACE && sbOn && !cloud.ready.shows) return;
    const list = Object.values(S.shows).sort((a, b) => a.id < b.id ? -1 : 1), kept = []; let n = 0;
    for (const s of list) {
      const k = kept.find(x => sameShow(x, s)); if (!k) { kept.push(s); continue; }
      const m = fuse('shows', s, k, mergeDoc('shows', s, k, null)); m.id = k.id;
      for (const f of ['rv', 'rh']) if (k[f] != null) m[f] = k[f]; else delete m[f];
      for (const f of ['imdb', 'tvmaze', 'img']) if (m[f] == null && (k[f] || s[f])) m[f] = k[f] || s[f];
      kept[kept.indexOf(k)] = S.shows[k.id] = m; pers[k.id] = persOf(m); delete S.shows[s.id]; save('shows', k.id); joinId = k.id; try { save('shows', s.id); } finally { joinId = ''; } n++;
    }
    if (n) { render(true); if (sheet && sheet.id && !S.shows[sheet.id] && sheet.type === 'show') closeSheet(); }
  }
  function makeDb(space) {
    const cols = {}; let rev = 0, started = false, busy = false, more = false, timer = 0, failed = false;
    const fire = kinds => { for (const k of kinds) { const c = cols[k]; if (!c || !c.cb) continue; c.cb({ metadata: { fromCache: false }, docs: Object.keys(c.map).map(id => ({ id, data: () => c.map[id] })) }); } if ([...kinds].includes('shows')) setTimeout(dedupe, 400); };
    async function pull(first) {
      if (busy) { more = true; return; } busy = true;
      try {
        const touched = new Set(); let since = first ? 0 : Math.max(0, rev - 20), n;
        do {
          const rows = await rpc('ripiano_pull', { p_space: space, p_since: since }); n = rows.length;
          for (const x of rows) {
            since = Math.max(since, Number(x.rev)); const c = cols[x.kind]; if (!c) continue;
            if ((c.revs[x.id] || 0) >= Number(x.rev)) continue; // già questa versione o una più nuova (scritta mentre la lettura era in viaggio)
            c.revs[x.id] = Number(x.rev); touched.add(x.kind);
            if (x.deleted || !x.data) delete c.map[x.id]; else c.map[x.id] = x.data;
          }
        } while (n >= 1000);
        rev = Math.max(rev, since); failed = false;
        fire(first ? Object.keys(cols) : touched);
      } catch (e) { if (first && !failed) { failed = true; for (const k in cols) if (cols[k].err) cols[k].err(e); } }
      busy = false;
      if (more) { more = false; pull(failed); }
    }
    // Canale in tempo reale (Supabase Realtime): chi scrive avvisa, l'altro telefono legge subito. Il controllo periodico resta come riserva.
    const live = { ws: null, ok: false, topic: '', ref: 0, beat: 0, back: 1000, again: 0, heard: 0 };
    async function liveOpen() {
      if (!('WebSocket' in window) || live.ws || document.hidden) return;
      try {
        if (!live.topic) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ripiano:' + space)); live.topic = 'realtime:rip-' + [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join(''); }
        if (live.ws) return;
        const ws = live.ws = new WebSocket(SB.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + SB.key + '&vsn=1.0.0');
        ws.onopen = () => { ws.send(JSON.stringify({ topic: live.topic, event: 'phx_join', payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } }, ref: String(++live.ref), join_ref: '1' })); clearInterval(live.beat); live.heard = Date.now(); live.beat = setInterval(() => { if (Date.now() - live.heard > 60000) { drop(ws); return; } try { ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++live.ref) })); } catch (e) {} }, 25000); };
        ws.onmessage = e => { live.heard = Date.now(); let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.topic !== live.topic) return; if (m.event === 'phx_reply' && m.payload && m.payload.status === 'ok' && !live.ok) { live.ok = true; live.back = 1000; pull(failed); } else if (m.event === 'broadcast') pull(failed); else if (m.event === 'phx_error' || m.event === 'phx_close') { try { ws.close(); } catch (x) {} } };
        const drop = w => { try { w.close(); } catch (x) {} if (live.ws === w) w.onclose(); }; // il telefono può lasciare aperto un canale ormai muto
        live.drop = () => drop(ws);
        ws.onclose = ws.onerror = () => { if (live.ws !== ws) return; live.ws = null; live.ok = false; clearInterval(live.beat); clearTimeout(live.again); live.again = setTimeout(liveOpen, live.back); live.back = Math.min(live.back * 2, 60000); };
      } catch (e) { live.ws = null; }
    }
    let tellT = 0;
    function tell() { clearTimeout(tellT); tellT = setTimeout(() => { if (live.ok && live.ws && live.ws.readyState === 1) { try { live.ws.send(JSON.stringify({ topic: live.topic, event: 'broadcast', payload: { type: 'broadcast', event: 'chg', payload: {} }, ref: String(++live.ref), join_ref: '1' })); } catch (e) {} } }, 150); }
    function start() {
      if (started) return; started = true;
      setTimeout(() => pull(true), 0);
      liveOpen();
      const tick = () => { clearTimeout(timer); timer = setTimeout(async () => { if (!document.hidden) await pull(failed); tick(); }, live.ok ? 20000 : 5000); };
      tick();
      document.addEventListener('visibilitychange', () => { if (document.hidden) return; pull(failed); if (live.ws && Date.now() - live.heard > 40000) { live.back = 500; live.drop(); } liveOpen(); });
      addEventListener('online', () => { pull(failed); liveOpen(); });
      addEventListener('focus', () => pull(failed)); addEventListener('pageshow', () => pull(failed));
    }
    return { collection(path) {
      const kind = path.split('/').pop(), c = cols[kind] = { map: {}, revs: {}, cb: null, err: null };
      const put = async (id, data) => { const r = Number(await rpc('ripiano_push', { p_space: space, p_kind: kind, p_id: id, p_data: data })); if (r > (c.revs[id] || 0)) { c.revs[id] = r; if (data) c.map[id] = data; else delete c.map[id]; } tell(); };
      return { onSnapshot(cb, err) { c.cb = cb; c.err = err; start(); }, doc: id => ({ set: data => put(id, data), delete: () => put(id, null) }) };
    } };
  }
  function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', u = crypto.getRandomValues(new Uint8Array(28)); let s = ''; for (const b of u) s += A[b % 32]; return s; }
  // prima di collegarsi tutto quello che c'è qui viene segnato "da inviare": si unisce a quello dello scaffale, niente va perso
  function linkTo(code) {
    const d = ls.get('dirty') || {};
    for (const k of ['shows', 'films', 'games']) { const all = ls.get(k) || {}; d[k] = d[k] && typeof d[k] === 'object' ? d[k] : {}; for (const id in d[k]) if (!all[id]) delete d[k][id]; for (const id in all) if (!d[k][id]) d[k][id] = { l: 1 }; } // ciò che era stato tolto prima di collegarsi non si toglie all'altro
    ls.set('tomb', {}); ls.set('dirty', d); ls.set('space', code); location.reload();
  }
  function shareBox() {
    if (!sbOn) return [];
    const show = c => c.replace(/(.{4})/g, '$1 ').trim();
    if (SPACE) return [
      h('h2', { class: 'sec' }, 'Scaffale condiviso'),
      h('p', { class: 'note' }, 'Questo telefono è collegato. Sull\'altro telefono apri Ripiano, tocca Condividi in alto e inserisci questo codice in "Ho già un codice".'),
      h('p', { class: 'num sa-code' }, show(SPACE)),
      h('button', { class: 'btn', type: 'button', onclick: async e => { try { if (navigator.share) await navigator.share({ text: SPACE }); else { await navigator.clipboard.writeText(SPACE); e.target.textContent = 'Codice copiato'; } } catch (x) {} } }, 'Invia il codice'),
      h('p', { class: 'note' }, 'Chi ha il codice vede e modifica gli stessi dati: mandalo solo a chi deve usarli.'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => { localStorage.removeItem(KEY + 'space'); location.reload(); } }, 'Scollega questo telefono')];
    const inp = h('input', { class: 'field', type: 'text', id: 'sa-join', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'Codice dell\'altro telefono', 'aria-label': 'Codice dello scaffale condiviso' });
    const err = h('p', { class: 'note', role: 'status' }, '');
    return [
      h('h2', { class: 'sec' }, 'Condividi tra due telefoni'),
      h('p', { class: 'note' }, 'Serie, film e giochi sono salvati solo su questo telefono. Con uno scaffale condiviso li vedete e li aggiornate in due.'),
      h('button', { class: 'btn', type: 'button', onclick: () => linkTo(newCode()) }, 'Crea lo scaffale condiviso'),
      h('p', { class: 'note' }, 'Ho già un codice'),
      inp,
      h('button', { class: 'btn ghost', type: 'button', onclick: () => { const c = inp.value.toUpperCase().replace(/[^A-Z2-9]/g, ''); if (c.length < 24 || c.length > 40) { err.textContent = 'Il codice non è completo: controlla di averlo copiato tutto.'; return; }
        if (inp.dataset.go === c) { linkTo(c); return; }
        err.textContent = 'Controllo il codice…';
        rpc('ripiano_pull', { p_space: c, p_since: 0 }).then(rows => {
          if (rows.length) { linkTo(c); return; }
          inp.dataset.go = c; err.textContent = 'Con questo codice non c\'è ancora nessun dato. Ricontrollalo lettera per lettera; se è giusto e l\'altro telefono è ancora vuoto, tocca di nuovo Collega.';
        }, () => { err.textContent = 'Non riesco a controllare il codice: serve la connessione. Riprova.'; }); } }, 'Collega questo telefono'),
      err];
  }

  // ---------- agganci ----------
  // ---------- date ed episodi nuovi, da soli ----------
  // Per le serie non finite: al massimo un controllo ogni 12 ore per serie, una richiesta alla volta. Si salva solo se è cambiato qualcosa.
  let autoOn = false;
  async function autoRefresh() {
    if (autoOn || document.hidden || navigator.onLine === false || typeof refreshShow !== 'function' || refreshing) return;
    if (SPACE && sbOn && !cloud.ready.shows) return; // prima i dati dello scaffale
    autoOn = true;
    const seen = ls.get('autoref') || {}, now = Date.now(), news = []; let chg = false, real = 0; // real: serie importate che ora hanno date ed episodi veri
    try {
      for (const id in seen) if (!S.shows[id]) delete seen[id];
      for (const s of Object.values(S.shows).filter(x => (x.est || (x.status !== 'ended' && !x.manual && x.hold !== 'stop')) && now - (seen[x.id] || 0) > 432e5).sort((a, b) => (b.last || 0) - (a.last || 0))) {
        if (document.hidden || refreshing) break;
        const before = summary(s).total, est = !!s.est;
        try { const ch = await refreshShow(s, undefined, true); seen[s.id] = Date.now(); if (ch) chg = true; const c = S.shows[s.id]; if (est && ch) real++; else if (ch && c && summary(c).total > before) news.push(c.title); }
        catch (e) { if (e && (e.code === 'net' || e.code === 'rate_limited')) break; seen[s.id] = Date.now(); }
        ls.set('autoref', seen);
        if (real && real % 15 === 0) render(true);
        await new Promise(r => setTimeout(r, est ? 1100 : 700));
      }
    } catch (e) {}
    autoOn = false;
    if (chg) render(true);
    if (real && !news.length) toast('Date ed episodi veri per ' + (real === 1 ? '1 serie importata' : real + ' serie importate'));
    if (news.length) { toast('Nuovi episodi annunciati: ' + news.slice(0, 3).join(', ') + (news.length > 3 ? ' e altre ' + (news.length - 3) : '')); }
  }
  setTimeout(() => { if (!SPACE) dedupe(); }, 1500);
  setTimeout(autoRefresh, 6000);
  setInterval(() => { if (Object.values(S.shows).some(x => x.est)) autoRefresh(); }, 60000); // dopo un'importazione, senza dover riaprire
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(autoRefresh, 3000); });

  // Scheda di una serie non ancora vostra: il conteggio del catalogo si verifica su TVmaze (due richieste, poi vale una settimana)
  const contiQ = new Set();
  async function conta(tt) {
    const c = CONTI[tt]; if (!/^tt\d+$/.test(tt) || contiQ.has(tt) || (c && Date.now() - c[3] < 7 * 864e5)) return; contiQ.add(tt);
    try {
      const get = async u => { const r = await fetch(TVM + u, { headers: { Accept: 'application/json' } }); if (!r.ok) throw r.status; return r.json(); };
      const s = await get('/lookup/shows?imdb=' + tt); if (!s || !s.id) return;
      const t = today(), l = (await get('/shows/' + s.id + '/episodes')).filter(e => e && e.season > 0 && e.airdate && e.airdate <= t); if (!l.length) return;
      CONTI[tt] = [new Set(l.map(e => e.season)).size, l.length, s.status === 'Ended' ? 0 : 1, Date.now()];
      const k = Object.keys(CONTI); if (k.length > 400) k.sort((a, b) => CONTI[a][3] - CONTI[b][3]).slice(0, 100).forEach(x => delete CONTI[x]);
      try { localStorage.setItem('ripiano.conti', JSON.stringify(CONTI)); } catch (e) {}
      if (sheet && sheet.type === 'scat' && String(sheet.id) === tt) renderSheet();
    } catch (e) { setTimeout(() => contiQ.delete(tt), 60000); }
  }
  if (SHEETS.scat) { const scat0 = SHEETS.scat; SHEETS.scat = body => { scat0(body); if (sheet && sheet.type === 'scat') conta(String(sheet.id)); }; }

  window.Standalone = { lookup, full, version: 1 };
  if (typeof SHEETS !== 'undefined') SHEETS.dati = sheetDati;
  // l'indicatore di sincronizzazione diventa il pulsante della copia dei dati
  const sync = document.getElementById('sync');
  if (sync) {
    const label = () => { if (SPACE && sbOn) return; if (sync.dataset.s !== 'dati') { sync.dataset.s = 'dati'; sync.textContent = sbOn ? 'Condividi' : 'Copia dei dati'; sync.setAttribute('aria-label', sbOn ? 'Condividi i dati con un altro telefono, o salva una copia' : 'Copia dei dati: salvati solo su questo telefono'); } };
    new MutationObserver(label).observe(sync, { childList: true, attributes: true, attributeFilter: ['data-s'] });
    label();
    sync.addEventListener('click', e => { e.stopImmediatePropagation(); e.preventDefault(); if (SPACE && typeof retryNow === 'function') retryNow(); openSheet({ type: 'dati' }); }, true);
    sync.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.stopImmediatePropagation(); e.preventDefault(); openSheet({ type: 'dati' }); } }, true);
  }
  // chiede al telefono di non cancellare i dati quando manca spazio o l'app resta chiusa a lungo
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  // tocco sul logo: scarica l'ultima versione dell'app e ricarica (i dati restano dove sono)
  const logo = document.querySelector('.brand h1');
  if (logo) {
    logo.setAttribute('role', 'button'); logo.tabIndex = 0; logo.setAttribute('aria-label', 'Ripiano: aggiorna l\'app'); logo.classList.add('sa-logo');
    let busy = false;
    const refresh = async () => {
      if (busy) return; busy = true; logo.classList.add('sa-spin');
      try { const [r] = await timed('sw.js?t=' + Date.now(), { cache: 'no-store' }, 8000, x => x.text()); if (!r.ok) throw 0; }
      catch (e) { busy = false; logo.classList.remove('sa-spin'); toast('Sei senza rete: aggiornerò quando torna la connessione.'); return; }
      // la copia salvata non si cancella qui: la toglie sw.js quando quella nuova è completa, così un guasto a metà non lascia l'app senza niente
      try { const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (r) await Promise.race([r.update(), new Promise(z => setTimeout(z, 4000))]); } catch (e) {}
      location.reload();
    };
    logo.addEventListener('click', refresh);
    logo.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); refresh(); } });
  }
  if (SPACE && sbOn && typeof initCloud === 'function') initCloud({ db: makeDb(SPACE), uid: 's' });
  { const v = document.getElementById('view'); if (v) new MutationObserver(bggFoot).observe(v, { childList: true, attributes: true }); }
  // un titolo lunghissimo in cima alla scheda non deve occupare mezzo schermo
  { const t = document.getElementById('sheet-title'); if (t) new MutationObserver(() => t.classList.toggle('lungo', t.textContent.length > 38)).observe(t, { childList: true, characterData: true, subtree: true }); }
  if (typeof render === 'function') render(true);
  bggFoot();
})();
