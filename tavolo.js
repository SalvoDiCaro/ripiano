/* Ripiano: Tavolo da gioco (sezione Giochi). Segnapunti, chi inizia, timer, dadi, prestiti.
   Caricato dopo app.js, scopri.js, extra.js. Tutto passa dagli agganci: SHEETS.tavolo, HOOKS.item/keep/patch, SHELF.giochi.xbar/xmeta/xfilters.
   Dati condivisi, dentro il documento del gioco (S.games[id]):
     tvl  prestito: { to, d, t } finché è fuori, { t } dopo la restituzione (il segno serve alla fusione: vince il tempo più recente)
     tvp  dettagli delle partite: [{ i, d, w: [nomi], p: [{ n, s }], r, lo, t }]; una voce tolta resta come { i, x: 1, t } per 90 giorni.
          Il conto delle partite resta quello di sempre (plays, playsX): tvp aggiunge solo chi ha vinto e i punti.
   mergeDoc non conosce questi due campi: qui la si avvolge (funzione globale, come fa extra.js con drawCatalog).
   Dati di questo telefono: ripiano.tavolo.partita, .nomi, .amici, .timer, .dadi */
(() => {
  'use strict';
  try {
  const X = window.Extra || {}, now = () => Date.now(), pnow = () => performance.now();
  const get = k => LS.get('tavolo.' + k), put = (k, v) => { LS.set('tavolo.' + k, v); };
  const drop = k => { try { localStorage.removeItem('ripiano.tavolo.' + k); } catch (e) {} };
  const cut = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
  const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const aA = n => (/^[aàá]/i.test(n) ? 'ad ' : 'a ') + n;
  const sg = n => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n), pt = n => (n < 0 ? '\u2212' : '') + num(Math.abs(n));
  const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && s > '1900' && iso(parse(s)) === s;
  const newId = () => now().toString(36) + Math.random().toString(36).slice(2, 5);
  function ri(n) { try { const u = new Uint32Array(1), top = Math.floor(4294967296 / n) * n; do crypto.getRandomValues(u); while (u[0] >= top); return u[0] % n; } catch (e) { return Math.floor(Math.random() * n); } }
  const calm = () => FX.off.matches;
  const here = () => !!sheet && sheet.type === 'tavolo';
  const safe = (f, d) => function () { try { return f.apply(this, arguments); } catch (e) { console.error('tavolo', e); return d; } };
  const typing = () => { const a = document.activeElement; return !!(a && $('sheet').contains(a) && a.matches('input:not([type=checkbox]), select, textarea')); };
  const top0 = () => { $('sheet-body').parentNode.scrollTop = 0; swapAt = pnow(); }; // swapAt (app.js): il secondo tocco di un doppio tocco non vale sul contenuto nuovo
  const redraw = () => { if (sheet) renderSheet(); };
  const NS = 'http://www.w3.org/2000/svg';
  function icon(d, cls) { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'tv-ic ' + (cls || '')); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); return s; }
  const CROWN = 'M3 18.5h18v2H3zM3 7l5 4 4-7 4 7 5-4-1.6 9.5H4.6z', PAWN = 'M12 2.5a4.2 4.2 0 0 1 2.7 7.4l1.8.9v1.7h-1.9c.2 2.7 1.2 4.7 3.2 6.2v2.8H6.2v-2.8c2-1.5 3-3.5 3.2-6.2H7.5v-1.7l1.8-.9A4.2 4.2 0 0 1 12 2.5z';

  // ---------- dati condivisi: prestito e dettagli delle partite ----------
  const loanOf = g => { const l = g && g.tvl; return l && typeof l === 'object' && cut(l.to, 40) ? { to: cut(l.to, 40), d: isDay(l.d) ? l.d : '', t: Number(l.t) || 0 } : null; };
  const lent = safe(id => !!loanOf(S.games[id]), false);
  const LOGMAX = 120, LOGSIZE = 24000, TOMB = 90 * 864e5;
  const okRec = r => !!r && typeof r === 'object' && typeof r.i === 'string' && (r.x || (isDay(r.d) && Array.isArray(r.w) && Array.isArray(r.p)));
  const rawLog = g => Array.isArray(g && g.tvp) ? g.tvp.filter(okRec) : [];
  // Ordine e tagli dipendono solo dal contenuto, mai dall'ordine d'arrivo: due telefoni con le stesse voci scrivono lo stesso documento.
  function tidyLog(a) {
    const byT = (p, q) => (Number(p.t) || 0) - (Number(q.t) || 0) || (p.i < q.i ? -1 : p.i > q.i ? 1 : 0);
    const dead = a.filter(r => r.x && now() - (Number(r.t) || 0) < TOMB).sort(byT).slice(-LOGMAX), all = a.filter(r => !r.x).sort((p, q) => (p.d < q.d ? -1 : p.d > q.d ? 1 : 0) || byT(p, q)).slice(-LOGMAX);
    let k = all.length, size = 0; while (k > 0 && (size += JSON.stringify(all[k - 1]).length) <= LOGSIZE) k--; // il documento viaggia intero a ogni modifica: i dettagli più vecchi escono, le date restano
    return all.slice(k).concat(dead);
  }
  const playsOf = g => X.plays ? X.plays(g) : Array.isArray(g && g.plays) ? g.plays.slice().sort() : [];
  // Il registro delle date comanda: se per un giorno ci sono meno partite che dettagli, i dettagli in più (i più recenti) non valgono.
  function splitLog(g) {
    const left = new Map(), ps = playsOf(g), ok = [], extra = []; for (const d of ps) left.set(d, (left.get(d) || 0) + 1);
    const old = Number(g && g.playsX) > 0 && ps.length ? ps[0] : ''; // partite più vecchie, uscite dal registro delle date e rimaste solo nel conto
    for (const r of rawLog(g).filter(r => !r.x).sort((a, b) => (a.t || 0) - (b.t || 0))) { const n = left.get(r.d) || 0; if (n > 0) { left.set(r.d, n - 1); ok.push(r); } else if (old && r.d < old) ok.push(r); else extra.push(r); }
    return { ok: ok.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0) || (b.t || 0) - (a.t || 0)), extra };
  }
  const tOf = x => x && typeof x === 'object' ? Number(x.t) || 0 : -1, root = i => i.split('~')[0];
  function union(a, b) {
    const m = new Map(); for (const x of rawLog(a).concat(rawLog(b))) { const o = m.get(x.i); if (!o || (x.x && !o.x) || (x.x && o.x && tOf(x) > tOf(o))) m.set(x.i, x); }
    return tidyLog([...m.values()]);
  }
  // una partita con i punti ha sempre la sua data nel registro: due cancellazioni o due telefoni appena collegati possono contarne una in meno
  function fixPlays(g) {
    if (!Array.isArray(g.tvp) || (Array.isArray(g.plays) && g.plays.length >= 500)) return;
    const miss = splitLog(g).extra.map(r => r.d); if (miss.length) g.plays = (Array.isArray(g.plays) ? g.plays : []).concat(miss).sort();
  }
  // La stessa partita già presente nelle due copie ma non nella base (risposta persa, fusioni incrociate) verrebbe contata due volte
  function unghost(out, r, l, base) {
    if (out.pl || !base || !Array.isArray(out.plays)) return; // con un codice per partita (app.js) il doppione non può nascere
    const mine = new Set(rawLog(l).filter(x => !x.x).map(x => x.i)), both = new Map(); for (const x of rawLog(r)) if (!x.x && mine.has(x.i)) both.set(x.d, (both.get(x.d) || 0) + 1);
    const B = Array.isArray(base.plays) ? base.plays : [], ps = out.plays.slice();
    for (const [d, n] of both) for (let k = n - B.filter(v => v === d).length; k > 0; k--) { const i = ps.indexOf(d); if (i >= 0) ps.splice(i, 1); }
    if (ps.length) out.plays = ps; else delete out.plays;
  }
  function mergeGame(out, r, l, base) {
    const a = r && r.tvl, b = l && l.tvl, w = tOf(a) === tOf(b) ? (JSON.stringify(a || 0) > JSON.stringify(b || 0) ? a : b) : tOf(a) > tOf(b) ? a : b;
    if (w && typeof w === 'object') out.tvl = w; else delete out.tvl;
    const log = union(r, l); if (log.length) out.tvp = log; else delete out.tvp;
    unghost(out, r, l, base); fixPlays(out); return out;
  }
  const merge0 = window.mergeDoc;
  if (typeof merge0 === 'function') window.mergeDoc = function (kind, remote, local, base) {
    const out = merge0(kind, remote, local, base);
    if (kind === 'games' && out && out !== local && out !== remote) try { mergeGame(out, remote, local, base && typeof base === 'object' ? base : null); } catch (e) {}
    return out;
  };
  // Prestiti e dettagli non spariscono mai da soli: chi li toglie lascia un segno. Se un documento più nuovo non li ha, li ha persi un telefono
  // con la versione di prima (la sua fusione non li conosce) o un Annulla che ha rimesso una copia vecchia: qui tornano al loro posto.
  // Una scrittura parte solo se manca davvero qualcosa, quindi due telefoni non si rincorrono.
  function heal(doc, old) {
    let ch = false; if (tOf(old.tvl) > tOf(doc.tvl)) { doc.tvl = old.tvl; ch = true; }
    const have = new Map(rawLog(doc).map(r => [r.i, r])), ids = a => a.filter(r => !r.x).map(r => r.i).sort().join();
    if (rawLog(old).some(r => { const o = have.get(r.i); return o ? r.x && !o.x : !r.x; })) { const log = union(old, doc); if (ids(log) !== ids(rawLog(doc))) { doc.tvp = log; fixPlays(doc); ch = true; } }
    return ch;
  }
  const known = new Map(), learn = () => { known.clear(); for (const id in S.games) { const g = S.games[id]; if (g && (g.tvl || g.tvp)) known.set(id, { tvl: g.tvl, tvp: g.tvp }); } };
  learn();
  const save0 = window.save, snap0 = window.applySnap;
  if (typeof save0 === 'function') window.save = function (kind, id) {
    if (kind === 'games') try {
      const g = S.games[id], old = known.get(String(id));
      if (g && old) {
        // Annulla ha rimesso una partita già segnata come tolta: il segno vince sempre, quindi rientra con un codice nuovo
        const dead = new Set(rawLog(old).filter(r => r.x).map(r => r.i)); if (rawLog(g).some(r => !r.x && dead.has(r.i))) g.tvp = rawLog(g).map(r => !r.x && dead.has(r.i) ? Object.assign({}, r, { i: root(r.i) + '~' + newId() }) : r);
        heal(g, old);
      }
      if (g && (g.tvl || g.tvp)) known.set(String(id), { tvl: g.tvl, tvp: g.tvp }); else known.delete(String(id));
    } catch (e) { console.error('tavolo', e); }
    return save0.apply(this, arguments);
  };
  if (typeof snap0 === 'function') window.applySnap = function (kind) {
    const was = S.games, r = snap0.apply(this, arguments); if (kind !== 'games' || S.games === was) return r;
    try { // un gioco tolto del tutto e poi riaggiunto riparte da capo (rh solo '0'): lì non si rimette niente
      const fix = []; for (const id in S.games) { const g = S.games[id], o = was[id]; if (o && g !== o && (o.tvl || o.tvp) && (!dirty.games[id] || (cloud.heal && cloud.heal.has(id))) && Array.isArray(g.rh) && g.rh.some(v => v !== '0') && heal(g, o)) fix.push(id); }
      learn(); for (const id of fix) save('games', id); if (fix.length) render(true);
    } catch (e) { console.error('tavolo', e); }
    return r;
  };
  HOOKS.keep.push(safe((kind, d) => kind === 'games' && !!loanOf(d), false));
  // una data tolta dal registro si porta via i suoi dettagli
  HOOKS.patch.push(safe((kind, prev, cur, patch) => {
    if (kind !== 'games' || !('plays' in patch) || !Array.isArray(cur.tvp)) return;
    const bad = new Set(splitLog(cur).extra.map(r => r.i)); if (!bad.size) return;
    cur.tvp = tidyLog(rawLog(cur).map(r => bad.has(r.i) ? { i: r.i, x: 1, t: now() } : r));
  }));
  const gbase = g => ({ name: g.name, year: g.year || null });
  function addRec(g, rec) {
    const cur = S.games[g.id] || {}, plays = playsOf(cur).concat(rec.d).sort(); let px = Number(cur.playsX) || 0;
    while (plays.length > 500) { plays.shift(); px++; }
    fxMark('plays:' + g.id, { d: rec.d }, 700);
    setItem('games', g.id, gbase(g), { plays, playsX: px || null, tvp: tidyLog(rawLog(cur).concat(rec)) });
    return !!S.games[g.id];
  }
  function delRec(g, i) {
    const cur = S.games[g.id]; if (!cur) return null;
    const rec = rawLog(cur).find(r => r.i === i && !r.x); if (!rec) return null;
    const plays = playsOf(cur), k = plays.lastIndexOf(rec.d); if (k >= 0) plays.splice(k, 1);
    setItem('games', g.id, gbase(g), { plays, tvp: tidyLog(rawLog(cur).map(r => r.i === i ? { i, x: 1, t: now() } : r)) });
    return rec;
  }
  function setLoan(g, l) { const t = Math.max(now(), tOf((S.games[g.id] || {}).tvl) + 1); /* sempre dopo il segno che sostituisce, anche se l'altro telefono ha l'orologio avanti */ fxMark('tvl:' + g.id, { on: !!l }, 600); fxBuzz(l ? 10 : [8, 40, 14]); setItem('games', g.id, gbase(g), { tvl: l ? { to: cut(l.to, 40), d: l.d, t } : { t } }); }
  function giveBack(g) {
    const was = loanOf(S.games[g.id]); if (!was) return;
    setLoan(g, null); redraw();
    toast(cut(g.name, 60) + ' è tornato a casa', () => { setLoan(g, was); redraw(); });
  }
  const since = l => l.d ? 'dal ' + fmtDate(l.d) + (days(l.d, today()) > 0 ? ' · ' + pl(days(l.d, today()), 'giorno', 'giorni') : '') : '';

  // ---------- partita ----------
  const COL = [['Rosso', '#C8372A', '#fff'], ['Blu', '#2B62C9', '#fff'], ['Verde', '#23793F', '#fff'], ['Giallo', '#F2C230', '#1B1B1B'], ['Viola', '#7443C4', '#fff'], ['Arancione', '#EC8A2E', '#1B1B1B'], ['Turchese', '#0F7278', '#fff'], ['Rosa', '#B83A78', '#fff']];
  const colOf = c => COL[Number.isInteger(c) && c >= 0 && c < 8 ? c : 0], paintC = c => '--pc:' + colOf(c)[1] + ';--pi:' + colOf(c)[2];
  const MAXP = 8, LIM = 99999;
  function okGame(g) { return g && typeof g === 'object' && g.id != null && typeof g.name === 'string' && g.name ? { id: g.id, name: g.name.slice(0, 160), year: Number(g.year) || null } : null; }
  function okMatch(m) {
    if (!m || typeof m !== 'object' || !Array.isArray(m.pl) || m.pl.length < 2 || m.pl.length > MAXP || !m.pl.every(p => p && typeof p.n === 'string' && p.n)) return null;
    const n = m.pl.length, ix = v => Number.isInteger(v) && v >= 0 && v < n ? v : 0, r = v => Number.isInteger(v) && v > 0 ? v : 1;
    return { v: 1, id: String(m.id || newId()), g: okGame(m.g), lo: !!m.lo, pl: m.pl.map(p => ({ n: p.n.slice(0, 24), c: Number.isInteger(p.c) ? p.c : 0 })), first: ix(m.first), turn: ix(m.turn), r: r(m.r),
      log: (Array.isArray(m.log) ? m.log : []).filter(e => e && (e.k === 't' ? Number.isInteger(e.a) : Number.isInteger(e.p) && e.p >= 0 && e.p < n && Number.isInteger(e.d) && Number.isInteger(e.r))),
      end: Number(m.end) || 0, tb: Number.isInteger(m.tb) && m.tb >= 0 && m.tb < n ? m.tb : null };
  }
  let M = okMatch(get('partita'));
  const liveRec = m => m && m.g ? rawLog(S.games[m.g.id]).find(r => !r.x && root(r.i) === m.id) || null : null, isReg = m => !!liveRec(m);
  const saveM = () => { if (M) put('partita', M); else drop('partita'); };
  const totals = m => { const t = m.pl.map(() => 0); for (const e of m.log) if (e.k !== 't') t[e.p] += e.d; return t; };
  // classifica: [{ i, s, pos }], pari merito compresi; lo spareggio scelto a mano (tb) mette quel giocatore da solo in testa
  function ranking(m) {
    const t = totals(m), a = t.map((s, i) => ({ i, s })), dir = m.lo ? 1 : -1; let tb = m.end ? m.tb : null;
    const best = m.lo ? Math.min(...t) : Math.max(...t); if (tb != null && t[tb] !== best) tb = null;
    a.sort((p, q) => dir * (p.s - q.s) || (p.i === tb ? -1 : q.i === tb ? 1 : 0) || p.i - q.i);
    a.forEach((x, k) => { x.pos = k && a[k - 1].s === x.s && a[k - 1].i !== tb ? a[k - 1].pos : k + 1; });
    return a;
  }
  const names = () => { const a = get('nomi'); return Array.isArray(a) ? a.filter(x => x && typeof x.n === 'string' && x.n).map(x => ({ n: x.n.slice(0, 24), c: Number.isInteger(x.c) ? x.c : 0, u: Number(x.u) || 0 })) : []; };
  function remember(pls) {
    const t = now(), all = names().filter(x => !pls.some(p => norm(p.n) === norm(x.n)));
    put('nomi', pls.filter(p => !/^Giocatore \d$/.test(p.n)).map(p => ({ n: p.n, c: p.c, u: t })).concat(all.sort((a, b) => b.u - a.u)).slice(0, 24));
  }
  // preparazione: resta in memoria finché l'app è aperta; all'apertura propone chi ha giocato l'ultima volta
  const U = { set: null, idle: 0, sel: -1, order: null, party: false, val: '', reelT: 0, reel: null, dice: null, by: false };
  function setup() {
    if (U.set) return U.set;
    const all = names(), t = all.length ? Math.max(...all.map(x => x.u)) : 0, last = all.filter(x => x.u === t).slice(0, MAXP).map(x => ({ n: x.n, c: x.c }));
    while (last.length < 2) last.push({ n: '', c: freeCol(last) });
    return (U.set = { pl: last, lo: false, first: 0, g: null, msg: '' });
  }
  function freeCol(a) { for (let c = 0; c < 8; c++) if (!a.some(p => p.c === c)) return c; return 0; }
  const nameAt = (p, i) => cut(p.n, 24) || 'Giocatore ' + (i + 1);
  function cleanPlayers(st) {
    const pls = st.pl.map((p, i) => ({ n: nameAt(p, i), c: p.c })), seen = new Set();
    for (const p of pls) { const k = p.n.toLowerCase(); if (seen.has(k)) { st.msg = 'Ci sono due giocatori che si chiamano ' + p.n + ': cambia un nome.'; return null; } seen.add(k); }
    st.msg = ''; return pls;
  }
  function begin(g) {
    const st = setup(), pls = cleanPlayers(st); if (!pls) { redraw(); return; }
    remember(pls);
    M = okMatch({ pl: pls, lo: st.lo, g, first: Math.min(st.first, pls.length - 1), turn: Math.min(st.first, pls.length - 1), r: 1, log: [] });
    U.sel = -1; U.order = null; U.set = null; saveM(); fxBuzz(12); fxMark('tv-start', {}, 700); redraw(); top0();
  }
  function again() { // rivincita: stessi giocatori, inizia il successivo
    const m = M, f = (m.first + 1) % m.pl.length; M = okMatch({ pl: m.pl, lo: m.lo, g: m.g, first: f, turn: f, r: 1, log: [] });
    U.sel = -1; U.order = null; saveM(); fxMark('tv-start', {}, 700); redraw(); top0();
  }
  function quit(msg) {
    const old = M; U.set = { pl: old.pl.map(p => ({ n: p.n, c: p.c })), lo: old.lo, first: 0, g: old.g, msg: '' }; M = null; saveM(); U.order = null; redraw(); top0();
    if (msg) toast(msg, () => { M = old; saveM(); redraw(); if (!sheet) render(true); });
  }
  const GROUP = 1400;
  function add(i, d) {
    if (!M || M.end || !d) return;
    const t = totals(M)[i]; d = Math.max(-LIM - t, Math.min(LIM - t, Math.round(d))); if (!d) return;
    const L = M.log, e = L[L.length - 1];
    if (e && e.k !== 't' && e.p === i && e.r === M.r && Math.abs(now() - (e.t || 0)) < GROUP) { e.d += d; e.t = now(); if (!e.d) L.pop(); } else L.push({ p: i, d, r: M.r, t: now() });
    saveM(); fxBuzz(6); fxMark('tv-s' + i, { on: d > 0 }, 360); U.sel = i;
    settle(); redraw();
  }
  // punti scritti a mano: solo numeri interi. "2,5" non deve mai diventare 25
  function give(i, dir) {
    const f = $('tv-val'), s = f.value.replace(/[\u2212\u2013]/g, '-').replace(/\s/g, ''); if (!s) { f.focus(); return; }
    if (!/^[+-]?\d+$/.test(s)) { U.err = 'Scrivi un numero intero, senza virgola.'; U.val = f.value; redraw(); return; }
    const v = Number(s); U.val = U.err = ''; f.value = ''; f.blur(); if (v) add(i, dir < 0 ? -Math.abs(v) : v); else redraw();
  }
  // La classifica si riordina quando le dita si fermano: finché si tocca, i pulsanti restano dove sono
  function settle() {
    clearTimeout(U.idle);
    U.idle = setTimeout(function go() {
      if (!here() || sheet.tool !== 'punti') { U.order = null; return; }
      if (typing()) { U.idle = setTimeout(go, 500); return; }
      U.order = null; flip(redraw);
    }, GROUP);
  }
  function flip(fn) {
    const body = $('sheet-body'), rd = () => new Map([...body.querySelectorAll('[data-pl]')].map(el => [el.dataset.pl, el.getBoundingClientRect().top]));
    const a = rd(); fn(); if (calm()) return;
    for (const el of body.querySelectorAll('[data-pl]')) {
      const y = a.get(el.dataset.pl); if (y == null || !el.animate) continue; const dy = y - el.getBoundingClientRect().top; if (Math.abs(dy) < 2) continue;
      if (dy > 0) { el.style.zIndex = 2; }
      const an = fxPlay(el, [{ transform: 'translateY(' + dy + 'px)' }, { transform: dy > 0 ? 'translateY(' + dy * .4 + 'px) scale(1.035)' : 'translateY(' + dy * .4 + 'px) scale(.985)', offset: .4 }, { transform: 'none' }], 460, '--e-out');
      if (an) an.onfinish = an.oncancel = () => el.style.removeProperty('z-index');
    }
  }
  function pass(round) {
    if (!M || M.end) return;
    M.log.push({ k: 't', a: M.turn, r: M.r });
    const nx = round ? M.first : (M.turn + 1) % M.pl.length; if (round || nx === M.first) { M.r++; fxMark('tv-round', {}, 420); }
    M.turn = nx; saveM(); fxBuzz(8); fxMark('tv-turn', {}, 420);
    if (C.run || C.over) startClock(true);
    clearTimeout(U.idle); U.order = null; flip(redraw);
  }
  function undo() {
    const e = M && M.log.pop(); if (!e) return;
    if (e.k === 't') { M.turn = Math.min(e.a, M.pl.length - 1); M.r = Number(e.r) || 1; fxMark('tv-turn', {}, 420); } else fxMark('tv-s' + e.p, { on: false }, 360);
    saveM(); fxBuzz(8); clearTimeout(U.idle); U.order = null; flip(redraw);
  }
  function finish() { clearTimeout(U.idle); U.order = null; M.end = now(); M.tb = null; saveM(); if (C.run) stopClock(); fxMark('tv-pod', {}, 2600); U.party = true; redraw(); top0(); }
  function winners(m) { return ranking(m).filter(x => x.pos === 1).map(x => m.pl[x.i].n); }
  function register() {
    const m = M; if (!m || !m.end || !m.g || isReg(m)) return;
    const end = iso(new Date(m.end)), d = end > today() ? today() : end, i = rawLog(S.games[m.g.id]).some(r => r.i === m.id) ? m.id + '~' + newId() : m.id, g = m.g, rk = ranking(m);
    const rec = { i, d, w: winners(m), p: rk.map(x => ({ n: m.pl[x.i].n, s: x.s })), r: m.r, t: now() }; if (m.lo) rec.lo = true;
    if (!addRec(g, rec)) return;
    fxBuzz([10, 40, 18]); redraw();
    toast(cut(g.name, 60) + ': partita ' + (d === today() ? 'di oggi' : 'del ' + fmtDate(d)) + ' registrata', () => { delRec(g, i); redraw(); });
  }

  // ---------- pezzi comuni ----------
  const initial = n => ((n.match(/[\p{L}\p{N}]/u) || [...n])[0] || '?').toUpperCase();
  const face = (p, i, cls) => h('span', { class: 'tv-face ' + (cls || ''), style: paintC(p.c), 'aria-hidden': 'true' }, initial(nameAt(p, i)));
  // giocatori da preparare: colore, nome, togli; nomi già usati come chip
  function playersForm(st) {
    const box = h('div', { class: 'tv-pf' });
    st.pl.forEach((p, i) => box.append(h('div', { class: 'tv-prow' },
      h('button', { class: 'tv-face tv-col', type: 'button', style: paintC(p.c), 'data-k': 'tv-c' + i, 'aria-label': 'Colore di ' + nameAt(p, i) + ': ' + colOf(p.c)[0] + '. Tocca per cambiare', onclick: () => { let c = p.c; for (let k = 0; k < 8; k++) { c = (c + 1) % 8; if (!st.pl.some((q, j) => j !== i && q.c === c)) break; } p.c = c; fxBuzz(6); fxMark('tv-c' + i, {}, 300); redraw(); } }, initial(nameAt(p, i))),
      h('input', { class: 'field', id: 'tv-n' + i, value: p.n, maxlength: 24, placeholder: 'Giocatore ' + (i + 1), autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'next', 'aria-label': 'Nome del giocatore ' + (i + 1), oninput: e => { p.n = e.target.value; const b = box.querySelector('[data-k="tv-c' + i + '"]'); if (b) b.textContent = initial(nameAt(p, i)); }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); const n = $('tv-n' + (i + 1)); if (n) n.focus(); else e.target.blur(); } } }),
      h('button', { class: 'x tv-del', type: 'button', 'data-k': 'tv-d' + i, disabled: st.pl.length <= 2, 'aria-label': 'Togli ' + nameAt(p, i), onclick: () => { st.pl.splice(i, 1); if (i === st.first) { st.first = 0; st.drawn = false; } else if (i < st.first) st.first--; redraw(); } }, '\u00d7'))));
    for (const el of box.querySelectorAll('.tv-col')) fx(el, el.dataset.k, 'tv-pop');
    const sug = names().filter(x => !st.pl.some(p => norm(p.n) === norm(x.n))).slice(0, 8), hole = st.pl.findIndex(p => !cut(p.n, 24));
    const addP = x => { const c = x && !st.pl.some(p => p.c === x.c) ? x.c : freeCol(st.pl); if (x && hole >= 0) Object.assign(st.pl[hole], { n: x.n, c: st.pl.some((p, j) => j !== hole && p.c === x.c) ? st.pl[hole].c : x.c }); else if (st.pl.length < MAXP) st.pl.push({ n: x ? x.n : '', c }); redraw(); return st.pl.length - 1; };
    if (sug.length && (hole >= 0 || st.pl.length < MAXP)) box.append(h('div', { class: 'chips tv-wrap', role: 'group', 'aria-label': 'Nomi già usati' }, sug.map(x => h('button', { class: 'chip', type: 'button', onclick: () => addP(x) }, '+ ' + x.n))));
    if (st.pl.length < MAXP) box.append(h('button', { class: 'btn ghost', type: 'button', 'data-k': 'tv-add', onclick: () => { const k = addP(null), i = $('tv-n' + k); if (i) i.focus(); } }, 'Aggiungi giocatore'));
    if (st.msg) box.append(h('p', { class: 'note tv-warn', role: 'alert' }, st.msg));
    return box;
  }
  function gamePick(cur, set) {
    const own = Object.values(S.games).filter(g => g.own).sort((a, b) => a.name.localeCompare(b.name, 'it')); if (cur && !own.some(g => String(g.id) === String(cur.id))) own.unshift(cur);
    if (!own.length) return h('p', { class: 'note' }, 'Aggiungi un gioco alla collezione per registrare la partita.');
    return h('label', { class: 'lab' }, 'Gioco', h('select', { class: 'field', id: 'tv-game', onchange: e => { const g = own.find(x => String(x.id) === e.target.value); e.target.blur(); set(g ? okGame(g) : null); redraw(); } },
      h('option', { value: '' }, 'Scegli il gioco'), own.map(g => h('option', { value: String(g.id), selected: !!cur && String(g.id) === String(cur.id) }, cut(g.name, 80)))));
  }

  // ---------- 1. segnapunti ----------
  // si entra o si esce a partita iniziata: i punti di chi resta e gli annullamenti non cambiano
  function editPlayers(body) {
    const st = sheet.tvEd, done = () => { sheet.tvEd = null; redraw(); top0(); };
    body.append(h('h2', { class: 'sec' }, 'Giocatori', h('span', { class: 'num' }, st.pl.length)), playersForm(st), h('p', { class: 'note' }, 'Chi entra parte da zero, chi esce lascia i suoi punti.'),
      h('div', { class: 'row tv-even' }, h('button', { class: 'btn', 'data-k': 'tv-edok', onclick: () => {
        const pls = cleanPlayers(st); if (!pls) { redraw(); return; }
        const old = M, n = old.pl.length, to = old.pl.map((_, i) => st.pl.findIndex(p => p.o === i)), next = i => { for (let k = 0; k < n; k++) if (to[(i + k) % n] >= 0) return to[(i + k) % n]; return 0; };
        remember(pls); M = okMatch(Object.assign({}, old, { pl: pls, first: next(old.first), turn: next(old.turn), log: old.log.map(e => Object.assign({}, e, e.k === 't' ? { a: to[e.a] } : { p: to[e.p] })).filter(e => (e.k === 't' ? e.a : e.p) >= 0) }));
        saveM(); U.sel = -1; U.order = U.shown = null; done(); if (to.some(x => x < 0)) toast('Giocatori aggiornati', () => { M = old; saveM(); U.order = U.shown = null; redraw(); });
      } }, 'Fatto'), h('button', { class: 'btn ghost', onclick: done }, 'Lascia com\'era')));
  }

  function toolScore(body) {
    if (M && M.end) return podium(body);
    if (!M) return prepare(body);
    if (sheet.tvEd) return editPlayers(body);
    const m = M, rk = ranking(m), by = new Map(rk.map(x => [x.i, x])), L = m.log, last = L[L.length - 1], some = L.some(e => e.k !== 't');
    const hot = last && last.k !== 't' && Math.abs(now() - (last.t || 0)) < GROUP ? last : null;
    if (!hot) U.order = null; else if (!U.order || U.order.length !== m.pl.length) U.order = U.shown && U.shown.length === m.pl.length ? U.shown : rk.map(x => x.i);
    const order = U.order || rk.map(x => x.i); U.shown = order.slice();
    if (hot) settle();
    if (sheet.g && m.g && String(sheet.g.id) !== String(m.g.id)) body.append(h('div', { class: 'tv-banner' }, h('span', {}, 'C\'è una partita in corso a ' + m.g.name + '.'), h('button', { class: 'btn ghost small', onclick: () => { const g = okGame(sheet.g); quit('Partita a ' + cut(m.g.name, 50) + ' chiusa'); U.set.g = g; redraw(); } }, 'Nuova partita')));
    const T = m.pl[m.turn];
    body.append(h('div', { class: 'tv-turn', style: paintC(T.c) },
      h('div', { class: 'tv-turn-t' }, h('span', { class: 'note num' }, (m.g ? cut(m.g.name, 60) + ' · ' : '') + (m.lo ? 'vince chi ne fa meno' : 'vince chi ne fa di più')),
        h('div', { class: 'tv-now' }, fx(h('span', { class: 'pill hot num tv-in' }, 'Round ' + m.r), 'tv-round', 'fx-roll'), fx(h('b', { class: 'tv-in' }, 'Tocca ' + aA(T.n)), 'tv-turn', 'fx-roll'))),
      h('div', { class: 'row tv-even' }, h('button', { class: 'btn', 'data-k': 'tv-pass', onclick: () => pass(false) }, 'Passa il turno'), h('button', { class: 'btn ghost', 'data-k': 'tv-round', onclick: () => pass(true) }, 'Chiudi il round'))));
    const list = h('div', { class: 'tv-pls', role: 'list', 'aria-label': 'Classifica' });
    for (const i of order) {
      const p = m.pl[i], x = by.get(i), open = U.sel === i, lead = some && x.pos === 1 && rk[rk.length - 1].s !== x.s, bump = (n, l) => h('button', { class: 'tv-b', 'data-k': 'tv-b' + i + n, 'aria-label': l + ' ' + p.n + ', ora ' + x.s, onclick: () => add(i, n) }, n > 0 ? '+' : '\u2212');
      list.append(h('div', { class: 'tv-pl' + (i === m.turn ? ' on' : '') + (lead ? ' lead' : ''), 'data-pl': i, style: paintC(p.c), role: 'listitem' },
        h('div', { class: 'tv-pl-r' },
          h('button', { class: 'tv-pl-m', 'data-k': 'tv-p' + i, 'aria-expanded': open ? 'true' : 'false', 'aria-label': p.n + ', ' + pl(x.s, 'punto', 'punti') + (some ? ', posizione ' + x.pos : '') + '. Valori rapidi', onclick: () => { U.sel = open ? -1 : i; U.val = U.err = ''; redraw(); } },
            h('span', { class: 'tv-pw' }, face(p, i), lead ? icon(CROWN, 'tv-crown') : null), h('span', { class: 'tv-nm' }, h('span', {}, p.n), h('small', { class: 'num' }, (some ? x.pos + '° posto' : 'pronto') + (i === m.turn ? ' · di turno' : ''))),
            h('span', { class: 'tv-sc num' + (pt(x.s).length > 5 ? ' lg' : '') }, fx(h('b', {}, pt(x.s)), 'tv-s' + i, 'tv-bump', 'tv-bump'), hot && hot.p === i ? h('i', { class: 'num' + (hot.d < 0 ? ' neg' : '') }, sg(hot.d)) : null)),
          bump(-1, 'Togli 1 punto a'), bump(1, 'Aggiungi 1 punto a')),
        open ? h('div', { class: 'tv-q' }, h('div', { class: 'tv-qr' }, [-10, -5, 5, 10, 20, 50].map(n => h('button', { class: 'chip num', 'data-k': 'tv-q' + n, 'aria-label': (n > 0 ? 'Aggiungi ' + n : 'Togli ' + -n) + ' punti a ' + p.n, onclick: () => add(i, n) }, sg(n)))),
          h('form', { class: 'bar', onsubmit: e => { e.preventDefault(); give(i, 1); } },
            h('input', { class: 'field num', id: 'tv-val', type: 'text', inputmode: 'numeric', maxlength: 6, autocomplete: 'off', enterkeyhint: 'done', placeholder: 'Altri punti', 'aria-label': 'Punti da dare a ' + p.n, value: U.val, oninput: e => { U.val = e.target.value; } }),
            h('button', { class: 'btn ghost', type: 'button', 'data-k': 'tv-minus', 'aria-label': 'Togli i punti scritti', onclick: () => give(i, -1) }, 'Togli'),
            h('button', { class: 'btn', type: 'submit', 'data-k': 'tv-plus' }, 'Dai')), U.err ? h('p', { class: 'note tv-warn', role: 'alert' }, U.err) : null) : null));
    }
    body.append(list);
    const what = !last ? '' : last.k === 't' ? 'il cambio di turno' : sg(last.d) + ' ' + aA(m.pl[last.p].n.length > 14 ? m.pl[last.p].n.slice(0, 13).trim() + '\u2026' : m.pl[last.p].n);
    body.append(h('div', { class: 'row tv-even' }, h('button', { class: 'btn ghost', 'data-k': 'tv-undo', disabled: !last, onclick: undo }, last ? 'Annulla ' + what : 'Annulla'), h('button', { class: 'btn ghost', 'data-k': 'tv-end', onclick: finish }, 'Fine partita')));
    if (m.r > 1 && some) body.append(roundTable(m));
    body.append(h('div', { class: 'row tv-even' }, h('button', { class: 'btn ghost small', 'data-k': 'tv-edit', onclick: () => { clearTimeout(U.idle); sheet.tvEd = { pl: m.pl.map((p, o) => ({ n: p.n, c: p.c, o })), first: 0, msg: '' }; redraw(); top0(); } }, 'Cambia giocatori'), h('button', { class: 'btn ghost small danger', 'data-k': 'tv-quit', onclick: () => quit('Partita chiusa senza registrarla') }, 'Abbandona')));
    if (fxLive('tv-start')) [...list.children].forEach((el, k) => fxPlay(el, [{ opacity: 0, transform: 'translateY(18px) scale(.96)' }, { opacity: 1, transform: 'none' }], 380, '--e-out', k * 50));
  }
  function roundTable(m) {
    const g = new Map(); for (const e of m.log) if (e.k !== 't') { const r = g.get(e.r) || g.set(e.r, m.pl.map(() => 0)).get(e.r); r[e.p] += e.d; }
    return h('details', { class: 'season tv-rt' }, h('summary', {}, h('span', {}, 'Punti per round'), h('em', { class: 'num' }, pl(m.r, 'round', 'round'))),
      h('div', { class: 'tv-scroll', tabindex: '0', role: 'region', 'aria-label': 'Punti per round' }, h('table', { class: 'num' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'tv-sr' }, 'Round')), m.pl.map((p, i) => h('th', { scope: 'col' }, face(p, i, 'xs'), h('span', { class: 'tv-sr' }, p.n))))),
        h('tbody', {}, [...g].sort((a, b) => a[0] - b[0]).map(([r, v]) => h('tr', {}, h('th', { scope: 'row' }, r), v.map(s => h('td', {}, s ? sg(s) : '·'))))))));
  }
  function prepare(body) {
    const st = setup(); if (sheet.g && !sheet.gUsed) { st.g = okGame(sheet.g); sheet.gUsed = true; }
    body.append(h('h2', { class: 'sec' }, 'Chi gioca', h('span', { class: 'num' }, st.pl.length)), playersForm(st), gamePick(st.g, g => { st.g = g; }),
      h('h2', { class: 'sec' }, 'Chi vince'), h('div', { class: 'tv-two', role: 'group', 'aria-label': 'Chi vince' }, [[false, 'Chi fa più punti'], [true, 'Chi ne fa meno']].map(([v, l]) => h('button', { class: 'chip', type: 'button', 'data-k': 'tv-lo' + v, 'aria-pressed': st.lo === v ? 'true' : 'false', onclick: () => { st.lo = v; redraw(); } }, l))),
      h('button', { class: 'btn tv-go', 'data-k': 'tv-go', onclick: () => begin(st.g) }, 'Inizia la partita'),
      h('p', { class: 'note' }, st.drawn && st.pl[st.first] ? 'Comincia ' + nameAt(st.pl[st.first], st.first) + '.' : 'La partita resta salvata anche se chiudi l\'app.'));
  }
  function podium(body) {
    const m = M, reg = isReg(m), rk = ranking(m), w = rk.filter(x => x.pos === 1), top = rk.slice(0, 3), rest = rk.slice(3), live = fxLive('tv-pod'), at = live ? pnow() - live.t0 : 1e9;
    const col = x => h('div', { class: 'tv-pc p' + x.pos, style: paintC(m.pl[x.i].c) }, h('div', { class: 'tv-pp' }, x.pos === 1 ? h('span', { class: 'tv-rays', 'aria-hidden': 'true' }) : null, face(m.pl[x.i], x.i, 'xl'), x.pos === 1 ? icon(CROWN, 'tv-crown') : null), h('b', {}, m.pl[x.i].n), h('span', { class: 'num' }, pl(pt(x.s), 'punto', 'punti').replace(/^1 punti$/, '1 punto')), h('div', { class: 'tv-step num', 'aria-hidden': 'true' }, h('i', {}, x.pos)));
    const ord = top.length === 3 ? [top[1], top[0], top[2]] : top;
    const wn = w.map(x => m.pl[x.i].n), head = h('h3', { class: 'tv-win', role: 'status' }, w.length === 1 ? 'Vince ' + wn[0] + '!' : 'Pari merito: ' + wn.slice(0, -1).join(', ') + ' e ' + wn[wn.length - 1]);
    const pod = h('div', { class: 'tv-pod' }, ord.map(col)); body.append(head, pod);
    if (w.length > 1) body.append(h('div', { class: 'tv-tb' }, h('p', { class: 'note' }, 'Spareggio? Tocca chi ha vinto.'), h('div', { class: 'chips tv-wrap' }, w.map(x => h('button', { class: 'chip', disabled: !!reg, onclick: () => { m.tb = x.i; saveM(); fxMark('tv-pod', {}, 2600); U.party = true; redraw(); top0(); } }, m.pl[x.i].n)))));
    else if (m.tb != null && !reg && rk[1].s === rk[0].s) body.append(h('button', { class: 'btn ghost small tv-left', onclick: () => { m.tb = null; saveM(); redraw(); } }, 'Togli lo spareggio'));
    if (rest.length) body.append(h('ol', { class: 'tv-rest' }, rest.map(x => h('li', {}, h('b', { class: 'num' }, x.pos + '°'), face(m.pl[x.i], x.i, 'sm'), h('span', {}, m.pl[x.i].n), h('b', { class: 'num' }, pt(x.s))))));
    if (!reg && (!m.g || sheet.gEdit)) body.append(gamePick(m.g, g => { m.g = g; sheet.gEdit = false; saveM(); }));
    if (reg) body.append(h('p', { class: 'tv-banner ok' }, CHECK(), h('span', {}, 'Partita a ' + m.g.name + ' registrata.')));
    body.append(...[reg ? null : h('button', { class: 'btn', 'data-k': 'tv-reg', disabled: !m.g, onclick: register }, m.g ? 'Registra la partita a ' + cut(m.g.name, 60) : 'Registra la partita'),
      h('div', { class: 'row tv-even' }, h('button', { class: reg ? 'btn' : 'btn ghost', 'data-k': 'tv-again', onclick: again }, 'Rivincita'), h('button', { class: 'btn ghost', 'data-k': 'tv-new', onclick: () => quit(reg ? '' : 'Partita chiusa senza registrarla') }, 'Nuova partita')),
      reg ? h('button', { class: 'btn ghost', onclick: () => openSheet({ type: 'item', tab: 'giochi', id: m.g.id, name: m.g.name, year: m.g.year }) }, 'Apri la scheda del gioco') : h('div', { class: 'row' }, h('button', { class: 'btn ghost small', 'data-k': 'tv-back', onclick: () => { m.end = 0; m.tb = null; saveM(); redraw(); } }, 'Torna ai punti'),
      m.g && !sheet.gEdit ? h('button', { class: 'btn ghost small', 'data-k': 'tv-gedit', onclick: () => { sheet.gEdit = true; redraw(); const f = $('tv-game'); if (f) f.focus(); } }, 'Cambia gioco') : null)].filter(Boolean));
    if (m.r > 1 && m.log.some(e => e.k !== 't')) body.append(roundTable(m));
    // il podio sale dal terzo al primo posto; un ridisegno a metà riprende dal punto giusto
    if (at < 2400 && !calm()) {
      const run = (el, fr, ms, d, e) => { const a = el && fxPlay(el, fr, ms, e || '--e-out', d); if (a) a.currentTime = at; };
      [...pod.children].forEach((c, k) => { const pos = ord[k].pos, d = pos === 1 ? 900 : pos === 2 ? 500 : 120; run(c.querySelector('.tv-step'), [{ transform: 'scaleY(0)' }, { transform: 'none' }], 460, d, '--e-soft'); run(c.querySelector('.tv-face'), [{ opacity: 0, transform: 'translateY(-60px) scale(.5)' }, { opacity: 1, transform: 'none' }], 520, d + 260, '--e-soft'); for (const el of c.querySelectorAll('b,span.num')) run(el, [{ opacity: 0 }, { opacity: 1 }], 240, d + 420); run(c.querySelector('.tv-rays'), [{ opacity: 0 }, { opacity: .34 }], 500, d + 700); run(c.querySelector('.tv-crown'), [{ opacity: 0, transform: 'translate(-50%,-50px) rotate(-30deg)' }, { opacity: 1, transform: 'translate(-50%,0)' }], 520, d + 700, '--e-soft'); });
      run(head, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], 460, 1500, '--e-soft');
    }
    if (U.party) { U.party = false; setTimeout(() => { if (here() && M && M.end) { confetti(true); fxBuzz([14, 50, 14, 50, 40]); } }, calm() ? 0 : 1500); }
  }

  // ---------- 2. chi inizia ----------
  // L'area delle dita sta dentro #sheet ma fuori da #sheet-body: un ridisegno (arriva una modifica dall'altro telefono) non la tocca.
  const A = { el: null, f: new Map(), st: 'idle', t: 0, t2: 0 };
  const SAY = { idle: ['Un dito a testa', 'Appoggiatelo qui e tenetelo fermo'], one: ['Ne manca almeno uno', 'Servono due dita o più'], wait: ['Fermi così…', 'Scelgo chi comincia'], done: ['Comincia questo dito!', 'Alzate le dita per rifare'], many: ['Troppe dita per questo telefono', 'Sorteggiate dai nomi qui sotto'] };
  function arenaSay(k) { if (!A.el || A.k === k) return; A.k = k; const b = A.el.querySelector('.tv-ar-t'); b.replaceChildren(h('b', {}, SAY[k][0]), h('span', {}, SAY[k][1])); A.el.dataset.s = k; }
  function arenaOff() { if (!A.el) return; clearTimeout(A.t); clearTimeout(A.t2); A.el.remove(); A.el = null; A.f.clear(); A.many = false; A.st = 'idle'; A.k = ''; }
  function arenaClear() { clearTimeout(A.t); clearTimeout(A.t2); for (const c of A.f.values()) c.el.remove(); A.f.clear(); if (A.el) A.el.querySelectorAll('.tv-fing').forEach(e => e.remove()); A.st = 'idle'; arenaSay('idle'); }
  function arenaCount() {
    clearTimeout(A.t); if (A.st === 'done') return;
    const n = A.f.size; arenaSay(n === 0 ? A.many ? 'many' : 'idle' : n === 1 ? 'one' : 'wait'); if (n < 2) return;
    A.t = setTimeout(() => {
      const all = [...A.f.values()]; if (all.length < 2 || !A.el) return;
      A.st = 'done'; const w = all[ri(all.length)]; for (const c of all) c.el.classList.add(c === w ? 'win' : 'out');
      arenaSay('done'); fxBuzz([30, 40, 70]);
    }, 2200);
  }
  function arenaOn(top) {
    if (A.el) { A.el.style.top = top + 'px'; return; }
    const el = A.el = h('div', { class: 'tv-arena', style: 'top:' + top + 'px' }, h('div', { class: 'tv-ar-t', role: 'status' }), h('button', { class: 'btn ghost', type: 'button', 'data-k': 'tv-names', onclick: () => { U.by = true; arenaOff(); redraw(); } }, 'Sorteggia dai nomi'));
    const spot = e => { const r = el.getBoundingClientRect(); return 'translate(' + (e.clientX - r.left) + 'px,' + (e.clientY - r.top) + 'px)'; }, onBtn = e => e.target.closest && e.target.closest('button');
    el.addEventListener('pointerdown', e => {
      if (onBtn(e) || (e.pointerType === 'mouse' && e.button)) return; e.preventDefault();
      if (A.st === 'done') { if ([...A.f.values()].some(c => c.down)) return; arenaClear(); }
      if (A.f.has(e.pointerId) || A.f.size >= 10) return; A.many = false;
      let c = 0; const used = [...A.f.values()].map(x => x.c); while (used.includes(c)) c++;
      const n = h('span', { class: 'tv-fing', style: paintC(c % 8) + ';transform:' + spot(e), 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('b', {}));
      el.append(n); A.f.set(e.pointerId, { el: n, c, down: true, touch: e.pointerType === 'touch', at: e.timeStamp }); fxBuzz(8); try { el.setPointerCapture(e.pointerId); } catch (x) {} arenaCount();
    });
    el.addEventListener('pointermove', e => { const c = A.f.get(e.pointerId); if (c && c.down) c.el.style.transform = spot(e); });
    const up = e => {
      const c = A.f.get(e.pointerId); if (!c) return; c.down = false;
      if (A.st === 'done') { if (![...A.f.values()].some(x => x.down)) { clearTimeout(A.t2); A.t2 = setTimeout(arenaClear, 3200); } return; }
      A.f.delete(e.pointerId); c.el.remove(); arenaCount();
    };
    el.addEventListener('pointerup', up); el.addEventListener('lostpointercapture', up);
    // iPhone segue al massimo cinque dita: alla sesta le annulla tutte insieme
    el.addEventListener('pointercancel', e => { if (A.st !== 'done' && A.f.size >= 5) A.many = true; up(e); });
    // se un sollevamento si perde (avviso di sistema, gesto), quando non c'è più nessun dito sullo schermo si libera tutto
    for (const t of ['touchend', 'touchcancel']) el.addEventListener(t, e => { if (!e.touches.length) setTimeout(() => { if (A.el === el) for (const id of [...A.f.keys()]) if (A.f.get(id).down && A.f.get(id).touch && A.f.get(id).at < e.timeStamp) up({ pointerId: id }); }, 60); });
    // iPhone: niente lente d'ingrandimento, selezione o zoom mentre si tengono le dita ferme
    for (const t of ['touchstart', 'touchmove', 'gesturestart']) el.addEventListener(t, e => { if (!onBtn(e)) e.preventDefault(); }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());
    $('sheet').append(el); A.k = ''; arenaSay('idle');
  }
  function toolFirst(body, tabs) {
    if (!U.by) { const s = $('sheet').getBoundingClientRect(), r = tabs.getBoundingClientRect(); body.parentNode.scrollTop = 0; arenaOn(Math.round(r.bottom - s.top + 10)); return; }
    const live = M && !M.end, pls = live ? M.pl : setup().pl, R = U.reel && U.reel.n === pls.length ? U.reel : (U.reel = null), run = R && !calm() && pnow() - R.t0 < R.end, key = p => nameAt(p, pls.indexOf(p));
    body.append(h('h2', { class: 'sec' }, 'Sorteggio dai nomi'));
    if (!live && !R) body.append(playersForm(setup()));
    if (live || R) body.append(h('div', { class: 'tv-draw', 'data-k': 'tv-draw' }, pls.map((p, i) => h('div', { class: 'tv-dn' + (R && !run ? i === R.win ? ' win' : ' out' : ''), 'data-i': i, style: paintC(p.c) }, face(p, i), h('span', {}, key(p))))));
    const say = h('p', { class: 'tv-win', role: 'status' }, R && !run ? 'Comincia ' + key(pls[R.win]) + '!' : ''); if (live || R) body.append(say);
    body.append(h('button', { class: 'btn', 'data-k': 'tv-drawgo', disabled: !!run, onclick: () => { if (!live && !cleanPlayers(setup())) { redraw(); return; } if (!live) remember(cleanPlayers(setup())); reelGo(pls.length); redraw(); } }, R ? 'Sorteggia ancora' : 'Sorteggia'));
    if (R && !run) body.append(h('button', { class: 'btn ghost', onclick: () => { sheet.tool = 'punti'; U.reel = null; redraw(); } }, live ? 'Vai ai punti' : 'Prepara la partita'));
    body.append(h('div', { class: 'row' }, h('button', { class: 'btn ghost small', 'data-k': 'tv-fing', onclick: () => { U.by = false; U.reel = null; redraw(); } }, 'Usa le dita'), R && !live && !run ? h('button', { class: 'btn ghost small', onclick: () => { U.reel = null; redraw(); } }, 'Cambia i nomi') : null));
    if (run) reelRun();
  }
  function reelGo(n) {
    const win = ri(n), seq = []; let t = 0, st = 70;
    // la luce passa da un nome all'altro sempre più piano e si ferma sul sorteggiato
    const steps = []; for (let i = 0, c = ri(n); i < 14 || c !== win; i++, c = (c + 1) % n) steps.push(c); steps.push(win);
    for (const c of steps) { seq.push([t, c]); t += st; st = Math.min(330, st * 1.13); }
    U.reel = { n, win, seq, t0: pnow(), end: t - st * .4 };
    if (M && !M.end) { if (!M.log.length) { M.first = M.turn = win; saveM(); } } else { setup().first = win; setup().drawn = true; }
  }
  function reelRun() {
    clearTimeout(U.reelT); const R = U.reel;
    (function tick() {
      if (!here() || sheet.tool !== 'inizia' || U.reel !== R) return; const at = pnow() - R.t0;
      if (at >= R.end) { fxBuzz([20, 40, 40]); if (typing()) return; redraw(); const w = $('sheet-body').querySelector('.tv-dn.win'); if (w) fxPlay(w, [{ transform: 'scale(.9)' }, { transform: 'scale(1.12)', offset: .4 }, { transform: 'none' }], 520, '--e-out'); FX.x = innerWidth / 2; FX.y = w ? w.getBoundingClientRect().top + 30 : innerHeight / 2; confetti(false); return; }
      let k = 0; while (k + 1 < R.seq.length && R.seq[k + 1][0] <= at) k++;
      const c = R.seq[k][1]; if (tick.k !== k) { tick.k = k; fxBuzz(3); }
      $('sheet-body').querySelectorAll('.tv-dn').forEach(e => e.classList.toggle('lit', +e.dataset.i === c));
      U.reelT = setTimeout(tick, Math.max(16, (k + 1 < R.seq.length ? R.seq[k + 1][0] : R.end) - at));
    })();
  }

  // ---------- 3. timer ----------
  // Il conto segue l'orologio (end = istante di fine): se il telefono si blocca o l'app si chiude, al ritorno il tempo è quello giusto.
  const C = (() => { const o = get('timer') || {}, dur = Number(o.dur) >= 5e3 && Number(o.dur) <= 36e5 ? Number(o.dur) : 6e4, c = { dur, full: Math.max(dur, Number(o.full) || 0), left: Number(o.left) > 0 ? Math.min(Number(o.left), 36e5) : dur, end: Number(o.end) || 0, run: !!o.run, snd: o.snd !== false, over: false, raf: 0, to: 0, sec: -1 };
    if (c.run && (c.end - Date.now() > 36e5 || c.end <= Date.now())) { c.over = c.end <= Date.now() && Date.now() - c.end < 36e5; c.run = false; c.left = c.over ? 0 : c.dur; } else if (c.run && c.end - Date.now() > c.full) c.end = Date.now() + c.full; return c; })();
  const saveC = () => put('timer', { dur: C.dur, full: C.full, left: Math.round(C.left), end: C.end, run: C.run, snd: C.snd });
  // Se l'ora del telefono cambia mentre il timer corre (rete, fuso, a mano) il conto non salta: si confronta con il cronometro interno, che non
  // cambia mai ma può fermarsi a schermo spento. Un salto in avanti con l'app nascosta è quindi tempo passato davvero; tutti gli altri no.
  let off = now() - pnow(), slept = document.hidden;
  function tune() { const o = now() - pnow(), d = o - off; off = o; if (C.run && (d < -1500 || (d > 1500 && !slept))) { C.end += d; saveC(); } slept = document.hidden; }
  const leftMs = () => C.run ? Math.max(0, C.end - now()) : C.left, clock = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + pad(s % 60); };
  let ac = null;
  function audio() { if (!C.snd) return; try { const K = window.AudioContext || window.webkitAudioContext; if (!K) return; if (!ac) ac = new K(); if (ac.state !== 'running') { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); } } catch (e) {} }
  let hushT = 0; // a timer fermo l'uscita audio si spegne: non resta occupata mentre si ascolta altro
  function hush() { clearTimeout(hushT); hushT = setTimeout(() => { if (!C.run && ac && ac.state === 'running') { const p = ac.suspend(); if (p && p.catch) p.catch(() => {}); } }, 1500); }
  function beep(k) {
    if (!C.snd || !ac || ac.state !== 'running') return;
    try { const seq = k === 'end' ? [[880, 0, .16], [880, .2, .16], [1175, .4, .4]] : [[740, 0, .06]];
      for (const [f, t, d] of seq) { const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + t; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, s); g.gain.exponentialRampToValueAtTime(k === 'tick' ? .12 : .32, s + .012); g.gain.exponentialRampToValueAtTime(.0001, s + d); o.connect(g); g.connect(ac.destination); o.start(s); o.stop(s + d + .03); } } catch (e) {}
  }
  function startClock(full) { audio(); tune(); if (full || C.over || C.left <= 0) C.left = C.full = C.dur; C.end = now() + C.left; C.run = true; C.over = false; C.sec = -1; saveC(); arm(); awake(); }
  function stopClock() { tune(); C.left = leftMs(); C.run = false; clearTimeout(C.to); saveC(); awake(); hush(); if (C.left <= 0) C.over = true; }
  function resetClock() { C.run = false; C.over = false; C.left = C.full = C.dur; clearTimeout(C.to); saveC(); awake(); hush(); }
  function arm() {
    clearTimeout(C.to); if (!C.run) return; tune(); const ms = C.end - now();
    if (ms > 0) { const s = Math.ceil(ms / 1000); if (s <= 3 && s !== C.sec && !document.hidden) { C.sec = s; if (here()) { beep('tick'); fxBuzz(12); } } C.to = setTimeout(arm, Math.max(20, s <= 4 ? ms - (s - 1) * 1000 : ms - 3000)); return; }
    C.run = false; C.left = 0; C.over = true; saveC(); awake(); hush();
    if (ms > -2500 && !document.hidden) { beep('end'); fxBuzz([120, 80, 120, 80, 260]); if (!here()) toast('Tempo scaduto!'); }
    if (here() && !typing()) { fxMark('tv-over', {}, 700); redraw(); }
  }
  function paintClock() {
    tune(); const b = $('sheet-body'), ms = leftMs(), txt = clock(ms), tab = b.querySelector('[data-k="tv-t-timer"]'), sec = Math.ceil(ms / 1000);
    if (tab) { const l = C.run ? txt : 'Timer'; if (tab.textContent !== l) tab.textContent = l; }
    const ring = b.querySelector('.tv-ring'); if (!ring) return;
    const t = ring.querySelector('.tv-time'); if (t.textContent !== txt) t.textContent = txt;
    ring.classList.toggle('low', !C.over && C.run && ms <= 10000);
    if (calm() && ring.dataset.s === String(sec)) return; ring.dataset.s = sec;
    const f = Math.max(0, Math.min(1, (calm() ? sec * 1000 : ms) / C.full));
    ring.querySelector('.r>i').style.transform = 'rotate(' + Math.min(f, .5) * 360 + 'deg)'; ring.querySelector('.l>i').style.transform = 'rotate(' + (Math.max(f, .5) - .5) * 360 + 'deg)';
    const dot = ring.querySelector('.tv-dot'); dot.style.transform = 'rotate(' + f * 360 + 'deg)'; dot.style.opacity = f > 0 ? 1 : 0;
  }
  function loop() { cancelAnimationFrame(C.raf); clearTimeout(C.lt); if (!here()) return; paintClock(); if (!C.run) return; if (sheet.tool === 'timer' && !document.hidden) C.raf = requestAnimationFrame(loop); else C.lt = setTimeout(loop, 250); }
  const say = ms => { const m = Math.floor(ms / 60000), s = Math.round(ms % 60000 / 1000); return (m ? m + ' min' : '') + (m && s ? ' ' : '') + (s ? s + ' s' : ''); };
  function setDur(ms) { C.dur = Math.max(15e3, Math.min(36e5, ms)); resetClock(); redraw(); }
  function toolTimer(body) {
    const live = M && !M.end, T = live ? M.pl[M.turn] : null, next = () => { if (live) { startClock(true); pass(false); } else { startClock(true); fxBuzz(8); redraw(); } };
    const ring = fx(h('div', { class: 'tv-ring' + (C.over ? ' over' : ''), style: T ? paintC(T.c) : null }, h('span', { class: 'tv-half r' }, h('i', {})), h('span', { class: 'tv-half l' }, h('i', {})), h('span', { class: 'tv-dot' }, h('i', {})),
      h('div', { class: 'tv-rin' }, h('span', { class: 'tv-time num', role: 'timer' }, clock(leftMs())), h('span', { class: 'note', role: 'status' }, C.over ? 'Tempo scaduto!' : T ? fx(h('span', { class: 'tv-in' }, 'tocca ' + aA(T.n)), 'tv-turn', 'fx-roll') : C.run ? 'in corso' : C.left !== C.dur ? 'in pausa' : 'pronto'))), 'tv-over', 'tv-shake');
    body.append(ring, h('div', { class: 'row tv-even' }, h('button', { class: 'btn', 'data-k': 'tv-run', onclick: () => { if (C.run) stopClock(); else startClock(false); fxBuzz(8); redraw(); } }, C.run ? 'Pausa' : C.over ? 'Da capo' : C.left !== C.dur ? 'Riprendi' : 'Avvia'),
      h('button', { class: 'btn ghost', 'data-k': 'tv-next', onclick: next }, live ? 'Passa il turno' : 'Prossimo turno')),
      h('div', { class: 'row tv-even' }, h('button', { class: 'btn ghost small', 'data-k': 'tv-more', disabled: !C.run, onclick: () => { C.end = Math.min(C.end + 3e4, now() + 36e5); C.full = Math.max(C.full, C.end - now()); C.sec = -1; saveC(); arm(); redraw(); } }, '+30 secondi'), h('button', { class: 'btn ghost small', 'data-k': 'tv-zero', disabled: !C.run && !C.over && C.left === C.dur, onclick: () => { resetClock(); redraw(); } }, 'Azzera')),
      h('h2', { class: 'sec' }, 'Durata del turno', h('span', { class: 'num' }, say(C.dur))), h('div', { class: 'tv-durs' }, [30, 60, 90, 120, 180, 300].map(s => h('button', { class: 'chip num', 'data-k': 'tv-dur' + s, 'aria-pressed': C.dur === s * 1000 ? 'true' : 'false', 'aria-label': say(s * 1000), onclick: () => setDur(s * 1000) }, clock(s * 1000)))),
      h('div', { class: 'row tv-even' }, h('button', { class: 'btn ghost small', 'data-k': 'tv-d-', disabled: C.dur <= 15e3, onclick: () => setDur(Math.ceil(C.dur / 15e3 - 1) * 15e3) }, '\u221215 secondi'), h('button', { class: 'btn ghost small', 'data-k': 'tv-d+', onclick: () => setDur(Math.floor(C.dur / 15e3 + 1) * 15e3) }, '+15 secondi')),
      h('label', { class: 'tv-sw' }, h('input', { type: 'checkbox', id: 'tv-snd', checked: C.snd, onchange: e => { C.snd = e.target.checked; saveC(); if (C.snd) { audio(); setTimeout(() => { beep('tick'); hush(); }, 80); } } }), h('span', {}, 'Suono alla fine del tempo')));
    paintClock();
  }
  document.addEventListener('visibilitychange', () => { tune(); if (document.hidden) { arenaClear(); return; } if (C.run) { arm(); loop(); } awake(); });
  addEventListener('pointerdown', () => { if (C.run) audio(); }, { capture: true, passive: true }); // dopo un ricaricamento o una telefonata l'audio va risvegliato da un tocco
  // schermo acceso mentre il timer corre con il tavolo aperto, dove il telefono lo permette
  let wl = null, wlBusy = false;
  function awake() {
    const want = C.run && here() && !document.hidden;
    try { if (want && !wl && !wlBusy && navigator.wakeLock) { wlBusy = true; navigator.wakeLock.request('screen').then(l => { wlBusy = false; wl = l; l.addEventListener('release', () => { if (wl === l) wl = null; }); if (!(C.run && here())) l.release().catch(() => {}); }, () => { wlBusy = false; }); } else if (!want && wl) { const l = wl; wl = null; l.release().catch(() => {}); } } catch (e) { wlBusy = false; }
  }

  // ---------- 4. dadi ----------
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }, ROT = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
  const nDice = () => { const n = get('dadi'); return Number.isInteger(n) && n >= 1 && n <= 6 ? n : 2; };
  const cube = (x, y) => 'rotateX(-14deg) rotateY(-18deg) rotateX(' + x + 'deg) rotateY(' + y + 'deg)', ROLL = 1150;
  function die(v, k, D) {
    const [x, y] = ROT[v], c = h('div', { class: 'tv-cube', style: 'transform:' + cube(x, y) }, [1, 2, 3, 4, 5, 6].map(f => h('div', { class: 'tv-f f' + f }, PIPS[f].map(p => h('i', { style: 'grid-area:' + Math.ceil(p / 3) + '/' + ((p - 1) % 3 + 1) }))))), box = h('div', { class: 'tv-die' }, h('span', { class: 'tv-sh' }), c);
    const at = D && D.t0 ? pnow() - D.t0 : 1e9, late = k * 70; if (at < ROLL + late && !calm()) {
      const [a, b] = D.spin[k], go = (el, fr, e) => { const an = fxPlay(el, fr, ROLL, e, late); if (an) an.currentTime = at; };
      go(c, [{ transform: cube(x + a, y + b) }, { transform: cube(x, y) }], '--e-out');
      go(box, [{ transform: 'translate(' + D.dx[k] + 'px,-190px) scale(1.15)', opacity: 0, easing: 'ease-in' }, { opacity: 1, offset: .12 }, { transform: 'translate(' + D.dx[k] * .3 + 'px,0)', offset: .42, easing: 'ease-out' }, { transform: 'translate(' + D.dx[k] * .16 + 'px,-46px)', offset: .58, easing: 'ease-in' }, { transform: 'translate(0,0)', offset: .74, easing: 'ease-out' }, { transform: 'translate(0,-12px)', offset: .84, easing: 'ease-in' }, { transform: 'none', opacity: 1 }], '--e-std');
    }
    return box;
  }
  function roll() {
    const n = nDice(), v = Array.from({ length: n }, () => ri(6) + 1), turn = () => (2 + ri(2)) * 360 * (ri(2) ? 1 : -1), old = U.dice;
    U.dice = { v, t0: pnow(), spin: v.map(() => [turn(), turn()]), dx: v.map(() => ri(140) - 70), past: (old && old.v ? [old.v].concat(old.past) : []).slice(0, 5) };
    fxBuzz([10, 60, 8, 90, 8, 120, 20]); redraw(); clearTimeout(U.dt); U.dt = setTimeout(() => { if (here() && sheet.tool === 'dadi') redraw(); }, calm() ? 0 : ROLL + (n - 1) * 70);
  }
  function toolDice(body) {
    const n = nDice(), D = U.dice && U.dice.v.length ? U.dice : null, busy = D && !calm() && pnow() - D.t0 < ROLL + (D.v.length - 1) * 70, v = D ? D.v : Array.from({ length: n }, (_, i) => i % 6 + 1), sum = D ? D.v.reduce((a, b) => a + b, 0) : 0;
    body.append(h('div', { class: 'tv-tray n' + v.length, onclick: () => { if (!busy) roll(); } }, v.map((x, k) => die(x, k, D))),
      h('p', { class: 'tv-win num', role: 'status' }, D && !busy ? (D.v.length > 1 ? D.v.slice().join(' + ') + ' = ' : 'È uscito ') + sum : busy ? '\u00a0' : 'Tocca per lanciare'),
      h('button', { class: 'btn tv-go', 'data-k': 'tv-roll', 'aria-disabled': busy ? 'true' : null, onclick: () => { if (!busy) roll(); } }, 'Lancia'),
      h('h2', { class: 'sec' }, 'Quanti dadi'), h('div', { class: 'tv-durs six' }, [1, 2, 3, 4, 5, 6].map(k => h('button', { class: 'chip num', 'data-k': 'tv-n' + k, 'aria-pressed': n === k ? 'true' : 'false', 'aria-label': pl(k, 'dado', 'dadi'), onclick: () => { if (busy || k === n) return; put('dadi', k); U.dice = null; redraw(); } }, k))));
    if (D && D.past.length && !busy) body.append(h('p', { class: 'note num' }, 'Prima: ' + D.past.map(p => p.reduce((a, b) => a + b, 0)).join(', ')));
  }

  // ---------- scheda ----------
  const TOOLS = [['punti', 'Punti', toolScore], ['inizia', 'Chi inizia', toolFirst], ['timer', 'Timer', toolTimer], ['dadi', 'Dadi', toolDice]];
  SHEETS.tavolo = body => {
    const sh = sheet; if (!TOOLS.some(t => t[0] === sh.tool)) sh.tool = 'punti';
    $('sheet-title').textContent = 'Tavolo da gioco';
    const pick = k => { if (sh.tool === k) return; const i = TOOLS.findIndex(t => t[0] === sh.tool), j = TOOLS.findIndex(t => t[0] === k); sh.tool = k; U.sel = -1; U.order = null; if (k !== 'inizia') { arenaOff(); if (U.reel && pnow() - U.reel.t0 > U.reel.end) U.reel = null; } redraw(); $('sheet-body').parentNode.scrollTop = 0;
      const b = $('sheet-body').querySelector('.tv-body'); if (b) fxPlay(b, [{ opacity: 0, transform: 'translateX(' + (j > i ? 24 : -24) + 'px)' }, { opacity: 1, transform: 'none' }], 240, '--e-out'); };
    const tabs = h('div', { class: 'tv-tabs', role: 'tablist', 'aria-label': 'Strumenti' }, TOOLS.map(([k, l]) => h('button', { role: 'tab', class: 'num', 'data-k': 'tv-t-' + k, 'aria-selected': sh.tool === k ? 'true' : 'false', 'aria-label': l, onclick: () => pick(k) }, l)));
    const box = h('div', { class: 'tv-body' }); body.append(tabs, box);
    if (sh.tool !== 'inizia' || U.by) arenaOff();
    try { TOOLS.find(t => t[0] === sh.tool)[2](box, tabs); } catch (e) { console.error('tavolo', e); box.replaceChildren(h('p', { class: 'note' }, 'Qualcosa non ha funzionato.'), h('button', { class: 'btn ghost', onclick: () => { M = null; saveM(); U.set = null; U.order = null; redraw(); } }, 'Ricomincia da capo')); }
    loop();
  };
  const leave = () => { if (here()) return; arenaOff(); clearTimeout(U.idle); clearTimeout(U.reelT); clearTimeout(U.dt); cancelAnimationFrame(C.raf); clearTimeout(C.lt); awake(); U.order = null; U.sel = -1; };
  const mo = new MutationObserver(leave); mo.observe($('sheet'), { attributes: true, attributeFilter: ['class', 'hidden'] }); mo.observe($('sheet-body'), { attributes: true, attributeFilter: ['data-k'] });
  addEventListener('resize', () => { if (A.el && here() && !typing()) { arenaClear(); redraw(); } });
  const open = (tool, g) => openSheet({ type: 'tavolo', tool: tool || 'punti', g: okGame(g) });

  // ---------- scheda del gioco: tavolo, prestito, ultime sfide ----------
  const friends = () => { const a = get('amici'), out = []; for (const n of Object.values(S.games).map(g => (loanOf(g) || {}).to).concat(Array.isArray(a) ? a : [])) { const s = cut(n, 40); if (s && !out.some(o => norm(o) === norm(s))) out.push(s); } return out.slice(0, 6); };
  function drawLoan(x) {
    const doc = S.games[x.id], l = loanOf(doc), k = 'tvl:' + x.id, g = { id: x.id, name: x.name, year: x.year };
    if (l) return fx(h('div', { class: 'tv-loan', 'data-k': 'tv-loan' }, h('div', {}, h('b', {}, 'Prestato ' + aA(l.to)), h('span', { class: 'note num' }, since(l))), h('button', { class: 'btn small', 'data-k': 'tv-ret', onclick: () => giveBack(g) }, 'Restituito')), k, 'fx-roll');
    if (!sheet.tvAsk) return null;
    const go = to => { to = cut(to, 40); if (!to) { sheet.tvMsg = 'Scrivi a chi lo presti.'; redraw(); return; } const d = isDay(sheet.tvD) ? sheet.tvD : today(); if (d > today()) { sheet.tvMsg = 'La data non può essere nel futuro.'; redraw(); return; }
      put('amici', [to].concat(friends().filter(f => norm(f) !== norm(to))).slice(0, 12)); sheet.tvAsk = false; sheet.tvTo = sheet.tvMsg = ''; sheet.tvD = ''; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); setLoan(g, { to, d }); redraw(); toast(cut(x.name, 60) + ' prestato ' + aA(to), () => { setLoan(g, null); redraw(); }); };
    return h('form', { class: 'tv-loanf', onsubmit: e => { e.preventDefault(); go(sheet.tvTo); } }, h('label', { class: 'lab' }, 'A chi lo presti?', h('input', { class: 'field', id: 'tv-to', maxlength: 40, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'done', value: sheet.tvTo || '', oninput: e => { sheet.tvTo = e.target.value; } })),
      friends().length ? h('div', { class: 'chips tv-wrap' }, friends().map(f => h('button', { class: 'chip', type: 'button', onclick: () => go(f) }, f))) : null,
      h('label', { class: 'lab' }, 'Dal giorno', h('input', { class: 'field num', type: 'date', id: 'tv-ld', max: today(), value: sheet.tvD || today(), onchange: e => { sheet.tvD = e.target.value; } })), sheet.tvMsg ? h('p', { class: 'note tv-warn', role: 'alert' }, sheet.tvMsg) : null,
      h('div', { class: 'row tv-even' }, h('button', { class: 'btn', type: 'submit', 'data-k': 'tv-lend' }, 'Segna il prestito'), h('button', { class: 'btn ghost', type: 'button', onclick: () => { sheet.tvAsk = false; sheet.tvMsg = ''; redraw(); } }, 'Lascia stare')));
  }
  function drawGames(slot, x) {
    const ul = slot && slot.querySelector('.x-plays'), ok = ul ? splitLog(S.games[x.id]).ok : []; if (!ok.length) return;
    const wins = new Map(); for (const r of ok) for (const n of r.w) if (typeof n === 'string') { const k = norm(n) || n, o = wins.get(k) || wins.set(k, { n, c: 0 }).get(k); o.c++; }
    const g = { id: x.id, name: x.name, year: x.year }, top = [...wins.values()].sort((a, b) => b.c - a.c || a.n.localeCompare(b.n, 'it')).slice(0, 5);
    const nx = ul.nextElementSibling, at = nx && nx.matches('p.note.num') ? nx : ul;
    at.after(h('h2', { class: 'sec' }, 'Chi ha vinto'), h('div', { class: 'chips tv-wrap', 'data-k': 'tv-wins' }, top.map((w, i) => h('span', { class: 'pill num' + (i === 0 ? ' hot' : '') }, w.n + ' ' + w.c))),
      h('ul', { class: 'x-plays tv-res' }, ok.slice(0, 3).map(r => h('li', {}, h('span', {}, h('b', {}, (r.w.length > 1 ? 'Pari: ' : '') + r.w.join(', ')), h('small', { class: 'num' }, fmtDate(r.d) + ' · ' + r.p.filter(p => p && typeof p.n === 'string').map(p => p.n + ' ' + pt(Number(p.s) || 0)).join(', '))),
        h('button', { class: 'btn ghost small', 'aria-label': 'Togli la partita del ' + fmtDate(r.d) + ' con i punti', onclick: () => { if (!delRec(g, r.i)) return; redraw(); toast(cut(x.name, 60) + ': tolta la partita del ' + fmtDate(r.d), () => { addRec(g, Object.assign({}, r, { i: root(r.i) + '~' + newId() })); redraw(); }); } }, 'Togli')))));
  }
  HOOKS.item.push(safe((body, x) => {
    if (x.kind !== 'games') return;
    const own = !!(S.games[x.id] || {}).own, l = lent(x.id), row = h('div', { class: 'row tv-even tv-item' }, h('button', { class: 'btn', 'data-k': 'tv-open', onclick: () => open('punti', x) }, icon(PAWN), 'Tavolo da gioco'),
      own && !l && !sheet.tvAsk ? h('button', { class: 'btn ghost', 'data-k': 'tv-ask', 'aria-expanded': sheet.tvAsk ? 'true' : 'false', onclick: () => { sheet.tvAsk = !sheet.tvAsk; sheet.tvMsg = ''; redraw(); const i = $('tv-to'); if (i) i.focus(); } }, 'Presta') : null);
    const chips = body.querySelector(':scope > .chips'), loan = own || l ? drawLoan(x) : null; if (chips) chips.after(...[loan, row].filter(Boolean)); else body.append(...[loan, row].filter(Boolean));
    drawGames(body.querySelector('[data-slot="mine"]'), x);
  }));

  // ---------- collezione ----------
  const card = () => {
    const m = M, tm = m && m.end ? 'Partita finita' + (m.g ? ' a ' + m.g.name : '') : m ? 'Partita in corso' + (m.g ? ' a ' + m.g.name : '') : 'Tavolo da gioco', t = m && !m.end ? ranking(m)[0] : null;
    return h('button', { class: 'tv-card' + (m && !m.end ? ' live' : ''), id: 'tv-card', type: 'button', onclick: () => open('punti', null) }, h('span', { class: 'tv-ico' }, icon(PAWN)), h('span', { class: 'tv-ct' }, h('b', {}, tm), h('small', { class: 'num' }, !m ? 'Punti, chi inizia, timer e dadi' : m.end ? (isReg(m) ? 'Registrata. Rivincita?' : 'Da registrare') : 'Round ' + m.r + (m.log.some(e => e.k !== 't') ? (ranking(m)[1].pos === 1 ? ' · in parità a ' : ' · in testa ' + m.pl[t.i].n + ' con ') + pt(t.s) : ' · ' + pl(m.pl.length, 'giocatore', 'giocatori')))), h('span', { class: 'tv-go2', 'aria-hidden': 'true' }, '\u203a'));
  };
  const cfg = SHELF.giochi, loans = () => Object.values(S.games).filter(g => loanOf(g)).sort((a, b) => { const x = loanOf(a).d, y = loanOf(b).d; return x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name, 'it'); });
  cfg.xfilters = (cfg.xfilters || []).concat([['tv-lent', 'Prestati', safe(g => !!loanOf(g), false)]]); if (cfg.none) cfg.none['tv-lent'] = 'Nessun gioco in prestito.';
  const meta0 = cfg.xmeta, bar0 = cfg.xbar;
  cfg.xmeta = g => { const l = loanOf(g), a = meta0 ? meta0(g) : []; return l ? ['prestato ' + aA(l.to)].concat(a) : a; };
  const loanRow = g => { const l = loanOf(g), cov = window.Scopri && Scopri.cover ? Scopri.cover(g.name, g.year, 0, false, 'games:' + g.id) : null;
    return h('div', { class: 'card tv-lrow' + (cov ? ' sc-card' : ''), 'data-flip': g.id }, cov, h('button', { class: 'main', 'aria-label': 'Apri ' + g.name, onclick: () => openSheet({ type: 'item', tab: 'giochi', id: g.id, name: g.name, year: g.year }) }, h('span', { class: 't' }, g.name), h('span', { class: 'm num' }, h('strong', {}, aA(l.to)), since(l) ? ' · ' + since(l) : '')), h('button', { class: 'btn ghost small', 'aria-label': g.name + ' restituito', onclick: () => giveBack(g) }, 'Restituito')); };
  cfg.xbar = function (root, list, st) {
    let own = null;
    try {
      root.append(card()); const ls = loans();
      if (st.filter === 'tv-lent' && ls.length) own = { list: [], none: '', after: r => { r.append(h('div', { class: 'list' }, ls.map(loanRow))); } };
      else if (ls.length && st.filter !== 'tv-lent') root.append(h('button', { class: 'tv-lsum', type: 'button', id: 'tv-lsum', onclick: () => { st.filter = 'tv-lent'; render(); } }, h('b', {}, pl(ls.length, 'gioco in prestito', 'giochi in prestito')), h('span', {}, ls.slice(0, 3).map(g => cut(g.name, 40) + ' ' + aA(loanOf(g).to)).join(', ') + (ls.length > 3 ? ' e altri ' + (ls.length - 3) : ''))));
    } catch (e) { console.error('tavolo', e); }
    return own || (bar0 ? bar0.apply(this, arguments) : null);
  };
  // collezione vuota: app.js si ferma prima della barra, il pulsante si aggiunge qui
  const view = $('view'), empty = safe(() => { if (view.dataset.k === 'giochi:collezione' && view.querySelector(':scope > .empty') && !$('tv-card')) view.append(card()); });
  new MutationObserver(empty).observe(view, { childList: true });

  // ---------- Cosa giochiamo?: i giochi fuori casa non si estraggono ----------
  const pick0 = SHEETS.pick;
  if (pick0) SHEETS.pick = body => {
    let n = 0, all = 0; const sh = sheet; try { if (!sh.tvIds) sh.tvIds = (sh.ids || []).slice(); all = sh.tvIds.length; sh.ids = sh.tvIds.filter(id => !lent(id)); n = all - sh.ids.length; } catch (e) {}
    pick0(body); if (!n) return;
    const p = body.querySelector('[data-k="pick-set"]'), t = n === all ? 'Sono tutti in prestito.' : n === 1 ? 'Un gioco in prestito resta fuori.' : n + ' giochi in prestito restano fuori.'; if (p) p.after(h('p', { class: 'note', 'data-k': 'tv-out' }, t));
    if (n === all) { const e = body.querySelector('.empty'); if (e) e.replaceChildren(h('h3', {}, 'Niente in casa.'), h('p', {}, 'I giochi adatti sono tutti in prestito.')); if (p) p.nextElementSibling.remove(); }
  };

  window.Tavolo = { open, lent, loanOf: safe(loanOf, null), results: safe(g => splitLog(g).ok, []) };
  if (C.run) arm();
  render(true); empty();
  } catch (e) { console.error('tavolo', e); }
})();
