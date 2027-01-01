'use strict';
/* Ripiano: "Cerca ovunque". Un campo solo: prima i titoli già vostri, poi i cataloghi di serie, film e giochi.
   La ricerca è quella di app.js (loadCat, searchCat, catScan, catHas, catP1): qui si decide quando farla partire e come mostrarla.
   In più c'è solo il ripiego per gli errori di battitura (simili), usato quando la ricerca normale trova poco o niente.
   - Ogni testo nuovo ha un numero (run): quello che arriva per un testo vecchio si butta. Le righe già in pagina restano solo se valgono anche per il testo nuovo.
   - L'interfaccia (ui.root) si costruisce una volta e si riattacca a ogni renderSheet: testo, posizione e copertine non si perdono.
   - Dalla scheda di un risultato si torna alla ricerca con Indietro (una voce di cronologia in più, come in stasera.js), Esc o il pulsante in alto.
   Ricerche recenti solo su questo telefono: ripiano.cerca.recenti. */
(function () {
  try {
    const box = $('sheet-body'), scr = box.parentNode, now = () => performance.now();
    const KS = ['series', 'films', 'games'];
    const K = {
      series: { doc: 'shows', tab: 'serie', one: 'serie', lab: 'Serie', chip: 'Serie', head: 'Serie', all: 'tutte le' },
      films: { doc: 'films', tab: 'film', one: 'film', lab: 'Film', chip: 'Film', head: 'Film', all: 'tutti i', cfg: SHELF.film },
      games: { doc: 'games', tab: 'giochi', one: 'giochi', lab: 'Gioco', chip: 'Giochi', head: 'Giochi', all: 'tutti i', cfg: SHELF.giochi }
    };
    const mine = () => !!sheet && sheet.type === 'cerca';
    const NF = new Intl.NumberFormat('it-IT', { useGrouping: 'always' }), num = n => NF.format(n); // toLocaleString ne costruirebbe uno a ogni numero
    const desk = () => matchMedia('(hover:hover) and (pointer:fine)').matches;
    const okId = id => typeof id === 'string' ? id : String(id);
    const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); for (const [k, v] of [['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2.4'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true'], ['focusable', 'false']]) s.setAttribute(k, v); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); return s; };
    const LENS = 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.6 15.6L20.5 20.5', CLOCK = 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2', BACK = 'M15 5l-7 7 7 7', CROSS = 'M6 6l12 12M18 6L6 18';

    // ---------- stato ----------
    const st = { q: '', key: '', toks: [], run: 0, kind: '', lim: 30, all: false, enter: 0, R: {}, sim: null, simKey: '', scroll: 0, last: '', timer: 0, done: 0 }; // done: ultimo testo (run) arrivato in pagina
    const touched = new Set(); // titoli cambiati da qui, per il testo di adesso: le loro righe non si spostano
    const wait = new Set(), added = new Map(); // serie in arrivo; serie aggiunte da qui: id del catalogo -> id nello scaffale
    let ui = null, deep = false, twice = false, leaving = 0, ver = 0; // ver cambia a ogni render: dati nuovi
    const kinds = () => st.kind ? [st.kind] : KS;

    // ---------- ricerche recenti ----------
    const recents = () => { const a = LS.get('cerca.recenti'); return (Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && x.trim()).slice(0, 8); };
    function remember() { const q = st.q.replace(/\s+/g, ' ').trim().slice(0, 80); if (norm(q).length < 2) return; LS.set('cerca.recenti', [q].concat(recents().filter(x => norm(x) !== norm(q))).slice(0, 8)); }

    // ---------- titoli già vostri ----------
    const TX = new WeakMap(); // documento -> testi normalizzati, nello stesso formato dei cataloghi
    function ownText(kind, d) {
      const a = kind === 'series' ? d.title : d.name, b = kind === 'series' ? d.orig || '' : '', o = TX.get(d); if (o && o.a === a && o.b === b) return o.s;
      const s = '\n' + norm(a || '') + '\n' + (b && b !== a ? norm(b) + '\n' : ''); TX.set(d, { a, b, s }); return s;
    }
    // serie dello scaffale -> riga del catalogo: l'abbinamento lo fa Scopri e la prima volta costa, quindi si prepara a pezzi (prep)
    const SR = new Map(); let srGen = -1;
    const SK = new WeakMap(), srKey = s => { const o = SK.get(s); if (o && o.t === s.title && o.o === s.orig && o.y === s.year && o.i === s.imdb) return o.k; const k = s.id + '|' + s.title + '|' + (s.orig || '') + '|' + (s.year || '') + '|' + (s.imdb || ''); SK.set(s, { t: s.title, o: s.orig, y: s.year, i: s.imdb, k }); return k; };
    const rowOf = (kind, id, d) => { const c = CAT[kind]; if (!c || !c.rows) return -1; if (kind === 'series') { const i = SR.get(srKey(d)); return i == null ? -1 : i; } const i = c._idx ? c._idx.get(id) : null; return i == null ? -1 : i; };
    const blobsReady = c => !!c && !!c.rows && ((c.full && !!c.tb) || !!c.p1);
    // giochi che in Italia hanno un altro nome: il catalogo ha solo quello internazionale (id di BoardGameGeek)
    const GA = {
      13: 'i coloni di catan', 178900: 'nome in codice', 1294: 'cluedo', 320: 'scarabeo', 4143: 'indovina chi', 165283: 'battaglia navale', 2719: 'forza 4|forza quattro', 2083: 'dama|la dama', 171: 'scacchi', 33292: 'l allegro chirurgo', 2921: 'il gioco della vita',
      83330: 'le case della follia', 103343: 'il trono di spade gioco da tavolo', 6472: 'il trono di spade', 115746: 'la guerra dell anello seconda edizione', 9609: 'la guerra dell anello', 84876: 'i castelli della borgogna', 154203: 'coloni imperiali', 18723: 'si oscuro signore',
      2511: 'sherlock holmes consulente investigativo', 171623: 'i viaggi di marco polo', 24480: 'i pilastri della terra', 65244: 'l isola proibita', 136063: 'il deserto proibito', 127398: 'le leggende di andor', 63268: 'dobble', 1219: 'labirinto|labirinto magico', 180974: 'pozioni esplosive',
      404427: 'non t arrabbiare', 24985: 'trappola per topi', 2394: 'domino', 269385: 'il signore degli anelli viaggi nella terra di mezzo', 25821: 'i lupi mannari di miller s hollow', 157969: 'lo sceriffo di nottingham', 244521: 'i ciarlatani di quedlinburg', 192836: 'i coloni'
    };
    const aliasOf = id => { const a = GA[id]; return a ? '\n' + a.split('|').join('\n') + '\n' : ''; };
    const scoreOf = (s, full) => s.includes('\n' + full + '\n') ? 4 : s.includes('\n' + full) ? 3 : s.includes(' ' + full) ? 2 : 1;
    // Un titolo vostro vale se le parole stanno nel suo nome o in uno dei titoli che il catalogo conosce (altre lingue).
    // OI: per ogni documento i due testi già pronti; con uno scaffale di migliaia di titoli ogni lettera costa solo il confronto. Si prepara a pezzi (prep).
    const OI = { series: new Map(), films: new Map(), games: new Map() };
    const fresh = (e, kind, d, g) => e && e.g === g && e.a === (kind === 'series' ? d.title : d.name) && (kind !== 'series' || (e.b === (d.orig || '') && e.y === d.year && e.m === d.imdb));
    function entry(kind, id, d, B, g) {
      let e = OI[kind].get(id); if (fresh(e, kind, d, g)) return e;
      const i = B ? rowOf(kind, id, d) : -1; let x = kind === 'games' ? aliasOf(id) : ''; if (i >= 0) for (const b of B) x += b.s.slice(b.off[i] + 1, b.off[i + 1]);
      e = { g, a: kind === 'series' ? d.title : d.name, b: d.orig || '', y: d.year, m: d.imdb, s: ownText(kind, d), x, i }; OI[kind].set(id, e); return e;
    }
    const genOf = (kind, B) => B ? CAT[kind].gen + '|' + (kind === 'series' ? srGen + (srOk ? 'k' : '') : '') : '-';
    // Per tipo, con memoria: scrivendo una lettera in più si riguardano solo i titoli che andavano già bene.
    const OC = {}; let srOk = false;
    function ownKind(kind) {
      const c = CAT[kind], one = st.key.length < 2, B = blobsReady(c) && !one ? catBlobs(c) : null, col = S[K[kind].doc], g = genOf(kind, B), sg = ver + '|' + g, o = OC[kind], toks = st.toks;
      if (o && o.sg === sg && o.key === st.key) return o.l;
      const from = o && o.sg === sg && o.key.length > 1 && st.key.startsWith(o.key) ? o.l.map(x => x.id) : Object.keys(col), l = [];
      for (const id of from) {
        const d = col[id]; if (!d) continue; let v = 0;
        try { const s = ownText(kind, d); if (toks.every(t => s.includes(t))) v = scoreOf(s, st.key); else if (B || kind === 'games') { const x = entry(kind, id, d, B, g).x; if (x && toks.every(t => x.includes(t))) v = 1; } } catch (e) {}
        if (v && (!one || v > 1)) l.push({ own: true, kind, id, v, t: (kind === 'series' ? d.last || d.updated || d.added : d.t) || 0 });
      }
      OC[kind] = { sg, key: st.key, l }; return l;
    }
    const ownSearch = () => kinds().flatMap(ownKind).sort((a, b) => b.v - a.v || b.t - a.t);

    // ---------- cataloghi ----------
    // Lavoro pesante a pezzi, con una pausa tra l'uno e l'altro: scrivere resta fluido anche mentre si prepara la ricerca.
    async function prep(kind, live) {
      const c = CAT[kind];
      while (!blobsReady(c)) { catP1(c, 6); await catTick(); if (!live()) return false; }
      if (kind !== 'series') { if (!c._idx && Object.keys(S[K[kind].doc]).length) { void c.idx; await catTick(); } return ready(kind, live); }
      if (srGen !== c.gen) { SR.clear(); srGen = c.gen; srOk = false; }
      if (window.Scopri && Scopri.findSeries) {
        const brk = catBrk(8);
        for (const s of Object.values(S.shows)) { const k = srKey(s); if (SR.has(k)) continue; try { SR.set(k, Scopri.findSeries(s)); } catch (e) { SR.set(k, -1); } await brk(); if (!live()) return false; }
      }
      srOk = true; return live() && ready(kind, live);
    }
    const RD = {};
    async function ready(kind, live) {
      const c = CAT[kind], g = genOf(kind, 1), k = ver + '|' + g, col = S[K[kind].doc]; if (RD[kind] === k) return live();
      const B = catBlobs(c), brk = catBrk(6); let n = 0;
      for (const id of Object.keys(col)) { const d = col[id]; if (d) try { entry(kind, id, d, B, g); } catch (e) {} if ((++n & 31) === 0) { await brk(); if (!live()) return false; } }
      if (OI[kind].size > n + 200) for (const id of OI[kind].keys()) if (!col[id]) OI[kind].delete(id);
      RD[kind] = k; return live();
    }
    // appena aperta la scheda, prima che si scriva: testi dello scaffale e abbinamenti pronti
    async function warm() {
      const live = () => mine(), brk = catBrk(6);
      for (const kind of KS) for (const d of Object.values(S[K[kind].doc])) { try { ownText(kind, d); } catch (e) {} await brk(); if (!live()) return; }
      for (const kind of KS) if (CAT[kind] && CAT[kind].rows && !(await prep(kind, live))) return;
    }
    const OR = {}, ownRows = kind => { const k = ver + '|' + genOf(kind, 1), m = OR[kind]; if (m && m.k === k) return m.o; const o = new Set(), col = S[K[kind].doc]; for (const id in col) { const i = rowOf(kind, id, col[id]); if (i >= 0) o.add(i); } OR[kind] = { k, o }; return o; };
    // con una lettera sola solo i titoli esatti ("M", "X"): il resto sarebbe mezzo catalogo
    // vale dall'inizio del nome (articolo escluso) o con più parole intere: "ma" non deve portare in cima "labirinto magico"
    const aliasHit = (id, toks) => { const k = toks.join(' '); return !!GA[id] && k.length > 3 && GA[id].split('|').some(x => { const y = x.replace(/^(il|lo|la|l|i|gli|le) /, ''), w = x.split(' '); return x.startsWith(k) || y.startsWith(k) || (toks.length > 1 && toks.every(t => w.some(z => z.startsWith(t)))); }); };
    const aliasRows = toks => { const c = CAT.games, a = []; if (c && c.rows) for (const id in GA) { if (aliasHit(id, toks)) { const i = c.idx.get(id); if (i != null) a.push(i); } } return a; };
    const rowHas = (kind, B, i, toks) => toks.every(t => catHas(B, i, t)) || (kind === 'games' && aliasHit(CAT.games.rows[i].id, toks));
    const HC = {}; // ultima ricerca completa per tipo: con una lettera in più si guardano solo quelle righe
    async function hitsFor(kind, live) {
      const c = CAT[kind], key = st.key, toks = st.toks, sg = c.gen + '|' + c.full, o = HC[kind]; let l;
      if (key.length < 2) { const a = []; catScan(catBlobs(c), '\n' + key + '\n', i => { if (!a.includes(i)) a.push(i); }, true); return a.sort((x, y) => x - y); }
      if (o && o.sg === sg && o.key === key) return o.l;
      if (o && o.sg === sg && key.startsWith(o.key) && o.l.length < 6000) {
        // stesso ordine di searchCat: voti per peso del titolo (esatto 64, inizio 4, inizio di parola 2, resto 1)
        const B = catBlobs(c), brk = catBrk(6), W = [0, 1, 2, 4, 64], a = []; let n = 0;
        for (const i of o.l) { if (toks.every(t => catHas(B, i, t))) { const v = scoreRow(B, i, key); a.push([(c.rows[i].users + 1) * W[v], v, i]); } if ((++n & 63) === 0) { await brk(); if (!live()) return null; } }
        l = a.sort((x, y) => y[0] - x[0] || y[1] - x[1] || x[2] - y[2]).map(x => x[2]);
      } else l = searchCat(kind, key) || [];
      HC[kind] = { sg, key, l };
      if (kind === 'games') { const a = aliasRows(toks); if (a.length) return a.concat(l.filter(i => !a.includes(i))); }
      return l;
    }
    const scoreRow = (B, i, key) => { let v = 1; for (const b of B) v = Math.max(v, scoreOf(b.s.slice(b.off[i], b.off[i + 1]), key)); return v; };
    // quanto è probabile che la prima riga di un gruppo sia quella cercata: decide quale gruppo sta sopra
    const GW = kind => kind === 'games' ? 25 : 1; // i giochi hanno molti meno voti: pesati, le liste si confrontano
    function weigh(kind) {
      const r = st.R[kind], c = CAT[kind]; if (!r || r.wait || !r.hits.length || !c || !c.rows) return 0;
      const i = r.hits[0], v = kind === 'games' && GA[c.rows[i].id] && !st.toks.every(t => catHas(catBlobs(c), i, t)) ? 4 : scoreRow(catBlobs(c), i, st.key); return (c.rows[i].users + 1) * GW(kind) * [0, 1, 2, 4, 64][v];
    }
    function arrange() {
      if (scr.scrollTop > 40 && mine()) return; const a = document.activeElement; if (a && ui.gs.some(g => g.el.contains(a))) return; // non si sposta nulla sotto il dito o sotto il fuoco
      const w = {}; for (const k of KS) w[k] = weigh(k); const l = KS.slice().sort((x, y) => w[y] - w[x] || (K[y].tab === S.tab) - (K[x].tab === S.tab)).map(k => ui[k].el);
      if (st.simTop && st.sim && st.sim.length) l.unshift(ui.sim.el); else l.push(ui.sim.el);
      let p = ui.own.el; for (const el of l) { if (p.nextSibling !== el) p.after(el); p = el; }
    }
    const sigOf = kind => { const c = CAT[kind]; return st.key + '|' + (c ? c.gen + '|' + c.full + '|' + c.moreErr : ''); };
    const liveFor = id => () => id === st.run && !!st.key;
    async function runKind(kind, id) {
      const live = liveFor(id), c = CAT[kind]; if (!c || !c.rows || !live()) return null;
      if (!(await prep(kind, live))) return null; await catTick(); if (!live()) return null;
      const sig = sigOf(kind), all = await hitsFor(kind, live); if (!all || !live()) return null;
      const own = ownRows(kind), hits = all.filter(i => !own.has(i)), old = st.R[kind], same = old && !old.wait && old.key === st.key && old.hits.length === hits.length && old.hits.slice(0, st.lim).join() === hits.slice(0, st.lim).join();
      st.R[kind] = { key: st.key, sig, hits, wait: false }; await catTick(); return { kind, same };
    }
    // prima si cerca in tutti i cataloghi pronti, poi si disegna: i gruppi escono già nell'ordine giusto
    async function exec() {
      clearTimeout(st.timer); if (!st.key) return; const id = st.run, live = liveFor(id), out = []; need();
      for (const kind of kinds()) { const r = st.R[kind]; if (r && !r.wait && r.sig === sigOf(kind)) continue; const x = await runKind(kind, id); if (!live()) return; if (x) out.push(x); }
      if (out.length) {
        st.own = ownSearch(); arrange(); paintOwn(); await catTick(); if (!live()) return;
        for (const x of out) { if (!x.same) paintKind(x.kind); else paintHead(x.kind); await catTick(); if (!live()) return; }
      }
      st.done = id; goEnter(); await finish(id);
    }
    // cataloghi uno alla volta: prima quello della sezione in cui si è, gli altri solo quando si scrive davvero qualcosa
    const order = () => { const a = kinds().slice(); return a.sort((x, y) => (K[y].tab === S.tab) - (K[x].tab === S.tab)); };
    function need() {
      const l = order();
      for (const kind of st.key ? l : l.slice(0, 1)) { const c = loadCat(kind, CB[kind]); if (c.rows) { catOn(kind, MORE[kind]); continue; } if (!c.err) return; }
    }
    const CB = {}, MORE = {};
    for (const kind of KS) {
      CB[kind] = () => {
        if (!ui) return; if (mine()) need();
        if (sheet && deep && /^(item|show|scat)$/.test(sheet.type)) { const a = document.activeElement; if (!(a && box.contains(a) && a.matches('input,select,textarea'))) renderSheet(); }
        if (st.key && kinds().includes(kind)) { paintKind(kind); exec(); } else if (mine()) warm();
      };
      // arrivano i titoli nelle altre lingue: si rifà solo questo gruppo, le righe in pagina restano finché non c'è il risultato nuovo
      MORE[kind] = what => { if (what === 'titles' && ui && st.key && kinds().includes(kind) && (sheet && (mine() || deep))) exec(); };
    }

    // ---------- errori di battitura ----------
    // Distanza tra una parola scritta e una del titolo (lettere sbagliate, mancanti, in più o scambiate), al massimo k. pre: basta l'inizio della parola.
    const kOf = n => n < 4 ? 0 : n < 6 ? 1 : 2;
    const kOther = n => n < 3 ? 0 : n < 4 ? 1 : 2; // accanto a una parola lunga riconosciuta le altre possono essere più storte ("piky blinders")
    const D0 = new Uint8Array(48), D1 = new Uint8Array(48), D2 = new Uint8Array(48);
    function dist(t, s, a, b, k, pre) {
      const n = t.length, m = Math.min(b - a, n + k, 46); let p2 = D0, p1 = D1, p0 = D2, best = 9;
      if (b - a < n - k || (!pre && b - a > n + k) || n > 40) return 9;
      for (let i = 0; i <= n; i++) p1[i] = i;
      for (let j = 1; j <= m; j++) {
        const y = s.charCodeAt(a + j - 1); let lo = p0[0] = j;
        for (let i = 1; i <= n; i++) {
          const x = t.charCodeAt(i - 1); let v = x === y ? p1[i - 1] : 1 + Math.min(p1[i - 1], p1[i], p0[i - 1]);
          if (i > 1 && j > 1 && x === s.charCodeAt(a + j - 2) && t.charCodeAt(i - 2) === y && p2[i - 2] + 1 < v) v = p2[i - 2] + 1;
          p0[i] = v; if (v < lo) lo = v;
        }
        if (pre && j >= n - k && p0[n] < best) best = p0[n];
        if (lo > k) return best <= k ? best : 9;
        const z = p2; p2 = p1; p1 = p0; p0 = z;
      }
      if (!pre || b - a <= m) best = Math.min(best, p1[n]);
      return best <= k ? best : 9;
    }
    // parole scritte: la più lunga fa da perno; in alternativa tutto attaccato ("star gate" per "Stargate")
    function plans(toks) {
      const mk = l => { const o = l.map((t, i) => ({ t, k: kOf(t.length), pre: i === l.length - 1 })), p = o.slice().sort((a, b) => b.t.length - a.t.length)[0]; for (const w of o) if (w !== p) w.k = kOther(w.t.length); let mask = 0; for (let i = 0; i < p.t.length; i++) mask |= 1 << (p.t.charCodeAt(i) & 31); return { l: o, p, mask, glue: p.t.length > 3 }; };
      const out = [mk(toks)], j = toks.join(''); if (toks.length > 1 && j.length > 5) out.push(mk([j])); return out.filter(x => x.p.t.length > 3);
    }
    const pop = v => { let n = 0; while (v) { v &= v - 1; n++; } return n; };
    // "spiderman" per "spider man": la parola scritta, saltando gli spazi del titolo
    function glued(t, s, a, e, pre) { let i = 0, sp = 0; for (; a < e && i < t.length; a++) { const y = s.charCodeAt(a); if (y === 32) { sp++; continue; } if (y !== t.charCodeAt(i)) return false; i++; } return i === t.length && sp > 0 && ((pre && t.length > 5) || a >= e || s.charCodeAt(a) === 32); }
    // errori necessari perché la riga [a, e) corrisponda; 99 se non corrisponde
    function lineCost(P, s, a, e) {
      let best = 99;
      for (const pl of P) {
        const p = pl.p; let hit = 99;
        for (let i = a; i < e;) {
          let j = i, m = 0; while (j < e) { const y = s.charCodeAt(j); if (y === 32) break; m |= 1 << (y & 31); j++; }
          if (j - i >= p.t.length - p.k && pop(pl.mask & ~m) <= p.k) { const d = dist(p.t, s, i, j, p.k, p.pre); if (d < hit) hit = d; }
          if (hit && pl.glue && s.charCodeAt(i) === p.t.charCodeAt(0) && glued(p.t, s, i, e, p.pre)) hit = 0;
          i = j + 1;
        }
        if (hit > 8) continue;
        let sum = hit;
        for (const w of pl.l) {
          if (w === p) continue; let b = 9;
          for (let i = a; i < e && b;) { let j = s.indexOf(' ', i); if (j < 0 || j > e) j = e; const d = dist(w.t, s, i, j, w.k, w.pre); if (d < b) b = d; i = j + 1; }
          sum += b; if (b > 8) break;
        }
        if (sum < best) best = sum;
      }
      return best > 8 ? 99 : best;
    }
    async function similar(live) {
      const P = plans(st.toks), out = []; if (!P.length) return out;
      const cap = P[0].l.reduce((a, w) => a + w.k, 0) > 3 ? 3 : 9;
      const alt = numbers(st.toks);
      for (const kind of kinds()) {
        const c = CAT[kind], col = S[K[kind].doc], own = new Map(), got = [];
        for (const id in col) {
          const i = rowOf(kind, id, col[id]); if (i >= 0) own.set(i, id);
          const s = ownText(kind, col[id]); let e = 99, a = 1; while (a < s.length) { const z = s.indexOf('\n', a); if (z < 0) break; e = Math.min(e, lineCost(P, s, a, z)); a = z + 1; }
          if (e <= cap) out.push({ own: true, kind, id, e, w: 1e9 });
        }
        if (!c || !c.rows) continue;
        const B = catBlobs(c), asc = ASCII.test(st.key), brk = catBrk(8);
        for (const b of B) {
          if (asc ? b.only === 2 : b.only === 1) continue;
          const s = b.s, n = c.rows.length;
          for (let r = 0; r < n; r++) {
            if ((r & 127) === 127) { await brk(); if (!live()) return null; }
            let a = b.off[r] + 2, z = b.off[r + 1], e = 99;
            while (a < z) { let q = s.indexOf('\n', a); if (q < 0 || q > z) q = z; const v = lineCost(P, s, a, q); if (v < e) e = v; a = q + 1; }
            if (e <= cap) got.push({ i: r, e });
          }
        }
        for (const a of alt) { const l = searchCat(kind, a) || []; for (const i of l.slice(0, 4)) got.push({ i, e: 0.25 }); await catTick(); if (!live()) return null; }
        const W = GW(kind);
        const seen = new Map(); for (const g of got) { const o = seen.get(g.i); if (o == null || g.e < o) seen.set(g.i, g.e); }
        for (const [i, e] of seen) { const id = own.get(i), r = c.rows[i]; if (id != null) { if (!out.some(x => x.own && x.kind === kind && x.id === id)) out.push({ own: true, kind, id, e, w: 1e9 }); } else out.push({ kind, id: r.id, i, e, w: r.users * W }); }
      }
      // un errore in meno conta, ma un titolo notissimo batte uno sconosciuto
      return out.sort((a, b) => rank(b) - rank(a)).slice(0, 12);
    }
    const rank = x => Math.log10(10 + x.w) - x.e * 1.6;
    // "seven wonders" e "7 wonders", "rocky 4" e "rocky iv": lo stesso numero scritto in un altro modo
    const NUM = ['2 due two ii', '3 tre three iii', '4 quattro four iv', '5 cinque five v', '6 sei six vi', '7 sette seven vii', '8 otto eight viii', '9 nove nine ix', '10 dieci ten x', '11 undici eleven xi', '12 dodici twelve xii', '13 tredici thirteen xiii', '99 novantanove'].map(x => x.split(' '));
    function numbers(toks) { if (toks.length < 2) return []; for (let i = 0; i < toks.length; i++) { const g = NUM.find(x => x.includes(toks[i])); if (g) return g.filter(x => x !== toks[i]).map(x => toks.map((t, j) => j === i ? x : t).join(' ')); } return []; }
    // "walle" per "Wall-E": un titolo che comincia proprio così, con uno spazio in mezzo
    const splits = toks => { const t = toks[0], a = []; if (toks.length === 1 && t.length > 3 && t.length < 15) for (let i = 1; i < t.length; i++) a.push('\n' + t.slice(0, i) + ' ' + t.slice(i)); return a; };
    async function glueOnly(live) {
      const out = new Map(); if (!ASCII.test(st.key)) return [];
      for (const kind of kinds()) { const c = CAT[kind]; if (!c || !c.rows) continue; const own = ownRows(kind);
        for (const x of splits(st.toks)) { catScan(catBlobs(c), x + '\n', i => { if (!own.has(i)) out.set(kind + i, { kind, id: c.rows[i].id, i, e: 0, w: c.rows[i].users * GW(kind) }); }, true); await catTick(); if (!live()) return null; } }
      return [...out.values()].sort((a, b) => b.w - a.w);
    }
    const keyOf = o => (o.own ? 'own:' : 'cat:') + o.kind + ':' + o.id;
    const total = () => (st.own || []).length + kinds().reduce((a, k) => a + (st.R[k] ? st.R[k].hits.length : 0), 0);
    const settled = () => kinds().every(k => { const c = CAT[k], r = st.R[k]; return (c && c.err) || (r && !r.wait && r.key === st.key && c && (c.full || c.moreErr)); });
    async function finish(id) {
      if (!settled()) { paintFoot(); return; }
      const sk = st.key + '|' + st.kind;
      if (st.simKey !== sk) {
        let l = [];
        const live = liveFor(id), n = total(), base = {}; let top = 0; st.simTop = false;
        for (const k of kinds()) { const r = st.R[k], c = CAT[k]; base[k] = r && r.hits.length && c.rows ? Math.log10(10 + c.rows[r.hits[0]].users * GW(k)) : 0; top = Math.max(top, base[k]); }
        const own0 = (st.own || []).some(o => o.v > 1), weak = n < 4 || (n < 21 && st.key.length > 6 && top < 5.7 && !own0);
        if (st.key.length > 3 && (weak || (st.toks.length === 1 && top < 5.5 && !own0))) {
          if (n >= 4) { await new Promise(r => setTimeout(r, 350)); if (!live()) return; } // un risultato c'è già: si cerca altro solo se si è smesso di scrivere
          l = weak ? await similar(live) : await glueOnly(live); if (!l || !live()) return;
          // con risultati veri in pagina restano solo i simili ben più noti di quelli
          if (n) l = l.filter(o => o.own || (rank(o) >= base[o.kind] - (n < 4 ? 1.4 : 0) && rank(o) >= top - 1.4)); if (n >= 4) l = l.filter(o => rank(o) >= base[o.kind] + 1);
          st.simTop = !!l.length && n > 0 && !l[0].own && l[0].e < 1 && rank(l[0]) > top;
          const got = new Set((st.own || []).map(keyOf)); for (const k of kinds()) { const r = st.R[k]; if (r) for (const i of r.hits) got.add('cat:' + k + ':' + CAT[k].rows[i].id); }
          l = l.filter(o => !got.has(keyOf(o))).slice(0, 6);
        }
        st.sim = l; st.simKey = sk; arrange();
      }
      paintSim(); paintFoot(); goEnter();
      const n = (st.own || []).length, c = total() - n;
      ui.live.textContent = n + c ? (n ? n + ' tra i vostri, ' : '') + num(c) + ' nel catalogo' : st.sim && st.sim.length ? 'Nessun titolo esatto, ' + st.sim.length + ' simili' : 'Nessun risultato';
    }

    // ---------- evidenziazione: la parte trovata, sul titolo com'è scritto (accenti e maiuscole compresi) ----------
    function hl(text, toks, fuzzy) {
      text = String(text); let s = ''; const at = [], ends = []; let i = 0, gap = true;
      for (const ch of text) {
        const n = ch.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), e = i + ch.length;
        if (/^[\p{L}\p{N}]+$/u.test(n)) { for (let k = 0; k < n.length; k++) { s += n[k]; at.push(i); ends.push(e); } gap = false; }
        else if (n && !gap) { s += ' '; at.push(i); ends.push(e); gap = true; } else if (!n && ends.length) ends[ends.length - 1] = e; // accento scritto a parte: resta con la sua lettera
        i = e;
      }
      const R = [], put = (a, b) => { if (b > a) R.push([at[a], ends[b - 1]]); };
      if (fuzzy) {
        const P = plans(toks); let m;
        const re = /[^ ]+/g; while ((m = re.exec(s))) { const a = m.index, b = a + m[0].length; for (const pl of P) if (pl.l.some(w => dist(w.t, s, a, b, w.k, w.pre) < 9 || (w.t.length > 3 && glued(w.t, s, a, s.length, w.pre)))) { put(a, b); break; } }
      } else for (const t of new Set(toks)) {
        const w = [], o = []; for (let p = s.indexOf(t); p >= 0; p = s.indexOf(t, p + t.length)) (p === 0 || s[p - 1] === ' ' ? w : o).push(p);
        for (const p of w.length ? w : t.length > 1 ? o : []) put(p, p + t.length);
      }
      if (!R.length) return [text];
      R.sort((a, b) => a[0] - b[0]); const out = [];
      for (let k = R.length - 1; k > 0; k--) if (!text.slice(R[k - 1][1], R[k][0]).trim()) { R[k - 1][1] = Math.max(R[k - 1][1], R[k][1]); R.splice(k, 1); } // parole vicine: un segno solo
      let p = 0;
      for (const [a, b] of R) { if (b <= p) continue; const x = Math.max(a, p); if (x > p) out.push(text.slice(p, x)); out.push(h('mark', { class: 'ce-m' }, text.slice(x, b))); p = b; }
      if (p < text.length) out.push(text.slice(p)); return out;
    }
    // il titolo in un'altra lingua che ha fatto trovare la riga, se non è tra quelli mostrati
    function via(kind, i, shown, fuzzy) {
      const n = '\n' + shown.map(norm).join('\n') + '\n'; if (i < 0) return '';
      const P = fuzzy ? plans(st.toks) : null, good = s => fuzzy ? lineCost(P, s, 0, s.length) < 99 : st.toks.every(t => s.includes(t));
      if (n.split('\n').some(x => x && good(x)) || (!fuzzy && st.toks.every(t => n.includes(t)))) return '';
      if (kind === 'games') { const x = aliasOf(CAT.games.rows[i].id).split('\n').find(x => x && good(x)); if (x) return x; }
      for (const b of catBlobs(CAT[kind])) for (const x of b.s.slice(b.off[i] + 1, b.off[i + 1]).split('\n')) if (x && good(x)) return x.slice(0, 80);
      return '';
    }

    // ---------- righe ----------
    const pick = (o) => {
      const c = CAT[o.kind], d = o.own ? S[K[o.kind].doc][o.id] : null, i = o.own ? (d ? rowOf(o.kind, o.id, d) : -1) : c && c.rows ? o.i : -1;
      return { d, i, r: i >= 0 ? c.rows[i] : null };
    };
    const showIn = o => o.own ? S.shows[o.id] : S.shows[added.get(o.id)] || byImdb(o.id) || null;
    let IM = null, imVer = -1; const byImdb = id => { if (imVer !== ver) { IM = new Map(); imVer = ver; for (const k in S.shows) { const s = S.shows[k]; if (s && s.imdb && !IM.has(s.imdb)) IM.set(s.imdb, k); } } return S.shows[IM.get(id)]; };
    function stateOf(o) {
      if (o.kind === 'series') {
        const s = showIn(o); if (!s) return { in: false, t: '' };
        const sm = summary(s), x = showState(s, sm); return { in: true, t: x[1] + (sm.seen && sm.seen < sm.due ? ' · ' + sm.seen + ' di ' + sm.due : ''), v: okRate(s.rate) };
      }
      const cfg = K[o.kind].cfg, m = S[K[o.kind].doc][o.id]; if (!m) return { in: false, t: '' };
      let x = []; try { x = cfg.xmeta ? cfg.xmeta(m).filter(Boolean).slice(0, 1) : []; } catch (e) {}
      return { in: true, own: !!m.own, wish: !!m.wish, t: [m.own ? (o.kind === 'films' ? 'Visto' : 'In collezione') : m.wish ? cfg.wishOn : m.rate != null ? '' : 'Solo appunti'].concat(m.own && o.kind === 'films' && x.length ? [] : x).filter(Boolean).join(' · ') || 'Votato', v: okRate(m.rate) };
    }
    const nameOf = (o, p) => p.d ? (o.kind === 'series' ? p.d.title : p.d.name) : p.r ? p.r.name : '';
    const yearOf = p => (p.d && p.d.year) || (p.r && p.r.year) || null;
    function open(o) {
      const p = pick(o), k = K[o.kind]; if (now() - leaving < 250) return;
      if (o.own && !p.d) { toast('Questo titolo non è più tra i vostri'); refresh(); return; }
      remember(); st.last = keyOf(o); loadCat(o.kind, CB[o.kind]);
      if (o.kind === 'series') { const s = showIn(o); openSheet(s ? { type: 'show', id: s.id } : { type: 'scat', id: o.id }); return; }
      openSheet({ type: 'item', tab: k.tab, id: o.id, name: nameOf(o, p), year: yearOf(p) });
    }
    // "Da vedere" su una serie del catalogo: gli stessi passi di quickAdd in scopri.js (stagioni da TVmaze, poi addShow)
    async function follow(r) {
      if (wait.has(r.id)) return; wait.add(r.id); remember(); sync(); let n = null;
      try { const g = await lookup(r.name + (r.alt ? ' / ' + r.alt : '') + (r.year ? ' (' + r.year + ')' : ''), false, undefined, r); n = normShow(g && g.raw); if (n && /^tt\d{5,10}$/.test(r.id)) n.imdb = r.id; } catch (e) {}
      wait.delete(r.id);
      if (!n) { sync(); toast('Non riesco a scaricare gli episodi di ' + r.name.slice(0, 60) + '. Controlla la connessione e riprova.'); return; }
      const had = Object.keys(S.shows).length, s = addShow(clone(n), null); added.set(r.id, s.id); touched.add(s.id); fxBuzz(8);
      try { if (Scopri.saved().some(x => x.id === r.id)) Scopri.toggleSaved(r); } catch (e) {}
      render(true);
      if (Object.keys(S.shows).length === had) { toast(s.title.slice(0, 60) + ' è già in lista'); return; }
      toast(s.title.slice(0, 60) + ': aggiunta a quelle da vedere', () => { delete S.shows[s.id]; save('shows', s.id); render(true); });
    }
    function action(o, p, s) {
      const nm = nameOf(o, p), k = K[o.kind], put = patch => { remember(); touched.add(o.id); if (p.d && p.d.custom && !S[k.doc][o.id]) patch = Object.assign({ custom: true }, patch); setItem(k.doc, o.id, { name: nm, year: yearOf(p) }, patch); };
      const b = (key, on, label, aria, fn, off) => h('button', { class: 'own ce-act', type: 'button', 'data-k': 'ce-' + key + '-' + keyOf(o), 'aria-pressed': on == null ? null : on ? 'true' : 'false', 'aria-label': aria + nm, disabled: !!off, onclick: fn }, off ? h('span', { class: 'spin' }) : h('span', { 'aria-hidden': 'true' }, on ? '✓' : '+'), h('span', {}, label));
      if (o.kind === 'series') return s.in || !p.r ? null : b('wish', null, 'Da vedere', 'Aggiungi a quelle da vedere ', () => follow(p.r), wait.has(o.id));
      if (o.kind === 'films') return s.own ? null : fx(b('wish', s.wish, 'Da vedere', s.wish ? 'Togli da quelli da vedere ' : 'Aggiungi a quelli da vedere ', () => put({ wish: !s.wish })), 'wish:films:' + o.id, 'fx-on', 'fx-off');
      return fx(b('own', s.own, 'In collezione', K.games.cfg.ownAria[s.own ? 1 : 0], () => put({ own: !s.own })), 'own:games:' + o.id, 'fx-on', 'fx-off');
    }
    // riga: { el, text(), sync() }. text rifà titolo e dettagli per il testo cercato, sync solo stato e pulsante
    function mkRow(o) {
      const p = pick(o), nm = nameOf(o, p), yr = yearOf(p), t = h('span', { class: 't' }), m = h('span', { class: 'm num' }), s = h('span', { class: 'ce-st num' });
      const art = o.kind === 'series' && o.own ? 'show:' + o.id : o.kind + ':' + o.id, g = p.r ? p.r.g || 0 : 0;
      const cov = a => { const c = Scopri.cover(nm, yr, o.kind === 'games' ? 0 : g, false, a); c.classList.toggle('ce-sq', o.kind === 'games'); return c; };
      let c = cov(o.own ? art : ''), drawn = '', was = null, act = null;
      const main = h('button', { class: 'main', type: 'button', 'data-k': 'ce-open-' + keyOf(o), onclick: () => open(o) }, t, m, s);
      const el = h('div', { class: 'card sc-card ce-row', 'data-t': K[o.kind].tab }, c, main);
      const row = {
        el, o, main,
        dress() { if (o.own || row.dr) return; row.dr = true; const n = cov(art); c.replaceWith(n); c = n; }, // l'immagine vera si chiede solo quando il testo è fermo
        text(fz) {
          const k = st.key + '|' + (fz ? 1 : 0) + '|' + (CAT[o.kind] ? CAT[o.kind].gen : ''); if (k === drawn) return; drawn = k;
          const q = pick(o), r = q.r, alt = o.kind === 'series' && q.d && q.d.orig && q.d.orig !== nm ? q.d.orig : r && r.alt && r.alt !== nm ? r.alt : r && r.name !== nm && o.own ? r.name : '';
          t.replaceChildren(...hl(nm, st.toks, fz));
          const v = via(o.kind, q.i, [nm, alt], fz), bits = [alt ? h('span', {}, hl(alt, st.toks, fz)) : null, v ? h('span', { class: 'ce-via' }, 'anche «', hl(v, st.toks, fz), '»') : null, yr];
          if (r && o.kind === 'series') bits.push((v => v.seasons ? v.seasons + (v.seasons === 1 ? ' stagione' : ' stagioni') : null)(seriesNow(r, o.own ? S.shows[o.id] : null)), r.avg ? 'IMDb ' + dec(r.avg) : null);
          else if (r) bits.push(o.kind === 'games' ? 'n. ' + num(r.rank) + ' BGG' : r.avg ? 'IMDb ' + dec(r.avg) : null);
          else if (o.own && /^c/.test(o.id)) bits.push('aggiunto a mano');
          if (fz && !o.own) bits.unshift(K[o.kind].lab); // gruppo misto: si dice che cos'è
          m.replaceChildren(...bits.filter(Boolean).map(x => typeof x === 'string' ? x.replace(/ /g, '\u00a0') : x).flatMap((x, i) => i ? [' · ', x] : [x])); // "n. 119 BGG" non si spezza a capo
        },
        sync() {
          let x; try { x = stateOf(o); } catch (e) { x = { in: false, t: '' }; }
          const k = JSON.stringify(x) + wait.has(o.id); if (k === was) return; was = k;
          s.hidden = !x.t; s.replaceChildren(...(x.t ? [fz0 ? K[o.kind].lab + ' · ' : '', x.t, x.v != null ? h('b', { 'aria-label': 'voto ' + dec(x.v) }, dec(x.v)) : ''].filter(Boolean) : []));
          const foc = act && act === document.activeElement, n = action(o, p, x); if (act) act.remove(); act = n; if (n) el.append(n);
          if (foc) try { (n && !n.disabled ? n : main).focus({ preventScroll: true }); } catch (e) {}
          main.setAttribute('aria-label', 'Apri ' + nm + (yr ? ', ' + yr : '') + ', ' + (o.kind === 'series' ? 'serie' : o.kind === 'films' ? 'film' : 'gioco') + (x.t ? ', ' + x.t : '') + (x.v != null ? ', voto ' + dec(x.v) : ''));
        }
      };
      const fz0 = o.own; row.sync(); return row;
    }
    // un gruppo tiene le sue righe per chiave: quelle ancora valide non si ricreano e non lampeggiano
    function mkGroup(cls) {
      const n = h('span', { class: 'num' }), tt = h('span', { class: 'ce-gt' }), head = h('h2', { class: 'sec' }, tt, n), list = h('div', { class: 'list ce-list' }), foot = h('div', { class: 'ce-gf' });
      return { el: h('section', { class: 'ce-g ' + cls, hidden: true }, head, list, foot), n, tt, list, foot, rows: new Map() };
    }
    // come fxPlay, ma senza leggere gli stili: a ogni lettera costringerebbe a ricalcolare la pagina una volta per riga
    const rise = (el, delay) => { if (!FX.off.matches && el.animate) try { el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay, easing: EASE, fill: 'backwards' }); } catch (e) {} };
    function fill(g, items, fz) {
      const keep = new Map(), els = []; let fresh = 0;
      for (const o of items) {
        const k = keyOf(o); let r = g.rows.get(k);
        if (!r) { try { r = mkRow(o); } catch (e) { console.error('cerca', e); continue; } rise(r.el, Math.min(fresh++, 6) * 24); }
        else { r.o.i = o.i; r.sync(); }
        r.text(fz); keep.set(k, r); els.push(r.el);
      }
      g.rows = keep;
      const cur = g.list.children; if (cur.length !== els.length || els.some((e, i) => cur[i] !== e)) { const a = document.activeElement, f = g.list.contains(a) ? a : null; g.list.replaceChildren(...els); if (f && f.isConnected && f !== document.activeElement) try { f.focus({ preventScroll: true }); } catch (e) {} }
      dressLater();
    }
    let dressT = 0;
    function dressLater() { clearTimeout(dressT); dressT = setTimeout(() => { if (!ui || !mine()) return; for (const g of ui.gs) for (const r of g.rows.values()) r.dress(); }, 380); }

    // ---------- disegno ----------
    const more = (label, k, fn) => h('button', { class: 'btn ghost small ce-more', type: 'button', 'data-k': k, onclick: fn }, label);
    function paintOwn() {
      const g = ui.own, l = st.own || [], lim = st.all ? l.length : st.kind ? 20 : 5; g.el.hidden = !l.length || !st.key;
      g.tt.textContent = 'Già vostri'; g.n.textContent = num(l.length);
      fill(g, st.key ? l.slice(0, lim) : [], false);
      g.foot.replaceChildren(...(l.length > lim ? [more('Mostra tutti i ' + num(l.length) + ' vostri', 'ce-all', () => { st.all = true; paintOwn(); focusRow(g, lim); })] : []));
    }
    const focusRow = (g, n) => { const r = [...g.rows.values()][n]; if (r) try { r.main.focus({ preventScroll: true }); } catch (e) {} };
    function paintHead(kind) {
      const g = ui[kind], r = st.R[kind], c = CAT[kind], w = !r || r.wait; g.tt.textContent = 'Catalogo ' + K[kind].head.toLowerCase();
      g.n.textContent = w ? '' : num(r.hits.length); g.el.classList.toggle('ce-wait', w && !(c && c.err));
      const f = [], n = r ? r.hits.length : 0, lim = st.kind ? st.lim : 4;
      if (c && c.err) f.push(h('p', { class: 'note ce-warn' }, 'Non riesco a caricare questo catalogo. Controlla la connessione.'), more('Riprova', 'ce-retry-' + kind, () => { catRetry(kind); loadCat(kind, CB[kind]); paintKind(kind); exec(); }));
      else if (!c || !c.rows) f.push(h('div', { class: 'row' }, h('span', { class: 'spin' }), h('span', { class: 'note' }, 'Carico il catalogo ' + (kind === 'series' ? 'delle serie' : kind === 'films' ? 'dei film' : 'dei giochi') + '…')));
      else if (w) { if (!g.rows.size) f.push(h('div', { class: 'card ce-sk', 'aria-hidden': 'true' }, h('i'), h('span', {}, h('b'), h('b')))); }
      else {
        if (n > lim) f.push(st.kind ? more('Mostra altri ' + Math.min(30, n - lim), 'ce-more-' + kind, () => { const a = st.lim; st.lim += 30; paintKind(kind); focusRow(ui[kind], a); }) : more('Vedi ' + K[kind].all + ' ' + num(n) + ' ' + K[kind].one, 'ce-more-' + kind, () => { setKind(kind); }));
        if (!c.full && !c.moreErr) f.push(h('p', { class: 'note' }, 'Cerco anche nei titoli in altre lingue…'));
        else if (!c.full) f.push(h('p', { class: 'note ce-warn' }, 'Titoli in altre lingue non arrivati.'), more('Riprova', 'ce-retry-' + kind, () => { catRetry(kind); paintHead(kind); }));
        else if (!n && st.kind && (st.own || []).length) f.push(h('p', { class: 'note' }, 'Nel catalogo non c\'è altro con queste parole.'));
      }
      const a = document.activeElement, dk = a && g.foot.contains(a) ? a.dataset.k : ''; g.foot.replaceChildren(...f);
      if (dk) { const b = [...g.foot.querySelectorAll('button')].find(x => x.dataset.k === dk); if (b) try { b.focus({ preventScroll: true }); } catch (e) {} }
      g.el.hidden = !st.key || !kinds().includes(kind) || (!w && !n && !f.length);
    }
    function paintKind(kind) {
      const r = st.R[kind], c = CAT[kind], on = st.key && kinds().includes(kind) && r && c && c.rows;
      fill(ui[kind], on ? r.hits.slice(0, r.wait ? 60 : st.kind ? st.lim : 4).map(i => ({ kind, id: c.rows[i].id, i })) : [], false); paintHead(kind);
    }
    function paintSim() {
      const g = ui.sim, l = st.key && st.simKey === st.key + '|' + st.kind ? st.sim || [] : []; g.el.hidden = !l.length;
      g.tt.textContent = 'Forse cercavi'; g.n.textContent = ''; fill(g, l, true);
    }
    function paintFoot() {
      const f = [], done = st.key && settled() && st.simKey === st.key + '|' + st.kind, n = total(), q = st.q.replace(/\s+/g, ' ').trim(), has = k => !st.kind || st.kind === k;
      if (done && n < 4) {
        const some = st.sim && st.sim.length;
        if (!n) f.push(h('div', { class: 'ce-none' }, h('h3', {}, 'Niente con «' + q.slice(0, 60) + '».'), h('p', {}, some ? 'Qui sopra i titoli che ci somigliano di più.' : q.length < 2 ? 'Aggiungi qualche lettera.' : st.toks.length > 1 ? 'Prova con una parola sola del titolo, anche in un\'altra lingua.' : 'Controlla come è scritto, o prova con il titolo in un\'altra lingua.')));
        if (st.kind) f.push(more('Cerca anche tra ' + (st.kind === 'series' ? 'film e giochi' : st.kind === 'films' ? 'serie e giochi' : 'serie e film'), 'ce-wide', () => setKind('')));
        if (q.length > 1) f.push(h('div', { class: 'ce-add' }, h('p', { class: 'note' }, 'Non è in elenco? Aggiungilo tu:'), h('div', { class: 'row' },
          has('series') ? more('Cerca la serie online', 'ce-add-s', () => { remember(); st.last = ''; openSheet({ type: 'add', q }); }) : null,
          has('films') ? more('Aggiungi il film', 'ce-add-f', () => byHand('films', q)) : null, has('games') ? more('Aggiungi il gioco', 'ce-add-g', () => byHand('games', q)) : null)));
      }
      ui.foot.replaceChildren(...f);
    }
    function byHand(kind, q) { remember(); if (addByHand(kind, q)) refresh(); }
    function paintEmpty() {
      const e = ui.empty; e.hidden = !!st.key; if (st.key) return;
      const l = recents(), f = [];
      if (l.length) f.push(h('h2', { class: 'sec' }, 'Ricerche recenti', h('button', { class: 'ce-clr', type: 'button', 'data-k': 'ce-clr', onclick: () => { LS.set('cerca.recenti', []); paintEmpty(); toast('Ricerche recenti cancellate', () => { LS.set('cerca.recenti', l); paintEmpty(); }); if (desk()) ui.inp.focus(); } }, 'Cancella')),
        h('ul', { class: 'ce-rec' }, l.map((q, i) => h('li', {}, h('button', { class: 'ce-rq', type: 'button', 'data-k': 'ce-r' + i, onclick: () => { ui.inp.value = q; input(true); if (desk()) ui.inp.focus(); } }, svg(CLOCK), h('span', {}, q)),
          h('button', { class: 'ce-rx', type: 'button', 'data-k': 'ce-x' + i, 'aria-label': 'Togli ' + q + ' dalle ricerche recenti', onclick: () => { LS.set('cerca.recenti', recents().filter(x => x !== q)); paintEmpty(); const b = ui.empty.querySelectorAll('.ce-rx')[Math.min(i, recents().length - 1)]; try { (b || ui.inp).focus({ preventScroll: true }); } catch (x) {} } }, svg(CROSS))))));
      f.push(h('p', { class: 'note ce-tip' }, 'Serie, film e giochi insieme, i vostri per primi. Va bene anche il titolo in un\'altra lingua o con qualche errore.'));
      if (desk()) f.push(h('p', { class: 'note ce-tip' }, h('kbd', {}, '↑'), ' ', h('kbd', {}, '↓'), ' per scegliere, ', h('kbd', {}, 'Invio'), ' per aprire, ', h('kbd', {}, 'Esc'), ' per tornare indietro.'));
      e.replaceChildren(...f);
    }
    const paintChips = () => ui.chips.forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st.kind ? 'true' : 'false'));
    function paintAll() { paintChips(); paintEmpty(); paintOwn(); KS.forEach(paintKind); paintSim(); paintFoot(); }
    function sync() { if (ui) for (const g of ui.gs) for (const r of g.rows.values()) r.sync(); }

    // ---------- testo nuovo ----------
    let moved = false; scr.addEventListener('scroll', () => { moved = true; }, { passive: true });
    function input(fast) {
      const q = ui.inp.value, key = norm(q); st.q = q; ui.clear.hidden = !q; if (key === st.key) return;
      st.key = key; st.toks = key ? key.split(' ') : []; st.run++; st.lim = 30; st.all = false; st.enter = 0; st.last = ''; touched.clear();
      clearTimeout(st.timer); clearTimeout(dressT); st.pend = true;
      if (!key) { catchUp(); paintAll(); ui.live.textContent = ''; toTop(); return; }
      // prima si lascia comparire la lettera, poi si aggiorna l'elenco: scrivendo in fretta si salta direttamente all'ultimo testo
      const id = st.run; nextFrame(async () => {
        if (id !== st.run) return; catchUp(); st.own = ownSearch(); await catTick(); if (id !== st.run) return;
        paintAll(); ui.live.textContent = ''; toTop(); need(); st.timer = setTimeout(exec, fast ? 0 : key.length < 4 ? 200 : 120);
      });
    }
    const toTop = () => { if (moved && mine()) { scr.scrollTop = 0; moved = false; } };
    const nextFrame = f => { let on = true; const go = () => { if (on) { on = false; f(); } }; requestAnimationFrame(() => catTick().then(go)); setTimeout(go, 80); };
    // le righe del testo di prima restano solo se contengono anche le parole nuove
    function catchUp() {
      if (!st.pend) return; st.pend = false; const key = st.key;
      for (const k of KS) {
        const r = st.R[k], c = CAT[k]; if (!r) continue; if (!key) { st.R[k] = null; continue; }
        const l = key.length > 1 && blobsReady(c) ? r.hits.slice(0, r.wait ? 60 : st.kind === k ? 30 : 4).filter(i => rowHas(k, catBlobs(c), i, st.toks)) : [];
        st.R[k] = { key, sig: '', hits: l, wait: true };
      }
      if (!key) st.own = [];
    }
    function setKind(k) { if (st.kind === k) return; catchUp(); st.kind = k; st.run++; st.lim = 30; st.all = false; st.enter = 0; if (st.key) { st.own = ownSearch(); need(); } paintAll(); scr.scrollTop = 0; if (st.key) exec(); else need(); }
    function refresh() { catchUp(); st.run++; ver++; for (const k of KS) if (st.R[k]) st.R[k].sig = ''; st.simKey = ''; if (st.key) { st.own = ownSearch(); paintAll(); exec(); } }
    const rowsIn = () => [...ui.root.querySelectorAll('.ce-row>.main')].filter(x => x.getClientRects().length);
    // Invio nel campo: apre il primo risultato, anche se arriva un attimo dopo (solo se il testo è ancora quello)
    function goEnter() { if (!st.enter || st.enter !== st.run || st.done !== st.run || !mine() || document.activeElement !== ui.inp) return; const r = rowsIn()[0]; if (r) { st.enter = 0; r.click(); } }

    // ---------- scheda ----------
    function build() {
      const inp = h('input', { class: 'field', id: 'ce-q', type: 'search', placeholder: 'Serie, film o gioco', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', maxlength: 120, 'aria-label': 'Cerca serie, film e giochi', oninput: () => input(false) });
      const clear = h('button', { class: 'ce-clear', type: 'button', 'data-k': 'ce-clear', 'aria-label': 'Cancella il testo', hidden: true, onclick: () => { inp.value = ''; input(true); inp.focus(); } }, svg(CROSS));
      const chips = [['', 'Tutto']].concat(KS.map(k => [k, K[k].chip])).map(([v, l]) => h('button', { class: 'chip', type: 'button', 'data-v': v, 'data-k': 'ce-f' + v, 'aria-pressed': 'false', onclick: () => setKind(v) }, l));
      const form = h('form', { class: 'ce-bar', role: 'search', onsubmit: e => { e.preventDefault(); if (!st.key) return; remember(); if (desk()) { st.enter = st.run; goEnter(); } else inp.blur(); } }, svg(LENS), inp, clear);
      ui = { inp, clear, chips, own: mkGroup('ce-own'), sim: mkGroup('ce-sim'), empty: h('div', { class: 'ce-empty' }), foot: h('div', { class: 'ce-foot' }), live: h('p', { class: 'ce-sr', role: 'status' }) };
      for (const k of KS) { ui[k] = mkGroup('ce-cat'); ui[k].el.dataset.t = K[k].tab; }
      ui.gs = [ui.own].concat(KS.map(k => ui[k]), ui.sim);
      ui.root = h('div', { class: 'ce' }, h('div', { class: 'ce-top' }, form, h('div', { class: 'ce-chips', role: 'group', 'aria-label': 'Dove cercare' }, chips)), ui.live, ui.empty, ui.gs.map(g => g.el), ui.foot);
      ui.root.addEventListener('keydown', keys);
      ui.root.addEventListener('touchmove', () => { if (document.activeElement === inp) inp.blur(); }, { passive: true }); // scorrendo i risultati la tastiera si toglie
    }
    function keys(e) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      const a = document.activeElement, l = rowsIn(), row = a && a.closest ? a.closest('.ce-row') : null, i = row ? l.indexOf(row.querySelector('.main')) : -1, to = x => { e.preventDefault(); if (x) { x.focus({ preventScroll: true }); x.closest('.ce-row,.ce-top').scrollIntoView({ block: 'nearest' }); } };
      if (e.key === 'ArrowDown' && (a === ui.inp || i >= 0)) { if (i < l.length - 1) to(l[i + 1]); else e.preventDefault(); }
      else if (e.key === 'ArrowUp' && i >= 0) { if (i) to(l[i - 1]); else { e.preventDefault(); ui.inp.focus({ preventScroll: true }); scr.scrollTop = 0; } }
      else if (e.key === 'ArrowRight' && i >= 0) { const b = row.querySelector('.ce-act'); if (b && !b.disabled) to(b); }
      else if (e.key === 'ArrowLeft' && i >= 0) to(l[i]);
      else if (i >= 0 && e.key === '/') to(ui.inp);
      else if (i >= 0 && e.key.length === 1 && e.key !== ' ') { ui.inp.focus({ preventScroll: true }); try { ui.inp.setSelectionRange(ui.inp.value.length, ui.inp.value.length); } catch (x) {} } // si riprende a scrivere
    }
    SHEETS.cerca = body => { $('sheet-title').textContent = 'Cerca'; if (!ui) build(); body.append(ui.root); sync(); };
    function openSearch() {
      if (sheet) return; if (!ui) build();
      clearTimeout(st.timer); Object.assign(st, { q: '', key: '', toks: [], run: st.run + 1, kind: '', lim: 30, all: false, enter: 0, R: {}, own: [], sim: null, simKey: '', scroll: 0, last: '' });
      ui.inp.value = ''; ui.clear.hidden = true; ui.live.textContent = ''; deep = false; paintAll();
      openSheet({ type: 'cerca' }); ui.inp.focus({ preventScroll: true }); need(); setTimeout(warm, 450); // il fuoco nello stesso tocco: su iPhone la tastiera si apre solo così
    }

    // ---------- dalla scheda di un risultato si torna qui ----------
    const hist = () => { try { return history.state || {}; } catch (e) { return {}; } };
    const open0 = openSheet, shut0 = shut, rs0 = renderSheet, render0 = render;
    openSheet = function (s) {
      if (mine() && s && s.type !== 'cerca') { st.scroll = scr.scrollTop; deep = true; leaving = 0; if (!popSkip) try { history.pushState({ sheet: 1, ce: 1 }, ''); } catch (e) {} }
      else if (!sheet) deep = false;
      return open0.apply(this, arguments);
    };
    function comeBack() {
      deep = false; leaving = now(); openSheet({ type: 'cerca', back: true });
      const own = JSON.stringify((st.own || []).map(keyOf)); if (st.key) { st.own = ownSearch(); if (JSON.stringify(st.own.map(keyOf)) !== own && !st.last) paintOwn(); exec(); } else paintEmpty();
      scr.scrollTop = st.scroll; const y = st.scroll; requestAnimationFrame(() => { if (mine() && Math.abs(scr.scrollTop - y) > 1 && now() - leaving < 200) scr.scrollTop = y; });
      const r = ui.gs.map(g => g.rows.get(st.last)).find(Boolean); try { (r ? r.main : desk() ? ui.inp : $('sheet-x')).focus({ preventScroll: true }); } catch (e) {}
    }
    const goBack = () => { if (leaving && now() - leaving < 800) return; if (hist().ce) { leaving = now(); history.back(); } else comeBack(); };
    // Le voci di cronologia sono due (ricerca, titolo): Indietro ne consuma una e riapre la ricerca; X e i pulsanti che chiudono la scheda le consumano entrambe.
    shut = function () {
      const v = hist();
      if (sheet && v.ce && !deep) { popSkip++; history.back(); return; } // Avanti del browser su un titolo già lasciato
      if (sheet && deep && !v.ce && v.sheet) { comeBack(); return; }
      if (sheet && deep && v.ce) { popSkip++; twice = true; }
      const was = sheet && (deep || mine()); deep = false; if (was) { st.run++; clearTimeout(st.timer); }
      const out = shut0.apply(this, arguments); kbd(); return out;
    };
    addEventListener('popstate', () => { if (twice) { twice = false; try { history.back(); } catch (e) {} } });
    addEventListener('keydown', e => {
      if (e.key === 'Escape' && deep && sheet && !mine() && sheet.type !== 'anno') { e.preventDefault(); e.stopImmediatePropagation(); goBack(); return; }
      if (e.key !== '/' || sheet || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target; if (t && t.closest && t.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]')) return;
      e.preventDefault(); openSearch();
    }, true);
    renderSheet = function () {
      const out = rs0.apply(this, arguments);
      if (sheet && deep && !mine() && !box.querySelector(':scope>.ce-back')) box.prepend(h('button', { class: 'ce-back', type: 'button', 'data-k': 'ce-back', onclick: goBack }, svg(BACK), 'Torna alla ricerca'));
      return out;
    };
    // con il fuoco nel campo render() non ridisegna la scheda: stato e pulsanti delle righe si aggiornano comunque
    render = function () { ver++; const out = render0.apply(this, arguments); if (mine()) { sync(); if (st.key) { clearTimeout(farT); farT = setTimeout(far, 250); } } return out; };
    // titoli arrivati o tolti dall'altro telefono: il gruppo dei vostri si aggiorna anche a testo fermo; quello che si è toccato qui resta al suo posto
    let farT = 0;
    function far() {
      if (!mine() || !st.key || st.pend || st.done !== st.run) return; const l = ownSearch(), a = new Set((st.own || []).map(keyOf)), b = new Set(l.map(keyOf));
      if (l.some(o => !a.has(keyOf(o)) && !touched.has(o.id)) || (st.own || []).some(o => !b.has(keyOf(o)) && !touched.has(o.id))) refresh();
    }

    // ---------- tastiera del telefono ----------
    // La tastiera copre il fondo della scheda senza accorciarla: si aggiunge lo spazio per arrivare all'ultima riga e l'avviso con Annulla sale sopra.
    const vv = window.visualViewport, rootEl = document.documentElement;
    function kbd() { const n = vv && mine() && vv.scale < 1.05 ? Math.round(innerHeight - vv.height - vv.offsetTop) : 0, on = n > 100; document.body.classList.toggle('ce-kb', on); if (on) rootEl.style.setProperty('--ce-kb', n + 'px'); else rootEl.style.removeProperty('--ce-kb'); }
    if (vv) for (const e of ['resize', 'scroll']) vv.addEventListener(e, kbd, { passive: true });

    // ---------- lente in testata ----------
    const brand = document.querySelector('.brand');
    if (brand && !$('cerca-btn')) {
      const b = h('button', { id: 'cerca-btn', type: 'button', 'aria-label': 'Cerca ovunque', title: 'Cerca ovunque (/)', 'aria-keyshortcuts': '/', onclick: openSearch }, svg(LENS)), n = $('numeri-btn');
      if (n) n.before(b); else brand.append(b);
    }
    window.Cerca = { open: openSearch };
  } catch (e) { console.error('cerca', e); }
})();
