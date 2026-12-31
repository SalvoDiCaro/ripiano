'use strict';
/* Ripiano, modulo "extra": dati personali.
   Serie: pausa e abbandono (hold, holdAt), voto (rate), nota (note), registro degli episodi per giorno (wlog) e fine stagione (done).
   Film: data di visione (seen), revisioni (re), nota, segmento Diario.
   Giochi: partite (plays, playsX), nota, filtri per la serata, "Cosa giochiamo?". Giocatori, durata, età, categorie e autori vengono dal file
   games.info.txt (caricato solo nella sezione Giochi o aprendo la scheda di un gioco); per i giochi che lì non ci sono Claude li cerca sul web
   su richiesta (info: { pmin, pmax, tmin, tmax, age, cats, coop, solo, by, src, at, web } nel documento e in localStorage 'ginfo').
   pmin, pmax e mins scritti a mano restano come correzione e hanno la precedenza.
   Tutti i campi sono facoltativi: un documento vecchio che non li ha si legge come "nessun dato". Ogni lettura passa dalle funzioni
   qui sotto, che ignorano i valori malformati senza cancellarli.
   Agganci usati in app.js: HOOKS.keep/patch/watch/show/item, il contenitore [data-slot="mine"] delle schede, SHELF.<tab>.xfilters/xsorts/xbar/xmeta,
   SEGS, VIEWS, SHEETS. Usa le globali di app.js: S, save, render, renderSheet, openSheet, closeSheet, toast, setItem, summary, showCard, h, fx… */
(() => {
  // aiuti di movimento di app.js (o di scopri.js, che li definisce se mancano): senza, il movimento nuovo semplicemente non c'è
  for (const k of ['fxBuzz', 'fxNums', 'fxPlay']) if (typeof window[k] !== 'function') window[k] = () => null;
  const NOTE_MAX = 280, RE_MAX = 30, PLAYS_MAX = 500, DAY_KEYS = 400, BULK = 6, SEEN_DAY = 3;

  // ---------- lettura convalidata ----------
  const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && s > '1900' && iso(parse(s)) === s;
  // In lettura si tollera un giorno in più: dopo un cambio di fuso o di orologio una data segnata "oggi" può risultare domani,
  // e scartarla la farebbe sparire alla scrittura successiva. Il controllo stretto (isNow) vale solo per ciò che l'utente inserisce.
  let dayK = '', dayMax = '';
  const maxDay = () => { const t = today(); if (t !== dayK) { dayK = t; dayMax = addDays(t, 1); } return dayMax; };
  const isD = s => isDay(s) && s <= maxDay();
  const isNow = s => isDay(s) && s <= today();
  const dates = (a, max) => Array.isArray(a) ? a.filter(isD).sort().slice(-max) : [];
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : null;
  const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const noteOf = o => o && typeof o.note === 'string' ? o.note.trim().slice(0, NOTE_MAX) : '';
  const playsOf = g => dates(g && g.plays, PLAYS_MAX);
  const playsX = g => int(g && g.playsX, 1, 1e6) || 0;
  const nPlays = g => playsOf(g).length + playsX(g);
  const lastPlay = g => { const p = playsOf(g); return p.length ? p[p.length - 1] : ''; };
  const seenOf = f => f && isD(f.seen) ? f.seen : '';
  const reOf = f => [...new Set(dates(f && f.re, RE_MAX))];
  // correzioni scritte a mano (documenti vecchi compresi): durata e giocatori minimi
  const minsM = g => int(g && g.mins, 5, 600);
  const pminM = g => int(g && g.pmin, 1, 20);
  // valori effettivi (correzione a mano, poi catalogo o web): vedi det() più sotto
  const minsOf = g => { const d = det(g && g.id, g || {}); return d.tmax || d.tmin || null; };
  // giocatori: { min, max } oppure null. Senza massimo: "da N in su".
  const playersOf = g => { const d = det(g && g.id, g || {}); return d.pmin || d.pmax ? { min: d.pmin || 1, max: d.pmax || 99, open: !d.pmax } : null; };
  const finished = (s, sm) => isDone(s, sm); // la regola sta in app.js (showStatus)
  const holdOf = (s, sm) => finished(s, sm) ? '' : onHold(s);
  const rateOf = s => okRate(s && s.rate);
  // Un mese già compattato (AAAA-MM) può ritrovarsi accanto i suoi giorni arrivati da un altro dispositivo: conta una volta sola, il valore più alto.
  const wlogOf = s => {
    const out = {}, w = obj(s && s.wlog); for (const k in w) if (/^\d{4}-\d{2}(-\d{2})?$/.test(k) && Number.isInteger(w[k]) && w[k] > 0) out[k] = w[k];
    for (const m of Object.keys(out)) if (m.length === 7) { let sum = 0; for (const k of Object.keys(out)) if (k.length === 10 && k.startsWith(m)) { sum += out[k]; delete out[k]; } if (sum > out[m]) out[m] = sum; }
    return out;
  };
  // fine stagione: vale solo se la stagione è completa anche adesso (un aggiornamento può aver aggiunto episodi)
  const doneOf = s => { const out = {}, d = obj(s && s.done); for (const x of s.seasons) if (isD(d[x.n]) && !wstr(s, x).includes('0')) out[x.n] = d[x.n]; return out; };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const ago = d => { const n = days(d, today()); return n <= 0 ? 'oggi' : n === 1 ? 'ieri' : n < 60 ? n + ' giorni fa' : n < 365 ? Math.round(n / 30) + ' mesi fa' : 'più di un anno fa'; };
  const short = (s, n) => String(s || '').slice(0, n || 60);
  const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const MESI_L = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const slotOf = body => body.querySelector('[data-slot="mine"]');
  // Annulla per le modifiche fatte da qui a film e giochi: rimette il documento com'era (o lo toglie se non c'era)
  // Il documento rimesso prende l'ora di adesso: alla fusione tra dispositivi un Annulla fatto senza rete non deve perdere contro la copia non annullata.
  // Torna indietro solo ciò che quell'azione ha cambiato: le modifiche arrivate intanto dall'altro telefono restano (undoItem di app.js).
  const restore = (kind, id, prev) => { const post = snapItem(kind, id); return () => { undoItem(kind, id, prev, post); render(true); }; };
  const snapItem = (kind, id) => S[kind][id] ? clone(S[kind][id]) : null;

  // ---------- agganci sui dati ----------
  // setItem non cancella un documento che ha partite, nota, date o dati della serata
  HOOKS.keep.push((kind, d) => !!noteOf(d) || (kind === 'games' && (nPlays(d) > 0 || !!pminM(d) || !!minsM(d))));
  const XKEYS = ['seen', 're', 'note', 'plays', 'playsX', 'pmin', 'pmax', 'mins'];
  HOOKS.patch.push((kind, prev, cur, patch) => {
    if (kind === 'films') {
      const was = !!(prev && prev.own);
      if (cur.own && !was && !('seen' in patch) && !seenOf(cur)) {
        // la data di oggi solo ai primi film della giornata: chi segna in blocco i film visti negli anni non falsa il diario
        const t = today(); let n = 0; for (const id in S.films) if (S.films[id].seen === t) n++;
        if (n < SEEN_DAY) { cur.seen = t; fxMark('seen:films:' + cur.id, { on: true, d: t }, 650); }
        else toast('Segnato senza data: oggi ne hai già segnati ' + SEEN_DAY + '. Apri la scheda per indicare il giorno.');
      }
      if (!cur.own && was) { delete cur.seen; delete cur.re; }
    }
    // un gioco che entra in elenco porta con sé i dettagli già trovati sul web su questo dispositivo
    if (kind === 'games' && !prev && !cur.info) { const w = normInfo(WEB[cur.id]); if (w) cur.info = w; }
    // i campi facoltativi vuoti non si scrivono
    for (const k of XKEYS) { const v = cur[k]; if (v == null || v === '' || v === 0 || (Array.isArray(v) && !v.length)) delete cur[k]; }
  });
  // Registro degli episodi: quanti ne ho segnati oggi, e in che giorno ho chiuso una stagione. Un recupero in blocco (più di 6 per volta)
  // non entra nel registro: sono episodi visti chissà quando. Segnare un episodio riattiva una serie in pausa o abbandonata.
  HOOKS.watch.push((cur, before) => {
    const ones = w => { let n = 0; for (let i = 0; i < w.length; i++) if (w[i] === '1') n++; return n; };
    let delta = 0; const closed = [], reopened = [];
    for (const s of cur.seasons) {
      const a = ones(String((before && before[s.n]) || '').padEnd(s.eps, '0').slice(0, s.eps)), b = ones(wstr(cur, s));
      delta += b - a;
      if (b === s.eps && a < s.eps) closed.push(s.n);
      if (b < s.eps && a === s.eps) reopened.push(s.n);
    }
    if (!delta && !closed.length && !reopened.length) return;
    const t = today(), w = wlogOf(cur), d = Object.assign({}, obj(cur.done)), wasHold = cur.hold === 'pausa' || cur.hold === 'stop' ? cur.hold : cur.holdAt ? 'pausa' : '';
    const wk = w[t.slice(0, 7)] ? t.slice(0, 7) : t; // mese corrente già compattato (orologio tornato indietro): si somma lì, non in un giorno che andrebbe perso
    if (delta > 0 && (cur.hold || cur.holdAt)) { delete cur.hold; delete cur.holdAt; }
    if (delta > 0 && delta <= BULK) { w[wk] = (w[wk] || 0) + delta; for (const n of closed) d[n] = t; }
    if (delta < 0) { const v = Math.max(0, (w[wk] || 0) + delta); if (v) w[wk] = v; else delete w[wk]; }
    for (const n of reopened) delete d[n];
    // oltre 400 giorni, i mesi interi più vecchi si sommano in una chiave AAAA-MM
    let ks = Object.keys(w).filter(k => k.length === 10).sort();
    while (ks.length > DAY_KEYS && ks[0].slice(0, 7) < t.slice(0, 7)) { const m = ks[0].slice(0, 7); let n = 0; ks = ks.filter(k => { if (!k.startsWith(m)) return true; n += w[k]; delete w[k]; return false; }); w[m] = (w[m] || 0) + n; }
    if (Object.keys(w).length) cur.wlog = w; else delete cur.wlog;
    if (Object.keys(d).length) cur.done = d; else delete cur.done;
    // mt è l'ora dell'ultima modifica a pausa, voto e nota, e solo di quelli: segnare un episodio non la tocca, altrimenti alla fusione
    // tra dispositivi chi ha solo segnato un episodio cancellerebbe voto e nota scritti altrove. Registro (wlog) e fine stagione (done) si fondono per chiave.
    if (delta > 0 && wasHold) {
      cur.mt = Date.now();
      // il toast di withUndo (app.js) arriva subito dopo questo aggancio: gli si aggiunge che la pausa è stata tolta
      const id = cur.id;
      setTimeout(() => { const el = $('toast-t'), box = $('toast'); if (el && box && !box.hidden && S.shows[id] && !S.shows[id].hold && !/ripresa|pausa tolta/.test(el.textContent)) el.textContent += wasHold === 'stop' ? ', serie ripresa' : ', pausa tolta'; }, 0);
    }
  });

  // ---------- nota personale (serie, film, giochi) ----------
  // Si salva 600 ms dopo l'ultimo tasto e subito all'uscita dal campo: il tasto Indietro di Android chiude la scheda senza "blur".
  let notePend = null; // { key, text, t }
  function noteField(key, value, ph, saveFn) {
    const pend = notePend && notePend.key === key ? notePend : null;
    const cnt = h('span', { class: 'x-cnt num', 'aria-live': 'polite' });
    const count = v => { cnt.textContent = v.length >= NOTE_MAX - 50 ? v.length + ' di ' + NOTE_MAX : ''; };
    const commit = v => { if (notePend && notePend.key === key) { clearTimeout(notePend.t); notePend = null; } saveFn(v.trim().slice(0, NOTE_MAX)); };
    const ta = h('textarea', { class: 'field x-note', 'data-k': 'note', rows: '3', maxlength: String(NOTE_MAX), placeholder: ph,
      oninput: e => { const v = e.target.value; count(v); if (notePend) clearTimeout(notePend.t); notePend = { key, text: v, t: setTimeout(() => commit(v), 600) }; },
      onchange: e => commit(e.target.value) });
    ta.value = pend ? pend.text : value; count(ta.value);
    return h('label', { class: 'lab x-notelab' }, h('span', { class: 'x-lab' }, 'Nota', cnt), ta);
  }
  const itemNote = (kind, id, base, ph) => noteField(kind + ':' + id, noteOf(S[kind][id]), ph, v => { if (v !== noteOf(S[kind][id])) setItem(kind, id, base, { note: v || null }); });

  // ---------- serie: scheda ----------
  function setHold(id, v) {
    const c = S.shows[id]; if (!c) return;
    const prev = { hold: c.hold, holdAt: c.holdAt };
    if (v) { c.hold = v; c.holdAt = today(); } else { delete c.hold; delete c.holdAt; }
    FX.hold = id; fxMark('holdc:' + id + ':pausa', { on: v === 'pausa' }); fxMark('holdc:' + id + ':stop', { on: v === 'stop' }); fxBuzz(8);
    c.mt = Date.now(); save('shows', id); FX.act = performance.now(); render(true);
    toast(short(c.title) + (v === 'pausa' ? ' messa in pausa' : v === 'stop' ? ' abbandonata' : ' ripresa'), () => {
      const x = S.shows[id]; if (!x) return;
      for (const k in prev) { if (prev[k] == null) delete x[k]; else x[k] = prev[k]; }
      x.mt = Date.now(); save('shows', id); render(true);
    });
  }
  function setRate(id, n) {
    const c = S.shows[id]; if (!c) return;
    const old = rateOf(c);
    if (n == null) delete c.rate; else c.rate = n;
    fxItemDiff('shows', id, { rate: old }, { rate: n }); c.mt = Date.now(); save('shows', id); render(true);
    if (n == null && old != null) toast(short(c.title) + ': voto tolto', () => { const x = S.shows[id]; if (!x) return; x.rate = old; x.mt = Date.now(); save('shows', id); render(true); });
  }
  const tick = () => h('span', { 'aria-hidden': 'true' }, '✓ '); // lo stato lo dice già aria-pressed
  HOOKS.show.push((body, show) => {
    const slot = slotOf(body); if (!slot) return;
    const id = show.id, sm = summary(show), fin = finished(show, sm), hold = holdOf(show, sm), rate = rateOf(show);
    if (!fin) {
      slot.append(h('div', { class: 'chips' },
        fx(h('button', { class: 'chip', 'data-k': 'hold-p', 'aria-pressed': hold === 'pausa' ? 'true' : 'false', onclick: () => setHold(id, hold === 'pausa' ? null : 'pausa') }, hold === 'pausa' ? [tick(), 'In pausa'] : 'Metti in pausa'), hold === 'pausa' || fxLive('holdc:' + id + ':pausa') && !hold ? 'holdc:' + id + ':pausa' : '', 'fx-on', 'fx-off'),
        fx(h('button', { class: 'chip', 'data-k': 'hold-s', 'aria-pressed': hold === 'stop' ? 'true' : 'false', onclick: () => setHold(id, hold === 'stop' ? null : 'stop') }, hold === 'stop' ? [tick(), 'Abbandonata'] : 'Abbandona'), hold === 'stop' || fxLive('holdc:' + id + ':stop') && !hold ? 'holdc:' + id + ':stop' : '', 'fx-on', 'fx-off')));
      const at = isD(show.holdAt) ? fmtDate(show.holdAt) : '';
      if (hold === 'pausa') slot.append(fx(h('p', { class: 'note', 'data-k': 'hold-note' }, 'In pausa' + (at ? ' dal ' + at : '') + '. Non compare in Da vedere, resta in In uscita. I progressi restano.'), 'holdc:' + id + ':pausa', 'fx-roll'));
      if (hold === 'stop') slot.append(fx(h('p', { class: 'note', 'data-k': 'hold-note' }, 'Abbandonata' + (at ? ' il ' + at : '') + '. Non compare in Da vedere né in In uscita. I progressi restano.'), 'holdc:' + id + ':stop', 'fx-roll'));
    }
    // voto: stessa griglia e stesso movimento della scheda di film e giochi
    const rk = 'rate:shows:' + id, wave = n => (n - 1) * 22;
    // invito al voto: a serie finita, oppure quando l'ultimo episodio visto chiude una stagione
    let ask = '';
    if (rate == null) {
      if (fin) ask = 'Hai visto tutto. Che voto le dai?';
      else if (sm.last) { const s = show.seasons.find(x => x.n === sm.last.s); if (s && sm.last.e === s.eps && !wstr(show, s).includes('0')) ask = 'Hai finito la stagione ' + s.n + '. Che voto dai alla serie finora?'; }
    }
    // Element.append scrive "null" se riceve null: i blocchi facoltativi passano da un elenco filtrato
    slot.append(...[h('h2', { class: 'sec' }, 'Il tuo voto', rate != null ? fx(h('span', { class: 'x-seal num' }, dec(rate) + ' su 10'), rk, 'fx-seal', '', wave(rate) + 60) : fx(h('span', {}, 'non votata'), rk, 'fx-roll', 'fx-roll')),
      ask ? h('p', { class: 'x-ask', 'data-k': 'rate-ask' }, ask) : null,
      h('div', { class: 'votes' }, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => fx(h('button', { class: 'num', 'data-k': 'v' + n, 'aria-pressed': rate != null && Math.floor(rate) === n ? 'true' : 'false', 'aria-label': 'Voto ' + n, onclick: e => { if (!voteTap(e)) return; setRate(id, rate === n ? null : n); } }, n), rate != null && n <= rate ? rk : '', n === Math.floor(rate || 0) ? 'fx-on' : 'fx-wave', '', wave(n))).concat(halfBtn(rate, v => setRate(id, v)))),
      h('p', { class: 'note' }, 'Tocca +½ per il mezzo punto (7,5). Tocca di nuovo il voto per toglierlo.'),
      noteField('shows:' + id, noteOf(show), 'Per esempio: consigliata da un amico, mollata alla 3x04.', v => {
        const c = S.shows[id]; if (!c || v === noteOf(c)) return;
        if (v) c.note = v; else delete c.note;
        c.mt = Date.now(); save('shows', id); render(true);
      })].filter(Boolean));
    // gli episodi sono il motivo per cui si apre la scheda: pausa, voto e nota scendono sotto l'ultima stagione (nel DOM, così anche l'ordine di tabulazione segue)
    const seasons = body.querySelectorAll(':scope > details.season'), lastS = seasons[seasons.length - 1];
    if (lastS && lastS.nextElementSibling !== slot) lastS.after(slot);
  });

  // ---------- serie: vista Tutte con filtri, voto e nota ----------
  S.sh.serie = S.sh.serie || { filter: 'all', sort: 'name' };
  VIEWS.tutte = root => {
    const st = S.sh.serie, all = Object.values(S.shows).map(s => { const sm = summary(s), x = showStatus(s, sm); return { s, sm, x, hold: holdOf(s, sm) }; });
    root.append(h('div', { class: 'bar' }, h('button', { class: 'btn', style: 'flex:1', onclick: () => openSheet({ type: 'add' }) }, '+ Aggiungi una serie')));
    if (!all.length) { root.append(waiting('shows') ? skel(4) : emptyShows()); if (!waiting('shows')) savedBlock(root); return; }
    const FL = [['all', 'Tutte'], ['vedere', 'Da vedere'], ['pari', 'In pari'], ['fin', 'Completate'], ['nuova', 'Da iniziare'], ['attesa', 'In arrivo'], ['pausa', 'In pausa o abbandonate']], f = { all };
    for (const [k] of FL.slice(1)) f[k] = all.filter(r => r.x.k === k || (k === 'pausa' && r.x.k === 'stop'));
    if (st.filter === 'stop') st.filter = 'pausa'; // chiavi dei filtri di prima ('run' ricade su Tutte)
    if (!f[st.filter] || !f[st.filter].length) st.filter = 'all'; // l'ultima del gruppo ha cambiato stato: niente elenco vuoto
    const chips = FL.filter(([k]) => k === 'all' || f[k].length);
    if (chips.length > 1) root.append(h('div', { class: 'chips' }, chips.map(([k, l]) => h('button', { class: 'chip num', 'aria-pressed': st.filter === k ? 'true' : 'false', onclick: () => { st.filter = k; render(); } }, l + ' ' + f[k].length))));
    const list = f[st.filter].slice(), byName = (a, b) => a.s.title.localeCompare(b.s.title, 'it');
    list.sort(st.sort === 'rate' ? (a, b) => (rateOf(b.s) || 0) - (rateOf(a.s) || 0) || byName(a, b) : st.sort === 'last' ? (a, b) => (b.s.last || 0) - (a.s.last || 0) || byName(a, b) : byName);
    let seen = 0; for (const r of list) seen += r.sm.seen;
    root.append(h('div', { class: 'bar' }, h('p', { class: 'note num', style: 'flex:1' }, pl(list.length, 'serie', 'serie') + ' · ' + pl(seen, 'episodio visto', 'episodi visti')),
      h('select', { class: 'field', id: 'ssort', 'aria-label': 'Ordina per', style: 'height:40px', onchange: e => { st.sort = e.target.value; render(); } }, [['name', 'Per nome'], ['rate', 'Per mio voto'], ['last', 'Ultime viste']].map(([v, t]) => h('option', { value: v, selected: v === st.sort }, t)))));
    if (!list.length) { root.append(h('p', { class: 'note' }, 'Nessuna serie in questo elenco.')); savedBlock(root); return; }
    root.append(h('div', { class: 'list' }, list.map(({ s, sm, x, hold }) => {
      const rate = rateOf(s), note = noteOf(s);
      return held(hold, showCard(s, sm, {
        // stato e suo dettaglio insieme, sotto il titolo: il testo della card resta largo anche su uno schermo stretto
        say: x.l + (x.det && x.k !== 'fin' ? ', ' + x.det : ''),
        meta: [h('span', { class: 'st-row' }, statePill(x), x.det && x.k !== 'fin' ? h('span', { class: 'st-det' }, x.det[0].toUpperCase() + x.det.slice(1)) : null),
          sm.next ? h('span', { class: 'm' }, 'Prossimo ', h('strong', {}, code(sm.next)), s.network ? ' · ' + s.network : '') : s.network ? h('span', { class: 'm' }, s.network) : null,
          note ? h('span', { class: 'm x-line' }, 'Nota: ' + note) : null],
        action: rate != null ? h('span', { class: 'x-side' }, fx(h('span', { class: 'vote num', 'aria-label': 'Il tuo voto: ' + dec(rate) }, dec(rate)), 'rate:shows:' + s.id, 'fx-stamp', '')) : null
      }));
    })));
    if (st.filter === 'all') savedBlock(root);
  };
  // card di una serie in pausa o abbandonata: più spenta delle altre (stile in extra.css)
  const held = (hold, card) => { if (hold) card.classList.add('x-held'); return card; };
  // Le serie salvate da Scopri ("Salva") non sono tra quelle seguite: qui hanno il loro elenco, in fondo a Tutte
  function savedBlock(root) {
    const sc = window.Scopri; if (!sc || typeof sc.saved !== 'function') return;
    const list = sc.saved(); if (!list.length) return;
    root.append(h('h2', { class: 'sec', id: 'x-saved' }, 'Salvate da vedere', h('span', { class: 'num' }, list.length)),
      h('div', { class: 'list' }, list.map(r => {
        const info = catInfo('series', r.id);
        return h('div', { class: 'card sc-card', 'data-flip': 'sw' + r.id }, sc.cover(r.name, r.year, info ? info.g || 0 : 0, false, 'series:' + r.id),
          h('button', { class: 'main', 'aria-label': 'Apri ' + r.name, onclick: () => openSheet({ type: 'scat', id: r.id }) }, h('span', { class: 't' }, r.name), h('span', { class: 'm num' }, [r.year || null, 'non ancora seguita'].filter(Boolean).join(' · '))),
          h('button', { class: 'own', 'aria-pressed': 'true', 'aria-label': 'Togli dalle salvate ' + r.name, onclick: () => { sc.toggleSaved(r); toast(short(r.name) + ' tolta dalle salvate', () => { if (!sc.saved().some(x => x.id === r.id)) sc.toggleSaved(r); }); } }, 'Togli'));
      })),
      h('p', { class: 'note' }, 'Le serie salvate restano su questo dispositivo. Apri la scheda per aggiungerle alle tue.'));
  }
  // In uscita senza date: lo stato vuoto porta un'azione (lo disegna app.js, qui si aggiunge il pulsante)
  const uscita0 = VIEWS.uscita;
  if (typeof uscita0 === 'function') VIEWS.uscita = root => {
    uscita0(root);
    const box = root.querySelector('.empty'); if (!box || box.querySelector('.btn')) return;
    const any = Object.keys(S.shows).length, bar = root.querySelector('#refresh-all');
    if (!any) box.append(h('button', { class: 'btn', onclick: () => openSheet({ type: 'add' }) }, 'Aggiungi una serie'));
    else if (bar) { bar.classList.remove('ghost'); box.append(bar.parentNode); } // "Aggiorna le date" diventa l'azione dello stato vuoto
    else if (window.Scopri) box.append(h('button', { class: 'btn', onclick: () => { S.seg.serie = 'sscopri'; render(); } }, 'Cerca una nuova serie'));
  };

  // ---------- film: data di visione, rivisto ----------
  const fbase = x => ({ name: x.name, year: x.year });
  function filmSeen(x, d) {
    if (d && !isNow(d)) { toast(d > today() ? 'La data non può essere nel futuro.' : 'Data non valida.'); renderSheet(); return; }
    const cur = S.films[x.id] || {}, prev = snapItem('films', x.id), old = seenOf(cur);
    if ((d || '') === old) { renderSheet(); return; }
    const re = d ? reOf(cur).filter(r => r > d) : reOf(cur);
    fxMark('seen:films:' + x.id, { on: !!d, d }, 650); fxBuzz(8);
    setItem('films', x.id, fbase(x), { seen: d || null, re });
    renderSheet();
    toast(short(x.name) + (d ? ': visto ' + (d === today() ? 'oggi' : 'il ' + fmtDate(d)) : ': data tolta'), restore('films', x.id, prev));
  }
  function filmRe(x, d) {
    if (!isNow(d)) { toast(d > today() ? 'La data non può essere nel futuro.' : 'Data non valida.'); return; }
    const cur = S.films[x.id] || {}, re = reOf(cur), seen = seenOf(cur);
    if (re.includes(d) || d === seen) { toast('Questa data c\'è già.'); return; }
    if (seen && d < seen) { toast('La nuova visione deve venire dopo la prima.'); return; }
    if (re.length >= RE_MAX) { toast('Hai raggiunto il massimo di ' + RE_MAX + ' visioni ripetute.'); return; }
    const prev = snapItem('films', x.id);
    if (sheet) sheet.reAsk = false;
    setItem('films', x.id, fbase(x), { re: re.concat(d).sort() }); renderSheet();
    toast(short(x.name) + ': rivisto ' + (d === today() ? 'oggi' : 'il ' + fmtDate(d)), restore('films', x.id, prev));
  }
  function drawFilm(slot, x) {
    const mine = S.films[x.id] || {}, t = today();
    if (mine.own) {
      const seen = seenOf(mine), re = reOf(mine);
      const sk = 'seen:films:' + x.id, sm = fxLive(sk), chipK = d => sm && (sm.d || '') === d ? sk : '';
      slot.append(h('h2', { class: 'sec' }, 'Visto il', seen ? fx(h('span', { class: 'x-seal num' }, fmtDate(seen)), sk, 'fx-seal', '', 120) : h('span', { class: 'num' }, 'senza data')),
        h('div', { class: 'row x-when' },
          h('input', { class: 'field num', type: 'date', 'data-k': 'seen', 'aria-label': 'Data di visione', max: t, value: seen, onchange: e => { if (e.target.value) filmSeen(x, e.target.value); } }),
          fx(h('button', { class: 'chip', 'data-k': 'seen-today', 'aria-pressed': seen === t ? 'true' : 'false', onclick: () => filmSeen(x, t) }, 'Oggi'), chipK(t), 'fx-on'),
          fx(h('button', { class: 'chip', 'data-k': 'seen-yest', 'aria-pressed': seen === addDays(t, -1) ? 'true' : 'false', onclick: () => filmSeen(x, addDays(t, -1)) }, 'Ieri'), chipK(addDays(t, -1)), 'fx-on'),
          h('button', { class: 'chip', 'data-k': 'seen-none', 'aria-pressed': seen ? 'false' : 'true', onclick: () => filmSeen(x, '') }, 'Non ricordo')));
      if (!seen) slot.append(h('p', { class: 'note' }, 'Quando l\'hai visto? Senza data non entra nel diario.'));
      else if (x.year && Number(seen.slice(0, 4)) < x.year) slot.append(h('p', { class: 'note', style: 'color:var(--warn)' }, 'Prima dell\'uscita del film: controlla la data.'));
      slot.append(h('div', { class: 'row' },
        h('button', { class: 'btn ghost small', 'data-k': 're', onclick: () => filmRe(x, t) }, 'L\'ho rivisto oggi'),
        h('button', { class: 'btn ghost small', 'data-k': 're-other', 'aria-expanded': sheet.reAsk ? 'true' : 'false', onclick: () => { sheet.reAsk = !sheet.reAsk; renderSheet(); const i = $('sheet-body').querySelector('[data-k="re-date"]'); if (i) i.focus(); } }, 'Altra data')));
      if (sheet.reAsk) slot.append(h('label', { class: 'lab' }, 'Quando l\'hai rivisto?', h('input', { class: 'field num', type: 'date', 'data-k': 're-date', max: t, onchange: e => { if (e.target.value) filmRe(x, e.target.value); } })));
      if (re.length) slot.append(h('div', { class: 'row x-re' }, h('p', { class: 'note num', style: 'flex:1;min-width:0' }, 'Rivisto ' + pl(re.length, 'volta', 'volte') + ': ' + re.map(fmtDate).join(', ')),
        h('button', { class: 'btn ghost small', 'data-k': 're-del', 'aria-label': 'Togli la visione del ' + fmtDate(re[re.length - 1]), onclick: () => {
          const prev = snapItem('films', x.id), last = re[re.length - 1];
          setItem('films', x.id, fbase(x), { re: re.slice(0, -1) }); renderSheet();
          toast(short(x.name) + ': tolta la visione del ' + fmtDate(last), restore('films', x.id, prev));
        } }, 'Togli l\'ultima visione')));
    }
    slot.append(itemNote('films', x.id, fbase(x), 'Per esempio: visto al cinema, da rivedere in lingua originale.'));
  }

  // ---------- film: Diario ----------
  S.sh.film.dy = S.sh.film.dy || 0; S.sh.film.dlimit = 60;
  function viewDiario(root) {
    const st = S.sh.film, all = Object.values(S.films), entries = [], undated = [];
    for (const f of all) {
      const seen = seenOf(f), re = reOf(f);
      if (seen) entries.push({ d: seen, f, re: false });
      for (const d of re) entries.push({ d, f, re: true });
      if (f.own && !seen) undated.push(f);
    }
    if (waiting('films')) { root.append(skel(4)); return; }
    if (!entries.length) root.append(h('div', { class: 'empty' }, h('h3', {}, 'Il diario è vuoto.'), h('p', {}, 'Segna un film come visto: da oggi Ripiano ricorda il giorno. Per i film già segnati apri la scheda e indica la data.'),
      h('button', { class: 'btn', 'data-k': 'diario-go', onclick: () => { S.seg.film = VIEWS.fscopri ? 'fscopri' : 'fcat'; render(); } }, 'Cerca un film')));
    // copertine come in Scopri e nelle collezioni: il genere (colore) viene dal catalogo dei film, lo stesso che carica "I miei film"
    const cov = window.Scopri && window.Scopri.cover;
    if (cov && (entries.length || undated.length)) loadCat('films', diarioCat);
    const cover = f => { if (!cov) return null; const i = catInfo('films', f.id); return cov(f.name, f.year, i ? i.g || 0 : 0, false, 'films:' + f.id); };
    entries.sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : (b.re ? 1 : 0) - (a.re ? 1 : 0) || a.f.name.localeCompare(b.f.name, 'it'));
    const years = new Map(); for (const e of entries) { const y = +e.d.slice(0, 4); years.set(y, (years.get(y) || 0) + 1); }
    if (st.dy && !years.has(st.dy)) st.dy = 0;
    if (years.size > 1) root.append(h('div', { class: 'chips' }, [[0, 'Tutti', entries.length]].concat([...years].map(([y, n]) => [y, String(y), n])).map(([y, l, n]) =>
      h('button', { class: 'chip num', 'aria-pressed': st.dy === y ? 'true' : 'false', onclick: () => { st.dy = y; st.dlimit = 60; render(); } }, l + ' ' + n))));
    const list = st.dy ? entries.filter(e => +e.d.slice(0, 4) === st.dy) : entries, shown = list.slice(0, st.dlimit);
    const open = f => openSheet({ type: 'item', tab: 'film', id: f.id, name: f.name, year: f.year });
    let box = null, month = '';
    for (const e of shown) {
      const m = e.d.slice(0, 7);
      if (m !== month) {
        month = m; const n = list.filter(x => x.d.startsWith(m)).length, d = parse(e.d);
        box = h('div', { class: 'list' });
        root.append(h('h2', { class: 'sec x-month' }, cap(MESI_L[d.getMonth()]) + ' ' + d.getFullYear(), h('span', { class: 'num' }, n + ' film')), box);
      }
      const d = parse(e.d), rate = int(e.f.rate, 1, 10);
      box.append(h('div', { class: 'card x-diary' + (cov ? ' sc-card' : '') }, h('div', { class: 'day num' }, d.getDate(), h('small', {}, GIORNI[d.getDay()])), cover(e.f),
        h('button', { class: 'main', 'aria-label': 'Apri ' + e.f.name + ', ' + (e.re ? 'rivisto' : 'visto') + ' il ' + fmtDate(e.d), onclick: () => open(e.f) }, h('span', { class: 't' }, e.f.name),
          h('span', { class: 'm num' }, [e.f.year || null, e.re ? 'rivisto' : null].filter(Boolean).join(' · '))),
        rate != null ? h('span', { class: 'vote num', 'aria-label': 'Il tuo voto: ' + rate }, rate) : null));
    }
    if (list.length > shown.length) root.append(h('button', { class: 'btn ghost', onclick: e => { const from = st.dlimit, box = e.currentTarget.parentNode; st.dlimit += 60; render(true); const l = (box && box.isConnected ? box : document).querySelector('.list'); if (l) showNewFrom(l, from); } }, 'Mostra altri 60'));
    if (undated.length) {
      undated.sort((a, b) => a.name.localeCompare(b.name, 'it'));
      const inner = h('div', { class: 'in' }), fill = () => {
        if (inner.childNodes.length) return;
        inner.append(h('p', { class: 'note' }, 'Apri un film e indica quando l\'hai visto.'), h('div', { class: 'list' }, undated.slice(0, st.ulimit || 60).map(f => {
          const rate = int(f.rate, 1, 10);
          return h('div', { class: 'card' + (cov ? ' sc-card' : '') }, cover(f), h('button', { class: 'main', 'aria-label': 'Apri ' + f.name, onclick: () => open(f) }, h('span', { class: 't' }, f.name), h('span', { class: 'm num' }, f.year || 'anno non indicato')),
            rate != null ? h('span', { class: 'vote num', 'aria-label': 'Il tuo voto: ' + rate }, rate) : null);
        })));
        if (undated.length > (st.ulimit || 60)) inner.append(h('button', { class: 'btn ghost', onclick: () => { st.ulimit = (st.ulimit || 60) + 60; render(true); } }, 'Mostra altri 60'));
      };
      const det = h('details', { class: 'season x-undated', id: 'x-undated', open: !!st.uopen, ontoggle: e => { st.uopen = e.target.open; if (e.target.open) fill(); } },
        h('summary', {}, h('span', {}, 'Senza data'), h('em', { class: 'num' }, undated.length + ' film')), inner);
      if (st.uopen) fill();
      root.append(det);
    }
  }
  function diarioCat() { if (S.tab === 'film' && S.seg.film === 'fdiario') render(true); } // funzione stabile: loadCat la registra una volta sola
  SEGS.film.push(['fdiario', 'Diario']); VIEWS.fdiario = viewDiario;

  // ---------- giochi: partite, giocatori, durata ----------
  const gbase = x => ({ name: x.name, year: x.year });
  function addPlay(x, d, quiet) {
    if (!isNow(d)) { toast(d > today() ? 'La data non può essere nel futuro.' : 'Data non valida.'); return false; }
    const cur = S.games[x.id] || {}, prev = snapItem('games', x.id);
    const plays = playsOf(cur).concat(d).sort(); let px = playsX(cur);
    while (plays.length > PLAYS_MAX) { plays.shift(); px++; }
    if (sheet) sheet.playAsk = false;
    fxMark('plays:' + x.id, { d }, 700); fxBuzz(10);
    if ([10, 25, 50, 100, 250, 500].includes(plays.length + px)) setTimeout(() => confetti(false), 220);
    setItem('games', x.id, gbase(x), { plays, playsX: px || null });
    if (!quiet) renderSheet();
    toast(short(x.name) + ': partita ' + (d === today() ? 'di oggi' : 'del ' + fmtDate(d)) + ' segnata', restore('games', x.id, prev));
    return true;
  }
  // ---------- giochi: dettagli dal catalogo (games.info.txt) e dal web ----------
  const T = (x, n) => typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, n) : '';
  const posI = (v, hi) => Number.isInteger(v) && v > 0 && v <= hi ? v : 0;
  function httpsUrl(u) {
    if (typeof u !== 'string' || u.length > 300 || !/^https:\/\//i.test(u.trim())) return '';
    try { const p = new URL(u.trim()); return p.protocol === 'https:' && !p.username && !p.password && p.hostname.includes('.') ? p.href : ''; } catch (e) { return ''; }
  }
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'fonte'; } };
  // Il file si scarica una volta sola, quando serve: sezione Giochi, scheda di un gioco, "Cosa giochiamo?". Se manca, tutto funziona come prima
  // (dati a mano o cercati con Claude) e si riprova più tardi senza avvisi.
  const GI = { st: '', at: 0, cats: [], map: null };
  function needInfo() {
    if (GI.st === 'ok' || GI.st === 'load' || (GI.st === 'err' && Date.now() - GI.at < 15000)) return;
    GI.st = 'load';
    fetch('games.info.txt', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.text(); }).then(txt => {
      const lines = txt.split('\n'), head = obj(JSON.parse(lines[0])), map = new Map();
      for (let i = 1; i < lines.length; i++) { if (!lines[i]) continue; let a = null; try { a = JSON.parse(lines[i]); } catch (e) {} if (Array.isArray(a) && a[0] != null) map.set(String(a[0]), a); }
      if (!map.size) throw new Error('vuoto');
      GI.cats = (Array.isArray(head.cats) ? head.cats : []).map(c => T(c, 40)); GI.map = map; GI.st = 'ok';
    }).catch(() => { GI.st = 'err'; GI.at = Date.now(); }).then(() => {
      if (S.tab === 'giochi' || (sheet && (sheet.type === 'pick' || (sheet.type === 'item' && sheet.tab === 'giochi')))) render(true);
    });
  }
  // dettagli trovati sul web: ogni lettura (documento o localStorage) ripassa da qui
  function normInfo(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    let pmin = posI(d.pmin, 99), pmax = posI(d.pmax, 99), tmin = posI(d.tmin, 6000), tmax = posI(d.tmax, 6000);
    if (pmin && pmax && pmax < pmin) [pmin, pmax] = [pmax, pmin];
    if (tmin && tmax && tmax < tmin) [tmin, tmax] = [tmax, tmin];
    if (!pmin && !pmax && !tmin && !tmax) return null;
    return { pmin, pmax, tmin, tmax, age: posI(d.age, 21), cats: [...new Set((Array.isArray(d.cats) ? d.cats : []).map(c => T(c, 30)).filter(Boolean))].slice(0, 3),
      coop: d.coop === true, solo: d.solo === true, by: T(d.by, 120), src: httpsUrl(d.src), at: Number.isFinite(d.at) && d.at > 0 ? d.at : 0, web: d.web !== false };
  }
  let WEB = LS.get('ginfo'); if (!WEB || typeof WEB !== 'object' || Array.isArray(WEB)) WEB = {};
  // Dettagli effettivi di un gioco. Base: riga del catalogo se ha giocatori o durata, altrimenti i dati trovati sul web.
  // Sopra, le correzioni a mano (pmin, pmax, mins del documento), che vincono sempre.
  function det(id, doc) {
    doc = doc || S.games[id] || {};
    const o = { pmin: 0, pmax: 0, tmin: 0, tmax: 0, age: 0, cats: [], coop: false, solo: false, by: '', src: '', web: null, fix: false, known: false, has: false };
    const row = GI.map && id != null ? GI.map.get(String(id)) : null;
    if (row && (posI(row[1], 999) || posI(row[2], 999) || posI(row[3], 60000) || posI(row[4], 60000))) {
      o.pmin = posI(row[1], 999); o.pmax = posI(row[2], 999); o.tmin = posI(row[3], 60000); o.tmax = posI(row[4], 60000); o.age = posI(row[5], 99);
      if (o.pmin && o.pmax && o.pmax < o.pmin) o.pmax = o.pmin;
      if (o.tmin && o.tmax && o.tmax < o.tmin) o.tmax = o.tmin;
      o.cats = (Array.isArray(row[6]) ? row[6] : []).map(i => GI.cats[i]).filter(Boolean).slice(0, 3);
      o.coop = !!(row[7] & 1); o.solo = !!(row[7] & 2); o.by = T(row[8], 120); o.src = 'cat'; o.known = true;
    } else {
      const w = normInfo(doc.info) || (id != null ? normInfo(WEB[id]) : null);
      if (w) { Object.assign(o, { pmin: w.pmin, pmax: w.pmax, tmin: w.tmin, tmax: w.tmax, age: w.age, cats: w.cats, coop: w.coop, solo: w.solo, by: w.by }); o.src = 'web'; o.web = w; o.known = true; }
    }
    const a = pminM(doc), m = minsM(doc); let b = int(doc.pmax, 1, 20);
    if (a) { if (b && b < a) b = null; o.pmin = a; o.pmax = b || 0; o.fix = true; } // solo il minimo: "da N in su"
    if (m) { o.tmin = o.tmax = m; o.fix = true; }
    o.has = !!(o.pmin || o.pmax || o.tmin || o.tmax || o.age || o.cats.length);
    return o;
  }
  const plTxt = d => !d.pmin && !d.pmax ? '' : !d.pmax ? 'da ' + d.pmin : !d.pmin ? 'fino a ' + d.pmax : d.pmin === d.pmax ? String(d.pmin) : d.pmin + '-' + d.pmax;
  const tmTxt = d => { const a = d.tmin || d.tmax, b = d.tmax || d.tmin; return !a ? '' : a === b ? String(a) : a + '-' + b; };
  const rowBits = (id, doc) => { const d = det(id, doc), p = plTxt(d), t = tmTxt(d); return [p ? p + ' gioc.' : null, t ? t + ' min' : null]; };

  // "Cerca i dettagli con Claude": una richiesta per volta, solo al tocco, con il proprio AbortController (come la scheda completa dei film)
  let gq = null; // richiesta in corso o ultimo messaggio: { id, busy, msg, ac }
  function infoPrompt(x) {
    const bgg = /^\d+$/.test(String(x.id)) ? String(x.id) : '';
    return 'You are the data source of a personal board game tracker used in Italy. Today is ' + today() + '.\n' +
      'Use web search to find the published details of this board game: name ' + JSON.stringify(String(x.name).slice(0, 160)) + (x.year ? ', year ' + x.year : '') +
      (bgg ? ', BoardGameGeek id ' + bgg + ' (https://boardgamegeek.com/boardgame/' + bgg + ')' : '') + '.\n' +
      'Reply with ONLY one JSON object, no other text, in this shape:\n' +
      '{"found":true,"minPlayers":2,"maxPlayers":4,"minMinutes":60,"maxMinutes":120,"minAge":14,"categories":["..."],"cooperative":false,"solo":false,"designers":["..."],"source":"https://..."}\n' +
      'Rules:\n' +
      '- minPlayers, maxPlayers, minMinutes, maxMinutes, minAge: integers as printed on the box or on the publisher or BoardGameGeek page. Use null for a value you could not verify: never guess.\n' +
      (GI.cats.length ? '- categories: at most 3, copied exactly from this list and nothing else: ' + JSON.stringify(GI.cats) + '. Use [] when none fits.\n' : '- categories: at most 3 short category names in Italian (for example "Carte", "Economico", "Party game").\n') +
      '- cooperative: true only if all players win or lose together. solo: true only if the game has an official mode for one player.\n' +
      '- designers: the game designer(s), max 4 names.\n' +
      '- source: the https URL of the main page you relied on.\n' +
      '- If you cannot identify this board game reply {"found":false}.';
  }
  function fromClaude(raw, web) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.found === false) return null;
    const n = (v, hi) => { const k = typeof v === 'string' ? parseFloat(v) : v; return typeof k === 'number' && isFinite(k) ? posI(Math.round(k), hi) : 0; };
    let cats = (Array.isArray(raw.categories) ? raw.categories : []).map(c => T(c, 30)).filter(Boolean);
    if (GI.cats.length) cats = cats.map(c => GI.cats.find(k => k.toLowerCase() === c.toLowerCase())).filter(Boolean); // solo le etichette del catalogo
    const by = Array.isArray(raw.designers) ? raw.designers.map(a => T(a, 60)).filter(Boolean).slice(0, 4).join(', ') : T(raw.designers, 120);
    return normInfo({ pmin: n(raw.minPlayers, 99), pmax: n(raw.maxPlayers, 99), tmin: n(raw.minMinutes, 6000), tmax: n(raw.maxMinutes, 6000), age: n(raw.minAge, 21),
      cats, coop: raw.cooperative === true, solo: raw.solo === true, by, src: raw.source, at: Date.now(), web });
  }
  function infoErr(e) {
    const c = e && e.code;
    if (['none', 'not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(c)) return 'Le richieste a Claude non sono attive qui. Controlla di averle consentite.';
    if (c === 'rate_limited') return 'Troppe richieste in poco tempo. Riprova tra un minuto.';
    if (c === 'session_expired') return 'Sessione scaduta: accedi di nuovo a Claude e riprova.';
    if (c === 'invalid_json' || c === 'empty_completion' || c === 'refused' || c === 'not_found') return 'Claude non ha trovato dati affidabili su questo gioco. Puoi inserirli a mano.';
    return 'La richiesta si è interrotta. Controlla la connessione e riprova.';
  }
  async function askInfo(x) {
    if (gq && gq.busy) return;
    const ac = new AbortController(), me = gq = { id: x.id, busy: true, msg: '', ac }, inSheet = sheet;
    const watch = setInterval(() => { if (sheet !== inSheet) ac.abort(); }, 250); // scheda chiusa o cambiata: la richiesta si ferma
    if (inSheet) inSheet.busy = true;
    renderSheet();
    try {
      const sample = await getSample(); // un rifiuto non blocca i tentativi successivi
      const lim = await sample.limits().catch(() => null), web = !!(lim && lim.webSearch);
      if (ac.signal.aborted) throw { code: 'cancelled' };
      const raw = await sample.json(infoPrompt(x), { webSearch: web, signal: ac.signal, cache: false });
      if (ac.signal.aborted) throw { code: 'cancelled' };
      const d = fromClaude(raw, web); if (!d) throw { code: 'not_found' };
      WEB[x.id] = d;
      const ids = Object.keys(WEB); // al massimo 300 giochi, via i più vecchi
      if (ids.length > 300) ids.sort((a, b) => (obj(WEB[a]).at || 0) - (obj(WEB[b]).at || 0)).slice(0, ids.length - 300).forEach(id => { delete WEB[id]; });
      LS.set('ginfo', WEB);
      if (S.games[x.id]) setItem('games', x.id, gbase(x), { info: d }); // in elenco: i dettagli seguono il documento sugli altri dispositivi
      else render(true);
    } catch (e) { me.msg = ac.signal.aborted || (e && (e.code === 'cancelled' || e.name === 'AbortError')) ? '' : infoErr(e); }
    clearInterval(watch);
    me.busy = false; if (inSheet && gq === me) inSheet.busy = false;
    if (sheet && sheet === inSheet) renderSheet();
  }

  // correzioni a mano di giocatori e durata: nessun toast, i controlli mostrano già il valore
  function setNight(x, patch) {
    const cur = S.games[x.id] || {}, d = det(x.id, cur), c20 = v => int(v, 1, 20), p = { mins: minsM(cur) };
    // i giocatori si scrivono solo se si toccano: chi corregge la durata non congela i giocatori del catalogo
    if ('pmin' in patch || 'pmax' in patch || pminM(cur)) { p.pmin = pminM(cur) || c20(d.pmin); p.pmax = pminM(cur) ? c20(cur.pmax) : c20(d.pmax); }
    Object.assign(p, patch);
    if (p.pmin && p.pmax && p.pmax < p.pmin) { if ('pmin' in patch) p.pmax = p.pmin; else p.pmin = p.pmax; } // un valore trascina l'altro
    if (!p.pmin && p.pmax) p.pmin = Math.min(2, p.pmax);
    setItem('games', x.id, gbase(x), p); renderSheet();
  }
  function stepper(label, k, val, lo, hi, first, set, names) {
    const now = val == null ? ', non indicati' : ', ora ' + val;
    return h('div', { class: 'x-stepbox' }, h('span', { class: 'x-lab' }, label),
      h('div', { class: 'x-step' },
        // il valore sta nell'etichetta dei due pulsanti: il nodo centrale viene ricreato a ogni disegno e un role="status" lì non verrebbe letto
        h('button', { class: 'x-sb', 'data-k': k + '-', 'aria-label': 'Meno ' + names + now, disabled: val == null || val <= lo, onclick: () => set(val - 1) }, '\u2212'),
        h('span', { class: 'num', 'data-k': k + '-v', 'aria-hidden': 'true' }, val == null ? '\u2013' : val),
        h('button', { class: 'x-sb', 'data-k': k + '+', 'aria-label': 'Più ' + names + now, disabled: val != null && val >= hi, onclick: () => set(val == null ? first : val + 1) }, '+')));
  }
  // Dettagli del gioco: prima ciò che dice il catalogo (o il web), poi, solo su richiesta, la ricerca con Claude e la correzione a mano
  function drawDetails(slot, x) {
    needInfo();
    const mine = S.games[x.id] || {}, d = det(x.id, mine), busy = !!(gq && gq.id === x.id && gq.busy), msg = gq && gq.id === x.id ? gq.msg : '';
    const p = plTxt(d), t = tmTxt(d), box = h('section', { class: 'x-gd', 'data-k': 'gd', 'aria-label': 'Dettagli del gioco' });
    slot.append(h('h2', { class: 'sec' }, 'Dettagli', d.fix ? h('span', { 'data-k': 'gd-fix' }, 'corretti da te') : null), box);
    if (d.has) {
      const stat = (k, v, l) => v ? h('div', { class: 'x-gstat', 'data-k': k }, h('b', { class: 'num' }, v), h('span', {}, l)) : null;
      const stats = [stat('gd-pl', p, p === '1' ? 'giocatore' : 'giocatori'), stat('gd-tm', t, 'min'), stat('gd-age', d.age ? d.age + '+' : '', 'età')].filter(Boolean);
      if (stats.length) box.append(h('div', { class: 'x-gstats' }, stats));
      const tags = d.cats.map(c => h('span', { class: 'pill' }, c)).concat(d.coop ? h('span', { class: 'pill ok' }, 'Cooperativo') : [], d.solo ? h('span', { class: 'pill ok' }, 'Anche in solitario') : []);
      if (tags.length) box.append(h('div', { class: 'kv', 'data-k': 'gd-tags' }, tags));
      if (d.by) box.append(h('p', { class: 'x-by', 'data-k': 'gd-by' }, h('b', {}, d.by.includes(',') ? 'Autori ' : 'Autore '), d.by));
      if (d.web) box.append(h('p', { class: 'note', 'data-k': 'gd-web' }, 'Dati trovati sul web da Claude' + (d.web.at ? ' il ' + fmtDate(iso(new Date(d.web.at))) : '') + '. Possono contenere errori' + (d.web.src ? ': verifica sulla fonte, ' : '.'),
        d.web.src ? h('a', { href: d.web.src, target: '_blank', rel: 'noopener noreferrer' }, host(d.web.src)) : null, d.web.src ? '.' : null,
        d.web.web === false ? ' La ricerca web non era disponibile: vengono dalla memoria di Claude.' : null));
    } else if (GI.st === 'load') box.append(h('p', { class: 'note', role: 'status' }, 'Carico i dettagli…'));
    else box.append(h('p', { class: 'note', 'data-k': 'gd-none' }, 'Il catalogo non ha giocatori e durata di questo gioco. Puoi inserirli a mano.'));
    if (busy) box.append(h('div', { class: 'row' }, h('span', { class: 'spin' }), h('span', { class: 'note', role: 'status' }, 'Claude cerca sul web. Può volerci fino a un minuto.')),
      h('button', { class: 'btn ghost small', type: 'button', 'data-k': 'gd-stop', style: 'align-self:flex-start', onclick: () => { if (gq) { if (gq.ac) gq.ac.abort(); gq.busy = false; gq.msg = ''; } if (sheet) sheet.busy = false; renderSheet(); const b = $('sheet-body').querySelector('[data-k="gd-ask"]'); if (b) b.focus(); } }, 'Interrompi'));
    else {
      if (msg) box.append(h('p', { class: 'note', role: 'alert', style: 'color:var(--warn)' }, msg));
      const ask = !window.Standalone && d.src !== 'cat' && GI.st !== 'load'; // la ricerca serve solo dove il catalogo non arriva
      box.append(h('div', { class: 'row' },
        ask ? h('button', { class: d.has ? 'btn ghost small' : 'btn', type: 'button', 'data-k': 'gd-ask', style: d.has ? null : 'flex:1 1 100%', onclick: () => askInfo(x) }, d.web ? 'Cerca di nuovo con Claude' : 'Cerca i dettagli con Claude') : null,
        h('button', { class: 'btn ghost small', type: 'button', 'data-k': 'gd-edit', 'aria-expanded': sheet.fix ? 'true' : 'false', onclick: () => { sheet.fix = !sheet.fix; renderSheet(); } }, sheet.fix ? 'Chiudi' : d.has ? 'Correggi i dati' : 'Inserisci a mano')));
    }
    if (sheet.fix && !busy) {
      const c20 = v => int(v, 1, 20), pmin = c20(d.pmin), pmax = c20(d.pmax), mins = minsM(mine);
      box.append(h('div', { class: 'x-night' },
        stepper('Giocatori da', 'pmin', pmin, 1, 20, 2, v => setNight(x, { pmin: v }), 'giocatori minimi'),
        stepper('a', 'pmax', pmax, 1, 20, Math.max(4, pmin || 0), v => setNight(x, { pmax: v }), 'giocatori massimi')),
        h('span', { class: 'x-lab', id: 'x-dur' }, 'Durata in minuti'),
        h('div', { class: 'chips x-tight', role: 'group', 'aria-labelledby': 'x-dur' }, [15, 30, 45, 60, 90, 120, 180].map(m => h('button', { class: 'chip num', 'data-k': 'mins' + m, 'aria-pressed': mins === m ? 'true' : 'false', 'aria-label': m + ' minuti', onclick: () => setNight(x, { mins: mins === m ? null : m }) }, m))),
        h('div', { class: 'row' }, h('p', { class: 'note', style: 'flex:1;min-width:0' }, d.known ? 'Quello che scrivi qui vale al posto dei dati trovati.' : 'Servono per i filtri della collezione e per Cosa giochiamo.'),
          d.fix ? h('button', { class: 'btn ghost small', 'data-k': 'night-del', onclick: () => { const prev = snapItem('games', x.id); setItem('games', x.id, gbase(x), { pmin: null, pmax: null, mins: null }); renderSheet(); toast(short(x.name) + ': correzioni tolte', restore('games', x.id, prev)); } }, 'Togli le correzioni') : null));
    }
  }
  function drawGame(slot, x) {
    drawDetails(slot, x);
    const mine = S.games[x.id] || {}, t = today(), plays = playsOf(mine), px = playsX(mine), n = plays.length + px, last = plays[plays.length - 1];
    const pk = 'plays:' + x.id, pm = fxLive(pk);
    slot.append(h('h2', { class: 'sec' }, 'Partite', fx(h('span', { class: 'num', 'data-k': 'plays-n' }, n ? n + (last ? ', ultima ' + (last === t ? 'oggi' : 'il ' + fmtDate(last)) : '') : 'nessuna'), pk, 'fx-roll')),
      h('div', { class: 'row' },
        fx(h('button', { class: 'btn', 'data-k': 'play', style: 'flex:1', onclick: () => addPlay(x, t) }, 'Giocato oggi'), pm && pm.d === t ? pk : '', 'fx-played'),
        h('button', { class: 'btn ghost', 'data-k': 'play-other', 'aria-expanded': sheet.playAsk ? 'true' : 'false', onclick: () => { sheet.playAsk = !sheet.playAsk; renderSheet(); const i = $('sheet-body').querySelector('[data-k="play-date"]'); if (i) i.focus(); } }, 'Altra data')));
    if (sheet.playAsk) slot.append(h('label', { class: 'lab' }, 'Quando avete giocato?', h('input', { class: 'field num', type: 'date', 'data-k': 'play-date', max: t, onchange: e => { if (e.target.value) addPlay(x, e.target.value); } })));
    if (plays.length) {
      const recent = plays.map((d, i) => ({ d, i })).slice(-5).reverse(), more = n - recent.length;
      slot.append(h('ul', { class: 'x-plays' }, recent.map(({ d, i }, k) => fx(h('li', {}, h('span', { class: 'num' }, fmtDate(d) + ' · ' + ago(d)),
        h('button', { class: 'btn ghost small', 'data-k': 'play-del' + k, 'aria-label': 'Togli la partita del ' + fmtDate(d), onclick: () => {
          const prev = snapItem('games', x.id), left = plays.slice(); left.splice(i, 1);
          setItem('games', x.id, gbase(x), { plays: left }); renderSheet();
          toast(short(x.name) + ': tolta la partita del ' + fmtDate(d), restore('games', x.id, prev));
        } }, 'Togli')), pm && pm.d === d && plays.lastIndexOf(d) === i ? pk : '', 'fx-new'))));
      if (more > 0) slot.append(h('p', { class: 'note num' }, 'e ' + (more === 1 ? 'un\'altra' : 'altre ' + more)));
    }
    slot.append(itemNote('games', x.id, gbase(x), 'Regole della casa, espansioni, a chi piace.'));
  }
  HOOKS.item.push((body, x) => { const slot = slotOf(body); if (!slot) return; if (x.kind === 'films') drawFilm(slot, x); else if (x.kind === 'games') drawGame(slot, x); });

  // ---------- film e giochi: filtri, ordinamenti, riga ----------
  const byName = (a, b) => a.name.localeCompare(b.name, 'it');
  const hasNote = g => !!noteOf(g);
  SHELF.film.xfilters = [['note', 'Con nota', hasNote]];
  SHELF.film.xsorts = [['seen', 'Per data di visione', (a, b) => { const x = seenOf(a), y = seenOf(b); return (x < y ? 1 : x > y ? -1 : 0) || byName(a, b); }]];
  SHELF.film.none.note = 'Nessun film con una nota.';
  SHELF.film.xmeta = f => { const s = seenOf(f), re = reOf(f).length; return [f.own && s ? 'visto ' + (s === today() ? 'oggi' : 'il ' + fmtDate(s)) : null, re ? 'rivisto ' + pl(re, 'volta', 'volte') : null]; };
  SHELF.giochi.xfilters = [['never', 'Mai giocati', g => !!g.own && !nPlays(g)], ['note', 'Con nota', hasNote]];
  SHELF.giochi.none.never = 'Hai giocato a tutti i tuoi giochi.'; SHELF.giochi.none.note = 'Nessun gioco con una nota.';
  SHELF.giochi.xsorts = [
    ['plays', 'Per partite', (a, b) => nPlays(b) - nPlays(a) || byName(a, b)],
    ['lastp', 'Per ultima partita', (a, b) => { const x = lastPlay(a), y = lastPlay(b); return (x < y ? -1 : x > y ? 1 : 0) || byName(a, b); }]]; // i più fermi in alto, i mai giocati per primi
  SHELF.giochi.xmeta = g => {
    const n = nPlays(g), last = lastPlay(g);
    // giocatori e durata: per i giochi del catalogo li mette già la riga (meta e short qui sotto), qui solo per quelli aggiunti a mano
    return [catInfo('games', g.id) ? null : rowBits(g.id, g).filter(Boolean).join(' · ') || null,
      n ? pl(n, 'partita', 'partite') + (last ? ' · ultima ' + ago(last) : '') : g.own ? 'mai giocato' : null];
  };
  // righe del Catalogo e della Collezione: "2-4 gioc. · 60-120 min" dopo anno e media
  for (const k of ['meta', 'short']) { const f0 = SHELF.giochi[k]; if (typeof f0 === 'function') SHELF.giochi[k] = r => f0(r).concat(rowBits(r.id)); }

  // ---------- giochi: filtri (giocatori, tempo, età, categoria, cooperativo, solitario) e "Cosa giochiamo?" ----------
  const NP = [1, 2, 3, 4, 5, 6], TM = [[30, '30 min'], [60, '1 ora'], [120, '2 ore']], AGE = [6, 8, 10, 12, 14];
  // 1 adatto, 0 non adatto, -1 mancano i dati per dirlo. La durata che conta è la massima dichiarata.
  function fitsD(d, f) {
    let miss = false;
    if (f.np) { if (!d.pmin && !d.pmax) miss = true; else { const lo = d.pmin || 1, hi = d.pmax || 99; if (f.np >= 6 ? hi < 6 : f.np < lo || f.np > hi) return 0; } }
    if (f.tm) { const m = d.tmax || d.tmin; if (!m) miss = true; else if (m > f.tm) return 0; }
    if (f.age) { if (!d.age) miss = true; else if (d.age > f.age) return 0; }
    if (f.cat) { if (!d.known) miss = true; else if (!d.cats.includes(f.cat)) return 0; }
    if (f.coop) { if (!d.known) miss = true; else if (!d.coop) return 0; }
    if (f.solo) { if (!d.known && d.pmin !== 1) miss = true; else if (!d.solo && d.pmin !== 1) return 0; }
    return miss ? -1 : 1;
  }
  const fits = (g, f) => fitsD(det(g.id, g), f || {});
  const nOn = f => (f.np ? 1 : 0) + (f.tm ? 1 : 0) + (f.age ? 1 : 0) + (f.cat ? 1 : 0) + (f.coop ? 1 : 0) + (f.solo ? 1 : 0);
  const clearF = f => { f.open = false; f.np = 0; f.tm = 0; f.age = 0; f.cat = ''; f.coop = false; f.solo = false; };
  const nightLabel = f => [f.np ? 'in ' + (f.np >= 6 ? '6 o più' : f.np) : null, f.tm ? 'entro ' + TM.find(x => x[0] === f.tm)[1] : null, f.age ? 'dai ' + f.age + ' anni' : null,
    f.cat ? f.cat.toLowerCase() : null, f.coop ? 'cooperativi' : null, f.solo ? 'in solitario' : null].filter(Boolean);
  // pannello dei filtri, lo stesso in Collezione e nel Catalogo. cats: [etichetta, quanti] oppure [etichetta]
  function filterPanel(f, cats, pre) {
    const st = S.sh.giochi, set = (k, v) => { f[k] = v; st.limit = 50; render(true); };
    const chip = (k, v, l, aria) => h('button', { class: 'chip num', 'data-k': pre + k + (v === true ? '' : v), 'aria-pressed': f[k] === v ? 'true' : 'false', 'aria-label': aria, onclick: () => set(k, f[k] === v ? (v === true ? false : 0) : v) }, l);
    const row = (id, label, kids) => h('div', { class: 'x-frow' }, h('span', { class: 'x-lab', id: pre + id }, label), h('div', { class: 'chips x-tight', role: 'group', 'aria-labelledby': pre + id }, kids));
    const opts = cats.slice(); if (f.cat && !opts.some(c => c[0] === f.cat)) opts.unshift([f.cat, 0]);
    return [
      row('np', 'Quanti siete?', NP.map(n => chip('np', n, n === 6 ? '6+' : n, n === 6 ? '6 o più giocatori' : pl(n, 'giocatore', 'giocatori')))),
      row('tm', 'Tempo', TM.map(([v, l]) => chip('tm', v, l, 'Entro ' + l))),
      row('age', 'Adatto dai (anni)', AGE.map(a => chip('age', a, a, 'Adatto dai ' + a + ' anni'))),
      row('mode', 'Modo di gioco', [chip('coop', true, 'Cooperativo', 'Solo cooperativi'), chip('solo', true, 'In solitario', 'Giocabili in solitario')]),
      opts.length ? h('label', { class: 'x-frow' }, h('span', { class: 'x-lab' }, 'Categoria'),
        h('select', { class: 'field', id: pre + 'cat', onchange: e => set('cat', e.target.value) }, [h('option', { value: '' }, 'Tutte le categorie')].concat(opts.map(([c, n]) => h('option', { value: c, selected: c === f.cat }, n == null ? c : c + ' (' + n + ')'))))) : null
    ].filter(Boolean);
  }
  SHELF.giochi.xbar = (root, list, st, row) => {
    if (S.tab !== 'giochi') return null;
    needInfo();
    const f = st.fc || (st.fc = {}), owned = Object.values(S.games).filter(g => g.own);
    const dets = new Map(Object.values(S.games).map(g => [g.id, det(g.id, g)])), dOf = g => dets.get(g.id) || det(g.id, g);
    const anyData = [...dets.values()].some(d => d.has);
    if (!anyData) clearF(f);
    const on = nOn(f) > 0, open = on || !!f.open;
    const box = h('div', { class: 'x-nightbar' }), top = h('div', { class: 'bar' });
    if (anyData && open) {
      const count = new Map(); for (const g of list) for (const c of dOf(g).cats) count.set(c, (count.get(c) || 0) + 1);
      box.append(...filterPanel(f, [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it')), 'x-'));
    }
    const ok = [], tail = [];
    for (const g of list) { const r = on ? fitsD(dOf(g), f) : 1; if (r > 0) ok.push(g); else if (r < 0) tail.push(g); }
    if (owned.length >= 2) top.append(h('button', { class: 'btn', id: 'x-pick-btn', style: 'flex:1', onclick: () => {
      // tra i posseduti che passano i filtri; quelli senza dati entrano solo se nessun filtro è attivo
      const ids = owned.filter(g => (on ? fitsD(dOf(g), f) : 1) > 0).map(g => g.id);
      openSheet({ type: 'pick', ids, label: nightLabel(f) });
    } }, 'Cosa giochiamo?'));
    // i filtri stanno ripiegati dietro un pulsante: la collezione resta in vista
    if (anyData) top.append(h('button', { class: 'btn ghost', id: 'x-night-btn', style: owned.length >= 2 ? null : 'flex:1', 'aria-expanded': open ? 'true' : 'false', onclick: () => { if (open) clearF(f); else f.open = true; render(true); } }, open ? 'Togli i filtri' : 'Filtri'));
    if (top.childNodes.length) box.prepend(top);
    if (!anyData && owned.length && GI.st !== 'load') box.append(h('p', { class: 'note' }, 'Nessun dettaglio per i tuoi giochi. Apri la scheda di un gioco per cercarli: potrai filtrare per serata.'));
    if (box.childNodes.length) root.append(box);
    return {
      list: ok, none: on && !tail.length ? 'Nessun gioco adatto. Prova a togliere un filtro.' : '',
      after: r => { if (tail.length) r.append(h('h2', { class: 'sec' }, 'Senza dati', h('span', { class: 'num' }, tail.length)), h('p', { class: 'note' }, (ok.length ? '' : 'Nessun gioco adatto tra quelli con i dati. ') + 'Apri la scheda per cercare i dettagli che mancano.'), h('div', { class: 'list' }, tail.map(row))); }
    };
  };
  // Catalogo dei giochi: gli stessi filtri. app.js non ha un aggancio per l'elenco del Catalogo: si avvolge drawCatalog (funzione globale), che
  // con un filtro attivo disegna qui l'elenco, altrimenti lascia fare all'originale. Se la funzione non c'è più, il Catalogo resta senza filtri.
  const drawCat0 = window.drawCatalog;
  if (typeof drawCat0 === 'function') window.drawCatalog = function () {
    const box = $('glist'), old = $('x-cfbar');
    if (S.tab !== 'giochi' || !box) { if (old) old.remove(); return drawCat0(); }
    needInfo();
    const cfg = SHELF.giochi, st = S.sh.giochi, f = st.fk || (st.fk = {}), c = typeof CAT === 'object' && CAT ? CAT.games : null;
    if (GI.st !== 'ok') { clearF(f); if (old) old.remove(); return drawCat0(); }
    const bar = old || h('div', { id: 'x-cfbar', class: 'x-nightbar' }); if (!old) box.before(bar);
    const on = nOn(f) > 0, open = on || !!f.open;
    bar.replaceChildren(h('div', { class: 'bar' }, h('button', { class: 'btn ghost', id: 'x-cf-btn', style: 'flex:1', 'aria-expanded': open ? 'true' : 'false', onclick: () => { if (open) clearF(f); else f.open = true; st.limit = 50; render(true); } }, open ? 'Togli i filtri' : 'Filtra per giocatori, durata, categoria')),
      ...(open ? filterPanel(f, GI.cats.slice().sort((a, b) => a.localeCompare(b, 'it')).map(x => [x]), 'xc-') : []));
    if (!on || !c || !c.rows) return drawCat0();
    const q = st.q.trim(), found = searchCat('games', q), ids = [];
    const test = i => { const id = c.rows[i].id; return (GI.map.has(id) || S.games[id] || WEB[id]) && fitsD(det(id), f) > 0; };
    if (found) { for (const i of found) if (test(i)) ids.push(i); } else for (let i = 0; i < c.rows.length; i++) if (test(i)) ids.push(i);
    const shown = ids.slice(0, st.limit);
    box.replaceChildren(...[h('h2', { class: 'sec', 'data-k': 'cf-n' }, num(ids.length) + (ids.length === 1 ? ' gioco adatto' : ' giochi adatti') + (q ? ' tra i risultati' : '')),
      ids.length ? h('div', { class: 'list' }, shown.map(i => { const r = c.rows[i]; return itemRow(cfg, r.id, r.name, r.year, cfg.meta(r), cfg.side(r)); })) : h('p', { class: 'note' }, 'Nessun gioco adatto. Prova a togliere un filtro.'),
      ids.length > shown.length ? h('button', { class: 'btn ghost', onclick: e => { const from = st.limit, box = e.currentTarget.parentNode; st.limit += 50; render(true); const l = (box && box.isConnected ? box : document).querySelector('.list'); if (l) showNewFrom(l, from); } }, 'Mostra altri 50') : null,
      h('p', { class: 'note' }, 'Con i filtri compaiono solo i giochi di cui si conoscono i dettagli (dati BoardGameGeek 2022-2023).')].filter(Boolean));
  };
  // peso dell'estrazione: i mai giocati e quelli fermi da più tempo escono più spesso
  const weight = g => { const last = lastPlay(g); return !nPlays(g) ? 8 : 1 + Math.min(last ? days(last, today()) : 365, 365) / 60; };
  function draw(sh, pool) {
    let left = (sh.left || []).filter(id => pool.includes(id) && id !== sh.cur);
    sh.wrap = false;
    if (!left.length) { left = pool.filter(id => id !== sh.cur || pool.length === 1); sh.wrap = !!sh.cur && pool.length > 1; }
    const ws = left.map(id => weight(S.games[id])); let r = Math.random() * ws.reduce((a, b) => a + b, 0), k = 0;
    while (k < left.length - 1 && (r -= ws[k]) > 0) k++;
    const first = !sh.cur;
    sh.cur = left[k]; sh.left = left.filter(id => id !== sh.cur);
    sh.reel = pool.length > 1 && !FX.off.matches ? reelPlan(pool, sh.cur, first) : null;
  }
  // Estrazione con attesa: i nomi scorrono sempre più piano, poi il risultato. Il piano è a tempo (istante, durata, nome): se la scheda
  // viene ridisegnata a metà la corsa riprende dal punto giusto. Alla prima estrazione parte quando la scheda è arrivata.
  function reelPlan(pool, cur, first) {
    const others = pool.filter(id => id !== cur), seq = [], total = first ? 1900 : 1050, k = first ? 1.16 : 1.22;
    let step = first ? 62 : 72, t = first ? 260 : 0, prev = null;
    while (t < total) { let id; do id = others[Math.floor(Math.random() * others.length)]; while (others.length > 1 && id === prev); prev = id; seq.push([Math.round(t), Math.round(step), S.games[id].name]); t += step; step *= k; }
    return { t0: performance.now(), seq, end: Math.round(t) };
  }
  let rollT = 0;
  SHEETS.pick = body => {
    const sh = sheet; clearTimeout(rollT); needInfo();
    $('sheet-title').textContent = 'Cosa giochiamo?';
    const pool = (sh.ids || []).filter(id => S.games[id] && S.games[id].own);
    body.append(h('p', { class: 'note num', 'data-k': 'pick-set' }, (sh.label || []).concat(pl(pool.length, 'gioco', 'giochi')).join(' · ')));
    if (!pool.length) { body.append(h('div', { class: 'empty' }, h('h3', {}, 'Nessun gioco adatto.'), h('p', {}, 'Togli un filtro, oppure apri la scheda dei giochi senza dettagli per cercarli.')), h('button', { class: 'btn ghost', onclick: closeSheet }, 'Chiudi')); return; }
    if (!sh.cur || !pool.includes(sh.cur)) draw(sh, pool); // anche quando il gioco estratto è stato tolto dai posseduti a scheda aperta
    const g = S.games[sh.cur], info = catInfo('games', g.id), gd = det(g.id, g), p = plTxt(gd), m = tmTxt(gd), n = nPlays(g), last = lastPlay(g);
    const meta = [p ? p + (p === '1' ? ' giocatore' : ' giocatori') : null, m ? m + ' min' : null, gd.age ? gd.age + '+' : null, n ? pl(n, 'partita', 'partite') + (last ? ', ultima ' + ago(last) : '') : 'mai giocato', info ? 'n. ' + info.rank + ' BGG' : null].filter(Boolean).join(' · ');
    const result = stamp => [h('p', { class: 'x-pick-n' + (stamp ? ' x-in' : ''), 'data-k': 'pick-name' }, g.name), h('p', { class: 'note num' }, meta),
      pool.length === 1 ? h('p', { class: 'note' }, 'È l\'unico adatto.') : sh.wrap ? h('p', { class: 'note' }, 'Li hai visti tutti, si ricomincia.') : null];
    const live = h('div', { class: 'x-pick', 'aria-live': 'polite' }), act = h('div', { class: 'x-pick-act' });
    const reel = sh.reel, at = () => performance.now() - reel.t0;
    const won = () => { live.classList.add('x-won'); live.style.setProperty('--fx-d', Math.round(reel.end - at()) + 'ms'); };
    if (reel && !FX.off.matches && at() < reel.end) {
      // i pulsanti restano fermi finché il gioco non è uscito: non si segna una partita a un gioco che non si è ancora visto
      act.inert = true; act.classList.add('x-hold');
      live.append(h('p', { class: 'x-pick-n', 'aria-hidden': 'true' }, '\u00a0'), h('p', { class: 'note' }, '\u00a0'));
      let i = Math.max(0, reel.seq.findIndex(s => s[0] + s[1] > at()));
      const tick = () => {
        if (!live.isConnected) return;
        if (sheet !== sh) { act.inert = false; return; } // scheda chiusa a metà estrazione: niente vibrazione a vuoto
        if (i >= reel.seq.length || at() >= reel.end) { live.replaceChildren(...result(false).filter(Boolean)); won(); act.inert = false; act.classList.remove('x-hold'); fxBuzz([14, 40, 22]); return; }
        const s = reel.seq[i++];
        live.firstChild.replaceWith(h('p', { class: 'x-pick-n x-reel', 'aria-hidden': 'true', style: '--rd:' + s[1] + 'ms' }, s[2]));
        if (reel.seq.length - i < 3) fxBuzz(4);
        rollT = setTimeout(tick, Math.max(0, s[0] + s[1] - at()));
      };
      rollT = setTimeout(tick, Math.max(0, reel.seq[i][0] - at()));
    } else { live.append(...result(false).filter(Boolean)); if (reel && !FX.off.matches && at() < reel.end + 500) won(); }
    act.append(...[
      pool.length > 1 ? h('button', { class: 'btn', 'data-k': 'pick-again', onclick: () => { draw(sh, pool); renderSheet(); } }, 'Un altro') : null,
      h('button', { class: 'btn' + (pool.length > 1 ? ' ghost' : ''), 'data-k': 'pick-play', onclick: () => { const x = { id: g.id, name: g.name, year: g.year }; closeSheet(); addPlay(x, today(), true); } }, 'Giocato oggi'),
      h('button', { class: 'btn ghost', 'data-k': 'pick-open', onclick: () => openSheet({ type: 'item', tab: 'giochi', id: g.id, name: g.name, year: g.year }) }, 'Apri la scheda')].filter(Boolean));
    body.append(live, act);
  };

  // funzioni pure di lettura, per gli altri moduli
  window.Extra = { NOTE_MAX, isDate: isD, note: noteOf, hold: holdOf, rate: rateOf, wlog: wlogOf, done: doneOf, seen: seenOf, re: reOf, plays: playsOf, playsX, nPlays, lastPlay, players: playersOf, mins: minsOf, ago, fits, weight, gameInfo: (id, doc) => det(id, doc || S.games[id] || {}), loadGameInfo: needInfo };
  render(true);
})();
