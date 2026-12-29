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
  async function getJSON(url, signal) {
    let r;
    try { r = await fetch(url, { signal, headers: { Accept: 'application/json' } }); }
    catch (e) { if (e && e.name === 'AbortError') throw { code: 'cancelled' }; throw { code: 'net' }; }
    if (r.status === 404) return null;
    if (r.status === 429) throw { code: 'rate_limited' };
    if (!r.ok) throw { code: 'net' };
    try { return await r.json(); } catch (e) { throw { code: 'invalid_json' }; }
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
    const names = [cleanTitle(title)];
    const alt = String(title || '').split(' / ')[1]; if (alt) names.push(cleanTitle(alt));
    if (ctx && ctx.orig) names.push(String(ctx.orig));
    for (const q of names) { if (!q) continue; const s = await getJSON(TVM + '/singlesearch/shows?q=' + encodeURIComponent(q), signal); if (s && s.id) return s; }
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
  async function full(m, signal) {
    const out = { found: true, plot: '', directors: [], cast: [], streaming: [], rent: [], ratings: {}, reviews: [], sources: [] };
    let imdb = isImdb(m.imdb) ? m.imdb : '', tv = null;
    if (m.kind !== 'films') {
      try { tv = await tvFind(m.name + (m.alt ? ' / ' + m.alt : ''), { imdb }, signal); } catch (e) { if (e && e.code === 'cancelled') throw e; }
      if (tv) {
        if (!imdb && tv.externals && isImdb(tv.externals.imdb)) imdb = tv.externals.imdb;
        try { const c = await getJSON(TVM + '/shows/' + tv.id + '/cast', signal); out.cast = (c || []).slice(0, 10).map(x => ({ name: x.person && x.person.name, role: x.character && x.character.name })).filter(x => x.name); } catch (e) { if (e && e.code === 'cancelled') throw e; }
        if (tv.url) out.sources.push(https(tv.url));
      }
    }
    let w = null;
    if (imdb) { try { w = await wikiFacts(imdb, signal); } catch (e) { if (e && e.code === 'cancelled') throw e; } }
    if (w) {
      out.directors = w.dir.slice(0, 4);
      if (!out.cast.length) out.cast = w.cast.slice(0, 10).map(name => ({ name, role: '' }));
      const s = (await wikiSummary('it', w.it, signal)) || (await wikiSummary('en', w.en, signal));
      if (s) { out.plot = s.text; if (s.url) out.sources.unshift(s.url); }
    }
    if (!out.plot && tv && tv.summary) out.plot = strip(tv.summary);
    if (!out.plot && !out.cast.length) return { found: false };
    return out;
  }

  // ---------- immagini vere sopra le copertine ----------
  const ART = ls.get('art2') || {};            // 'tipo:id' -> indirizzo ('' = cercata, non trovata)
  let artDirty = 0;
  function artSave() { clearTimeout(artDirty); artDirty = setTimeout(() => { const k = Object.keys(ART); if (k.length > 4000) for (const x of k.slice(0, k.length - 4000)) delete ART[x]; ls.set('art2', ART); }, 1500); }
  const okImg = u => typeof u === 'string' && /^https:\/\/(upload\.wikimedia\.org|thumb\.wikimedia\.org|commons\.wikimedia\.org|static\.tvmaze\.com)\//.test(u);
  function paint(el, url) {
    if (!okImg(url) || el.querySelector('.sc-art')) return;
    const img = new Image(); img.className = 'sc-art'; img.alt = ''; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    img.onerror = () => { img.remove(); el.classList.remove('has-art'); };
    img.onload = () => el.classList.add('has-art');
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
  let gamesP = null;
  function gamesArt() {
    if (gamesP) return gamesP;
    const c = ls.get('gart');
    if (c && c.t && Date.now() - c.t < 30 * 864e5 && c.img && c.en) return (gamesP = Promise.resolve(c));
    gamesP = sparql('SELECT ?id ?img ?en WHERE { ?g wdt:P2339 ?id. OPTIONAL { ?g wdt:P18 ?img } OPTIONAL { ?a schema:about ?g; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?en } FILTER(BOUND(?img) || BOUND(?en)) }').then(rows => {
      const m = { t: Date.now(), img: {}, en: {} };
      for (const b of rows) { const id = val(b, 'id'), f = val(b, 'img').split('Special:FilePath/')[1]; if (f && !m.img[id]) m.img[id] = f; if (val(b, 'en') && !m.en[id]) m.en[id] = val(b, 'en'); }
      ls.set('gart', m); return m;
    }).catch(() => { gamesP = null; return c && c.img ? c : { img: {}, en: {} }; });
    return gamesP;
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
    if (kind === 'games') { gamesArt().then(m => { const f = m.img[id]; if (f) { ART[key] = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + f + '?width=240'; artSave(); if (el.isConnected) paint(el, ART[key]); } else if (m.en[id]) askPage(m.en[id], key); }); return; }
    if (isImdb(id)) { if (kind === 'series') askTv(id, key); else askImdb(id, key); }
  }
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); want(e.target); } }, { rootMargin: '300px' }) : null;
  function scan(root) {
    const list = root.matches && root.matches('.sc-cov[data-art]') ? [root] : root.querySelectorAll ? root.querySelectorAll('.sc-cov[data-art]') : [];
    for (const el of list) { const u = ART[el.dataset.art]; if (u) paint(el, u); else if (io) io.observe(el); else want(el); }
  }
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n); }).observe(document.body, { childList: true, subtree: true });
  scan(document.body);

  // ---------- copia dei dati (esporta e ripristina) ----------
  const SKIP = ['art2', 'gart'];
  function dump() { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(KEY) && !SKIP.includes(k.slice(KEY.length))) o[k.slice(KEY.length)] = localStorage.getItem(k); } return { app: 'ripiano', v: 1, at: new Date().toISOString(), data: o }; }
  function sheetDati(body) {
    $('sheet-title').textContent = 'Copia dei dati';
    const n = k => Object.keys((typeof S !== 'undefined' && S[k]) || {}).length;
    const msg = h('p', { class: 'note', role: 'status', id: 'dati-msg' }, sheet.msg || '');
    body.append(...[
      h('p', { class: 'note' }, 'Serie, film e giochi sono salvati solo su questo telefono. Con una copia li metti al sicuro o li porti su un altro telefono.'),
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
        try { for (const k in sheet.pending.data) if (typeof sheet.pending.data[k] === 'string') localStorage.setItem(KEY + k, sheet.pending.data[k]); localStorage.removeItem(KEY + 'dirty'); location.reload(); }
        catch (x) { sheet.msg = 'Spazio insufficiente su questo telefono.'; renderSheet(); }
      } }, 'Sostituisci i dati di questo telefono') : null,
      msg].filter(Boolean));
  }

  // ---------- agganci ----------
  window.Standalone = { lookup, full, version: 1 };
  if (typeof SHEETS !== 'undefined') SHEETS.dati = sheetDati;
  // l'indicatore di sincronizzazione diventa il pulsante della copia dei dati
  const sync = document.getElementById('sync');
  if (sync) {
    const label = () => { if (sync.dataset.s !== 'dati') { sync.dataset.s = 'dati'; sync.textContent = 'Copia dei dati'; sync.setAttribute('aria-label', 'Copia dei dati: salvati solo su questo telefono'); } };
    new MutationObserver(label).observe(sync, { childList: true, attributes: true, attributeFilter: ['data-s'] });
    label();
    sync.addEventListener('click', e => { e.stopImmediatePropagation(); e.preventDefault(); if (typeof openSheet === 'function') openSheet({ type: 'dati' }); }, true);
    sync.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.stopImmediatePropagation(); e.preventDefault(); openSheet({ type: 'dati' }); } }, true);
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (typeof render === 'function') render(true);
})();
