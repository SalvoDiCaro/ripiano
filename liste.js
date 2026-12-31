/* Ripiano: Liste. Raccolte con nome, emoji e colore che mescolano serie, film e giochi, condivise tra i telefoni.
   Il server accetta solo documenti shows, films e games: qui non nascono tipi nuovi, i dati stanno in due campi dei documenti che ci sono già.
     li  { codiceLista: istante }   appartenenza di quel titolo. Positivo: messo in lista in quell'istante; negativo: tolto in quell'istante.
                                    Alla fusione vince l'istante più grande in valore assoluto; a parità vince "tolto".
     ld  { codiceLista: { n, e, c, t, x } }   che cos'è la lista: nome, emoji, colore e quando sono stati scelti (t); x > 0 eliminata in
                                    quell'istante, x < 0 rimessa con Annulla. Nome ed esistenza si fondono separatamente: rinominare
                                    una lista che l'altro telefono ha appena eliminato non la fa tornare, e l'Annulla ritrova il nome nuovo.
   La definizione sta su un solo documento, uno qualunque (l'"ospite", di solito un titolo della lista): così anche una lista vuota è
   condivisa e rinominare costa una scrittura sola. Ogni telefono ricorda le definizioni viste (D): se l'ospite sparisce, settle() le
   rimette su un altro titolo. Entrambe le fusioni sono "prendi il più recente": stesso risultato in qualunque ordine, e si scrive solo
   se nei documenti manca davvero qualcosa. A riposo quindi nessuna scrittura.
   Dati di questo telefono: ripiano.liste.def (definizioni note), .tolti (titoli usciti dallo scaffale), .ordine */
(() => {
  'use strict';
  try {
  const get = k => LS.get('liste.' + k), put = (k, v) => LS.set('liste.' + k, v), now = () => Date.now(), pnow = () => performance.now();
  const whole = s => String(s == null ? '' : s).replace(/[\p{Cs}\u0000-\u0008]/gu, ''); // mezze emoji e zeri: il server rifiuterebbe tutto il documento
  const cut = (s, n) => Array.from(whole(s).replace(/\s+/g, ' ').trim()).slice(0, n).join('').trim();
  const pl = (n, a, b) => num(n) + ' ' + (n === 1 ? a : b);
  const safe = (f, d) => function () { try { return f.apply(this, arguments); } catch (e) { console.error('liste', e); return d; } };
  const isO = x => !!x && typeof x === 'object' && !Array.isArray(x), CODE = /^[a-z0-9]{6,16}$/, isT = v => Number.isInteger(v) && v !== 0 && Math.abs(v) < 1e14;
  const NMAX = 40, LMAX = 60, HOSTMAX = 40, PAGE = 60;

  // ---------- fusione ----------
  const readLi = d => { const o = {}, a = d && d.li; if (isO(a)) for (const k in a) if (CODE.test(k) && isT(a[k])) o[k] = a[k]; return o; };
  const later = (a, b) => { a = a || 0; b = b || 0; const x = Math.abs(a), y = Math.abs(b); return x === y ? Math.min(a, b) : x > y ? a : b; };
  const okDef = v => isO(v) && typeof v.n === 'string' && !!cut(v.n, NMAX) && isT(v.t) && v.t > 0;
  const defOf = v => { const o = { n: cut(v.n, NMAX), e: typeof v.e === 'string' ? whole(v.e.slice(0, 16)) : '', c: Number.isInteger(v.c) && v.c >= 0 && v.c < 8 ? v.c : 0, t: v.t }; if (isT(v.x)) o.x = v.x; return o; };
  const readLd = d => { const o = {}, a = d && d.ld; if (isO(a)) for (const k in a) if (CODE.test(k) && okDef(a[k])) o[k] = defOf(a[k]); return o; };
  const face = v => v.n + '\n' + v.e + '\n' + v.c;
  function joinDef(a, b) {
    if (!a || !b) return a || b;
    const w = a.t !== b.t ? (a.t > b.t ? a : b) : face(a) >= face(b) ? a : b, o = { n: w.n, e: w.e, c: w.c, t: w.t };
    const x = a.x || b.x ? (Math.abs(a.x || 0) === Math.abs(b.x || 0) ? Math.max(a.x || 0, b.x || 0) : later(a.x, b.x)) : 0; if (x) o.x = x; // a parità resta eliminata
    return o;
  }
  const sameDef = (a, b) => !!a && !!b && a.t === b.t && (a.x || 0) === (b.x || 0) && face(a) === face(b);
  const joinAll = (a, b, f) => { const o = {}; for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) o[k] = f(a[k], b[k]); return o; };
  const joinLi = (a, b) => joinAll(a, b, later), joinLd = (a, b) => joinAll(a, b, joinDef);
  const sameLi = (a, b) => { const x = Object.keys(a); return x.length === Object.keys(b).length && x.every(k => a[k] === b[k]); };
  const sameLd = (a, b) => { const x = Object.keys(a); return x.length === Object.keys(b).length && x.every(k => sameDef(a[k], b[k])); };
  // porta nel documento ciò che gli manca; true se è cambiato davvero qualcosa
  function lift(d, li, ld) {
    const a = readLi(d), b = readLd(d), m = joinLi(a, li), n = joinLd(b, ld); let ch = false;
    if (!sameLi(a, m)) { d.li = m; ch = true; }
    if (!sameLd(b, n)) { d.ld = n; ch = true; }
    return ch;
  }
  const merge0 = window.mergeDoc;
  window.mergeDoc = function (kind, remote, local, base) {
    const out = merge0(kind, remote, local, base);
    if (out && out !== local && out !== remote) try {
      const li = joinLi(readLi(remote), readLi(local)), ld = joinLd(readLd(remote), readLd(local));
      if (Object.keys(li).length) out.li = li; else delete out.li;
      if (Object.keys(ld).length) out.ld = ld; else delete out.ld;
    } catch (e) { console.error('liste', e); }
    return out;
  };

  // Tempi per elemento di app.js. li e ld hanno già i loro, uno per lista: app.js non ne tiene altri. Così rinominare una lista, o rimettere a posto
  // ciò che mancava, non vale come "qualcuno ha toccato questo titolo" e non riporta indietro un titolo tolto. Aggiungerlo a una lista invece sì (touched).
  for (const k of ['li', 'ld']) { SKNOW.add(k); ISKIP.add(k); }
  for (const id in pers) if (S.shows[id]) pers[id] = persOf(S.shows[id]);
  for (const k of ['games', 'films']) for (const id in itk[k]) if (S[k][id]) itk[k][id] = itOf(S[k][id]);
  const touched = (kind, id, t) => { const p = kind === 'shows' ? pers[id] : itk[kind][id]; if (p) p.ft = Object.assign({}, p.ft, { [kind === 'shows' ? '.li' : 'li']: t }); };
  const fuse0 = window.fuse;
  window.fuse = function (kind, a, b) {
    const out = fuse0.apply(this, arguments);
    try { const li = joinLi(readLi(a), readLi(b)), ld = joinLd(readLd(a), readLd(b)); if (Object.keys(li).length) out.li = li; else delete out.li; if (Object.keys(ld).length) out.ld = ld; else delete out.ld; } catch (e) { console.error('liste', e); }
    return out;
  };

  // ---------- ciò che questo telefono sa ----------
  const D = {}; { const o = get('def'); if (isO(o)) for (const k in o) if (CODE.test(k) && okDef(o[k])) D[k] = defOf(o[k]); }
  const GONE = new Map(); { const o = get('tolti'); if (Array.isArray(o)) for (const x of o) if (Array.isArray(x) && typeof x[0] === 'string' && isO(x[1])) GONE.set(x[0], { li: readLi({ li: x[1] }) }); }
  const saveGone = () => { while (GONE.size > 200) GONE.delete(GONE.keys().next().value); put('tolti', [...GONE].map(([k, v]) => [k, v.li])); };
  const known = new Map(); // per documento, gli ultimi li e ld visti: un Annulla che rimette una copia vecchia non li fa dimenticare
  const note = (key, d) => { if (d && (d.li || d.ld)) known.set(key, { li: readLi(d), ld: readLd(d), d }); else known.delete(key); };
  const goes = (key, li) => { if (!Object.keys(li).length) return; const g = GONE.get(key); GONE.delete(key); GONE.set(key, { li: g ? joinLi(g.li, li) : li }); saveGone(); };
  // il titolo è tornato: riprende ciò che ricordavamo delle sue liste, tolto compreso. true se gli mancava qualcosa
  const comes = (key, d) => { const g = GONE.get(key); if (!g) return false; GONE.delete(key); saveGone(); return lift(d, g.li, {}); };
  let idx = null, seenS = [], settleT = 0, orphan = true; // orphan: c'è una definizione che non ha ancora un documento dove stare
  const alive = c => { const d = D[c]; return !!d && !(d.x > 0); };
  // unisce a D le definizioni che stanno nei documenti di un tipo
  function learn(kinds) {
    let ch = false;
    for (const k of kinds) for (const id in S[k]) { const d = S[k][id]; note(k + '/' + id, d); if (!d.ld) continue; const ld = readLd(d); for (const c in ld) { const j = joinDef(D[c], ld[c]); if (!sameDef(j, D[c])) { D[c] = j; ch = true; } } }
    idx = null; if (ch) put('def', D); return ch;
  }
  learn(KINDS);
  function index() {
    if (idx && KINDS.every((k, i) => S[k] === seenS[i])) return idx; idx = new Map(); seenS = KINDS.map(k => S[k]);
    for (const k of KINDS) for (const id in S[k]) { const d = S[k][id]; if (!d.li) continue; const li = readLi(d); for (const c in li) if (li[c] > 0) { if (!idx.has(c)) idx.set(c, []); idx.get(c).push({ kind: k, id, t: li[c] }); } }
    return idx;
  }
  const member = d => { if (!d || !d.li) return false; const li = readLi(d); for (const c in li) if (li[c] > 0 && (!D[c] || alive(c))) return true; return false; }; // lista ancora sconosciuta (dati in arrivo): vale come viva
  const keepMine = safe((kind, d) => member(d), false); HOOKS.keep.push(keepMine);
  const keptByOthers = (kind, d) => HOOKS.keep.some(f => { if (f === keepMine) return false; try { return f(kind, d); } catch (e) { return false; } });
  // titolo che sta in Ripiano solo per le liste (o perché ci è stato): non è in collezione e non è un appunto
  const onlyList = (kind, d) => !!d && kind !== 'shows' && (!!d.li || !!d.ld) && !listed(d) && !keptByOthers(kind, d);

  // Ogni definizione nota deve stare in almeno un documento. Scrive solo se non è così.
  const cloudOk = () => !cloud.on || KINDS.every(k => cloud.ready[k]);
  const later2 = ms => { clearTimeout(settleT); settleT = setTimeout(safe(settle), ms); };
  function settle() {
    clearTimeout(settleT); if (!cloudOk()) return; // prima i dati dello scaffale: si riprova al loro arrivo
    const at = {}, docs = []; let ch = false;
    for (const k of KINDS) for (const id in S[k]) docs.push(k + '/' + id);
    docs.sort((a, b) => (a < b ? 1 : -1)); // le serie per prime: non spariscono da sole
    const doc = key => { const i = key.indexOf('/'); return S[key.slice(0, i)][key.slice(i + 1)]; }, todo = new Map();
    for (const key of docs) { const d = doc(key); if (!d.ld) continue; const ld = readLd(d); for (const c in ld) { if (at[c]) at[c].all = joinDef(at[c].all, ld[c]); else at[c] = { key, all: ld[c] }; } }
    orphan = !docs.length; if (orphan) return; // scaffale vuoto: la lista aspetta qui il primo titolo
    for (const c in D) {
      const o = at[c], want = joinDef(D[c], o && o.all); if (!sameDef(want, D[c])) { D[c] = want; ch = true; }
      if (o && sameDef(o.all, want)) continue;
      const room = key => Object.keys(doc(key).ld || {}).length + (todo.get(key) || []).length < HOSTMAX, mine = (index().get(c) || []).map(x => x.kind + '/' + x.id).sort((a, b) => (a < b ? 1 : -1));
      const key = (o && o.key) || mine.find(room) || docs.find(k => listed(doc(k)) && room(k)) || docs.find(room) || docs[0];
      if (!todo.has(key)) todo.set(key, []); todo.get(key).push(c);
    }
    if (ch) put('def', D);
    for (const [key, cs] of todo) { const add = {}; for (const c of cs) add[c] = D[c]; const i = key.indexOf('/'), k = key.slice(0, i), id = key.slice(i + 1); if (lift(S[k][id], {}, add)) save(k, id); }
  }

  // ciò che resta di un film o di un gioco uscito dalla collezione ma ancora in una lista
  const stub = (w, o, t) => { const d = { id: w.id, name: w.name, year: w.year || null, own: false, wish: false, rate: null, t, li: o.li }; if (Object.keys(o.ld).length) d.ld = o.ld; for (const k of ['custom', 'pic', 'picUrl']) if (w[k] != null) d[k] = w[k]; return d; };
  // Un titolo è cambiato o sparito qui. Annulla e importazioni rimettono copie vecchie o lo cancellano senza sapere delle liste: qui le ritrova.
  function mend(kind, id, d) {
    const key = kind + '/' + id, old = known.get(key); idx = null;
    if (!d && old && kind !== 'shows' && member(old)) d = S[kind][id] = stub(old.d, old, now());
    if (d) { if (old) lift(d, old.li, old.ld); comes(key, d); if (d.li || d.ld) learnOne(key, d); else known.delete(key); return; }
    if (!old) return; known.delete(key); goes(key, old.li);
    if (Object.keys(old.ld).length) later2(200);
  }
  let inside = 0; // dentro save o applySnap: le scritture di quel momento sono già state guardate
  const save0 = window.save, snap0 = window.applySnap, ls0 = LS.set;
  // importa.js scrive molti titoli insieme senza passare da save: si riconosce da qui
  LS.set = function (k, v) {
    if (!inside && KINDS.includes(k) && v === S[k]) try { for (const key of [...known.keys(), ...GONE.keys()]) if (key.startsWith(k + '/')) { const id = key.slice(k.length + 1), d = S[k][id], o = known.get(key); if (!o ? d : o.d !== d) { mend(k, id, d); if (S[k][id] !== d || TB[key]) stampDoc(k, id); if (!dirty[k][id]) dirty[k][id] = 1; } } if (Object.keys(D).length) later2(400); } catch (e) { console.error('liste', e); }
    return ls0.apply(this, arguments);
  };
  window.save = function (kind, id) {
    try { mend(kind, id, S[kind][id]); } catch (e) { console.error('liste', e); }
    if (orphan && Object.keys(D).length) later2(400);
    inside++; try { return save0.apply(this, arguments); } finally { inside--; }
  };
  function learnOne(key, d) { note(key, d); if (!d.ld) return; let ch = false; const ld = readLd(d); for (const c in ld) { const j = joinDef(D[c], ld[c]); if (!sameDef(j, D[c])) { D[c] = j; ch = true; } } if (ch) put('def', D); }
  window.applySnap = function (kind) {
    const was = S[kind], a = [...arguments]; let r; try { a[1] = calm(kind, a[1]); } catch (e) { console.error('liste', e); }
    inside++; try { r = snap0.apply(this, a); } finally { inside--; } let news = false; try { news = hear(kind, a[1]); } catch (e) { console.error('liste', e); }
    if (S[kind] === was) { if (news) { later2(300); render(true); } else if (!was0 && cloudOk()) { was0 = true; later2(1500); } return r; }
    try {
      const fix = new Set(), lost = [];
      for (const [key, o] of known) {
        if (!key.startsWith(kind + '/')) continue; const id = key.slice(kind.length + 1), d = S[kind][id], w = was[id];
        // un telefono con la versione di prima, o rimasto indietro, ha scritto sopra senza conoscere le liste: tornano al loro posto
        if (d) { if (d !== w && lift(d, o.li, o.ld)) fix.add(id); continue; }
        // sparito mentre qui era in una lista: chi lo ha tolto dalla collezione non lo sapeva ancora (altrimenti il documento sarebbe rimasto).
        // Resta fuori dalla collezione, ma non esce dalla lista. Una serie rimossa invece è rimossa.
        if (w && kind !== 'shows' && member({ li: o.li })) { lost.push([id, w, o]); continue; }
        goes(key, o.li); known.delete(key);
      }
      for (const [id, w, o] of lost) { S[kind][id] = stub(w, o, 1); fix.add(id); }
      // tolto qui e rimesso di là da chi non aveva ancora visto l'ultimo segno: "tolto dalla lista" non si perde
      for (const key of [...GONE.keys()]) if (key.startsWith(kind + '/')) { const id = key.slice(kind.length + 1), d = S[kind][id]; if (d && comes(key, d)) fix.add(id); }
      const ch = learn([kind]);
      for (const id of fix) window.save(kind, id);
      if (fix.size || ch || news) render(true);
      later2(1500);
    } catch (e) { console.error('liste', e); }
    return r;
  };
  let was0 = false;
  // Un telefono con le liste spente non sa che un film è qui solo per una lista, e a ogni nostra riscrittura risponde col segno "tolto".
  // Glielo si riscrive una volta sola per contenuto e per avvio; poi il titolo resta qui e nessuno dei due rincorre l'altro.
  const SENT = new Map(), sigLi = d => { const li = readLi(d); return Object.keys(li).sort().map(k => k + li[k]).join(); };
  function calm(kind, snap) {
    if (kind === 'shows' || !snap || !snap.docs || (snap.metadata && snap.metadata.fromCache)) return snap; let docs = null;
    snap.docs.forEach((x, i) => {
      const d = S[kind][x.id]; if (!d || !d.li || listed(d)) return; const v = x.data(); if (!v || v.x !== 1 || !member(d) || keptByOthers(kind, d)) return;
      const key = kind + '/' + x.id, sig = sigLi(d), rv = (cloud.ver[key] || verOf(d)).rv; if (SENT.get(key) !== sig || rv === '0') { SENT.set(key, sig); return; }
      docs = docs || snap.docs.slice(); docs[i] = { id: x.id, data: () => Object.assign({}, d, { rv }) };
    });
    return docs ? Object.assign({}, snap, { docs }) : snap;
  }
  // Un titolo tolto qui può arrivare con un nome di lista o un segno più nuovo: il titolo resta tolto, la notizia si tiene. true se il nome è nuovo
  function hear(kind, snap) {
    if (!snap || !snap.docs || (snap.metadata && snap.metadata.fromCache)) return false; let ch = false;
    for (const x of snap.docs) {
      if (S[kind][x.id]) continue; const v = x.data(); if (!v || v.x === 1 || !(v.li || v.ld)) continue; const key = kind + '/' + x.id, ld = readLd(v), li = readLi(v), g = GONE.get(key);
      for (const c in ld) { const j = joinDef(D[c], ld[c]); if (!sameDef(j, D[c])) { D[c] = j; ch = true; } }
      if (Object.keys(li).length && !(g && sameLi(joinLi(g.li, li), g.li))) goes(key, li);
    }
    if (ch) put('def', D); return ch;
  }

  // ---------- modifiche ----------
  const newCode = () => { let c; do c = now().toString(36) + Math.random().toString(36).slice(2, 6).padEnd(4, '0'); while (D[c]); return c; };
  function setDef(c, patch) { const o = D[c]; D[c] = joinDef(o, defOf(Object.assign({}, o, patch))); put('def', D); idx = null; settle(); }
  const lists = () => Object.keys(D).filter(alive).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)); // il codice comincia con l'ora di nascita: le nuove in alto
  const inList = (kind, id, c) => (readLi(S[kind][id])[c] || 0) > 0;
  function setIn(kind, id, base, c, on) {
    let d = S[kind][id];
    if (!d) {
      if (kind === 'shows' || !on) return false;
      if (!docBudget(1).ok) { toast(DOCFULL + ' Togli qualche titolo per aggiungerne altri.'); return false; }
      d = S[kind][id] = { id, name: base.name, year: base.year || null, own: false, wish: false, rate: null, t: 1 }; // t basso: non è un cambio di stato, chi intanto lo segna visto o lo vota vince
      comes(kind + '/' + id, d); // i segni di quando c'era: il nuovo deve venire dopo
    }
    const li = readLi(d), p = li[c] || 0; if (p > 0 === on) return false;
    const t = Math.max(now(), Math.abs(p) + 1); d.li = joinLi(li, { [c]: on ? t : -t }); if (on) touched(kind, id, t); // sempre dopo l'istante che sostituisce, anche se l'altro telefono ha l'orologio avanti
    save(kind, id); return true;
  }
  const redraw = () => { if (sheet) renderSheet(); else render(true); }; // la pagina sotto si ridisegna quando la scheda si chiude (shut)
  const label = c => (D[c].e ? D[c].e + ' ' : '') + D[c].n;
  const twin = (n, but) => lists().find(c => c !== but && (norm(D[c].n) || D[c].n) === (norm(n) || n));
  function removeList(c) {
    const t = Math.max(now(), Math.abs(D[c].x || 0) + 1); setDef(c, { x: t }); fxBuzz([8, 40, 14]);
    toast('Lista ' + cut(D[c].n, NMAX) + ' eliminata', () => { setDef(c, { x: -Math.max(now(), Math.abs(D[c].x || 0) + 1) }); fxMark('li-new:' + c, {}, 420); redraw(); });
  }

  // ---------- titoli di una lista ----------
  const nameOf = (k, d) => String((k === 'shows' ? d.title : d.name) || '');
  function doneOf(k, d) {
    if (k === 'films') return !!d.own;
    if (k === 'games') return (Array.isArray(d.plays) && d.plays.length > 0) || Number(d.playsX) > 0;
    try { const sm = summary(d); return sm.seen > 0 && !sm.todo.length; } catch (e) { return false; }
  }
  const items = c => (index().get(c) || []).map(x => { const d = S[x.kind][x.id]; return d ? { k: x.kind, id: x.id, key: x.kind + ':' + x.id, d, t: x.t, n: nameOf(x.kind, d), r: okRate(d.rate), ok: doneOf(x.kind, d) } : null; }).filter(Boolean);
  const byName = (a, b) => a.n.localeCompare(b.n, 'it') || (a.key < b.key ? -1 : 1);
  const SORTS = [['add', 'Ultimi aggiunti', (a, b) => b.t - a.t || byName(a, b)], ['name', 'Per nome', byName], ['rate', 'Per voto', (a, b) => (b.r || 0) - (a.r || 0) || byName(a, b)]];
  const words = l => { const g = l.some(x => x.k === 'games'), v = l.some(x => x.k !== 'games'); return g && v ? ['visti o giocati', 'Mancano'] : g ? ['giocati', 'Da giocare'] : ['visti', 'Da vedere']; };
  const KIND = { shows: 'Serie', films: 'Film', games: 'Gioco' };
  function cov(x) {
    if (x.k === 'shows') return showCover(x.d);
    const i = catInfo(x.k, x.id); try { return Scopri.cover(x.n, x.d.year, i ? i.g || 0 : 0, false, x.key); } catch (e) { return null; }
  }
  const open = x => deeper(x.k === 'shows' ? { type: 'show', id: x.id } : { type: 'item', tab: x.k === 'films' ? 'film' : 'giochi', id: x.id, name: x.n, year: x.d.year });

  // ---------- schede una dentro l'altra: liste > lista > titolo ----------
  // Ogni passo in avanti aggiunge una voce di cronologia: Indietro torna alla scheda di prima, X ed Esc chiudono tutto e consumano tutte le voci.
  const nav = []; let extra = 0, leaving = -1e9;
  const hist = () => { try { return history.state || {}; } catch (e) { return {}; } };
  const scr = () => $('sheet-body').parentNode;
  function deeper(s) {
    if (sheet && popSkip <= 0 && hist().sheet) { sheet.liTop = scr().scrollTop; nav.push(sheet); try { history.pushState({ sheet: 1, li: nav.length }, ''); } catch (e) { nav.pop(); } }
    openSheet(s);
  }
  function back() { const p = nav.pop(); if (!p) return false; stopReel(p); openSheet(p); scr().scrollTop = p.liTop || 0; return true; }
  function up() {
    if (pnow() - leaving < 500) return; leaving = pnow();
    if (nav.length && hist().li === nav.length) history.back(); else if (!back()) openSheet({ type: 'liste' });
  }
  const shut0 = window.shut;
  window.shut = function () {
    const v = hist(), li = v.li || 0;
    if (sheet && li > nav.length) { popSkip++; history.back(); return; } // Avanti del browser su una scheda già lasciata
    if (sheet && nav.length && v.sheet && li < nav.length) { back(); return; }
    if (nav.length && li === nav.length) { popSkip += li; extra = li; }
    nav.length = 0; return shut0.apply(this, arguments);
  };
  addEventListener('popstate', () => { if (extra > 0) { extra--; try { history.back(); } catch (e) {} } });
  const NS = 'http://www.w3.org/2000/svg';
  function icon(d) { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'li-ic'); p.setAttribute('d', d); s.append(p); return s; }
  const I = { list: 'M4 6.5h.01M4 12h.01M4 17.5h.01M9 6.5h11M9 12h11M9 17.5h11', back: 'M15 5l-7 7 7 7', plus: 'M12 5v14M5 12h14', dice: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8.5 8.5h.01M15.5 15.5h.01M12 12h.01' };
  const backBtn = t => h('button', { class: 'li-back', type: 'button', 'data-k': 'li-back', onclick: up }, icon(I.back), h('span', {}, t));

  // ---------- modulo: nome, emoji, colore ----------
  const EMOJI = ['🎄', '🍿', '🎲', '👫', '❤️', '😂', '👻', '🚀', '🧸', '🏖️', '🌧️', '🏆', '⭐', '🔥', '🎵', '📚'], COLOR = ['Rosso', 'Arancione', 'Giallo', 'Verde', 'Turchese', 'Blu', 'Viola', 'Rosa'];
  const tile = (d, cls) => h('span', { class: 'li-tile lc' + d.c + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' }, d.e || Array.from(d.n || '?')[0].toUpperCase());
  const freshForm = () => { const l = lists(), free = (a, k) => a.find(x => !l.some(c => D[c][k] === x)); return { n: '', e: free(['🍿', '🎲', '⭐', '👫', '🔥', '🚀', '🏆', '📚'], 'e') || '🍿', c: free([6, 3, 1, 5, 7, 4, 2, 0], 'c') || 0, msg: '' }; }; // ogni lista nuova si distingue da sola
  // st: { n, e, c, msg }, vive nella scheda aperta e sopravvive ai ridisegni. done(codice) dopo il salvataggio.
  function form(st, code, done, cancel) {
    const prev = h('span', { class: 'li-pv' }), msg = h('p', { class: 'note li-warn', role: 'alert' }, st.msg || ''), paint = () => prev.replaceChildren(tile(st)); paint();
    const pick = (group, k) => e => { st[k] = k === 'c' ? +e.currentTarget.value : e.currentTarget.value; for (const b of group.children) b.setAttribute('aria-pressed', String(st[k]) === b.value ? 'true' : 'false'); paint(); fxPlay(prev.firstChild, [{ transform: 'scale(.7) rotate(-10deg)' }, { transform: 'none' }], 320, '--e-spring'); };
    const em = h('div', { class: 'li-em', role: 'group', 'aria-label': 'Emoji' }), co = h('div', { class: 'li-co', role: 'group', 'aria-label': 'Colore' });
    const all = EMOJI.includes(st.e) || !st.e ? EMOJI : [st.e].concat(EMOJI);
    em.append(...all.map((x, i) => h('button', { type: 'button', value: x, 'data-k': 'li-e' + i, 'aria-pressed': st.e === x ? 'true' : 'false', 'aria-label': 'Emoji ' + x, onclick: pick(em, 'e') }, x)));
    co.append(...COLOR.map((n, i) => h('button', { type: 'button', value: String(i), class: 'lc' + i, 'data-k': 'li-c' + i, 'aria-pressed': st.c === i ? 'true' : 'false', 'aria-label': n, onclick: pick(co, 'c') }, h('i'))));
    const go = e => {
      e.preventDefault(); const n = cut(st.n, NMAX), bad = !n ? 'Dai un nome alla lista.' : twin(n, code) ? 'Hai già una lista con questo nome.' : !code && lists().length >= LMAX ? 'Hai già ' + LMAX + ' liste: eliminane una per crearne altre.' : '';
      if (code && !alive(code)) { redraw(); return; }
      if (bad) { st.msg = msg.textContent = bad; return; }
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const o = code && D[code], c = code || newCode(); if (!o || face(o) !== face({ n, e: st.e, c: st.c })) setDef(c, { n, e: st.e, c: st.c, t: Math.max(now(), ((o && o.t) || 0) + 1) });
      if (!o) fxMark('li-new:' + c, {}, 420); fxBuzz(10); done(c);
    };
    return h('form', { class: 'li-form', onsubmit: go }, h('div', { class: 'li-frow' }, prev, h('label', { class: 'lab' }, 'Nome della lista', h('input', { class: 'field', id: 'li-name', maxlength: NMAX, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', placeholder: 'Natale, Serate con amici…', value: st.n, oninput: e => { st.n = e.target.value; if (st.msg) st.msg = msg.textContent = ''; } }))),
      em, co, msg, h('div', { class: 'row li-even' }, h('button', { class: 'btn', type: 'submit', 'data-k': 'li-ok' }, code ? 'Salva' : 'Crea la lista'), h('button', { class: 'btn ghost', type: 'button', 'data-k': 'li-no', onclick: cancel }, 'Lascia stare')));
  }
  const focusName = () => { const i = $('li-name'); if (i) try { i.focus(); i.scrollIntoView({ block: 'nearest' }); } catch (e) {} };

  // ---------- scheda: tutte le liste ----------
  SHEETS.liste = body => {
    const sh = sheet, ls = lists(); $('sheet-title').textContent = 'Liste';
    if (sh.form) body.append(form(sh.form, null, c => { sh.form = null; redraw(); deeper({ type: 'lista', id: c }); }, () => { sh.form = null; redraw(); }));
    else if (ls.length) body.append(h('button', { class: 'btn', type: 'button', 'data-k': 'li-new', onclick: () => { sh.form = freshForm(); redraw(); focusName(); } }, '+ Nuova lista'));
    if (!ls.length && !sh.form) { body.append(h('div', { class: 'empty' }, h('h3', {}, 'Metti insieme serie, film e giochi.'), h('p', {}, 'Una lista per Natale, una per le serate con gli amici: ci metti quello che vuoi' + (cloud.on ? ' e la vedete su tutti e due i telefoni.' : '.')), h('button', { class: 'btn', type: 'button', 'data-k': 'li-new', onclick: () => { sh.form = freshForm(); redraw(); focusName(); } }, 'Crea la prima lista'))); return; }
    body.append(h('div', { class: 'li-all' }, ls.map((c, i) => {
      const l = items(c).sort(SORTS[0][2]), n = l.filter(x => x.ok).length, el = h('button', { class: 'li-card lc' + D[c].c, type: 'button', 'data-k': 'li-' + c, onclick: () => deeper({ type: 'lista', id: c }) }, tile(D[c]),
        h('span', { class: 'li-ct' }, h('b', {}, D[c].n), h('small', { class: 'num' }, l.length ? pl(l.length, 'titolo', 'titoli') + (n ? ' · ' + num(n) + ' ' + (n === 1 ? words(l)[0].replace(/i\b/g, 'o') : words(l)[0]) : '') : 'Ancora vuota')),
        l.length ? h('span', { class: 'li-fan', 'aria-hidden': 'true' }, l.slice(0, 3).map(cov)) : null);
      if (!sh.seen) fxPlay(el, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], 320, '--e-out', 60 + Math.min(i, 8) * 40);
      return fx(el, 'li-new:' + c, 'li-pop');
    })));
    sh.seen = true;
  };

  // ---------- scheda: una lista ----------
  function row(x, c, i, first) {
    const meta = [KIND[x.k], x.d.year || null, x.ok ? (x.k === 'games' ? 'giocato' : x.k === 'shows' ? 'vista' : 'visto') : null].filter(Boolean).join(' · ');
    const el = h('div', { class: 'card sc-card li-row', 'data-li': x.key }, cov(x), h('button', { class: 'main', type: 'button', 'data-k': 'li-o-' + x.key, 'aria-label': 'Apri ' + x.n, onclick: () => open(x) }, h('span', { class: 't' }, x.n), h('span', { class: 'm num' }, meta)),
      x.r != null ? h('span', { class: 'vote num', 'aria-label': 'Voto: ' + dec(x.r) }, dec(x.r)) : null,
      h('button', { class: 'li-x', type: 'button', 'data-k': 'li-x-' + x.key, 'aria-label': 'Togli ' + x.n + ' dalla lista', onclick: () => { if (!setIn(x.k, x.id, null, c, false)) return; fxBuzz(8); glide(redraw); toast(cut(x.n, 60) + ' tolto da ' + cut(D[c].n, NMAX), () => { setIn(x.k, x.id, { name: x.n, year: x.d.year }, c, true); glide(redraw); }); } }, '×'));
    if (first) fxPlay(el, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], 300, '--e-out', 60 + Math.min(i, 9) * 30);
    return el;
  }
  // le righe rimaste scivolano al loro posto, quelle nuove compaiono
  function glide(fn) {
    if (FX.off.matches) { fn(); return; }
    const b = $('sheet-body'), rd = () => new Map([...b.querySelectorAll('[data-li]')].map(e => [e.dataset.li, e.getBoundingClientRect().top])), a = rd(); fn();
    for (const e of b.querySelectorAll('[data-li]')) { const p = a.get(e.dataset.li), q = e.getBoundingClientRect().top; if (q > innerHeight + 100 || q < -200) continue;
      if (p == null) fxPlay(e, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], 260); else if (Math.abs(p - q) > 1) fxPlay(e, [{ transform: 'translateY(' + (p - q) + 'px)' }, { transform: 'none' }], 320, '--e-out'); }
  }
  // Scegli a caso: le copertine girano e si fermano sul titolo estratto. Un gioco prestato non si può giocare: resta fuori, se c'è altro.
  function stopReel(sh) { if (sh && sh.pick) { clearTimeout(sh.pick.tm); sh.pick.run = false; } }
  function draw(sh, l) {
    stopReel(sh); const lent = x => { try { return x.k === 'games' && Tavolo.lent(x.id); } catch (e) { return false; } };
    let pool = l.filter(x => !lent(x)); if (!pool.length) pool = l; const last = sh.pick && sh.pick.key, free = pool.length > 1 ? pool.filter(x => x.key !== last) : pool;
    const win = free[Math.floor(Math.random() * free.length)], p = sh.pick = { key: win.key, at: '', run: false, tm: 0 }; if (!win) return;
    if (FX.off.matches || pool.length < 2) { redraw(); return; }
    p.run = true; let k = 0; const N = 11; p.at = free[0].key;
    const step = () => {
      if (sheet !== sh || sh.pick !== p) return;
      if (++k >= N) { p.run = false; fxMark('li-win', {}, 520); redraw(); fxBuzz([10, 40, 18]); const c = $('sheet-body').querySelector('.li-won .sc-cov'); if (c) { const r = c.getBoundingClientRect(); FX.x = r.left + r.width / 2; FX.y = r.top + r.height / 2; confetti(false); } return; }
      const oth = pool.filter(x => x.key !== p.at), x = k === N - 1 ? win : oth[Math.floor(Math.random() * oth.length)]; p.at = x.key;
      const box = $('sheet-body').querySelector('.li-reel'); if (box) { const c = cov(x); if (c) { box.replaceChildren(c); fxPlay(c, [{ transform: 'translateY(-46%) scale(.86)', opacity: .2 }, { transform: 'none', opacity: 1 }], Math.min(200, 60 + k * 14), '--e-out'); } }
      p.tm = setTimeout(step, 60 + k * k * 2.4);
    };
    redraw(); const b = $('sheet-body').querySelector('.li-won'); if (b) try { b.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    p.tm = setTimeout(step, 90);
  }
  function won(sh, all, l) {
    const p = sh.pick; if (!p) return null; const x = all.find(y => y.key === (p.run ? p.at : p.key)); if (!x) { if (!p.run) sh.pick = null; return null; }
    return h('div', { class: 'li-won' }, h('div', { class: 'li-reel' }, fx(cov(x) || h('span'), p.run ? '' : 'li-win', 'li-pop')),
      h('div', { class: 'li-wt', role: 'status' }, p.run ? h('b', { class: 'li-dots' }, 'Vediamo…') : [h('small', {}, 'È uscito'), h('b', {}, x.n), h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', 'data-k': 'li-wo', onclick: () => open(x) }, 'Apri'), l.length > 1 ? h('button', { class: 'btn ghost small', type: 'button', 'data-k': 'li-wa', onclick: () => draw(sh, l) }, 'Un altro') : null)]));
  }
  // aggiunta dallo scaffale: tutto quello che avete, senza uscire dalla lista
  function adder(sh, c) {
    const box = h('div', { class: 'list li-found' }), fill = () => {
      const q = norm(sh.add.q), all = []; for (const k of KINDS) for (const id in S[k]) { const d = S[k][id], n = nameOf(k, d); if (k !== 'shows' && !listed(d) && !docKept(k, d)) continue; if (q && !norm(n + ' ' + (d.orig || '')).includes(q)) continue; all.push({ k, id, key: k + ':' + id, d, n, w: Number(d.last || d.added || d.t) || 0, s: q && norm(n).startsWith(q) ? 0 : 1 }); }
      all.sort((a, b) => a.s - b.s || (q ? 0 : b.w - a.w) || byName(a, b)); const top = all.slice(0, 20);
      box.replaceChildren(...(top.length ? top.map(x => { const on = inList(x.k, x.id, c); return h('div', { class: 'card sc-card' }, cov(x), h('span', { class: 'main' }, h('span', { class: 't' }, x.n), h('span', { class: 'm num' }, [KIND[x.k], x.d.year || null].filter(Boolean).join(' · '))),
        h('button', { class: 'own', type: 'button', 'data-k': 'li-a-' + x.key, 'aria-pressed': on ? 'true' : 'false', 'aria-label': (on ? 'Togli ' : 'Aggiungi ') + x.n, onclick: () => { setIn(x.k, x.id, null, c, !on); fxBuzz(8); redraw(); } }, on ? '✓ Dentro' : 'Aggiungi')); }) : [h('p', { class: 'note' }, 'Non è tra i vostri titoli.')]));
      if (all.length > top.length) box.append(h('p', { class: 'note' }, 'Scrivi il titolo per trovare gli altri ' + num(all.length - top.length) + '.'));
    };
    fill();
    return h('div', { class: 'li-add' }, h('div', { class: 'bar' }, h('input', { class: 'field', id: 'li-q', type: 'search', autocomplete: 'off', enterkeyhint: 'search', placeholder: 'Cerca tra i vostri titoli', 'aria-label': 'Cerca tra i vostri titoli', value: sh.add.q, oninput: e => { sh.add.q = e.target.value; fill(); } }), h('button', { class: 'btn', type: 'button', 'data-k': 'li-ad', onclick: () => { sh.add = null; redraw(); } }, 'Fatto')), box,
      h('p', { class: 'note' }, 'Un film o un gioco che non avete? Cercalo nel catalogo, apri la scheda e tocca Liste.'));
  }
  SHEETS.lista = body => {
    const sh = sheet, c = sh.id, d = D[c], first = !sh.seen; sh.seen = true;
    body.append(backBtn(nav.length && nav[nav.length - 1].type !== 'liste' ? 'Indietro' : 'Tutte le liste'));
    if (!d || !alive(c)) { $('sheet-title').textContent = 'Lista'; body.append(h('div', { class: 'empty' }, h('h3', {}, 'Questa lista non c\'è più.'), h('p', {}, 'È stata eliminata. I titoli sono rimasti dov\'erano.'))); return; }
    $('sheet-title').textContent = d.n;
    if (sh.form) { body.append(form(sh.form, c, () => { sh.form = null; redraw(); }, () => { sh.form = null; redraw(); })); return; }
    const all = items(c), n = all.filter(x => x.ok).length, w = words(all), todo = all.filter(x => !x.ok); if (sh.f === 'todo' && !todo.length) sh.f = '';
    body.append(h('div', { class: 'li-head lc' + d.c }, tile(d, 'big'), h('div', { class: 'li-ct' }, h('b', { class: 'num' }, all.length ? num(n) + ' di ' + num(all.length) + ' ' + w[0] : 'Ancora vuota'), all.length ? fxProg(h('div', { class: 'prog', role: 'img', 'aria-label': Math.round(100 * n / all.length) + '%' }, h('span', { style: 'width:' + 100 * n / all.length + '%' })), 'li:' + c, n / all.length) : h('small', {}, cloud.on ? 'Aggiungi i primi titoli: li vedrete tutti e due.' : 'Aggiungi i primi titoli.'))));
    if (sh.add) body.append(adder(sh, c));
    else body.append(h('div', { class: 'row li-even' }, h('button', { class: 'btn' + (all.length ? ' ghost' : ''), type: 'button', 'data-k': 'li-ad', onclick: () => { sh.add = { q: '' }; stopReel(sh); sh.pick = null; redraw(); } }, icon(I.plus), 'Aggiungi titoli'), all.length > 1 ? h('button', { class: 'btn', type: 'button', 'data-k': 'li-rnd', disabled: !!(sh.pick && sh.pick.run), onclick: () => draw(sh, sh.f === 'todo' ? todo : all) }, icon(I.dice), 'Scegli a caso') : null));
    if (all.length && !sh.add) {
      const st = SORTS.find(x => x[0] === get('ordine')) || SORTS[0], l = (sh.f === 'todo' ? todo : all).slice().sort(st[2]), lim = sh.lim || PAGE, wb = won(sh, all, sh.f === 'todo' ? todo : all); if (wb) body.append(wb);
      const chip = (k, t, m) => h('button', { class: 'chip num', type: 'button', 'data-k': 'li-f' + k, 'aria-pressed': (sh.f || '') === k ? 'true' : 'false', onclick: () => { sh.f = k; redraw(); } }, t + ' ' + num(m));
      if (all.length > 1) body.append(h('div', { class: 'bar li-bar' }, todo.length && n ? h('div', { class: 'chips' }, chip('', 'Tutti', all.length), chip('todo', w[1], todo.length)) : null, h('select', { class: 'field', id: 'li-sort', 'aria-label': 'Ordina per', onchange: e => { put('ordine', e.target.value); e.target.blur(); glide(redraw); } }, SORTS.map(([v, t]) => h('option', { value: v, selected: v === st[0] }, t)))));
      body.append(h('div', { class: 'list' }, l.slice(0, lim).map((x, i) => row(x, c, i, first))));
      if (l.length > lim) body.append(h('button', { class: 'btn ghost', type: 'button', 'data-k': 'li-more', onclick: () => { sh.lim = lim + PAGE; redraw(); } }, 'Mostra altri ' + Math.min(PAGE, l.length - lim)));
    }
    if (!sh.add) body.append(h('div', { class: 'row li-even li-end' }, h('button', { class: 'btn ghost small', type: 'button', 'data-k': 'li-ed', onclick: () => { sh.form = { n: d.n, e: d.e, c: d.c, msg: '' }; stopReel(sh); redraw(); scr().scrollTop = 0; } }, 'Rinomina o cambia'), h('button', { class: 'btn ghost small danger', type: 'button', 'data-k': 'li-del', onclick: () => { removeList(c); up(); } }, 'Elimina la lista')));
  };

  // ---------- pulsante "Liste" nella scheda di ogni titolo ----------
  function block(kind, id, base) {
    const sh = sheet, ls = lists(), inn = ls.filter(c => inList(kind, id, c)), box = h('div', { class: 'li-box' });
    const openNew = () => { sh.liOpen = true; sh.liForm = freshForm(); redraw(); focusName(); };
    box.append(h('button', { class: 'li-btn', type: 'button', 'data-k': 'li-btn', 'aria-expanded': sh.liOpen ? 'true' : 'false', onclick: () => { sh.liOpen = !sh.liOpen; sh.liForm = sh.liOpen && !ls.length ? freshForm() : null; redraw(); if (sh.liForm) focusName(); } }, icon(I.list), h('span', { class: 'li-bt' }, 'Liste'), inn.length ? h('span', { class: 'li-tags' }, inn.slice(0, 3).map(c => fx(h('span', { class: 'li-tag lc' + D[c].c }, label(c)), 'li-in:' + c, 'li-pop')), inn.length > 3 ? h('span', { class: 'li-tag num' }, '+' + (inn.length - 3)) : null) : h('span', { class: 'li-none' }, 'in nessuna'), h('span', { class: 'li-chev', 'aria-hidden': 'true' }, icon(I.back))));
    if (sh.liOpen) {
      const put1 = (c, on) => { if (!alive(c) || !setIn(kind, id, base, c, on)) { redraw(); return; } fxMark('li-in:' + c, {}, 420); fxBuzz(8); redraw(); };
      box.append(sh.liForm ? form(sh.liForm, null, c => { sh.liForm = null; put1(c, true); const b = $('sheet-body').querySelector('.li-box'); if (b) try { b.scrollIntoView({ block: 'nearest' }); } catch (e) {} }, () => { sh.liForm = null; if (!ls.length) sh.liOpen = false; redraw(); })
        : h('div', { class: 'chips li-pick' }, ls.map(c => { const on = inn.includes(c); return h('button', { class: 'chip', type: 'button', 'data-k': 'li-p-' + c, 'aria-pressed': on ? 'true' : 'false', onclick: () => put1(c, !on) }, (on ? '✓ ' : '') + label(c)); }), h('button', { class: 'chip li-dash', type: 'button', 'data-k': 'li-pn', onclick: openNew }, '+ Nuova lista')));
    }
    return box;
  }
  HOOKS.item.push(safe((body, x) => { const at = body.querySelector(':scope > .chips'), b = block(x.kind, String(x.id), { name: x.name, year: x.year }); if (at) at.after(b); else body.append(b); }));
  HOOKS.show.push(safe((body, show) => { const at = body.querySelector(':scope > .where'), b = block('shows', show.id, null); if (at) at.after(b); else body.append(b); }));
  for (const t of ['show', 'item', 'scat']) {
    const f = SHEETS[t]; if (typeof f !== 'function') continue;
    SHEETS[t] = body => {
      f(body); if (!sheet || sheet.type !== t) return;
      try {
        const p = nav[nav.length - 1]; if (p && p.type === 'lista') body.prepend(backBtn(D[p.id] ? 'Torna a ' + D[p.id].n : 'Torna alla lista'));
        if (t === 'item') { // titolo in Ripiano solo per una lista: la frase sulle note e "Togli da Ripiano" non valgono
          const k = SHELF[sheet.tab].kind, d = S[k][sheet.id], b = body.querySelector('[data-k="drop"]'), q = b && b.previousElementSibling;
          if (b && member(d)) { if (q) q.textContent = 'Non è in elenco, ma resta nelle tue liste.'; b.remove(); } else if (b && onlyList(k, d)) { if (q) q.remove(); b.remove(); }
        }
        if (t === 'scat') { const ch = body.querySelector(':scope > .chips'); if (ch && $('sc-follow')) ch.append(h('button', { class: 'chip', type: 'button', 'data-k': 'li-scat', onclick: () => toast('Aggiungila prima alle tue serie, poi tocca Liste nella sua scheda') }, 'Liste')); }
      } catch (e) { console.error('liste', e); }
    };
  }
  // "Restano i tuoi appunti" non è vero per un titolo che resta solo perché è in una lista
  const set0 = window.setItem;
  window.setItem = function (kind, id) { const r = set0.apply(this, arguments); try { const t = $('toast-t'), s = '. Restano i tuoi appunti'; if (t.textContent.endsWith(s) && onlyList(kind, S[kind][id])) t.textContent = t.textContent.slice(0, -s.length) + '. Resta nelle tue liste'; } catch (e) {} return r; };

  // ---------- ingresso: una voce tra i filtri di Tutte, I miei film, Collezione ----------
  const entry = root => {
    const b = h('span', { class: 'li-dock' }, h('button', { class: 'chip li-entry num', type: 'button', id: 'li-open', 'aria-haspopup': 'dialog', onclick: () => openSheet({ type: 'liste' }) }, icon(I.list), 'Liste' + (lists().length ? ' ' + lists().length : '')));
    const c = root.querySelector(':scope > .chips'); if (c) { c.append(b); return; }
    const w = h('div', { class: 'chips' }, b), bar = root.querySelector(':scope > .bar'), sk = root.querySelector(':scope > .skel'); if (sk) return; if (bar) bar.after(w); else root.append(w);
  };
  const tutte0 = VIEWS.tutte; VIEWS.tutte = function (root) { const r = tutte0.apply(this, arguments); safe(entry)(root); return r; };
  // La funzione si sostituisce anche per nome: app.js la confronta con quella in VIEWS per ridisegnare all'arrivo del catalogo.
  // I titoli che sono qui solo per le liste non compaiono in "Solo appunti": per la durata del disegno l'elenco è quello senza di loro.
  const without = (kinds, fn) => {
    const full = {}; for (const k of kinds) { const all = S[k], hide = Object.keys(all).filter(id => onlyList(k, all[id])); if (!hide.length) continue; const o = Object.assign({}, all); for (const id of hide) delete o[id]; full[k] = [all, o]; S[k] = o; }
    try { return fn(); } finally { for (const k in full) if (S[k] === full[k][1]) S[k] = full[k][0]; idx = null; }
  };
  const coll0 = window.viewCollezione;
  if (VIEWS.collezione === coll0 && VIEWS.fcoll === coll0) VIEWS.collezione = VIEWS.fcoll = window.viewCollezione = function (root) { without([SHELF[S.tab].kind], () => coll0.apply(this, arguments)); safe(entry)(root); };
  // Lo stesso per i conteggi di Dati e per "scaffale vuoto" in Numeri e nell'anno
  for (const t of ['dati', 'numeri', 'anno']) { const f = SHEETS[t]; if (typeof f === 'function') SHEETS[t] = function () { return without(['films', 'games'], () => f.apply(this, arguments)); }; }

  // Cerca: un titolo che è qui solo per una lista non ha appunti, è "In lista"
  const cerca0 = SHEETS.cerca;
  if (typeof cerca0 === 'function') {
    const body = $('sheet-body'), OLD = 'Solo appunti';
    const say = safe(() => { for (const s of body.querySelectorAll('.ce-st')) for (const n of s.childNodes) if (n.nodeType === 3 && n.data.includes(OLD)) {
      const b = s.closest('.main'), m = /^ce-open-(?:own|cat):(films|games):(.+)$/.exec((b && b.dataset.k) || ''); if (!m || !onlyList(m[1], S[m[1]][m[2]])) continue;
      n.data = n.data.replace(OLD, member(S[m[1]][m[2]]) ? 'In lista' : 'Non in elenco'); b.setAttribute('aria-label', (b.getAttribute('aria-label') || '').replace(OLD, member(S[m[1]][m[2]]) ? 'in lista' : 'non in elenco')); } });
    const eye = new MutationObserver(() => { if (sheet && sheet.type === 'cerca') say(); else eye.disconnect(); });
    SHEETS.cerca = function () { const r = cerca0.apply(this, arguments); say(); eye.disconnect(); eye.observe(body, { childList: true, subtree: true }); return r; };
  }

  window.Liste = { lists: safe(() => lists().map(c => Object.assign({ code: c }, D[c])), []), items: safe(c => items(c), []), has: safe((kind, id) => member(S[kind][id]), false), hidden: safe((kind, d) => onlyList(kind, d), false), open: c => openSheet(c ? { type: 'lista', id: c } : { type: 'liste' }) };
  later2(1500); render(true);
  } catch (e) { console.error('liste', e); }
})();
