'use strict';
/* Ripiano: Numeri. Uno sheet con le statistiche personali e il riepilogo dell'anno.
   Tutto si calcola solo a sheet aperto (calc), da dati veri: nessun lavoro nei render dell'app.
   I cataloghi pesanti (film, serie) si chiedono solo quando serve il blocco che li usa; intanto c'è uno scheletro.
   Campi facoltativi letti se presenti: serie hold, rate, wlog, done; film seen, re; giochi plays, playsX. */
(() => {
  // aiuti di movimento di app.js (o di scopri.js, che li definisce se mancano): senza, il movimento nuovo semplicemente non c'è
  for (const k of ['fxBuzz', 'fxNums', 'fxPlay']) if (typeof window[k] !== 'function') window[k] = () => null;
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in attrs || {}) if (attrs[k] != null) e.setAttribute(k, attrs[k]); for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : String(c)); return e; };
  const MESIL = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const GIORNIL = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  // date, voti e registro si leggono con le stesse funzioni di extra.js, così diario e statistiche contano le stesse cose; le copie qui sotto servono solo se extra.js manca
  const EX = () => window.Extra || null;
  const isD = (s, T) => EX() ? EX().isDate(s) : typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && s > '1900' && iso(parse(s)) === s && s <= T;
  const rateOf = x => EX() ? EX().rate(x) : okRate(x.rate);
  const wlogOf = s => EX() ? EX().wlog(s) : s.wlog && typeof s.wlog === 'object' && !Array.isArray(s.wlog) ? s.wlog : {};
  const pl = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many);
  const d1 = x => dec(x.toFixed(1));
  const tsYM = t => { if (!(typeof t === 'number' && t > 9e11 && t <= Date.now() + 864e5)) return null; const d = new Date(t); return [d.getFullYear(), d.getMonth()]; };
  const short = n => n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? dec((n / 1000).toFixed(1)) + 'k' : String(n);
  const hoursText = mins => { const hh = Math.round(mins / 60), g = Math.floor(hh / 24), o = hh % 24; return g ? pl(g, 'giorno', 'giorni') + (o ? ' e ' + pl(o, 'ora', 'ore') : '') : pl(hh, 'ora', 'ore'); };
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1];
  const dist = () => new Array(11).fill(0);
  const avgOf = d => { let n = 0, s = 0; for (let i = 1; i <= 10; i++) { n += d[i]; s += d[i] * i; } return n ? s / n : 0; };
  const sumOf = d => d.reduce((a, b) => a + b, 0);

  // ---------- abbinamento delle serie al catalogo ----------
  // Si usa la funzione di Scopri; se manca o fallisce, titolo normalizzato (nome e titolo italiano) e anno più vicino.
  let OWN = null;
  function ownMatch(show) {
    const rows = CAT.series.rows;
    if (!OWN || OWN.rows !== rows) {
      const m = new Map(), add = (k, i) => { if (!k) return; const v = m.get(k); if (!v) m.set(k, [i]); else if (v[v.length - 1] !== i) v.push(i); };
      for (let i = 0; i < rows.length; i++) { add(norm(rows[i].name), i); if (rows[i].alt) add(norm(rows[i].alt), i); }
      OWN = { rows, m };
    }
    const all = [];
    for (const t of [show.title, show.orig]) for (const i of (t && OWN.m.get(norm(t))) || []) if (!all.includes(i)) all.push(i);
    all.sort((a, b) => a - b);
    if (!show.year) return all.length === 1 ? all[0] : -1;
    let best = -1, bd = 9;
    for (const i of all) { const y = rows[i].year, d = y ? Math.abs(show.year - y) : 1.5; if ((d <= 1 || !y) && d < bd) { bd = d; best = i; } }
    return best;
  }
  function matchSeries(show) {
    const sc = window.Scopri;
    try {
      if (sc && typeof sc.findSeries === 'function') return sc.findSeries(show);
      if (sc && typeof sc.seriesHits === 'function') { const v = sc.seriesHits(show); return v && v.length ? v[0] : -1; }
    } catch (e) {}
    try { return ownMatch(show); } catch (e) { return -1; }
  }

  // ---------- calcolo ----------
  function tally(items) { // [{ g, rate }] -> generi più visti e più amati (media del voto con almeno 3 voti)
    const n = GENRES.length, c = new Array(n).fill(0), s = new Array(n).fill(0), r = new Array(n).fill(0);
    for (const it of items) for (let i = 0; i < n; i++) if (it.g & (1 << i)) { c[i]++; if (it.rate != null) { s[i] += it.rate; r[i]++; } }
    const all = GENRES.map((name, i) => ({ name, bit: 1 << i, n: c[i], votes: r[i], avg: r[i] ? s[i] / r[i] : 0 }));
    return { seen: all.filter(x => x.n).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'it')).slice(0, 6), loved: all.filter(x => x.votes >= 3).sort((a, b) => b.avg - a.avg || b.votes - a.votes).slice(0, 6) };
  }
  function decades(years) {
    const m = new Map(); for (const y of years) if (y > 1870 && y < 2100) { const d = Math.floor(y / 10) * 10; m.set(d, (m.get(d) || 0) + 1); }
    return [...m].sort((a, b) => a[0] - b[0]).map(([d, n]) => ({ d, n }));
  }
  function last12(T) { const out = []; let y = +T.slice(0, 4), m = +T.slice(5, 7) - 1; for (let i = 0; i < 12; i++) { out.unshift(y + '-' + pad(m + 1)); if (--m < 0) { m = 11; y--; } } return out; }
  function hindex(counts) { // counts decrescente
    let hx = 0; while (hx < counts.length && counts[hx].n >= hx + 1) hx++;
    const need = [];
    if (counts.length >= hx + 1) for (let i = 0; i <= hx; i++) if (counts[i].n < hx + 1) need.push({ name: counts[i].name, n: hx + 1 - counts[i].n });
    return { h: hx, need };
  }

  function calc() {
    const T = today(), Y = +T.slice(0, 4);
    const fc = CAT.films && CAT.films.rows ? CAT.films : null, sc = CAT.series && CAT.series.rows ? CAT.series : null, gc = CAT.games && CAT.games.rows ? CAT.games : null;

    // serie
    const se = { n: 0, fin: 0, pari: 0, attesa: 0, todo: 0, pausa: 0, stop: 0, seen: 0, total: 0, pctAvg: 0, back: 0, started: 0, dist: dist(), wlog: new Map(), wsum: 0, wfirst: '', done: [], dec: [], genres: null, matched: 0, cat: !!sc, finList: [], act: [] };
    let pctSum = 0, pctN = 0; const sItems = [], sYears = [];
    for (const s of Object.values(S.shows)) {
      const sm = summary(s); se.n++; se.seen += sm.seen; se.total += sm.due; // ciò che non è uscito non è un arretrato
      if (sm.due) { pctSum += sm.pct; pctN++; }
      if (sm.seen) se.started++;
      const x = showStatus(s, sm).k, fin = x === 'fin';
      const state = fin || x === 'stop' || x === 'pausa' || x === 'attesa' ? x : sm.todo.length ? 'todo' : 'pari';
      se[state]++;
      if (state === 'todo') se.back += sm.todo.length;
      if (fin) se.finList.push({ title: s.title, last: tsYM(s.last) });
      const r = rateOf(s); if (r) { se.dist[Math.floor(r)]++; se.rsum = (se.rsum || 0) + r; }
      if (s.year) sYears.push(s.year);
      se.act.push({ title: s.title, added: tsYM(s.added), last: sm.seen ? tsYM(s.last) : null });
      const wl = wlogOf(s); // un mese compattato e i suoi giorni contano una volta sola
      for (const k in wl) {
        const v = wl[k]; if (!(Number.isInteger(v) && v > 0 && v < 2000)) continue;
        if (!(isD(k, T) || (/^\d{4}-(0[1-9]|1[0-2])$/.test(k) && k <= T.slice(0, 7)))) continue;
        se.wlog.set(k, (se.wlog.get(k) || 0) + v); se.wsum += v; if (!se.wfirst || k < se.wfirst) se.wfirst = k;
      }
      if (s.done && typeof s.done === 'object') for (const k in s.done) {
        const sn = s.seasons.find(x => String(x.n) === k); if (!sn || !isD(s.done[k], T)) continue;
        if (!/^1+$/.test(wstr(s, sn))) continue; // vale solo se la stagione è completa anche adesso
        se.done.push({ title: s.title, n: sn.n, date: s.done[k] });
      }
      if (sc) { const i = matchSeries(s); if (i >= 0 && sc.rows[i]) { se.matched++; sItems.push({ g: sc.rows[i].g, rate: r }); } }
    }
    se.catFull = !!(sc && (sc.full || sc.moreErr)); // titoli nelle altre lingue arrivati (o persi per sempre): l'abbinamento non cambierà più
    se.pctAvg = pctN ? Math.round(pctSum / pctN) : 0;
    se.rated = sumOf(se.dist); se.rateAvg = se.rated ? se.rsum / se.rated : 0; se.dec = decades(sYears);
    if (sc) se.genres = tally(sItems);

    // film
    const fi = { n: 0, wish: 0, dist: dist(), dated: 0, views: [], visions: 0, mins: 0, minsN: 0, cat: !!fc, genres: null, gN: 0, dec: [], imdb: null, wd: new Array(7).fill(0), act: [], all: 0 };
    const fItems = [], fYears = [], diffs = [];
    for (const f of Object.values(S.films)) {
      fi.all++;
      const r = rateOf(f), own = !!f.own, info = fc ? catInfo('films', f.id) : null;
      if (f.wish && !own) fi.wish++;
      if (r) { fi.dist[Math.floor(r)]++; fi.rsum = (fi.rsum || 0) + r; }
      if (!own && !r) continue;
      const year = f.year || (info && info.year) || 0; if (year) fYears.push(year);
      if (info) { fItems.push({ g: info.g, rate: r }); if (r && info.avg > 0) diffs.push({ name: f.name, rate: r, avg: info.avg, d: r - info.avg }); }
      if (!own) continue;
      fi.n++;
      const re = Array.isArray(f.re) ? f.re.filter(d => isD(d, T)) : [], seen = isD(f.seen, T) ? f.seen : '';
      if (seen) { fi.dated++; fi.views.push({ d: seen, id: f.id, name: f.name, rate: r, re: false, mins: info ? info.mins : 0, g: info ? info.g : 0 }); }
      for (const d of re) fi.views.push({ d, id: f.id, name: f.name, rate: r, re: true, mins: info ? info.mins : 0, g: info ? info.g : 0 });
      fi.visions += 1 + re.length;
      if (info && info.mins > 0) { fi.mins += info.mins * (1 + re.length); fi.minsN++; }
      fi.act.push({ name: f.name, rate: r, t: tsYM(f.t), ts: f.t || 0, avg: info ? info.avg : 0 });
    }
    fi.views.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
    for (const v of fi.views) fi.wd[parse(v.d).getDay()]++;
    fi.rated = sumOf(fi.dist); fi.rateAvg = fi.rated ? fi.rsum / fi.rated : 0; fi.dec = decades(fYears);
    if (fc) { fi.genres = tally(fItems); fi.gN = fItems.length; }
    if (diffs.length >= 5) { diffs.sort((a, b) => b.d - a.d); fi.imdb = { n: diffs.length, mean: diffs.reduce((a, x) => a + x.d, 0) / diffs.length, up: diffs.slice(0, 3).filter(x => x.d > 0), down: diffs.slice(-3).reverse().filter(x => x.d < 0) }; }

    // giochi
    const ga = { all: 0, own: 0, wish: 0, dist: dist(), plays: 0, list: [], counts: [], never: 0, played: 0, h: null, five: 0, ten: 0, q25: 0, top100: null, cat: !!gc, dec: [], act: [], fresh: [] };
    const gYears = []; let top = 0;
    for (const g of Object.values(S.games)) {
      ga.all++;
      const r = rateOf(g); if (r) { ga.dist[Math.floor(r)]++; ga.rsum = (ga.rsum || 0) + r; }
      if (g.own) { ga.own++; if (g.year) gYears.push(g.year); if (gc) { const i = catInfo('games', g.id); if (i && i.rank <= 100) top++; } }
      if (g.wish && !g.own) ga.wish++;
      const ps = Array.isArray(g.plays) ? g.plays.filter(d => isD(d, T)).sort() : [], px = Number.isInteger(g.playsX) && g.playsX > 0 ? g.playsX : 0, n = ps.length + px;
      if (n) { ga.played++; ga.plays += n; ga.counts.push({ name: g.name, n }); for (const d of ps) ga.list.push({ d, id: g.id, name: g.name }); if (!px) ga.fresh.push({ name: g.name, d: ps[0] }); }
      else if (g.own) ga.never++;
      ga.act.push({ name: g.name, t: tsYM(g.t), own: !!g.own });
    }
    ga.counts.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'it'));
    ga.list.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
    ga.rated = sumOf(ga.dist); ga.rateAvg = ga.rated ? ga.rsum / ga.rated : 0; ga.dec = decades(gYears);
    if (gc) ga.top100 = top;
    if (ga.plays) { ga.h = hindex(ga.counts); for (const c of ga.counts) { if (c.n >= 5) ga.five++; if (c.n >= 10) ga.ten++; if (c.n >= 25) ga.q25++; } }

    // mesi (ultimi 12) e anni
    const months = last12(T), mi = new Map(months.map((k, i) => [k, i])), mk = () => new Array(12).fill(0);
    const m12 = { keys: months, eps: mk(), films: mk(), plays: mk() };
    for (const [k, v] of se.wlog) { const i = mi.get(k.slice(0, 7)); if (i != null) m12.eps[i] += v; }
    for (const v of fi.views) { const i = mi.get(v.d.slice(0, 7)); if (i != null) m12.films[i]++; }
    for (const p of ga.list) { const i = mi.get(p.d.slice(0, 7)); if (i != null) m12.plays[i]++; }
    const yrs = new Map(), bump = (y, k, v) => { let o = yrs.get(y); if (!o) yrs.set(y, o = { films: 0, eps: 0, plays: 0 }); o[k] += v; };
    for (const [k, v] of se.wlog) bump(+k.slice(0, 4), 'eps', v);
    for (const v of fi.views) bump(+v.d.slice(0, 4), 'films', 1);
    for (const p of ga.list) bump(+p.d.slice(0, 4), 'plays', 1);
    const years = [...yrs].filter(([y, o]) => y === Y || o.films + o.eps + o.plays >= 5).map(x => x[0]); if (!years.includes(Y)) years.push(Y);
    years.sort((a, b) => b - a);
    return { T, Y, se, fi, ga, m12, yrs, years };
  }

  function recap(st, y) {
    const p = String(y), { se, fi, ga } = st, mk = () => new Array(12).fill(0);
    const R = { y, films: 0, titles: 0, eps: 0, plays: 0, mF: mk(), mE: mk(), mP: mk(), mins: 0, minsN: 0 };
    const views = fi.views.filter(v => v.d.startsWith(p)), uniq = new Map();
    for (const v of views) { R.films++; R.mF[+v.d.slice(5, 7) - 1]++; if (v.mins > 0) { R.mins += v.mins; R.minsN++; } if (!uniq.has(v.id)) uniq.set(v.id, v); }
    R.titles = uniq.size; R.first = views[0] || null; R.last = views[views.length - 1] || null;
    const firsts = [...uniq.values()];
    R.best = firsts.filter(v => v.rate != null).sort((a, b) => b.rate - a.rate || (a.d < b.d ? 1 : -1)).slice(0, 5);
    R.genres = fi.cat && firsts.length ? tally(firsts) : null;
    R.miles = [10, 25, 50, 100, 250].filter(n => firsts.length >= n).map(n => ({ n, name: firsts[n - 1].name, d: firsts[n - 1].d }));
    for (const [k, v] of se.wlog) if (k.startsWith(p)) { R.eps += v; R.mE[+k.slice(5, 7) - 1] += v; }
    R.done = se.done.filter(d => d.date.startsWith(p));
    R.finished = se.finList.filter(s => s.last && s.last[0] === y).map(s => s.title);
    const pg = new Map();
    for (const x of ga.list) if (x.d.startsWith(p)) { R.plays++; R.mP[+x.d.slice(5, 7) - 1]++; const o = pg.get(x.id) || { name: x.name, n: 0, last: '' }; o.n++; o.last = x.d; pg.set(x.id, o); }
    R.games = pg.size; R.topGame = [...pg.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1))[0] || null;
    R.newGames = ga.fresh.filter(g => g.d.startsWith(p)).map(g => g.name);
    R.dated = R.films + R.eps + R.plays;
    // attività in Ripiano: date in cui si è segnato, non quelle di visione
    R.aF = mk(); R.aS = mk(); R.aG = mk(); R.actF = 0; R.actS = 0; R.actG = 0; R.actL = 0;
    const af = [];
    for (const f of fi.act) if (f.t && f.t[0] === y) { R.actF++; R.aF[f.t[1]]++; af.push(f); }
    for (const s of se.act) { if (s.added && s.added[0] === y) { R.actS++; R.aS[s.added[1]]++; } if (s.last && s.last[0] === y) R.actL++; }
    for (const g of ga.act) if (g.t && g.t[0] === y) { R.actG++; R.aG[g.t[1]]++; }
    R.actBest = af.filter(f => f.rate != null).sort((a, b) => b.rate - a.rate || b.ts - a.ts).slice(0, 5);
    return R;
  }

  // ---------- grafici ----------
  const viz = (label, node, rows) => h('div', { class: 'nm-viz' }, h('div', { role: 'img', 'aria-label': label }, node),
    rows && rows.length ? h('details', { class: 'nm-det' }, h('summary', {}, 'Vedi i numeri'), h('ul', { class: 'num' }, rows.map(r => h('li', {}, r)))) : null);
  // colonne: valori e etichette, la più alta in colore pieno
  function cols(values, labels, opts) {
    opts = opts || {};
    const n = values.length, W = 320, top = 18, base = 112, band = W / n, bw = Math.min(34, band * 0.7), max = Math.max(1, ...values), total = values.reduce((a, b) => a + b, 0);
    const im = values.indexOf(Math.max(...values)), g = sv('svg', { viewBox: '0 0 320 132', class: 'nm-cols', 'aria-hidden': 'true', focusable: 'false' });
    g.append(sv('line', { x1: 0, y1: base + .5, x2: W, y2: base + .5, class: 'ax' }));
    values.forEach((v, i) => {
      const x = i * band + (band - bw) / 2, hh = v ? Math.max(2, (base - top) * v / max) : 0;
      if (v) g.append(sv('rect', { x: x.toFixed(1), y: (base - hh).toFixed(1), width: bw.toFixed(1), height: hh.toFixed(1), rx: Math.min(3, hh / 2), class: 'c' + (i === im && total ? ' max' : ''), style: '--i:' + i }));
      if (v && n <= 12) g.append(sv('text', { x: (x + bw / 2).toFixed(1), y: (base - hh - 4).toFixed(1), class: 'v' }, short(v)));
      g.append(sv('text', { x: (x + bw / 2).toFixed(1), y: 127, class: 'l' }, labels[i]));
    });
    const full = opts.full || labels;
    return viz((opts.what || 'Valori') + ': ' + (total ? 'massimo ' + num(values[im]) + (opts.at || ' a ') + full[im] + ', ' + num(total) + ' in tutto' : 'nessun dato'), g, values.map((v, i) => full[i] + ': ' + num(v)));
  }
  // barre orizzontali: etichetta e numero sempre scritti accanto
  function hbars(rows, what) {
    const max = Math.max(1e-9, ...rows.map(r => r.n));
    const box = h('div', { class: 'nm-hbars' }, rows.map((r, i) => h('div', { class: 'nm-hb' }, h('span', { class: 'l' }, r.label), h('span', { class: 'tr' }, h('i', { class: r.n === max ? 'max' : null, style: 'width:' + Math.max(2, 100 * r.n / max).toFixed(1) + '%;--i:' + i })), h('span', { class: 'v num' }, r.text != null ? r.text : num(r.n)))));
    box.setAttribute('role', 'img'); box.setAttribute('aria-label', what + ': ' + rows.map(r => r.label + ' ' + (r.text != null ? r.text : num(r.n))).join(', '));
    return box;
  }
  // barra segmentata con legenda testuale
  function split(parts, what) {
    parts = parts.filter(p => p.n > 0); const tot = parts.reduce((a, p) => a + p.n, 0);
    return h('div', { class: 'nm-split' },
      h('div', { class: 'sb', role: 'img', 'aria-label': what + ': ' + parts.map(p => p.label + ' ' + num(p.n)).join(', ') }, parts.map(p => h('i', { class: p.k, style: 'flex:' + p.n + ' 0 4px' }))),
      h('ul', {}, parts.map(p => h('li', {}, h('i', { class: p.k }), h('span', {}, p.label), h('b', { class: 'num' }, num(p.n)), h('small', { class: 'num' }, Math.round(100 * p.n / tot) + '%')))));
  }
  function ring(pct, label) {
    const r = 50, c = 2 * Math.PI * r, g = sv('svg', { viewBox: '0 0 120 120', class: 'nm-ring', role: 'img', 'aria-label': label });
    g.append(sv('circle', { cx: 60, cy: 60, r, class: 'bg' }), sv('circle', { cx: 60, cy: 60, r, class: 'fg', 'stroke-dasharray': (c * pct / 100).toFixed(1) + ' ' + c.toFixed(1), transform: 'rotate(-90 60 60)', style: '--c:' + c.toFixed(1) }), sv('text', { x: 60, y: 68, class: 't', 'data-n': pct, 'data-u': '%' }, pct + '%'));
    return g;
  }
  // mappa di calore: una riga per tipo, dodici mesi; il numero sta nella cella quando ci entra, e sempre in "Vedi i numeri"
  function heat(rows, year) {
    rows = rows.filter(r => r.v.some(Boolean)); if (!rows.length) return null;
    const max = Math.max(...rows.map(r => Math.max(...r.v))), small = max < 100;
    const lev = v => !v ? 0 : 1 + Math.min(3, Math.floor(4 * (v - 1) / Math.max(1, max)));
    const grid = h('div', { class: 'nm-heat num', 'aria-hidden': 'true' }, h('span', {}), MESI.map(m => h('span', { class: 'hm' }, m.charAt(0).toUpperCase())),
      rows.map(r => [h('span', { class: 'hl' }, r.label), r.v.map(v => h('span', { class: 'hc l' + lev(v) }, small && v ? v : ''))]));
    return viz('Mesi del ' + year + ': ' + rows.map(r => { const i = r.v.indexOf(Math.max(...r.v)); return r.label + ', massimo ' + num(r.v[i]) + ' a ' + MESIL[i]; }).join('; '), grid,
      rows.flatMap(r => r.v.map((v, i) => v ? r.label + ', ' + MESIL[i] + ': ' + num(v) : null).filter(Boolean)));
  }

  // ---------- mattoni dell'interfaccia ----------
  const card = (title, ...kids) => h('section', { class: 'nm-card' }, title ? h('h3', {}, title) : null, kids);
  const big = (n, label, cls) => h('div', { class: 'nm-big ' + (cls || '') }, h('strong', { class: 'num', 'data-n': Number.isInteger(n) ? n : null }, typeof n === 'number' ? num(n) : n), label ? h('span', {}, label) : null);
  const tiles = (...items) => h('div', { class: 'nm-tiles' }, items.filter(Boolean).map(([n, l]) => h('div', { class: 'nm-tile' }, h('strong', { class: 'num', 'data-n': Number.isInteger(n) ? n : null }, typeof n === 'number' ? num(n) : n), h('span', {}, l))));
  const note = (...t) => h('p', { class: 'note' }, t);
  const say = (...t) => h('p', { class: 'nm-say' }, t);
  const skelCard = title => h('section', { class: 'nm-card nm-wait' }, h('h3', {}, title), h('div', { class: 'row', role: 'status' }, h('span', { class: 'spin' }), h('span', { class: 'note' }, 'Carico il catalogo…')),
    h('div', { class: 'skel nm-sk', 'aria-hidden': 'true' }, [72, 54, 40, 28].map(w => h('span', { class: 'sk-l', style: 'width:' + w + '%' }))));
  const catErr = () => note('Generi e durate non disponibili: il catalogo non si carica.');
  const votes = (d, what) => cols(d.slice(1), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], { what, at: ' per il voto ' });
  const monthsCols = (m12, vals, what) => cols(vals, m12.keys.map(k => MESI[+k.slice(5) - 1]), { what, full: m12.keys.map(k => MESIL[+k.slice(5) - 1] + ' ' + k.slice(0, 4)) });
  const decBars = (d, what) => hbars(d.map(x => ({ label: 'Anni ' + x.d, n: x.n })), what);
  function empty(title, text, btn, fn) { return h('div', { class: 'empty nm-empty' }, deco(), h('h3', {}, title), h('p', {}, text), btn ? h('button', { class: 'btn', type: 'button', onclick: fn }, btn) : null); }
  // piccolo grafico decorativo per gli stati vuoti: colonne tratteggiate che aspettano i dati
  function deco() { const g = sv('svg', { viewBox: '0 0 120 48', class: 'nm-deco', 'aria-hidden': 'true', focusable: 'false' }); [14, 26, 20, 36, 30, 44].forEach((v, i) => g.append(sv('rect', { x: 4 + i * 19, y: 46 - v, width: 13, height: v, rx: 3, class: i === 5 ? 'on' : '' }))); return g; }
  const leave = fn => { closeSheet(); fn(); };

  // ---------- schede ----------
  function tabSerie(root, st) {
    const se = st.se;
    if (!se.n) { root.append(empty('I numeri delle tue serie partono da qui.', 'Segna qualche episodio per vedere i numeri: episodi visti, serie finite, generi preferiti.', 'Aggiungi una serie', () => leave(() => { go('serie'); openSheet({ type: 'add' }); }))); return; }
    root.append(h('section', { class: 'nm-card nm-hero' }, big(se.seen, se.seen === 1 ? 'episodio visto' : 'episodi visti'),
      say(se.seen ? 'In ' + pl(se.started, 'serie', 'serie') + ', su ' + num(se.total) + ' episodi usciti.' : 'Segna il primo episodio e i numeri iniziano a muoversi.')));
    root.append(card('Le tue serie', tiles([se.n, 'seguite'], [se.fin, 'completate'], [se.pari, 'in pari']),
      split([{ k: 'a', label: 'Completate', n: se.fin }, { k: 'b', label: 'In pari', n: se.pari }, { k: 'c', label: 'Con episodi da vedere', n: se.todo }, { k: 'f', label: 'In arrivo', n: se.attesa }, { k: 'd', label: 'In pausa', n: se.pausa }, { k: 'e', label: 'Abbandonate', n: se.stop }], 'Le tue serie'),
      note('In pari: hai visto tutto quello che è uscito, ma la serie può continuare.')));
    if (se.total) root.append(card('A che punto sei', h('div', { class: 'nm-rrow' }, ring(se.pctAvg, 'Media di completamento: ' + se.pctAvg + '%'),
      h('div', {}, say('In media hai visto il ', h('strong', {}, se.pctAvg + '%'), ' di ogni serie.'), note(num(se.seen) + ' episodi su ' + num(se.total) + ' usciti' + ', cioè il ' + pctOf(se.seen, se.total) + '% del totale.'), se.back ? note('Arretrato: ' + pl(se.back, 'episodio uscito', 'episodi usciti') + ' da vedere.') : note('Nessun arretrato: sei in pari con tutto.')))));
    if (se.wsum) root.append(card('Episodi per mese', monthsCols(st.m12, st.m12.eps, 'Episodi per mese'),
      note('Conta solo gli episodi segnati giorno per giorno da quando usi Ripiano' + (se.wfirst ? ' (' + (se.wfirst.length > 7 ? 'dal ' + fmtDate(se.wfirst) : 'da ' + MESIL[+se.wfirst.slice(5) - 1] + ' ' + se.wfirst.slice(0, 4)) + ')' : '') + '. Quelli segnati in blocco sono nel totale, non nel grafico.')));
    const dy = se.done.filter(d => d.date.startsWith(String(st.Y)));
    if (dy.length) root.append(card('Stagioni finite nel ' + st.Y, big(dy.length, dy.length === 1 ? 'stagione' : 'stagioni', 'sm'), note(list(dy.slice(0, 6).map(d => d.title + ' ' + d.n)) + (dy.length > 6 ? ' e altre ' + (dy.length - 6) : '') + '.')));
    if (se.cat) {
      const g = se.genres;
      if (g.seen.length) root.append(card('Generi più visti', hbars(g.seen.map(x => ({ label: x.name, n: x.n })), 'Generi delle serie'),
        g.loved.length ? [h('h4', {}, 'I più amati'), hbars(g.loved.map(x => ({ label: x.name, n: x.avg, text: d1(x.avg) })), 'Generi con la media voto più alta'), note('Media dei tuoi voti, per i generi con almeno 3 serie votate.')] : null,
        note('Su ' + se.matched + ' serie di ' + se.n + ' riconosciute nel catalogo per titolo e anno' + (se.catFull ? '' : ' (abbinamento in corso: stanno arrivando i titoli nelle altre lingue)') + '. Una serie conta una volta per ogni suo genere.')));
      else if (!se.catFull) root.append(skelCard('Generi più visti')); // i titoli nelle altre lingue non sono ancora arrivati: è presto per dire che nessuna è riconosciuta
      else root.append(card('Generi più visti', note('Nessuna delle tue serie è stata riconosciuta nel catalogo.')));
    } else if (CAT.series && CAT.series.err) root.append(card('Generi più visti', catErr()));
    else root.append(skelCard('Generi più visti'));
    if (se.rated) root.append(card('I tuoi voti', big(d1(se.rateAvg), 'media su ' + pl(se.rated, 'serie votata', 'serie votate'), 'sm'), votes(se.dist, 'Voti alle serie')));
    if (se.dec.length > 1) root.append(card('Decenni', decBars(se.dec, 'Serie per decennio'), note('Dall\'anno della prima stagione.')));
    root.append(note('Il tempo di visione delle serie non c\'è: i dati non hanno la durata degli episodi.'));
  }

  function tabFilm(root, st) {
    const fi = st.fi;
    if (!fi.n && !fi.rated) { root.append(empty('Qui arriva il tuo cinema in cifre.', 'Segna un film come visto per vedere i numeri: ore passate davanti allo schermo, generi, decenni, voti.', 'Cerca un film', () => leave(() => { S.seg.film = VIEWS.fscopri ? 'fscopri' : 'fcat'; go('film'); }))); return; }
    root.append(h('section', { class: 'nm-card nm-hero' }, big(fi.n, fi.n === 1 ? 'film visto' : 'film visti'),
      say(fi.dated ? 'Di cui ' + num(fi.dated) + ' con la data di visione.' : fi.wish ? 'E altri ' + num(fi.wish) + ' in lista da vedere.' : 'Ogni film segnato finisce qui.'),
      fi.n && fi.dated < fi.n ? note('Le date di visione si registrano solo da quando usi Ripiano: i film segnati prima restano senza data.') : null));
    if (fi.cat) {
      if (fi.mins) root.append(card('Tempo di visione', fi.mins < 60 ? big(fi.mins, fi.mins === 1 ? 'minuto di film' : 'minuti di film') : big(Math.round(fi.mins / 60), Math.round(fi.mins / 60) === 1 ? 'ora di film' : 'ore di film'), fi.mins < 1440 ? null : say('Cioè ', h('strong', {}, hoursText(fi.mins)), ' senza pause.'),
        note('Calcolato su ' + num(fi.minsN) + ' film su ' + num(fi.n) + (fi.minsN < fi.n ? ': gli altri non hanno la durata nel catalogo' : '') + '. Solo film: per le serie la durata degli episodi non esiste nei dati.')));
    } else if (CAT.films && CAT.films.err) root.append(card('Tempo di visione e generi', catErr()));
    else root.append(skelCard('Tempo di visione'));
    if (fi.rated) root.append(card('I tuoi voti', big(d1(fi.rateAvg), 'media su ' + pl(fi.rated, 'film votato', 'film votati'), 'sm'), votes(fi.dist, 'Voti ai film')));
    if (fi.cat && fi.genres.seen.length) {
      const g = fi.genres, top = g.loved[0], sc = window.Scopri;
      root.append(card('Generi più visti', hbars(g.seen.map(x => ({ label: x.name, n: x.n })), 'Generi più visti'), note('Su ' + num(fi.gN) + ' film visti o votati presenti nel catalogo. Un film conta una volta per ogni suo genere.')));
      if (g.loved.length) root.append(card('Generi più amati', hbars(g.loved.map(x => ({ label: x.name, n: x.avg, text: d1(x.avg) })), 'Generi più amati'), note('Media dei tuoi voti, per i generi con almeno 3 film votati.'),
        top && sc && typeof sc.goScopri === 'function' ? h('button', { class: 'btn ghost small', type: 'button', 'data-k': 'more-g', onclick: () => sc.goScopri('films', { g: top.bit, min: 7.5, unseen: true }) }, 'Trovane altri: ' + top.name) : null));
    } else if (!fi.cat && !(CAT.films && CAT.films.err)) root.append(skelCard('Generi più visti e più amati'));
    if (fi.dec.length) root.append(card('Decenni', decBars(fi.dec, 'Film per decennio')));
    if (fi.imdb) {
      const m = fi.imdb.mean, a = Math.abs(m), row = x => h('li', {}, h('span', {}, x.name), h('small', { class: 'num' }, 'tu ' + x.rate + ' · IMDb ' + d1(x.avg)));
      root.append(card('Tu e IMDb', say(a < 0.05 ? 'In media voti come IMDb.' : ['In media voti ', h('strong', {}, d1(a) + (d1(a) === '1,0' ? ' punto' : ' punti')), m > 0 ? ' più di IMDb.' : ' meno di IMDb.']),
        fi.imdb.up.length ? [h('h4', {}, 'Ti sono piaciuti più che agli altri'), h('ul', { class: 'nm-list' }, fi.imdb.up.map(row))] : null,
        fi.imdb.down.length ? [h('h4', {}, 'Ti hanno convinto meno'), h('ul', { class: 'nm-list' }, fi.imdb.down.map(row))] : null, note('Su ' + num(fi.imdb.n) + ' film votati.')));
    }
    if (fi.views.length) {
      root.append(card('Film per mese', monthsCols(st.m12, st.m12.films, 'Film per mese'), note('Solo le visioni con una data, comprese quelle ripetute.')));
      const wd = [1, 2, 3, 4, 5, 6, 0], im = fi.wd.indexOf(Math.max(...fi.wd));
      root.append(card('Giorno preferito', say('Il tuo giorno da film è ', h('strong', {}, GIORNIL[im]), '.'), cols(wd.map(i => fi.wd[i]), wd.map(i => GIORNI[i]), { what: 'Film per giorno della settimana', at: ' di ', full: wd.map(i => GIORNIL[i]) })));
    }
  }

  function tabGiochi(root, st) {
    const ga = st.ga;
    if (!ga.all) { root.append(empty('Il tuo scaffale dei giochi, in cifre.', 'Segna i giochi che possiedi e registra la prima partita per vedere i numeri.', 'Apri il catalogo dei giochi', () => leave(() => { S.seg.giochi = 'catalogo'; go('giochi'); }))); return; }
    root.append(h('section', { class: 'nm-card nm-hero' }, big(ga.own, ga.own === 1 ? 'gioco posseduto' : 'giochi posseduti'),
      say(ga.plays ? pl(ga.plays, 'partita registrata', 'partite registrate') + ' a ' + pl(ga.played, 'gioco', 'giochi') + '.' : ga.wish ? 'E altri ' + num(ga.wish) + ' tra i desideri.' : 'Lo scaffale prende forma.')));
    root.append(card('In breve', tiles([ga.own, 'posseduti'], [ga.rated, 'votati'], [ga.wish, 'desideri'], ga.top100 != null ? [ga.top100, 'nella Top 100 BGG'] : null),
      ga.top100 == null && !(CAT.games && CAT.games.err) ? h('div', { class: 'row', role: 'status' }, h('span', { class: 'spin' }), h('span', { class: 'note' }, 'Carico la classifica…')) : null));
    if (ga.h) {
      const hx = ga.h, need = hx.need;
      root.append(card('Giochi giocati spesso', big(hx.h, '', 'sm'), say(hx.h ? pl(hx.h, 'gioco giocato', 'giochi giocati') + ' almeno ' + pl(hx.h, 'volta', 'volte') + '.' : 'Gioca una partita e parte da 1.'),
        need.length ? note('Per arrivare a ' + (hx.h + 1) + ': ancora ' + list(need.slice(0, 3).map(x => pl(x.n, 'partita', 'partite') + ' a ' + x.name)) + (need.length > 3 ? ', più altri ' + pl(need.length - 3, 'gioco', 'giochi') : '') + '.') : hx.h ? note('Per arrivare a ' + (hx.h + 1) + ' serve un altro gioco giocato almeno ' + (hx.h + 1) + ' volte.') : null,
        tiles([ga.five, '5 o più partite'], [ga.ten, '10 o più'], [ga.q25, '25 o più'])));
      root.append(card('I più giocati', hbars(ga.counts.slice(0, 5).map(c => ({ label: c.name, n: c.n })), 'I più giocati')));
      if (ga.list.length) root.append(card('Partite per mese', monthsCols(st.m12, st.m12.plays, 'Partite per mese'), note('Le partite si contano da quando le registri in Ripiano.')));
      if (ga.own) root.append(card('Mai giocati', say(ga.never ? [h('strong', { class: 'num' }, ga.never + ' su ' + ga.own), ' dei tuoi giochi aspettano la prima partita.'] : 'Hai giocato a tutti i tuoi giochi.'),
        split([{ k: 'c', label: 'Giocati', n: ga.own - ga.never }, { k: 'f', label: 'Mai giocati', n: ga.never }], 'Giochi posseduti')));
    } else root.append(card('Partite', note('Qui compariranno le partite e i giochi più giocati appena registri la prima partita.')));
    if (ga.rated) root.append(card('I tuoi voti', big(d1(ga.rateAvg), 'media su ' + pl(ga.rated, 'gioco votato', 'giochi votati'), 'sm'), votes(ga.dist, 'Voti ai giochi')));
    if (ga.dec.length > 1) root.append(card('Decenni', decBars(ga.dec, 'Giochi posseduti per decennio'), note('Anno di uscita dei giochi che possiedi.')));
  }

  // traguardi di sempre: l'ultimo raggiunto e quanto manca al prossimo
  function goals(st) {
    const out = [], add = (n, steps, one, many) => { if (!n) return; let got = 0, next = 0; for (const s of steps) { if (n >= s) got = s; else { next = s; break; } } out.push({ n, got, next, one, many }); };
    add(st.fi.n, [10, 25, 50, 100, 250, 500, 1000, 2500, 5000], 'film visto', 'film visti');
    add(st.se.seen, [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000], 'episodio visto', 'episodi visti');
    add(st.se.fin, [5, 10, 25, 50, 100, 250], 'serie completata', 'serie completate');
    add(st.ga.own, [10, 25, 50, 100, 250, 500], 'gioco posseduto', 'giochi posseduti');
    add(st.ga.plays, [10, 50, 100, 250, 500, 1000], 'partita', 'partite');
    return out;
  }
  function tabAnno(root, st) {
    const { se, fi, ga } = st;
    if (!se.n && !fi.all && !ga.all) { root.append(empty('Il tuo anno, un numero alla volta.', 'Il riepilogo si riempie da solo: segna un film, un episodio o una partita e torna qui.', 'Inizia dalle serie', () => leave(() => go('serie')))); return; }
    let y = st.years.includes(sheet.year) ? sheet.year : st.Y; sheet.year = y;
    if (st.years.length > 1) root.append(h('div', { class: 'chips' }, st.years.map(x => h('button', { class: 'chip num', type: 'button', 'data-k': 'y' + x, 'aria-pressed': x === y ? 'true' : 'false', onclick: () => { sheet.year = x; sheet.anim = true; renderSheet(); } }, x))));
    const R = recap(st, y), cur = y === st.Y, title = 'Il tuo ' + y + (cur && +st.T.slice(5, 7) < 12 ? ' finora' : '');
    const catFail = !!(CAT.films && CAT.films.err);
    if (R.dated) {
      root.append(h('section', { class: 'nm-card nm-hero' }, h('h3', {}, title), tiles(R.films ? [R.films, 'film'] : null, R.eps ? [R.eps, R.eps === 1 ? 'episodio' : 'episodi'] : null, R.plays ? [R.plays, R.plays === 1 ? 'partita' : 'partite'] : null),
        note('Conta solo ciò che ha una data: film con il giorno di visione, episodi segnati giorno per giorno, partite registrate. Cioè da quando usi Ripiano.')));
      const tot = R.mF.map((v, i) => v + R.mE[i] + R.mP[i]), im = tot.indexOf(Math.max(...tot));
      root.append(card('Il mese più pieno', big(cap(MESIL[im]), '', 'sm word'), say(list([R.mF[im] ? pl(R.mF[im], 'film', 'film') : '', R.mE[im] ? pl(R.mE[im], 'episodio', 'episodi') : '', R.mP[im] ? pl(R.mP[im], 'partita', 'partite') : ''].filter(Boolean)) + '.'),
        cols(tot, MESI, { what: 'Film, episodi e partite per mese', full: MESIL }), heat([{ label: 'Film', v: R.mF }, { label: 'Episodi', v: R.mE }, { label: 'Partite', v: R.mP }], y)));
    } else {
      root.append(h('section', { class: 'nm-card nm-hero' }, h('h3', {}, title), R.actF + R.actS + R.actG + R.actL
        ? [tiles(R.actF ? [R.actF, 'film segnati'] : null, R.actS ? [R.actS, 'serie aggiunte'] : null, R.actG ? [R.actG, 'giochi segnati'] : null), R.actL ? say('Hai segnato episodi di ' + pl(R.actL, 'serie', 'serie') + ' quest\'anno.'.replace('quest\'anno', cur ? 'quest\'anno' : 'nel ' + y)) : null]
        : say('Ancora niente con una data in questo anno.'),
        note('Questi numeri partono da quando usi Ripiano: dicono quando hai segnato o aggiornato qualcosa qui, non quando l\'hai visto o giocato. Le date di visione e le partite entreranno nel riepilogo man mano che le registri.')));
    }
    const hm = heat([{ label: 'Film', v: R.aF }, { label: 'Serie', v: R.aS }, { label: 'Giochi', v: R.aG }], y);
    if (hm) root.append(card('Quando hai riempito il ripiano', hm, note('Mese in cui hai segnato o aggiornato film e giochi e aggiunto le serie in Ripiano.')));
    if (R.first) root.append(card('Primo e ultimo film', R.first === R.last ? say('Un solo film con data: ', h('strong', {}, R.first.name), ', il ' + fmtDate(R.first.d) + '.') : say('Hai aperto l\'anno con ', h('strong', {}, R.first.name), ', il ' + fmtDate(R.first.d) + '. L\'ultimo è stato ', h('strong', {}, R.last.name), ', il ' + fmtDate(R.last.d) + '.')));
    const best = R.best.length ? R.best : R.actBest;
    if (best.length) root.append(card('I migliori', h('ul', { class: 'nm-list' }, best.map(b => h('li', {}, h('span', {}, b.name), h('b', { class: 'vote num', 'aria-label': 'Voto ' + b.rate }, b.rate)))),
      note(R.best.length ? 'I film visti nel ' + y + ' con il tuo voto più alto.' : 'I tuoi voti più alti tra i film segnati in Ripiano nel ' + y + ': la data di visione non è nota.')));
    if (R.films) {
      if (fi.cat) {
        if (R.genres && R.genres.seen.length) { const a = R.genres.seen[0], b = R.genres.loved[0]; root.append(card('Il tuo genere', big(a.name, '', 'sm word'), say('Il più visto: ' + a.name + ', ' + pl(a.n, 'film', 'film') + '.' + (b ? ' Il più amato: ' + b.name + ', media ' + d1(b.avg) + '.' : '')))); }
        if (R.mins) root.append(card('Ore di film', R.mins < 60 ? big(R.mins, R.mins === 1 ? 'minuto' : 'minuti', 'sm') : big(Math.round(R.mins / 60), Math.round(R.mins / 60) === 1 ? 'ora' : 'ore', 'sm'), R.mins < 1440 ? null : say('Cioè ' + hoursText(R.mins) + '.'), R.minsN < R.films ? note('Calcolato su ' + R.minsN + ' visioni su ' + R.films + ': le altre non hanno la durata.') : null));
      } else root.append(catFail ? card('Genere e ore di film', catErr()) : skelCard('Genere e ore di film'));
    }
    if (R.done.length || R.finished.length) root.append(card('Serie', R.done.length ? say(pl(R.done.length, 'stagione finita', 'stagioni finite') + ': ' + list(R.done.slice(0, 5).map(d => d.title + ' ' + d.n)) + (R.done.length > 5 ? ' e altre' : '') + '.') : null,
      R.finished.length ? [say(pl(R.finished.length, 'serie vista', 'serie viste') + ' fino in fondo.'), note(list(R.finished.slice(0, 8)) + (R.finished.length > 8 ? ' e altre ' + (R.finished.length - 8) : '') + '. Sono le serie complete con l\'ultimo episodio segnato nel ' + y + '.')] : null));
    if (R.plays) root.append(card('In tavola', big(R.plays, R.plays === 1 ? 'partita' : 'partite', 'sm'), say('A ' + pl(R.games, 'gioco', 'giochi') + '.' + (R.topGame ? ' Il più giocato: ' + R.topGame.name + ', ' + pl(R.topGame.n, 'volta', 'volte') + '.' : '') + (R.newGames.length ? ' ' + pl(R.newGames.length, 'gioco nuovo', 'giochi nuovi') + '.' : ''))));
    const gl = cur ? goals(st) : [];
    if (R.miles.length || gl.length) root.append(card('Traguardi',
      R.miles.length ? h('ul', { class: 'nm-list' }, R.miles.map(m => h('li', {}, h('span', {}, 'Il ' + m.n + '° film del ' + y + ': ', h('strong', {}, m.name)), h('small', { class: 'num' }, fmtDate(m.d))))) : null,
      gl.length ? [h('h4', {}, 'Di sempre'), h('div', { class: 'nm-goals' }, gl.map(g => h('div', { class: 'nm-goal' + (g.got ? ' got' : '') },
        h('div', { class: 'gt' }, h('strong', { class: 'num' }, num(g.n)), ' ' + (g.n === 1 ? g.one : g.many), g.got ? h('span', { class: 'pill ok num' }, 'Superati i ' + num(g.got)) : null),
        g.next ? [h('div', { class: 'prog', role: 'img', 'aria-label': num(g.n) + ' su ' + num(g.next) }, h('span', { style: 'width:' + Math.max(2, Math.round(100 * g.n / g.next)) + '%' })), h('p', { class: 'note num' }, (g.next - g.n === 1 ? 'Ne manca 1' : 'Ne mancano ' + num(g.next - g.n)) + ' per arrivare a ' + num(g.next) + '.')] : null))),
        note('I traguardi di sempre contano tutto quello che hai segnato, anche visto prima di usare Ripiano.')] : null));
    const P = st.yrs.get(y - 1), pv = P && P.films + P.eps + P.plays >= 5;
    if (pv && R.dated) { const df = (a, b, one, many) => a === b ? '' : pl(Math.abs(a - b), one, many) + (a > b ? ' in più' : ' in meno'); const parts = [df(R.films, P.films, 'film', 'film'), df(R.eps, P.eps, 'episodio', 'episodi'), df(R.plays, P.plays, 'partita', 'partite')].filter(Boolean); if (parts.length) root.append(card('Rispetto al ' + (y - 1), say(cap(list(parts)) + '.'))); }
  }

  // ---------- sheet ----------
  const TABS_N = [['serie', 'Serie'], ['film', 'Film'], ['giochi', 'Giochi'], ['anno', 'Riepilogo']];
  const DRAW = { serie: tabSerie, film: tabFilm, giochi: tabGiochi, anno: tabAnno };
  let memo = null;
  function sig() {
    // per le serie conta anche l'arrivo dei titoli nelle altre lingue (gen cambia, poi full): l'abbinamento al catalogo va rifatto
    const sc = CAT.series;
    let a = today() + '|' + [CAT.films && CAT.films.rows ? 1 : 0, sc && sc.rows ? 1 + ':' + (sc.gen || 0) + (sc.full ? 'F' : sc.moreErr ? 'E' : 'P') : 0, CAT.games && CAT.games.rows ? 1 : 0, window.Scopri ? 1 : 0].join('');
    for (const k of KINDS) { let n = 0, t = 0; for (const id in S[k]) { const d = S[k][id]; n++; t += (d.t || 0) % 1e9 + (d.last || 0) % 1e9 + (d.updated || 0) % 1e9 + (d.mt || 0) % 1e9 + (d.rate || 0) + (d.own ? 3 : 0) + (d.plays ? d.plays.length : 0); } a += '|' + n + ':' + t; }
    return a;
  }
  function stats() { const k = sig(); if (!memo || memo.k !== k) memo = { k, st: calc() }; return memo.st; }
  function catDone() { if (sheet && sheet.type === 'numeri') renderSheet(); }
  function catTitles(what) { if (what === 'titles' && sheet && sheet.type === 'numeri' && sheet.tab === 'serie') renderSheet(); } // funzione stabile: catOn la registra una volta sola
  // Movimento: ogni scheda si disegna una volta sola, quando entra in vista. Quelle già in vista all'apertura partono in cascata quando
  // lo sheet è arrivato; le altre aspettano lo scorrimento. Il segno a tempo (fxMark) fa riprendere dal punto giusto se arriva un ridisegno
  // (catalogo caricato, sincronizzazione): niente riparte e niente salta alla fine.
  let io = null; const drawn = new Set();
  function reveal(el, key) {
    const m = fxLive(key); if (!m) return;
    el.classList.remove('nm-hold'); el.classList.add('nm-in'); if (m.rise) el.classList.add('nm-rise');
    el.style.setProperty('--fx-d', Math.round(m.delay - (performance.now() - m.t0)) + 'ms');
    fxNums(el, m);
    setTimeout(() => { if (el.isConnected && !fxLive(key)) { el.classList.remove('nm-in', 'nm-rise'); el.style.removeProperty('--fx-d'); } }, m.delay + m.life + 80);
  }
  function animate(root, tab) {
    if (io) { io.disconnect(); io = null; }
    if (FX.off.matches) return;
    const sc = $('sheet-body').parentNode, fold = sc.scrollTop + sc.clientHeight * .92, open = sheet.nmAt && performance.now() - sheet.nmAt < 900;
    let k = 0;
    for (const el of root.querySelectorAll('.nm-card')) {
      const t = el.querySelector('h3'), key = 'nm:' + tab + ':' + (tab === 'anno' ? sheet.year + ':' : '') + (t ? t.textContent : '');
      if (fxLive(key)) { reveal(el, key); continue; }
      if (drawn.has(key)) continue;
      if (open && el.offsetTop < fold) { drawn.add(key); fxMark(key, { delay: Math.max(0, sheet.nmLead - (performance.now() - sheet.nmAt)) + k++ * (tab === 'anno' ? 130 : 80), rise: true }, 1500); reveal(el, key); continue; }
      if (!window.IntersectionObserver) continue;
      el.classList.add('nm-hold'); el.dataset.fx = key;
      if (!io) io = new IntersectionObserver(recs => { for (const r of recs) if (r.isIntersecting) { const c = r.target; io.unobserve(c); drawn.add(c.dataset.fx); fxMark(c.dataset.fx, {}, 1500); reveal(c, c.dataset.fx); } }, { threshold: .3 });
      io.observe(el);
    }
  }
  const replay = lead => { drawn.clear(); sheet.nmAt = performance.now(); sheet.nmLead = lead; };
  function sheetNumeri(body) {
    $('sheet-title').textContent = 'I tuoi numeri';
    const tab = DRAW[sheet.tab] ? sheet.tab : 'serie'; sheet.tab = tab;
    // i cataloghi si chiedono solo qui, e solo quelli che servono alla scheda aperta
    if ((tab === 'serie' && Object.keys(S.shows).length)) { const c = loadCat('series', catDone); if (c.rows) catOn('series', catTitles); }
    if ((tab === 'film' || tab === 'anno') && Object.keys(S.films).length) loadCat('films', catDone);
    if (tab === 'giochi' && Object.keys(S.games).length) loadCat('games', catDone);
    const cold = !!sheet.anim && !sheet.nmCold && (!memo || memo.k !== sig());
    const root = h('div', { class: 'nm', 'data-t': tab });
    body.append(h('div', { class: 'chips nm-tabs' }, TABS_N.map(([k, l]) => h('button', { class: 'chip', type: 'button', 'data-k': 'nm-' + k, 'aria-pressed': k === tab ? 'true' : 'false', onclick: () => {
      if (!sheet || sheet.type !== 'numeri' || sheet.tab === k) return;
      sheet.tab = k; sheet.anim = true; $('sheet-body').querySelectorAll('details').forEach(d => { d.open = false; });
      renderSheet(); $('sheet-body').parentNode.scrollTop = 0;
    } }, l))), root);
    if (waiting(tab === 'film' ? 'films' : tab === 'giochi' ? 'games' : 'shows') && tab !== 'anno') { root.append(skel(3)); return; }
    // primo calcolo: prima si mostra la scheda (un fotogramma con lo scheletro), poi si contano i numeri
    if (cold) { sheet.nmCold = true; root.append(skel(3)); requestAnimationFrame(() => setTimeout(() => { if (sheet && sheet.type === 'numeri') renderSheet(); }, 0)); return; }
    sheet.nmCold = false;
    const st = stats();
    if (sheet.anim) { sheet.anim = false; replay(sheet.nmLead == null ? 240 : 60); }
    DRAW[tab](root, st);
    animate(root, tab);
  }
  function openNumeri() { openSheet({ type: 'numeri', tab: S.tab, year: +today().slice(0, 4), anim: true }); }

  // ---------- registrazione ----------
  SHEETS.numeri = sheetNumeri;
  const brand = document.querySelector('.brand');
  if (brand && !$('numeri-btn')) {
    const ic = sv('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'aria-hidden': 'true', focusable: 'false' }, sv('path', { d: 'M6 20v-6M12 20V5M18 20v-9' }));
    brand.append(h('button', { id: 'numeri-btn', type: 'button', 'aria-label': 'I tuoi numeri', title: 'I tuoi numeri', onclick: openNumeri }, ic, h('span', {}, 'Numeri')));
  }
  window.Numeri = { calc, recap, stats, open: openNumeri, matchSeries };
  render(true);
})();
