'use strict';
/* Ripiano: serie TV, film e giochi da tavolo.
   Dati: ogni serie e ogni gioco è un documento privato dell'utente (db), con copia locale.
   Le serie arrivano da Claude con ricerca web (sample); i giochi da games.core.txt (classifica BGG). */

// ---------- utilità ----------
const $ = id => document.getElementById(id);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : String(c)); }
  return e;
}
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const days = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const today = () => iso(new Date());
const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
function fmtDate(s) { const d = parse(s); return d.getDate() + ' ' + MESI[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); }
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const clone = o => JSON.parse(JSON.stringify(o));
const dec = n => String(n).replace('.', ',');
// voti da 1 a 10, anche col mezzo punto (7,5)
// Dopo "Mostra altri" l'elenco viene ridisegnato e la posizione salta: la prima card nuova viene riportata in cima alla vista.
function showNewFrom(list, idx) {
  const go = () => { const c = list && list.isConnected ? list.children[idx] : null; if (c) { try { c.scrollIntoView({ block: 'start' }); } catch (e) {} } };
  requestAnimationFrame(() => { go(); requestAnimationFrame(go); });
}
const okRate = v => typeof v === 'number' && v >= 1 && v <= 10 && Number.isInteger(v * 2) ? v : null;
// pulsante del mezzo punto accanto ai dieci voti: aggiunge o toglie mezzo punto al voto dato
const halfBtn = (rate, set) => h('button', { class: 'num half', type: 'button', 'data-k': 'vhalf', disabled: rate == null || rate >= 10, 'aria-pressed': rate != null && rate % 1 ? 'true' : 'false', 'aria-label': rate != null && rate % 1 ? 'Togli il mezzo punto' : 'Aggiungi mezzo punto', onclick: () => { if (rate == null || rate >= 10) return; set(rate % 1 ? Math.floor(rate) : rate + 0.5); } }, '+½');
const CHECK = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '3'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', 'M5 12.5l4.5 4.5L19 7'); s.append(p); return s; };

// ---------- movimento ----------
// render() ricostruisce il DOM: chi cambia lo stato lascia un segno a tempo (fxMark), chi crea il nodo lo raccoglie (fx).
// Se arriva un secondo render mentre l'animazione corre, il nodo nuovo riparte dal punto giusto con un ritardo negativo.
// Le classi transitorie si tolgono da sole a fine corsa. Con il movimento ridotto non parte nulla.
const FX = { off: matchMedia('(prefers-reduced-motion: reduce)'), marks: new Map(), last: new Map(), x: innerWidth / 2, y: innerHeight / 2, cv: null, act: 0, seen: new Set(), enterT: 0, enterTimer: 0, navN: 0, lists: new Map() };
const HTML = document.documentElement, EASE = 'cubic-bezier(.22,.8,.26,1)';
addEventListener('pointerdown', e => { FX.x = e.clientX; FX.y = e.clientY; FX.pt = performance.now(); }, { capture: true, passive: true });
function fxMark(key, data, life) {
  if (FX.off.matches) return;
  const now = performance.now();
  // i segni scaduti che nessuno ha più richiesto si tolgono qui, così il registro non cresce in una sessione lunga
  if (FX.marks.size >= 60) for (const [k, m] of FX.marks) if (now - m.t0 > m.delay + m.life) FX.marks.delete(k);
  FX.marks.set(key, Object.assign({ t0: now, delay: 0, life: life || 450 }, data));
}
function fxLive(key) {
  const m = FX.marks.get(key); if (!m) return null;
  if (performance.now() - m.t0 > m.delay + m.life) { FX.marks.delete(key); return null; }
  return m;
}
function fxEnd(el, cls, ms) { setTimeout(() => { el.classList.remove(cls); if (!/(^| )fx-/.test(el.className)) { el.style.removeProperty('--fx-d'); el.style.removeProperty('--fx-from'); } }, Math.max(0, ms) + 60); }
function fx(el, key, on, off, extra) {
  const m = key && fxLive(key), cls = m && (m.on === false ? off : on);
  if (!cls) return el;
  const d = Math.round(m.delay + (extra || 0) - (performance.now() - m.t0));
  el.classList.add(cls); el.style.setProperty('--fx-d', d + 'ms'); fxEnd(el, cls, d + m.life);
  return el;
}
// Confronto prima/dopo dei visti di una serie: cascata sugli episodi, timbro sulla stagione chiusa, coriandoli a fine stagione o serie.
function fxShowDiff(show, before, sm0) {
  if (FX.off.matches) return;
  const full = w => !w.includes('0'), id = show.id; let tail = 0, any = false, lastOn = false; const done = [];
  for (const s of show.seasons) {
    const a = String(before[s.n] || '').padEnd(s.eps, '0').slice(0, s.eps), b = wstr(show, s), ch = [];
    for (let i = 0; i < s.eps; i++) if (a[i] !== b[i]) ch.push(i);
    if (!ch.length) continue;
    const step = Math.min(28, 390 / ch.length);
    ch.forEach((i, k) => { const on = b[i] === '1'; fxMark('ep:' + id + ':' + s.n + ':' + (i + 1), { on, delay: on ? k * step : 0 }, 460); lastOn = on; });
    any = true; tail = Math.max(tail, lastOn ? (ch.length - 1) * step : 0);
    if (full(b) && !full(a)) done.push(s.n);
  }
  if (!any) return;
  FX.act = performance.now();
  fxMark('check:' + id, { on: lastOn });
  fxMark('next:' + id, { delay: tail + 100 });
  done.forEach(n => fxMark('season:' + id + ':' + n, { delay: tail + 80 }, 500));
  if (!lastOn) return;
  const sm = summary(show), end = sm.total && sm.seen === sm.total && sm0.seen < sm0.total, par = !sm.todo.length && sm0.todo.length;
  if (end || done.length || par) setTimeout(() => confetti(isDone(show, sm)), tail + 140);
  fxBuzz(end ? [12, 60, 24] : 8);
}
function fxItemDiff(kind, id, a, b) {
  a = a || {}; b = b || {};
  const k = kind + ':' + id, r = x => x == null ? null : x;
  if (!!a.own !== !!b.own) fxMark('own:' + k, { on: !!b.own });
  if (!!a.wish !== !!b.wish) fxMark('wish:' + k, { on: !!b.wish });
  if (r(a.rate) !== r(b.rate)) { fxMark('rate:' + k, { on: b.rate != null, to: r(b.rate) }, 700); if (b.rate === 10) setTimeout(() => confetti(false), 260); }
  if (!!a.own !== !!b.own || !!a.wish !== !!b.wish || r(a.rate) !== r(b.rate)) fxBuzz(b.rate === 10 && a.rate !== 10 ? [10, 40, 18] : 8);
  FX.act = performance.now();
}
// Vibrazione breve dove il telefono la concede (Android); altrove, o con il movimento ridotto, non succede nulla.
function fxBuzz(p) { if (FX.off.matches) return; try { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(p || 8); } catch (e) {} }
// Animazione su un nodo che sopravvive ai ridisegni (per esempio l'interfaccia di Scopri, riattaccata a ogni render): Web Animations
// segue il tempo e non riparte quando il nodo viene staccato e riattaccato. L'easing si legge dai token di motion.css.
const fxVar = n => getComputedStyle(HTML).getPropertyValue(n).trim();
function fxPlay(el, frames, ms, ease, delay) {
  if (FX.off.matches || !el || !el.animate) return null;
  const o = { duration: ms, delay: delay || 0, fill: 'backwards', easing: fxVar(ease || '--e-out') || EASE };
  try { return el.animate(frames, o); } catch (e) { o.easing = EASE; try { return el.animate(frames, o); } catch (e2) { return null; } }
}
// Numeri che contano fino al valore scritto in data-n (data-u: unità da accodare). Il tempo parte dal segno m (fxMark): un ridisegno
// a metà riprende dal punto giusto. La larghezza finale è riservata prima di partire, così il testo accanto non si sposta.
function fxNums(root, m, dur) {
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
}
function fxCount(el, key, val) {
  const last = FX.last.get(key); FX.last.set(key, val);
  if (last != null && last !== val) fxMark(key, {}, 320);
  return fx(el, key, 'fx-bump');
}
// Barra di avanzamento: la larghezza è già quella finale, cresce (o cala) in scala a partire dalla frazione di prima.
function fxProg(prog, id, frac) {
  const span = prog.firstChild, k = 'prog:' + id, last = FX.last.get(k);
  if (last != null && Math.abs(last - frac) > 1e-6) fxMark(k, { from: last, to: frac }, 800);
  FX.last.set(k, frac);
  const m = fxLive(k);
  if (m && m.to > 0) {
    span.style.setProperty('--fx-from', m.from / m.to); fx(span, k, 'fx-grow');
    if (m.to === 1) { prog.classList.add('fx-full'); fxEnd(prog, 'fx-full', m.life - (performance.now() - m.t0)); }
  }
  return prog;
}
function confetti(big) {
  if (FX.off.matches || FX.cv || document.hidden) return;
  const dpr = Math.min(devicePixelRatio || 1, 2), W = big ? innerWidth : 300, H = big ? innerHeight : 300;
  const left = big ? 0 : FX.x - W / 2, top = big ? 0 : FX.y - H * .6;
  const cv = FX.cv = h('canvas', { class: 'fx-confetti', 'aria-hidden': 'true', width: Math.round(W * dpr), height: Math.round(H * dpr), style: 'left:' + left + 'px;top:' + top + 'px;width:' + W + 'px;height:' + H + 'px' });
  document.body.append(cv);
  const g = cv.getContext('2d'), cs = getComputedStyle(document.body), cols = ['--tv', '--film', '--game', '--warn', '--ok'].map(v => cs.getPropertyValue(v).trim() || '#888');
  const N = big ? 110 : 28, life = big ? 1500 : 700, ox = W / 2, oy = big ? H * .66 : H * .6;
  const P = Array.from({ length: N }, (_, i) => {
    const a = -Math.PI / 2 + (Math.random() - .5) * (big ? 1.9 : 2.6), v = (big ? 9 : 3.5) + Math.random() * (big ? 10 : 4);
    return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6.28, vr: (Math.random() - .5) * .5, w: 5 + Math.random() * 5, h: 3 + Math.random() * 4, c: cols[i % cols.length] };
  });
  const stop = () => { clearTimeout(guard); cv.remove(); if (FX.cv === cv) FX.cv = null; };
  const guard = setTimeout(stop, life + 600); // se la pagina va in secondo piano i fotogrammi si fermano: il canvas non deve restare
  const t0 = performance.now(); let prev = t0;
  requestAnimationFrame(function frame(now) {
    if (FX.cv !== cv) return;
    const k = Math.min(2.5, Math.max(0, now - prev) / 16.7), t = (now - t0) / life; prev = now;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    if (t >= 1) { stop(); return; }
    g.globalAlpha = t < .65 ? 1 : Math.max(0, (1 - t) / .35);
    for (const p of P) {
      p.vy += .34 * k; p.vx *= 1 - .02 * k; p.x += p.vx * k; p.y += p.vy * k; p.r += p.vr * k;
      const c = Math.cos(p.r) * dpr, s = Math.sin(p.r) * dpr;
      g.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr); g.fillStyle = p.c;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * (.35 + .65 * Math.abs(Math.cos(p.r * 1.7))));
    }
    requestAnimationFrame(frame);
  });
}
// FLIP: le card che cambiano posto scivolano dalla posizione di prima. Solo quelle visibili, solo subito dopo un'azione.
function fxFlipRead(root) {
  if (FX.off.matches || performance.now() - FX.act > 700) return null;
  const m = new Map();
  for (const el of root.querySelectorAll('[data-flip]')) { const r = el.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) m.set(el.dataset.flip, r.top); }
  return m;
}
function fxFlipPlay(root, m) {
  if (!m || !m.size || !root.animate) return;
  const jobs = [];
  for (const el of root.querySelectorAll('[data-flip]')) { const r = el.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) jobs.push([el, m.get(el.dataset.flip), r.top]); }
  for (const [el, a, b] of jobs) {
    if (a == null) el.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE });
    else if (Math.abs(a - b) > 1) {
      const up = a > b; if (up) { el.style.position = 'relative'; el.style.zIndex = 1; }
      const an = el.animate([{ transform: 'translateY(' + (a - b) + 'px)' }, { transform: 'none' }], { duration: 320, easing: EASE });
      if (up) an.onfinish = an.oncancel = () => { el.style.removeProperty('position'); el.style.removeProperty('z-index'); };
    }
  }
}
// Cambio sezione o segmento: View Transitions su <main>, con ripiego. Testata e barra si aggiornano subito, la vista dentro la transizione.
function nav(kind, dir, fn) {
  if (FX.off.matches || sheet || document.hidden || $('sheet').classList.contains('closing')) { fn(); return; }
  const n = ++FX.navN, done = () => { if (n === FX.navN) delete HTML.dataset.nav; }, quiet = p => { if (p && p.catch) p.catch(() => {}); };
  HTML.dataset.nav = kind; HTML.style.setProperty('--dir', dir);
  drawChrome();
  let ran = false; const run = () => { if (!ran) { ran = true; fn(); } };
  if (document.startViewTransition) {
    try { const t = document.startViewTransition(run); quiet(t.ready); quiet(t.updateCallbackDone); t.finished.then(done, done); }
    catch (e) { run(); done(); }
  } else {
    run(); const v = $('view');
    if (v.animate) v.animate([{ opacity: 0, transform: 'translateX(' + dir * 26 + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: EASE });
    setTimeout(done, 260);
  }
}
// Ingresso sfalsato: solo la prima volta che una vista mostra delle card. Un render(true) a metà ingresso riprende dal punto giusto (--el).
function stagger(root, key, again) {
  if (FX.off.matches) return;
  if (!FX.seen.has(key)) {
    if (!root.querySelector('.card:not(.sk),.empty')) return;
    FX.seen.add(key); FX.enterT = performance.now(); root.style.setProperty('--el', '0ms'); root.classList.add('enter');
    clearTimeout(FX.enterTimer); FX.enterTimer = setTimeout(() => { root.classList.remove('enter'); root.style.removeProperty('--el'); }, 900);
  } else if (root.classList.contains('enter')) {
    if (again) root.style.setProperty('--el', Math.round(performance.now() - FX.enterT) + 'ms');
    else { root.classList.remove('enter'); root.style.removeProperty('--el'); clearTimeout(FX.enterTimer); }
  }
}
// Risultati di ricerca: entra solo chi nel disegno precedente non c'era.
function fxIn(els) { els.forEach((el, k) => { el.classList.add('in'); el.style.setProperty('--i', Math.min(k, 8)); }); if (els.length) setTimeout(() => els.forEach(el => { el.classList.remove('in'); el.style.removeProperty('--i'); }), 520); }
function newOnes(prev) {
  const now = new Set(), fresh = []; let sent = false;
  return { now, mark(el, id) { now.add(id); if (!FX.off.matches && (!prev || !prev.has(id))) { fresh.push(el); if (!sent) { sent = true; Promise.resolve().then(() => fxIn(fresh)); } } return el; } };
}
let catIds = null, suggIds = null;
// Gli elenchi con un id riempiti fuori da render() (per esempio i risultati di Scopri) ricevono lo stesso trattamento senza saperlo.
if (window.MutationObserver) new MutationObserver(recs => {
  if (FX.off.matches) return;
  const lists = new Set();
  for (const r of recs) if (r.addedNodes.length && r.target.id && r.target.classList && r.target.classList.contains('list')) lists.add(r.target);
  for (const list of lists) {
    if (!list.isConnected) continue;
    const prev = FX.lists.get(list.id), now = new Set(), fresh = [];
    for (const c of list.children) { const t = c.querySelector('.t'), m = c.querySelector('.m'), id = (t ? t.textContent : '') + '|' + (m ? m.textContent : ''); now.add(id); if (c.classList.contains('card') && (!prev || !prev.has(id)) && fresh.length < 12) fresh.push(c); }
    FX.lists.set(list.id, now);
    if (!$('view').classList.contains('enter')) fxIn(fresh);
  }
}).observe($('view'), { childList: true, subtree: true });
const waiting = kind => !!cloud.boot && !cloud.ready[kind] && !Object.keys(S[kind]).length;
const skel = n => h('div', { class: 'list skel', 'aria-hidden': 'true' }, Array.from({ length: n }, () => h('div', { class: 'card sk' }, h('span', { class: 'main' }, h('span', { class: 'sk-l t' }), h('span', { class: 'sk-l m' })), h('span', { class: 'sk-b' }))));
// L'alone del colore guida dietro la testata: tre strati già dipinti, cambia solo l'opacità (vedi motion.css).
document.body.append(h('div', { class: 'aura', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')));

// ---------- stato e salvataggio ----------
const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem('ripiano.' + k)); } catch (e) { return null; } },
  set(k, v) {
    const put = () => localStorage.setItem('ripiano.' + k, JSON.stringify(v));
    try { put(); return true; } catch (e) {}
    // memoria del telefono piena: si buttano le copie che si possono riscaricare (schede, indirizzi delle immagini) e si riprova
    for (const c of ['full', 'art2', 'gart', 'gart2']) if (c !== k) { try { localStorage.removeItem('ripiano.' + c); put(); return true; } catch (e) {} }
    if (['shows', 'games', 'films'].includes(k) && !LS.told) { LS.told = true; setTimeout(() => { try { toast('Memoria del telefono piena: le ultime modifiche potrebbero non restare salvate qui. Scarica una copia da Condividi.'); } catch (e) {} }, 0); }
    return false;
  }
};
// Un documento malformato (versione vecchia, scrittura parziale) non deve bloccare il disegno: si scarta, non si cancella.
const VALID = {
  shows: s => !!s && typeof s === 'object' && typeof s.title === 'string' && !!s.title && Array.isArray(s.seasons) && s.seasons.length > 0 && s.seasons.every(x => x && Number.isInteger(x.n) && x.n > 0 && Number.isInteger(x.eps) && x.eps > 0),
  games: g => !!g && typeof g === 'object' && typeof g.name === 'string',
  films: g => !!g && typeof g === 'object' && typeof g.name === 'string'
};
function sane(kind, o) { const out = {}; if (o && typeof o === 'object') for (const id in o) if (VALID[kind](o[id])) { if (o[id].id == null) o[id].id = id; out[id] = o[id]; } return out; }
const S = { shows: sane('shows', LS.get('shows')), games: sane('games', LS.get('games')), films: sane('films', LS.get('films')), tab: 'serie', seg: { serie: 'vedere', film: 'fcoll', giochi: 'collezione' }, sh: { film: { q: '', filter: 'all', sort: 'rate', limit: 50 }, giochi: { q: '', filter: 'all', sort: 'rate', limit: 50 } }, upto: LS.get('upto') !== false };
const dirty = Object.assign({ shows: {}, games: {}, films: {} }, LS.get('dirty'));
const KINDS = ['shows', 'games', 'films'];
const cloud = { cols: {}, ready: {}, pending: {}, wait: 0, timer: 0, boot: false, base: {}, ibase: { games: {}, films: {} }, q: [], run: 0, rej: {}, full: false, code: '', evT: 0 };
// Ultimi visti noti come sincronizzati, per serie. All'avvio valgono quelli della copia locale non modificata.
// Per film e giochi la base sono le date (partite, visioni ripetute) dell'ultima copia sincronizzata: alla fusione dicono quali sono state aggiunte o tolte qui.
const itemBase = d => { const b = {}; if (d && Array.isArray(d.plays)) b.plays = d.plays.slice(); if (d && Array.isArray(d.re)) b.re = d.re.slice(); if (d && d.pl && typeof d.pl === 'object') b.pl = Object.assign({}, d.pl); return b; };
// Versioni. Ogni scrittura porta un identificativo (rv) e quelli delle versioni da cui discende (rh, i più recenti prima, al massimo RHMAX).
// Servono a riconoscere, quando arriva un documento remoto, se discende dalla versione che conosciamo (si prende com'è), se è l'eco di una
// nostra scrittura, o se un altro dispositivo ha scritto partendo da una versione più vecchia: in quel caso le due copie si fondono (mergeDoc)
// con la base dell'antenato comune, se la ricordiamo (cloud.anc: le ultime tre basi note per documento). '0' sta per "documento senza versione".
// cloud.ver tiene la versione sincronizzata più recente di ogni documento, anche se un Annulla rimette nello stato una copia più vecchia.
const RHMAX = 16, newRv = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);
const verOf = d => ({ rv: d && typeof d.rv === 'string' && d.rv ? d.rv : '0', rh: d && Array.isArray(d.rh) ? d.rh.filter(x => typeof x === 'string').slice(0, RHMAX) : [] });
const baseOf = (kind, d) => kind === 'shows' ? Object.assign({}, d.watched) : itemBase(d);
cloud.ver = {}; cloud.anc = {};
// d è la copia appena nota come presente nel db (null: cancellata): aggiorna base, versione, antenati e la base accanto al "dirty"
function rebase(kind, id, d) {
  const key = kind + '/' + id;
  if (!d) { if (kind === 'shows') delete cloud.base[id]; else delete cloud.ibase[kind][id]; delete cloud.ver[key]; delete cloud.anc[key]; return; }
  const b = baseOf(kind, d), v = verOf(d);
  if (kind === 'shows') cloud.base[id] = b; else cloud.ibase[kind][id] = b;
  cloud.ver[key] = v;
  const a = cloud.anc[key] || (cloud.anc[key] = []);
  if (!a.length || a[0][0] !== v.rv) { a.unshift([v.rv, b]); if (a.length > 3) a.length = 3; } else a[0][1] = b;
  if (dirty[kind][id]) dirty[kind][id] = kind === 'shows' ? { w: b } : { b };
}
// base dell'antenato comune più recente tra la versione remota e la nostra; undefined se non la ricordiamo
function ancBase(key, rv, lv) {
  const mine = [lv.rv].concat(lv.rh), a = cloud.anc[key] || [];
  for (const x of [rv.rv].concat(rv.rh)) if (mine.includes(x)) { const e = a.find(y => y[0] === x); return e ? e[1] : undefined; }
  return undefined;
}
const markBase = m => m && typeof m === 'object' ? (m.w && typeof m.w === 'object' ? m.w : m.b && typeof m.b === 'object' ? m.b : null) : null;
for (const k of KINDS) for (const id in S[k]) { if (dirty[k][id]) cloud.ver[k + '/' + id] = verOf(S[k][id]); else rebase(k, id, S[k][id]); }
// ---------- tempi per elemento ----------
// Il database tiene solo l'ultima scrittura di ogni documento, e chi scrive non sa che cosa sovrascrive. Per questo ogni elemento porta il tempo
// della propria ultima modifica: la fusione (fuse) è un'unione in cui per ciascuno vince il più recente, quindi dà lo stesso risultato in qualunque
// ordine arrivino le copie e chi si accorge che manca qualcosa di suo lo riscrive. save() ricava i tempi dalle differenze: i moduli non devono saperlo.
//   serie     wt { stagione: "tempo+quanti.giorno,…" } (+ visto, - tolto, _ mai toccato; il giorno solo se conta nel registro degli episodi)
//             ft { r voto, n nota, h pausa, t titolo, l ultima attività, m stagioni e dati, altri campi col loro nome }
//   film, giochi  ft { s visto/desiderio, p immagine, altri campi col loro nome }, ret { data di revisione: tempo, negativo se tolta }
//   titolo tolto  { x: 1, dt } oppure, se si è solo spento lo stato, { x: 1, ft… }: un segno al posto del documento (TB), che le versioni di prima ignorano
// Un documento senza questi campi resta valido: tempo zero, e lì vale la fusione di prima (mergeDoc).
const OBJ = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
const CLK = (...p) => Math.max(Date.now(), ...p.map(x => Math.abs(Number(x) || 0) + 1)); // sempre dopo ciò che sostituisce, anche con l'orologio indietro
const canonDoc = d => JSON.stringify(d, (k, v) => k === 'rv' || k === 'rh' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, q) => { o[q] = v[q]; return o; }, {}) : v);
const TB = OBJ(LS.get('tomb')); let tbCh = false; // titoli tolti: 'tipo/id' -> segno
const tombKeep = () => { if (tbCh) { tbCh = false; LS.set('tomb', TB); } };
const bury = (kind, id, d) => { TB[kind + '/' + id] = d; tbCh = true; }, dig = (kind, id) => { if (TB[kind + '/' + id]) { delete TB[kind + '/' + id]; tbCh = true; } };
{ const old = Date.now() - 90 * 864e5; for (const k in TB) if (!TB[k] || typeof TB[k] !== 'object' || ((TB[k].dt || TB[k].t || 0) < old && !dirty[k.split('/')[0]][k.slice(k.indexOf('/') + 1)])) { delete TB[k]; tbCh = true; } }
// un "da inviare" senza titolo e senza segno: al primo avvio dopo la versione senza segni è un titolo tolto; poi è solo un titolo che la memoria piena
// non ha salvato qui, e non deve cancellare quello dell'altro telefono
{ const old = !LS.get('tomb'); for (const k of KINDS) { for (const id in S[k]) dig(k, id); for (const id in dirty[k]) if (!S[k][id] && !TB[k + '/' + id]) { if (old) bury(k, id, { x: 1, dt: Date.now() }); else delete dirty[k][id]; } } if (old) tbCh = true; }
tombKeep();
const dayNum = d => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5), numDay = n => new Date(n * 864e5).toISOString().slice(0, 10);
// episodi: un segno per episodio { t tempo, v visto, c conta nel registro, d giorno }, null se mai toccato
function wtRead(d) {
  const out = {}, w = OBJ(d && d.watched), wt = OBJ(d && d.wt);
  for (const sn of new Set([...Object.keys(w), ...Object.keys(wt)])) {
    const s = String(w[sn] || ''), a = [];
    if (typeof wt[sn] === 'string') for (const m of wt[sn].matchAll(/([a-z0-9]*)([-+_])(\d+)(?:\.([a-z0-9]+))?/g)) { const k = m[2] === '_' ? null : { t: parseInt(m[1], 36) || 0, v: m[2] === '+', c: !!m[4], d: m[4] ? parseInt(m[4], 36) : 0 }; for (let n = Math.min(+m[3], 1000); n > 0; n--) a.push(k); }
    while (a.length < s.length) a.push(null);
    // visti e segni non concordano: li ha cambiati una versione di prima, subito dopo il segno. Ogni telefono ricava lo stesso
    a.forEach((k, i) => { if (k && k.v !== (s[i] === '1')) a[i] = { t: k.t + 1, v: !k.v, c: false, d: 0 }; });
    out[sn] = a;
  }
  return out;
}
function wtPut(d, T) {
  const out = {}; let any = false;
  for (const sn of Object.keys(T).sort((a, b) => a - b)) {
    const a = T[sn], runs = []; let n = a.length; while (n && !a[n - 1]) n--;
    for (let i = 0; i < n; i++) { const k = a[i], q = k ? k.t.toString(36) + (k.v ? '+' : '-') : '_', z = k && k.c ? '.' + k.d.toString(36) : '', l = runs[runs.length - 1]; if (l && l[0] === q && l[2] === z) l[1]++; else runs.push([q, 1, z]); }
    if (runs.length) { out[sn] = runs.map(x => x.join('')).join(','); any = true; }
  }
  if (any) d.wt = out; else delete d.wt;
}
// Registro degli episodi (wlog): quelli segnati con il loro giorno si contano dai segni, il resto (wlRest) viene da prima dei segni.
const wlGood = w => { const o = {}; for (const k in OBJ(w)) if (/^\d{4}-\d{2}(-\d{2})?$/.test(k) && w[k] > 0) o[k] = Math.floor(w[k]); return o; };
const wlSum = w => { let n = 0; w = wlGood(w); for (const k in w) n += w[k]; return n; };
const wlEach = (T, f) => { for (const sn in T) for (const k of T[sn]) if (k && k.v && k.c) f(numDay(k.d)); };
function wlRest(wlog, T) { const w = wlGood(wlog); wlEach(T, d => { const k = w[d.slice(0, 7)] ? d.slice(0, 7) : d; if (w[k]) w[k]--; }); return wlGood(w); }
function wlJoin(a, b) {
  const wl = Object.assign({}, a); for (const k in b) wl[k] = Math.max(Number(wl[k]) || 0, Number(b[k]) || 0);
  // un mese già compattato (AAAA-MM) su una copia e ancora a giorni sull'altra: resta il mese, col valore più alto tra il suo e la somma dei giorni
  for (const k in wl) if (/^\d{4}-\d{2}$/.test(k)) { let sum = 0; for (const d in wl) if (d.length === 10 && d.startsWith(k + '-')) { sum += Number(wl[d]) || 0; delete wl[d]; } wl[k] = Math.max(Number(wl[k]) || 0, sum); }
  return wl;
}
// riscrive in d segni, registro e fine stagione a partire dai segni degli episodi
function wtApply(d, T, rest) {
  wtPut(d, T);
  const w = Object.assign({}, rest); wlEach(T, x => { const k = w[x.slice(0, 7)] ? x.slice(0, 7) : x; w[k] = (w[k] || 0) + 1; });
  let ks = Object.keys(w).filter(k => k.length === 10).sort(); const cm = today().slice(0, 7);
  while (ks.length > 400 && ks[0].slice(0, 7) < cm) { const m = ks[0].slice(0, 7); let n = 0; ks = ks.filter(k => { if (!k.startsWith(m)) return true; n += w[k]; delete w[k]; return false; }); w[m] = (w[m] || 0) + n; }
  if (Object.keys(w).length) d.wlog = w; else delete d.wlog;
  const dn = Object.assign({}, OBJ(d.done));
  for (const s of Array.isArray(d.seasons) ? d.seasons : []) {
    const a = T[s.n]; if (!a) continue; let best = null, off = false;
    for (let i = 0; i < s.eps; i++) { const k = a[i]; if (!k) { if (String(OBJ(d.watched)[s.n] || '')[i] !== '1') off = true; continue; } if (!k.v) { off = true; delete dn[s.n]; } else { const g = k.d || dayNum(iso(new Date(k.t))); if (!best || g > best.g || (g === best.g && k.t > best.t)) best = { g, t: k.t, c: k.c }; } }
    if (!off && best && best.c) dn[s.n] = numDay(best.g);
  }
  if (Object.keys(dn).length) d.done = dn; else delete d.done;
}
// ultimo stato visto di ogni serie: dalle differenze save() capisce che cosa è cambiato
const SMETA = ['orig', 'year', 'network', 'source', 'seasons', 'status', 'next', 'est', 'manual', 'img', 'imdb', 'tvmaze'], SGRP = { r: ['rate'], n: ['note'], h: ['hold', 'holdAt'], t: ['title'], l: ['last'], m: SMETA.concat('updated', 'imp') };
const SKNOW = new Set(['id', 'added', 'watched', 'wt', 'ft', 'dt', 'wlog', 'done', 'mt', 'rv', 'rh'].concat(...Object.values(SGRP)));
const jv = v => v == null || v === '' ? '' : typeof v === 'object' ? canonDoc(v) : typeof v + v;
const pers = {}, persOf = s => {
  const v = { r: jv(s.rate), n: jv(s.note), h: (s.hold || '') + (s.holdAt || ''), t: s.title, l: s.last || '' };
  for (const k in s) if (!SKNOW.has(k)) v['.' + k] = jv(s[k]);
  return { o: s, v, m: SMETA.map(k => s[k]), w: Object.assign({}, s.watched), wt: s.wt, wlog: s.wlog, ft: OBJ(s.ft), dt: s.dt, mt: s.mt, last: s.last };
};
function persAll() { for (const id in pers) if (!S.shows[id]) delete pers[id]; for (const id in S.shows) if (!pers[id] || pers[id].o !== S.shows[id]) pers[id] = persOf(S.shows[id]); }
let joinId = ''; // durante la fusione di due schede della stessa serie: quella che resta (dedupe)
let wtHint = null; // durante un Annulla: i segni di prima, per rimettere un episodio nel giorno in cui era stato visto davvero
function persStamp(id) {
  const s = S.shows[id], was = pers[id];
  if (!s) { if (was) { const d = { x: 1, dt: CLK(lastTouch('shows', { ft: was.ft, watched: was.w, wt: was.wt, mt: was.mt, last: was.last })) }; if (joinId) d.j = joinId; bury('shows', id, d); delete pers[id]; } return; }
  const now = persOf(s), ft = {}, T = wtRead(s);
  const tb = !was && TB['shows/' + id];
  if (tb) { // rimessa con Annulla (una serie aggiunta da capo ha un altro id): tiene i suoi tempi, così ciò che l'altro ha segnato intanto non perde
    if (tb.dt) s.dt = tb.dt; dig('shows', id);
  } else if (!was) { // nuova
    const t = CLK(), on = { t, v: true, c: false, d: 0 };
    for (const g in now.v) if (now.v[g]) ft[g] = t; ft.m = t;
    for (const sn in T) T[sn].forEach((k, i) => { if (!k && String(s.watched[sn])[i] === '1') T[sn][i] = on; });
    s.ft = ft; wtApply(s, T, wlRest(s.wlog, wtRead(s)));
  } else {
    Object.assign(ft, was.ft); if (was.dt) s.dt = was.dt;
    for (const g of new Set([...Object.keys(now.v), ...Object.keys(was.v)])) if ((now.v[g] || '') !== (was.v[g] || '')) ft[g] = CLK(ft[g], s.dt);
    if (now.m.some((v, i) => v !== was.m[i])) ft.m = CLK(ft.m, s.dt);
    const P = wtRead({ watched: was.w, wt: was.wt }), own = s.wt !== was.wt, t = CLK(s.dt), cnt = wlSum(s.wlog) > wlSum(was.wlog), dn = dayNum(today());
    let ch = own;
    for (const sn of new Set([...Object.keys(P), ...Object.keys(OBJ(s.watched))])) {
      const p = P[sn] || [], w = String(OBJ(s.watched)[sn] || ''), pw = String(was.w[sn] || ''), a = [];
      for (let i = 0; i < Math.max(p.length, w.length); i++) {
        const v = w[i] === '1', k = p[i] || null; a[i] = k; if (v === (pw[i] === '1')) continue;
        const o = own && T[sn] && T[sn][i], H = v && wtHint ? (wtHint[sn] || [])[i] || { c: false, d: 0 } : null; ch = true;
        a[i] = o && o.v === v && o.t > (k ? k.t : 0) ? o : { t: k && k.t >= t ? k.t + 1 : t, v, c: v && (H ? H.c : cnt), d: v ? (H ? H.d : cnt ? dn : 0) : 0 };
      }
      P[sn] = a;
    }
    if (Object.keys(ft).length) s.ft = ft; else delete s.ft;
    if (ch) wtApply(s, P, wlRest(was.wlog, wtRead({ watched: was.w, wt: was.wt })));
  }
  pers[id] = persOf(s);
}
// film e giochi: stesso principio, campo per campo
const IGRP = { own: 's', wish: 's', pic: 'p', picUrl: 'p' }, IKEYS = { s: ['own', 'wish'], p: ['pic', 'picUrl'] };
const ISKIP = new Set(['id', 'name', 'year', 't', 'rv', 'rh', 'ft', 'ret', 'dt', 'x', 'pl', 're', 'tvl', 'tvp']), IKNOW = new Set(['own', 'wish', 'rate', 'note', 'seen', 'pmin', 'pmax', 'mins', 'playsX', 'info', 'custom', 'pic', 'picUrl']); // tvl e tvp li fonde tavolo.js
const itk = { games: {}, films: {} };
function itOf(d) {
  const v = {}; for (const k in d) if (!ISKIP.has(k)) { const g = IGRP[k]; if (!g) v[k] = jv(d[k]); }
  v.s = (d.own ? 'v' : '') + (d.wish ? 'd' : ''); if (d.pic || d.picUrl) v.p = jv(d.pic) + jv(d.picUrl);
  return { o: d, v, ft: OBJ(d.ft), ret: OBJ(d.ret), re: Array.isArray(d.re) ? d.re.slice() : [], dt: d.dt, t: d.t };
}
function itAll(kind) { const K = itk[kind]; for (const id in K) if (!S[kind][id]) delete K[id]; for (const id in S[kind]) if (!K[id] || K[id].o !== S[kind][id]) K[id] = itOf(S[kind][id]); }
let itBack = false; // Annulla rimette un titolo tolto del tutto: tiene i suoi tempi
let itTouch = null, itSoft = false; // campi scelti adesso da chi usa l'app anche se il valore non cambia; stato spento (setItem) invece di titolo tolto
function itStamp(kind, id) {
  const g = S[kind][id], was = itk[kind][id], key = kind + '/' + id;
  if (!g) {
    if (!was) return;
    const t = CLK(lastTouch(kind, was.o), lastTouch(kind, was)), k = kind === 'games' ? PLK.get(String(id)) : null;
    if (itSoft) {
      const ft = Object.assign({}, was.ft), ret = {}, d = { x: 1, t, ft }; for (const q in was.v) if (was.v[q]) ft[q] = t; for (const q of itTouch || []) ft[q] = t;
      for (const q in was.ret) ret[q] = -Math.abs(was.ret[q]); for (const q of was.re) ret[q] = -t;
      if (Object.keys(ret).length) d.ret = ret; if (was.dt) d.dt = was.dt; if (k && k.size) d.pl = plOut(plAlign(k, {}));
      bury(kind, id, d);
    } else bury(kind, id, { x: 1, dt: t });
    delete itk[kind][id]; return;
  }
  const tb = TB[key]; if (!was && tb && !tb.ft && itBack) { g.t = CLK(tb.dt, g.t); dig(kind, id); if (kind === 'games') PLK.set(String(id), plOf(g)); itk[kind][id] = itOf(g); return; }
  const p = was || { v: {}, ft: OBJ(tb && tb.ft), ret: OBJ(tb && tb.ret), re: [], dt: tb && tb.dt }, n = itOf(g), ft = Object.assign({}, p.ft), ret = Object.assign({}, p.ret);
  if (tb) { if (kind === 'games' && tb.pl) PLK.set(String(id), plRead(tb.pl)); dig(kind, id); }
  for (const q of new Set([...Object.keys(n.v), ...Object.keys(p.v)])) if ((n.v[q] || '') !== (p.v[q] || '') || (itTouch && itTouch.has(q))) ft[q] = CLK(ft[q], p.dt);
  const A = new Set(n.re), B = new Set(p.re); for (const d of A) if (!B.has(d)) ret[d] = CLK(ret[d], p.dt); for (const d of B) if (!A.has(d)) ret[d] = -CLK(ret[d], p.dt);
  if (Object.keys(ft).length) g.ft = ft; else delete g.ft;
  if (Object.keys(ret).length) g.ret = ret; else delete g.ret;
  if (p.dt) g.dt = p.dt; else delete g.dt;
  itk[kind][id] = itOf(g);
}
// ora dell'ultima cosa fatta da qualcuno su un titolo (gli aggiornamenti automatici di stagioni e date non contano)
function lastTouch(kind, d) {
  let m = Number(d.t) || 0; const ft = OBJ(d.ft), ret = OBJ(d.ret); for (const g in ft) if (kind !== 'shows' || g !== 'm') m = Math.max(m, Number(ft[g]) || 0); for (const g in ret) m = Math.max(m, Math.abs(ret[g]) || 0);
  if (kind === 'shows') { m = Math.max(m, d.mt || 0, d.last || 0); const T = wtRead(d); for (const sn in T) for (const k of T[sn]) if (k && k.t > m) m = k.t; }
  return m;
}
// da chiamare quando un documento è cambiato in memoria senza passare da save(): i tempi si ricavano qui
function stampDoc(kind, id) { if (kind === 'shows') persStamp(id); else { itStamp(kind, id); if (kind === 'games') plStamp(id); } }
// Fusione per elemento di due copie. L è il risultato di prima (mergeDoc, o la copia remota): vale per ciò che non ha un tempo.
function fuse(kind, r, l, L) {
  const o = Object.assign({}, L), fr = OBJ(r.ft), fl = OBJ(l.ft), ft = {}, tj = (a, b) => (r[a] || 0) > (l[a] || 0) ? r : (r[a] || 0) < (l[a] || 0) ? l : null;
  const take = (W, ks) => { for (const k of ks) { if (k in W) o[k] = W[k]; else delete o[k]; } };
  const a = kind === 'shows' ? persOf(r) : itOf(r), b = kind === 'shows' ? persOf(l) : itOf(l);
  for (const g of new Set([...Object.keys(a.v), ...Object.keys(b.v), ...Object.keys(fr), ...Object.keys(fl)])) {
    const x = Number(fr[g]) || 0, y = Number(fl[g]) || 0, va = a.v[g] || '', vb = b.v[g] || ''; if (x || y) ft[g] = Math.max(x, y);
    if (g === 'plays' || (g !== 'm' && va === vb) || (!x && !y)) continue;
    const W = x > y ? r : x < y ? l : g === 'm' ? tj('updated') : tj(kind === 'shows' ? 'mt' : 't') || (va > vb ? r : l); if (!W) continue;
    const ks = kind === 'shows' ? SGRP[g] || [g.slice(1)] : IKEYS[g] || [g];
    // un campo di un altro modulo che la sua fusione ha già unito (diverso da tutte e due le copie) resta com'è
    if (ks.length === 1 && (kind === 'shows' ? g[0] === '.' : !IKNOW.has(ks[0])) && ks[0] in o) { const q = jv(o[ks[0]]); if (q !== va && q !== vb) continue; }
    take(W, ks);
  }
  if (Object.keys(ft).length) o.ft = ft; else delete o.ft;
  const dt = Math.max(r.dt || 0, l.dt || 0); if (dt) o.dt = dt;
  if (kind === 'shows') {
    const A = wtRead(r), B = wtRead(l), T = {}, w = {}; let any = false;
    for (const sn of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const p = A[sn] || [], q = B[sn] || [], z = String(OBJ(L.watched)[sn] || ''); T[sn] = []; let s = '';
      for (let i = 0; i < Math.max(p.length, q.length, z.length); i++) {
        const x = p[i], y = q[i], k = !x ? y || null : !y ? x : x.t !== y.t ? (x.t > y.t ? x : y) : x.v !== y.v ? (x.v ? x : y) : x.c !== y.c ? (x.c ? x : y) : x.d <= y.d ? x : y;
        T[sn][i] = k; if (k) any = true; s += (k ? k.v : z[i] === '1') ? '1' : '0';
      }
      w[sn] = s;
    }
    if (any) { o.watched = w; if (r.done && l.done) { const dn = Object.assign({}, OBJ(L.done)); for (const k in l.done) if (!dn[k]) dn[k] = l.done[k]; o.done = dn; } wtApply(o, T, wlJoin(wlRest(r.wlog, A), wlRest(l.wlog, B))); }
    const mt = Math.max(r.mt || 0, l.mt || 0); if (mt) o.mt = mt;
    return o;
  }
  const rt = d => { const m = new Map(), re = new Set(Array.isArray(d.re) ? d.re : []), q = OBJ(d.ret); for (const k in q) { const t = Number(q[k]) || 0; m.set(k, (t > 0) === re.has(k) ? t : (Math.abs(t) + 1) * (t > 0 ? -1 : 1)); } return m; };
  const A = rt(r), B = rt(l), re = new Set(Array.isArray(o.re) ? o.re : []), ret = {};
  for (const k of new Set([...A.keys(), ...B.keys()])) { const x = A.get(k) || 0, y = B.get(k) || 0, t = Math.abs(x) > Math.abs(y) || (Math.abs(x) === Math.abs(y) && x > y) ? x : y; ret[k] = t; if (t > 0) re.add(k); else re.delete(k); }
  let list = [...re].sort().slice(-30); if (kind === 'films' && !o.own) { list = []; delete o.seen; }
  const left = new Set(list); for (const k in ret) if (ret[k] > 0 && !left.has(k)) ret[k] = -(ret[k] + 1);
  if (list.length) o.re = list; else delete o.re;
  if (Object.keys(ret).length) o.ret = ret; else delete o.ret;
  const t = Math.max(r.t || 0, l.t || 0); if (t) o.t = t;
  return o;
}
// rimette un titolo tolto, com'era
function putBack(kind, id, d) { S[kind][id] = Object.assign(clone(d), { t: Date.now() }); itBack = true; try { save(kind, id); } finally { itBack = false; } }
// Annulla su film e giochi: torna indietro solo ciò che quell'azione aveva cambiato; quello che nel frattempo ha fatto l'altro telefono resta.
function undoItem(kind, id, prev, post) {
  const cur = S[kind][id], J = x => JSON.stringify(x === undefined ? null : x);
  if (!prev) { delete S[kind][id]; save(kind, id); return; }
  if (!cur || !post) { putBack(kind, id, prev); return; }
  const o = Object.assign({}, cur, { t: Date.now() }), L = x => Array.isArray(x) ? x : [];
  for (const k of new Set([...Object.keys(prev), ...Object.keys(post)])) {
    if (['t', 'rv', 'rh', 'ft', 'ret', 'dt', 'pl', 'id'].includes(k) || J(prev[k]) === J(post[k])) continue;
    if (k === 'plays' || k === 're') {
      const a = L(cur[k]).slice(), more = L(prev[k]).slice(); for (const d of L(post[k])) { const i = more.indexOf(d); if (i >= 0) more.splice(i, 1); else { const j = a.indexOf(d); if (j >= 0) a.splice(j, 1); } }
      const v = a.concat(more).sort(); if (v.length) o[k] = v; else delete o[k];
    } else if (J(cur[k]) === J(post[k])) { if (k in prev) o[k] = clone(prev[k]); else delete o[k]; }
  }
  S[kind][id] = o; save(kind, id);
}
persAll(); itAll('games'); itAll('films');
const unboot = () => { if (cloud.boot) { cloud.boot = false; render(true); } };
const dirtyAny = () => KINDS.some(k => Object.keys(dirty[k]).length > 0);
// Limite dei documenti del db (25.000 in tutto): chi sta per scrivere molti titoli chiede prima docBudget(quanti).
const DOCMAX = 25000, DOCSOFT = 24000;
function docBudget(extra) {
  const used = KINDS.reduce((a, k) => a + Object.keys(S[k]).length, 0), left = Math.max(0, DOCSOFT - used);
  return { used, max: DOCMAX, soft: DOCSOFT, left, ok: used + (Number(extra) || 0) <= DOCSOFT };
}
const DOCFULL = 'Troppi titoli: Ripiano ne conserva al massimo 25.000.';

function setSync(s, n) {
  const el = $('sync'); el.dataset.s = s;
  el.textContent = { ok: 'Sincronizzato', local: 'Salvato solo su questo dispositivo', loading: 'Carico i tuoi dati…', slow: 'Dati non raggiungibili: potrebbero non essere aggiornati', err: 'Salvataggio non riuscito: tocca per riprovare',
    full: 'Spazio esaurito: ' + (n === 1 ? '1 titolo resta' : num(n || 0) + ' titoli restano') + ' solo su questo dispositivo', rej: (n === 1 ? '1 titolo non salvato' : num(n || 0) + ' titoli non salvati') + ' online: tocca per riprovare' }[s];
}
// Il documento diventa "dirty". La prima volta si conserva accanto la base dell'ultima copia sincronizzata ({ w } visti delle serie,
// { b } date di film e giochi): alla fusione dice che cosa è stato cambiato qui, tolto compreso. Il vecchio valore 1 resta valido.
// Dopo una scrittura riuscita la versione nuova va salvata insieme al documento, prima di togliere il segno "dirty": altrimenti, ricaricando,
// una nostra scrittura arrivata in ritardo sembrerebbe più nuova della copia locale e ne cancellerebbe le modifiche.
const verCh = {}; let keepT = 0;
function dirtyKeep() { clearTimeout(keepT); keepT = 0; for (const k in verCh) { delete verCh[k]; LS.set(k, S[k]); } LS.set('dirty', dirty); }
const keepSoon = () => { if (!keepT) keepT = setTimeout(dirtyKeep, 1000); };
function save(kind, id) {
  stampDoc(kind, id); tombKeep();
  LS.set(kind, S[kind]); delete verCh[kind];
  if (!dirty[kind][id]) dirty[kind][id] = kind === 'shows' ? (cloud.base[id] ? { w: cloud.base[id] } : 1) : (cloud.ibase[kind] && cloud.ibase[kind][id] ? { b: cloud.ibase[kind][id] } : 1);
  dirtyKeep();
  const key = kind + '/' + id, p = cloud.pending[key];
  delete cloud.rej[key]; // il documento è cambiato: una scrittura rifiutata prima si può ritentare
  if (p) p.again = true; else push(kind, id); // scrittura in corso: riparte da sola con il contenuto nuovo
}
// Scritture verso il db: una sola per documento, al massimo WMAX insieme; le altre aspettano in coda (cloud.q) con la loro voce in cloud.pending.
// Esiti: riuscita; guasto passeggero (rete): il documento resta "dirty", la coda si svuota e riparte l'unico timer di ritentativo;
// rifiuto del db (REJECT: spazio esaurito, documento non valido): niente ritentativi automatici, il documento resta "dirty" e segnato in cloud.rej
// finché non cambia o l'utente tocca "riprova". Con lo spazio esaurito (cloud.full) i documenti mai salvati non partono nemmeno; modifiche e cancellazioni sì.
const WMAX = 6, REJECT = ['quota_exceeded', 'invalid_argument'];
const synced = (kind, id) => !!(kind === 'shows' ? cloud.base[id] : cloud.ibase[kind] && cloud.ibase[kind][id]);
const blocked = (kind, id) => !!cloud.rej[kind + '/' + id] || (cloud.full && !!S[kind][id] && !synced(kind, id));
function push(kind, id) {
  // finché non è arrivato il primo snapshot non si scrive: il documento resta "dirty" e viene fuso in applySnap
  const col = cloud.cols[kind]; if (!col || !cloud.ready[kind]) return;
  const key = kind + '/' + id;
  if (cloud.pending[key] || blocked(kind, id)) return;
  const p = cloud.pending[key] = { again: false, kind, id, queued: false };
  if (cloud.run >= WMAX) { p.queued = true; cloud.q.push(key); return; }
  runPush(key, p);
}
function pump() {
  while (cloud.run < WMAX && cloud.q.length) {
    const key = cloud.q.shift(), p = cloud.pending[key]; if (!p || !p.queued) continue;
    if (blocked(p.kind, p.id)) { delete cloud.pending[key]; continue; }
    runPush(key, p);
  }
}
function runPush(key, p) {
  const kind = p.kind, id = p.id, col = cloud.cols[kind];
  p.queued = false; cloud.run++;
  (async () => {
    let ok = false, sent = null, gone = false, code = '';
    try {
      do {
        p.again = false;
        const v = S[kind][id], ref = col.doc(String(id)), tb = !v && TB[key];
        sent = v ? clone(v) : null; gone = !v;
        if (tb) { // titolo tolto: si scrive il segno, così l'altro telefono sa quando è successo. Se il db non lo accetta, si cancella e basta
          p.sent = Object.assign(clone(tb), { rh: ['0'], rv: newRv() });
          try { await ref.set(p.sent); } catch (e) { if (!['error', 'invalid_argument'].includes(e && e.code)) throw e; await ref.delete(); }
          rebase(kind, id, null);
        } else if (sent) {
          // la versione nuova discende dall'ultima sincronizzata: a quel punto lo stato locale ha già dentro l'ultimo remoto noto (applySnap)
          const lv = cloud.ver[key] || verOf(v);
          sent.rh = [lv.rv].concat(lv.rh).slice(0, RHMAX); sent.rv = newRv(); p.sent = sent;
          await ref.set(sent);
          const cur = S[kind][id]; if (cur) { cur.rh = sent.rh.slice(); cur.rv = sent.rv; verCh[kind] = 1; }
          rebase(kind, id, sent);
        } else { p.sent = null; await ref.delete(); rebase(kind, id, null); }
      } while (p.again);
      ok = true;
    } catch (e) { code = String((e && e.code) || 'error'); }
    delete cloud.pending[key]; cloud.run--;
    if (ok) {
      delete dirty[kind][id]; delete cloud.rej[key]; keepSoon();
      // una cancellazione riuscita libera posto: i titoli rimasti fuori per lo spazio ripartono
      if (gone && cloud.full) { cloud.full = false; for (const k in cloud.rej) if (cloud.rej[k] === 'quota_exceeded') delete cloud.rej[k]; setTimeout(flush, 0); }
      if (!dirtyAny()) { clearTimeout(cloud.timer); cloud.timer = 0; cloud.wait = 0; cloud.code = ''; }
    } else if (REJECT.includes(code)) {
      cloud.rej[key] = code; cloud.code = code;
      if (code === 'quota_exceeded' && sent) cloud.full = true;
    } else {
      // guasto passeggero: inutile far fallire uno per uno i documenti in coda
      for (const k of cloud.q.splice(0)) delete cloud.pending[k];
      cloud.code = code; setSync('err'); retryLater();
    }
    pump(); syncShow();
  })();
}
// Stato a schermo dopo ogni scrittura finita, e avviso per i moduli (evento "ripiano:sync" su window, al massimo ogni 150 ms).
function syncShow() {
  if (!cloud.evT) cloud.evT = setTimeout(() => { cloud.evT = 0; try { dispatchEvent(new CustomEvent('ripiano:sync', { detail: syncState() })); } catch (e) {} }, 150);
  if (!dirtyAny()) { setSync('ok'); return; }
  if (cloud.run || cloud.q.length || cloud.timer) return;
  const st = syncState();
  if (st.rejected) setSync(cloud.full ? 'full' : 'rej', st.rejected);
}
// Per i moduli: quanti documenti non sono ancora nel db (dirty), quanti il db ha rifiutato (rejected), quante scritture sono in corso o in coda (writing).
// saved(kind, id) dice se quel documento è davvero salvato online.
function syncState() {
  let nd = 0, rej = 0; const by = { shows: 0, games: 0, films: 0 };
  for (const k of KINDS) for (const id in dirty[k]) { nd++; by[k]++; if (blocked(k, id)) rej++; }
  return { ready: KINDS.every(k => !!cloud.ready[k]), dirty: nd, byKind: by, rejected: rej, writing: cloud.run + cloud.q.length, full: cloud.full, code: cloud.code, retrying: !!cloud.timer, saved: (kind, id) => !!cloud.ready[kind] && !dirty[kind][id] };
}
// Un solo timer per tutti i documenti rimasti indietro: 3 s, poi il doppio a ogni giro fallito, fino a 60 s.
// Riprovare a mano non lo riarma e non allunga l'attesa.
function retryLater() {
  if (cloud.timer) return;
  cloud.wait = Math.min((cloud.wait || 1500) * 2, 60000);
  cloud.timer = setTimeout(() => { cloud.timer = 0; flush(); }, cloud.wait);
}
function flush() { for (const k of KINDS) for (const id in dirty[k]) push(k, id); syncShow(); }
// "Riprova" a mano: anche i documenti rifiutati tornano in gioco (al più WMAX scritture se lo spazio è ancora esaurito).
function retryNow() { cloud.full = false; cloud.rej = {}; cloud.code = ''; flush(); }
// Date di partite e visioni ripetute: con la base è una fusione a tre vie per numero di occorrenze (remoto + aggiunte locali - tolte locali),
// senza base l'unione. uniq: una data vale una volta sola.
function mergeDates(r, l, b, uniq) {
  const A = x => Array.isArray(x) ? x.filter(v => typeof v === 'string') : [];
  const cnt = a => { const m = new Map(); for (const v of a) m.set(v, (m.get(v) || 0) + 1); return m; };
  r = A(r); l = A(l);
  const R = cnt(r), L = cnt(l), B = b ? cnt(A(b)) : null, out = [];
  for (const v of new Set(r.concat(l))) {
    let n = B ? (R.get(v) || 0) + (L.get(v) || 0) - (B.get(v) || 0) : Math.max(R.get(v) || 0, L.get(v) || 0);
    if (uniq) n = Math.min(n, 1);
    for (; n > 0; n--) out.push(v);
  }
  return out.sort();
}
// Partite con un codice ciascuna (campo pl: { codice: data, oppure 0 se tolta }). Le sole date non bastano: due date uguali su due telefoni possono
// essere la stessa partita o due diverse. Con i codici la fusione è un'unione in cui "tolta" vince sempre: stesso risultato in qualunque ordine.
// plays resta l'elenco delle date per tutto il resto dell'app; save() ricava i codici dalle differenze, così i moduli non devono saperlo.
const PLK = new Map(); // codici noti per gioco: un Annulla che rimette una copia vecchia non li fa dimenticare
const plDates = d => Array.isArray(d && d.plays) ? d.plays.filter(v => typeof v === 'string' && v) : [];
const plRead = o => { const m = new Map(); if (o && typeof o === 'object' && !Array.isArray(o)) for (const k in o) if (o[k] === 0 || typeof o[k] === 'string') m.set(k, o[k]); return m; };
const plJoin = (a, b) => { const m = new Map(a); for (const [k, v] of b) if (v === 0 || !m.has(k)) m.set(k, v); return m; };
const plOut = m => { const o = {}; for (const k of [...m.keys()].sort()) o[k] = m.get(k); return o; };
const plLive = m => [...m.values()].filter(v => v !== 0).sort();
// allinea i codici alle date. mine: le differenze sono modifiche fatte qui (codici nuovi); altrimenti vengono da un documento senza codici
// o di una versione precedente, e il codice dipende solo dal contenuto: ogni telefono ricava lo stesso.
function plAlign(m, d, mine) {
  m = new Map(m); const want = new Map(), have = new Map(), log = new Map();
  for (const v of plDates(d)) want.set(v, (want.get(v) || 0) + 1);
  for (const [k, v] of m) if (v !== 0) { if (!have.has(v)) have.set(v, []); have.get(v).push(k); }
  for (const x of Array.isArray(d && d.tvp) ? d.tvp : []) if (x && typeof x.i === 'string') log.set(x.i, x.x ? 0 : x.d); // una partita con i punti usa il codice dei suoi punti
  for (const v of new Set([...want.keys(), ...have.keys()])) {
    const ids = (have.get(v) || []).sort(); let n = (want.get(v) || 0) - ids.length;
    if (n < 0) { // si tolgono prima quelle i cui punti sono stati tolti, per ultime quelle con i punti
      const w = k => log.get(k) === 0 ? 0 : log.has(k) ? 2 : 1; ids.sort((a, b) => w(a) - w(b) || (a < b ? 1 : -1));
      for (const k of ids.slice(0, -n)) m.set(k, 0);
    }
    if (n > 0) for (const [k, x] of [...log].sort()) if (n > 0 && x === v && !m.has(k)) { m.set(k, v); n--; }
    for (let i = 0; n > 0; n--) { let k; if (mine) k = newRv(); else { while (m.has('L' + v + '#' + i)) i++; k = 'L' + v + '#' + i; } m.set(k, v); }
  }
  return m;
}
const plOf = (d, base) => plAlign(d && d.pl ? plRead(d.pl) : base ? plAlign(plRead(base.pl), base) : [], d);
function plKnow(id) { const g = S.games[id]; if (g && (g.pl || plDates(g).length)) PLK.set(String(id), plOf(g)); else PLK.delete(String(id)); }
function plKnowAll() { PLK.clear(); for (const id in S.games) plKnow(id); }
function plStamp(id) {
  const g = S.games[id], k = PLK.get(String(id)); if (!g) { PLK.delete(String(id)); return; }
  if (!k && !g.pl && !plDates(g).length) return;
  const m = plAlign(plJoin(k || [], plRead(g.pl)), g, true); g.pl = plOut(m); PLK.set(String(id), m);
}
const plSame = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
plKnowAll();
// Fusione al primo snapshot tra copia locale modificata e documento remoto.
// Con i visti di partenza (base) è a tre vie: l'episodio cambiato qui, segnato o tolto, vince; gli altri seguono il remoto.
// Senza base (documento reso "dirty" da una versione precedente) i visti si sommano.
function mergeDoc(kind, remote, local, base) {
  if (!VALID[kind](remote)) return local;
  if (kind !== 'shows') {
    // Film e giochi: stato (visto, desiderio, voto) dal documento più recente; partite e visioni ripetute si uniscono;
    // data di visione, nota e dati della serata restano quelli dell'altro se il più recente non li ha.
    const lNew = !((remote.t || 0) > (local.t || 0)), N = lNew ? local : remote, O = lNew ? remote : local, out = Object.assign({}, N);
    const gone = kind === 'films' && !N.own; // tolto dai visti: le date non tornano
    for (const k of gone ? ['note'] : ['note', 'seen', 'pmin', 'pmax', 'mins']) if (out[k] == null && O[k] != null) out[k] = O[k];
    const px = Math.max(Number(N.playsX) || 0, Number(O.playsX) || 0); if (px > 0) out.playsX = px;
    const b = base && typeof base === 'object' ? base : null;
    for (const [k, max, uniq] of [['plays', 500, false], ['re', 30, true]]) {
      if (remote[k] == null && local[k] == null) continue;
      const m = k === 're' && gone ? [] : mergeDates(remote[k], local[k], b ? b[k] || [] : null, uniq).slice(-max);
      if (m.length) out[k] = m; else delete out[k];
    }
    if (kind === 'games' && (remote.pl || local.pl || out.plays)) {
      const m = plJoin(plOf(remote, b), plOf(local, b)), v = plLive(m).slice(-500);
      if (m.size) out.pl = plOut(m); if (v.length) out.plays = v; else delete out.plays;
    }
    return out;
  }
  const newer = (remote.updated || 0) > (local.updated || 0) ? remote : local;
  const a = remote.watched || {}, b = local.watched || {}, w = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = String(a[k] || ''), y = String(b[k] || ''), z = base ? String(base[k] || '') : ''; let s = '';
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const r = x[i] === '1', l = y[i] === '1';
      s += (base ? (l !== (z[i] === '1') ? l : r) : r || l) ? '1' : '0';
    }
    w[k] = s;
  }
  const out = Object.assign({}, newer, { id: local.id, title: local.title, watched: w });
  const last = Math.max(remote.last || 0, local.last || 0); if (last) out.last = last;
  // [extra] dati personali: voto, nota e pausa si fondono uno per uno, ognuno con il proprio tempo (ft). Senza ft (documenti di prima)
  // vale mt, ma solo per chi quel dato ce l'ha: segnare un episodio (che può aggiornare mt) non cancella più voto e nota dell'altra copia.
  // Il registro degli episodi (wlog) si fonde giorno per giorno col valore più alto, le date di fine stagione (done) con la più vecchia.
  const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, fr = obj(remote.ft), fl = obj(local.ft), ft = {};
  for (const [g, keys] of [['r', ['rate']], ['n', ['note']], ['h', ['hold', 'holdAt']]]) {
    const tOf = (X, F) => Number(F[g]) || (!X.ft && keys.some(k => X[k] != null) ? X.mt || 0 : 0);
    let tr = tOf(remote, fr), tl = tOf(local, fl);
    if (!tr && !tl) { const has = X => keys.some(k => X[k] != null); tr = has(remote) ? 1 : 0; tl = has(local) ? (remote.mt || 0) > (local.mt || 0) && tr ? 0 : 2 : 0; } // nessun tempo noto: chi il dato ce l'ha; se entrambi, il più recente per mt
    const W = tr > tl ? remote : local;
    for (const k of keys) { if (W[k] != null) out[k] = W[k]; else delete out[k]; }
    const t = Math.max(Number(fr[g]) || 0, Number(fl[g]) || 0); if (t) ft[g] = t;
  }
  if (Object.keys(ft).length) out.ft = ft; else delete out.ft;
  const wl = wlJoin(obj(remote.wlog), obj(local.wlog));
  const dn = Object.assign({}, obj(remote.done)), ld = obj(local.done); for (const k in ld) if (!dn[k] || String(ld[k]) < String(dn[k])) dn[k] = ld[k];
  // una stagione che risulta completa solo dopo la fusione (un episodio qui, l'ultimo là) prende la data di oggi come fine
  const fullW = (X, sn) => { const v = String((X.watched || {})[sn.n] || ''); return v.length >= sn.eps && !v.slice(0, sn.eps).includes('0'); };
  for (const sn of Array.isArray(out.seasons) ? out.seasons : []) if (sn && !dn[sn.n] && fullW(out, sn) && !fullW(remote, sn) && !fullW(local, sn)) { const t = new Date(), z = n => String(n).padStart(2, '0'); dn[sn.n] = t.getFullYear() + '-' + z(t.getMonth() + 1) + '-' + z(t.getDate()); }
  if (Object.keys(wl).length) out.wlog = wl; else delete out.wlog;
  if (Object.keys(dn).length) out.done = dn; else delete out.done;
  const mt = Math.max(remote.mt || 0, local.mt || 0); if (mt) out.mt = mt;
  return out;
}
function sameDocs(a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; } }
// Ogni snapshot porta tutti i documenti del tipo. Per ognuno:
// - con modifiche locali in sospeso ("dirty" o scrittura in corso): se il remoto è l'eco di una nostra scrittura o la versione che già
//   conosciamo resta la copia locale; se è una versione nuova scritta da un altro dispositivo le due si fondono (a tre vie con la base)
//   e il risultato viene riscritto, così chi è rimasto indietro non cancella il lavoro dell'altro;
// - senza modifiche locali: si prende il remoto, tranne quando è stato scritto partendo da una versione più vecchia della nostra
//   (un dispositivo rimasto indietro ha sovrascritto la nostra ultima scrittura): se ricordiamo l'antenato comune si fonde e si riscrive.
// Dove gli elementi hanno il loro tempo decide fuse(); base e antenati servono solo per ciò che non ce l'ha. Un titolo tolto resta come segno (TB):
// torna solo se qualcuno ci ha fatto qualcosa dopo.
function applySnap(kind, snap) {
  if (snap.metadata && snap.metadata.fromCache) return;
  const next = {}, seen = {}, first = !cloud.ready[kind], again = [], stale = []; cloud.heal = new Set(); let ch = false, dch = false;
  const lean = d => { const o = Object.assign({}, d); delete o.rv; delete o.rh; return o; };
  const redo = id => { if (!dirty[kind][id]) dirty[kind][id] = 1; again.push(id); }, clean = id => { if (cloud.pending[kind + '/' + id]) redo(id); else if (dirty[kind][id]) { delete dirty[kind][id]; dch = true; } };
  const alive = d => kind === 'shows' || listed(d) || docKept(kind, d);
  const withPl = (m, a, b) => { if (kind !== 'games') return m; const j = plJoin(a, b), v = plLive(j).slice(-500); if (j.size) m.pl = plOut(j); if (v.length) m.plays = v; else delete m.plays; return m; };
  const tombOf = m => { const o = { x: 1, t: m.t || 0, ft: OBJ(m.ft) }; for (const k of ['ret', 'pl', 'dt']) if (m[k]) o[k] = m[k]; return o; };
  const undead = t => { const o = Object.assign({}, t); delete o.x; return o; };
  for (const d of snap.docs) {
    const id = d.id, key = kind + '/' + id, p = cloud.pending[key], mark = dirty[kind][id], raw = d.data(); let loc = S[kind][id];
    seen[id] = 1;
    if (loc && !mark && !p && raw && typeof raw.rv === 'string' && raw.rv && cloud.ver[key] && raw.rv === cloud.ver[key].rv) { next[id] = loc; continue; } // la versione che abbiamo già
    const r = clone(raw), ok = VALID[kind](r), tb = TB[key], echo = !!(p && p.sent && r && typeof r.rv === 'string' && p.sent.rv === r.rv), linked = !!(mark && mark.l);
    if (r && r.x === 1 && !ok) { // titolo tolto sull'altro telefono (o da qui)
      if (first && (r.dt || r.t || 0) < Date.now() - 90 * 864e5 && !loc) { if (stale.length < 20) stale.push(id); continue; }
      if (echo) { if (loc) next[id] = loc; continue; }
      const t = lean(r); if (loc) loc = Object.assign({}, loc); // copia: chi tiene i tempi noti (pers, itk) si accorge che è cambiato
      if (loc && t.j && (mark || p)) { loc.dt = Math.max(loc.dt || 0, t.dt); next[id] = loc; redo(id); continue; } // tolta solo perché doppia, e qui c'è altro da unire: ci pensa dedupe
      if (!loc) {
        let j = t; if (tb && !(t.dt && !t.ft && t.dt >= Math.max(tb.dt || 0, tb.t || 0))) j = tb.dt && !tb.ft && tb.dt >= Math.max(t.dt || 0, t.t || 0) ? tb : tombOf(withPl(fuse(kind, undead(t), undead(tb), undead(t)), plRead(t.pl), plRead(tb.pl)));
        if (!tb || canonDoc(j) !== canonDoc(tb)) bury(kind, id, j);
        if (canonDoc(j) !== canonDoc(t)) redo(id); else clean(id);
        continue;
      }
      if (linked) { const u = CLK(t.dt, t.t), v = kind === 'shows' ? persOf(loc).v : itOf(loc).v; loc.ft = Object.assign({}, loc.ft); for (const g in v) if (v[g]) loc.ft[g] = u; if (t.dt) loc.dt = t.dt; next[id] = loc; redo(id); continue; } // telefono appena collegato: niente va perso
      if (t.ft && kind !== 'shows') {
        const m = withPl(fuse(kind, undead(t), loc, loc), plRead(t.pl), plOf(loc));
        if (alive(m)) { delete m.rh; delete m.rv; next[id] = m; ch = true; redo(id); continue; }
        const j = tombOf(m); bury(kind, id, j); rebase(kind, id, null); ch = true; if (canonDoc(j) !== canonDoc(t)) redo(id); else clean(id); continue;
      }
      if (lastTouch(kind, loc) > (t.dt || 0) || (loc.dt || 0) >= (t.dt || 0)) { if (t.dt) loc.dt = Math.max(loc.dt || 0, t.dt); next[id] = loc; ch = true; redo(id); continue; }
      bury(kind, id, t); rebase(kind, id, null); ch = true; clean(id); continue;
    }
    if (ok && r.id == null) r.id = id;
    if (!loc && ok && tb && !echo) { // tolto qui: resta tolto, se nessuno ci ha fatto qualcosa dopo
      if (tb.ft && kind !== 'shows') {
        const m = withPl(fuse(kind, r, undead(tb), r), plOf(r), plRead(tb.pl));
        if (alive(m)) { dig(kind, id); rebase(kind, id, r); next[id] = m; ch = true; if (canonDoc(m) !== canonDoc(r)) redo(id); else clean(id); }
        else { bury(kind, id, tombOf(m)); redo(id); }
      } else if ((r.dt || 0) >= tb.dt || lastTouch(kind, r) > tb.dt) { dig(kind, id); rebase(kind, id, r); next[id] = r; ch = true; clean(id); }
      else redo(id);
      continue;
    }
    const rv = verOf(r), lv = cloud.ver[key] || verOf(loc);
    if (kind !== 'shows' && loc && ok && !linked && rv.rv !== lv.rv && !echo) { // tolto e poi riaggiunto: la copia di prima non torna
      if ((r.dt || 0) > (loc.dt || 0) && lastTouch(kind, loc) <= r.dt) { rebase(kind, id, r); next[id] = r; ch = true; clean(id); if (kind === 'games') PLK.delete(String(id)); continue; }
      if ((loc.dt || 0) > (r.dt || 0) && lastTouch(kind, r) <= loc.dt) { next[id] = loc; redo(id); continue; }
    }
    if (mark || p) {
      if (!loc) continue; // tolto qui: la cancellazione è in arrivo
      if (!ok || echo || (rv.rv === lv.rv && (!first || rv.rv !== '0'))) { next[id] = loc; continue; }
      const known = rv.rv === '0' || lv.rv === rv.rv || rv.rh.includes(lv.rv); // il remoto discende dalla versione su cui abbiamo lavorato: la base accanto al "dirty" è quella giusta
      const anc = known ? markBase(mark) : ancBase(key, rv, lv);
      const m = fuse(kind, r, loc, mergeDoc(kind, r, loc, anc === undefined ? null : anc));
      if (rv.rv !== '0') { m.rh = rv.rh.slice(); m.rv = rv.rv; } else { delete m.rh; delete m.rv; }
      if (!dirty[kind][id]) dirty[kind][id] = 1;
      rebase(kind, id, r); next[id] = m; ch = true;
      if (!p && canonDoc(m) === canonDoc(r)) clean(id); else again.push(id); // già tutto online (per esempio una risposta persa): niente da riscrivere
      continue;
    }
    if (!ok) continue;
    let m = r, push1 = false;
    if (loc && rv.rv !== lv.rv && !rv.rh.includes(lv.rv)) { // scritto senza conoscere la nostra versione: ciò che manca torna al suo posto
      const anc = rv.rv !== '0' && lv.rv !== '0' && !lv.rh.includes(rv.rv) ? ancBase(key, rv, lv) : undefined;
      m = fuse(kind, r, loc, anc !== undefined ? mergeDoc(kind, r, loc, anc) : r); m.rh = rv.rh.slice(); m.rv = rv.rv; if (rv.rv === '0') { delete m.rh; delete m.rv; }
      if (canonDoc(m) === canonDoc(r)) m = r; else { push1 = true; if (anc === undefined) cloud.heal.add(id); }
    }
    // un telefono rimasto indietro ha scritto sopra senza conoscere alcune partite: tornano al loro posto (non se il gioco è stato tolto e riaggiunto)
    if (kind === 'games' && loc && PLK.has(String(id)) && rv.rh.some(v => v !== '0')) {
      const a = plOf(m), j = plJoin(PLK.get(String(id)), a);
      if (!plSame(j, a)) { const g = m = Object.assign({}, m, { pl: plOut(j) }), v = plLive(j).slice(-500); if (v.length) g.plays = v; else delete g.plays; cloud.heal.add(id); push1 = true; }
    }
    if (push1) redo(id);
    next[id] = m; rebase(kind, id, r);
    if (!ch && (!loc || canonDoc(m) !== canonDoc(loc))) ch = true;
  }
  for (const id in S[kind]) if (!seen[id] && !next[id]) { if (dirty[kind][id]) next[id] = S[kind][id]; else ch = true; }
  if (kind === 'shows') { for (const id in cloud.base) if (!next[id]) rebase(kind, id, null); }
  else for (const id in cloud.ibase[kind]) if (!next[id]) rebase(kind, id, null);
  tombKeep();
  // solo versioni nuove dello stesso contenuto: si tengono, senza ridisegnare. Eco di una scrittura appena fatta: niente da salvare
  let moved = false; if (!ch) for (const id in next) if (next[id] !== S[kind][id]) { moved = true; break; }
  if (first || again.length || ch || moved) {
    S[kind] = next; LS.set(kind, next); delete verCh[kind];
    if (kind === 'shows') persAll(); else { itAll(kind); if (kind === 'games') plKnowAll(); }
  }
  if (again.length || dch) dirtyKeep();
  if (first) { cloud.ready[kind] = true; for (const id in dirty[kind]) push(kind, id); for (const id of stale) cloud.cols[kind].doc(id).delete().catch(() => {}); } // segni più vecchi di 90 giorni: via del tutto
  for (const id of again) { const p = cloud.pending[kind + '/' + id]; delete cloud.rej[kind + '/' + id]; if (!p) push(kind, id); else if (!first) p.again = true; } // al primo arrivo la scrittura appena partita ha già il contenuto giusto
  if (first || again.length || dch) syncShow();
  // primo arrivo identico alla copia già a schermo: niente ridisegno (con centinaia di titoli erano tre in fila all'apertura)
  if ((first && !Object.keys(next).length) || again.length || ch) render(true);
}
// ext: archivio fornito dalla versione indipendente ({ db, uid }), con la stessa forma di quello di Claude
async function initCloud(ext) {
  if (cloud.on) return;
  if (!ext && !(window.claude && window.claude.use)) { setSync('local'); return; }
  cloud.on = true;
  setSync('loading');
  let db = null, uid = null;
  try {
    if (ext) { db = ext.db; uid = ext.uid; }
    else { const [d, user] = await Promise.all([claude.use('db'), claude.use('user')]); db = d; uid = user ? await user.id() : null; }
  } catch (e) {}
  if (!db || !uid) { setSync('local'); unboot(); return; }
  const base = 'data/users/' + uid + '/lists/';
  const timer = setTimeout(() => { setSync('slow'); unboot(); }, 10000);
  let got = 0;
  for (const kind of KINDS) {
    cloud.cols[kind] = db.collection(base + kind);
    cloud.cols[kind].onSnapshot(snap => {
      const live = !(snap.metadata && snap.metadata.fromCache);
      if (live && ++got >= KINDS.length) clearTimeout(timer);
      applySnap(kind, snap);
      if (live && $('sync').dataset.s !== 'err' && !dirtyAny()) setSync('ok'); else if (live) syncShow();
    }, () => { clearTimeout(timer); setSync('slow'); unboot(); });
  }
  addEventListener('online', flush);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
}
// Lo stato di sincronizzazione è anche il comando "riprova": raggiungibile da tastiera e annunciato come pulsante.
{
  const el = $('sync');
  if (el.tagName !== 'BUTTON') { el.setAttribute('role', 'button'); el.tabIndex = 0; }
  el.setAttribute('aria-live', 'polite');
  el.addEventListener('click', retryNow);
  if (el.tagName !== 'BUTTON') el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); if (!e.repeat) retryNow(); } });
}

// ---------- logica serie ----------
function wstr(show, s) { const w = (show.watched && show.watched[s.n]) || ''; return w.padEnd(s.eps, '0').slice(0, s.eps); }
// in scrittura si conserva la coda: se un aggiornamento riduce per errore gli episodi, i visti oltre il limite non vanno persi
function wfull(show, s) { const w = (show.watched && show.watched[s.n]) || ''; return w.padEnd(Math.max(w.length, s.eps), '0'); }
function epDate(s, i) {
  if (s.dates) { // con l'elenco delle date, un vuoto vuol dire "non annunciato": mai una stima nel passato
    if (s.dates[i]) return { date: s.dates[i] };
    let next = null; for (let j = i + 1; j < s.eps && !next; j++) next = s.dates[j] || null;
    if (next) return { date: next, approx: true };
    let last = null; for (let j = i - 1; j >= 0 && !last; j--) last = s.dates[j] || null;
    if (s.end && (!last || s.end > last)) return { date: s.end, approx: i < s.eps - 1 };
    if (!last && s.start) return { date: s.start, approx: i > 0 };
    return { date: null, tba: true };
  }
  if (s.start && s.end && s.eps > 1) {
    if (s.start >= s.end) return { date: s.start };
    return { date: addDays(s.start, Math.round(days(s.start, s.end) * i / (s.eps - 1))), approx: i > 0 && i < s.eps - 1 }; // primo e ultimo giorno della stagione sono date vere, stimati solo quelli in mezzo
  }
  if (s.start) return i === 0 ? { date: s.start } : { date: addDays(s.start, 7 * i), approx: true };
  if (s.end) return { date: s.end, approx: i < s.eps - 1 };
  return { date: null, tba: !!s.tba };
}
function epList(show) {
  const out = [], t = today();
  for (const s of show.seasons) {
    const w = wstr(show, s);
    for (let i = 0; i < s.eps; i++) {
      const d = epDate(s, i);
      out.push({ s: s.n, e: i + 1, date: d.date, approx: !!d.approx, tba: !!d.tba, aired: d.tba ? show.status === 'ended' : (d.date ? d.date <= t : show.status !== 'upcoming'), seen: w[i] === '1' });
    }
  }
  return out;
}
function pctOf(seen, total) { if (!total || !seen) return 0; const p = Math.round(100 * seen / total); return seen < total ? Math.min(99, Math.max(1, p)) : 100; }
// Stagioni ed episodi di una serie del catalogo. Il catalogo è una fotografia e resta indietro (Dark Matter: 1 stagione quando erano già 2):
// se la serie è tra le vostre valgono i suoi episodi usciti, altrimenti il conteggio chiesto a TVmaze aprendo la scheda (CONTI, da standalone.js).
const CONTI = (() => { try { const o = JSON.parse(localStorage.getItem('ripiano.conti') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } })();
let ownTT = null;
function ownByTT(tt) { if (!ownTT) { ownTT = new Map(); for (const s of Object.values(S.shows)) if (/^tt\d+$/.test(s.imdb || '')) ownTT.set(s.imdb, s); setTimeout(() => { ownTT = null; }, 300); } return ownTT.get(tt) || null; }
function seriesNow(r, own) {
  own = own || ownByTT(r.id);
  if (own && !own.est && !own.manual) { const l = epList(own).filter(e => e.aired); if (l.length) return { seasons: new Set(l.map(e => e.s)).size, eps: l.length, st: own.status === 'ended' ? 0 : own.status === 'upcoming' ? 2 : 1 }; }
  const c = CONTI[r.id]; return Array.isArray(c) && c[0] > 0 ? { seasons: c[0], eps: c[1], st: c[2] } : r;
}
const SMC = new WeakMap(); // riassunto per serie: si ricalcola solo se cambiano visti, stagioni, stato o giorno. Chi lo riceve non lo modifica
function summary(show) {
  const t = today(), m = SMC.get(show);
  if (m && m.w === show.watched && m.s === show.seasons && m.st === show.status && m.t === t) return m.v;
  const v = summary0(show); SMC.set(show, { w: show.watched, s: show.seasons, st: show.status, t, v }); return v;
}
function summary0(show) {
  const eps = epList(show);
  const todo = eps.filter(e => e.aired && !e.seen), coming = eps.filter(e => !e.aired && !e.seen);
  let last = null; for (const e of eps) if (e.seen) last = e;
  // due: gli episodi che si potevano vedere (usciti, più quelli già segnati). La percentuale si fa su questi: ciò che non è uscito non manca
  const seen = eps.filter(e => e.seen).length, due = eps.filter(e => e.aired || e.seen).length;
  return { eps, total: eps.length, due, seen, pct: pctOf(seen, due), last, aired: eps.filter(e => e.aired).length, todo, next: todo[0] || null, coming, nextUp: coming.find(e => e.date) || null };
}
function setSeen(show, sn, e, val) {
  const s = show.seasons.find(x => x.n === sn); if (!s) return;
  const w = wfull(show, s).split(''); w[e - 1] = val ? '1' : '0';
  show.watched = Object.assign({}, show.watched, { [sn]: w.join('') });
}
// Segna visti gli episodi fino a (sn, e) compreso. Quelli non ancora usciti restano fuori; l'episodio toccato si segna comunque, salvo onlyAired.
function markUpTo(show, sn, e, onlyAired) {
  let n = 0; const by = {};
  for (const x of epList(show)) {
    if (x.seen || x.s > sn || (x.s === sn && x.e > e)) continue;
    if (!x.aired && (onlyAired || x.s !== sn || x.e !== e)) continue;
    (by[x.s] = by[x.s] || []).push(x.e); n++;
  }
  const watched = Object.assign({}, show.watched);
  for (const s of show.seasons) if (by[s.n]) { const w = wfull(show, s).split(''); for (const k of by[s.n]) w[k - 1] = '1'; watched[s.n] = w.join(''); }
  show.watched = watched; return n;
}
// Stagioni finali senza alcuna data: "da annunciare" se la serie non è conclusa. Una serie in corso ha per forza episodi usciti:
// se nessuna stagione ha date (per esempio inserita a mano) non se ne marca nessuna.
function markTba(seasons, status) {
  const undated = s => !s.start && !s.end && !s.dates;
  let trailing = status !== 'ended';
  const all = status === 'running' && seasons.every(undated);
  for (let i = seasons.length - 1; i >= 0; i--) {
    const s = seasons[i];
    if (trailing && !all && undated(s)) s.tba = true; else { trailing = false; delete s.tba; }
  }
  return seasons;
}
// fn riceve la serie com'è adesso nello stato: mai l'oggetto catturato al disegno, che uno snapshot può aver sostituito
// Annulla rimette solo ciò che quell'azione ha cambiato e che nessuno ha toccato dopo: gli episodi segnati intanto sull'altro telefono restano.
function withUndo(show, fn, msg) {
  const id = show.id, cur = S.shows[id]; if (!cur) return;
  const before = clone(cur.watched || {}), lastBefore = cur.last || null, sm0 = summary(cur), T0 = wtRead(cur);
  // [extra] HOOKS.watch aggiorna registro episodi, fine stagione e pausa: Annulla rimette com'erano anche quei campi (UNDOK)
  const pick = c => { const o = {}; for (const k of UNDOK) if (c[k] !== undefined) o[k] = clone(c[k]); return o; }, snap = pick(cur), J = x => JSON.stringify(x === undefined ? null : x);
  const r = fn(cur); cur.last = Date.now(); for (const f of HOOKS.watch) f(cur, before); save('shows', id);
  const post = clone(cur.watched || {}), did = pick(cur), lastDid = cur.last; fxShowDiff(cur, before, sm0); render(true);
  toast(typeof msg === 'function' ? msg(r) : msg, () => {
    const c = S.shows[id]; if (!c) return; const after = clone(c.watched || {}), sm1 = summary(c), w = Object.assign({}, c.watched);
    for (const sn of new Set([...Object.keys(before), ...Object.keys(post)])) { const a = String(before[sn] || ''), b = String(post[sn] || ''), x = String(w[sn] || '').padEnd(b.length, '0').split(''); for (let i = 0; i < x.length; i++) if ((a[i] === '1') !== (b[i] === '1') && (x[i] === '1') === (b[i] === '1')) x[i] = a[i] === '1' ? '1' : '0'; w[sn] = x.join(''); }
    c.watched = w; if (c.last === lastDid) c.last = lastBefore;
    for (const k of UNDOK) if (J(snap[k]) !== J(did[k]) && J(c[k]) === J(did[k])) { if (k in snap) c[k] = snap[k]; else delete c[k]; }
    wtHint = T0; try { save('shows', id); } finally { wtHint = null; } fxShowDiff(c, after, sm1); render(true);
  });
}
const UNDOK = ['wlog', 'done', 'hold', 'holdAt']; // [extra] campi che seguono l'Annulla di withUndo
const code = e => 'S' + e.s + ' · E' + e.e;
function normShow(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.found === false || !Array.isArray(d.seasons)) return null;
  const D = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && iso(parse(x)) === x && x > '1900' && x < '2100' ? x : null;
  const T = (x, n) => typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, n) : '';
  const byN = {};
  for (const s of d.seasons.slice(0, 80)) {
    if (!s || typeof s !== 'object') continue;
    const n = Math.floor(Number(s.n)), eps = Math.min(400, Math.floor(Number(s.episodes)));
    if (!(n > 0 && n <= 200) || !(eps > 0)) continue;
    const start = D(s.start); let end = D(s.end); if (start && end && end < start) end = null;
    const dates = Array.isArray(s.dates) ? Array.from({ length: eps }, (_, i) => D(s.dates[i])) : null;
    byN[n] = { n, eps, start, end, dates: dates && dates.some(Boolean) ? dates : null };
  }
  const seasons = Object.values(byN).sort((a, b) => a.n - b.n);
  if (!seasons.length || !T(d.title, 140)) return null;
  const status = ['running', 'ended', 'upcoming'].includes(d.status) ? d.status : 'ended';
  markTba(seasons, status);
  const year = Math.floor(Number(d.year));
  return { title: T(d.title, 140), orig: T(d.originalTitle, 140), year: year > 1900 && year < 2100 ? year : null, network: T(d.network, 60), status, seasons, next: T(d.next, 140), source: typeof d.source === 'string' && /^https:\/\/[^\s"'<>]+$/.test(d.source) ? d.source.slice(0, 300) : '',
    // campi facoltativi della versione indipendente: id TVmaze, id IMDb e locandina (solo dal dominio delle immagini di TVmaze)
    ...(Number.isInteger(d.tvmaze) && d.tvmaze > 0 ? { tvmaze: d.tvmaze } : {}), ...(typeof d.imdb === 'string' && /^tt\d{5,10}$/.test(d.imdb) ? { imdb: d.imdb } : {}),
    ...(typeof d.img === 'string' && /^https:\/\/static\.tvmaze\.com\/[^\s"'<>]+$/.test(d.img) ? { img: d.img.slice(0, 300) } : {}) };
}
function lookupPrompt(title, exact) {
  const t = today();
  return 'You are the data source of a personal TV-series tracker. Today is ' + t + '.\n' +
    'Find the TV series the user means by this text: ' + JSON.stringify(String(title).slice(0, 160)) + (exact ? ' (this exact series, refresh its data)' : '') + '.\n' +
    'Verify with web search the list of seasons, the number of episodes of each and the original first-air dates. Check carefully for a new season that is airing now or has an announced date.\n' +
    'Reply with ONLY one JSON object, no other text, in this shape:\n' +
    '{"found":true,"title":"title as known in Italy","originalTitle":"original title","year":2022,"network":"where it airs or streams","status":"running","seasons":[{"n":1,"episodes":9,"start":"2022-02-18","end":"2022-04-08","dates":null}],"next":null,"alternatives":[],"source":"https://..."}\n' +
    'Rules:\n' +
    '- Regular numbered seasons only, no specials. Include every season already released and every future season whose episode count is known. A miniseries is one season.\n' +
    '- start and end are the air dates of the first and last episode of that season (the same date when all episodes came out together), as YYYY-MM-DD, or null if unknown.\n' +
    '- dates: an array with one YYYY-MM-DD per episode in order (null for an episode whose date is not announced), ONLY for seasons whose last episode aired after ' + addDays(t, -365) + ' or has not aired yet. For older seasons dates is null.\n' +
    '- status: "ended" if concluded or cancelled, "upcoming" if no episode has aired yet, otherwise "running" (also when renewed or between seasons).\n' +
    '- next: one short sentence in Italian (max 90 characters) about announced future seasons that have no dates yet, or null.\n' +
    '- alternatives: up to 4 other series (title and year in one string) the user might have meant, [] if none.\n' +
    '- source: the https URL of the main page you relied on.\n' +
    '- If no such series exists reply {"found":false,"alternatives":[...]}.';
}
let sampleP = null;
async function getSample() {
  if (!(window.claude && window.claude.use)) throw { code: 'none' };
  if (!sampleP) sampleP = claude.use('sample');
  let s; try { s = await sampleP; } catch (e) { sampleP = null; throw e; } // un rifiuto non deve bloccare i tentativi successivi
  if (!s) { sampleP = null; throw { code: 'none' }; }
  return s;
}
// ctx: la riga di catalogo scelta o la serie da aggiornare (serve alla versione indipendente, che interroga TVmaze per id)
async function lookup(title, exact, signal, ctx) {
  if (window.Standalone) return Standalone.lookup(title, exact, signal, ctx);
  const sample = await getSample();
  const lim = await sample.limits().catch(() => null);
  const web = !!(lim && lim.webSearch);
  const raw = await sample.json(lookupPrompt(title, exact), { webSearch: web, signal, cache: exact ? false : true });
  return { raw, web };
}
const isAbort = e => !!e && (e.code === 'cancelled' || e.name === 'AbortError');
const NOSAMPLE = ['none', 'not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'];
function errText(e, refresh) {
  const c = e && e.code;
  if (NOSAMPLE.includes(c)) return 'La ricerca automatica non è disponibile qui.' + (refresh ? '' : ' Puoi aggiungere la serie a mano qui sotto.');
  if (c === 'rate_limited') return 'Troppe richieste in poco tempo. Riprova tra un minuto.';
  if (c === 'session_expired') return 'Sessione scaduta: accedi di nuovo a Claude e riprova.';
  if (c === 'mismatch') return 'La ricerca ha restituito un\'altra serie: i dati non sono stati toccati. Riprova o usa Modifica a mano.';
  if (c === 'invalid_json' || c === 'empty_completion' || c === 'refused') return 'Non sono riuscito a leggere i dati di questa serie. Riprova' + (refresh ? ' o usa Modifica a mano.' : ' o aggiungila a mano.');
  return 'La ricerca si è interrotta. Controlla la connessione e riprova.';
}

// ---------- cataloghi (file accanto alla pagina, caricati quando servono) ----------
// I file li scrive build_media2.py. Per ogni catalogo:
//   <kind>.core.txt  nucleo a colonne (una riga JSON per colonna): basta questo per mostrare e ordinare il catalogo
//   <kind>.t1.txt / .t2.txt  titoli normalizzati in tutte le lingue (solo ASCII / altri alfabeti), scaricati in sottofondo:
//                    finché non arrivano la ricerca guarda titolo principale e titolo italiano, poi tutti (c.full)
//   films.people.txt + films.castix.txt  cast dei film, scaricato in sottofondo o alla prima lettura di r.cast
// Ogni file viene chiesto prima compresso (.gz, aperto con DecompressionStream) e, se non va, normale; una copia resta
// nel dispositivo (IndexedDB) con la versione dei dati nella chiave. Senza IndexedDB si scarica ogni volta, in silenzio.
// La copia si salva solo dopo che chi ha chiesto il file l'ha convalidato (catOk); una copia che non passa il controllo si butta (catBad)
// e il file si riscarica. Un catalogo non caricato si ritenta da solo alla prima richiesta dopo 15 secondi, o subito con catRetry(kind).
// Per chi usa i cataloghi da fuori: loadCat(kind, cb), CAT[kind].rows, catInfo(kind, id), searchCat(kind, testo).
const CAT = {};
const CATV = '17689f67cb'; // versione dei dati: la aggiorna build_media2.py a ogni rigenerazione
const CATOPT = { idb: !/[?&]noidb\b/.test(location.search), gz: typeof DecompressionStream === 'function' && !/[?&]nogz\b/.test(location.search) };
const catId = n => 'tt' + String(n).padStart(7, '0');
class FilmRow { // il cast dei film sta in un file a parte: r.cast lo legge quando serve ('' finché non è arrivato)
  constructor(C, i, users) { this.id = catId(C.id[i]); this.name = C.name[i]; this.alt = ''; this.year = C.year[i]; this.avg = C.avg[i] / 10; this.users = users; this.g = C.g[i]; this.mins = C.mins[i]; }
  get cast() { return catCast('films', this.id); }
}
const CATDEF = {
  games: { core: 'games.core.txt', row: (C, i) => ({ id: String(C.id[i]), name: C.name[i], alt: '', year: C.year[i], avg: C.avg[i] / 10, users: C.users[i], rank: i + 1 }) },
  films: { core: 'films.core.txt', more: ['films.t1.txt', 'films.t2.txt'], cast: ['films.people.txt', 'films.castix.txt'], row: (C, i, u) => new FilmRow(C, i, u) },
  series: { core: 'series.core.txt', more: ['series.t1.txt', 'series.t2.txt'], row: (C, i, u) => ({ id: catId(C.id[i]), name: C.name[i], alt: '', year: C.year[i], seasons: C.seasons[i], eps: C.eps[i], st: C.st[i], users: u, g: C.g[i], avg: C.avg[i] / 10, cast: '', prov: C.prov[i] }) }
};
// copia dei file nel dispositivo: ogni errore (IndexedDB assente, vietato, pieno, muto) vale come "non c'è"
const IDBC = {
  p: null, swept: false,
  open() {
    return this.p || (this.p = new Promise(res => {
      const t = setTimeout(() => res(null), 1500), done = v => { clearTimeout(t); res(v); };
      try { const r = indexedDB.open('ripiano-cat', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => done(r.result); r.onerror = e => { try { e.preventDefault(); } catch (x) {} done(null); }; r.onblocked = () => done(null); } catch (e) { done(null); }
    }));
  },
  async get(k) {
    const d = await this.open(); if (!d) return null;
    return new Promise(res => {
      const t = setTimeout(() => res(null), 4000), done = v => { clearTimeout(t); res(v instanceof ArrayBuffer ? v : null); };
      try { const q = d.transaction('f').objectStore('f').get(k); q.onsuccess = () => done(q.result); q.onerror = e => { try { e.preventDefault(); } catch (x) {} done(null); }; } catch (e) { done(null); }
    });
  },
  async put(k, v) {
    const d = await this.open(); if (!d) return;
    try {
      const tx = d.transaction('f', 'readwrite'), s = tx.objectStore('f'); tx.onerror = tx.onabort = e => { try { e.preventDefault(); } catch (x) {} };
      s.put(v, k);
      if (!this.swept) { this.swept = true; const c = s.openKeyCursor(); c.onsuccess = () => { const x = c.result; if (x) { if (!String(x.key).startsWith(CATV + ':')) s.delete(x.key); x.continue(); } }; } // via le versioni vecchie
    } catch (e) {}
  },
  async del(k) { const d = await this.open(); if (!d) return; try { d.transaction('f', 'readwrite').objectStore('f').delete(k); } catch (e) {} }
};
// pause tra un pezzo di lavoro e l'altro: il caricamento non deve bloccare tocchi e animazioni
const catTick = (() => {
  try { const ch = new MessageChannel(), q = []; ch.port1.onmessage = () => { const f = q.shift(); if (f) f(); }; return () => new Promise(r => { q.push(r); ch.port2.postMessage(0); }); }
  catch (e) { return () => new Promise(r => setTimeout(r, 0)); }
})();
const catBrk = ms => { let t = performance.now(); return async () => { if (performance.now() - t > ms) { await catTick(); t = performance.now(); } }; };
const catIdle = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 400 }) : setTimeout(f, 60));
const isGz = buf => { const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength)); return b[0] === 0x1f && b[1] === 0x8b; };
// i byte si leggono (e si decomprimono) a pezzi con pause; il testo si decodifica in un colpo solo, così un file tutto ASCII
// resta una stringa da un byte per carattere
async function catRead(rs) {
  const rd = rs.getReader(), chunks = [], brk = catBrk(16); let n = 0, p = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; await brk(); }
  const u = new Uint8Array(n); for (const c of chunks) { u.set(c, p); p += c.length; }
  return u.buffer;
}
const catPlain = async buf => isGz(buf) ? catRead(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))) : buf;
const catDec = buf => new TextDecoder().decode(buf);
const catPend = new Map(), catSkip = new Set(); // copie in attesa di convalida; file la cui copia nel dispositivo non va più letta in questa sessione
const catErr = m => Object.assign(new Error(m), { bad: true });
const catNet = async p => { try { return await p; } catch (e) { throw Object.assign(new Error('rete'), { net: true }); } };
const NOC = { cache: 'no-cache' }; // la copia vera sta in IndexedDB: dalla cache HTTP potrebbe arrivare un file della versione prima
async function catText(file) {
  const k = CATV + ':' + file;
  let buf = CATOPT.idb && !catSkip.has(file) ? await IDBC.get(k) : null;
  if (buf) { try { const s = catDec(await catPlain(buf)); catPend.set(file, null); return s; } catch (e) { IDBC.del(k); } }
  if (CATOPT.gz) {
    const r = await catNet(fetch(file + '.gz', NOC)); // la rete che cade non dice nulla sui file compressi: si riprova dopo, sempre compressi
    if (r.ok) {
      buf = await catNet(r.arrayBuffer());
      if (isGz(buf)) { let out = null; try { out = await catPlain(buf); } catch (e) {} if (out) { catPend.set(file, buf); return catDec(out); } } // non si apre (troncato): per questo file quello normale
      else CATOPT.gz = false; // non è gzip: da qui in poi i file normali
    } else if (r.status < 500 && r.status !== 408 && r.status !== 429) CATOPT.gz = false; // il file compresso non c'è
  }
  const r = await catNet(fetch(file, NOC)); if (!r.ok) throw Object.assign(new Error('http ' + r.status), { net: true });
  buf = await catNet(r.body && r.body.getReader ? catRead(r.body) : r.arrayBuffer());
  catPend.set(file, buf); return catDec(buf);
}
function catOk(file) { const b = catPend.get(file); catPend.delete(file); if (b && CATOPT.idb) setTimeout(() => IDBC.put(CATV + ':' + file, b), 2500); } // dopo, per non rubare tempo al primo disegno
function catBad(file) { catPend.delete(file); catSkip.add(file); if (CATOPT.idb) IDBC.del(CATV + ':' + file); }
const catFail = (file, e) => { if (e && e.net) catPend.delete(file); else catBad(file); };
async function catRows(def, s) {
  const brk = catBrk(16), C = {}; let a = s.indexOf('\n');
  if (s.charCodeAt(0) !== 123 || a < 0) throw catErr('formato');
  const head = JSON.parse(s.slice(0, a)), n = head && head.n, rows = [];
  if (!Number.isInteger(n) || n <= 0 || !Array.isArray(head.cols) || !head.cols.includes('id') || !head.cols.includes('name')) throw catErr('formato');
  if (head.v != null && String(head.v) !== CATV) throw catErr('versione');
  for (const col of head.cols) { const b = s.indexOf('\n', a + 1); if (b < 0) throw catErr('righe'); C[col] = JSON.parse(s.slice(a + 1, b)); if (!Array.isArray(C[col])) throw catErr('formato'); a = b; await brk(); }
  for (const col of ['id', 'name', 'year', 'avg', 'g']) if (C[col] && C[col].length !== n) throw catErr('righe');
  let u = 0;
  for (let i = 0; i < n; i++) {
    if (C.du) u = i ? u - C.du[i] : C.du[0]; // voti in ordine decrescente: nel file c'è la differenza dalla riga prima
    rows.push(def.row(C, i, u));
    if ((i & 2047) === 2047) await brk();
  }
  if (C.altI) for (let k = 0; k < C.altI.length; k++) rows[C.altI[k]].alt = C.altS[k];
  if (C.castI) for (let k = 0; k < C.castI.length; k++) rows[C.castI[k]].cast = C.castS[k];
  return rows;
}
function loadCat(kind, then) {
  let c = CAT[kind];
  const old = c && c.err && Date.now() - c.errAt > 15000 ? c : null; // non caricato: dopo un po' si riprova senza ricaricare la pagina
  if (!c || old) {
    const def = CATDEF[kind];
    // full: la ricerca vede i titoli in tutte le lingue; more: chi vuole sapere quando arrivano titoli ('titles') o cast ('cast')
    c = CAT[kind] = { rows: null, err: false, cbs: [], full: !def.more, moreErr: false, tb: null, p1: null, p1w: null, gen: 0, exact: new Map(), castOk: !def.cast, cast: null, castP: null, castT: 0, castErr: 0, more: old ? old.more : [], errAt: 0, _idx: null };
    Object.defineProperty(c, 'idx', { get() { return c._idx || (c._idx = new Map(c.rows.map((r, i) => [r.id, i]))); } }); // id -> riga, costruito al primo uso
    const core = async tries => {
      try { const rows = await catRows(def, await catText(def.core)); catOk(def.core); return rows; }
      catch (e) { catFail(def.core, e); if (tries >= 1) throw e; await new Promise(r => setTimeout(r, e && e.net ? 1200 : 0)); return core(tries + 1); }
    };
    core(0).then(rows => { c.rows = rows; }).catch(() => { c.err = true; c.errAt = Date.now(); }).then(() => {
      if (!c.err) catMore(kind, 0);
      c.cbs.splice(0).forEach(f => f());
    });
  }
  if (!c.rows && !c.err && then && !c.cbs.includes(then)) c.cbs.push(then);
  return c;
}
// avvisa quando cambia quello che la ricerca vede (what: 'titles') o arriva il cast ('cast'); una registrazione sola per funzione
function catRetry(kind) { const c = CAT[kind]; if (c && c.err) c.errAt = 0; if (c && c.rows && c.moreErr) { c.moreErr = false; catMore(kind, 0); } }
function catOn(kind, fn) { const c = CAT[kind]; if (c && !c.more.includes(fn)) c.more.push(fn); }
function catTell(c, what) { for (const f of c.more.slice()) { try { f(what); } catch (e) { console.error(e); } } }
// secondo passaggio, in sottofondo: titoli nelle altre lingue (prima quelli ASCII, i più cercati), poi il cast
async function catMore(kind, tries) {
  const c = CAT[kind], def = CATDEF[kind], n = c.rows.length;
  const warm = () => { if (c.p1 || (c.full && c.tb)) return; catP1(c, 6); if (!c.p1) catIdle(warm); };
  catIdle(warm); // intanto si preparano i titoli principali per la ricerca
  if (def.more && !c.full) {
    let file = '';
    try {
      for (let k = c.tb ? c.tb.length : 0; k < def.more.length; k++) {
        file = def.more[k];
        const s = await catText(file), off = new Uint32Array(n + 1); let p = 0;
        if (s.charCodeAt(0) !== 9) throw catErr('formato');
        for (let i = 0; i < n; i++) { off[i] = p; p = s.indexOf('\t', p + 1); if (p < 0) p = s.length; }
        if (p !== s.length || s.indexOf('\t', off[n - 1] + 1) >= 0) throw catErr('righe');
        off[n] = s.length; catOk(file);
        c.tb = (c.tb || []).concat({ s, off, only: k === 0 ? 1 : 2 }); // only 1: solo titoli ASCII; 2: solo titoli con altri caratteri
        if (c.tb.length === def.more.length) { c.full = true; c.p1 = c.p1w = null; }
        c.gen++; c.exact.clear(); catTell(c, 'titles');
        await catTick();
      }
    } catch (e) {
      if (file) catFail(file, e);
      if (tries < 2) { setTimeout(() => catMore(kind, tries + 1), 5000 * (tries + 1)); return; }
      c.moreErr = true; catTell(c, 'titles'); // si resta alla ricerca sui titoli principali
    }
  }
  if (def.cast) loadCast(kind);
}
const ASCII = /^[\x00-\x7f]*$/;
const catNorm = s => ASCII.test(s) ? s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() : norm(s); // come norm(), più svelta sul testo ASCII
// titolo principale e titolo italiano normalizzati, nello stesso formato dei file dei titoli ("\t\n" + titolo + "\n" per ogni titolo):
// per film e serie servono finché non arrivano gli altri, per i giochi sono tutto. ms: quanto lavorare prima di lasciare il passo.
function catP1(c, ms) {
  if (c.p1) return c.p1;
  const rows = c.rows, n = rows.length, w = c.p1w || (c.p1w = { parts: [], off: new Uint32Array(n + 1), i: 0, len: 0 }), t0 = performance.now();
  while (w.i < n) {
    const r = rows[w.i], s = '\t\n' + catNorm(r.name) + '\n' + (r.alt ? catNorm(r.alt) + '\n' : '');
    w.off[w.i++] = w.len; w.len += s.length; w.parts.push(s);
    if (ms && (w.i & 255) === 0 && performance.now() - t0 > ms) return null;
  }
  w.off[n] = w.len; c.p1w = null;
  return c.p1 = { s: w.parts.join(''), off: w.off, only: 0 };
}
const catBlobs = c => c.full && c.tb ? c.tb : c.tb ? c.tb.concat(catP1(c)) : [catP1(c)];
// cast dei film: elenco delle persone (una per riga) e, per ogni film, gli indici delle sue persone
function loadCast(kind) {
  const c = CAT[kind], def = CATDEF[kind]; if (!c || !c.rows) return false;
  if (c.castOk || c.castP || Date.now() - c.castT < 10000) return c.castOk;
  c.castT = Date.now();
  c.castP = Promise.all(def.cast.map(catText)).then(([names, ix]) => {
    const n = c.rows.length, off = new Uint32Array(n + 1), flat = new Uint32Array((ix.length >> 1) + 2);
    let k = 0, row = 0, v = -1, mx = -1;
    for (let p = 0; p <= ix.length; p++) {
      const ch = p < ix.length ? ix.charCodeAt(p) : 10;
      if (ch >= 48 && ch <= 57) v = (v < 0 ? 0 : v * 10) + ch - 48;
      else { if (v >= 0) { if (v > mx) mx = v; flat[k++] = v; v = -1; } if (ch === 10 && row < n) off[++row] = k; }
    }
    const list = names.split('\n');
    if (row < n - 1 || mx < 0 || mx >= list.length || names.charCodeAt(0) === 60) throw catErr('formato'); // righe mancanti, indici fuori elenco o una pagina al posto del file
    for (; row < n;) off[++row] = k;
    def.cast.forEach(catOk);
    c.cast = { names: list, flat: flat.slice(0, k), off }; c.castOk = true; c.castErr = 0; catTell(c, 'cast');
  }).catch(e => {
    // c.castErr conta i tentativi falliti: chi mostra "Carico i nomi del cast" può smettere di aspettare da 2 in su
    def.cast.forEach(f => catFail(f, e)); c.castP = null; c.castErr = (c.castErr || 0) + 1; catTell(c, 'cast');
    if (c.castErr <= 2) setTimeout(() => { if (CAT[kind] === c) loadCast(kind); }, 10500);
  });
  return false;
}
function catCast(kind, id) {
  const c = CAT[kind]; if (!c || !c.rows) return '';
  const K = c.cast; if (!K) { loadCast(kind); return ''; }
  const i = c.idx.get(id); if (i == null) return '';
  let s = ''; for (let p = K.off[i], e = K.off[i + 1]; p < e; p++) s += (s ? ', ' : '') + K.names[K.flat[p]];
  return s;
}
// chiama fn(riga) una volta per ogni riga che contiene t, in ordine di riga
function catScan(B, t, fn, whole) {
  const asc = ASCII.test(t);
  for (const b of B) {
    if (asc ? whole && b.only === 2 : b.only === 1) continue; // una parola con altri caratteri non può stare tra i titoli solo ASCII (e un titolo intero ASCII sta solo lì)
    const s = b.s, off = b.off; let i = 0, p = s.indexOf(t);
    while (p >= 0) {
      if (off[i + 1] <= p) { if (off[Math.min(off.length - 1, i + 24)] > p) { do i++; while (off[i + 1] <= p); } else { let lo = i, hi = off.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (off[m] <= p) lo = m; else hi = m; } i = lo; } }
      fn(i); p = s.indexOf(t, off[i + 1]);
    }
  }
}
function catHas(B, i, t) {
  const asc = ASCII.test(t);
  for (const b of B) { if (!asc && b.only === 1) continue; const a = b.off[i], e = b.off[i + 1]; if (e - a > 2 && b.s.slice(a, e).includes(t)) return true; }
  return false;
}
// righe (in ordine di catalogo) che contengono tutte le parole in uno qualsiasi dei titoli: la parola più lunga, di solito la più rara,
// sceglie le candidate con una scansione dei testi; le altre si verificano riga per riga
function matchRows(c, toks, B) {
  B = B || catBlobs(c);
  const ord = Array.from(new Set(toks)).sort((a, b) => b.length - a.length), mark = new Uint8Array(c.rows.length);
  let cand = [];
  catScan(B, ord[0], i => { if (!mark[i]) { mark[i] = 1; cand.push(i); } });
  for (let k = 1; k < ord.length && cand.length; k++) {
    const t = ord[k];
    if (cand.length > 4000 && k < 250) { catScan(B, t, i => { if (mark[i] === k) mark[i] = k + 1; }); cand = cand.filter(i => mark[i] === k + 1); }
    else cand = cand.filter(i => catHas(B, i, t));
  }
  return B.length > 1 ? cand.sort((a, b) => a - b) : cand;
}
function searchCat(kind, q) {
  const c = CAT[kind]; if (!c || !c.rows) return [];
  const toks = norm(q).split(' ').filter(Boolean);
  if (!toks.length) return null;
  const full = toks.join(' '), rows = c.rows, n = rows.length, B = catBlobs(c), cand = matchRows(c, toks, B), m = cand.length;
  // punteggio: 4 titolo esatto, 3 inizio di un titolo, 2 inizio di una parola, 1 il resto
  const sc = new Uint8Array(m).fill(1), exact = '\n' + full + '\n', start = '\n' + full, word = ' ' + full;
  if (m > 1500) { // tante righe: tre scansioni dei testi costano meno di un controllo riga per riga
    const S = new Uint8Array(n);
    catScan(B, word, i => { S[i] = 2; }); catScan(B, start, i => { S[i] = 3; }); catScan(B, exact, i => { S[i] = 4; });
    for (let k = 0; k < m; k++) if (S[cand[k]]) sc[k] = S[cand[k]];
  } else {
    const asc = ASCII.test(full);
    for (let k = 0; k < m; k++) {
      const i = cand[k]; let best = 1;
      for (const b of B) { if (!asc && b.only === 1) continue; const a = b.off[i], e = b.off[i + 1]; if (e - a <= 2) continue; const x = b.s.slice(a, e), v = x.includes(exact) ? 4 : x.includes(start) ? 3 : x.includes(word) ? 2 : 1; if (v > best) best = v; }
      sc[k] = best;
    }
  }
  // il titolo esatto pesa molto ma non in assoluto: uno sconosciuto non scavalca un titolo con migliaia di voti in più.
  // Ordine: peso decrescente, poi punteggio, poi posizione nel catalogo; tutto in un numero solo, così l'ordinamento è quello nativo
  const W = [0, 1, 2, 4, 64], key = new Float64Array(m); let top = 0;
  for (let k = 0; k < m; k++) { const w = (rows[cand[k]].users + 1) * W[sc[k]]; key[k] = w; if (w > top) top = w; }
  if ((top + 1) * 4 * n < 9e15) {
    for (let k = 0; k < m; k++) key[k] = ((top - key[k]) * 4 + (4 - sc[k])) * n + cand[k];
    key.sort();
    const out = new Array(m); for (let k = 0; k < m; k++) out[k] = key[k] % n;
    return out;
  }
  const hits = cand.map((i, k) => [key[k], sc[k], i]);
  hits.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  return hits.map(x => x[2]);
}
// Indice dei titoli interi di un blocco di testo: impronta della riga -> posizioni. Stesse righe che troverebbe catScan('\n' + titolo + '\n').
const EXI = new WeakMap(), EXM = (1 << 18) - 1;
function exactFind(b, k, fn) {
  const s = b.s, off = b.off; let x = EXI.get(b);
  if (!x) {
    let n = 0; for (let p = s.indexOf('\n'); p >= 0; p = s.indexOf('\n', p + 1)) n++;
    x = { head: new Int32Array(EXM + 1).fill(-1), next: new Int32Array(n), pos: new Uint32Array(n), row: new Uint32Array(n) };
    let j = 0, i = 0, q = 0, p = s.indexOf('\n');
    while (p >= 0) { // q: a capo che apre la riga, p: quello che la chiude
      if (j) { let y = 0; for (let z = q + 1; z < p; z++) y = Math.imul(y ^ s.charCodeAt(z), 16777619); y = (y ^ y >>> 15) & EXM; while (off[i + 1] <= q) i++; x.pos[j] = q + 1; x.row[j] = i; x.next[j] = x.head[y]; x.head[y] = j; }
      j++; q = p; p = s.indexOf('\n', p + 1);
    }
    EXI.set(b, x);
  }
  let y = 0; for (let z = 0; z < k.length; z++) y = Math.imul(y ^ k.charCodeAt(z), 16777619);
  for (let j = x.head[(y ^ y >>> 15) & EXM]; j >= 0; j = x.next[j]) if (s.startsWith(k, x.pos[j]) && s.charCodeAt(x.pos[j] + k.length) === 10) fn(x.row[j]);
}
// righe che hanno esattamente questo titolo (già normalizzato), in qualsiasi lingua, in ordine di catalogo
function exactRows(kind, k) {
  const c = CAT[kind]; if (!c || !c.rows || !k) return [];
  let out = c.exact.get(k); if (out) return out;
  out = []; const put = i => { if (!out.includes(i)) out.push(i); };
  // pochi titoli: si scorre il testo; dal settimo in poi (scaffale grande) conviene l'indice, che si costruisce una volta sola
  if ((c.exn = (c.exn || 0) + 1) > 6) { const asc = ASCII.test(k); for (const b of catBlobs(c)) if (asc ? b.only !== 2 : b.only !== 1) exactFind(b, k, put); }
  else catScan(catBlobs(c), '\n' + k + '\n', put, true);
  out.sort((a, b) => a - b);
  if (c.exact.size > 3000) c.exact.clear();
  c.exact.set(k, out); return out;
}
// Le card fuori schermo non pagano layout e disegno. La stima (82px di contenuto, circa 104 con bordi e spaziatura) vale solo per le card mai disegnate: a ogni ricostruzione dell'elenco
// le card nuove ricevono l'altezza che avevano quelle di prima (sizeRead / sizeApply), così lo scorrimento resta dov'era.
document.head.append(h('style', {}, '.list>.card{content-visibility:auto;contain-intrinsic-size:auto 82px}'));
// contain-intrinsic-size è l'altezza del contenuto: da quella della card si tolgono bordi e spaziatura (uguali per tutte le card dello stesso tipo)
function sizeRead(root) {
  const m = new Map(), pad = new Map();
  for (const el of root.querySelectorAll('.list>[data-flip]')) {
    const v = el.offsetHeight; if (!v) continue;
    let d = pad.get(el.className);
    if (d == null) { const cs = getComputedStyle(el); d = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0); pad.set(el.className, d); }
    if (v - d > 0) m.set(el.dataset.flip, v - d);
  }
  return m;
}
function sizeApply(root, m) { if (!m || !m.size) return; for (const el of root.querySelectorAll('.list>[data-flip]')) { const v = m.get(el.dataset.flip); if (v) el.style.containIntrinsicSize = 'auto ' + v + 'px'; } }
function catInfo(kind, id) {
  const c = CAT[kind]; if (!c || !c.rows) return null;
  const i = c.idx.get(String(id)); if (i == null) return null;
  const r = c.rows[i], o = Object.assign({ pos: i }, r);
  if (CATDEF[kind].cast) Object.defineProperty(o, 'cast', { get: () => r.cast, enumerable: true, configurable: true }); // si legge (e si scarica) solo se serve
  return o;
}
// Un titolo è "in elenco" se è visto/in collezione, desiderato o votato. Un documento senza stato sopravvive solo se un modulo lo trattiene
// (HOOKS.keep: partite, note): non entra nei contatori né in "Tutti", ha il suo filtro "Solo appunti" e nella scheda si può togliere del tutto.
const listed = d => !!d && (!!d.own || !!d.wish || d.rate != null);
const docKept = (kind, d) => HOOKS.keep.some(f => { try { return f(kind, d); } catch (e) { return false; } });
function dropItem(kind, id) {
  const prev = S[kind][id]; if (!prev) return;
  const copy = clone(prev); delete S[kind][id]; save(kind, id); render(true);
  toast((copy.name || '').slice(0, 60) + ' tolto da Ripiano', () => { if (S[kind][id]) return; putBack(kind, id, copy); render(true); });
}
function setItem(kind, id, base, patch) {
  const prev = S[kind][id] ? clone(S[kind][id]) : null;
  if (!prev && !docBudget(1).ok) { toast(DOCFULL + ' Togli qualche titolo per aggiungerne altri.'); return; }
  // visto (o in collezione) toglie dalla lista "da vedere" (o dai desideri)
  if (patch.own === true && !('wish' in patch)) patch = Object.assign({ wish: false }, patch);
  const cur = Object.assign({ id, name: base.name, year: base.year || null, own: false, wish: false, rate: null }, S[kind][id], patch, { t: Date.now() });
  // [extra] HOOKS.patch completa il documento (per esempio la data di visione); HOOKS.keep lo conserva se ha partite, note o dati a mano
  for (const f of HOOKS.patch) f(kind, prev, cur, patch);
  fxItemDiff(kind, id, prev, cur);
  const kept = !listed(cur) && docKept(kind, cur); // senza stato ma con partite o note: resta, tra i "Solo appunti"
  if (!listed(cur) && !kept) delete S[kind][id]; else S[kind][id] = cur;
  itSoft = true; itTouch = new Set(Object.keys(patch).filter(k => !ISKIP.has(k)).map(k => IGRP[k] || k));
  try { save(kind, id); } finally { itSoft = false; itTouch = null; }
  const post = S[kind][id] ? clone(S[kind][id]) : null; render(true);
  const cfg = kind === 'films' ? SHELF.film : SHELF.giochi;
  const off = !prev ? '' : prev.own && patch.own === false ? cfg.offOwn : prev.wish && patch.wish === false && !('own' in patch) ? cfg.offWish : prev.rate != null && patch.rate === null ? ': voto tolto' : '';
  if (off) toast((prev.name || base.name || '').slice(0, 60) + off + (kept ? '. Restano i tuoi appunti' : ''), () => { fxItemDiff(kind, id, S[kind][id], prev); undoItem(kind, id, prev, post); render(true); });
}
const num = n => Number(n).toLocaleString('it-IT', { useGrouping: 'always' });
// generi (bit del campo g) e piattaforme italiane (bit del campo prov, solo serie, dati di febbraio 2026)
const GENRES = ['Azione', 'Avventura', 'Animazione', 'Biografico', 'Commedia', 'Crime', 'Documentario', 'Drammatico', 'Famiglia', 'Fantasy', 'Noir', 'Game show', 'Storico', 'Horror', 'Musica', 'Musical', 'Giallo', 'News', 'Reality', 'Romantico', 'Fantascienza', 'Corto', 'Sport', 'Talk show', 'Thriller', 'Guerra', 'Western'];
const PROVIDERS = ['Netflix', 'Prime Video', 'Disney+', 'Apple TV+', 'NOW', 'HBO Max', 'Paramount+', 'Discovery+', 'RaiPlay', 'Mediaset Infinity', 'TIMvision', 'Crunchyroll'];
const bits = (mask, names) => names.filter((_, i) => mask & (1 << i));
const SHELF = {
  giochi: { kind: 'games', noun: 'board game', own: 'Aggiungi', owned: 'In collezione', ownCmp: true, ownChip: 'In collezione', wishChip: 'Lo desidero', wishOn: 'Nei desideri', wishMeta: 'nei desideri',
    ownAria: ['Aggiungi alla collezione ', 'Togli dalla collezione '], offOwn: ' tolto dalla collezione', offWish: ' tolto dai desideri', none: { own: 'Nessun gioco in collezione.', rate: 'Nessun gioco votato.', wish: 'Nessun gioco tra i desideri.' }, filters: [['own', 'In collezione'], ['rate', 'Votati'], ['wish', 'Desideri']], sortPos: 'Per classifica',
    ph: 'Cerca tra 32.000 giochi', top: 'I più alti in classifica', src: 'Classifica BoardGameGeek del 27 dicembre 2026.', miss: 'Non lo trovi? Il catalogo contiene i giochi in classifica su BoardGameGeek.', added: ' aggiunto alla collezione',
    side: r => [r.rank, 'BGG'], meta: r => [r.year || null, 'media ' + dec(r.avg)], short: r => [r.year || null, 'media ' + dec(r.avg)],
    long: r => [r.year || null, 'n. ' + r.rank + ' su BoardGameGeek', 'media ' + dec(r.avg) + ' su ' + num(r.users) + ' voti'], link: r => ['https://boardgamegeek.com/boardgame/' + r.id, 'Apri la scheda su BoardGameGeek'],
    emptyH: 'Lo scaffale dei giochi è vuoto.', emptyP: 'Cerca nel catalogo, che contiene oltre 32.000 giochi con la classifica di BoardGameGeek. Tocca Aggiungi per quelli che hai in collezione e apri la scheda per dare il tuo voto da 1 a 10.' },
  film: { kind: 'films', noun: 'film', own: 'Visto', owned: '✓ Visto', ownChip: 'L\'ho visto', wishChip: 'Voglio vederlo', wishOn: 'Da vedere', wishMeta: 'da vedere',
    ownAria: ['Segna come visto ', 'Togli dai visti '], offOwn: ' tolto dai visti', offWish: ' tolto da quelli da vedere', none: { own: 'Nessun film segnato come visto.', rate: 'Nessun film votato.', wish: 'Nessun film da vedere.' }, filters: [['own', 'Visti'], ['rate', 'Votati'], ['wish', 'Da vedere']], sortPos: 'Per popolarità',
    ph: 'Cerca tra 82.000 film, in qualsiasi lingua', top: 'I più votati su IMDb', src: 'Catalogo IMDb del 27 dicembre 2026: film con almeno 500 voti, più le uscite del 2026. Titoli in 11 lingue da Wikidata.', miss: 'Non lo trovi? Il catalogo ha i film con almeno 500 voti su IMDb e le uscite del 2026, con i titoli in 11 lingue.', missLite: 'Non lo trovi? Il catalogo ha i film con almeno 500 voti su IMDb e le uscite del 2026.', added: ' aggiunto ai visti',
    side: r => [dec(r.avg), 'IMDb'], meta: r => [r.alt || null, r.year || null], short: r => [r.alt || null, r.year || null],
    long: r => [r.alt || null, r.year || null, 'media IMDb ' + dec(r.avg) + ' su ' + num(r.users) + ' voti'], link: r => ['https://www.imdb.com/title/' + r.id + '/', 'Apri la scheda su IMDb'],
    emptyH: 'Nessun film segnato.', emptyP: 'Cerca tra 82.000 film, in italiano o in altre lingue. Tocca Visto per quelli che hai guardato; nella scheda dai il voto o lo metti tra quelli da vedere.' }
};

// ---------- toast e sheet ----------
let toastT = null, toastUndo = null, toastAt = 0;
// Nelle viste elenco il toast compare dalla parte opposta all'ultimo tocco: in alto, sotto la testata, se il dito era nella metà
// bassa dello schermo. Così non copre il pulsante appena usato e Annulla non finisce sotto il tocco successivo. Nella scheda resta in basso.
function toastPlace(fresh) {
  const el = $('toast');
  if (sheet) el.classList.remove('up'); else if (fresh) el.classList.toggle('up', FX.y > innerHeight / 2);
  el.style.setProperty('--toast-top', Math.round($('main').offsetTop + 4) + 'px');
}
// Entra con un piccolo rimbalzo; se è già visibile sobbalza e cambia testo. La riga in basso è il tempo che resta per Annulla.
function toast(text, undo) {
  const el = $('toast'), was = !el.hidden && !el.classList.contains('out'), line = el.querySelector('.toast-line');
  $('toast-t').textContent = text; toastUndo = undo || null; $('toast-u').hidden = !undo; el.hidden = false; toastAt = performance.now(); toastPlace(true);
  el.classList.remove('in', 'bump', 'out'); if (line) line.remove();
  if (!FX.off.matches) { void el.offsetWidth; el.classList.add(was ? 'bump' : 'in'); if (undo) el.append(h('i', { class: 'toast-line', 'aria-hidden': 'true' })); }
  clearTimeout(toastT); toastT = setTimeout(hideToast, 6000);
}
function hideToast() {
  const el = $('toast'); clearTimeout(toastT);
  el.classList.remove('in', 'bump');
  if (el.hidden || FX.off.matches || document.hidden) { el.hidden = true; el.classList.remove('out'); return; }
  el.classList.add('out');
  toastT = setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, 170);
}
$('toast').addEventListener('animationend', e => { if (e.target === $('toast')) $('toast').classList.remove('in', 'bump'); });
$('toast-u').addEventListener('click', e => {
  // un tocco arrivato appena il toast compare era diretto a quello che c'era sotto: non deve annullare nulla (la tastiera passa sempre)
  if (e.detail > 0 && performance.now() - toastAt < 400) return;
  const u = toastUndo; toastUndo = null; hideToast(); if (u) u(); });
let sheet = null; // {type, id}
// Il tasto Indietro (Android) chiude la scheda: all'apertura si aggiunge una voce di cronologia, alla chiusura la si consuma.
let opener = null, popSkip = 0, pushLater = false, closeT = 0, sheetAt = 0, swapAt = 0, shutAt = -1e9, shutXY = null, openXY = null;
// Il secondo tocco di un doppio tocco non deve arrivare a quello che compare sotto il dito: per 350 ms dopo la chiusura di una scheda
// la pagina sotto non riceve tocchi vicino al punto del tocco che l'ha chiusa (la X e il pulsante Numeri stanno nello stesso punto), e la X
// di una scheda aperta da meno di 300 ms con un tocco lì sopra non la richiude. Il resto dello schermo e la tastiera (detail 0) passano sempre.
// Voti: dopo un cambio, per 400 ms i tocchi sui voti (lo stesso o un altro) non contano: un doppio tocco non toglie né cambia il voto appena dato. La tastiera passa.
let voteAt = -1e9;
const voteTap = e => { const now = performance.now(); if (e && e.detail > 0 && now - voteAt < 400) return false; voteAt = now; return true; };
const nearTap = (e, p) => !!p && Math.hypot(e.clientX - p[0], e.clientY - p[1]) < 48;
const tapXY = () => performance.now() - (FX.pt || -1e9) < 700 ? [FX.x, FX.y] : null;
document.addEventListener('click', e => {
  if (!(e.detail > 0)) return;
  const now = performance.now();
  if ((now - shutAt < 350 && nearTap(e, shutXY)) || (sheet && now - sheetAt < 300 && nearTap(e, openXY) && e.target && e.target.closest && e.target.closest('#sheet-x'))) { e.preventDefault(); e.stopPropagation(); }
}, true);
const behind = () => [...document.body.children].filter(el => el.id !== 'sheet' && el.id !== 'toast' && !/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(el.tagName));
function openSheet(s) {
  if (ctl) { ctl.abort(); ctl = null; }
  if (!sheet) {
    const a = document.activeElement;
    opener = a && a !== document.body ? { id: a.id || '', label: a.getAttribute('aria-label') || '', text: a.id || a.getAttribute('aria-label') ? '' : a.textContent } : null;
    for (const el of behind()) el.inert = true;
    // riapertura mentre il "torna indietro" della chiusura precedente non è ancora arrivato: la voce si aggiunge dopo
    if (popSkip > 0) pushLater = true; else try { history.pushState({ sheet: 1 }, ''); } catch (e) {}
    document.body.classList.add('sheet-on'); sheetAt = performance.now(); openXY = tapXY(); fxMark('sheet', { delay: 140 }, 600);
    delete $('sheet-body').dataset.k; // apertura vera, anche della stessa scheda di prima: stagione del prossimo episodio e scorrimento in cima
  } else if (sheet.type !== s.type || sheet.id !== s.id) { swapAt = performance.now(); fxMark('sheet', { delay: 40 }, 600); }
  // una riapertura durante la discesa annulla la chiusura in corso
  clearTimeout(closeT); $('sheet').classList.remove('closing'); $('sheet').inert = false;
  sheet = s; $('sheet').hidden = false; toastPlace(); renderSheet();
  if (!sheet) return;
  const f = s.type === 'add' ? $('add-q') : s.type === 'manual' && !s.id ? $('m-title') : null;
  (f || $('sheet-x')).focus();
}
function shut() {
  if (!sheet) return;
  if (ctl) { ctl.abort(); ctl = null; }
  // lo stato si chiude subito (la pagina sotto è già aggiornata); la scheda scende per 220 ms e poi sparisce
  const box = $('sheet');
  sheet = null; shutAt = performance.now(); shutXY = tapXY(); box.classList.remove('busy'); document.body.classList.remove('sheet-on'); clearTimeout(closeT);
  if (FX.off.matches || document.hidden) box.hidden = true;
  else { box.classList.add('closing'); box.inert = true; closeT = setTimeout(() => { box.classList.remove('closing'); box.inert = false; if (!sheet) box.hidden = true; }, 230); }
  for (const el of box.querySelectorAll('[inert]')) el.inert = false; // pulsanti fermi durante l'estrazione di Cosa giochiamo
  for (const el of behind()) el.inert = false;
  toastPlace();
  FX.act = performance.now();
  render(true);
  // il fuoco torna al controllo che aveva aperto la scheda (ridisegnato: lo si ritrova per id, etichetta o testo)
  const o = opener; opener = null; let el = null;
  if (o) el = (o.id && $(o.id)) || [...$('view').querySelectorAll('button, a, input, select')].find(b => o.label ? b.getAttribute('aria-label') === o.label : !!o.text && b.textContent === o.text) || null;
  try { (el || $('tab-' + S.tab)).focus({ preventScroll: true }); } catch (e) {}
}
function closeSheet() {
  if (!sheet) return;
  shut();
  if (pushLater) { pushLater = false; return; } // la voce di questa scheda non era ancora stata aggiunta: niente da consumare
  try { if (history.state && history.state.sheet) { popSkip++; history.back(); } } catch (e) {}
}
addEventListener('popstate', () => {
  const mine = popSkip > 0 || !!sheet;
  if (popSkip > 0) {
    if (--popSkip === 0 && pushLater) { pushLater = false; if (sheet) try { history.pushState({ sheet: 1 }, ''); } catch (e) {} }
  } else if (sheet) shut();
  else { try { if (history.state && history.state.sheet) { popSkip++; history.back(); } } catch (e) {} } // Avanti su una voce di scheda già chiusa: si torna sotto
  // se la sezione è cambiata a scheda aperta, la voce precedente ha un hash vecchio: vale la sezione attuale
  if (mine) { try { if (location.hash.slice(1) !== S.tab) history.replaceState(history.state, '', '#' + S.tab); } catch (e) {} }
});
$('sheet-x').addEventListener('click', closeSheet);
// Il contenuto della scheda è appena cambiato sotto il dito (da Aggiungi alla scheda della serie): il secondo tocco di un doppio tocco
// era per il pulsante di prima e non deve segnare episodi o cambiare opzioni. La tastiera passa sempre.
$('sheet-body').addEventListener('click', e => { if (e.detail > 0 && performance.now() - swapAt < 280) { e.preventDefault(); e.stopPropagation(); } }, true);
addEventListener('keydown', e => {
  if (!sheet) return;
  if (e.key === 'Escape') { closeSheet(); return; }
  if (e.key !== 'Tab') return; // il fuoco resta dentro la scheda (e sul pulsante Annulla del toast, se c'è)
  const els = [...$('sheet').querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.getClientRects().length);
  if (!$('toast').hidden && !$('toast-u').hidden) els.push($('toast-u'));
  if (!els.length) return;
  const a = document.activeElement, i = els.indexOf(a);
  if (i < 0 || (e.shiftKey && i === 0) || (!e.shiftKey && i === els.length - 1)) { e.preventDefault(); els[e.shiftKey ? els.length - 1 : 0].focus(); }
});

// ---------- viste: serie ----------
// [extra] serie importate con stagioni stimate (est): la percentuale è approssimata finché i dati non vengono aggiornati
const isEst = s => !!s && !!s.est && s.manual !== false;
const dueText = sm => sm.due < sm.total ? (sm.due === 1 ? ' episodio uscito' : ' episodi usciti') : ' episodi';
function progLine(sm, show) { return sm.due ? sm.seen + ' di ' + sm.due + dueText(sm) + ', ' + (isEst(show) ? 'circa ' : '') + sm.pct + '%' : 'Nessun episodio uscito'; }
// copertina come in Scopri; il genere (colore) arriva dal catalogo delle serie se è già in memoria: da qui non lo si carica
function showCover(show) {
  const sc = window.Scopri; if (!sc || !sc.cover) return null;
  let g = 0; const c = CAT.series;
  if (c && c.rows && sc.findSeries) { try { const i = sc.findSeries(show); if (i >= 0) g = c.rows[i].g || 0; } catch (e) {} }
  try { return sc.cover(show.title, show.year, g, false, 'show:' + show.id); } catch (e) { return null; }
}
function showCard(show, sm, right) {
  const cov = showCover(show);
  // [extra] in pausa o abbandonata: la card perde colore. Il cambio avviene a scheda aperta: il segno parte al primo disegno a scheda chiusa
  const held = !!onHold(show) && !isDone(show, sm), hk = 'hold:' + show.id;
  if (FX.hold === show.id && !sheet) { FX.hold = null; fxMark(hk, { on: held, delay: 180 }, 460); }
  return fx(h('div', { class: 'card' + (cov ? ' sc-card' : '') + (held ? ' x-held' : ''), 'data-flip': show.id }, cov,
    h('button', { class: 'main', onclick: () => openSheet({ type: 'show', id: show.id }), 'aria-label': 'Apri ' + show.title + (right.say ? ', ' + right.say : '') },
      h('span', { class: 't' }, show.title), right.meta,
      h('span', { class: 'm num where' }, sm.last && !sm.next ? ['Sei arrivato a ', h('strong', {}, code(sm.last)), ' · '] : null, progLine(sm, show)), // con un "Prossimo" in vista, dire dove sei arrivato è una ripetizione
      fxProg(h('span', { class: 'prog', role: 'img', 'aria-label': sm.pct + '% visto' }, h('span', { style: 'width:' + sm.pct + '%' })), show.id, sm.pct / 100)),
    right.action || null), hk, 'fx-held', 'fx-woke');
}
// Ordine di "Da vedere": per ultima attività, ma fissato all'ingresso nella vista. Finché si resta lì una card non cambia posto
// né gruppo, così più tocchi nello stesso punto restano sulla stessa serie. render() lo azzera quando si entra nella vista.
let vedOrder = null;
const onHold = s => s.hold === 'pausa' || s.hold === 'stop' ? s.hold : ''; // [extra]
function viewVedere(root) {
  const rows = Object.values(S.shows).map(s => ({ s, sm: summary(s) })).filter(r => r.sm.next && !onHold(r.s)); // [extra] in pausa o abbandonate: fuori dalla coda
  rows.sort((a, b) => (b.s.last || b.s.added || 0) - (a.s.last || a.s.added || 0));
  const old = vedOrder, grp = r => { const o = old && old.get(r.s.id); return o ? o.g : r.sm.seen > 0; };
  if (old) { const at = r => { const o = old.get(r.s.id); return o ? o.i : -1; }; rows.sort((a, b) => at(a) - at(b)); } // le serie nuove in cima
  vedOrder = new Map(rows.map((r, i) => [r.s.id, { i, g: grp(r) }]));
  const started = rows.filter(r => vedOrder.get(r.s.id).g), fresh = rows.filter(r => !vedOrder.get(r.s.id).g);
  const card = r => showCard(r.s, r.sm, {
    meta: h('span', { class: 'm' }, 'Prossimo ', h('strong', {}, code(r.sm.next)), r.sm.next.date ? ' · uscito il ' + fmtDate(r.sm.next.date) : '', r.sm.todo.length > 1 ? ' · ' + r.sm.todo.length + ' da vedere' : ' · ultimo uscito'),
    action: fx(h('button', { class: 'check', 'aria-label': 'Segna visto ' + code(r.sm.next) + ' di ' + r.s.title, onclick: () => withUndo(r.s, c => setSeen(c, r.sm.next.s, r.sm.next.e, true), r.s.title + ' ' + code(r.sm.next) + ' visto') }, CHECK(), h('span', {}, 'S' + r.sm.next.s + 'E' + r.sm.next.e)), 'check:' + r.s.id, 'fx-check', '')
  });
  root.append(h('div', { class: 'bar' }, h('button', { class: 'btn', style: 'flex:1', onclick: () => openSheet({ type: 'add' }) }, '+ Aggiungi una serie')));
  if (!Object.keys(S.shows).length) { root.append(waiting('shows') ? skel(4) : emptyShows()); return; }
  if (!rows.length) root.append(h('div', { class: 'empty' }, h('h3', {}, 'Sei in pari con tutto.'), h('p', {}, 'Nessun episodio uscito ti aspetta. Guarda In uscita per sapere quando arriva il prossimo.')));
  if (started.length) root.append(h('h2', { class: 'sec' }, 'Stai guardando', h('span', { class: 'num' }, started.length === 1 ? '1 serie' : started.length + ' serie')), h('div', { class: 'list' }, started.map(card)));
  if (fresh.length) root.append(h('h2', { class: 'sec' }, 'Da iniziare'), h('div', { class: 'list' }, fresh.map(card)));
}
function emptyShows() {
  return h('div', { class: 'empty' }, h('h3', {}, 'Comincia dalla serie che stai guardando adesso.'),
    h('p', {}, 'Scrivi il titolo: Ripiano recupera stagioni, episodi e date di uscita. Poi indichi fin dove sei arrivato e da lì segni un episodio alla volta.'),
    h('button', { class: 'btn', onclick: () => openSheet({ type: 'add' }) }, 'Aggiungi la prima serie'),
    VIEWS.sscopri ? h('button', { class: 'btn ghost', onclick: () => { S.seg.serie = 'sscopri'; render(); } }, 'Non sai cosa guardare? Apri Scopri') : null);
}
function viewUscita(root) {
  const t = today(), items = [], tba = [];
  for (const s of Object.values(S.shows)) {
    if (s.hold === 'stop') continue; // [extra] le abbandonate escono dal calendario, quelle in pausa restano
    const sm = summary(s), dated = sm.coming.filter(e => e.date);
    dated.forEach((e, i) => items.push({ s, e, more: dated.length - 1 - i, first: i === 0 }));
    if (!dated.length && s.status !== 'ended' && (sm.coming.length || s.next)) tba.push(s);
  }
  items.sort((a, b) => a.e.date < b.e.date ? -1 : a.e.date > b.e.date ? 1 : 0);
  const running = Object.values(S.shows).filter(s => s.status !== 'ended' && s.hold !== 'stop');
  if (running.length) root.append(h('div', { class: 'bar' }, h('button', { class: 'btn ghost', style: 'flex:1', id: 'refresh-all', disabled: !!refreshing, onclick: refreshAll }, refreshing ? [h('span', { class: 'spin' }), refreshing] : 'Aggiorna le date delle serie in corso')));
  if (!items.length && !tba.length) { root.append(h('div', { class: 'empty' }, h('h3', {}, 'Nessuna uscita in calendario.'), h('p', {}, Object.keys(S.shows).length ? 'Le tue serie non hanno episodi annunciati. Aggiorna le date ogni tanto per scoprire le nuove stagioni.' : 'Aggiungi una serie in corso e qui trovi le date dei prossimi episodi.'))); return; }
  const groups = [['Domani', 1], ['Nei prossimi 7 giorni', 7], ['Entro un mese', 30], ['Più avanti', 1e9]];
  let lo = 0;
  for (const [label, hi] of groups) {
    let g = items.filter(x => { const d = days(t, x.e.date); return d > lo && d <= hi; });
    if (hi === 1e9) g = g.filter(x => x.first);
    lo = hi; if (!g.length) continue;
    root.append(h('h2', { class: 'sec' }, label), h('div', { class: 'list' }, g.map(x => {
      const d = parse(x.e.date), n = days(t, x.e.date);
      return h('div', { class: 'card' }, h('div', { class: 'day num' }, d.getDate(), h('small', {}, MESI[d.getMonth()])), window.Standalone ? showCover(x.s) : null,
        h('button', { class: 'main', onclick: () => openSheet({ type: 'show', id: x.s.id }) }, h('span', { class: 't' }, x.s.title),
          h('span', { class: 'm' }, h('strong', {}, code(x.e)), ' · ' + GIORNI[d.getDay()] + ' · ' + (n === 1 ? 'domani' : 'tra ' + n + ' giorni'), x.e.approx ? ' · data stimata' : '', hi === 1e9 && x.more ? ' · poi altri ' + x.more : '')));
    })));
  }
  if (tba.length) root.append(h('h2', { class: 'sec' }, 'Data da annunciare'), h('div', { class: 'list' }, tba.map(s => h('div', { class: 'card' }, h('div', { class: 'day' }, '?', h('small', {}, 'in arrivo')), window.Standalone ? showCover(s) : null, h('button', { class: 'main', onclick: () => openSheet({ type: 'show', id: s.id }) }, h('span', { class: 't' }, s.title), h('span', { class: 'm' }, s.next || 'Nuovi episodi annunciati, senza data'))))));
  root.append(h('p', { class: 'note' }, 'Le date sono quelle della prima messa in onda originale.'));
}
// ---------- stato di una serie: si decide solo qui ----------
// Conclusa con certezza: lo dice TVmaze (Ended), o chi l'ha inserita a mano scegliendo "Conclusa". Con dati importati e ancora stimati non lo sappiamo.
const surelyEnded = s => s.status === 'ended' && !isEst(s);
const isDone = (s, sm) => { sm = sm || summary(s); return !!sm.total && sm.seen === sm.total && surelyEnded(s); };
const MESI_L = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
// "7 gennaio", con l'anno solo se manca più di qualche settimana; pre: 'il' | 'dal' ("l'8 gennaio", "dall'11 marzo")
function dayText(d, pre) {
  const p = parse(d), g = p.getDate(), t = (g === 1 ? '1°' : g) + ' ' + MESI_L[p.getMonth()] + (p.getFullYear() !== new Date().getFullYear() && Math.abs(days(today(), d)) > 60 ? ' ' + p.getFullYear() : '');
  return !pre ? t : g === 8 || g === 11 ? (pre === 'il' ? 'l\'' : pre === 'dal' ? 'dall\'' : pre + ' ') + t : pre + ' ' + t;
}
// prossima stagione che comincia, o annunciata: { n, date } | { n } | { text }, null se non si sa niente
function nextSeason(s, sm) {
  const e = (sm || summary(s)).coming.find(x => x.e === 1); if (e) return { n: e.s, date: e.approx ? null : e.date };
  if (!s.next) return null;
  const m = /^Stagione (\d+) annunciata/.exec(s.next); return m ? { n: Number(m[1]) } : { text: s.next };
}
const seasonText = x => x.text ? 'nuovi episodi annunciati' : 'stagione ' + x.n + (x.date ? ' ' + dayText(x.date, 'dal') : ' annunciata');
// k: fin | pausa | stop | attesa (non ancora uscita) | nuova (da iniziare) | vedere | pari; v (solo in pari): data | annunciata | niente | dubbia
// l: etichetta breve, det: il dettaglio in minuscolo, c: classe della targhetta. In quest'ordine di precedenza.
function showStatus(s, sm) {
  sm = sm || summary(s); const ns = nextSeason(s, sm), up = sm.nextUp, end = surelyEnded(s) && !sm.coming.length, J = (...a) => a.filter(Boolean).join(' · '),
    ep = l => l + (up.approx ? 'verso ' : '') + dayText(up.date, 'il'), more = up && !(ns && ns.date === up.date) ? ep('nuovo episodio ') : ns && !ns.text ? seasonText(ns) : '';
  if (isDone(s, sm)) return { k: 'fin', c: 'ok done', l: 'Completata', det: 'serie conclusa' }; // anche se era in pausa: non resta niente da riprendere
  if (onHold(s)) return s.hold === 'stop' ? { k: 'stop', c: 'off', l: 'Abbandonata', det: '' } : { k: 'pausa', c: 'off', l: 'In pausa', det: more };
  const aired = sm.eps.some(e => e.aired);
  if (!aired && !sm.seen) return { k: 'attesa', c: 'soon', l: 'In arrivo', det: up ? ep('esce ') : 'data da definire' };
  if (!sm.seen) return { k: 'nuova', c: 'start', l: 'Da iniziare', det: J(end ? 'serie conclusa' : '', more) };
  if (sm.todo.length) return { k: 'vedere', c: 'hot', l: sm.todo.length + ' da vedere', det: J(end ? 'serie conclusa' : '', more) };
  const P = (v, det) => ({ k: 'pari', v, c: 'ok', l: 'In pari', det });
  if (up) return P('data', ns && ns.date === up.date ? more : ep('prossimo episodio '));
  if (ns) return P('annunciata', seasonText(ns));
  if (sm.coming.length) return P('annunciata', 'altri episodi annunciati, senza data');
  return s.status === 'ended' ? P('dubbia', 'non è certo che sia conclusa') : P('niente', 'nessun nuovo episodio annunciato');
}
const showState = (s, sm) => { const x = showStatus(s, sm); return [x.c, x.l]; };
// targhetta dello stato: colore, testo e segno, mai solo il colore
const STICON = { pausa: 'M9 5v14M15 5v14', stop: 'M6 6l12 12M18 6L6 18', attesa: 'M12 7v5l3.5 2M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18', nuova: 'M12 5v14M5 12h14', vedere: 'M8 5l11 7l-11 7z', pari: 'M5 12.5l4.5 4.5L19 7', fin: 'M2 12.5l4.5 4.5L15 8M12 16l1.5 1L22 8' };
function statePill(x) {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(g.namespaceURI, 'path');
  for (const [k, v] of [['viewBox', '0 0 24 24'], ['width', 12], ['height', 12], ['fill', x.k === 'vedere' ? 'currentColor' : 'none'], ['stroke', 'currentColor'], ['stroke-width', 3], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) g.setAttribute(k, v);
  p.setAttribute('d', STICON[x.k]); g.append(p); return h('span', { class: 'pill stato ' + x.c, 'data-st': x.k }, g, x.l);
}
// Ripiego: extra.js sostituisce VIEWS.tutte con la sua versione (filtri e ordinamento). Questa resta per quando extra.js non parte.
function viewTutte(root) {
  const all = Object.values(S.shows).sort((a, b) => a.title.localeCompare(b.title, 'it'));
  root.append(h('div', { class: 'bar' }, h('button', { class: 'btn', style: 'flex:1', onclick: () => openSheet({ type: 'add' }) }, '+ Aggiungi una serie')));
  if (!all.length) { root.append(waiting('shows') ? skel(4) : emptyShows()); return; }
  let seen = 0; const cards = all.map(s => { const sm = summary(s); seen += sm.seen; return showCard(s, sm, { meta: sm.next ? h('span', { class: 'm' }, 'Prossimo ', h('strong', {}, code(sm.next)), s.network ? ' · ' + s.network : '') : s.network ? h('span', { class: 'm' }, s.network) : null, action: statePill(showStatus(s, sm)) }); });
  root.append(h('h2', { class: 'sec' }, all.length + ' serie', h('span', { class: 'num' }, seen + ' episodi visti')), h('div', { class: 'list' }, cards));
}

// ---------- aggiornamento dati serie ----------
let ctl = null, refreshing = '';
async function refreshShow(show, signal, quiet) {
  const { raw } = await lookup((show.orig || show.title) + (show.year ? ' (' + show.year + ')' : ''), true, signal, show);
  const n = normShow(raw); if (!n) throw { code: 'invalid_json' };
  const cur = S.shows[show.id]; if (!cur) return;
  if (cur.year && n.year && Math.abs(n.year - cur.year) > 1) throw { code: 'mismatch' }; // omonima di un altro anno: non si tocca nulla
  // una risposta incompleta non cancella i dati buoni: i campi vuoti si saltano e, senza uno stato valido, resta quello di prima
  for (const k of ['orig', 'year', 'network', 'source']) if (!n[k]) delete n[k];
  if (!['running', 'ended', 'upcoming'].includes(raw.status) && cur.status) { n.status = cur.status; markTba(n.seasons, n.status); }
  // confronto senza badare all'ordine delle chiavi, che il database condiviso può cambiare
  const canon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, q) => { o[q] = v[q]; return o; }, {}) : v);
  if (quiet && !cur.est && canon(cur.seasons) === canon(n.seasons) && cur.status === n.status) return false;
  Object.assign(cur, n, { title: cur.title, updated: Date.now(), manual: false, est: false }); save('shows', cur.id); return true; // [extra] est:false: i dati non sono più stimati
}
async function refreshAll() {
  if (refreshing) return;
  const list = Object.values(S.shows).filter(s => s.status !== 'ended' && !s.manual && s.hold !== 'stop'); // [extra] niente chiamate per le abbandonate
  if (!list.length) { toast('Nessuna serie in corso da aggiornare'); return; }
  let done = 0, failed = 0, stop = false;
  for (const s of list) {
    refreshing = 'Aggiorno ' + (done + failed + 1) + ' di ' + list.length + '…'; render(true);
    try { await refreshShow(s); done++; } catch (e) { failed++; if (NOSAMPLE.concat('rate_limited', 'session_expired').includes(e && e.code)) { toast(errText(e, true)); stop = true; break; } }
  }
  refreshing = ''; render(true);
  if (!stop) toast(done + ' serie aggiornate' + (failed ? ', ' + failed + ' non riuscite' : ''));
}

// ---------- sheet: serie ----------
function sheetShow(body) {
  const show = S.shows[sheet.id];
  if (!show) { closeSheet(); return; }
  const id = show.id, sm = summary(show);
  $('sheet-title').textContent = show.title;
  const st = showStatus(show, sm);
  const when = e => e.date ? (e.aired ? ', uscito il ' : e.approx ? ', esce verso il ' : ', esce il ') + fmtDate(e.date) : '';
  const nx = sm.next || sm.nextUp;
  body.append(h('div', { class: 'kv' }, statePill(st), [show.year, show.network, show.status === 'ended' && !surelyEnded(show) ? 'Conclusa, da confermare' : { running: 'In corso', ended: 'Conclusa', upcoming: '' }[show.status]].filter(Boolean).join(' · ')),
    h('div', { class: 'where', style: 'display:flex;flex-direction:column;gap:4px' },
      h('p', { class: 'reached', style: 'margin:0;font-size:17px' }, sm.last ? ['Sei arrivato a ', h('strong', { class: 'num' }, code(sm.last))] : 'Non hai ancora iniziato'),
      nx ? h('p', { class: 'note num' }, 'Prossimo: ', h('strong', {}, code(nx)), when(nx)) : null,
      st.k === 'fin' ? h('p', { class: 'note' }, 'L\'hai vista tutta: la serie è conclusa.') : st.k === 'pari' ? h('p', { class: 'note', 'data-k': 'st-det' }, 'Hai visto tutto quello che è uscito' + (st.v === 'niente' || st.v === 'dubbia' ? ': ' + st.det : '') + '.') : null,
      h('div', { class: 'm num', style: 'font-size:13px;color:var(--muted)' }, sm.due ? [sm.seen + ' di ' + sm.due + dueText(sm) + (sm.due < sm.total ? ', ' : ' visti, '), h('strong', { class: 'pct' }, (isEst(show) ? 'circa ' : '') + sm.pct + '%'), sm.due < sm.total ? ' · ' + (sm.total - sm.due) + ' in arrivo' : ''] : 'Nessun episodio uscito'),
      fxProg(h('div', { class: 'prog', role: 'img', 'aria-label': sm.pct + '% visto' }, h('span', { style: 'width:' + sm.pct + '%' })), show.id, sm.pct / 100)));
  if (show.next) body.append(h('p', { class: 'note' }, show.next));
  body.append(h('label', { class: 'switch' }, h('input', { type: 'checkbox', id: 'upto', checked: S.upto, onchange: e => { S.upto = e.target.checked; LS.set('upto', S.upto); } }), 'Toccando un episodio segna anche i precedenti'));
  const openN = (sm.next || sm.coming[0] || sm.last || {}).s || show.seasons[show.seasons.length - 1].n;
  for (const s of show.seasons) {
    const eps = sm.eps.filter(e => e.s === s.n), nSeen = eps.filter(e => e.seen).length, all = nSeen === eps.length;
    const canMark = eps.some(e => e.aired && !e.seen), partial = eps.some(e => !e.aired && !e.seen);
    const grid = h('div', { class: 'eps' }, eps.map(e => fx(fx(h('button', {
      class: 'ep num' + (e.seen ? ' seen' : e.aired ? '' : ' wait') + (sm.next && sm.next.s === e.s && sm.next.e === e.e ? ' next' : '') + (sm.last && sm.last.s === e.s && sm.last.e === e.e ? ' last' : ''), 'data-k': 'e' + e.s + '-' + e.e,
      'aria-pressed': e.seen ? 'true' : 'false', 'aria-label': 'Stagione ' + e.s + ' episodio ' + e.e + (e.seen ? ', visto' : e.aired ? ', da vedere' : ', non ancora uscito') + (e.date ? ', ' + fmtDate(e.date) : ''),
      onclick: () => {
        if (e.seen) withUndo(show, c => setSeen(c, e.s, e.e, false), code(e) + ' segnato come non visto');
        else if (S.upto) withUndo(show, c => markUpTo(c, e.s, e.e), n => n > 1 ? n + ' episodi segnati come visti' : code(e) + ' visto');
        else withUndo(show, c => setSeen(c, e.s, e.e, true), code(e) + ' visto');
      }
    }, e.e, !e.aired && !e.seen ? h('small', {}, e.date ? parse(e.date).getDate() + '/' + (parse(e.date).getMonth() + 1) : '?') : null), 'ep:' + id + ':' + e.s + ':' + e.e, 'fx-on', 'fx-off'), sm.next && sm.next.s === e.s && sm.next.e === e.e ? 'next:' + id : '', 'fx-next', 'fx-next')));
    const range = s.start ? fmtDate(s.start) + (s.end && s.end !== s.start ? ' - ' + fmtDate(s.end) : '') : s.tba ? 'data da annunciare' : '';
    // "segna tutta" non tocca mai gli episodi non ancora usciti: resterebbero fuori da In uscita
    const bulk = canMark
      ? h('button', { class: 'btn ghost small', 'data-k': 'b' + s.n, onclick: () => withUndo(show, c => { for (const e of epList(c)) if (e.s === s.n && e.aired && !e.seen) setSeen(c, e.s, e.e, true); }, 'Stagione ' + s.n + (partial ? ': episodi usciti segnati come visti' : ' segnata come vista')) }, partial ? 'Segna gli episodi usciti' : 'Segna tutta la stagione')
      : nSeen ? h('button', { class: 'btn ghost small', 'data-k': 'b' + s.n, onclick: () => withUndo(show, c => { const sc = c.seasons.find(x => x.n === s.n); c.watched = Object.assign({}, c.watched, { [s.n]: '0'.repeat(sc ? sc.eps : s.eps) }); }, 'Stagione ' + s.n + ' azzerata') }, 'Azzera la stagione') : null;
    body.append(h('details', { class: 'season', open: s.n === openN || show.seasons.length === 1 },
      fx(h('summary', {}, h('span', {}, 'Stagione ' + s.n), h('em', { class: 'num' }, partial ? (eps.some(e => e.aired || e.seen) ? nSeen + '/' + eps.filter(e => e.aired || e.seen).length + ' · ' : '') + eps.filter(e => !e.aired && !e.seen).length + ' in arrivo' : nSeen + '/' + eps.length), all ? fx(h('span', { class: 'pill ok', style: 'flex:none' }, '✓'), 'season:' + id + ':' + s.n, 'fx-done') : null), all ? 'season:' + id + ':' + s.n : '', 'fx-sheen'),
      h('div', { class: 'in' }, range ? h('p', { class: 'note' }, range) : null, grid, bulk ? h('div', { class: 'row' }, bulk) : null)));
  }
  // [extra] pausa, voto e nota: li riempie extra.js da HOOKS.show. Dopo le stagioni: gli episodi, motivo per cui si apre la scheda, restano in prima schermata
  body.append(h('div', { class: 'mine', 'data-slot': 'mine' }));
  const del = h('button', { class: 'btn ghost small danger', 'data-k': 'del', onclick: () => {
    if (!sheet.confirm) { sheet.confirm = true; sheet.confirmAt = performance.now(); renderSheet(); return; }
    if (performance.now() - sheet.confirmAt < 600) return; // doppio tocco: la conferma deve essere un gesto distinto
    const cur = S.shows[id]; if (!cur) { closeSheet(); return; }
    const copy = clone(cur); delete S.shows[id]; save('shows', id); closeSheet();
    toast(copy.title + ' rimossa', () => { if (S.shows[copy.id]) return; S.shows[copy.id] = copy; save('shows', copy.id); render(true); });
  } }, sheet.confirm ? 'Tocca ancora per rimuovere' : 'Rimuovi la serie');
  body.append(h('div', { class: 'row' },
    h('button', { class: 'btn ghost small', 'data-k': 'upd', disabled: !!sheet.busy, onclick: async () => {
      const me = sheet, my = ctl = new AbortController(); me.busy = true; me.msg = ''; renderSheet();
      const near = () => { const m = $('upd-msg'); if (m && sheet === me) m.scrollIntoView({ block: 'nearest' }); }; near();
      try { await refreshShow({ id, orig: show.orig, title: show.title, year: show.year }, my.signal); me.msg = ''; if (sheet === me) toast('Dati aggiornati'); } catch (e) { if (!isAbort(e) && !my.signal.aborted) me.msg = errText(e, true); }
      me.busy = false; if (ctl === my) ctl = null; if (sheet === me) { renderSheet(); near(); }
    } }, 'Aggiorna i dati'),
    h('button', { class: 'btn ghost small', onclick: () => openSheet({ type: 'manual', id }) }, 'Modifica a mano'), del));
  // attesa ed esito stanno sotto il pulsante appena toccato, non in cima alla scheda
  if (sheet.busy) body.append(h('div', { class: 'row', id: 'upd-msg', role: 'status' }, h('span', { class: 'spin' }), h('span', { class: 'note' }, 'Cerco i dati aggiornati. Può volerci fino a un minuto.')));
  else if (sheet.msg) body.append(h('p', { class: 'note', id: 'upd-msg', role: 'alert', style: 'color:var(--warn)' }, sheet.msg));
  body.append(h('p', { class: 'note' }, (show.manual ? 'Inserita a mano. ' : 'Dati da TVmaze' + (show.updated ? ', aggiornati il ' + fmtDate(iso(new Date(show.updated))) : '') + '. Possono contenere errori: correggili con Modifica a mano. '), show.source ? h('a', { href: show.source, target: '_blank', rel: 'noopener' }, 'Fonte') : null));
  for (const f of HOOKS.show) f(body, show);
}
// "Cosa hai già visto?": al = { mode: 'none' | 'all' | 'upto', s, e }. Per compatibilità accetta anche 'none', 'all' o un numero di stagione.
function applyAlready(show, al) {
  if (al == null || al === 'none') return 0;
  if (typeof al !== 'object') al = al === 'all' ? { mode: 'all' } : { mode: 'upto', s: Number(al), e: 400 };
  if (al.mode === 'all') { const last = show.seasons[show.seasons.length - 1]; return markUpTo(show, last.n, last.eps, true); }
  if (al.mode === 'upto' && al.s > 0 && al.e > 0) return markUpTo(show, al.s, al.e, true);
  return 0;
}
// la stessa serie: stesso id IMDb o TVmaze; senza id, stesso titolo e stesso anno
function sameShow(a, b) {
  if (a.imdb && b.imdb) return a.imdb === b.imdb;
  if (a.tvmaze && b.tvmaze) return a.tvmaze === b.tvmaze;
  const k = x => norm(x.orig || x.title);
  return !!a.year && a.year === b.year && !!k(a) && (k(a) === k(b) || norm(a.title) === norm(b.title));
}
function addShow(n, already) {
  // già in lista: si aggiorna quella, non se ne crea una seconda
  const ex = Object.values(S.shows).find(x => sameShow(x, n));
  if (ex) { if (already && already.mode !== 'none' && applyAlready(ex, already)) { ex.last = Date.now(); save('shows', ex.id); } return ex; }
  const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const show = Object.assign({ id, added: Date.now(), updated: Date.now(), watched: {} }, n);
  if (applyAlready(show, already)) show.last = Date.now();
  S.shows[id] = show; save('shows', id); return show;
}
// getShow restituisce { seasons, status } (o null se i dati non bastano). La scelta vive in sheet.al, così sopravvive ai ridisegni.
function alreadySelect(getShow) {
  if (Array.isArray(getShow)) { const seasons = getShow; getShow = () => ({ seasons, status: 'ended' }); }
  const box = h('div', { class: 'already', id: 'already-box', style: 'display:flex;flex-direction:column;gap:10px' });
  const draw = keep => {
    if (!sheet.al) FX.last.delete('prog:already');
    const al = sheet.al = sheet.al || { mode: 'none' }, base = getShow();
    box.replaceChildren(h('label', { class: 'lab' }, 'Cosa hai già visto?', h('select', { class: 'field', id: 'already', onchange: e => { al.mode = e.target.value; draw('already'); } },
      [['none', 'Niente, la inizio adesso'], ['all', 'Tutto quello che è uscito finora'], ['upto', 'Sono arrivato a…']].map(([v, t]) => h('option', { value: v, selected: v === al.mode }, t)))));
    if (base && base.seasons.length) {
      const show = { seasons: base.seasons, status: base.status, watched: {} }, eps = epList(show), aired = eps.filter(e => e.aired);
      if (al.mode === 'upto' && aired.length) {
        const sns = [...new Set(aired.map(e => e.s))];
        if (!sns.includes(al.s)) { al.s = sns[sns.length - 1]; al.e = 1; }
        const mine = aired.filter(e => e.s === al.s), all = eps.filter(e => e.s === al.s);
        if (!mine.some(e => e.e === al.e)) al.e = al.e > mine[mine.length - 1].e ? mine[mine.length - 1].e : mine[0].e;
        box.append(h('div', { class: 'upto', style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px' },
          h('label', { class: 'lab' }, 'Stagione', h('select', { class: 'field', id: 'al-s', onchange: e => { al.s = Number(e.target.value); al.e = 1; draw('al-s'); } }, sns.map(n => h('option', { value: n, selected: n === al.s }, 'Stagione ' + n)))),
          h('label', { class: 'lab' }, 'Episodio', h('select', { class: 'field', id: 'al-e', onchange: e => { al.e = Number(e.target.value); draw('al-e'); } }, mine.map(e => h('option', { value: e.e, selected: e.e === al.e }, 'Episodio ' + e.e + (e.e === all.length ? ' (ultimo)' : ''))))))); 
        if (mine.length < all.length) box.append(h('p', { class: 'note' }, 'La stagione ' + al.s + ' ha ' + all.length + ' episodi: ne sono usciti ' + mine.length + '.'));
      }
      if (al.mode !== 'none' && !aired.length) box.append(h('p', { class: 'note' }, 'Nessun episodio è ancora uscito: non c\'è niente da segnare.'));
      const n = applyAlready(show, al);
      box.append(h('p', { class: 'note num already-pct', id: 'already-pct', role: 'status' }, h('strong', {}, n + ' di ' + eps.length + ' episodi'), ', ' + pctOf(n, eps.length) + '%' + (al.mode === 'upto' && n ? ': sei arrivato a S' + al.s + ' · E' + al.e : '')),
        fxProg(h('div', { class: 'prog', 'aria-hidden': 'true' }, h('span', { style: 'width:' + pctOf(n, eps.length) + '%' })), 'already', pctOf(n, eps.length) / 100));
    }
    if (keep && $(keep)) $(keep).focus();
  };
  box._draw = () => draw(); draw();
  return box;
}
function sheetAdd(body) {
  $('sheet-title').textContent = 'Aggiungi una serie';
  const run = async (q, row) => {
    q = (q || '').trim(); if (!q || !sheet || sheet.type !== 'add') return;
    if (ctl) ctl.abort();
    const me = sheet, seq = me.seq = (me.seq || 0) + 1, my = ctl = new AbortController();
    const live = () => sheet === me && me.seq === seq; // una risposta in ritardo di una ricerca interrotta o superata non deve scrivere nulla
    me.pick = row || null; me.q = q; me.typed = q; me.busy = true; me.msg = ''; me.res = null; me.alts = []; me.al = null; renderSheet();
    try {
      const { raw, web } = await lookup(row ? row.name + (row.alt ? ' / ' + row.alt : '') + (row.year ? ' (' + row.year + ')' : '') : q, false, my.signal, row);
      if (!live()) return;
      me.res = normShow(raw); me.web = web;
      me.alts = raw && Array.isArray(raw.alternatives) ? raw.alternatives.filter(x => typeof x === 'string').slice(0, 4).map(x => x.slice(0, 80)) : [];
      if (!me.res) me.msg = raw && typeof raw === 'object' && !Array.isArray(raw) && raw.found === false ? 'Non ho trovato una serie con questo titolo.' : 'Non sono riuscito a leggere i dati di questa serie. Riprova o aggiungila a mano.';
    } catch (e) { if (!live()) return; if (isAbort(e) || my.signal.aborted) return; me.msg = errText(e); }
    me.busy = false; if (ctl === my) ctl = null; renderSheet();
  };
  const typed = sheet.typed != null ? sheet.typed : sheet.q || '';
  body.append(h('form', { class: 'bar', onsubmit: e => { e.preventDefault(); if (!sheet.busy) run($('add-q').value); } },
    h('input', { class: 'field', id: 'add-q', type: 'search', placeholder: 'Titolo della serie', value: typed, autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Titolo della serie', oninput: e => { sheet.typed = e.target.value; drawSugg(); } }),
    h('button', { class: 'btn', type: 'submit', disabled: !!sheet.busy }, 'Cerca')));
  sheet.run = run;
  if (sheet.busy) body.append(h('p', { class: 'note', role: 'status' }, 'Scarico stagioni, episodi e date da TVmaze…'),
    h('div', { class: 'result sk skel', 'aria-hidden': 'true' }, h('span', { class: 'sk-l t' }), h('span', { class: 'sk-l w' }), h('span', { class: 'sk-l m' }), h('span', { class: 'sk-l f' })), h('button', { class: 'btn ghost small', 'data-k': 'stop', onclick: () => { sheet.seq = (sheet.seq || 0) + 1; if (ctl) { ctl.abort(); ctl = null; } sheet.busy = false; renderSheet(); } }, 'Interrompi'));
  // messaggio e alternative stanno sopra i suggerimenti, altrimenti finiscono fuori schermo
  if (sheet.msg) body.append(h('p', { class: 'note', id: 'add-msg', role: 'alert', style: 'color:var(--warn)' }, sheet.msg));
  if (sheet.alts && sheet.alts.length) body.append(h('h2', { class: 'sec' }, 'Forse cercavi'), h('div', { class: 'chips' }, sheet.alts.map(a => h('button', { class: 'chip', onclick: () => run(a) }, a))));
  const r = sheet.res;
  if (r) {
    const nEps = r.seasons.reduce((a, s) => a + s.eps, 0);
    const dup = Object.values(S.shows).find(s => norm(s.title) === norm(r.title));
    body.append(h('div', { class: 'result' }, h('h3', {}, r.title),
      h('div', { class: 'kv' }, [r.orig && r.orig !== r.title ? r.orig : '', r.year, r.network, { running: 'In corso', ended: 'Conclusa', upcoming: 'In arrivo' }[r.status]].filter(Boolean).join(' · ')),
      h('div', { class: 'num' }, r.seasons.length + (r.seasons.length === 1 ? ' stagione · ' : ' stagioni · ') + nEps + ' episodi'),
      r.next ? h('p', { class: 'note' }, r.next) : null,
      sheet.web ? null : h('p', { class: 'note', style: 'color:var(--warn)' }, ''),
      dup ? h('p', { class: 'note', style: 'color:var(--warn)' }, 'Hai già una serie con questo titolo.') : null,
      alreadySelect(() => r),
      h('button', { class: 'btn', 'data-k': 'addok', onclick: () => { const me = sheet; if (me.res !== r) return; const s = addShow(clone(r), me.al); toast(s.title + ' aggiunta'); S.seg.serie = 'vedere'; openSheet({ type: 'show', id: s.id }); } }, 'Aggiungi a Ripiano')));
  }
  body.append(h('div', { id: 'sugg', style: 'display:flex;flex-direction:column;gap:14px' }));
  body.append(h('button', { class: 'btn ghost small', style: 'align-self:flex-start', onclick: () => { const t = ($('add-q') ? $('add-q').value : sheet.q || '').trim(); openSheet({ type: 'manual', title: t, pick: sheet.pick && sheet.pick.name === t ? sheet.pick : null }); } }, 'Aggiungi a mano, senza ricerca'));
}
let suggSig = '';
function suggMore(what) {
  const inp = $('add-q'), c = CAT.series; if (what !== 'titles' || !inp || !$('sugg') || !sheet || sheet.type !== 'add' || !suggSig) return;
  const q = inp.value.trim(); if (q.length < 2) return;
  if (q + '|' + (searchCat('series', q) || []).slice(0, 8).join() + '|' + (!c.full && !c.moreErr) !== suggSig) drawSugg();
}
function drawSugg() {
  const box = $('sugg'), inp = $('add-q'); if (!box || !inp || !sheet || sheet.type !== 'add') return;
  box.replaceChildren(); suggSig = '';
  const nw = newOnes(suggIds); suggIds = null;
  const q = inp.value.trim();
  if (q.length < 2 || sheet.busy || ((sheet.res || sheet.msg) && q === sheet.q)) return;
  const c = loadCat('series', drawSugg);
  if (c.err) { box.append(h('p', { class: 'note', role: 'status' }, 'Catalogo non disponibile. Tocca Cerca per interrogare TVmaze.')); return; }
  if (!c.rows) { box.append(h('div', { class: 'row' }, h('span', { class: 'spin' }), h('span', { class: 'note' }, 'Carico il catalogo…'))); return; }
  catOn('series', suggMore);
  const hits = (searchCat('series', q) || []).slice(0, 8), partial = !c.full && !c.moreErr;
  suggSig = q + '|' + hits.join() + '|' + partial;
  if (!hits.length && partial) { box.append(h('p', { class: 'note', role: 'status' }, 'Cerco anche negli altri titoli…')); return; }
  if (!hits.length) { box.append(h('p', { class: 'note', id: 'sugg-none', role: 'status' }, 'Nessun titolo nel catalogo con queste parole. Tocca Cerca per provare su TVmaze con il titolo originale o inglese.')); return; }
  box.append(h('h2', { class: 'sec' }, 'Dal catalogo'), partial ? h('p', { class: 'note', role: 'status' }, 'Cerco anche negli altri titoli…') : '', h('div', { class: 'list' }, hits.map(i => {
    const r = c.rows[i];
    const cov = window.Scopri && Scopri.cover ? Scopri.cover(r.name, r.year, r.g || 0, false, 'series:' + r.id) : null;
    return nw.mark(h('button', { class: 'card' + (cov ? ' sc-card' : ''), onclick: () => { inp.value = r.name; sheet.typed = r.name; sheet.run(r.name, r); } }, cov, h('span', { class: 'main' }, h('span', { class: 't' }, r.name),
      h('span', { class: 'm num' }, [r.alt || null, r.year || null, (v => v.seasons ? v.seasons + (v.seasons === 1 ? ' stagione' : ' stagioni') + (v.eps ? ' · ' + v.eps + ' episodi' : '') : null)(seriesNow(r)), ['Conclusa', 'In corso', 'In arrivo', null][seriesNow(r).st]].filter(Boolean).join(' · ')))), r.id);
  })), h('p', { class: 'note' }, 'Tocca una serie per recuperare episodi e date. Catalogo IMDb del 27 dicembre 2026. Se non la trovi, tocca Cerca.'));
  suggIds = nw.now;
}
const parseCounts = v => String(v).split(/[^0-9]+/).filter(Boolean).map(Number).filter(n => n > 0 && n <= 400).slice(0, 80);
function sheetManual(body) {
  const shown = sheet.id ? S.shows[sheet.id] : null;
  if (sheet.id && !shown) { closeSheet(); toast('Questa serie non c\'è più'); return; }
  $('sheet-title').textContent = shown ? 'Modifica ' + shown.title : 'Aggiungi a mano';
  const pk = !shown && sheet.pick && sheet.pick.seasons && sheet.pick.eps >= sheet.pick.seasons ? sheet.pick : null;
  const est = pk ? Array.from({ length: pk.seasons }, (_, i) => Math.floor(pk.eps / pk.seasons) + (i < pk.eps % pk.seasons ? 1 : 0)).join(', ') : '';
  // i valori scritti vivono in sheet.v: un ridisegno (errore di compilazione, toast, snapshot) non li cancella
  const v = sheet.v = sheet.v || { title: shown ? shown.title : sheet.title || '', eps: shown ? shown.seasons.map(s => s.eps).join(', ') : est, status: shown ? shown.status : pk ? ['ended', 'running', 'upcoming', 'running'][pk.st] : 'ended' };
  const draft = () => { const counts = parseCounts(v.eps); return counts.length ? { status: v.status, seasons: markTba(counts.map((eps, i) => ({ n: i + 1, eps, start: null, end: null, dates: null })), v.status) } : null; };
  const submit = e => {
    e.preventDefault();
    const cur = sheet.id ? S.shows[sheet.id] : null; // riletta adesso: uno snapshot può aver sostituito l'oggetto mostrato
    if (sheet.id && !cur) { closeSheet(); toast('Questa serie non c\'è più'); return; }
    const title = v.title.replace(/\s+/g, ' ').trim().slice(0, 140), counts = parseCounts(v.eps);
    if (!title || !counts.length) { sheet.msg = 'Scrivi il titolo e almeno un numero di episodi, per esempio 10, 10, 8. Ogni stagione può avere al massimo 400 episodi.'; renderSheet(); const m = $('m-msg'); if (m) m.scrollIntoView({ block: 'nearest' }); return; }
    const status = v.status;
    if (cur) {
      // le stagioni si associano per posizione e tengono il loro numero: 1, 2, 4 resta 1, 2, 4 e i visti non si spostano
      const prev = cur.seasons, lastN = prev.length ? prev[prev.length - 1].n : 0;
      cur.title = title; cur.status = status;
      cur.seasons = counts.map((eps, i) => {
        const old = prev[i], n = old ? old.n : lastN + (i - prev.length + 1);
        if (old && old.eps === eps) return old;
        const s = { n, eps, start: old ? old.start || null : null, end: old ? old.end || null : null, dates: null };
        if (old && old.tba) s.tba = true; // una stagione annunciata resta "da annunciare" anche se cambia il numero di episodi
        return s;
      });
      save('shows', cur.id); openSheet({ type: 'show', id: cur.id }); toast('Serie modificata');
    } else {
      const s = addShow({ title, orig: '', year: null, network: '', status, seasons: draft().seasons, next: '', source: '', manual: true }, sheet.al);
      openSheet({ type: 'show', id: s.id }); toast(title + ' aggiunta');
    }
  };
  const again = () => { const b = $('already-box'); if (b && b._draw) b._draw(); };
  body.append(h('form', { style: 'display:flex;flex-direction:column;gap:14px', onsubmit: submit },
    h('label', { class: 'lab' }, 'Titolo', h('input', { class: 'field', id: 'm-title', value: v.title, autocomplete: 'off', oninput: e => { v.title = e.target.value; } })),
    h('label', { class: 'lab' }, 'Episodi di ogni stagione, separati da virgola', h('input', { class: 'field', id: 'm-eps', inputmode: 'numeric', placeholder: '10, 10, 8', value: v.eps, autocomplete: 'off', oninput: e => { v.eps = e.target.value; again(); } })),
    pk ? h('p', { class: 'note', style: 'color:var(--warn)' }, 'Il catalogo conosce solo il totale: ' + pk.eps + ' episodi in ' + pk.seasons + ' stagioni. La divisione qui sopra è una stima, correggila.') : null,
    h('label', { class: 'lab' }, 'Stato', h('select', { class: 'field', id: 'm-status', onchange: e => { v.status = e.target.value; again(); } }, [['ended', 'Conclusa'], ['running', 'In corso'], ['upcoming', 'In arrivo']].map(([val, t]) => h('option', { value: val, selected: val === v.status }, t)))),
    shown ? h('p', { class: 'note' }, 'Gli episodi già segnati restano. Se cambi il numero di episodi di una stagione, le date dei singoli episodi diventano stimate.') : alreadySelect(draft),
    sheet.msg ? h('p', { class: 'note', id: 'm-msg', role: 'alert', style: 'color:var(--warn)' }, sheet.msg) : null,
    h('button', { class: 'btn', type: 'submit' }, shown ? 'Salva' : 'Aggiungi')));
}

// ---------- viste: film e giochi ----------
function itemRow(cfg, id, name, year, meta, side) {
  const mine = S[cfg.kind][id] || {}, fk = cfg.kind + ':' + id;
  // copertina come in Scopri (generata da scopri.js); il voto o la posizione passano nella riga dei dettagli
  const cov = window.Scopri && window.Scopri.cover, info = cov ? catInfo(cfg.kind, id) : null;
  if (cfg.xmeta && S[cfg.kind][id]) meta = meta.concat(cfg.xmeta(mine)); // [extra] partite, data di visione
  if (cov && side) meta = meta.concat(cfg.kind === 'games' ? 'n. ' + side[0] + ' BGG' : 'IMDb ' + side[0]); // titolo italiano e anno per primi, il voto in coda
  return h('div', { class: 'card' + (cov ? ' sc-card' : ''), 'data-flip': id },
    cov ? cov(name, year, info ? info.g || 0 : 0, false, cfg.kind + ':' + id) : side ? h('div', { class: 'rank num' }, side[0], h('small', {}, side[1])) : null,
    h('button', { class: 'main', onclick: () => openSheet({ type: 'item', tab: cfg === SHELF.film ? 'film' : 'giochi', id, name, year }), 'aria-label': 'Apri ' + name }, h('span', { class: 't' }, name), h('span', { class: 'm num' }, meta.filter(Boolean).join(' · '), mine.wish ? ' · ' + cfg.wishMeta : '')),
    mine.rate != null ? fx(h('span', { class: 'vote num', 'aria-label': 'Il tuo voto: ' + dec(mine.rate) }, dec(mine.rate)), 'rate:' + fk, 'fx-stamp', '') : null,
    fx(h('button', { class: 'own' + (cfg.ownCmp ? ' cmp' : ''), 'aria-pressed': mine.own ? 'true' : 'false', 'aria-label': cfg.ownAria[mine.own ? 1 : 0] + name, onclick: () => setItem(cfg.kind, id, { name, year }, { own: !mine.own }) }, mine.own ? cfg.owned : cfg.own), 'own:' + fk, 'fx-on', 'fx-off'));
}
// callback unica per loadCat: una funzione nuova a ogni disegno si accumulerebbe e a catalogo arrivato ridisegnerebbe a raffica
function collCatDone() { if (VIEWS[S.seg[S.tab]] === viewCollezione) render(true); }
function viewCollezione(root) {
  const cfg = SHELF[S.tab], st = S.sh[S.tab], all = Object.values(S[cfg.kind]);
  const cat = loadCat(cfg.kind, collCatDone);
  const f = { all: all.filter(listed), own: all.filter(g => g.own), rate: all.filter(g => g.rate != null), wish: all.filter(g => g.wish), notes: all.filter(g => !listed(g) && docKept(cfg.kind, g)) };
  if (waiting(cfg.kind)) { root.append(skel(4)); return; }
  if (!all.length) { root.append(h('div', { class: 'empty' }, h('h3', {}, cfg.emptyH), h('p', {}, cfg.emptyP), h('button', { class: 'btn', onclick: () => { S.seg[S.tab] = catSeg(S.tab); render(); const q = $('gq'); if (q) q.focus(); } }, 'Apri il catalogo'))); return; }
  // [extra] filtri, ordinamenti e barra aggiunti dai moduli: cfg.xfilters [chiave, etichetta, g => bool] (chip mostrato se non vuoto),
  // cfg.xsorts [chiave, etichetta, (a, b) => n], cfg.xbar(root, elenco, st, riga) => { list, none, after(root) }
  const xf = cfg.xfilters || [], xs = cfg.xsorts || [];
  for (const [k, , fn] of xf) f[k] = all.filter(fn);
  const some = x => f[x[0]].length || st.filter === x[0]; // i filtri vuoti non si mostrano
  const filters = [['all', 'Tutti']].concat(cfg.filters.filter(some), xf.filter(some), [['notes', 'Solo appunti']].filter(some));
  if (!f[st.filter]) st.filter = 'all';
  root.append(h('div', { class: 'chips' }, filters.map(([k, l]) => h('button', { class: 'chip num', 'aria-pressed': st.filter === k ? 'true' : 'false', onclick: () => { st.filter = k; render(); } }, l + ' ' + f[k].length))));
  const list = f[st.filter].slice();
  const pos = g => { const i = catInfo(cfg.kind, g.id); return i ? i.pos : 1e9; };
  const xsort = xs.find(x => x[0] === st.sort);
  list.sort(xsort ? xsort[2] : st.sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'it') : st.sort === 'rank' ? (a, b) => pos(a) - pos(b) : (a, b) => (b.rate == null ? -1 : b.rate) - (a.rate == null ? -1 : a.rate) || a.name.localeCompare(b.name, 'it'));
  const rated = f.rate, avg = rated.length ? rated.reduce((a, g) => a + g.rate, 0) / rated.length : 0;
  root.append(h('div', { class: 'bar' }, h('p', { class: 'note num', style: 'flex:1' }, rated.length ? 'Media dei tuoi voti: ' + dec(avg.toFixed(1)) : 'Nessun voto ancora'),
    h('select', { class: 'field', id: 'gsort', 'aria-label': 'Ordina per', style: 'height:40px', onchange: e => { st.sort = e.target.value; render(); } }, [['rate', 'Per mio voto'], ['name', 'Per nome'], ['rank', cfg.sortPos]].concat(xs).map(([v, t]) => h('option', { value: v, selected: v === st.sort }, t)))));
  const row = g => { const i = catInfo(cfg.kind, g.id); return itemRow(cfg, g.id, g.name, g.year, i ? cfg.short(i) : [g.year, cat.rows ? 'aggiunto a mano' : null], i ? cfg.side(i) : null); };
  const xb = (cfg.xbar && cfg.xbar(root, list, st, row)) || { list };
  if (!xb.list.length && (list.length ? xb.none : true)) root.append(h('p', { class: 'note' }, (list.length && xb.none) || (cfg.none && cfg.none[st.filter]) || (st.filter === 'all' && f.notes.length ? 'Nessun titolo in elenco. Quelli con sole partite o note sono in Solo appunti.' : 'Niente in questo elenco.')));
  root.append(h('div', { class: 'list' }, xb.list.map(row)));
  if (xb.after) xb.after(root);
}
// segmento del catalogo di una sezione: resta valido anche se un modulo riordina SEGS o toglie il Catalogo dei film a favore di Scopri
const catSeg = tab => { const want = tab === 'film' ? ['fcat', 'fscopri'] : ['catalogo'], hit = want.find(k => SEGS[tab].some(x => x[0] === k) && VIEWS[k]); return hit || SEGS[tab][0][0]; };
// Aggiunta a mano di un titolo che il catalogo non ha (per i moduli: addByHand('films' | 'games', nome)). Restituisce l'id, o null se c'è già.
function addByHand(kind, name) {
  const cfg = kind === 'films' ? SHELF.film : SHELF.giochi, nm = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!nm) return null;
  const ex = Object.values(S[kind]).find(g => g.custom && norm(g.name) === norm(nm));
  if (ex) { toast(nm.slice(0, 60) + ' c\'è già nel tuo elenco'); return null; }
  const id = 'c' + Date.now().toString(36);
  setItem(kind, id, { name: nm, year: null }, { own: true, custom: true }); if (!S[kind][id]) return null;
  toast(nm.slice(0, 60) + cfg.added, () => { delete S[kind][id]; save(kind, id); render(true); });
  return id;
}
function viewCatalogo(root) {
  // il campo di ricerca resta fuori dall'elenco che viene ridisegnato
  const cfg = SHELF[S.tab], st = S.sh[S.tab];
  root.append(h('div', { class: 'bar' }, h('input', { class: 'field', id: 'gq', type: 'search', placeholder: cfg.ph, autocomplete: 'off', 'aria-label': cfg.ph, value: st.q, oninput: e => { st.q = e.target.value; st.limit = 50; st.askMsg = ''; clearTimeout(catT); catT = setTimeout(drawCatalog, 150); } })), h('div', { id: 'glist', style: 'display:flex;flex-direction:column;gap:14px' }));
  catIds = null; drawCatalog();
}
let catT = 0; // la ricerca parte 150 ms dopo l'ultimo tasto
function drawCatalog() {
  clearTimeout(catT);
  const box = $('glist'); if (!box) return;
  const fk = focusKey(box), hts = sizeRead(box); box.replaceChildren();
  drawCatalogIn(box); sizeApply(box, hts); focusBack(box, fk);
}
// arrivano i titoli nelle altre lingue: l'elenco si rifà solo se la ricerca in corso cambia risultato, altrimenti sparisce solo l'avviso
let catShown = null;
function catalogMore(what) {
  const box = $('glist'), cfg = SHELF[S.tab]; if (what !== 'titles' || !box || !cfg || !catShown || catShown.kind !== cfg.kind) return;
  const c = CAT[cfg.kind], st = S.sh[S.tab], q = st.q.trim(); if (!q || q !== catShown.q) return;
  const found = searchCat(cfg.kind, q) || [];
  if (found.length + ':' + found.slice(0, st.limit).join() !== catShown.sig) { drawCatalog(); return; }
  const m = $('gmore'); if (m && c.full) m.remove(); else if (m && c.moreErr) drawCatalog();
}
function drawCatalogIn(box) {
  const cfg = SHELF[S.tab], st = S.sh[S.tab]; if (!cfg) return; // catalogo arrivato mentre si passa alle serie: la vista sta per cambiare
  const c = loadCat(cfg.kind, drawCatalog);
  if (c.err) { box.append(h('p', { class: 'note', style: 'color:var(--warn)' }, 'Non riesco a caricare il catalogo. Controlla la connessione e riprova.'), h('button', { class: 'btn ghost small', style: 'align-self:flex-start', onclick: () => { catRetry(cfg.kind); drawCatalog(); } }, 'Riprova')); return; }
  if (!c.rows) { box.append(h('h2', { class: 'sec', role: 'status' }, 'Carico il catalogo…'), skel(6)); return; }
  catOn(cfg.kind, catalogMore);
  const q = st.q.trim(), found = searchCat(cfg.kind, q), total = found ? found.length : c.rows.length;
  const shown = found ? found.slice(0, st.limit) : c.rows.slice(0, st.limit).map((r, i) => i);
  catShown = { kind: cfg.kind, q, sig: total + ':' + shown.join() };
  box.append(h('h2', { class: 'sec' }, found ? num(total) + (total === 1 ? ' risultato' : ' risultati') : cfg.top));
  if (found && !c.full && !c.moreErr) box.append(h('p', { class: 'note', id: 'gmore', role: 'status' }, 'Cerco anche negli altri titoli…'));
  else if (found && !c.full && c.moreErr) box.append(h('div', { class: 'row' }, h('span', { class: 'note', style: 'color:var(--warn)' }, 'Ricerca solo su titolo originale e italiano: gli altri titoli non sono arrivati.'), h('button', { class: 'btn ghost small', onclick: () => { catRetry(cfg.kind); drawCatalog(); } }, 'Riprova')));
  const nw = newOnes(catIds); catIds = nw.now;
  box.append(h('div', { class: 'list' }, shown.map(i => { const r = c.rows[i]; return nw.mark(itemRow(cfg, r.id, r.name, r.year, cfg.meta(r), cfg.side(r)), r.id); })));
  if (total > shown.length) box.append(h('button', { class: 'btn ghost', onclick: () => { const from = shown.length; st.limit += 50; drawCatalog(); showNewFrom(document.querySelector('#view .list'), from); } }, 'Mostra altri 50'));
  if (found) box.append(h('div', { class: 'row' }, h('span', { class: 'note' }, st.askMsg || (!c.full && c.moreErr && cfg.missLite) || cfg.miss),
    window.Standalone ? null : h('button', { class: 'btn ghost small', disabled: !!st.asking, onclick: () => askTitle(cfg, st) }, st.asking ? [h('span', { class: 'spin' }), 'Chiedo a Claude…'] : 'Titolo italiano? Chiedi a Claude l\'originale'), h('button', { class: 'btn ghost small', style: 'white-space:normal', onclick: () => addByHand(cfg.kind, q) }, 'Aggiungi "' + q.slice(0, 30) + '" a mano')));
  else box.append(h('p', { class: 'note' }, cfg.src));
}
async function askTitle(cfg, st) {
  const q = st.q.trim(); if (!q || st.asking) return;
  st.asking = true; st.askMsg = ''; drawCatalog();
  try {
    const sample = await getSample();
    const r = await sample.json('A user of a personal ' + cfg.noun + ' tracker typed this title, probably the Italian one: ' + JSON.stringify(q.slice(0, 120)) + '. Reply with ONLY a JSON array of up to 3 strings: the English (international) title and the original-language title of the ' + cfg.noun + ' they most likely mean, most likely first. Titles only, no years, no other text.');
    const t = (Array.isArray(r) ? r : []).filter(x => typeof x === 'string').map(x => x.slice(0, 120)).find(x => (searchCat(cfg.kind, x) || []).length);
    if (st.q.trim() !== q) { st.asking = false; drawCatalog(); return; } // nel frattempo è stato scritto altro
    if (t) { st.q = t; st.limit = 50; const inp = $('gq'); if (inp && SHELF[S.tab] === cfg) inp.value = t; }
    else st.askMsg = 'Claude non ha trovato un titolo presente nel catalogo. Puoi aggiungerlo a mano.';
  } catch (e) { st.askMsg = e && e.code === 'rate_limited' ? 'Troppe richieste in poco tempo. Riprova tra un minuto.' : 'La ricerca con Claude non è disponibile adesso.'; }
  st.asking = false; drawCatalog();
}
function sheetItem(body) {
  const cfg = SHELF[sheet.tab], kind = cfg.kind, id = sheet.id, info = catInfo(kind, id), mine = S[kind][id] || {};
  const name = mine.name || sheet.name || (info && info.name) || '', year = mine.year || sheet.year || (info && info.year) || null;
  $('sheet-title').textContent = name;
  const facts = (info ? cfg.long(info) : [year, 'Aggiunto a mano']).filter(Boolean).join(' · '), gcov = kind === 'games' && window.Scopri && Scopri.cover ? Scopri.cover(name, year, 0, false, 'games:' + id) : null;
  // scheda gioco: copertina piccola accanto ai dati, come film e serie (per i film la testata la mette scopri.js)
  body.append(gcov ? h('div', { class: 'sc-hero mini', 'data-hero': 'game' }, gcov, h('div', { class: 'sc-facts' }, h('div', { class: 'sc-fact num' }, facts))) : h('div', { class: 'kv num' }, facts));
  body.append(h('div', { class: 'chips' },
    fx(h('button', { class: 'chip', 'data-k': 'own', 'aria-pressed': mine.own ? 'true' : 'false', onclick: () => setItem(kind, id, { name, year }, { own: !mine.own }) }, (mine.own ? '✓ ' : '') + cfg.ownChip), 'own:' + kind + ':' + id, 'fx-on', 'fx-off'),
    fx(h('button', { class: 'chip', 'data-k': 'wish', 'aria-pressed': mine.wish ? 'true' : 'false', onclick: () => setItem(kind, id, { name, year }, { wish: !mine.wish }) }, mine.wish ? '✓ ' + cfg.wishOn : cfg.wishChip), 'wish:' + kind + ':' + id, 'fx-on', 'fx-off')));
  // voto: un'onda sale da 1 fino al numero scelto, che timbra; la scritta accanto cambia a rullo
  const rk = 'rate:' + kind + ':' + id, wave = n => (n - 1) * 22;
  body.append(h('h2', { class: 'sec' }, 'Il tuo voto', fx(h('span', {}, mine.rate != null ? dec(mine.rate) + ' su 10' : 'non votato'), rk, 'fx-roll', 'fx-roll', mine.rate ? wave(mine.rate) : 0)),
    h('div', { class: 'votes' }, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => fx(h('button', { class: 'num', 'data-k': 'v' + n, 'aria-pressed': mine.rate != null && Math.floor(mine.rate) === n ? 'true' : 'false', 'aria-label': 'Voto ' + n, onclick: e => { if (!voteTap(e)) return; setItem(kind, id, { name, year }, Object.assign({ rate: mine.rate === n ? null : n }, kind === 'films' && mine.rate !== n ? { own: true } : {})); } }, n), mine.rate != null && n <= mine.rate ? rk : '', n === Math.floor(mine.rate || 0) ? 'fx-on' : 'fx-wave', '', wave(n))).concat(halfBtn(mine.rate == null ? null : mine.rate, v => setItem(kind, id, { name, year }, { rate: v })))),
    h('p', { class: 'note' }, 'Tocca +½ per il mezzo punto (7,5). Tocca di nuovo il voto per toglierlo.'));
  body.append(h('div', { class: 'mine', 'data-slot': 'mine' })); // [extra] data di visione, partite, nota: li riempie extra.js da HOOKS.item
  for (const f of HOOKS.item) f(body, { cfg, kind, id, info, mine, name, year });
  if (info) { const [href, label] = cfg.link(info); body.append(h('a', { href, target: '_blank', rel: 'noopener' }, label)); } // il collegamento esterno chiude la scheda
  if (S[kind][id] && !listed(mine)) body.append(h('p', { class: 'note' }, 'Non è più in elenco: resta in Ripiano solo per le partite o le note che hai scritto.'),
    h('button', { class: 'btn ghost small danger', 'data-k': 'drop', style: 'align-self:flex-start', onclick: () => dropItem(kind, id) }, 'Togli da Ripiano'));
}

// ---------- render ----------
const TABS = ['serie', 'film', 'giochi'];
// Punti di estensione per i file aggiuntivi (caricati dopo app.js): si possono aggiungere voci a SEGS, VIEWS e SHEETS,
// e funzioni a HOOKS.item (fine della scheda film/gioco: (body, {cfg, kind, id, info, mine, name, year})) e HOOKS.show (fine della scheda serie: (body, show)).
const SHEETS = { show: sheetShow, add: sheetAdd, manual: sheetManual, item: sheetItem };
// [extra] HOOKS.keep: (kind, doc) => true se il documento va conservato anche senza visto/desiderio/voto; HOOKS.patch: (kind, prev, cur, patch)
// in setItem prima del salvataggio, può completare cur; HOOKS.watch: (show, vistiPrima) in withUndo dopo ogni cambio di episodi.
// Le schede hanno un contenitore [data-slot="mine"] in alto per i controlli personali. SHELF.<tab> accetta xfilters, xsorts, xbar, xmeta.
const HOOKS = { item: [], show: [], keep: [], patch: [], watch: [] };
// Il segmento salvato o chiesto da un modulo può non esserci più (per esempio 'fcat' se Scopri prende il posto del Catalogo dei film): si ripiega.
function segFix() { for (const t in SEGS) if (!SEGS[t].some(x => x[0] === S.seg[t])) S.seg[t] = t === 'film' && S.seg[t] === 'fcat' && VIEWS.fscopri && SEGS.film.some(x => x[0] === 'fscopri') ? 'fscopri' : SEGS[t][0][0]; }
const SEGS = { serie: [['vedere', 'Da vedere'], ['uscita', 'In uscita'], ['tutte', 'Tutte']], film: [['fcoll', 'I miei film'], ['fcat', 'Catalogo']], giochi: [['collezione', 'Collezione'], ['catalogo', 'Catalogo']] };
const VIEWS = { vedere: viewVedere, uscita: viewUscita, tutte: viewTutte, collezione: viewCollezione, catalogo: viewCatalogo, fcoll: viewCollezione, fcat: viewCatalogo };
function badge(k) {
  if (k === 'vedere') { const n = Object.values(S.shows).reduce((a, s) => a + (!onHold(s) && summary(s).todo.length ? 1 : 0), 0); return n || ''; /* quante serie hanno episodi da vedere, non quanti episodi */ } // [extra] senza le serie in pausa o abbandonate
  if (k === 'collezione') return Object.values(S.games).filter(listed).length || '';
  if (k === 'fcoll') return Object.values(S.films).filter(listed).length || '';
  return '';
}
// Barra delle sezioni e segmenti. La pillola del segmento è .seg::before: sopravvive al ridisegno e scivola sotto la voce attiva.
// I segmenti possono avere larghezze diverse: posizione e larghezza si leggono dal pulsante scelto (--sx, --sw).
function fxPill() { const box = $('seg'), b = box.querySelector('[aria-selected="true"]'); if (!b) return; box.style.setProperty('--sx', b.offsetLeft + 'px'); box.style.setProperty('--sw', b.offsetWidth + 'px'); }
addEventListener('resize', fxPill);
try { document.fonts.addEventListener('loadingdone', fxPill); } catch (e) {}
function drawChrome() {
  const tab = S.tab, segs = SEGS[tab], seg = S.seg[tab], box = $('seg');
  document.body.dataset.tab = tab;
  for (const t of TABS) $('tab-' + t).setAttribute('aria-selected', tab === t ? 'true' : 'false');
  box.replaceChildren(...segs.map(([k, l], i) => { const b = badge(k); return h('button', { role: 'tab', 'aria-selected': seg === k ? 'true' : 'false', onclick: () => {
    if (S.tab !== tab) return; // tocco arrivato su una testata non più attuale
    const from = segs.findIndex(x => x[0] === S.seg[tab]);
    if (i === from) { render(); return; }
    if (S.wantSeg) delete S.wantSeg[tab];
    S.seg[tab] = k; nav('seg', i > from ? 1 : -1, () => render());
  } }, l, b ? fxCount(h('b', { class: 'num' }, b), 'badge:' + k, b) : null); }));
  fxPill();
  return seg;
}
// Segmento salvato prima di un ricaricamento ma registrato più tardi da un file aggiuntivo: si applica appena compare in SEGS.
function applyWant() {
  const w = S.wantSeg; if (!w) return;
  for (const t in SEGS) if (w[t] != null && SEGS[t].some(x => x[0] === w[t])) { S.seg[t] = w[t]; delete w[t]; }
}
// Il fuoco sopravvive al ridisegno delle viste: si ritrova il controllo per id, per card (data-flip) e classe, per etichetta o per testo.
function focusKey(root) {
  const a = document.activeElement; if (!a || a === document.body || !root.contains(a)) return null;
  const card = a.closest('[data-flip]');
  return { id: a.id, flip: card && card !== a ? card.dataset.flip : '', cls: a.classList[0] || '', tag: a.tagName, label: a.getAttribute('aria-label') || '', text: a.textContent };
}
function focusBack(root, k) {
  if (!k) return;
  const a = document.activeElement; if (a && a !== document.body && a.isConnected) return;
  let el = k.id ? $(k.id) : null;
  if (!el && k.flip) { const c = [...root.querySelectorAll('[data-flip]')].find(x => x.dataset.flip === k.flip); el = c ? [...c.querySelectorAll(k.tag)].find(x => !k.cls || x.classList.contains(k.cls)) || null : null; }
  if (!el && !k.flip) el = [...root.querySelectorAll('button, a, select, input')].find(b => b.tagName === k.tag && (k.label ? b.getAttribute('aria-label') === k.label : b.textContent === k.text)) || null;
  if (el && !el.disabled) try { el.focus({ preventScroll: true }); } catch (e) {}
}
let started = false, late = false, lateOk = false;
function render(keepScroll) {
  if (!started) return; // un file aggiuntivo può chiamare render() prima di start(): il primo disegno spetta a start()
  // mentre la pagina carica ogni file aggiuntivo chiede un ridisegno: con molti titoli se ne fa uno solo, alla fine
  if (document.readyState === 'loading' && !lateOk && (late || KINDS.reduce((n, k) => n + Object.keys(S[k]).length, 0) > 80)) { if (!late) { late = true; document.addEventListener('DOMContentLoaded', () => render(), { once: true }); setTimeout(() => { lateOk = true; if (document.readyState === 'loading') render(); }, 1500); } return; } // un file che tarda non lascia la pagina vuota
  applyWant(); segFix();
  const seg = drawChrome();
  const root = $('view'), main = $('main'), top = main.scrollTop, key = S.tab + ':' + seg, same = root.dataset.k === key;
  const flip = keepScroll && !sheet && same ? fxFlipRead(root) : null;
  if (!(keepScroll && same)) vedOrder = null; // ingresso nella vista: "Da vedere" si riordina
  // àncora: la prima card in vista deve restare dov'è dopo il ridisegno (le altezze delle card fuori schermo sono stimate, la sola posizione non basta)
  let anc = null;
  const cardKey = c => { const v = c.querySelector('.sc-cov'); return c.dataset.flip || (v && v.dataset.art) || ''; };
  if (keepScroll && same && top > 0) { // in cima all'elenco non serve: lì resta visibile la ricerca
    const mt = main.getBoundingClientRect().top, cs = root.querySelectorAll('.list > .card');
    for (let i = 0; i < cs.length; i++) {
      const r = cs[i].getBoundingClientRect(); if (r.bottom <= mt + 4) continue;
      if (r.height) { anc = []; for (let k = i; k < Math.min(i + 6, cs.length); k++) { const id = cardKey(cs[k]); if (id) anc.push([id, cs[k].getBoundingClientRect().top - mt]); } }
      break;
    }
    if (anc && !anc.length) anc = null;
  }
  const fk = same ? focusKey(root) : null;
  if (VIEWS[seg] === viewCatalogo && same && $('gq')) drawCatalog();
  else { const hts = keepScroll && same ? sizeRead(root) : null; root.dataset.k = key; root.replaceChildren(); VIEWS[seg](root); sizeApply(root, hts); stagger(root, key, !!keepScroll && same); }
  focusBack(root, fk);
  main.scrollTop = keepScroll ? top : 0;
  if (anc) {
    const fix = () => { // se la prima card non c'è più (filtrata o spostata) vale la successiva
      if (root.dataset.k !== key) return;
      const by = new Map(); for (const c of root.querySelectorAll('.list > .card')) { const id = cardKey(c); if (id && !by.has(id)) by.set(id, c); }
      const a = anc.find(x => by.has(x[0])); if (!a) return;
      const d = by.get(a[0]).getBoundingClientRect().top - main.getBoundingClientRect().top - a[1]; if (Math.abs(d) > 1) main.scrollTop += d;
    };
    // le card vicine prendono l'altezza vera solo dopo il disegno: si ricontrolla per qualche istante, finché chi usa l'app non scorre da sé
    let live = true; const stop = () => { live = false; };
    for (const ev of ['wheel', 'touchstart', 'keydown']) main.addEventListener(ev, stop, { once: true, passive: true });
    const again = () => { if (live) fix(); };
    fix(); requestAnimationFrame(() => { again(); requestAnimationFrame(again); });
    for (const t of [120, 300, 600]) setTimeout(again, t);
    setTimeout(stop, 700);
  }
  fxFlipPlay(root, flip);
  // con la scheda aperta la si ridisegna, tranne mentre si scrive o si sceglie in un campo (la casella di spunta non conta)
  if (sheet && keepScroll) { const a = document.activeElement; if (!(a && $('sheet').contains(a) && a.matches('input:not([type=checkbox]), select, textarea'))) renderSheet(); }
}
function renderSheet() {
  if (!sheet) return;
  const body = $('sheet-body'), sc = body.parentNode.scrollTop, open = [...body.querySelectorAll('details')].map(d => d.open);
  const k = sheet.type + ':' + (sheet.id || ''), fresh = body.dataset.k !== k;
  // il fuoco sopravvive al ridisegno: lo si ritrova per id o per data-k
  const a = document.activeElement, had = !fresh && a && body.contains(a);
  const esc = v => window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\\]]/g, '\\$&');
  const fk = had ? (a.id ? '#' + esc(a.id) : a.dataset.k ? '[data-k="' + esc(a.dataset.k) + '"]' : '') : '';
  let sel = null; if (had && a.id && a.tagName === 'INPUT') { try { sel = [a.selectionStart, a.selectionEnd]; } catch (e) {} }
  body.dataset.k = k;
  body.replaceChildren();
  SHEETS[sheet.type](body);
  if (!sheet) return;
  $('sheet').classList.toggle('busy', !!sheet.busy); // filo che corre sotto la testata mentre Claude cerca
  // cambio di contenuto a scheda già aperta (da Aggiungi alla scheda, a Modifica a mano): solo il corpo sale in dissolvenza
  if (fresh && !FX.off.matches && body.animate && performance.now() - sheetAt > 450) body.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: EASE });
  if (sheet.type === 'add') drawSugg();
  if (!fresh) { body.querySelectorAll('details').forEach((d, i) => { if (open[i] != null) d.open = open[i]; }); body.parentNode.scrollTop = sc; }
  else body.parentNode.scrollTop = 0;
  if (had) {
    let el = null; try { el = fk ? body.querySelector(fk) : null; } catch (e) {}
    try { (el && !el.disabled ? el : $('sheet-x')).focus({ preventScroll: true }); if (el && sel && sel[0] != null) el.setSelectionRange(sel[0], sel[1]); } catch (e) {}
  }
}
// le sezioni non accumulano voci di cronologia: l'hash (#serie #film #giochi) si sostituisce
function go(tab) {
  const d = TABS.indexOf(tab) - TABS.indexOf(S.tab), k0 = $('view').dataset.k; S.tab = tab;
  if (d) nav('tab', d > 0 ? 1 : -1, () => render()); else if (k0 && k0 !== tab + ':' + S.seg[tab]) nav('seg', 1, () => render()); else render();
  try { if (location.hash.slice(1) !== tab) history.replaceState(history.state, '', '#' + tab); } catch (e) { try { location.hash = tab; } catch (e2) {} }
}
for (const t of TABS) $('tab-' + t).addEventListener('click', () => go(t));
addEventListener('hashchange', () => { const t = location.hash.slice(1); if (sheet) return; if (TABS.includes(t) && t !== S.tab) go(t); });

function start(d) {
  d = d || {};
  try { if (history.state && history.state.sheet) history.replaceState(null, ''); } catch (e) {} // voce rimasta da una scheda aperta prima di un ricaricamento
  const hs = location.hash.slice(1);
  if (TABS.includes(hs)) S.tab = hs; else if (TABS.includes(d.tab)) S.tab = d.tab;
  S.wantSeg = {};
  if (d.seg && typeof d.seg === 'object') for (const t in SEGS) if (typeof d.seg[t] === 'string') S.wantSeg[t] = d.seg[t];
  if (d.q) for (const t in S.sh) if (typeof d.q[t] === 'string') S.sh[t].q = d.q[t];
  cloud.boot = !!(window.claude && window.claude.use); started = true; render(); initCloud();
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ tab: S.tab, seg: S.seg, q: { film: S.sh.film.q, giochi: S.sh.giochi.q } }));
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
