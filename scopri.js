'use strict';
// Scopri (filtri sui cataloghi di film e serie), copertine tipografiche e scheda completa con Claude.
// Caricato dopo app.js: usa h, $, norm, num, dec, LS, S, CAT, loadCat, searchCat, catInfo, setItem, GENRES, PROVIDERS, bits,
// openSheet, closeSheet, renderSheet, render, go, toast, SEGS, VIEWS, SHEETS, HOOKS, getSample, hot, sheet.
// Aiuti di movimento del ciclo 3 (vibrazione, Web Animations con i token di motion.css, numeri che contano): il loro posto è il blocco
// "movimento" di app.js. Qui c'è la stessa definizione, usata solo se app.js non li ha ancora: così i moduli funzionano in entrambi i casi.
if (typeof window.fxBuzz !== 'function') window.fxBuzz = p => { if (FX.off.matches) return; try { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(p || 8); } catch (e) {} };
if (typeof window.fxPlay !== 'function') window.fxPlay = (el, frames, ms, ease, delay) => {
  if (FX.off.matches || !el || !el.animate) return null;
  const o = { duration: ms, delay: delay || 0, fill: 'backwards', easing: getComputedStyle(document.documentElement).getPropertyValue(ease || '--e-out').trim() || EASE };
  try { return el.animate(frames, o); } catch (e) { o.easing = EASE; try { return el.animate(frames, o); } catch (e2) { return null; } }
};
// Il tempo parte dal segno m (fxMark): un ridisegno a metà riprende dal punto giusto. La larghezza finale è riservata prima di partire.
if (typeof window.fxNums !== 'function') window.fxNums = (root, m, dur) => {
  if (!m || FX.off.matches) return;
  const els = [...root.querySelectorAll('[data-n]')].map(el => [el, +el.dataset.n, el.dataset.u || '']).filter(x => x[1] > 0); if (!els.length) return;
  const t1 = m.t0 + m.delay, D = dur || 700, put = k => { for (const [el, n, u] of els) el.textContent = num(Math.round(n * k)) + u; };
  if (performance.now() - t1 >= D) return;
  for (const [el] of els) if (el.style) el.style.minWidth = Math.ceil(el.getBoundingClientRect().width) + 'px';
  const step = () => {
    const p = Math.min(1, Math.max(0, (performance.now() - t1) / D));
    if (p < 1 && root.isConnected) { put(1 - Math.pow(1 - p, 3)); requestAnimationFrame(step); }
    else { put(1); for (const [el] of els) if (el.style) el.style.removeProperty('min-width'); }
  };
  step();
};
(() => {
  const KIND = { film: 'films', serie: 'series' }, TAB = { films: 'film', series: 'serie' }, SEG = { films: 'fscopri', series: 'sscopri' };
  const NOW_Y = new Date().getFullYear();

  // ---------- copertine tipografiche ----------
  // tinta per genere (indice = bit di g) e ordine di scelta del genere "principale": prima i più caratterizzanti
  const HUE = [14, 34, 316, 26, 42, 222, 164, 256, 192, 282, 232, 52, 22, 356, 326, 336, 204, 212, 302, 344, 178, 98, 138, 58, 244, 84, 30];
  const GPRI = [13, 20, 26, 25, 2, 9, 10, 15, 22, 6, 5, 24, 16, 19, 4, 0, 1, 3, 12, 14, 8, 18, 11, 23, 17, 21, 7];
  const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'una', 'di', 'e', 'del', 'della', 'dei', 'in', 'to', 'el', 'los', 'las', 'de', 'les', 'der', 'die', 'das']);
  function hash(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
  function mainGenre(g) { for (const i of GPRI) if (g & (1 << i)) return i; return -1; }
  function initials(t) {
    const w = String(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const sig = w.filter(x => !STOP.has(x.toLowerCase()));
    const use = sig.length ? sig : w;
    if (!use.length) return '?';
    if (/^\d/.test(use[0])) return use[0].slice(0, 4);
    return (use.length === 1 ? Array.from(use[0]).slice(0, 2).join('') : Array.from(use[0])[0] + Array.from(use[1])[0]).toUpperCase();
  }
  // art: 'tipo:id' del titolo (show, series, films, games); nella versione indipendente serve a caricare l'immagine vera sopra la copertina
  function cover(title, year, g, big, art) {
    title = String(title || '?');
    const x = hash(norm(title) + '|' + (year || '')), gi = mainGenre(g || 0);
    const hue = gi < 0 ? [212, 262, 16, 172, 330, 40][x % 6] : (HUE[gi] + (x % 17) - 8 + 360) % 360;
    const hue2 = (hue + [150, 180, 205, 40, 320][(x >>> 5) % 5]) % 360;
    const el = h('div', { class: 'sc-cov ' + (big ? 'big' : 'sm') + ' p' + ((x >>> 9) % 6) + ' r' + ((x >>> 13) % 4), style: '--h:' + hue + ';--h2:' + hue2 });
    if (art) el.dataset.t = title.slice(0, 120); // il titolo serve alla versione indipendente per cercare un'immagine
    if (big) {
      const len = title.length;
      el.setAttribute('aria-hidden', 'true'); // ripete il titolo della scheda
      el.append(h('span', { class: 'sc-cov-g' }, gi < 0 ? 'Ripiano' : GENRES[gi]),
        h('span', { class: 'sc-cov-t l' + (len <= 8 ? 1 : len <= 16 ? 2 : len <= 28 ? 3 : len <= 45 ? 4 : 5) }, title),
        h('span', { class: 'sc-cov-y num' }, year || ''));
    } else {
      el.setAttribute('aria-hidden', 'true');
      el.append(h('span', { class: 'sc-cov-i' }, initials(title)), h('span', { class: 'sc-cov-y num' }, year || ''));
    }
    if (art) el.setAttribute('data-art', art);
    return el;
  }

  // ---------- indici dei cataloghi (una volta per catalogo) ----------
  const IDX = {};
  function index(kind) {
    if (IDX[kind]) return IDX[kind];
    const c = CAT[kind], rows = c.rows, n = rows.length, isF = kind === 'films';
    const X = IDX[kind] = { n, G: new Int32Array(n), A: new Uint8Array(n), U: new Int32Array(n), Y: new Int16Array(n), M: new Int16Array(n), ST: new Uint8Array(n), P: new Int16Array(n), W: new Float32Array(n), cast: null, ord: {}, gcount: new Array(GENRES.length).fill(0), rated: 0, maxY: 0 };
    let sum = 0, cnt = 0; const perY = {};
    for (let i = 0; i < n; i++) {
      const r = rows[i];
      X.G[i] = r.g | 0; X.A[i] = Math.round((r.avg || 0) * 10); X.U[i] = r.users | 0; X.Y[i] = r.year | 0;
      X.M[i] = isF ? (r.mins | 0) : (r.seasons | 0); X.ST[i] = isF ? 0 : (r.st | 0); X.P[i] = isF ? 0 : (r.prov | 0);
      if (r.avg > 0 && r.users > 0) { sum += r.avg; cnt++; if (r.year) perY[r.year] = (perY[r.year] || 0) + 1; }
      for (let g = r.g | 0, b = 0; g; g >>>= 1, b++) if (g & 1) X.gcount[b]++;
    }
    // voto pesato (media bayesiana): chi ha pochi voti viene tirato verso la media del catalogo
    const C = cnt ? sum / cnt : 6.5, m = isF ? 5000 : 3000;
    X.rated = cnt;
    // anno più recente con almeno 50 titoli già votati: i titoli annunciati per gli anni futuri non contano
    for (const y in perY) if (perY[y] >= 50 && +y > X.maxY) X.maxY = +y;
    X.lastY = Math.min(NOW_Y, X.maxY || NOW_Y);
    for (let i = 0; i < n; i++) { const a = X.A[i] / 10, u = X.U[i]; X.W[i] = a > 0 ? (u * a + m * C) / (u + m) : 0; }
    X.genres = GENRES.map((_, i) => i).filter(i => X.gcount[i] >= 50).sort((a, b) => X.gcount[b] - X.gcount[a]);
    return X;
  }
  // filtro per interprete: per ogni parola le persone il cui nome la contiene, poi i titoli che hanno nel cast una persona per ogni parola.
  // Il cast dei film arriva in un file a parte (loadCast): finché non c'è il filtro non trova nulla e la vista si aggiorna all'arrivo.
  function castMask(kind, toks) {
    const X = index(kind), c = CAT[kind], n = X.n, m = new Uint8Array(n);
    if (c.cast) {
      const K = c.cast, N = X.cast || (X.cast = K.names.map(catNorm)), P = N.length, T = toks.slice(0, 30), hit = new Uint32Array(P), all = 2 ** T.length - 1;
      T.forEach((t, b) => { for (let j = 0; j < P; j++) if (N[j].includes(t)) hit[j] |= 1 << b; });
      for (let i = 0; i < n; i++) { let got = 0; for (let p = K.off[i], e = K.off[i + 1]; p < e; p++) got |= hit[K.flat[p]]; if (got === all) m[i] = 1; }
    } else if (CATDEF[kind].cast) loadCast(kind);
    else { // serie: il cast sta nelle poche righe che lo hanno
      if (!X.cast) { X.cast = []; c.rows.forEach((r, i) => { if (r.cast) X.cast.push([i, norm(r.cast)]); }); }
      for (const [i, s] of X.cast) if (toks.every(t => s.includes(t))) m[i] = 1;
    }
    return m;
  }
  function order(kind, sort) {
    const X = index(kind);
    if (sort === 'pop') return null; // il catalogo è già ordinato per numero di voti
    const key = sort === 'old' ? 'new' : sort;
    if (X.ord[key]) return X.ord[key];
    // chiave composta (valore decrescente, poi posizione nel catalogo) e ordinamento numerico nativo: niente funzione di confronto
    const n = X.n, K = key === 'avg' ? X.A : key === 'new' ? X.Y : X.W, mul = key === 'w' ? 10000 : 1, top = key === 'w' ? 100000 : key === 'avg' ? 100 : 4000;
    const c = new Float64Array(n); for (let i = 0; i < n; i++) c[i] = (top - Math.round(K[i] * mul)) * n + i;
    c.sort();
    const o = new Uint32Array(n); for (let i = 0; i < n; i++) o[i] = c[i] % n;
    return X.ord[key] = o;
  }
  // ricerca per titolo: serve solo l'insieme delle righe (l'ordine lo decide il filtro), quindi niente classifica.
  // Se il testo nuovo restringe quello di prima (si sta scrivendo) si riparte dalle righe già trovate.
  const SRCH = {};
  function searchRows(kind, q) {
    const toks = norm(q).split(' ').filter(Boolean); if (!toks.length) return null;
    const c = CAT[kind], key = c.gen + ':' + toks.join(' '), last = SRCH[kind];
    if (last && last.key === key) return last.rows;
    return (SRCH[kind] = { key, rows: matchRows(c, toks) }).rows;
  }
  // Le serie dell'utente non hanno id IMDb: si riconoscono dal titolo (in qualsiasi lingua) con exactRows di app.js.
  // Finché i titoli nelle altre lingue non sono arrivati l'abbinamento vede solo titolo principale e italiano: CAT.series.gen fa rifare il conto.
  const titleRows = k => exactRows('series', k);
  const SH = new Map(); // serie dell'utente -> righe abbinate
  function seriesHits(show) {
    const ck = CAT.series.gen + '|' + show.id + '|' + show.title + '|' + (show.orig || '') + '|' + (show.year || '') + '|' + (show.imdb || '');
    let out = SH.get(ck); if (out) return out;
    // con l'id IMDb l'abbinamento è certo: niente confronto dei titoli
    const byId = show.imdb && CAT.series.idx ? CAT.series.idx.get(show.imdb) : null;
    if (byId != null) { out = [byId]; SH.set(ck, out); return out; }
    const rows = CAT.series.rows, all = [];
    for (const t of [show.title, show.orig]) {
      const k = t && norm(t); if (!k) continue;
      for (const i of titleRows(k)) if (!all.includes(i)) all.push(i);
    }
    all.sort((a, b) => a - b); // prima la più votata
    if (!show.year) out = all.length === 1 ? all : []; // senza anno un'omonimia non si può sciogliere: meglio nessun abbinamento
    else {
      // con l'anno: una sola, quella con l'anno più vicino (al massimo uno di scarto); a parità la più votata
      let best = -1, bd = 9;
      for (const i of all) { const y = rows[i].year, d = y ? Math.abs(show.year - y) : 1.5; if ((d <= 1 || !y) && d < bd) { bd = d; best = i; } }
      out = best < 0 ? [] : [best];
    }
    if (SH.size > 2000) SH.clear();
    SH.set(ck, out); return out;
  }
  const findSeries = show => { const hits = seriesHits(show); return hits.length ? hits[0] : -1; };
  let seenKey = null, seenArr = null;
  const showsKey = () => Object.values(S.shows).map(s => s.id + '|' + s.title + '|' + (s.orig || '') + '|' + (s.year || '')).join('\n');
  function seenMask(kind) {
    const X = index(kind), a = new Uint8Array(X.n);
    if (kind === 'films') {
      const idx = CAT.films.idx;
      for (const id in S.films) { const m = S.films[id]; if (m && (m.own || m.rate != null)) { const i = idx.get(id); if (i != null) a[i] = 1; } }
      return a;
    }
    const key = CAT.series.gen + '\n' + showsKey();
    if (key === seenKey && seenArr) return seenArr;
    for (const s of Object.values(S.shows)) for (const i of seriesHits(s)) a[i] = 1;
    seenKey = key; return seenArr = a;
  }
  // lista dei desideri delle serie: S.shows contiene solo le serie seguite, quindi questa resta nel dispositivo
  let SW = LS.get('swish'); if (!SW || typeof SW !== 'object' || Array.isArray(SW)) SW = {};
  let swVer = 0;
  function wishMask(kind) {
    const X = index(kind), a = new Uint8Array(X.n), idx = CAT[kind].idx;
    if (kind === 'films') { for (const id in S.films) if (S.films[id] && S.films[id].wish) { const i = idx.get(id); if (i != null) a[i] = 1; } }
    else for (const id in SW) { const i = idx.get(id); if (i != null) a[i] = 1; }
    return a;
  }
  function toggleSWish(r) {
    if (SW[r.id]) delete SW[r.id]; else SW[r.id] = { name: r.name, year: r.year || null, t: Date.now() };
    fxMark('own:series:' + r.id, { on: !!SW[r.id] }); fxBuzz(8);
    swVer++; LS.set('swish', SW); render(true);
  }
  // Versione indipendente: sulle serie del catalogo due tasti al posto di "Salva". "Da vedere" la aggiunge alle tue serie senza episodi visti,
  // "Vista" la aggiunge con tutti gli episodi usciti già segnati e chiede il voto (che si può saltare). Stagioni ed episodi arrivano da TVmaze.
  const QA = {};
  async function quickAdd(r, mode) {
    if (QA[r.id]) return; QA[r.id] = mode; render(true); if (sheet) renderSheet();
    let n = null;
    try { const got = await lookup(r.name + (r.alt ? ' / ' + r.alt : '') + (r.year ? ' (' + r.year + ')' : ''), false, undefined, r); n = normShow(got && got.raw); if (n && /^tt\d{5,10}$/.test(r.id)) n.imdb = r.id; } catch (e) {}
    delete QA[r.id]; fxBuzz(8); render(true);
    if (!n) { if (sheet) renderSheet(); toast('Non riesco a scaricare gli episodi di ' + r.name + '. Controlla la connessione e riprova.'); return; }
    const unsave = () => { if (SW[r.id]) { delete SW[r.id]; swVer++; LS.set('swish', SW); } };
    if (mode === 'seen') { openSheet({ type: 'seenq', res: n, unsave, al: { mode: 'all' } }); return; } // tutta o fino a dove, poi il voto
    const had = Object.keys(S.shows).length, s = addShow(clone(n), null); unsave(); render(true); if (sheet) renderSheet();
    if (Object.keys(S.shows).length === had) { toast(s.title + ' è già in lista'); return; }
    toast(s.title + ': aggiunta a quelle da vedere', () => { delete S.shows[s.id]; save('shows', s.id); render(true); });
  }
  SHEETS.seenq = body => {
    const n = sheet.res; if (!n) { closeSheet(); return; }
    $('sheet-title').textContent = n.title;
    if (!epList({ seasons: n.seasons, status: n.status, watched: {} }).some(e => e.aired)) {
      body.append(h('p', { class: 'note' }, 'Non è ancora uscito nessun episodio, quindi non c\'è niente da segnare come visto. Puoi metterla tra quelle da vedere.'),
        h('button', { class: 'btn', type: 'button', 'data-k': 'seenwish', onclick: () => { const me = sheet, s = addShow(clone(n), null); if (me.unsave) me.unsave(); closeSheet(); render(true); toast(s.title + ': aggiunta a quelle da vedere'); } }, 'Aggiungi a quelle da vedere'));
      return;
    }
    body.append(h('p', { class: 'note' }, 'L\'hai vista tutta o sei arrivato a un certo punto?'),
      alreadySelect(() => ({ seasons: n.seasons, status: n.status })),
      h('button', { class: 'btn', type: 'button', 'data-k': 'seenok', onclick: () => {
        const me = sheet, s = addShow(clone(n), me.al); if (me.unsave) me.unsave();
        render(true);
        if (!me.al || me.al.mode === 'none') { closeSheet(); toast(s.title + ': aggiunta a quelle da vedere'); return; }
        openSheet({ type: 'vote', id: s.id });
      } }, 'Conferma'));
  };
  // serie già in lista: il tuo voto e a che punto sei, al posto di un generico "tra le tue serie"
  function mineLine(i) {
    let sh = null; try { sh = Object.values(S.shows).find(x => seriesHits(x).includes(i)) || null; } catch (e) {}
    if (!sh) return 'tra le tue serie';
    const sm = summary(sh), r = okRate(sh.rate);
    const st = showStatus(sh, sm).l.toLowerCase();
    return (r != null ? 'Il tuo voto: ' + dec(r) + ' · ' : '') + st;
  }
  // film segnato come visto da Scopri: stessa domanda sul voto delle serie, che si può saltare
  SHEETS.fvote = body => {
    const f = S.films[sheet.id]; if (!f) { closeSheet(); return; }
    $('sheet-title').textContent = 'Che voto gli dai?';
    const cur = okRate(f.rate), set = n => { setItem('films', sheet.id, { name: f.name, year: f.year }, { rate: n }); renderSheet(); };
    body.append(...[h('p', { class: 'note' }, f.name + ' è tra i film visti. Se vuoi, dagli un voto.'),
      h('div', { class: 'votes' }, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => h('button', { class: 'num', type: 'button', 'data-k': 'qv' + n, 'aria-pressed': cur != null && Math.floor(cur) === n ? 'true' : 'false', 'aria-label': 'Voto ' + n, onclick: () => set(n) }, n)).concat(halfBtn(cur, set))),
      cur != null ? h('p', { class: 'note num', role: 'status' }, 'Il tuo voto: ' + dec(cur) + ' su 10. Tocca +\u00bd per il mezzo punto.') : null,
      h('button', { class: cur != null ? 'btn' : 'btn ghost', type: 'button', 'data-k': 'qskip', onclick: () => closeSheet() }, cur != null ? 'Fatto' : 'Salta, lo voto dopo')].filter(Boolean));
  };
  const twoBtns = (r, cls) => { const q = QA[r.id]; return [['wish', 'Da vedere', 'Aggiungi a quelle da vedere '], ['seen', 'Vista', 'Segna come vista ']].map(([m, t, a]) => h('button', { class: cls, type: 'button', 'data-k': m + '-' + r.id, disabled: !!q, 'aria-label': a + r.name, onclick: () => quickAdd(r, m) }, q === m ? '…' : t)); };
  SHEETS.vote = body => {
    const c = S.shows[sheet.id]; if (!c) { closeSheet(); return; }
    $('sheet-title').textContent = 'Che voto le dai?';
    const cur = okRate(c.rate), set = n => { c.rate = n; c.mt = Date.now(); save('shows', c.id); render(true); renderSheet(); };
    body.append(...[h('p', { class: 'note' }, c.title + ' è tra le tue serie. Se vuoi, dalle un voto.'),
      h('div', { class: 'votes' }, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => h('button', { class: 'num', type: 'button', 'data-k': 'qv' + n, 'aria-pressed': cur != null && Math.floor(cur) === n ? 'true' : 'false', 'aria-label': 'Voto ' + n, onclick: () => set(n) }, n)).concat(halfBtn(cur, set))),
      cur != null ? h('p', { class: 'note num', role: 'status' }, 'Il tuo voto: ' + dec(cur) + ' su 10. Tocca +\u00bd per il mezzo punto.') : null,
      h('button', { class: cur != null ? 'btn' : 'btn ghost', type: 'button', 'data-k': 'qskip', onclick: () => { const t = cur != null ? c.title + ': voto ' + dec(cur) : ''; closeSheet(); if (t) toast(t); } }, cur != null ? 'Fatto' : 'Salta, la voto dopo')].filter(Boolean));
  };

  // elenco delle salvate per le altre viste (extra.js, Tutte): le più recenti per prime
  const savedList = () => Object.keys(SW).map(id => { const v = SW[id] || {}; return { id, name: String(v.name || id).slice(0, 160), year: Number.isInteger(v.year) ? v.year : null, t: v.t || 0 }; }).sort((a, b) => b.t - a.t);

  // ---------- filtri ----------
  const DEF = () => ({ q: '', cast: '', g: 0, gAll: false, min: 0, v0: 0, v1: 0, y0: 0, y1: 0, d0: 0, d1: 0, st: -1, s0: 0, s1: 0, prov: 0, unseen: false, wish: false, sort: 'w', open: false, sc: '' });
  const F = { films: DEF(), series: DEF() };
  (() => {
    const saved = LS.get('scopri'); if (!saved || typeof saved !== 'object') return;
    for (const k of ['films', 'series']) {
      const s = saved[k], d = F[k]; if (!s || typeof s !== 'object') continue;
      for (const p in d) if (typeof s[p] === typeof d[p] && (typeof d[p] !== 'number' || isFinite(s[p]))) d[p] = typeof d[p] === 'string' ? s[p].slice(0, 80) : s[p];
      if (!['w', 'avg', 'pop', 'new', 'old'].includes(d.sort)) d.sort = 'w';
    }
  })();
  const persist = () => LS.set('scopri', F);
  const VOTES = { films: [['n', 'Di nicchia', 0, 5000], ['k', 'Noti', 20000, 0], ['p', 'Molto popolari', 200000, 0]], series: [['n', 'Di nicchia', 0, 3000], ['k', 'Note', 10000, 0], ['p', 'Molto popolari', 100000, 0]] };
  const DECADES = [['Anni 2020', 2020, 2029], ['Anni 2010', 2010, 2019], ['Anni 2000', 2000, 2009], ['Anni 90', 1990, 1999], ['Anni 80', 1980, 1989], ['Prima del 1980', 0, 1979]];
  const DUR = [['Sotto 100 min', 0, 99], ['100-130', 100, 130], ['130-160', 131, 160], ['Oltre 160', 161, 0]];
  const SEAS = [['Una sola', 1, 1], ['2-3', 2, 3], ['4-6', 4, 6], ['7 o più', 7, 0]];
  const STATI = [[0, 'Concluse'], [1, 'In corso'], [2, 'In arrivo']];
  const MINS = [6, 6.5, 7, 7.5, 8, 8.5, 9];
  const SORTS = [['w', 'Voto pesato'], ['avg', 'Voto IMDb'], ['pop', 'Popolarità'], ['new', 'Più recenti'], ['old', 'Più vecchi']];

  let lastMs = 0;
  function query(kind, f, limit) {
    const t0 = performance.now(), X = index(kind), n = X.n, isF = kind === 'films';
    let mask = null;
    if (f.q.trim()) { const hits = searchRows(kind, f.q); if (hits) { mask = new Uint8Array(n); for (let k = 0; k < hits.length; k++) mask[hits[k]] = 1; } }
    const cast = norm(f.cast || '').split(' ').filter(Boolean), cn = cast.length; // tutte le parole, in qualsiasi ordine
    const seen = f.unseen ? seenMask(kind) : null, wish = f.wish ? wishMask(kind) : null;
    const ord = order(kind, f.sort), rev = f.sort === 'old';
    const G = X.G, A = X.A, U = X.U, Y = X.Y, M = X.M, ST = X.ST, P = X.P, C = cn ? castMask(kind, cast) : null;
    const g = f.g | 0, gAll = f.gAll, min = Math.round(f.min * 10), v0 = f.v0, v1 = f.v1, y0 = f.y0, y1 = f.y1;
    const m0 = isF ? f.d0 : f.s0, m1 = isF ? f.d1 : f.s1, st = isF ? -1 : f.st, prov = isF ? 0 : f.prov | 0;
    const out = []; let count = 0;
    for (let k = 0; k < n; k++) {
      const i = ord ? ord[rev ? n - 1 - k : k] : k;
      if (mask && !mask[i]) continue;
      if (g) { const x = G[i] & g; if (gAll ? x !== g : !x) continue; }
      if (min && A[i] < min) continue;
      if (v0 && U[i] < v0) continue;
      if (v1 && U[i] >= v1) continue;
      if (y0 && Y[i] < y0) continue;
      if (y1 && (Y[i] > y1 || !Y[i])) continue;
      if (rev && !Y[i]) continue;
      if (m0 && M[i] < m0) continue;
      if (m1 && (M[i] > m1 || !M[i])) continue;
      if (st >= 0 && ST[i] !== st) continue;
      if (prov && !(P[i] & prov)) continue;
      if (seen && seen[i]) continue;
      if (wish && !wish[i]) continue;
      if (C && !C[i]) continue;
      if (out.length < limit) out.push(i);
      count++;
    }
    lastMs = performance.now() - t0;
    return { count, rows: out };
  }
  const cn0 = f => !!norm(f.cast || '');
  function activeLabels(kind, f) {
    const isF = kind === 'films', out = [];
    if (f.g) out.push(bits(f.g, GENRES).join(f.gAll ? ' + ' : ' o '));
    if (f.min) out.push('voto da ' + dec(f.min));
    if (f.v0 || f.v1) { const p = VOTES[kind].find(v => v[2] === f.v0 && v[3] === f.v1); out.push(p ? p[1].toLowerCase() : 'voti ' + (f.v0 ? 'da ' + num(f.v0) : 'sotto ' + num(f.v1))); }
    if (f.y0 || f.y1) out.push(f.y0 && f.y1 ? (f.y0 === f.y1 ? 'del ' + f.y0 : f.y0 + '-' + f.y1) : f.y0 ? 'dal ' + f.y0 : 'fino al ' + f.y1);
    if (isF && (f.d0 || f.d1)) out.push(f.d0 && f.d1 ? f.d0 + '-' + f.d1 + ' min' : f.d0 ? 'da ' + f.d0 + ' min' : 'fino a ' + f.d1 + ' min');
    if (!isF && f.st >= 0) out.push(STATI[f.st] ? STATI[f.st][1].toLowerCase() : '');
    if (!isF && (f.s0 || f.s1)) out.push(f.s0 && f.s1 ? (f.s0 === f.s1 ? f.s0 + (f.s0 === 1 ? ' stagione' : ' stagioni') : f.s0 + '-' + f.s1 + ' stagioni') : f.s0 ? 'da ' + f.s0 + ' stagioni' : 'fino a ' + f.s1 + ' stagioni');
    if (!isF && f.prov) out.push('su ' + bits(f.prov, PROVIDERS).join(' o '));
    if (f.cast.trim()) out.push('con ' + f.cast.trim());
    if (f.unseen) out.push(isF ? 'non visti' : 'non seguite');
    if (f.wish) out.push(isF ? 'da vedere' : 'salvate');
    return out.filter(Boolean);
  }

  // ---------- gusti dell'utente (per la scorciatoia "Per te") ----------
  function taste(kind) {
    const cnt = new Array(GENRES.length).fill(0); let n = 0;
    const add = (g, w) => { if (!g) return; n++; for (let b = 0; g; g >>>= 1, b++) if (g & 1) cnt[b] += w; };
    if (CAT.films && CAT.films.rows) for (const id in S.films) { const m = S.films[id]; if (m && m.rate >= 8) { const i = CAT.films.idx.get(id); if (i != null) add(CAT.films.rows[i].g, 1); } }
    if (CAT.series && CAT.series.rows) {
      // le serie abbandonate non dicono nulla sui gusti; con il voto (1-10) contano quelle da 8 in su, il doppio di una seguita senza voto;
      // una serie votata sotto l'8 non entra
      for (const s of Object.values(S.shows)) {
        if (!s || s.hold === 'stop') continue; // 'stop' è il valore scritto da extra.js per le abbandonate
        const rated = typeof s.rate === 'number' && s.rate >= 1;
        if (rated && s.rate < 8) continue;
        const i = findSeries(s); if (i >= 0) add(CAT.series.rows[i].g, rated ? 2 : 1);
      }
    }
    if (!n) return 0;
    const X = index(kind);
    const top = cnt.map((c, i) => [c ? c / Math.sqrt((X.gcount[i] + 50) / X.n) : 0, i]).filter(x => x[0] > 0 && X.gcount[x[1]] >= 50).sort((a, b) => b[0] - a[0]).slice(0, 3);
    return top.reduce((m, x) => m | (1 << x[1]), 0);
  }
  const hasRated = () => Object.values(S.films).some(m => m && m.rate >= 8);
  const QUICK = {
    films: [
      ['te', 'Per te', 'te'],
      ['gemme', 'Gemme nascoste', { min: 7.5, v0: 0, v1: 5000, unseen: true }],
      ['classici', 'Classici da recuperare', { y1: 1985, min: 8, v0: 20000, unseen: true }],
      ['anno', y => y === NOW_Y ? 'Usciti quest\'anno' : 'Usciti nel ' + y, 'anno'],
      ['brevi', 'Serate brevi', { d1: 99, min: 7, v0: 20000, unseen: true }],
      ['lista', 'Dalla mia lista', { wish: true }]
    ],
    series: [
      ['te', 'Per te', 'te'],
      ['gemme', 'Gemme nascoste', { min: 8, v0: 0, v1: 3000, unseen: true }],
      ['maratona', 'Concluse da maratona', { st: 0, s0: 1, s1: 4, min: 8, v0: 10000, unseen: true }],
      ['mini', 'Miniserie', { st: 0, s0: 1, s1: 1, min: 7.5, v0: 10000, unseen: true }],
      ['anno', y => y === NOW_Y ? 'Uscite quest\'anno' : 'Uscite nel ' + y, 'anno'],
      ['netflix', 'Su Netflix con voto alto', { prov: 1, min: 8, v0: 10000 }],
      ['prime', 'Su Prime Video con voto alto', { prov: 2, min: 8, v0: 10000 }],
      ['disney', 'Su Disney+ con voto alto', { prov: 4, min: 8, v0: 10000 }]
    ]
  };

  // ---------- vista Scopri ----------
  const UI = {};
  const kvotes = n => n >= 1e6 ? dec((n / 1e6).toFixed(1)) + ' mln' : n >= 1e4 ? Math.round(n / 1e3) + ' mila' : num(n);
  const stagioni = (r, own) => { r = seriesNow(r, own); return r.seasons ? r.seasons + (r.seasons === 1 ? ' stagione' : ' stagioni') : null; };
  function applyQuick(kind, key) {
    const q = QUICK[kind].find(x => x[0] === key); if (!q) return;
    const f = F[kind], keep = { open: f.open };
    let patch = q[2];
    if (patch === 'anno') { const y = index(kind).lastY; patch = { y0: y, y1: y, sort: 'pop' }; } // l'anno più recente che il catalogo copre davvero
    if (patch === 'te') {
      if (kind === 'series' && !(CAT.films && CAT.films.rows) && hasRated()) { // i voti ai film aiutano anche per le serie
        loadCat('films', () => { if (S.seg[TAB[kind]] === SEG[kind]) applyQuick(kind, key); });
        if (!CAT.films.err) { toast('Leggo i tuoi voti…'); return; }
      }
      const g = taste(kind);
      patch = { g, gAll: false, min: 7.5, v0: VOTES[kind][1][2], unseen: true };
      if (!g) toast(kind === 'films' ? 'Dai un voto da 8 in su a qualche film: qui troverai consigli nei tuoi generi.' : 'Aggiungi qualche serie o vota dei film: qui troverai consigli nei tuoi generi.');
    }
    Object.assign(f, DEF(), keep, patch, { sc: key });
    const ui = UI[kind]; if (ui) { ui.limit = 50; ui.syncInputs(); ui.refresh(); }
    const m = $('main'); if (m) m.scrollTop = 0;
  }
  function build(kind) {
    const f = F[kind], isF = kind === 'films', X = index(kind), U = [];
    const ui = UI[kind] = { limit: 50, el: null, foc: null, sig: '' };
    const set = patch => { Object.assign(f, patch); f.sc = ''; ui.limit = 50; ui.refresh(); };
    // la ricerca parte 150 ms dopo l'ultimo tasto: scrivendo non si rifà l'elenco a ogni lettera
    let typing = 0;
    const later = fn => { clearTimeout(typing); typing = setTimeout(() => { typing = 0; fn(); }, 150); };
    const chip = (label, on, click, cls) => { const b = h('button', { class: 'chip' + (cls ? ' ' + cls : ''), type: 'button', onclick: click }, label); U.push(() => b.setAttribute('aria-pressed', on() ? 'true' : 'false')); return b; };
    const grp = (label, ...kids) => h('div', { class: 'sc-grp', role: 'group', 'aria-label': label }, h('div', { class: 'sc-lab' }, label), kids);
    const range = (a, b) => (label, lo, hi) => chip(label, () => f[a] === lo && f[b] === hi, () => set(f[a] === lo && f[b] === hi ? { [a]: 0, [b]: 0 } : { [a]: lo, [b]: hi }), 'num');

    const quick = h('div', { class: 'sc-quick', role: 'group', 'aria-label': 'Ricerche pronte' }, QUICK[kind].map(([k, l]) => chip(typeof l === 'function' ? l(X.lastY) : l, () => f.sc === k, () => { if (f.sc === k) { Object.assign(f, DEF(), { open: f.open }); ui.limit = 50; ui.syncInputs(); ui.refresh(); } else applyQuick(kind, k); })));
    // le serie salvate si ritrovano dalla prima riga, come "Da vedere" per i film; il chip c'è solo se ne esiste almeno una
    if (!isF) { const sv = chip('Salvate', () => f.wish, () => set({ wish: !f.wish }), 'num'); sv.id = 'sc-saved'; quick.prepend(sv); U.push(() => { const n = Object.keys(SW).length; sv.hidden = !n && !f.wish; sv.textContent = 'Salvate' + (n ? ' ' + n : ''); }); }
    const qIn = h('input', { class: 'field', id: 'sc-q-' + kind, type: 'search', placeholder: isF ? 'Titolo, in qualsiasi lingua' : 'Titolo della serie', autocomplete: 'off', 'aria-label': 'Cerca per titolo', enterkeyhint: 'search', oninput: e => later(() => set({ q: e.target.value.slice(0, 80) })) });
    const fBtn = h('button', { class: 'btn ghost sc-fbtn', type: 'button', id: 'sc-toggle-' + kind, 'aria-controls': 'sc-panel-' + kind, onclick: () => {
      f.open = !f.open; persist(); ui.refresh(true);
      if (!f.open) return;
      // il pannello scende con una molla, i gruppi lo seguono a cascata (solo i primi: gli altri sono fuori schermo)
      fxPlay(panel, [{ opacity: 0, transform: 'translateY(-14px) scaleY(.9)' }, { opacity: 1, transform: 'none' }], 420, '--e-soft');
      [...panel.children].slice(0, 6).forEach((g, i) => fxPlay(g, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], 260, '--e-out', 70 + i * 34));
    } });
    const castIn = h('input', { class: 'field', id: 'sc-cast-' + kind, type: 'search', placeholder: isF ? 'Es. Tom Hanks' : 'Es. Bryan Cranston', autocomplete: 'off', oninput: e => later(() => set({ cast: e.target.value.slice(0, 60) })) });
    const yIn = (id, key, ph) => h('input', { class: 'field num', id: 'sc-' + id + '-' + kind, type: 'text', inputmode: 'numeric', maxlength: '4', placeholder: ph, autocomplete: 'off', oninput: e => { const v = Number(e.target.value); set({ [key]: /^\d{4}$/.test(e.target.value) && v >= 1880 && v <= 2100 ? v : 0 }); } });
    const y0In = yIn('y0', 'y0', '1990'), y1In = yIn('y1', 'y1', String(X.lastY));
    const syncYears = () => { y0In.value = f.y0 || ''; y1In.value = f.y1 || ''; };
    ui.syncInputs = () => { clearTimeout(typing); typing = 0; qIn.value = f.q; castIn.value = f.cast; syncYears(); };
    const yr = range('y0', 'y1'), vr = range('v0', 'v1');
    const modeBtn = h('button', { class: 'sc-mode', type: 'button', onclick: () => set({ gAll: !f.gAll }) });
    U.push(() => { modeBtn.textContent = f.gAll ? 'Deve averli tutti. Cambia' : 'Ne basta uno. Cambia'; modeBtn.hidden = !(f.g & (f.g - 1)); });
    // generi: i nove più frequenti e quelli scelti; gli altri dietro "Tutti i generi"
    const GTOP = 9, gChips = X.genres.map((i, n) => { const b = chip(GENRES[i], () => !!(f.g & (1 << i)), () => set({ g: f.g ^ (1 << i) })); U.push(() => { b.hidden = !(ui.allG || n < GTOP || (f.g & (1 << i))); }); return b; });
    const allBtn = X.genres.length > GTOP ? h('button', { class: 'sc-mode', type: 'button', id: 'sc-allg-' + kind, onclick: () => { ui.allG = !ui.allG; ui.refresh(true); } }) : null;
    if (allBtn) U.push(() => { allBtn.textContent = ui.allG ? 'Mostra meno generi' : 'Tutti i generi (' + X.genres.length + ')'; allBtn.setAttribute('aria-expanded', ui.allG ? 'true' : 'false'); });
    const panel = h('div', { class: 'sc-panel', id: 'sc-panel-' + kind },
      grp('La mia lista', h('div', { class: 'chips' },
        chip(isF ? 'Solo non visti' : 'Solo serie che non seguo', () => f.unseen, () => set({ unseen: !f.unseen })),
        isF || !window.Standalone || f.wish || Object.keys(SW).length ? chip(isF ? 'Solo dalla lista da vedere' : 'Solo salvate', () => f.wish, () => set({ wish: !f.wish })) : null)),
      grp('Generi', h('div', { class: 'chips' }, gChips), allBtn, modeBtn),
      grp('Voto IMDb minimo', h('div', { class: 'chips' }, MINS.map(v => chip(dec(v) + '+', () => f.min === v, () => set({ min: f.min === v ? 0 : v }), 'num')))),
      grp('Quanti voti ha', h('div', { class: 'chips' }, VOTES[kind].map(v => vr(v[1], v[2], v[3]))), h('p', { class: 'note' }, isF ? 'Di nicchia: meno di 5.000 voti. Noti: almeno 20.000. Molto popolari: almeno 200.000.' : 'Di nicchia: meno di 3.000 voti. Note: almeno 10.000. Molto popolari: almeno 100.000.')),
      grp('Anni', h('div', { class: 'chips' }, DECADES.map(d => { const b = yr(d[0], d[1], d[2]); b.addEventListener('click', syncYears); return b; })),
        h('div', { class: 'sc-years' }, h('label', { class: 'lab' }, 'Dal', y0In), h('label', { class: 'lab' }, 'Al', y1In))),
      isF ? grp('Durata', h('div', { class: 'chips' }, DUR.map(d => range('d0', 'd1')(d[0], d[1], d[2])))) : [
        grp('Stato', h('div', { class: 'chips' }, STATI.map(([v, l]) => chip(l, () => f.st === v, () => set({ st: f.st === v ? -1 : v }))))),
        grp('Stagioni', h('div', { class: 'chips' }, SEAS.map(d => range('s0', 's1')(d[0], d[1], d[2])))),
        grp('Piattaforma in Italia', h('div', { class: 'chips' }, PROVIDERS.map((p, i) => chip(p, () => !!(f.prov & (1 << i)), () => set({ prov: f.prov ^ (1 << i) })))),
          h('p', { class: 'note sc-warn' }, 'Dato di febbraio 2026, presente solo per una parte delle serie: i cataloghi cambiano spesso.'))],
      grp('Attore o attrice', h('label', { class: 'lab' }, h('span', { class: 'sc-sr' }, 'Nome'), castIn), h('p', { class: 'note' }, isF ? 'Il catalogo ha fino a sei nomi del cast per circa metà dei film. Per gli altri apri la scheda del film: il cast arriva da Wikipedia.' : 'Per le serie il catalogo ha il cast solo di pochi titoli: questo filtro ne trova poche.')),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost small', type: 'button', onclick: () => { Object.assign(f, DEF(), { open: true }); ui.limit = 50; ui.syncInputs(); ui.refresh(); } }, 'Azzera i filtri'),
        h('button', { class: 'btn small', type: 'button', id: 'sc-done-' + kind, onclick: () => { f.open = false; persist(); ui.refresh(true); fBtn.focus(); $('main').scrollTop = 0; } }, 'Mostra i risultati')));
    const active = h('p', { class: 'note sc-active' });
    const count = h('strong', { class: 'num', id: 'sc-count-' + kind });
    const sortSel = h('select', { class: 'field', id: 'sc-sort-' + kind, 'aria-label': 'Ordina per', onchange: e => { f.sort = e.target.value; ui.limit = 50; ui.refresh(); } }, SORTS.map(([v, t]) => h('option', { value: v }, t)));
    const list = h('div', { class: 'list', id: 'sc-list-' + kind }), more = h('div', { class: 'sc-more' });
    ui.el = h('div', { class: 'sc', 'data-kind': kind }, quick,
      h('div', { class: 'bar' }, qIn, fBtn), panel, active,
      h('div', { class: 'bar sc-head' }, h('span', { class: 'sc-count', 'aria-live': 'polite' }, count), sortSel), list, more);
    // il fuoco sopravvive al ridisegno: lo si ritrova per id, per data-k o, se la card è sparita, per posizione nell'elenco
    ui.el.addEventListener('focusin', e => {
      const t = e.target, c = t.closest && t.closest('.sc-card');
      ui.foc = { id: t.id || '', k: (t.dataset && t.dataset.k) || '', idx: c && c.parentNode === list ? [...list.children].indexOf(c) : -1, own: !!(t.classList && t.classList.contains('own')) };
    });
    // fuoco passato a un altro controllo: lo registra focusin (o si azzera se è fuori da Scopri). Fuoco sparito nel nulla:
    // di solito è il ridisegno che ha staccato l'elemento, e il ripristino arriva nello stesso istante
    ui.el.addEventListener('focusout', e => { if (!ui.foc) return; if (e.relatedTarget) { if (!ui.el.contains(e.relatedTarget)) ui.foc = null; } else ui.foc.lost = performance.now(); });
    ui.refocus = () => {
      const o = ui.foc, act = document.activeElement; if (!o || sheet || !ui.el.isConnected || (act && act !== document.body)) return;
      if (o.lost && performance.now() - o.lost > 400) { ui.foc = null; return; }
      let el = o.id ? $(o.id) : o.k ? list.querySelector('[data-k="' + o.k + '"]') : null;
      if ((!el || !ui.el.contains(el)) && o.idx >= 0) { const c = list.children[Math.min(o.idx, list.children.length - 1)]; el = c ? c.querySelector(o.own ? '.own' : '.main') : qIn; }
      if (el && ui.el.contains(el)) { try { el.focus({ preventScroll: true }); } catch (e) {} }
    };

    let mineS = null; // serie già seguite: calcolato una volta per ridisegno
    const card = i => {
      const r = CAT[kind].rows[i], mine = isF ? (S.films[r.id] || {}) : {}, saved = !isF && !!SW[r.id], followed = !isF && mineS[i];
      const open = () => openSheet(isF ? { type: 'item', tab: 'film', id: r.id, name: r.name, year: r.year } : { type: 'scat', id: r.id });
      const l1 = isF ? [r.alt || null, r.year || null, r.mins ? r.mins + ' min' : null] : [r.alt || null, r.year || null, stagioni(r), ['Conclusa', 'In corso', 'In arrivo', null][seriesNow(r).st]];
      const pv = isF ? [] : bits(r.prov, PROVIDERS);
      return h('div', { class: 'card sc-card' }, cover(r.name, r.year, r.g, false, kind + ':' + r.id),
        h('button', { class: 'main', 'data-k': 'open-' + r.id, onclick: open, 'aria-label': 'Apri ' + r.name },
          h('span', { class: 't' }, r.name),
          h('span', { class: 'm num' }, l1.filter(Boolean).join(' · ')),
          h('span', { class: 'm' }, bits(r.g, GENRES).slice(0, 3).join(', ')),
          pv.length ? h('span', { class: 'm sc-pv' }, pv.slice(0, 3).join(', ')) : null,
          mine.rate != null || mine.wish || followed ? h('span', { class: 'm sc-mine' }, [mine.rate != null ? 'Il tuo voto: ' + dec(mine.rate) : null, mine.wish ? 'da vedere' : null, followed ? mineLine(i) : null].filter(Boolean).join(' · ')) : null),
        h('div', { class: 'sc-side' },
          h('div', { class: 'rank num', role: 'img', 'aria-label': r.avg ? 'Voto IMDb ' + dec(r.avg) + ' su ' + num(r.users) + ' voti' : 'Nessun voto IMDb' }, r.avg ? dec(r.avg) : '\u2013', h('small', {}, r.users ? kvotes(r.users) : 'IMDb')),
          isF ? (window.Standalone && !mine.own ? h('div', { class: 'sc-two' }, h('button', { class: 'own', type: 'button', 'data-k': 'wish-' + r.id, 'aria-pressed': mine.wish ? 'true' : 'false', 'aria-label': (mine.wish ? 'Togli da quelli da vedere ' : 'Metti tra quelli da vedere ') + r.name, onclick: () => setItem('films', r.id, { name: r.name, year: r.year }, { wish: !mine.wish }) }, 'Da vedere'), fx(h('button', { class: 'own', 'data-k': 'own-' + r.id, 'aria-pressed': mine.own ? 'true' : 'false', 'aria-label': SHELF.film.ownAria[mine.own ? 1 : 0] + r.name, onclick: () => { const on = !mine.own; setItem('films', r.id, { name: r.name, year: r.year }, { own: on }); if (on && window.Standalone && mine.rate == null && S.films[r.id]) openSheet({ type: 'fvote', id: r.id }); } }, mine.own ? SHELF.film.owned : SHELF.film.own), 'own:films:' + r.id, 'fx-on', 'fx-off')) : fx(h('button', { class: 'own', 'data-k': 'own-' + r.id, 'aria-pressed': mine.own ? 'true' : 'false', 'aria-label': SHELF.film.ownAria[mine.own ? 1 : 0] + r.name, onclick: () => { const on = !mine.own; setItem('films', r.id, { name: r.name, year: r.year }, { own: on }); if (on && window.Standalone && mine.rate == null && S.films[r.id]) openSheet({ type: 'fvote', id: r.id }); } }, mine.own ? SHELF.film.owned : SHELF.film.own), 'own:films:' + r.id, 'fx-on', 'fx-off'))
            : window.Standalone ? (followed ? h('span', { class: 'pill ok sc-tua' }, '✓ In lista') : h('div', { class: 'sc-two' }, twoBtns(r, 'own')))
            : fx(h('button', { class: 'own', 'data-k': 'own-' + r.id, 'aria-pressed': saved ? 'true' : 'false', 'aria-label': (saved ? 'Togli dalle salvate ' : 'Salva tra quelle da vedere ') + r.name, onclick: () => toggleSWish(r) }, saved ? '✓ Salvata' : 'Salva'), 'own:series:' + r.id, 'fx-on', 'fx-off')));
    };
    ui.refresh = soft => {
      for (const u of U) u();
      const labels = activeLabels(kind, f);
      fBtn.textContent = (f.open ? 'Chiudi filtri' : 'Filtri') + (labels.length ? ' (' + labels.length + ')' : '');
      fBtn.setAttribute('aria-expanded', f.open ? 'true' : 'false'); panel.hidden = !f.open;
      active.hidden = !labels.length || f.open; active.textContent = labels.length ? 'Filtri: ' + labels.join(', ') + '.' : '';
      if (sortSel.value !== f.sort) sortSel.value = f.sort;
      if (soft) return;
      // stessi filtri e stessi dati dell'ultimo disegno: l'elenco resta com'è (succede a ogni render(true): salvataggi, sincronizzazione, avvisi)
      const sig = JSON.stringify(f, (k, v) => k === 'open' ? undefined : v) + '#' + ui.limit + '#' + dataSig(kind) + '#' + CAT[kind].gen + (CAT[kind].full ? 'F' : CAT[kind].moreErr ? 'E' : 'P') + (CAT[kind].castOk ? 'C' : 'c' + (CAT[kind].castErr || 0));
      if (sig === ui.sig && list.firstChild) { ui.refocus(); return; }
      ui.sig = sig;
      persist();
      if (!isF) mineS = seenMask('series');
      const res = query(kind, f, ui.limit);
      ui.count = res.count; ui.ms = lastMs;
      const all = CAT[kind].rows.length; count.textContent = num(res.count) + (res.count < all ? ' su ' + num(all) : '') + (isF ? ' film' : ' serie'); // con un filtro attivo si vede subito che l'elenco è una parte
      // il conteggio sta anche sul pulsante fisso in fondo al pannello: scegliendo i filtri si vede subito quanti titoli restano
      const dn = $('sc-done-' + kind); if (dn) dn.textContent = res.count ? 'Mostra ' + num(res.count) + (isF ? ' film' : ' serie') : 'Nessun risultato';
      list.replaceChildren(...res.rows.map(card));
      more.replaceChildren();
      // cast non caricato: dopo due tentativi falliti (li conta app.js in castErr, se lo espone) si dice, invece di restare in attesa
      const c = CAT[kind], castKo = cn0(f) && !c.castOk && (c.castErr || 0) >= 2;
      const wait = [f.q.trim() && !c.full && !c.moreErr ? 'Cerco anche negli altri titoli…' : null, cn0(f) && !c.castOk && !castKo ? 'Carico i nomi del cast…' : null].filter(Boolean);
      if (wait.length) more.append(h('p', { class: 'note', role: 'status' }, wait.join(' ')));
      // titoli nelle altre lingue non arrivati (due tentativi falliti): la ricerca vede solo titolo originale e italiano, e va detto
      if (f.q.trim() && !c.full && c.moreErr) more.append(h('p', { class: 'note sc-warn', role: 'status', 'data-k': 'sc-partial' }, 'Ricerca solo su titolo originale e italiano: gli altri titoli non sono arrivati. Ricarica la pagina per riprovare.'));
      if (castKo) more.append(h('p', { class: 'note sc-warn', role: 'alert' }, 'Non riesco a caricare i nomi del cast. Riprova più tardi.'));
      if (!res.count) more.append(h('p', { class: 'note' }, castKo ? 'Togli il nome dell\'interprete per vedere gli altri risultati.' : 'Nessun titolo con questi filtri. Prova a toglierne qualcuno.'));
      // film che il catalogo non ha: si aggiunge a mano, come nel segmento Catalogo
      const nm = f.q.trim().slice(0, 120);
      if (isF && !res.count && nm && (c.full || c.moreErr)) more.append(h('button', { class: 'btn ghost', type: 'button', id: 'sc-hand', style: 'white-space:normal', onclick: () => {
        if (Object.values(S.films).some(g => g.custom && norm(g.name) === norm(nm))) { toast(nm.slice(0, 60) + ' c\'è già nel tuo elenco'); return; }
        const id = 'c' + Date.now().toString(36); setItem('films', id, { name: nm, year: null }, { own: true, custom: true });
        toast(nm.slice(0, 60) + SHELF.film.added, () => { delete S.films[id]; save('films', id); render(true); });
      } }, 'Aggiungi "' + nm.slice(0, 30) + '" a mano'));
      if (res.count > res.rows.length) more.append(h('button', { class: 'btn ghost', type: 'button', id: 'sc-more-' + kind, onclick: () => { const from = ui.limit; ui.foc = { id: '', k: '', idx: from, own: false }; ui.limit += 50; ui.refresh(); showNewFrom(list, from); } }, 'Mostra altri 50')); // il fuoco passa alla prima card nuova
      more.append(h('p', { class: 'note' }, 'Voti IMDb del 27 dicembre 2026. Il voto pesato corregge i titoli con pochi voti avvicinandoli alla media del catalogo.'));
      ui.refocus();
    };
    ui.syncInputs();
    return ui;
  }
  // impronta dei dati dell'utente da cui dipendono elenco e card: se non cambia, l'elenco non si ricalcola
  function dataSig(kind) {
    if (kind === 'series') return swVer + '|' + showsKey();
    let x = 0, n = 0;
    for (const id in S.films) { const m = S.films[id]; if (!m) continue; n++; x = (Math.imul(x, 31) + hash(id) + (m.own ? 1 : 0) + (m.wish ? 2 : 0) + (m.rate == null ? 0 : (m.rate + 1) * 4)) | 0; }
    return n + ':' + x;
  }
  // richiami stabili per loadCat: una sola registrazione anche con molti ridisegni durante il caricamento
  const onCatView = () => { const k = KIND[S.tab]; if (k && S.seg[S.tab] === SEG[k]) render(true); };
  const onCatShow = () => { if (sheet && sheet.type === 'show') renderSheet(); };
  const onCatScat = () => { if (sheet && sheet.type === 'scat') renderSheet(); };
  // arrivano i titoli nelle altre lingue o il cast: l'elenco di Scopri si rifà (solo se è in pagina e i dati usati sono cambiati, lo decide l'impronta)
  // e la scheda aperta si aggiorna se adesso ha qualcosa in più da mostrare
  let shown = null; // ultima serie seguita disegnata nella scheda: [id, riga del catalogo]
  const onMore = kind => what => {
    const ui = UI[kind];
    if (ui && ui.el.isConnected && KIND[S.tab] === kind && S.seg[S.tab] === SEG[kind]) ui.refresh();
    if (!sheet) return;
    if (what === 'cast' && kind === 'films' && sheet.type === 'item' && sheet.tab === 'film') { const r = catInfo('films', sheet.id); if (r && r.cast) renderSheet(); }
    if (what === 'titles' && kind === 'series' && sheet.type === 'show' && shown && shown[0] === sheet.id) { const s = S.shows[sheet.id]; if (s && findSeries(s) !== shown[1]) renderSheet(); }
  };
  const MORE = { films: onMore('films'), series: onMore('series') };
  function viewScopri(root) {
    const kind = KIND[S.tab]; if (!kind) return;
    const c = loadCat(kind, onCatView);
    if (c.err) { root.append(h('p', { class: 'note sc-warn' }, 'Non riesco a caricare il catalogo. Ricarica la pagina.')); return; }
    if (!c.rows) { root.append(h('div', { class: 'row' }, h('span', { class: 'spin' }), h('span', { class: 'note' }, 'Carico il catalogo…'))); return; }
    catOn(kind, MORE[kind]);
    const ui = UI[kind] || build(kind);
    root.append(ui.el); ui.refresh();
  }
  function goScopri(kind, patch) {
    Object.assign(F[kind], DEF(), patch);
    const ui = UI[kind]; if (ui) { ui.limit = 50; ui.syncInputs(); }
    persist();
    if (sheet) closeSheet();
    S.seg[TAB[kind]] = SEG[kind]; go(TAB[kind]);
  }

  // ---------- informazioni del catalogo nella scheda ----------
  // mini: nella scheda di una serie seguita la copertina è piccola e i dati stanno su due righe, così gli episodi restano in prima schermata
  function hero(body, kind, r, title, year, mini, art, own) {
    const isF = kind === 'films';
    const facts = [];
    if (r) {
      if (r.avg) facts.push(h('div', { class: 'sc-score' }, h('b', { class: 'num' }, dec(r.avg)), h('span', {}, 'IMDb', h('br'), h('span', { class: 'num' }, num(r.users) + ' voti'))));
      const line = isF ? [r.year || null, r.mins ? (r.mins >= 60 ? Math.floor(r.mins / 60) + ' h ' + (r.mins % 60 ? (r.mins % 60) + ' min' : '') : r.mins + ' min') : null]
        : [r.year || null, ['Conclusa', 'In corso', 'In arrivo', null][seriesNow(r, own).st]];
      if (!mini && line.filter(Boolean).length) facts.push(h('div', { class: 'sc-fact num' }, line.filter(Boolean).join(' · ')));
      const now = isF ? null : seriesNow(r, own);
      if (now && now.seasons) facts.push(h('div', { class: 'sc-fact num' }, stagioni(r, own) + (now.eps ? ' · ' + now.eps + (now.eps === 1 ? ' episodio' : ' episodi') : '')));
      if (r.alt && r.alt !== title) facts.push(h('div', { class: 'sc-fact' }, r.alt));
    } else if (year) facts.push(h('div', { class: 'sc-fact num' }, year));
    const box = h('div', { class: 'sc-hero' + (mini ? ' mini' : '') }, fx(cover(title, year, r ? r.g : 0, !mini, art || (r ? kind + ':' + r.id : '')), mini ? '' : 'sheet', 'fx-cov'), h('div', { class: 'sc-facts' }, facts));
    body.prepend(box);
  }
  // skipProv: la scheda completa ha già "Dove vederla in Italia", più recente del dato del catalogo
  function catBlock(body, kind, r, skipProv) {
    if (!r) return;
    const isF = kind === 'films', gs = GENRES.map((g, i) => [g, i]).filter(x => r.g & (1 << x[1]));
    if (gs.length) body.append(h('h2', { class: 'sec' }, 'Generi'), h('div', { class: 'chips' }, gs.map(([g, i]) => h('button', { class: 'chip', type: 'button', 'aria-label': 'Scopri altri titoli del genere ' + g, onclick: () => goScopri(kind, { g: 1 << i, min: 7, unseen: true }) }, g))),
      h('p', { class: 'note' }, 'Tocca un genere per trovare ' + (isF ? 'altri film' : 'altre serie') + ' simili con voto alto.'));
    if (r.cast) body.append(h('h2', { class: 'sec' }, 'Nel cast'), h('div', { class: 'chips' }, r.cast.split(',').map(x => x.trim()).filter(Boolean).slice(0, 6).map(n => h('button', { class: 'chip', type: 'button', 'aria-label': 'Scopri altri titoli con ' + n, onclick: () => goScopri(kind, { cast: n.slice(0, 60) }) }, n))),
      h('p', { class: 'note' }, 'Alcuni nomi dal cast, non in ordine di importanza. Tocca un nome per trovare altri titoli.'));
    if (!isF && !skipProv) {
      const pv = bits(r.prov, PROVIDERS);
      if (pv.length) body.append(h('h2', { class: 'sec' }, 'Dove vederla'), h('div', { class: 'kv' }, pv.map(p => h('span', { class: 'pill' }, p))),
        h('p', { class: 'note sc-warn' }, 'Piattaforme in Italia a febbraio 2026: potrebbero essere cambiate.'));
    }
  }

  // ---------- scheda completa con Claude ----------
  let FULL = LS.get('full'); if (!FULL || typeof FULL !== 'object' || Array.isArray(FULL)) FULL = {};
  let fq = null; // richiesta in corso o ultimo messaggio: {key, busy, msg}
  const T = (x, n) => typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, n) : '';
  function httpsUrl(u) {
    if (typeof u !== 'string' || u.length > 300 || !/^https:\/\//i.test(u.trim())) return '';
    try { const p = new URL(u.trim()); return p.protocol === 'https:' && !p.username && !p.password && p.hostname.includes('.') ? p.href : ''; } catch (e) { return ''; }
  }
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'fonte'; } };
  function normFull(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || d.found === false) return null;
    const list = (a, n, len) => (Array.isArray(a) ? a : []).map(x => T(x, len)).filter(Boolean).slice(0, n);
    const numIn = (x, lo, hi) => { const v = typeof x === 'string' ? parseFloat(x.replace(',', '.')) : x; return typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : null; };
    const rt = d.ratings && typeof d.ratings === 'object' ? d.ratings : {};
    const imdb = numIn(rt.imdb, 0.1, 10), rot = numIn(rt.rottenTomatoes, 0, 100), meta = numIn(rt.metacritic, 0, 100);
    const out = {
      plot: T(d.plot, 500),
      directors: list(d.directors, 4, 60),
      cast: (Array.isArray(d.cast) ? d.cast : []).map(c => typeof c === 'string' ? { name: T(c, 60), role: '' } : c && typeof c === 'object' ? { name: T(c.name, 60), role: T(c.role, 60) } : null).filter(c => c && c.name).slice(0, 10),
      streaming: list(d.streaming, 8, 40), rent: list(d.rent, 8, 40),
      imdb: imdb == null ? null : Math.round(imdb * 10) / 10, rt: rot == null ? null : Math.round(rot), mc: meta == null ? null : Math.round(meta),
      reviews: (Array.isArray(d.reviews) ? d.reviews : []).map(r => r && typeof r === 'object' ? { source: T(r.source, 60), text: T(r.summary, 300), url: httpsUrl(r.url) } : null).filter(r => r && r.text && r.source).slice(0, 3),
      sources: (Array.isArray(d.sources) ? d.sources : []).map(httpsUrl).filter(Boolean).slice(0, 5)
    };
    return out.plot || out.cast.length || out.reviews.length || out.streaming.length ? out : null;
  }
  function fullPrompt(m) {
    const what = m.kind === 'films' ? 'film' : 'TV series';
    return 'You are the data source of a personal film and TV tracker used in Italy. Today is ' + today() + '.\n' +
      'Use web search to collect reliable information about this ' + what + ': title ' + JSON.stringify(String(m.name).slice(0, 160)) +
      (m.alt ? ', also known as ' + JSON.stringify(String(m.alt).slice(0, 160)) : '') + (m.year ? ', year ' + m.year : '') + (m.imdb ? ', IMDb id ' + m.imdb : '') + '.\n' +
      'Reply with ONLY one JSON object, no other text, in this shape:\n' +
      '{"found":true,"plot":"...","directors":["..."],"cast":[{"name":"...","role":"..."}],"streaming":["Netflix"],"rent":["Apple TV"],"ratings":{"imdb":8.1,"rottenTomatoes":93,"metacritic":80},"reviews":[{"source":"...","summary":"...","url":"https://..."}],"sources":["https://..."]}\n' +
      'Rules:\n' +
      '- plot: the premise in Italian, written in your own words, no spoilers, max 500 characters.\n' +
      '- directors: the director(s)' + (m.kind === 'films' ? '' : ' or, for a series, the creator(s)') + ', max 4 names.\n' +
      '- cast: the 6 to 8 main actors with the name of the character they play (role), most important first.\n' +
      '- streaming: services where it is included in a subscription in ITALY today (for example Netflix, Prime Video, Disney+, NOW, Apple TV+, Paramount+, RaiPlay, Mediaset Infinity). rent: services where it can be rented or bought digitally in Italy today. Use [] when you find none or cannot verify it: never guess.\n' +
      '- ratings: imdb from 1 to 10, rottenTomatoes is the critics Tomatometer from 0 to 100, metacritic is the Metascore from 0 to 100. Use null for a value you could not verify.\n' +
      '- reviews: 2 or 3 reviews from authoritative publications (major newspapers or film magazines, Italian ones when available). For each: source is the publication name, summary is its judgement paraphrased in Italian in your own words (max 240 characters, no direct quotes), url is the https address of the review.\n' +
      '- sources: up to 5 https URLs of the pages you relied on.\n' +
      '- If you cannot identify this ' + what + ' reply {"found":false}.';
  }
  function fullErr(e) {
    const c = e && e.code;
    if (['none', 'not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(c)) return 'Le richieste a Claude non sono attive qui. Controlla di averle consentite.';
    if (c === 'rate_limited') return 'Troppe richieste in poco tempo. Riprova tra un minuto.';
    if (c === 'session_expired') return 'Sessione scaduta: accedi di nuovo a Claude e riprova.';
    if (c === 'invalid_json' || c === 'empty_completion' || c === 'refused' || c === 'not_found') return 'Nessuna scheda trovata per questo titolo.';
    return 'La richiesta si è interrotta. Controlla la connessione e riprova.';
  }
  async function askFull(key, m) {
    if (fq && fq.busy) return;
    // controllore proprio: quello di app.js (ctl) appartiene alle ricerche delle serie e può essere sostituito mentre si aspetta
    const ac = new AbortController(), me = fq = { key, busy: true, msg: '', ac }, inSheet = sheet;
    const watch = setInterval(() => { if (sheet !== inSheet) ac.abort(); }, 250); // scheda chiusa o cambiata: la richiesta si ferma
    renderSheet();
    try {
      // versione indipendente: i dati arrivano da TVmaze e Wikipedia invece che da Claude
      const sa = window.Standalone, sample = sa ? null : await getSample(); // un rifiuto non blocca i tentativi successivi
      const lim = sa ? null : await sample.limits().catch(() => null), web = sa ? true : !!(lim && lim.webSearch);
      if (ac.signal.aborted) throw { code: 'cancelled' };
      const raw = sa ? await sa.full(m, ac.signal) : await sample.json(fullPrompt(m), { webSearch: web, signal: ac.signal, cache: false });
      if (ac.signal.aborted) throw { code: 'cancelled' };
      const d = normFull(raw); if (!d) throw { code: 'not_found' };
      FULL[key] = { t: Date.now(), web, d };
      const ids = Object.keys(FULL); // al massimo 150 schede, via le più vecchie
      if (ids.length > 150) ids.sort((a, b) => FULL[a].t - FULL[b].t).slice(0, ids.length - 150).forEach(id => { delete FULL[id]; });
      LS.set('full', FULL);
    } catch (e) { me.msg = ac.signal.aborted || (e && (e.code === 'cancelled' || e.name === 'AbortError')) ? '' : fullErr(e); }
    clearInterval(watch);
    me.busy = false;
    if (sheet && sheet === inSheet) renderSheet();
  }
  const AUTO = new Set(); // versione indipendente: la scheda si scarica da sola alla prima apertura
  function fullBlock(body, key, m) {
    // le serie seguite usano il proprio id (non cambia quando arriva il catalogo o cambia l'abbinamento);
    // una scheda già salvata sotto l'id IMDb viene copiata sotto la chiave stabile la prima volta che serve
    if (!FULL[key] && m.imdb && m.imdb !== key && FULL[m.imdb]) { FULL[key] = FULL[m.imdb]; LS.set('full', FULL); }
    const st = FULL[key], isF = m.kind === 'films', busy = fq && fq.key === key && fq.busy, msg = fq && fq.key === key ? fq.msg : '';
    const box = h('section', { class: 'sc-full', 'aria-label': 'Scheda completa' });
    body.append(h('h2', { class: 'sec' }, 'Scheda completa'), box);
    const d = st && st.d && typeof st.d === 'object' ? normStored(st.d) : null;
    if (d) {
      if (d.plot) box.append(h('p', { class: 'sc-plot' }, d.plot));
      if (d.directors.length) box.append(h('p', { class: 'sc-line' }, h('b', {}, isF ? 'Regia ' : 'Regia o ideazione '), d.directors.join(', ')));
      if (d.imdb != null || d.rt != null || d.mc != null) box.append(h('div', { class: 'sc-rates' },
        [['IMDb', d.imdb != null ? dec(d.imdb) : null, 'su 10'], ['Rotten Tomatoes', d.rt != null ? d.rt + '%' : null, 'critica'], ['Metacritic', d.mc != null ? d.mc : null, 'su 100']].map(([l, v, u]) => h('div', { class: 'sc-rate' + (v == null ? ' na' : '') }, h('b', { class: 'num' }, v == null ? '\u2013' : v), h('span', {}, l), h('small', {}, v == null ? 'non trovato' : u)))));
      box.append(h('h3', { class: 'sc-h' }, isF ? 'Dove vederlo in Italia' : 'Dove vederla in Italia'));
      if (d.streaming.length) box.append(h('div', { class: 'kv' }, h('span', {}, 'In abbonamento'), d.streaming.map(p => h('span', { class: 'pill ok' }, p))));
      if (d.rent.length) box.append(h('div', { class: 'kv' }, h('span', {}, 'Noleggio o acquisto'), d.rent.map(p => h('span', { class: 'pill' }, p))));
      if (!d.streaming.length && !d.rent.length) box.append(h('p', { class: 'note' }, 'Le piattaforme di oggi non sono disponibili in questa versione.'));
      if (d.cast.length) box.append(h('h3', { class: 'sc-h' }, 'Cast principale'), h('ul', { class: 'sc-cast' }, d.cast.map(c => h('li', {}, h('b', {}, c.name), c.role ? h('span', {}, c.role) : null))));
      if (d.reviews.length) box.append(h('h3', { class: 'sc-h' }, 'Cosa dice la critica'), ...d.reviews.map(r => h('div', { class: 'sc-rev' }, h('p', {}, r.text), h('div', { class: 'sc-src' }, r.source, r.url ? [' · ', h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, 'Leggi la recensione')] : null))));
      if (d.sources.length) box.append(h('div', { class: 'sc-links' }, h('span', {}, 'Fonti: '), d.sources.map((u, i) => [i ? ', ' : null, h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, host(u))])));
      box.append(h('p', { class: 'note sc-warn' }, 'Dati da Wikipedia e TVmaze, scaricati il ' + fmtDate(iso(new Date(st.t))) + '. Possono contenere errori: sono sintesi, non citazioni. Verifica sulle fonti.' + (st.web === false ? ' La ricerca web non era disponibile: vengono dalla memoria di Claude.' : '')));
    } else if (!busy) box.append(h('p', { class: 'note' }, window.Standalone ? 'Trama, regia e cast da Wikipedia' + (isF ? '' : ' e TVmaze') + '. Restano salvati su questo dispositivo.' : 'Trama, cast con i ruoli, regia, dove vederl' + (isF ? 'o' : 'a') + ' oggi in Italia, voti di IMDb, Rotten Tomatoes e Metacritic, recensioni. Claude li cerca sul web solo quando tocchi il pulsante; il risultato resta salvato su questo dispositivo e può contenere errori.'));
    if (window.Standalone && !st && !busy && !msg && !(fq && fq.busy) && !AUTO.has(key) && navigator.onLine !== false) { AUTO.add(key); setTimeout(() => { if (sheet && !FULL[key] && !(fq && fq.busy)) askFull(key, m); }, 0); }
    if (busy) box.append(h('div', { class: 'row' }, h('span', { class: 'spin' }), h('span', { class: 'note', role: 'status' }, window.Standalone ? 'Scarico la scheda…' : 'Claude cerca sul web. Può volerci fino a un minuto.')),
      h('button', { class: 'btn ghost small', type: 'button', 'data-k': 'sc-stop', onclick: () => { if (fq) { if (fq.ac) fq.ac.abort(); fq.busy = false; fq.msg = ''; } renderSheet(); const b = $('sc-ask'); if (b) b.focus(); } }, 'Interrompi'));
    else {
      if (msg) box.append(h('p', { class: 'note sc-warn', role: 'alert' }, msg));
      box.append(h('button', { class: d ? 'btn ghost small' : 'btn', type: 'button', id: 'sc-ask', onclick: () => askFull(key, m) }, window.Standalone ? (d ? 'Aggiorna la scheda' : 'Scarica la scheda completa') : d ? 'Aggiorna la scheda con Claude' : 'Scheda completa con Claude'));
    }
  }
  // i dati salvati passano di nuovo dalla convalida: localStorage può essere stato alterato
  function normStored(d) {
    return normFull({ found: true, plot: d.plot, directors: d.directors, cast: d.cast, streaming: d.streaming, rent: d.rent, ratings: { imdb: d.imdb, rottenTomatoes: d.rt, metacritic: d.mc }, reviews: (Array.isArray(d.reviews) ? d.reviews : []).map(r => r && typeof r === 'object' ? { source: r.source, summary: r.text, url: r.url } : null), sources: d.sources });
  }

  // ---------- agganci alle schede ----------
  const hasFull = key => !!(FULL[key] && FULL[key].d);
  HOOKS.item.push((body, x) => {
    if (x.kind === 'games') {
      // anche la scheda del gioco apre con la copertina, come film e serie: piccola, accanto ai dati
      const kv = body.querySelector(':scope > .kv');
      if (kv) { const box = h('div', { class: 'sc-hero mini sc-ghero' }, cover(x.name, x.year, 0, false, 'games:' + x.id)); kv.replaceWith(box); box.append(kv); }
      return;
    }
    if (x.kind !== 'films') return;
    if (x.info) catOn('films', MORE.films);
    hero(body, 'films', x.info, x.name, x.year);
    const m = { kind: 'films', name: x.name, alt: x.info ? x.info.alt : '', year: x.year, imdb: x.info ? x.id : '' };
    // film non ancora visto: trama e dove vederlo servono per decidere, quindi stanno in alto, subito sotto Visto / Da vedere
    const chips = body.querySelector(':scope > .chips'), first = !(S.films[x.id] && S.films[x.id].own) && chips ? h('div', { class: 'sc-first' }) : null;
    if (first) { chips.after(first); fullBlock(first, x.id, m); }
    catBlock(body, 'films', x.info);
    if (!first) fullBlock(body, x.id, m);
  });
  HOOKS.show.push((body, show) => {
    const c = loadCat('series', onCatShow);
    const i = c.rows ? findSeries(show) : -1, r = i >= 0 ? c.rows[i] : null;
    if (c.rows) { catOn('series', MORE.series); shown = [show.id, i]; }
    hero(body, 'series', r, show.title, show.year, true, 'show:' + show.id, show);
    catBlock(body, 'series', r, hasFull(show.id) || (r && hasFull(r.id)));
    if (r) body.append(h('a', { href: 'https://www.imdb.com/title/' + r.id + '/', target: '_blank', rel: 'noopener' }, 'Apri la scheda su IMDb'));
    fullBlock(body, show.id, { kind: 'series', name: show.orig || show.title, alt: show.orig && show.orig !== show.title ? show.title : (r ? r.alt : ''), year: show.year || (r && r.year), imdb: r ? r.id : '' });
  });
  // scheda di una serie del catalogo non ancora seguita
  SHEETS.scat = body => {
    const c = loadCat('series', onCatScat);
    if (!c.rows) { $('sheet-title').textContent = 'Serie'; body.append(h('div', { class: 'row' }, h('span', { class: 'spin' }), h('span', { class: 'note' }, 'Carico il catalogo…'))); return; }
    const i = c.idx.get(String(sheet.id)), r = i == null ? null : c.rows[i];
    if (!r) { closeSheet(); return; }
    $('sheet-title').textContent = r.name;
    hero(body, 'series', r, r.name, r.year);
    const mineShow = Object.values(S.shows).find(s => seriesHits(s).includes(i)), saved = !!SW[r.id];
    body.append(h('div', { class: 'chips' },
      mineShow ? h('button', { class: 'chip', type: 'button', 'aria-pressed': 'true', onclick: () => openSheet({ type: 'show', id: mineShow.id }) }, '✓ Tra le tue serie: apri gli episodi')
        : window.Standalone ? [twoBtns(r, 'chip'), h('button', { class: 'chip', type: 'button', id: 'sc-follow', onclick: () => { openSheet({ type: 'add', q: r.name }); if (sheet && sheet.run) sheet.run(r.name, r); } }, 'Sono a metà: scelgo l\'episodio')]
: h('button', { class: 'chip', type: 'button', id: 'sc-follow', onclick: () => { openSheet({ type: 'add', q: r.name }); if (sheet && sheet.run) sheet.run(r.name, r); } }, 'Aggiungi alle mie serie'),
      window.Standalone ? null : h('button', { class: 'chip', type: 'button', id: 'sc-save', 'aria-pressed': saved ? 'true' : 'false', 'aria-label': saved ? 'Salvata: togli dalle salvate' : 'Salva tra quelle da vedere', onclick: () => toggleSWish(r) }, saved ? '✓ Salvata' : 'Salva')));
    if (!mineShow && window.Standalone) body.append(h('p', { class: 'note' }, 'Da vedere: la aggiunge alle tue serie. Vista: ti chiede fin dove sei arrivato e il voto.'));
    else if (!mineShow) body.append(h('p', { class: 'note' }, 'Aggiungendola, Ripiano scarica stagioni, episodi e date. Le serie salvate restano su questo dispositivo: le ritrovi in fondo a Tutte e in Scopri.'));
    catBlock(body, 'series', r, hasFull(r.id));
    body.append(h('a', { href: 'https://www.imdb.com/title/' + r.id + '/', target: '_blank', rel: 'noopener' }, 'Apri la scheda su IMDb'));
    fullBlock(body, r.id, { kind: 'series', name: r.name, alt: r.alt, year: r.year, imdb: r.id });
  };

  // ---------- registrazione ----------
  SEGS.film.push(['fscopri', 'Scopri']); SEGS.serie.push(['sscopri', 'Scopri']);
  VIEWS.fscopri = viewScopri; VIEWS.sscopri = viewScopri;
  window.Scopri = { F, UI, query, cover, normFull, goScopri, seriesHits, findSeries, taste, saved: savedList, toggleSaved: toggleSWish, get ms() { return lastMs; } };
  render(true); // app.js applica qui il segmento Scopri salvato prima di una ricarica (S.wantSeg) e ignora la chiamata se start() non è ancora partito
})();
