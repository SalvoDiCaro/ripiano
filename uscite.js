/* Ripiano: uscite di serie e film. Caricato dopo app.js, scopri.js, extra.js, standalone.js e calendario.js.
   1. Le vostre serie, anche concluse: TVmaze dice quali sono cambiate, refreshShow le aggiorna nei dati condivisi. Una stagione annunciata con la
      data ma senza episodi entra come stagione con il solo inizio; senza data diventa la frase "Stagione N annunciata" (campo next).
      Tutto si ricava solo dalla risposta di TVmaze, mai da ciò che questo telefono sa in più: due telefoni scrivono la stessa cosa e non si rincorrono.
   2. Serie > In uscita > Tutte: le prossime prime puntate (schedule/full, una volta al giorno, letta in un Worker: si salva solo il compatto).
   3. Film > In uscita: Wikidata, a trimestri. Mai un giorno inventato: se si sa solo il mese o l'anno, si scrive quello.
   Dati solo di questo telefono: IndexedDB "ripiano-uscite" e localStorage ripiano.uscite.*  */
(() => {
  'use strict';
  try {
    if (typeof VIEWS === 'undefined' || !window.Standalone || typeof showStatus !== 'function') return;
    const TVM = 'https://api.tvmaze.com', WD = 'https://query.wikidata.org/sparql?format=json&query=', IMG = 'https://static.tvmaze.com/';
    const HOUR = 36e5, DAY = 864e5, KEEP_TV = 45, KEEP_FILM = 60, AHEAD = 18;
    const POP_TV = 70, POP_FILM = 5; // "Più attese": peso TVmaze (0-100); film: voci di Wikipedia nelle varie lingue
    const ls = { get(k) { try { return JSON.parse(localStorage.getItem('ripiano.uscite.' + k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('ripiano.uscite.' + k, JSON.stringify(v)); } catch (e) {} } };
    const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, isArr = Array.isArray, isD = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x), isTT = x => typeof x === 'string' && /^tt\d{5,10}$/.test(x);
    const wait = ms => new Promise(r => setTimeout(r, ms)), cap = s => s ? s[0].toUpperCase() + s.slice(1) : s, many = (n, a, b) => n + ' ' + (n === 1 ? a : b);
    const warn = (w, e) => { try { console.warn('uscite', w, e); } catch (x) {} };
    const saving = () => { try { return !!(navigator.connection && navigator.connection.saveData); } catch (e) { return false; } };
    const idle = () => !document.hidden && navigator.onLine !== false;

    // ---------- memoria: IndexedDB, altrimenti localStorage ----------
    const idb = (() => { let p = null; const open = () => p || (p = new Promise(res => { const t = setTimeout(() => res(null), 1500), ok = v => { clearTimeout(t); res(v); }; try { const r = indexedDB.open('ripiano-uscite', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch (e) { ok(null); } }));
      return {
        async get(k) { const d = await open(); if (!d) return ls.get('_' + k); return new Promise(res => { const t = setTimeout(() => res(null), 3000), ok = v => { clearTimeout(t); res(v || null); }; try { const q = d.transaction('k').objectStore('k').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch (e) { ok(null); } }); },
        async put(k, v) { const d = await open(); if (!d) { ls.set('_' + k, v); return; } try { const x = d.transaction('k', 'readwrite'); x.onerror = x.onabort = e => { try { e.preventDefault(); } catch (y) {} }; x.objectStore('k').put(v, k); } catch (e) { warn('memoria', e); } }
      }; })();
    let T = { t: 0, day: '', rows: [], mine: {} }, F = { ch: {} }, loaded = false;
    const V = Object.assign({ scope: 'mie', tv: { pop: true, kind: '', per: 'all' }, film: { pop: true, kind: '', per: 'all' } }, obj(ls.get('vista')));
    for (const k of ['tv', 'film']) V[k] = Object.assign({ pop: true, kind: '', per: 'all' }, obj(V[k]));
    for (const k of ['tv', 'film']) delete V[k].past;
    const keepV = () => ls.set('vista', V);
    const LIM = { tv: 40, film: 40 };

    // ---------- rete: una richiesta alla volta verso TVmaze, sotto le 2 al secondo ----------
    let gateP = Promise.resolve(), gateAt = 0;
    const gate = () => gateP = gateP.then(async () => { const w = gateAt - Date.now(); if (w > 0) await wait(w); gateAt = Date.now() + 650; });
    async function json(url, signal, ms) {
      const c = new AbortController(), stop = () => c.abort(), t = setTimeout(stop, ms || 25000); if (signal) { if (signal.aborted) c.abort(); else signal.addEventListener('abort', stop); }
      try {
        const r = await fetch(url, { signal: c.signal, headers: { Accept: 'application/json' } });
        if (r.status === 404) return null;
        if (r.status === 429) { gateAt = Date.now() + 11000; throw { code: 'rate_limited' }; }
        if (!r.ok) throw { code: 'net' };
        const x = await r.text(); try { return JSON.parse(x); } catch (e) { throw { code: 'invalid_json' }; }
      } catch (e) { if (signal && signal.aborted) throw { code: 'cancelled' }; throw e && e.code && typeof e.code === 'string' ? e : { code: 'net' }; }
      finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', stop); }
    }
    const tvm = async (path, signal, now) => { if (!now) await gate(); return json(TVM + path, signal); }; // now: chiesto da un tocco, non aspetta il turno

    // ---------- 1. le vostre serie: stagioni annunciate dentro la risposta di TVmaze ----------
    const https = u => typeof u === 'string' ? u.replace(/^http:\/\//, 'https://') : '';
    // stessa forma di tvRaw in standalone.js, a partire da una sola richiesta con episodi e stagioni
    function rawOf(s, eps, title) {
      const t = today(), by = {};
      for (const e of eps) if (e && e.season > 0 && e.number > 0 && (!e.type || e.type === 'regular')) (by[e.season] = by[e.season] || []).push(e);
      const seasons = Object.keys(by).map(Number).sort((a, b) => a - b).map(n => { const l = by[n].sort((a, b) => a.number - b.number), dates = l.map(e => isD(e.airdate) ? e.airdate : null), known = dates.filter(Boolean); return { n, episodes: l.length, start: known[0] || null, end: known.length === dates.length ? known[known.length - 1] : null, dates }; });
      const ch = s.webChannel || s.network || {};
      return { found: seasons.length > 0, title: title || s.name, originalTitle: s.name, year: isD(s.premiered) ? Number(s.premiered.slice(0, 4)) : null, network: ch.name || '', status: s.status === 'Ended' ? 'ended' : seasons.some(x => x.dates.some(d => d && d <= t)) ? 'running' : 'upcoming', seasons, next: null, alternatives: [],
        source: https(s.url), tvmaze: s.id, imdb: s.externals && isTT(s.externals.imdb) ? s.externals.imdb : undefined, img: s.image ? https(s.image.medium || s.image.original) : undefined };
    }
    // stagioni che TVmaze conosce ma di cui non ha ancora gli episodi
    function announce(raw, list) {
      const t = today(), max = raw.seasons.reduce((a, s) => Math.max(a, s.n), 0), ann = [], was = raw.status;
      for (const x of (isArr(list) ? list : []).filter(x => x && Number.isInteger(x.number) && x.number > max && x.number <= 200).sort((a, b) => a.number - b.number)) {
        if (isD(x.premiereDate)) { if (x.premiereDate > addDays(t, -14)) { raw.seasons.push({ n: x.number, episodes: x.episodeOrder > 0 ? Math.min(400, Math.floor(x.episodeOrder)) : 1, start: x.premiereDate, end: null, dates: null }); if (was === 'ended') raw.status = 'running'; } } // cominciata da poco e senza ancora gli episodi: resta, chi l'ha vista può segnarla. Più vecchia: dato mai completato
        else if (was !== 'ended') ann.push(x.number);
      }
      raw.found = raw.seasons.length > 0;
      raw.next = !ann.length ? null : 'Stagione ' + ann[0] + ' annunciata, data da definire';
      return raw;
    }
    const NEXT = new Map(), IDS = obj(ls.get('ids')), CHK = obj(ls.get('chk')); for (const id in CHK) if (!(obj(CHK[id]).c <= Date.now() + HOUR)) delete CHK[id]; // orologio rimesso indietro: le date future bloccherebbero i controlli
    // IDS: id TVmaze delle serie che non lo hanno; CHK: { c ultimo controllo, v verificata }
    const lookup0 = Standalone.lookup;
    async function lookupU(title, exact, signal, ctx) {
      const tv = ctx && Number.isInteger(ctx.tvmaze) && ctx.tvmaze > 0 ? ctx.tvmaze : 0; let raw = null;
      if (tv) {
        const s = await tvm('/shows/' + tv + '?embed[]=episodes&embed[]=seasons', signal, !exact), e = s && s._embedded;
        if (e && isArr(e.episodes) && isArr(e.seasons)) raw = announce(rawOf(s, e.episodes, typeof ctx.name === 'string' && !isArr(ctx.seasons) ? ctx.name : ''), e.seasons);
      }
      if (!raw) {
        if (exact) await gate(); const g = await lookup0(title, exact, signal, ctx); gateAt = Date.now() + 650; raw = g && g.raw; if (!raw || !Number.isInteger(raw.tvmaze)) return g;
        let l = null; try { l = await tvm('/shows/' + raw.tvmaze + '/seasons', signal, !exact); } catch (e) { if (exact || (e && e.code === 'cancelled')) throw e; } // in un aggiornamento, senza questo dato una stagione annunciata sparirebbe
        announce(raw, l);
      }
      if (ctx && ctx.id && S.shows[ctx.id]) { NEXT.set(ctx.id, raw.next || ''); if (!S.shows[ctx.id].tvmaze && IDS[ctx.id] !== raw.tvmaze) { IDS[ctx.id] = raw.tvmaze; ls.set('ids', IDS); } }
      return { raw, web: true };
    }
    Standalone.lookup = lookupU;
    const tvId = s => Number.isInteger(s.tvmaze) ? s.tvmaze : IDS[s.id] || 0;
    // refreshShow confronta stagioni e stato, non la frase sulle stagioni annunciate: la si allinea qui
    const refresh0 = refreshShow;
    refreshShow = async function (show, signal, quiet) {
      const cur0 = S.shows[show.id], ctx = Object.assign({}, show); if (cur0) for (const k of ['tvmaze', 'imdb']) if (ctx[k] == null && cur0[k] != null) ctx[k] = cur0[k];
      if (ctx.tvmaze == null && IDS[show.id]) ctx.tvmaze = IDS[show.id];
      NEXT.delete(show.id); let r = await refresh0(ctx, signal, quiet);
      const cur = S.shows[show.id], nx = NEXT.get(show.id);
      if (cur && nx != null && !cur.manual && (cur.next || '') !== nx) { cur.next = nx; cur.updated = Date.now(); save('shows', cur.id); r = true; }
      if (cur) { const n = Date.now(); CHK[show.id] = { c: n, v: n }; chkSoon(); }
      return r;
    };
    let chkT = 0; const chkSoon = () => { clearTimeout(chkT); chkT = setTimeout(() => { for (const id in CHK) if (!S.shows[id]) delete CHK[id]; for (const id in IDS) if (!S.shows[id]) delete IDS[id]; ls.set('chk', CHK); ls.set('ids', IDS); }, 800); };

    const ready = () => { try { return !localStorage.getItem('ripiano.space') || !!cloud.ready.shows; } catch (e) { return true; } }; // prima i dati dello scaffale
    // episodi futuri noti dal calendario generale che la serie non ha, o ha con un'altra data
    const differs = (s, eps) => eps.some(([n, e, d]) => { if (n > 200 || e > 400) return false; const x = s.seasons.find(y => y.n === n); return !x || x.eps < e || (x.dates ? x.dates[e - 1] !== d : !(e === 1 && x.start === d)); });
    let checking = false;
    async function checkMine() {
      if (checking || !idle() || !ready() || refreshing) return; checking = true;
      const news = []; let chg = false;
      try {
        const now = Date.now(), all = Object.values(S.shows).filter(s => !s.manual && !s.est && s.hold !== 'stop'); // stimate: ci pensa autoRefresh; a mano: non si tocca ciò che ha scritto l'utente
        const cOf = s => obj(CHK[s.id]).c || 0, bOf = s => Math.max(cOf(s), obj(CHK[s.id]).v || 0); let U = obj(ls.get('upd'));
        if (all.some(cOf) && (now - (U.t || 0) > 20 * HOUR || U.t > now + HOUR)) {
          const oldest = Math.min(...all.filter(tvId).map(bOf).filter(c => c > now - 28 * DAY), now);
          try { const m = await tvm('/updates/shows?since=' + (now - oldest > 6.5 * DAY ? 'month' : 'week')); if (m && typeof m === 'object' && !isArr(m)) { const by = {}; for (const s of all) { const v = Number(m[tvId(s)]); if (v) by[s.id] = v * 1000; } U = { t: now, from: oldest, by }; ls.set('upd', U); } } catch (e) { if (e && e.code === 'rate_limited') throw e; }
        }
        const by = obj(U.by), q = [];
        for (const s of all) {
          const c = cOf(s), base = bOf(s), id = tvId(s), eps = id && isArr(obj(T.mine)[id]) ? T.mine[id] : [];
          if (now - c < 20 * HOUR) continue;
          if (eps.length && differs(s, eps)) q.push([0, s.id]); else if (by[s.id] > base) q.push([1, s.id]); else if (!c || base < now - 28 * DAY) q.push([2, s.id]);
          else if (id && U.t > now - DAY && base >= U.from) CHK[s.id].v = Math.max(U.t, base); // TVmaze non segna cambiamenti: verificata senza richieste
        }
        chkSoon(); q.sort((a, b) => a[0] - b[0] || (S.shows[b[1]].last || 0) - (S.shows[a[1]].last || 0));
        let miss = 0;
        for (const [, id] of q) {
          if (!idle() || refreshing) break; const s = S.shows[id]; if (!s || Date.now() - cOf(s) < 20 * HOUR) continue;
          const sm = summary(s), a = JSON.stringify(nextSeason(s, sm)), n0 = sm.total;
          try {
            const did = await refreshShow(s, undefined, true); miss = 0; if (did) { chg = true; const c = S.shows[id]; if (c) { const m = summary(c), ns = nextSeason(c, m); if (m.total > n0 || (ns && JSON.stringify(ns) !== a)) news.push(c.title + (ns && !ns.text ? ', ' + seasonText(ns) : '')); } }
          } catch (e) { if (e && (e.code === 'rate_limited' || (e.code === 'net' && ++miss > 1))) break; if (e && e.code === 'net') continue; CHK[id] = { c: Date.now(), v: obj(CHK[id]).v || 0 }; chkSoon(); } // introvabile o omonima: si riprova tra un mese
          await wait(500);
        }
      } catch (e) { warn('controllo', e); }
      checking = false; if (chg) render(true);
      if (news.length) toast('Novità: ' + news.slice(0, 2).join('; ') + (news.length > 2 ? ' e altre ' + (news.length - 2) : ''));
    }

    // ---------- 2. tutte le serie: calendario generale di TVmaze ----------
    // Funzione autonoma: gira anche dentro il Worker, come testo. Tiene solo le prime puntate e gli episodi delle serie dell'utente.
    function pick(list, ids, out) {
      const day = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
      for (const e of list) {
        const s = e && e._embedded && e._embedded.show; if (!s || !(s.id > 0) || !(e.season > 0) || !(e.number > 0) || !day(e.airdate) || (e.type && e.type !== 'regular')) continue;
        const im = s.externals && s.externals.imdb, own = ids.tv[s.id] || (im && ids.tt[im]);
        if (own) { (out.mine[s.id] = out.mine[s.id] || []).push([e.season, e.number, e.airdate]); if (own !== 1) out.map[own] = s.id; }
        if (e.number !== 1) continue;
        const k = s.id + ':' + e.season; if (out.seen[k]) continue; out.seen[k] = 1;
        const ch = s.webChannel || s.network || {}, img = s.image && (s.image.medium || s.image.original) || '', m = /^https?:\/\/static\.tvmaze\.com\/([\w./-]+)$/.exec(img);
        out.rows.push([s.id, String(s.name || '').slice(0, 140), e.season, e.airdate, String(ch.name || '').slice(0, 40), m ? m[1] : '', /^tt\d{5,10}$/.test(im || '') ? im : '', s.type || '', s.language || '', s.weight | 0, day(s.premiered) ? (s.premiered >= e.airdate ? 1 : 0) : e.season === 1 ? 1 : 0, day(s.premiered) ? +s.premiered.slice(0, 4) : 0]);
      }
      return out;
    }
    const blank = () => ({ rows: [], mine: {}, map: {}, seen: {} });
    function viaWorker(url, ids) {
      return new Promise((res, rej) => {
        let w, u; const src = 'const pick=' + pick.toString() + ';onmessage=async m=>{try{const c=new AbortController(),t=setTimeout(()=>c.abort(),90000),r=await fetch(m.data.url,{signal:c.signal,headers:{Accept:"application/json"}});if(!r.ok){postMessage({http:r.status});return}const d=await r.json();clearTimeout(t);if(!Array.isArray(d)){postMessage({bad:1});return}const o=pick(d,m.data.ids,{rows:[],mine:{},map:{},seen:{}});postMessage({n:d.length,rows:o.rows,mine:o.mine,map:o.map})}catch(e){postMessage({bad:1})}}';
        const end = f => v => { clearTimeout(t); try { w.terminate(); URL.revokeObjectURL(u); } catch (e) {} f(v); }, t = setTimeout(() => end(rej)({ code: 'net' }), 100000);
        try { u = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); w = new Worker(u); } catch (e) { clearTimeout(t); rej({ code: 'worker' }); return; }
        w.onerror = e => { try { e.preventDefault(); } catch (x) {} end(rej)({ code: 'worker' }); };
        w.onmessage = m => m.data.http ? end(rej)({ code: m.data.http === 429 ? 'rate_limited' : 'net' }) : m.data.bad ? end(rej)({ code: 'net' }) : end(res)(m.data);
        w.postMessage({ url, ids });
      });
    }
    // ripiego senza Worker: il testo si divide tra un episodio e l'altro e si legge a pezzi, con pause per i tocchi
    async function inPage(url, ids) {
      const c = new AbortController(), tm = setTimeout(() => c.abort(), 90000); let s;
      try { const r = await fetch(url, { signal: c.signal, headers: { Accept: 'application/json' } }); if (!r.ok) throw { code: r.status === 429 ? 'rate_limited' : 'net' }; s = await r.text(); } catch (e) { throw e && typeof e.code === 'string' ? e : { code: 'net' }; } finally { clearTimeout(tm); } const out = blank(), cut = /,(?=\{"id":\d+,"url":"https?:\\?\/\\?\/www\.tvmaze\.com\\?\/episodes\\?\/)/g; let a = s.indexOf('[') + 1, n = 0, m; if (!a) throw { code: 'net' };
      const end = s.lastIndexOf(']'), part = b => { const l = JSON.parse('[' + s.slice(a, b) + ']'); n += l.length; pick(l, ids, out); a = b + 1; };
      cut.lastIndex = a; let k = 0; while ((m = cut.exec(s))) if (++k % 60 === 0) { part(m.index); await catTick(); }
      if (end > a) part(end);
      return { n, rows: out.rows, mine: out.mine, map: out.map };
    }
    // dopo un errore si aspetta: mezz'ora, poi il doppio ogni volta fino a 16 ore, anche se l'app si riapre. Un elenco pesante non si riscarica a ripetizione
    const busy = { tv: false, film: false }, FA = obj(ls.get('fail')), fail = { tv: 0, film: 0 };
    for (const k in fail) { const x = FA[k] = obj(FA[k]); if (x.t > 0 && x.t <= Date.now()) fail[k] = x.t; }
    const failed = k => { fail[k] = Date.now(); FA[k] = { t: fail[k], n: (FA[k].n || 0) + 1 }; ls.set('fail', FA); }, passed = k => { fail[k] = 0; if (FA[k].n) { FA[k] = {}; ls.set('fail', FA); } }, holdOn = k => fail[k] > 0 && Date.now() - fail[k] < HOUR / 2 * Math.pow(2, Math.min(5, (FA[k].n || 1) - 1));
    const redraw = () => { try { const k = S.tab + ':' + S.seg[S.tab]; if ((k === 'serie:uscita' && V.scope === 'tutte') || k === 'film:fuscita') render(true); else if (sheet && ['show', 'item', 'scat', 'ustv'].includes(sheet.type)) renderSheet(); } catch (e) { warn('disegno', e); } };
    async function loadTv(force) {
      if (busy.tv || !loaded || !idle() || (!force && (saving() || !ready())) || T.day === today() || (!force && holdOn('tv'))) return;
      busy.tv = true; if (force) redraw();
      try {
        const ids = { tv: {}, tt: {} }; for (const s of Object.values(S.shows)) { const i = tvId(s); if (i) ids.tv[i] = 1; else if (isTT(s.imdb)) ids.tt[s.imdb] = s.id; }
        const url = TVM + '/schedule/full'; let d; await gate();
        try { d = await viaWorker(url, ids); } catch (e) { if (e && e.code === 'worker') d = await inPage(url, ids); else throw e; }
        if (!(d.n > 100)) throw { code: 'net' }; // risposta vuota o monca: meglio i dati di prima
        const t = today(), lo = addDays(t, -KEEP_TV), has = new Set(d.rows.map(r => r[0] + ':' + r[2]));
        const past = T.rows.filter(r => r[3] < t && r[3] >= lo && !has.has(r[0] + ':' + r[2])); // l'elenco ha solo il futuro: le prime già passate le teniamo noi
        T = { t: Date.now(), day: t, rows: past.concat(d.rows).sort((a, b) => a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : b[9] - a[9]), mine: d.mine };
        for (const id in d.map) IDS[id] = d.map[id]; chkSoon(); passed('tv'); idb.put('tv', T);
      } catch (e) { failed('tv'); warn('serie', e); }
      busy.tv = false; redraw(); if (force !== 0) setTimeout(checkMine, 1500);
    }

    // ---------- 3. film: Wikidata ----------
    const TYPES = ['Q11424', 'Q24869', 'Q202866', 'Q29168811', 'Q93204', 'Q506240']; // film, lungometraggio, animazione (due voci), documentario, film per la TV
    const qRange = (a, b) => 'SELECT ?f ?it ?en ?mul ?imdb ?sl ?d ?p ?c WHERE { hint:Query hint:optimizer "None" . ?v wikibase:timeValue ?d . hint:Prior hint:rangeSafe true . FILTER(?d >= "' + a + 'T00:00:00Z"^^xsd:dateTime && ?d < "' + b + 'T00:00:00Z"^^xsd:dateTime) ?v wikibase:timePrecision ?p . ?st psv:P577 ?v . ?f p:P577 ?st . ?f wdt:P31 ?ty . FILTER(?ty IN (' + TYPES.map(x => 'wd:' + x).join(', ') + ')) ?f wikibase:sitelinks ?sl . OPTIONAL { ?st pq:P291 ?c } OPTIONAL { ?f wdt:P345 ?imdb } OPTIONAL { ?f rdfs:label ?it FILTER(LANG(?it) = "it") } OPTIONAL { ?f rdfs:label ?en FILTER(LANG(?en) = "en") } OPTIONAL { ?f rdfs:label ?mul FILTER(LANG(?mul) = "mul") } } ORDER BY DESC(?sl) LIMIT 2000';
    const qDates = qs => 'SELECT ?f ?d ?p ?c WHERE { VALUES ?f { ' + qs.map(q => 'wd:' + q).join(' ') + ' } ?f p:P577 ?st . ?st wikibase:rank ?r . FILTER(?r != wikibase:DeprecatedRank) ?st psv:P577 ?v . ?v wikibase:timeValue ?d ; wikibase:timePrecision ?p . OPTIONAL { ?st pq:P291 ?c } }';
    const qImdb = qs => 'SELECT ?f ?imdb WHERE { VALUES ?f { ' + qs.map(q => 'wd:' + q).join(' ') + ' } ?f wdt:P345 ?imdb }';
    const wd = async q => { const d = await json(WD + encodeURIComponent(q), undefined, 60000); if (!d || !d.results || !isArr(d.results.bindings)) throw { code: 'net' }; return d.results.bindings.map(b => { const o = {}; for (const k in b) o[k] = String(b[k].value || ''); for (const k of ['f', 'c']) if (o[k]) o[k] = (/Q\d+$/.exec(o[k]) || [''])[0]; return o; }); };
    const PAESE = { Q38: 'in Italia', Q30: 'negli Stati Uniti', Q145: 'nel Regno Unito', Q142: 'in Francia', Q183: 'in Germania', Q29: 'in Spagna', Q17: 'in Giappone', Q884: 'in Corea del Sud', Q148: 'in Cina', Q668: 'in India', Q16: 'in Canada', Q408: 'in Australia', Q55: 'nei Paesi Bassi', Q155: 'in Brasile', Q96: 'in Messico', Q159: 'in Russia', Q36: 'in Polonia', Q34: 'in Svezia', Q20: 'in Norvegia', Q35: 'in Danimarca', Q33: 'in Finlandia', Q31: 'in Belgio', Q39: 'in Svizzera', Q40: 'in Austria', Q45: 'in Portogallo', Q43: 'in Turchia', Q414: 'in Argentina', Q8646: 'a Hong Kong', Q865: 'a Taiwan', Q28: 'in Ungheria', Q213: 'in Repubblica Ceca', Q27: 'in Irlanda', Q41: 'in Grecia', Q252: 'in Indonesia', Q869: 'in Thailandia', Q928: 'nelle Filippine', Q212: 'in Ucraina' }, ORD = Object.keys(PAESE);
    const paese = c => !c || c === 'Q13780930' ? 'prima uscita nel mondo' : PAESE[c] || 'all\'estero';
    const monthEnd = d => { const [y, m] = d.split('-').map(Number); return iso(new Date(y, m, 0)); };
    const endOf = (d, p) => p === 11 ? d : p === 10 ? monthEnd(d) : d.slice(0, 4) + '-12-31'; // l'ultimo giorno possibile di una data imprecisa
    // La data da mostrare, null se il film non è una novità. In ordine:
    //  1. quella italiana, se deve ancora venire (o è passata da poco) e il film non gira altrove da più di un anno, cioè non è una riedizione;
    //  2. la prima nel mondo, se deve ancora venire;
    //  3. visto finora solo a un festival o in pochi paesi (fino a 3, Italia esclusa) da non più di un anno e mezzo: la prossima uscita;
    //  4. la prima nel mondo, se è di questi ultimi due mesi.
    function choose(sts, t) {
      let l = sts.filter(x => isD(x.d) && x.p >= 9 && x.p <= 11).map(x => Object.assign({ b: endOf(x.d, x.p) }, x));
      l = l.filter(x => x.p !== 9 || !l.some(y => y.p > 9 && y.d.slice(0, 4) === x.d.slice(0, 4))); if (!l.length) return null; // il solo anno non aggiunge niente a un giorno o a un mese dello stesso anno
      const rank = c => { const i = ORD.indexOf(c); return i < 0 ? 99 : i; };
      l.sort((a, b) => a.b < b.b ? -1 : a.b > b.b ? 1 : b.p - a.p || rank(a.c) - rank(b.c));
      const lo = addDays(t, -KEEP_FILM), w = l[0], its = l.filter(x => x.c === 'Q38'), it = its.find(x => x.b >= t) || its.find(x => x.b >= lo);
      if (it && w.b >= addDays(it.b, -365)) return it;
      if (w.b >= t) return w;
      const past = l.filter(x => x.b < t), next = l.find(x => x.b >= t);
      if (next && !its.length && new Set(past.map(x => x.c || x.d)).size <= 3 && w.b >= addDays(t, -KEEP_FILM - 540)) return next;
      return w.b >= lo ? w : null;
    }
    const pulito = n => String(n || '').replace(/\s*\((?:film|serie|movie)\b[^)]*\)\s*$/i, ''); // "Fatherland (film 2026)": la parentesi serve a Wikipedia, non a noi
    // trimestri dell'anno: le chiavi non cambiano a ogni mese, altrimenti si riscaricherebbe tutto
    const quarters = t => { let [y, m] = addDays(t, -KEEP_FILM).split('-').map(Number); m -= (m - 1) % 3; const out = [], end = new Date(parse(t)); end.setMonth(end.getMonth() + AHEAD); for (let i = 0; ; i += 3) { const a = new Date(y, m - 1 + i, 1); if (a > end) break; out.push([iso(a), iso(new Date(y, m + 2 + i, 1))]); } return out; };
    async function loadChunk(a, b) {
      const t = today(), by = new Map();
      for (const x of await wd(qRange(a, b))) { if (!x.f) continue; const o = by.get(x.f) || { q: x.f, n: pulito(x.it || x.mul || x.en), a: pulito(x.en || x.mul), i: '', sl: +x.sl || 0, st: [] }; if (!o.i && isTT(x.imdb)) o.i = x.imdb; o.st.push({ d: String(x.d).slice(0, 10), p: +x.p, c: x.c || '' }); by.set(x.f, o); }
      const qs = [...by.keys()], full = new Map();
      for (let i = 0; i < qs.length; i += 120) { await wait(900); for (const x of await wd(qDates(qs.slice(i, i + 120)))) { const l = full.get(x.f) || []; l.push({ d: String(x.d).slice(0, 10), p: +x.p, c: x.c || '' }); full.set(x.f, l); } }
      const r = [];
      for (const o of by.values()) { const c = o.n && choose(full.get(o.q) || o.st, t); if (c) r.push([o.q, o.n.slice(0, 140), o.a && o.a !== o.n ? o.a.slice(0, 140) : '', o.i, o.sl, c.d, c.p, c.c]); }
      return r;
    }
    const staleFilm = () => { const t = today(), now = Date.now(); return quarters(t).filter(([a]) => { const c = F.ch[a]; return !c || c.t > now + HOUR || now - c.t > (days(t, a) < 100 ? DAY : 5 * DAY); }).sort((x, y) => (F.ch[x[0]] ? 1 : 0) - (F.ch[y[0]] ? 1 : 0) || Math.abs(days(t, x[0])) - Math.abs(days(t, y[0]))); };
    async function loadFilm(force) {
      if (busy.film || !loaded || !idle() || (!force && saving()) || (!force && holdOn('film'))) return;
      const todo = staleFilm(); if (!todo.length) return;
      busy.film = true; if (force) redraw();
      try {
        let err = null;
        for (const [a, b] of todo) {
          if (!idle()) break;
          try {
            const r = await loadChunk(a, b); if (!r.length && days(today(), a) < 200) throw { code: 'net' }; // un trimestre vicino senza film non esiste: risposta monca, restano i dati di prima
            F.ch[a] = { t: Date.now(), r }; const ok = new Set(quarters(today()).map(x => x[0])); for (const k in F.ch) if (!ok.has(k)) delete F.ch[k]; FM = null; idb.put('film', F); redraw();
          } catch (e) { if (err || (e && e.code === 'rate_limited')) throw e; err = e || { code: 'net' }; } // un trimestre che non risponde non blocca gli altri; al secondo ci si ferma
          await wait(1200);
        }
        if (err) throw err;
        passed('film'); await adoptIds();
      } catch (e) { failed('film'); warn('film', e); }
      busy.film = false; redraw();
    }
    let FM = null, FMday = ''; // film per codice, senza doppioni tra i trimestri
    function films() {
      const t = today(); if (FM && FMday === t) return FM; const lo = addDays(t, -KEEP_FILM), by = new Map();
      for (const k in F.ch) for (const r of F.ch[k].r) { const e = endOf(r[5], r[6]); if (e >= lo) by.set(r[0], { q: r[0], id: r[3] || 'wd' + r[0], n: r[1], alt: r[2], imdb: r[3], sl: r[4], d: r[5], p: r[6], c: r[7], b: e }); }
      const seen = new Set(); FM = { list: [...by.values()].filter(x => !seen.has(x.id) && seen.add(x.id)), by: new Map() }; for (const x of FM.list) FM.by.set(x.id, x); FMday = t; return FM;
    }
    // Un film senza codice IMDb si aggiunge col codice Wikidata ("wdQ123", uguale sui due telefoni). Quando il codice IMDb arriva, o il titolo entra nel catalogo, la voce passa a quello.
    function moveFilm(from, to) {
      const a = S.films[from]; if (!a || from === to) return; const c = clone(a), b = S.films[to];
      for (const k of ['rv', 'rh', 'ft', 'ret', 'dt']) delete c[k]; const n = Object.assign(c, b ? clone(b) : {}, { id: to });
      if (b) { n.own = !!(a.own || b.own); n.wish = !n.own && !!(a.wish || b.wish); if (n.rate == null) n.rate = a.rate == null ? null : a.rate; if (!n.note && a.note) n.note = a.note; }
      S.films[to] = n; save('films', to); delete S.films[from]; save('films', from);
      if (sheet && sheet.type === 'item' && sheet.id === from) sheet.id = to;
    }
    async function adoptIds(local) {
      const mine = Object.keys(S.films).filter(id => /^wdQ\d+$/.test(id)); if (!mine.length) return; let n = 0; const go = (id, tt) => { moveFilm(id, tt); n++; };
      const qmap = new Map(); for (const k in F.ch) for (const r of F.ch[k].r) if (r[3]) qmap.set('wd' + r[0], r[3]);
      let left = []; for (const id of mine) { if (qmap.has(id)) go(id, qmap.get(id)); else left.push(id); }
      if (left.length && CAT.films && CAT.films.rows) left = left.filter(id => { const f = S.films[id], h = f.year ? exactRows('films', norm(f.name)).filter(i => CAT.films.rows[i].year === f.year) : []; if (h.length !== 1) return true; go(id, CAT.films.rows[h[0]].id); return false; });
      if (left.length && !local) for (const x of await wd(qImdb(left.slice(0, 150).map(id => id.slice(2))))) if (isTT(x.imdb) && S.films['wd' + x.f]) go('wd' + x.f, x.imdb);
      if (n) render(true);
    }

    // ---------- disegno ----------
    const rel = (d, t) => { const n = days(t, d); return n === 0 ? 'oggi' : n === 1 ? 'domani' : n === -1 ? 'ieri' : n > 0 ? 'tra ' + n + ' giorni' : -n + ' giorni fa'; };
    const whenText = (x, t) => x.p === 11 ? GIORNI[parse(x.d).getDay()] + ' ' + dayText(x.d) : x.p === 10 ? MESI_L[+x.d.slice(5, 7) - 1] + ' ' + x.d.slice(0, 4) : 'nel ' + x.d.slice(0, 4);
    const poster = (cov, path) => { if (cov && path && /^[\w./-]+$/.test(path)) { const i = new Image(); i.className = 'sc-art'; i.alt = ''; i.loading = 'lazy'; i.decoding = 'async'; i.referrerPolicy = 'no-referrer'; i.onload = () => cov.classList.add('has-art'); i.onerror = () => i.remove(); i.src = IMG + path; cov.append(i); } return cov; };
    const cover = (n, y, big, art) => window.Scopri && Scopri.cover ? Scopri.cover(n, y, 0, big, art || '') : null;
    // serie dell'utente: per codice TVmaze, IMDb, oppure titolo e anno
    function owned() { const tv = new Map(), tt = new Map(), nm = new Map(); for (const s of Object.values(S.shows)) { const i = tvId(s); if (i) tv.set(i, s); if (s.imdb) tt.set(s.imdb, s); if (!i && !s.imdb && s.year) for (const x of [s.title, s.orig]) if (x) nm.set(norm(x) + s.year, s); } return r => tv.get(r.id) || (r.imdb && tt.get(r.imdb)) || (r.y && nm.get(norm(r.n) + r.y)) || null; }
    const tvRow = r => ({ id: r[0], n: r[1], s: r[2], d: r[3], net: r[4], img: r[5], imdb: r[6], ty: r[7], lang: r[8], w: r[9], neu: !!r[10], y: r[11] || (r[10] ? +r[3].slice(0, 4) : 0), p: 11, b: r[3] });
    const LANG = /^(English|Italian|French|Spanish|German|Portuguese|Dutch|Swedish|Danish|Norwegian|Finnish|Icelandic|Polish|Catalan|Greek|Japanese|Korean)$/;
    const popTv = r => r.w >= POP_TV && /^(Scripted|Animation|Documentary)$/.test(r.ty) && LANG.test(r.lang || 'English');
    const tagTv = r => r.neu ? 'Serie nuova' : 'Stagione ' + r.s;
    const TY = { Scripted: '', Animation: 'animazione', Documentary: 'documentario', Reality: 'reality', 'Talk Show': 'talk show', 'Game Show': 'quiz', Variety: 'varietà', News: 'notizie', Sports: 'sport', 'Panel Show': 'talk show', 'Award Show': 'premi' };
    const ADD = {};
    async function addTv(r) {
      if (ADD[r.id]) return; ADD[r.id] = 1; again(); let n = null;
      try { const g = await lookup(r.n, false, undefined, { id: r.imdb || 'tv' + r.id, name: r.n, tvmaze: r.id, imdb: r.imdb || undefined }); n = normShow(g && g.raw); if (n && r.imdb && !n.imdb) n.imdb = r.imdb; } catch (e) { warn('aggiunta', e); }
      delete ADD[r.id]; fxBuzz(8);
      if (!n) { again(); toast('Non riesco a scaricare gli episodi di ' + r.n + '. Controlla la connessione e riprova.'); return; }
      const had = Object.keys(S.shows).length, s = addShow(clone(n), null); CHK[s.id] = { c: Date.now(), v: Date.now() }; chkSoon(); again();
      if (Object.keys(S.shows).length === had) { toast(s.title + ' è già in lista'); return; }
      toast(s.title + ': aggiunta a quelle da vedere', () => { delete S.shows[s.id]; save('shows', s.id); render(true); });
    }
    const again = () => { render(true); if (sheet) renderSheet(); };
    function openTv(r) {
      const own = owned()(r); if (own) { openSheet({ type: 'show', id: own.id }); return; }
      const c = CAT.series; openSheet(r.imdb && c && c.rows && c.idx.has(r.imdb) ? { type: 'scat', id: r.imdb } : { type: 'ustv', id: String(r.id) });
    }
    const wishFilm = x => { const m = S.films[x.id] || {}; setItem('films', x.id, { name: x.n, year: +x.d.slice(0, 4) }, { wish: !m.wish }); };
    const openFilm = x => openSheet({ type: 'item', tab: 'film', id: x.id, name: x.n, year: +x.d.slice(0, 4) });

    const itemTv = own => r => { const s = own(r); return { key: 'us' + r.id + '-' + r.s, x: r, own: !!s, tag: tagTv(r), neu: r.neu, title: s ? s.title : r.n, sub: [r.net, TY[r.ty]].filter(Boolean).join(' · '), cov: () => poster(cover(r.n, r.y), r.img), open: () => openTv(r),
      side: () => s ? statePill(showStatus(s)) : h('button', { class: 'own', type: 'button', disabled: !!ADD[r.id], 'aria-label': 'Aggiungi a quelle da vedere ' + r.n, onclick: () => addTv(r) }, ADD[r.id] ? '…' : 'Da vedere') }; };
    const itemFilm = x => { const m = S.films[x.id]; return { key: 'us' + x.id, x, own: !!m && (m.wish || m.own), tag: '', title: m ? m.name : x.n, sub: cap([x.alt && x.alt !== (m ? m.name : x.n) ? x.alt : '', paese(x.c) + (x.c === 'Q38' || !PAESE[x.c] ? '' : ' (Italia: da definire)')].filter(Boolean).join(' · ')), it: x.c === 'Q38', cov: () => cover(x.n, x.d.slice(0, 4), false, 'films:' + x.id), open: () => openFilm(x),
      side: () => m && m.own ? h('span', { class: 'pill ok' }, '✓ Visto') : fx(h('button', { class: 'own', type: 'button', 'aria-pressed': m && m.wish ? 'true' : 'false', 'aria-label': (m && m.wish ? 'Togli da quelli da vedere ' : 'Aggiungi a quelli da vedere ') + x.n, onclick: () => wishFilm(x) }, m && m.wish ? '✓ Da vedere' : 'Da vedere'), 'wish:films:' + x.id, 'fx-on', 'fx-off') }; };
    function card(i, t) {
      const x = i.x, n = days(t, x.d), past = x.b < t;
      return h('div', { class: 'card sc-card us-card' + (i.own ? ' us-own' : ''), 'data-flip': i.key }, i.cov(),
        h('button', { class: 'main', type: 'button', onclick: i.open, 'aria-label': 'Apri ' + i.title + ', ' + [i.tag, whenText(x, t), x.p === 11 ? rel(x.d, t) : ''].filter(Boolean).join(', ') },
          i.tag ? h('span', { class: 'us-tag' + (i.neu ? ' new' : '') }, i.tag) : null, h('span', { class: 't' }, i.title),
          h('span', { class: 'm num' }, h('strong', {}, cap(whenText(x, t))), x.p === 11 ? ' · ' + rel(x.d, t) : ''), i.sub ? h('span', { class: 'm' + (i.it ? ' us-it' : '') }, i.sub) : null),
        h('span', { class: 'us-side' }, i.side()));
    }
    function groups(list, t, isTv) {
      const out = [], ym = t.slice(0, 7), week = addDays(t, 7), put = (k, l, i) => { let g = out.find(x => x.k === k); if (!g) out.push(g = { k, l, r: [] }); g.r.push(i); };
      const end = i => i.x.p === 11 ? i.x.d : i.x.b + '~'; // chi ha solo il mese sta in fondo al suo mese
      const past = list.filter(i => i.x.b < t).sort((a, b) => a.x.b < b.x.b ? 1 : -1), next = list.filter(i => i.x.b >= t).sort((a, b) => end(a) < end(b) ? -1 : end(a) > end(b) ? 1 : pop(b.x) - pop(a.x));
      for (const i of past) put('past', isTv ? 'Uscite da poco' : 'Usciti da poco', i);
      for (const i of next) { const x = i.x, m = x.d.slice(0, 7); if (x.p === 9) continue; if (x.p === 11 && x.d <= week) put('w', 'Questa settimana', i); else if (m <= ym) put('m', 'Questo mese', i); else put(m, cap(MESI_L[+m.slice(5) - 1]) + ' ' + m.slice(0, 4), i); }
      for (const i of next) if (i.x.p === 9) put('z', 'Data da definire', i);
      return out;
    }
    const pop = x => x.sl != null ? x.sl : x.w;
    const seg2 = (label, opts, cur, set, cls) => h('div', { class: 'us-scope ' + (cls || ''), role: 'group', 'aria-label': label }, opts.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': cur === k ? 'true' : 'false', onclick: () => { if (cur !== k) set(k); } }, l)));
    // striscia dei titoli più attesi: locandine grandi con il conto alla rovescia
    function strip(items, t) {
      const l = items.filter(i => i.x.p === 11 && i.x.d >= t && i.x.d <= addDays(t, 60)).sort((a, b) => pop(b.x) - pop(a.x)).slice(0, 10).sort((a, b) => a.x.d < b.x.d ? -1 : 1); if (l.length < 4) return null;
      return h('div', { class: 'us-strip', role: 'group', 'aria-label': 'In primo piano', tabindex: '-1' }, l.map((i, k) => h('button', { type: 'button', class: 'us-post', style: '--i:' + k, onclick: i.open, 'aria-label': i.title + ', ' + whenText(i.x, t) + ', ' + rel(i.x.d, t) }, h('span', { class: 'us-pic' }, i.cov(), h('span', { class: 'us-in num' }, cap(rel(i.x.d, t)))), h('span', { class: 'us-pt' }, i.title))));
    }
    function board(root, kind) {
      const t = today(), st = V[kind], isTv = kind === 'tv', own = isTv ? owned() : null, set = p => { Object.assign(st, p); LIM[kind] = 40; keepV(); render(); };
      loadCat(isTv ? 'series' : 'films', isTv ? gotSeries : gotFilms);
      if (loaded) setTimeout(isTv ? loadTv : loadFilm, 0);
      const src = isTv ? T.rows.map(tvRow).filter(r => r.d >= addDays(t, -KEEP_TV)) : films().list, all = src.map(isTv ? itemTv(own) : itemFilm);
      const isPop = isTv ? popTv : x => x.sl >= POP_FILM, at = isTv ? T.t : Math.min(...Object.values(F.ch).map(c => c.t), Date.now());
      const fresh = isTv ? T.day === t : !staleFilm().length, bad = !busy[kind] && fail[kind], retry = () => { fail[kind] = 0; (isTv ? loadTv : loadFilm)(true); };
      if (!all.length) {
        if (!loaded || busy[kind] || (!bad && idle() && !saving())) { root.append(h('p', { class: 'note', role: 'status' }, isTv ? 'Scarico le prossime prime puntate…' : 'Cerco i film in uscita…'), skel(5)); return; }
        root.append(h('div', { class: 'empty' }, h('h3', {}, saving() && !bad ? 'Risparmio dati attivo.' : 'Le uscite non sono arrivate.'), h('p', {}, saving() && !bad ? (isTv ? 'L\'elenco di tutte le serie pesa fino a 9 MB: lo scarico solo se me lo chiedi.' : 'L\'elenco dei film si scarica solo se me lo chiedi.') : 'Il servizio non risponde o manca la connessione. Riprovo da solo più tardi.'), h('button', { class: 'btn', type: 'button', onclick: retry }, saving() && !bad ? 'Scarica ora' : 'Riprova'))); return;
      }
      const lim = st.per === 'all' ? null : addDays(t, +st.per), shown = all.filter(i => (!lim || (i.x.b >= t && i.x.b <= lim)) && (!isTv || !st.kind || (st.kind === 'new') === i.x.neu));
      const mine = shown.filter(i => i.own && i.x.b >= addDays(t, -14)).sort((a, b) => a.x.b < b.x.b ? -1 : 1), mk = new Set(mine.map(i => i.key)), rest = shown.filter(i => !mk.has(i.key) && (!st.pop || isPop(i.x) || i.own));
      const chip = (l, on, fn) => h('button', { class: 'chip', type: 'button', 'aria-pressed': on ? 'true' : 'false', onclick: fn }, l);
      const sp = !lim && !st.kind && strip(all.filter(i => isPop(i.x)), t); if (sp) root.append(sp);
      root.append(h('div', { class: 'chips us-f' }, chip(isTv ? 'Più attese' : 'Più attesi', st.pop, () => set({ pop: true })), chip(isTv ? 'Tutte' : 'Tutti', !st.pop, () => set({ pop: false })), isTv ? [h('i', { class: 'us-sep', 'aria-hidden': 'true' }), chip('Serie nuove', st.kind === 'new', () => set({ kind: st.kind === 'new' ? '' : 'new' })), chip('Nuove stagioni', st.kind === 'old', () => set({ kind: st.kind === 'old' ? '' : 'old' }))] : null),
        h('div', { class: 'bar' }, h('p', { class: 'note num', style: 'flex:1', role: 'status' }, num(rest.length + mine.length) + (isTv ? ' uscite' : ' film') + (busy[kind] ? ' · aggiorno…' : '')),
          h('select', { class: 'field', id: 'us-per', 'aria-label': 'Periodo', style: 'height:44px', onchange: e => set({ per: e.target.value }) }, [['all', 'Tutto il periodo'], ['7', 'Entro 7 giorni'], ['30', 'Entro 30 giorni'], ['90', 'Entro 3 mesi']].map(([v, l]) => h('option', { value: v, selected: v === st.per }, l)))));
      if (mine.length) root.append(h('h2', { class: 'sec us-mine' }, isTv ? 'Le vostre serie' : 'Nella vostra lista', h('span', { class: 'num' }, mine.length)), h('div', { class: 'list' }, mine.map(i => card(i, t))));
      let left = LIM[kind], cut = 0; const gs = groups(rest, t, isTv);
      for (const g of gs) {
        if (left <= 0) break;
        if (g.k === 'past') { // le uscite passate stanno chiuse in una riga: si apre la vista e si vede subito ciò che deve arrivare
          root.append(h('button', { class: 'us-past', type: 'button', 'aria-expanded': st.past ? 'true' : 'false', onclick: () => { st.past = !st.past; if (st.past) LIM[kind] += g.r.length; else LIM[kind] = 40; render(true); } }, h('span', {}, g.l), h('span', { class: 'num' }, g.r.length), h('i', { 'aria-hidden': 'true' })));
          if (!st.past) { cut = g.r.length; continue; }
          left -= g.r.length; root.append(h('div', { class: 'list' }, g.r.map(i => card(i, t)))); continue;
        }
        const r = g.r.slice(0, left); left -= r.length;
        root.append(h('h2', { class: 'sec' }, g.l, h('span', { class: 'num' }, g.r.length)), h('div', { class: 'list' }, r.map(i => card(i, t))));
      }
      if (!rest.length && !mine.length) root.append(h('p', { class: 'note' }, 'Nessuna uscita con questi filtri.'));
      if (rest.length - cut > LIM[kind]) root.append(h('button', { class: 'btn ghost', type: 'button', onclick: () => { LIM[kind] += 60; render(true); } }, 'Mostra altre uscite'));
      if (bad) root.append(h('div', { class: 'row' }, h('p', { class: 'note', style: 'flex:1;color:var(--warn)' }, 'Aggiornamento non riuscito: questi sono i dati del ' + fmtDate(iso(new Date(at))) + '.'), h('button', { class: 'btn ghost small', type: 'button', onclick: retry }, 'Riprova')));
      else if (!fresh && !busy[kind] && saving()) root.append(h('button', { class: 'btn ghost small', type: 'button', onclick: retry }, 'Aggiorna l\'elenco'));
      root.append(h('p', { class: 'note' }, isTv ? ['Date della prima messa in onda originale, da ', h('a', { href: 'https://www.tvmaze.com', target: '_blank', rel: 'noopener' }, 'TVmaze'), '. Aggiornate il ' + fmtDate(iso(new Date(at))) + '.'] : ['Date da ', h('a', { href: 'https://www.wikidata.org', target: '_blank', rel: 'noopener' }, 'Wikidata'), ': quella italiana quando si conosce, altrimenti la prima nel mondo. Aggiornate il ' + fmtDate(iso(new Date(at))) + '.']));
    }
    const gotSeries = () => redraw(), gotFilms = () => { adoptIds(true).catch(e => warn('codici', e)); redraw(); };

    // ---------- viste ----------
    const mie0 = VIEWS.uscita;
    VIEWS.uscita = root => {
      root.append(seg2('Quali serie', [['mie', 'Le mie serie'], ['tutte', 'Tutte le serie']], V.scope, k => { V.scope = k; keepV(); render(); }));
      if (V.scope === 'tutte') { try { board(root, 'tv'); return; } catch (e) { warn('elenco', e); } }
      mie0(root);
      try { // serie inserite a mano: i loro dati non si toccano, ma se TVmaze conosce una data la si dice
        const l = Object.values(S.shows).filter(s => s.manual && s.hold !== 'stop').map(s => ({ s, n: manualNews(s) })).filter(x => x.n);
        if (l.length) { const a = root.lastElementChild, box = [h('h2', { class: 'sec' }, 'Inserite a mano'), h('div', { class: 'list' }, l.map(({ s, n }) => h('div', { class: 'card sc-card' }, showCover(s), h('button', { class: 'main', type: 'button', onclick: () => openSheet({ type: 'show', id: s.id }) }, h('span', { class: 't' }, s.title), h('span', { class: 'm' }, h('strong', {}, cap(seasonText(n))), ' secondo TVmaze')))))]; if (a && a.matches('.note')) a.before(...box); else root.append(...box); }
      } catch (e) { warn('a mano', e); }
    };
    function manualNews(s) { const l = obj(T.mine)[tvId(s)]; if (!isArr(l)) return null; const e = l.find(x => x[1] === 1 && x[2] > today()); return e && !s.seasons.some(x => x.n === e[0]) ? { n: e[0], date: e[2] } : null; }
    if (!SEGS.film.some(x => x[0] === 'fuscita')) SEGS.film.splice(1, 0, ['fuscita', 'In uscita']);
    VIEWS.fuscita = root => { try { board(root, 'film'); } catch (e) { warn('film', e); root.append(h('p', { class: 'note' }, 'Non riesco a mostrare le uscite.')); } };
    // cinque voci su uno schermo stretto: quella scelta resta sempre in vista
    const pill0 = fxPill; fxPill = function () { pill0(); const b = $('seg'), s = b && b.querySelector('[aria-selected="true"]'); if (!s || b.scrollWidth <= b.clientWidth + 1) return; const a = s.offsetLeft - 24, z = s.offsetLeft + s.offsetWidth + 24 - b.clientWidth; if (b.scrollLeft > a) b.scrollLeft = Math.max(0, a); else if (b.scrollLeft < z) b.scrollLeft = z; };

    // ---------- schede ----------
    const relBox = (top, big, small) => h('section', { class: 'us-box', 'aria-label': top }, h('span', { class: 'us-eye' }, top), h('strong', { class: 'us-big num' }, big), small ? h('span', { class: 'note' }, small) : null);
    const inDays = d => { const t = today(); return cap(rel(d, t)); };
    HOOKS.show.push((body, show) => {
      try {
        const sm = summary(show), ns = manualNews(show) || nextSeason(show, sm), at = body.querySelector(':scope > .where'), v = obj(CHK[show.id]).v; let box = null;
        if (ns && !ns.text) box = ns.date ? relBox(ns.n === 1 ? 'Prima puntata' : 'Stagione ' + ns.n, cap(dayText(ns.date, 'dal')), inDays(ns.date) + (manualNews(show) ? ', secondo TVmaze' : '')) : relBox('Stagione ' + ns.n, 'Annunciata', 'Data da definire');
        else if (!ns && !sm.coming.length && v > Date.now() - 14 * DAY) box = h('p', { class: 'note', 'data-k': 'us-none' }, 'Nessuna nuova stagione annunciata (controllato ' + (iso(new Date(v)) === today() ? 'oggi' : 'il ' + fmtDate(iso(new Date(v)))) + ').');
        if (!box) return;
        if (ns && show.next) for (const p of body.querySelectorAll(':scope > p.note')) if (p.textContent === show.next) p.remove();
        if (at) at.after(box); else body.append(box);
      } catch (e) { warn('scheda', e); }
    });
    HOOKS.item.push((body, x) => {
      try {
        if (x.kind !== 'films') return; const f = films().by.get(String(x.id)); if (!f) return;
        const t = today(), kv = body.querySelector(':scope > .kv'); if (kv && !x.info && CAT.films && CAT.films.rows) { kv.textContent = f.alt; kv.hidden = !f.alt; }
        const past = f.b < t, box = relBox(past ? 'Uscito' : 'In uscita', cap(f.p === 11 ? dayText(f.d, 'il') : whenText(f, t)), [f.p === 11 ? inDays(f.d) : '', paese(f.c)].filter(Boolean).join(', ') + (f.c === 'Q38' ? '' : '. La data italiana non è ancora nota.'));
        const at = body.querySelector(':scope > .chips'); if (at) at.before(box); else body.append(box);
      } catch (e) { warn('scheda film', e); }
    });
    const findRow = f => { const t = today(), l = T.rows.filter(f).map(tvRow); return l.find(r => r.d >= t) || l[l.length - 1] || null; };
    const tvBox = r => { const past = r.d < today(); return relBox(tagTv(r), cap(dayText(r.d, past ? 'il' : 'dal')), [inDays(r.d), r.net].filter(Boolean).join(', su ')); };
    if (SHEETS.scat) { const scat0 = SHEETS.scat; SHEETS.scat = body => { scat0(body); try { const r = sheet && sheet.type === 'scat' && findRow(x => x[6] === String(sheet.id)), at = body.querySelector(':scope > .chips'); if (r && at) at.before(tvBox(r)); } catch (e) { warn('scheda', e); } }; }
    // serie che il catalogo non ha ancora: scheda propria, con trama e cast presi da TVmaze quando si apre
    const INFO = new Map(), plain = x => { try { return (new DOMParser().parseFromString(String(x || ''), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) { return ''; } };
    function info(r) {
      if (INFO.has(r.id)) return INFO.get(r.id); const o = { busy: true }; INFO.set(r.id, o);
      tvm('/shows/' + r.id + '?embed=cast').then(d => { o.plot = plain(d && d.summary).slice(0, 700); o.cast = (d && d._embedded && isArr(d._embedded.cast) ? d._embedded.cast : []).slice(0, 8).map(c => [c && c.person && c.person.name, c && c.character && c.character.name]).filter(c => c[0]); o.url = d && /^https?:\/\/www\.tvmaze\.com\//.test(d.url) ? https(d.url) : ''; }, () => { INFO.delete(r.id); o.err = true; }).then(() => { o.busy = false; if (sheet && sheet.type === 'ustv' && sheet.id === String(r.id)) renderSheet(); });
      return o;
    }
    SHEETS.ustv = body => {
      const r = findRow(x => String(x[0]) === String(sheet.id)); if (!r) { closeSheet(); return; }
      const own = owned()(r), o = sheet.info && !sheet.info.err ? sheet.info : sheet.info || (sheet.info = info(r)); $('sheet-title').textContent = own ? own.title : r.n;
      body.append(h('div', { class: 'sc-hero' }, poster(cover(r.n, r.y, true), r.img), h('div', { class: 'sc-facts' }, h('div', { class: 'sc-fact' }, [r.net, TY[r.ty]].filter(Boolean).join(' · ') || 'Serie'), r.y ? h('div', { class: 'sc-fact num' }, r.neu ? 'Serie nuova' : 'Dal ' + r.y) : null)), tvBox(r),
        h('div', { class: 'chips' }, own ? h('button', { class: 'chip', type: 'button', 'aria-pressed': 'true', 'data-k': 'us-own', onclick: () => openSheet({ type: 'show', id: own.id }) }, '✓ Tra le tue serie: apri gli episodi')
          : [h('button', { class: 'chip', type: 'button', 'data-k': 'us-add', disabled: !!ADD[r.id], onclick: () => addTv(r) }, ADD[r.id] ? 'Aggiungo…' : 'Da vedere'), r.neu ? null : h('button', { class: 'chip', type: 'button', 'data-k': 'us-mid', onclick: () => { openSheet({ type: 'add', q: r.n }); if (sheet && sheet.run) sheet.run(r.n, { id: r.imdb || 'tv' + r.id, name: r.n, tvmaze: r.id, imdb: r.imdb || undefined }); } }, 'L\'ho già iniziata')]));
      if (o.busy) body.append(h('div', { class: 'row' }, h('span', { class: 'spin' }), h('span', { class: 'note', role: 'status' }, 'Scarico la scheda…')));
      else { if (o.plot) body.append(h('h2', { class: 'sec' }, 'Trama'), h('p', { class: 'sc-plot', lang: 'en' }, o.plot)); if (o.cast && o.cast.length) body.append(h('h2', { class: 'sec' }, 'Nel cast'), h('ul', { class: 'sc-cast' }, o.cast.map(c => h('li', {}, h('b', {}, c[0]), c[1] ? h('span', {}, c[1]) : null)))); if (o.err) body.append(h('p', { class: 'note' }, 'Trama e cast non disponibili adesso.')); if (o.url) body.append(h('a', { href: o.url, target: '_blank', rel: 'noopener' }, 'Apri la scheda su TVmaze')); }
    };
    // un film non ancora in catalogo ha comunque il suo codice IMDb: basta quello per trama e cast
    const full0 = Standalone.full; Standalone.full = (m, signal) => full0(m && m.kind === 'films' && !m.imdb && sheet && sheet.type === 'item' && isTT(sheet.id) ? Object.assign({}, m, { imdb: sheet.id }) : m, signal);
    { const x0 = SHELF.film.xmeta; SHELF.film.xmeta = d => { const a = x0 ? x0(d) || [] : [], f = !d.own && films().by.get(String(d.id)); return f && f.b >= today() ? a.concat('esce ' + (f.p === 11 ? dayText(f.d, 'il') : f.p === 10 ? 'a ' + whenText(f) : whenText(f))) : a; }; }

    // ---------- avvio: tutto in secondo piano, dopo che l'app è pronta ----------
    // l'elenco di tutte le serie è pesante: da solo si scarica ogni tre giorni, chi apre Tutte le serie lo trova comunque del giorno
    async function background() { if (!loaded || !idle()) return; if (!T.day || days(T.day, today()) > 2 || T.day > today()) await loadTv(0); checkMine(); setTimeout(loadFilm, 8000); }
    Promise.all([idb.get('tv'), idb.get('film')]).then(([a, b]) => { if (a && isArr(a.rows)) T = Object.assign({ t: 0, day: '', mine: {} }, a); if (b && b.ch) F = b; FM = null; loaded = true; redraw(); setTimeout(background, 14000); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(background, 5000); });
    setInterval(background, HOUR);
    window.Uscite = { announce, rawOf, pick, choose, groups, quarters, qRange, qDates, qImdb, films, moveFilm, adoptIds, checkMine, loadTv, loadFilm, inPage, get tv() { return T; }, set tv(v) { T = v; }, V, CHK };
    render(true);
  } catch (e) { try { console.warn('uscite', e); } catch (x) {} }
})();
