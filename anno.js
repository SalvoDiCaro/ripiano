'use strict';
/* Ripiano: "Il vostro anno". Riepilogo a schermate, in stile storie, sopra i conteggi di numeri.js (Numeri.stats e Numeri.recap: nessun conteggio doppio).
   Date che esistono davvero nei dati, e quindi si contano qui:
     serie  wlog (episodi segnati quel giorno, fino a 6 per volta; oltre 400 giorni solo il mese) e done (giorno in cui si è chiusa una stagione);
     film   seen e re (visioni con un giorno, modificabile nella scheda);
     giochi plays (partite con un giorno).
   Non hanno data, e restano fuori: episodi segnati in blocco o importati, film "senza data", partite importate (playsX), il giorno del voto.
   La durata degli episodi non è nei dati: le ore di serie sono una stima dichiarata (EPMIN minuti a episodio).
   Il palco (.an-st) vive accanto al contenuto della scheda, non dentro: i ridisegni e gli aggiornamenti dell'altro telefono non lo toccano. */
(() => { try {
  if (!window.Numeri || !window.Numeri.recap || !window.Extra) return;
  const EPMIN = 45, SOON = 3, THIN = 12; // sotto SOON niente invito, sotto THIN tono da "primi passi"
  const MESIL = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, at, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in at || {}) e.setAttribute(k, at[k]); e.append(...kids); return e; };
  const pl = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many);
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1];
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  // taglia a fine parola, se non si perde troppo
  const cut = (s, n) => { s = String(s || ''); if (s.length <= n) return s; let c = s.slice(0, n - 1); const i = c.lastIndexOf(' '); if (i > n * .55) c = c.slice(0, i); return c.replace(/[\s,;:.\-–]+$/, '') + '…'; };
  const dot = s => /[.…!?]$/.test(s) ? s : s + '.'; // niente "…." né "?." dopo un titolo
  const giorno = d => { const x = parse(d), g = x.getDate(); return ([1, 8, 11].includes(g) ? { 1: 'il 1°', 8: 'l\'8', 11: 'l\'11' }[g] : 'il ' + g) + ' ' + MESIL[x.getMonth()]; };
  const longH = m => { const t = Math.round(m / 60), g = Math.floor(t / 24), o = t % 24; return pl(g, 'giorno', 'giorni') + (o ? ' e ' + pl(o, 'ora', 'ore') : ''); };
  const mem = { get(k) { try { return JSON.parse(localStorage.getItem('ripiano.anno.' + k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('ripiano.anno.' + k, JSON.stringify(v)); } catch (e) {} } };
  const nowY = () => +today().slice(0, 4), jan = () => today().slice(5, 7) === '01';

  // ---------- dati ----------
  // episodi dell'anno per serie: stesse chiavi e stessi controlli di numeri.js, così la somma è la stessa
  function showsOf(y) {
    const p = y + '-', T = today(), days = new Map(), out = []; let coarse = false;
    for (const s of Object.values(S.shows)) {
      const w = Extra.wlog(s); let n = 0, last = '';
      for (const k in w) {
        if (!k.startsWith(p) || !(w[k] < 2000)) continue;
        if (k.length === 7 ? k > T.slice(0, 7) || !/-(0[1-9]|1[0-2])$/.test(k) : !Extra.isDate(k)) continue;
        n += w[k]; if (k > last) last = k; if (k.length === 7) coarse = true; else days.set(k, (days.get(k) || 0) + w[k]);
      }
      if (n) out.push({ s, n, last, rate: Extra.rate(s) });
    }
    out.sort((a, b) => b.n - a.n || (b.rate || 0) - (a.rate || 0) || (a.last < b.last ? 1 : -1));
    return { rows: out, days, coarse };
  }
  const gShow = s => { const c = CAT.series; if (!c || !c.rows) return 0; try { const i = Numeri.matchSeries(s); return i >= 0 && c.rows[i] ? c.rows[i].g || 0 : 0; } catch (e) { return 0; } };
  const tShow = s => ({ k: 'show:' + s.id, t: s.title, y: s.year, g: gShow(s) });
  const tFilm = v => ({ k: 'films:' + v.id, t: v.name, y: (S.films[v.id] || {}).year, g: v.g || 0 });
  const tGame = g => ({ k: 'games:' + g.id, t: g.name, y: (S.games[g.id] || {}).year, g: 0, sq: true });
  // conteggio leggero, senza cataloghi: serve all'invito
  function quick(y) {
    let n = 0; const p = y + '-', has = d => typeof d === 'string' && d.startsWith(p);
    for (const s of Object.values(S.shows)) { const w = s.wlog; if (w && typeof w === 'object') for (const k in w) if (has(k) && w[k] > 0) n += +w[k] || 0; }
    for (const f of Object.values(S.films)) if (f.own) n += (has(f.seen) ? 1 : 0) + Extra.re(f).filter(has).length;
    for (const g of Object.values(S.games)) n += Extra.plays(g).filter(has).length;
    return n;
  }
  const shelfN = () => Object.keys(S.shows).length + Object.keys(S.films).length + Object.keys(S.games).length;

  function gather(y) {
    const st = Numeri.stats(), R = Numeri.recap(st, y), sh = showsOf(y), p = y + '-', D = { y, R, st, sh, day: today() };
    D.dated = R.films + R.eps + R.plays; D.thin = D.dated < THIN; D.cur = y === nowY();
    const um = new Map(); for (const v of st.fi.views) if (v.d.startsWith(p) && !um.has(v.id)) um.set(v.id, v);
    D.films = [...um.values()].sort((a, b) => (b.rate || 0) - (a.rate || 0) || (a.d < b.d ? 1 : -1));
    const gm = new Map(); for (const x of st.ga.list) if (x.d.startsWith(p)) { const o = gm.get(x.id) || { id: x.id, name: x.name, n: 0, last: '' }; o.n++; o.last = x.d; gm.set(x.id, o); }
    D.games = [...gm.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1));
    // voto più alto fra ciò che in questo anno ha una data; il giorno del voto non è registrato
    D.votes = [...D.films.map(v => ({ r: v.rate, c: tFilm(v), w: 'film' })), ...sh.rows.map(x => ({ r: x.rate, c: tShow(x.s), w: 'tv' })), ...D.games.map(g => ({ r: Extra.rate(S.games[g.id]), c: tGame(g), w: 'game' }))].filter(x => x.r != null).sort((a, b) => b.r - a.r);
    D.tot = R.mF.map((v, i) => v + R.mE[i] + R.mP[i]); D.im = D.tot.indexOf(Math.max(...D.tot));
    // genere: dai film dell'anno, come in numeri.js; se i film non bastano, dalle serie dell'anno
    D.gen = null; const fg = R.genres && R.genres.seen;
    if (fg && fg.length && fg[0].n >= 2) { const n = D.films.filter(v => v.g > 0).length; D.gen = { rows: fg.slice(0, 4), what: 'film', n, all: n === D.films.length }; }
    else if (sh.rows.length > 1 && CAT.series && CAT.series.rows) {
      const c = GENRES.map((name, i) => ({ name, n: 0, i })); let k = 0;
      for (const x of sh.rows) { const g = gShow(x.s); if (g) k++; for (const o of c) if (g & (1 << o.i)) o.n++; }
      const r = c.filter(x => x.n).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'it')); if (r.length && r[0].n >= 2) D.gen = { rows: r.slice(0, 4), what: 'serie', n: k };
    }
    const mix = [], q = [sh.rows.map(x => tShow(x.s)), D.films.map(tFilm), D.games.map(tGame)];
    for (let i = 0; i < 6 && mix.length < 6; i++) for (const a of q) if (a[i] && mix.length < 6) mix.push(a[i]);
    // senza date non ci sono titoli "dell'anno": si mostra qualcosa di quello che c'è sul ripiano
    if (!mix.length) { for (const s of Object.values(S.shows).slice(0, 2)) mix.push(tShow(s)); for (const f of Object.values(S.films).filter(f => f.own).slice(0, 2)) mix.push(tFilm({ id: f.id, name: f.name })); for (const g of Object.values(S.games).filter(g => g.own).slice(0, 2)) mix.push(tGame(g)); }
    D.mix = mix; return D;
  }

  // ---------- mattoni ----------
  // numero a rulli: ogni cifra scorre fino al suo posto; il lettore di schermo legge il valore intero
  function roll(text, cls) {
    const el = h('span', { class: 'an-roll num ' + (cls || '') }), box = h('span', { 'aria-hidden': 'true' }); let k = 0;
    for (const ch of String(text)) {
      if (!/\d/.test(ch)) { box.append(h('span', { class: 'an-sep' }, ch)); continue; }
      const d = +ch, seq = []; for (let i = 0; i <= 10 + d; i++) seq.push(i % 10);
      box.append(h('span', { class: 'an-dg' }, h('span', { class: 'an-strip', style: '--n:' + (seq.length - 1) + ';--j:' + k++ }, seq.map(x => h('i', {}, x)))));
    }
    el.append(box, h('span', { class: 'an-sr' }, String(text))); return el;
  }
  function cov(c, k, i, cls) {
    let el = null; try { el = window.Scopri && Scopri.cover ? Scopri.cover(c.t, c.y, c.g || 0, true, c.k) : null; } catch (e) {}
    return h('div', { class: 'an-cov' + (c.sq ? ' sq' : '') + (cls ? ' ' + cls : ''), style: '--k:' + k + ';--i:' + i, 'aria-hidden': 'true' }, el || h('div', { class: 'an-noc' }, cut(c.t, 40)));
  }
  const kick = t => h('p', { class: 'an-k' }, t), sub = (...t) => h('p', { class: 'an-s' }, t), big = (v, u) => h('p', { class: 'an-b' + (String(v).length > 3 ? ' long' : '') + (/,/.test(v) ? ' cm' : '') }, roll(v), u ? h('span', { class: 'an-u' }, u) : null);
  const word = (t, sm) => { const w = Math.max(...t.split(/[\s-]+/).map(x => x.length)); return h('p', { class: 'an-w' + (t.length > 34 || w > 17 ? ' xs' : sm || t.length > 16 || w > 12 ? ' sm' : '') }, t); };
  const B = t => h('strong', {}, t), tag = t => h('b', { class: 'an-tag' }, t);
  // --s: larghezza della fila in unità di altezza (copertine 2:3 o quadrate, meno le sovrapposizioni): così la fila entra sempre nello schermo
  const row = (...k) => { k = k.flat().filter(Boolean); let s = 0; k.forEach((e, i) => { const v = parseFloat(e.style.getPropertyValue('--k')); if (v) s += e.classList.contains('sq') ? v * .8 : v * .667; if (i && v) s -= e.className.includes('side') ? .1 : .24; if (e.classList.contains('an-die')) s += .24; }); return h('div', { class: 'an-row', style: '--s:' + Math.max(1.2, s).toFixed(3) }, k); };
  const back = cs => h('div', { class: 'an-back', 'aria-hidden': 'true' }, cs.slice(0, 4).map((c, i) => cov(c, 1, i)));

  // ---------- schermate ----------
  function build(y) {
    const D = gather(y), { R, st, sh } = D, out = [], add = (k, w, o) => out.push(Object.assign({ k, w, ms: 6500 }, o));
    add('intro', 'mix', { ms: 5000, say: 'Il vostro ' + y,
      txt: () => [h('p', { class: 'an-w' }, 'Il vostro'), h('p', { class: 'an-y' }, roll(y)), sub(!D.dated ? 'Quest\'anno non ha ancora pagine con una data. Il ripiano però c\'è già.' : D.thin ? 'Poche pagine, per ora. Ma sono le vostre.' : 'Serie, film e giochi: riguardiamoli insieme.')],
      items: () => row(D.mix.slice(0, 4).map((c, i) => cov(c, [.8, 1, .72, .9][i], i))), back: D.mix.slice(1),
      foot: D.cur ? 'Fino a oggi, ' + parse(D.day).getDate() + ' ' + MESIL[parse(D.day).getMonth()] + '.' : 'Dal 1° gennaio al 31 dicembre.' });

    if (R.eps) {
      const top = [...sh.days].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0], n = Math.min(84, R.eps);
      add('episodi', 'tv', { say: 'Episodi visti: ' + num(R.eps),
        txt: () => [kick(R.eps === 1 ? 'Episodio visto' : 'Episodi visti'), big(num(R.eps)),
          sub('Di ', B(pl(sh.rows.length, 'serie', 'serie')), !sh.coarse && sh.days.size > 1 ? [', in ', B(pl(sh.days.size, 'giorno', 'giorni')), ' diversi'] : '', '.'),
          top && top[1] >= 3 && sh.days.size > 1 ? sub('Il giorno più intenso è stato ' + giorno(top[0]) + ', con ' + pl(top[1], 'episodio', 'episodi') + '.') : null],
        items: () => { const c = n < 6 ? n : Math.max(5, Math.min(12, Math.ceil(Math.sqrt(n * 1.1)))); return h('div', { class: 'an-row an-tiles', 'aria-hidden': 'true', style: '--c:' + c + ';--r:' + Math.ceil(n / c) }, h('div', {}, Array.from({ length: n }, (_, i) => h('i', { style: '--i:' + i })))); },
        foot: 'Gli episodi segnati giorno per giorno. Quelli segnati in blocco non hanno una data.' });
    }

    const est = Math.round(R.eps * EPMIN / 60);
    if (R.mins || est) {
      const film = R.mins > 0, hrs = Math.round(R.mins / 60), v = !film ? est : R.mins < 60 ? R.mins : hrs, u = film && R.mins < 60 ? (v === 1 ? 'minuto' : 'minuti') : v === 1 ? 'ora' : 'ore', part = R.minsN < R.films;
      add('ore', film ? 'film' : 'tv', { say: (film ? 'Tempo passato con i film: ' : 'Tempo passato con le serie, stima: circa ') + v + ' ' + u,
        txt: () => [kick(film ? 'Davanti ai film' : ['Davanti alle serie ', tag('Stima')]), big(num(v), u),
          (film ? R.mins : est * 60) >= 1440 ? sub((film ? 'Cioè ' : 'Cioè circa ') + longH(film ? R.mins : est * 60) + ' di fila.') : null,
          film && est ? sub(tag('Stima'), ' E circa ', B(pl(est, 'ora', 'ore')), ' di serie, contando ' + EPMIN + ' minuti a episodio.') : null],
        items: () => row(clock(film ? R.mins : est * 60)),
        foot: film ? (part ? 'Durate dal catalogo, note per ' + pl(R.minsN, 'visione', 'visioni') + ' su ' + num(R.films) + ': il totale vero è più alto.' : 'Durate dei film dal catalogo.') : 'La durata degli episodi non è registrata: ne contiamo ' + EPMIN + ' minuti ciascuno.' });
    }

    if (sh.rows.length && sh.rows[0].n >= 2) {
      const a = sh.rows[0], same = sh.rows.filter(x => x.n === a.n).slice(1), next = sh.rows.slice(1 + same.length, 3), dd = Extra.done(a.s), dn = Object.keys(dd).filter(k => dd[k].startsWith(y + '-')).map(Number).sort((x, z) => x - z);
      add('serie', 'tv', { say: 'La serie dell\'anno: ' + a.s.title,
        txt: () => [kick(sh.rows.length > 1 ? 'La serie dell\'anno' : 'La serie che vi ha fatto compagnia'), word(cut(a.s.title, 70)),
          sub(B(pl(a.n, 'episodio', 'episodi')), ' nel ' + y + (dn.length ? ', con ' + (dn.length === 1 ? 'la stagione ' + dn[0] + ' finita' : 'le stagioni ' + list(dn) + ' finite') : '') + '.'),
          same.length ? sub(dot('A pari merito con ' + cut(same[0].s.title, 40) + (same.length > 1 ? same.length === 2 ? ' e un\'altra serie' : ' e altre ' + (same.length - 1) + ' serie' : ''))) : next.length ? sub('Poi ' + list(next.map(x => cut(x.s.title, 34) + ' (' + num(x.n) + ')')) + '.') : null],
        items: () => row(sh.rows[1] ? cov(tShow(sh.rows[1].s), .66, 1, 'sideL') : null, cov(tShow(a.s), 1, 0, 'hero'), sh.rows[2] ? cov(tShow(sh.rows[2].s), .58, 2, 'sideR') : null), back: [tShow(a.s)],
        foot: 'Per episodi segnati nel ' + y + '.' });
    }

    if (R.films) {
      const cnt = new Map(); for (const v of st.fi.views) if (v.d.startsWith(y + '-')) cnt.set(v.id, (cnt.get(v.id) || 0) + 1);
      const rep = [...cnt.values()].filter(n => n > 1), solo = R.titles === 1, cs = D.films.map(tFilm);
      add('film', 'film', { say: 'Film visti: ' + R.films,
        txt: () => [kick(R.films === 1 ? 'Film visto' : 'Film visti'), big(num(R.films)),
          rep.length && !solo ? sub(B(pl(R.titles, 'titolo', 'titoli')), rep.length === 1 ? ', uno visto ' + rep[0] + ' volte.' : ', ' + rep.length + ' visti più di una volta.') : null,
          solo ? sub(R.films > 1 ? 'Sempre lo stesso: ' : '', B(cut(R.first.name, 46)), R.films > 1 ? /…$/.test(cut(R.first.name, 46)) ? '' : '.' : ', ' + giorno(R.first.d) + '.')
            : sub('Il primo: ', B(dot(cut(R.first.name, 40))), ' L\'ultimo: ', B(cut(R.last.name, 40)), ', ' + giorno(R.last.d) + '.')],
        items: () => row(cs.slice(0, 4).map((c, i) => cov(c, cs.length === 1 ? 1 : [1, .8, .9, .72][i], i))), back: cs.slice(cs.length > 4 ? 4 : 0),
        foot: 'Le visioni con un giorno nel diario.' });
    }

    if (D.votes.length) {
      const a = D.votes[0], same = D.votes.filter(x => x.r === a.r).length - 1;
      add('voto', a.w, { say: 'Il voto più alto: ' + dec(a.r) + ', ' + a.c.t,
        txt: () => [kick('Il voto più alto'), big(dec(a.r)), word(cut(a.c.t, 60), true), same ? sub('E ' + (same === 1 ? 'un altro titolo' : 'altri ' + same + ' titoli') + ' con lo stesso voto.') : null],
        items: () => row(h('div', { class: 'an-seal', 'aria-hidden': 'true' }, dec(a.r)), D.votes[1] ? cov(D.votes[1].c, .62, 1, 'sideL') : null, cov(a.c, 1, 0, 'hero'), D.votes[2] ? cov(D.votes[2].c, .56, 2, 'sideR') : null), back: [a.c],
        foot: 'Tra ciò che avete visto e giocato nel ' + y + ', con il voto di oggi.' });
    }

    if (R.plays) {
      const g = D.games[0], tie = D.games[1] && D.games[1].n === g.n, nw = R.newGames.length;
      add('giochi', 'game', { say: 'Partite giocate: ' + R.plays,
        txt: () => [kick(R.plays === 1 ? 'Partita giocata' : 'Partite giocate'), big(num(R.plays)),
          D.games.length === 1 ? sub('Sempre a ', B(dot(cut(g.name, 50)))) : sub('A ', B(pl(R.games, 'gioco', 'giochi')), '.', tie ? null : [' Il più giocato: ', B(cut(g.name, 44)), ', ' + pl(g.n, 'volta', 'volte') + '.']),
          nw ? sub(nw === 1 ? dot('La prima volta a ' + cut(R.newGames[0], 44)) : num(nw) + ' giocati per la prima volta.') : null],
        items: () => row(D.games.slice(0, 3).map((x, i) => cov(tGame(x), [.9, .66, .54][i], i)), die()), back: D.games.map(tGame),
        foot: 'Le partite registrate con un giorno.' });
    }

    if (D.dated >= 5) {
      const act = D.tot.filter(Boolean).length, m = D.im, max = D.tot[m], tie = D.tot.filter(v => v === max).length > 1;
      add('mese', 'mix', { say: 'Il mese più intenso: ' + MESIL[m],
        txt: () => [kick(act > 1 ? 'Il mese più intenso' : 'Tutto in un mese'), word(cap(MESIL[m])),
          sub(list([R.mE[m] ? pl(R.mE[m], 'episodio', 'episodi') : '', R.mF[m] ? pl(R.mF[m], 'film', 'film') : '', R.mP[m] ? pl(R.mP[m], 'partita', 'partite') : ''].filter(Boolean)) + '.'),
          tie ? sub('A pari merito con ' + list(MESIL.filter((_, i) => i !== m && D.tot[i] === max)) + '.') : null],
        items: () => h('div', { class: 'an-row an-books', role: 'img', 'aria-label': D.tot.map((v, i) => v ? MESIL[i] + ' ' + v : '').filter(Boolean).join(', ') }, D.tot.map((v, i) => h('div', { class: 'an-book' + (i === m ? ' max' : '') + (v ? '' : ' no'), style: '--v:' + (v ? .16 + .84 * v / max : .05).toFixed(3) + ';--i:' + i }, h('i'), v ? h('b', { class: 'num' }, v > 999 ? '' : v) : null, h('span', {}, MESI[i].charAt(0).toUpperCase())))),
        foot: 'Episodi, film e partite con una data, mese per mese.' });
    }

    if (D.gen) {
      const g = D.gen.rows, max = g[0].n, tie = g[1] && g[1].n === max;
      add('genere', D.gen.what === 'film' ? 'film' : 'tv', { say: 'Il genere preferito: ' + g[0].name,
        txt: () => [kick('Il genere preferito'), word(g[0].name), sub(B(D.gen.what === 'film' ? pl(max, 'film', 'film') : pl(max, 'serie', 'serie')), ' su ' + num(D.gen.n) + '.' + (tie ? ' A pari merito con ' + g[1].name.toLowerCase() + '.' : ''))],
        items: () => h('div', { class: 'an-row an-pile', role: 'img', 'aria-label': g.map(x => x.name + ' ' + x.n).join(', ') }, g.slice().reverse().map((x, i) => h('div', { class: 'an-lie' + (x === g[0] ? ' max' : ''), style: '--v:' + (.5 + .5 * x.n / max).toFixed(3) + ';--i:' + (g.length - 1 - i) }, h('span', {}, x.name), h('b', { class: 'num' }, x.n)))),
        foot: D.gen.what === 'film' ? 'Dai generi dei film visti nel ' + y + ': un film ne può avere più di uno.' + (D.gen.all ? '' : ' Solo quelli nel catalogo.') : 'Dai generi delle serie seguite nel ' + y + ', quelle riconosciute nel catalogo.' });
    }

    // con pochi dati datati, cosa c'è sul ripiano in tutto: vale solo per oggi, quindi solo per l'anno proposto
    const all = [[st.se.seen, st.se.seen === 1 ? 'episodio visto' : 'episodi visti', 'tv'], [st.fi.n, st.fi.n === 1 ? 'film visto' : 'film visti', 'film'], [st.ga.own, st.ga.own === 1 ? 'gioco' : 'giochi', 'game']].filter(x => x[0]);
    if (D.thin && y === (jan() ? nowY() - 1 : nowY()) && all.length)
      add('ripiano', 'mix', { say: 'Il ripiano in tutto',
        txt: () => [kick('E prima di Ripiano?'), word('C\'era già molto'), sub('Tutto quello che avete segnato finora, anche visto o giocato chissà quando.')],
        items: () => h('div', { class: 'an-row an-tot' }, all.map(([n, l, w], i) => h('div', { class: 'an-box w-' + w, style: '--i:' + i + ';--v:' + [1, .84, .7][i] }, h('strong', { class: 'num' }, num(n)), h('span', {}, l)))),
        foot: 'In tutto, fino a oggi: non solo nel ' + y + '.' });

    D.sum = [R.eps ? [R.eps, 'episodio', 'episodi', 'tv'] : null, R.films ? [R.films, 'film', 'film', 'film'] : null, R.plays ? [R.plays, 'partita', 'partite', 'game'] : null].filter(Boolean);
    add('finale', 'mix', { ms: Infinity, say: 'Fine del vostro ' + y,
      txt: () => [kick('In breve'), word(!D.dated ? 'La prima pagina è vostra' : D.thin ? 'È solo l\'inizio' : 'Che bell\'anno'),
        D.sum.length ? h('p', { class: 'an-sum num' }, D.sum.map(([n, a, b, w]) => h('span', { class: 'w-' + w }, h('strong', {}, num(n)), ' ' + (n === 1 ? a : b)))) : null,
        D.thin ? sub('Il ripiano si riempie un episodio, un film, una partita alla volta.') : null,
        h('div', { class: 'an-act' }, h('button', { class: 'btn an-share', type: 'button', onclick: e => { if (ripe(e)) share(e); } }, 'Condividi immagine'), h('button', { class: 'btn ghost', type: 'button', onclick: e => { if (ripe(e)) { show(0, -1); A.born = performance.now(); } } }, 'Rivedi'))],
      items: () => row(D.mix[0] ? cov(D.mix[0], .7, 1, 'sideL') : null, h('div', { class: 'an-frame', 'aria-hidden': 'true' }), D.mix[1] ? cov(D.mix[1], .64, 2, 'sideR') : null), foot: D.dated ? 'Conta solo ciò che ha una data in Ripiano.' : '' });
    D.deck = out; return D;
  }
  // chi tocca in fretta per andare avanti non deve premere i pulsanti del finale appena comparsi sotto il dito
  const ripe = e => !!A && (!e.detail || performance.now() - A.shown > 450);
  function clock(mins) {
    const g = sv('svg', { viewBox: '0 0 200 214', class: 'an-clock', 'aria-hidden': 'true' });
    g.append(sv('path', { d: 'M52 184 L38 212 M148 184 L162 212', class: 'leg' }), sv('circle', { cx: 100, cy: 104, r: 92, class: 'face' }));
    for (let i = 0; i < 12; i++) g.append(sv('line', { x1: 100, y1: 22, x2: 100, y2: i % 3 ? 29 : 37, transform: 'rotate(' + i * 30 + ' 100 104)', class: 'tick' }));
    g.append(sv('line', { x1: 100, y1: 104, x2: 100, y2: 62, class: 'hh', style: '--a:' + (360 + (mins / 2) % 360) + 'deg' }), sv('line', { x1: 100, y1: 104, x2: 100, y2: 38, class: 'mm', style: '--a:' + (1440 + (mins % 60) * 6) + 'deg' }), sv('circle', { cx: 100, cy: 104, r: 6, class: 'pin' }));
    return g;
  }
  const die = () => h('div', { class: 'an-die', 'aria-hidden': 'true' }, [1, 3, 5, 7, 9].map(n => h('i', { class: 'p' + n })));

  // ---------- sfondi: funzioni del solo tempo della schermata, così la pausa li ferma ----------
  function scene(g, w, H, t, kind, c) {
    g.clearRect(0, 0, w, H); const s = t / 1000;
    if (kind === 'tv') { // onde di segnale
      g.fillStyle = c.fg;
      for (let k = 0; k < 5; k++) { const y0 = H * (.16 + k * .17); g.globalAlpha = .045 + k * .012; g.beginPath(); g.moveTo(0, y0);
        for (let x = 0; x <= w; x += 14) g.lineTo(x, y0 + Math.sin(x / w * 5 + s * (.55 + k * .13) + k * 1.7) * H * .045);
        for (let x = w; x >= -14; x -= 14) g.lineTo(x, y0 + H * .075 + Math.sin(x / w * 4 + s * (.4 + k * .1) + k) * H * .05); g.closePath(); g.fill(); }
    } else if (kind === 'film') { // fascio del proiettore e pulviscolo
      const px = w * 1.04, py = H * .05, sw = Math.sin(s * .5) * .05, L = Math.hypot(w, H) * 1.1, a0 = 2.02 + sw, a1 = 2.78 + sw * .6, gr = g.createRadialGradient(px, py, 0, px, py, L);
      gr.addColorStop(0, c.fg); gr.addColorStop(1, 'rgba(127,127,127,0)'); g.fillStyle = gr; g.globalAlpha = .17 + .012 * Math.sin(s * 9);
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a0) * L, py + Math.sin(a0) * L); g.lineTo(px + Math.cos(a1) * L, py + Math.sin(a1) * L); g.closePath(); g.fill();
      g.fillStyle = c.fg;
      for (let i = 0; i < 46; i++) { const f = (i * .618034) % 1, r = L * ((((i * .377) % 1) + s * .012 * (1 + f)) % 1), a = a0 + (a1 - a0) * (f * .9 + .05 + .03 * Math.sin(s * .7 + i)); g.globalAlpha = .2 + .2 * Math.sin(s * 1.6 + i * 2.1); g.beginPath(); g.arc(px + Math.cos(a) * r, py + Math.sin(a) * r, 1 + f * 1.8, 0, 6.29); g.fill(); }
    } else if (kind === 'game') { // tabellone esagonale attraversato da un'onda
      const r = Math.max(26, Math.min(w, H) / 11), dx = r * 1.732, dy = r * 1.5; g.fillStyle = c.fg;
      for (let j = -1, y = 0; y < H + r; j++, y = j * dy) for (let x = (j & 1 ? dx / 2 : 0) - dx; x < w + dx; x += dx) {
        const d = Math.hypot(x - w * .85, y - H * .12) / (r * 3.2), v = Math.max(0, Math.sin(d - s * 1.5)); g.globalAlpha = .035 + .1 * v * v; const q = r * (.84 + .08 * v);
        g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * 1.0472 + .5236; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); }
    } else { // tre nastri, uno per sezione
      const grow = Math.min(1, s / 1.1), e = 1 - Math.pow(1 - grow, 3), th = H * .075; g.lineWidth = th; g.lineCap = 'round';
      [c.tv, c.film, c.game].forEach((col, k) => { g.strokeStyle = col; g.globalAlpha = .2; g.beginPath(); const y0 = H * (.34 + k * .12);
        for (let x = -th; x <= (w + th * 2) * e; x += 12) { const y = y0 + Math.sin(x / w * 3.1 + k * .5 + s * .35) * H * .075 - x / w * H * .13; x === -th ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); });
    }
    g.globalAlpha = 1;
  }
  function rain(g, w, H, t, c) { // coriandoli del finale: due ondate, poi il palco torna pulito
    const cols = [c.tv, c.film, c.game, c.warn, c.ok], s = t / 1000; g.clearRect(0, 0, w, H); let alive = false;
    for (let i = 0; i < 150; i++) {
      const f = (i * .618034) % 1, f2 = (i * .7548) % 1, u = s - (i % 2 ? .25 : 1.1) - f2 * .7; if (u < 0) { alive = true; continue; } if (u > 4.6) continue; alive = true;
      const L = i % 2 === 0, ang = (L ? -1.12 : -2.02) + (f - .5) * .8, v = H * (.75 + f2 * .75), dr = (1 - Math.exp(-1.7 * u)) / 1.7;
      const x = (L ? -.02 : 1.02) * w + Math.cos(ang) * v * .8 * dr + Math.sin(u * 3 + i) * 9, y = H * .72 + Math.sin(ang) * v * 1.25 * dr + H * .1 * u * u * (.75 + f * .5); if (y > H + 20) continue;
      g.save(); g.globalAlpha = Math.min(1, (4.6 - u) / .8); g.translate(x, y); g.rotate(i + u * (3 + f * 5) * (L ? 1 : -1)); g.scale(1, .25 + .75 * Math.abs(Math.cos(u * (5 + f * 4)))); g.fillStyle = cols[i % 5]; const z = 5 + f2 * 6; g.fillRect(-z / 2, -z * .35, z, z * .7); g.restore();
    }
    return alive;
  }

  // ---------- palco ----------
  let A = null, gone = 0, goneAt = -1e9; // A: { y, D, i, t, el, cur, from, ... }
  const box = $('sheet'), sbody = $('sheet-body');
  const still = () => FX.off.matches;
  function size(cv) { const dpr = Math.min(devicePixelRatio || 1, 1.5), w = A.el.clientWidth, H = A.el.clientHeight, W = Math.round(w * dpr), HH = Math.round(H * dpr); if (cv.width !== W || cv.height !== HH) { cv.width = W; cv.height = HH; cv.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0); } return [cv.getContext('2d'), w, H]; }
  function colors(el) { const r = getComputedStyle(A.el), v = n => r.getPropertyValue(n).trim() || '#888'; return { fg: getComputedStyle(el.querySelector('.an-cv')).color, tv: v('--tv'), film: v('--film'), game: v('--game'), warn: v('--warn'), ok: v('--ok') }; }
  function bars() {
    const b = A.el.querySelector('.an-bars'), n = A.D.deck.length;
    if (b.childElementCount !== n) b.replaceChildren(...A.D.deck.map(() => h('span', {}, h('i'))));
    [...b.children].forEach((x, i) => { x.firstChild.style.transform = 'scaleX(' + (i < A.i ? 1 : i > A.i ? 0 : still() || A.D.deck[i].ms === Infinity ? 1 : Math.min(1, A.t / A.D.deck[i].ms)) + ')'; });
  }
  // il testo deve sempre stare sopra il ripiano e lasciare posto agli oggetti: titoli lunghi, schermi piccoli, caratteri di sistema grandi
  function fitText(s) {
    const tx = s.querySelector('.an-txt'), it = s.querySelector('.an-it'), ft = s.querySelector('.an-foot'), side = getComputedStyle(s).flexDirection === 'row';
    const cs = getComputedStyle(s), room = s.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), max = side ? room - 6 : room - 14 - Math.min(150, room * .3);
    let z = 1; s.style.setProperty('--z', 1); for (const e of tx.children) e.hidden = false;
    // offsetHeight e non scrollHeight: i rulli delle cifre in movimento sporgono sotto e non vanno contati
    const over = () => tx.offsetHeight > max || tx.scrollWidth > tx.clientWidth + 1;
    while (z > .6 && over()) s.style.setProperty('--z', (z -= .05).toFixed(2));
    // ultima risorsa: via le frasi di contorno, dall'ultima
    const ex = [...tx.querySelectorAll(':scope > .an-s')]; while (ex.length > 1 && tx.offsetHeight > max + (side ? 0 : 60)) ex.pop().hidden = true;
    // costole dei generi e numeri sopra i mesi: si stringono, o resta solo quello che conta
    const wide = q => [...it.querySelectorAll(q)].some(e => e.scrollWidth > e.clientWidth + 1); let q = 1; it.style.setProperty('--zi', 1); while (q > .6 && wide('.an-lie, .an-box span')) it.style.setProperty('--zi', (q -= .06).toFixed(2));
    const bk = it.querySelector('.an-books'); if (bk) { bk.classList.remove('few'); bk.classList.toggle('few', wide('.an-book b')); }
    let f = 1; ft.style.setProperty('--z', 1); while (f > .6 && ft.scrollHeight > ft.clientHeight + 1) ft.style.setProperty('--z', (f -= .05).toFixed(2));
  }
  // quiet: stessa schermata con dati nuovi (altro telefono, mezzanotte, catalogo), senza ripetere ingressi e coriandoli
  function show(i, dir, quiet) {
    if (!A || !A.D) return;
    i = Math.max(0, Math.min(A.D.deck.length - 1, i)); const d = A.D.deck[i], old = A.cur;
    A.i = i; if (!quiet) { A.t = 0; A.shown = performance.now(); A.t0 = A.stop ? 2600 : 0; } A.key = d.k;
    const cv = h('canvas', { class: 'an-cv', 'aria-hidden': 'true' }), s = h('section', { class: 'an-sl w-' + d.w + ' k-' + d.k + (quiet ? ' quiet' : old ? ' in' : ' first'), style: '--dir:' + (dir < 0 ? -1 : 1) + ';--ms:' + (d.ms === Infinity ? 9000 : d.ms) + 'ms' },
      cv, d.back && d.back.length ? back(d.back) : null, h('div', { class: 'an-txt' }, d.txt()), h('div', { class: 'an-it' }, d.items()), h('p', { class: 'an-foot' }, d.foot || ''));
    for (const [k, e] of [...s.querySelector('.an-txt').children].entries()) e.style.setProperty('--i', k);
    if (old) { old.style.setProperty('--dir', dir < 0 ? -1 : 1); old.classList.remove('in', 'first'); old.classList.add('out'); old.inert = true; old.setAttribute('aria-hidden', 'true'); if (still() || quiet) old.remove(); else setTimeout(() => old.remove(), 460); }
    // un tocco molto veloce non deve accumulare schermate in uscita
    A.el.querySelectorAll('.an-sl.out').forEach(x => { if (x !== old) x.remove(); });
    A.el.querySelector('.an-stage').append(s); A.cur = s; A.cv = cv; fitText(s); A.col = colors(s);
    A.el.dataset.w = d.w; if (!quiet) A.el.querySelector('.an-live').textContent = d.say;
    if (d.k === 'finale') {
      A.rain = still() || quiet || A.stop ? null : h('canvas', { class: 'an-cv an-rain', 'aria-hidden': 'true' }); if (A.rain) s.append(A.rain);
      if (!quiet) fxBuzz([12, 60, 24]); const u = due(); if (u.y === A.y) { mem.set('visto', { y: A.y, m: u.ph }); invite(); }
      const me = A; setTimeout(() => { if (A === me && A.key === 'finale') picture().then(p => { if (A === me && A.cur === s && p) { const f = s.querySelector('.an-frame'), c = h('canvas', { width: 360, height: 640 }); c.getContext('2d').drawImage(p.cv, 0, 0, 360, 640); f.replaceChildren(c); f.classList.add('on'); } }).catch(() => {}); }, still() || quiet ? 0 : 500);
    } else A.rain = null;
    pauseUi(); bars(); if (still() || paused() || quiet) paintNow();
  }
  function paintNow() { const d = A.D.deck[A.i], [g, w, H] = size(A.cv); scene(g, w, H, still() ? 2600 : calm(d) + (A.t0 || 0), d.w, A.col); }
  // nel finale lo sfondo rallenta fino a fermarsi: una schermata lasciata aperta non consuma batteria
  const REST = 14000, calm = d => d.ms !== Infinity ? A.t : A.t < REST ? A.t - A.t * A.t / (2 * REST) : REST / 2;
  function step(dir) {
    if (!A || !A.D) return;
    if (dir > 0 && A.i >= A.D.deck.length - 1) return;
    if (dir < 0 && A.i === 0) { show(0, -1); return; }
    show(A.i + dir, dir);
  }
  const paused = () => A.hold || A.stop;
  function pauseUi() {
    run(); A.el.classList.toggle('an-pause', !!paused()); A.el.classList.toggle('an-held', !!A.hold);
    const b = A.el.querySelector('.an-pp'), end = still() || (A.D && A.D.deck[A.i].ms === Infinity); b.hidden = end;
    b.setAttribute('aria-label', A.stop ? 'Riprendi' : 'Metti in pausa'); b.firstChild.firstChild.setAttribute('d', A.stop ? 'M8 5.5v13l11-6.5z' : 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z');
  }
  // i fotogrammi si chiedono solo quando qualcosa si muove: fermi in pausa, in secondo piano, con movimento ridotto e a finale assestato
  const moves = () => !paused() && !still() && !document.hidden && !(A.D && A.D.deck[A.i].ms === Infinity && A.t > REST && !A.rain);
  function run() { if (A && !A.raf && moves()) { A.last = performance.now(); A.raf = requestAnimationFrame(loop); } }
  function loop(now) {
    if (!A) return; A.raf = 0; if (!moves()) return; A.raf = requestAnimationFrame(loop);
    const dt = Math.min(60, Math.max(0, now - A.last)); A.last = now; if (!A.D) return;
    // la prima schermata aspetta che la scheda sia salita
    if (now < A.wait) return;
    A.t += dt; const d = A.D.deck[A.i];
    if (A.t >= d.ms) { step(1); return; }
    A.el.querySelector('.an-bars').children[A.i].firstChild.style.transform = 'scaleX(' + (d.ms === Infinity ? 1 : A.t / d.ms) + ')';
    if ((A.odd = !A.odd)) paintNow(); // 30 fotogrammi al secondo bastano allo sfondo
    if (A.rain) { const [g, w, H] = size(A.rain); if (!rain(g, w, H, A.t, A.col)) { A.rain.remove(); A.rain = null; } }
  }
  function leave() {
    if (!A) return;
    if (A.from) { leftAt = performance.now(); openSheet({ type: 'numeri', tab: 'anno', year: A.from, anim: false }); } else closeSheet();
  }
  function rebuild() {
    if (!A) return;
    const D = build(A.y), i = D.deck.findIndex(x => x.k === A.key), was = A.D; A.D = D;
    if (!was || was.st !== D.st) A.pic = A.ready = null;
    if (!A.cur) { show(0, 1); return; }
    if (i < 0) { show(Math.min(A.i, D.deck.length - 1), 1); return; }
    // la schermata in vista si rifà solo se dice cose diverse da prima
    const d = D.deck[i], now = h('div', {}, d.txt()).textContent + (d.foot || ''), old = A.cur.querySelector('.an-txt').textContent + A.cur.querySelector('.an-foot').textContent;
    A.i = i; if (now !== old || (A.key === 'finale' && !A.pic)) show(i, 1, true); else bars();
  }
  // dati cambiati a riepilogo aperto (altro telefono, mezzanotte): Numeri.stats cambia oggetto solo se è cambiato qualcosa
  let freshT = 0;
  function fresh() { clearTimeout(freshT); freshT = setTimeout(() => { if (A && A.D) try { if (Numeri.stats() !== A.D.st) onCat(); } catch (e) { console.error(e); } }, 150); }
  // funzione stabile: loadCat la registra una volta sola. Il catalogo delle serie (pesante) si chiede solo se il genere non viene dai film.
  function onCat() {
    if (!A) return; rebuild();
    if (!A.D.gen && A.D.sh.rows.length > 1 && !(CAT.series && (CAT.series.rows || CAT.series.err))) loadCat('series', onCat);
  }
  function mount(y, from) {
    const pp = sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, sv('path', { fill: 'currentColor' }));
    const ic = d => sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, sv('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round' }));
    const el = h('div', { class: 'an-st', 'data-w': 'mix' }, h('div', { class: 'an-stage' }), h('div', { class: 'an-board', 'aria-hidden': 'true' }),
      h('div', { class: 'an-top' }, h('div', { class: 'an-bars', 'aria-hidden': 'true' }), h('div', { class: 'an-hd' }, h('span', { class: 'an-nm' }, 'Il vostro ' + y + (y === nowY() && +today().slice(5, 7) < 12 ? ' finora' : '')),
        h('button', { class: 'an-ib an-go', type: 'button', 'aria-label': 'Schermata precedente', onclick: () => step(-1) }, ic('M14.5 5.5 8 12l6.5 6.5')), h('button', { class: 'an-ib an-go', type: 'button', 'aria-label': 'Schermata successiva', onclick: () => step(1) }, ic('M9.5 5.5 16 12l-6.5 6.5')),
        h('button', { class: 'an-ib an-pp', type: 'button', onclick: () => { A.stop = !A.stop; pauseUi(); } }, pp), h('button', { class: 'an-ib an-x', type: 'button', 'aria-label': 'Chiudi il riepilogo', onclick: leave }, ic('M6 6l12 12M18 6 6 18')))),
      h('div', { class: 'an-live an-sr', 'aria-live': 'polite' }));
    A = { y, from, el, i: 0, t: 0, D: null, cur: null, last: performance.now(), wait: performance.now() + 380, born: performance.now() };
    box.append(el); box.classList.add('an-on'); gestures(el); pauseUi();
    const me = A;
    // un fotogramma per far partire la scheda, poi i conti
    requestAnimationFrame(() => setTimeout(() => {
      if (A !== me) return;
      try { rebuild(); } catch (e) { console.error(e); toast('Il riepilogo non si apre. Riprova tra poco.'); leave(); return; }
      if (Object.keys(S.films).length && !(CAT.films && CAT.films.rows)) loadCat('films', onCat); else onCatLater();
    }, 0));
    run();
  }
  function onCatLater() { const me = A; setTimeout(() => { if (A === me && !A.D.gen && A.D.sh.rows.length > 1 && !(CAT.series && CAT.series.rows)) loadCat('series', onCat); }, 1200); }
  function unmount() { if (!A) return; const a = A; A = null; if (!sheet) { gone = a.from; goneAt = performance.now(); } cancelAnimationFrame(a.raf); a.el.remove(); box.classList.remove('an-on'); }
  function gestures(el) {
    let p = null; const free = e => !e.target.closest('button, a');
    el.addEventListener('pointerdown', e => {
      if (!A || !free(e) || e.button > 0) return;
      // un dito perso dal sistema (menù, Centro di Controllo) non deve bloccare i tocchi dopo; un secondo dito vero annulla il gesto
      if (p) { if (e.isPrimary) drop(); else { p.multi = true; return; } }
      p = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }; try { el.setPointerCapture(e.pointerId); } catch (x) {}
      p.h = setTimeout(() => { if (A && p && !p.multi) { A.hold = true; pauseUi(); } }, 220);
    });
    const drop = () => { if (p) clearTimeout(p.h); p = null; if (A && A.hold) { A.hold = false; pauseUi(); } }; A.drop = drop;
    const end = (e, ok) => {
      if (!p || e.pointerId !== p.id) return; const q = p; p = null; clearTimeout(q.h); if (!A) return;
      const held = A.hold; A.hold = false; pauseUi(); if (!ok || q.multi) return;
      const dx = e.clientX - q.x, dy = e.clientY - q.y;
      if (dy > 90 && dy > Math.abs(dx) * 1.4) { leave(); return; }
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) { step(dx < 0 ? 1 : -1); return; }
      // il secondo tocco di un doppio tocco sull'invito non deve saltare la prima schermata
      if (held || Math.hypot(dx, dy) > 16 || performance.now() - A.born < 450) return;
      const r = el.getBoundingClientRect(); step(e.clientX - r.left < r.width * .34 ? -1 : 1);
    };
    el.addEventListener('pointerup', e => end(e, true)); el.addEventListener('pointercancel', e => end(e, false));
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  document.addEventListener('keydown', e => {
    if (!A || !sheet || sheet.type !== 'anno' || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key, eat = () => { e.preventDefault(); e.stopPropagation(); };
    if (k === 'Escape') { eat(); leave(); }
    else if (k === 'ArrowRight' || k === 'PageDown') { eat(); step(1); } else if (k === 'ArrowLeft' || k === 'PageUp') { eat(); step(-1); }
    else if (k === ' ' && !(e.target.closest && e.target.closest('button'))) { eat(); if (!A.el.querySelector('.an-pp').hidden) { A.stop = !A.stop; pauseUi(); } }
    else if (k === 'Tab') { const f = [...A.el.querySelectorAll('button')].filter(b => !b.hidden && !b.closest('.out') && b.getClientRects().length), i = f.indexOf(document.activeElement); eat(); if (f.length) f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
  }, true);
  addEventListener('resize', () => { if (A && A.D && A.cur) { fitText(A.cur); if (!A.raf) paintNow(); } });
  document.addEventListener('visibilitychange', () => { if (!A) return; if (document.hidden) A.drop(); else run(); });
  addEventListener('blur', () => { if (A) A.drop(); });
  try { FX.off.addEventListener('change', () => { if (A && A.cur) { pauseUi(); bars(); paintNow(); } }); } catch (e) {}
  // il secondo tocco di un doppio tocco sulla X cadrebbe sulla X dei numeri, chiudendo anche quelli
  let leftAt = -1e9; box.addEventListener('click', e => { if (e.detail > 0 && performance.now() - leftAt < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
  // tema cambiato a riepilogo aperto: i colori dello sfondo si rileggono
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (A && A.cur) { A.col = colors(A.cur); paintNow(); } }); } catch (e) {}
  // il palco se ne va quando la scheda è scesa o mostra altro
  new MutationObserver(() => { if (A && (box.hidden || !String(sbody.dataset.k || '').startsWith('anno:'))) unmount(); }).observe(box, { attributes: true, attributeFilter: ['hidden', 'data-k'], subtree: true });
  // Indietro del telefono: chi è arrivato dai numeri torna ai numeri. app.js ha appena chiuso la scheda; il palco può essere ancora lì
  // (la scheda scende) o già tolto (movimento ridotto): vale la provenienza ricordata per un attimo.
  addEventListener('popstate', () => { const y = sheet ? 0 : A ? A.from : performance.now() - goneAt < 80 ? gone : 0; gone = 0; if (y) openSheet({ type: 'numeri', tab: 'anno', year: y, anim: false }); });

  SHEETS.anno = () => {
    $('sheet-title').textContent = 'Il vostro ' + sheet.id;
    if (A && String(A.y) === String(sheet.id) && !box.classList.contains('closing')) { fresh(); return; }
    unmount(); mount(+sheet.id, sheet.from || 0);
  };
  function open(y, from) {
    if (A) unmount();
    openSheet({ type: 'anno', id: String(y), from: from || 0 });
    const x = A && A.el.querySelector('.an-x'); if (x) x.focus({ preventScroll: true });
  }

  // ---------- immagine da condividere: solo grafica disegnata qui, mai locandine di altri siti (renderebbero il canvas non esportabile) ----------
  const FD = '"Bricolage Grotesque","Arial Narrow",system-ui,sans-serif', FB = '"Onest",system-ui,-apple-system,"Segoe UI",sans-serif';
  const rr = (g, x, y, w, H, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + H, r); g.arcTo(x + w, y + H, x, y + H, r); g.arcTo(x, y + H, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  function fit(g, s, x, y, max, px, min, fam, wt) { // rimpicciolisce, poi taglia con i puntini
    s = String(s); let p = px; const f = () => { g.font = (wt || 800) + ' ' + p + 'px ' + fam; }; f(); while (p > min && g.measureText(s).width > max) { p -= 2; f(); }
    if (g.measureText(s).width > max) { let a = Array.from(s); while (a.length > 1 && g.measureText(a.join('').trim() + '…').width > max) a.pop(); s = a.join('').trim() + '…'; }
    g.fillText(s, x, y); return g.measureText(s).width;
  }
  function drawCover(g, x, y, w, H, c) {
    let hue = 212, hue2 = 32, p = 0; try { const e = Scopri.cover(c.t, c.y, c.g || 0, false); hue = +e.style.getPropertyValue('--h') || 0; hue2 = +e.style.getPropertyValue('--h2') || 0; p = +(/ p(\d)/.exec(e.className) || [0, 0])[1]; } catch (e) {}
    const hs = (a, s, l, o) => 'hsla(' + a + ',' + s + '%,' + l + '%,' + o + ')';
    g.save(); rr(g, x, y, w, H, 12); g.clip(); let q = g.createLinearGradient(x, y, x + w * .5, y + H); q.addColorStop(0, hs(hue, 62, 40, 1)); q.addColorStop(1, hs(hue + 26, 68, 16, 1)); g.fillStyle = q; g.fillRect(x, y, w, H);
    g.fillStyle = g.strokeStyle = hs(hue2, 86, 66, p === 0 ? 1 : .5);
    if (p === 0) { g.beginPath(); g.arc(x + w * .72, y + H * .24, w * .26, 0, 6.29); g.fill(); }
    else if (p === 1) { g.lineWidth = w * .05; for (let k = -H; k < w + H; k += w * .15) { g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + k + H * .8, y + H); g.stroke(); } }
    else if (p === 2) { g.lineWidth = w * .025; for (let r = w * .12; r < H * 1.3; r += w * .12) { g.beginPath(); g.arc(x + w * .18, y + H * 1.05, r, 0, 6.29); g.stroke(); } }
    else if (p === 3) { for (let a = w * .07; a < w; a += w * .11) for (let b = w * .07; b < H; b += w * .11) { g.beginPath(); g.arc(x + a, y + b, w * .017, 0, 6.29); g.fill(); } }
    else if (p === 4) [[.4, .04], [.48, .025], [.54, .015]].forEach(([a, b]) => g.fillRect(x, y + H * a, w, H * b));
    else { g.beginPath(); g.moveTo(x + w * .62, y - H * .06); g.lineTo(x + w * .1, y + H * 1.1); g.lineTo(x - w * .7, y + H * 1.1); g.closePath(); g.fill(); }
    q = g.createLinearGradient(0, y + H, 0, y + H * .3); q.addColorStop(0, hs(hue + 26, 70, 7, .86)); q.addColorStop(1, hs(hue + 26, 70, 7, 0)); g.fillStyle = q; g.fillRect(x, y, w, H);
    g.fillStyle = hs(hue, 90, 96, 1); const px = Math.round(w * .135), pad = w * .09, lines = []; g.font = '800 ' + px + 'px ' + FD; let cur = '';
    for (const wd of String(c.t).toUpperCase().split(/\s+/)) { const n = cur ? cur + ' ' + wd : wd; if (cur && g.measureText(n).width > w - pad * 2) { lines.push(cur); cur = wd; } else cur = n; } if (cur) lines.push(cur);
    const L = lines.slice(0, 4); if (lines.length > 4) L[3] += '…';
    L.forEach((s, i) => fit(g, s, x + pad, y + H - pad - (L.length - 1 - i) * px * 1.06, w - pad * 2, px, Math.round(px * .62), FD));
    g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x, y, w * .035, H); g.restore();
  }
  async function draw(D) {
    const C = { bg: '#0D1220', ink: '#EDF0F7', mut: '#A9B3C8', tv: '#FF6F54', film: '#B9A0FF', game: '#41C6C2' }, W = 1080, H = 1920, M = 84, R = D.R, st = D.st;
    // i caratteri dell'app, se arrivano in fretta; altrimenti quelli del telefono
    try { await Promise.race([Promise.all([document.fonts.load('800 100px "Bricolage Grotesque"'), document.fonts.load('600 40px "Onest"')]), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
    const cv = h('canvas', { width: W, height: H }), g = cv.getContext('2d'); g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    // tre nastri che scendono dal titolo, uno per sezione
    g.lineWidth = 92; g.lineCap = 'butt'; [C.tv, C.film, C.game].forEach((c, k) => { g.strokeStyle = c; g.globalAlpha = .9; g.beginPath(); for (let x = 470; x <= W + 60; x += 10) { const u = (x - 470) / (W - 470), y = -70 + k * 104 + Math.pow(u, 1.7) * 330; x === 470 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }); g.globalAlpha = 1;
    const mask = g.createLinearGradient(480, 0, 860, 0); mask.addColorStop(0, C.bg); mask.addColorStop(1, 'rgba(13,18,32,0)'); g.fillStyle = mask; g.fillRect(430, 0, 430, 600);
    g.fillStyle = C.ink; g.textBaseline = 'alphabetic'; g.font = '800 46px ' + FD; g.fillText('Ripiano', M, 150); const rw = g.measureText('Ripiano').width; g.fillStyle = C.tv; g.beginPath(); g.arc(M + rw + 12, 145, 6, 0, 6.29); g.fill();
    g.fillStyle = C.ink; fit(g, 'Il nostro', M, 340, 640, 120, 60, FD);
    if (D.dated) fit(g, String(D.y), M - 10, 640, W - M * 2 + 20, 380, 100, FD); else fit(g, 'ripiano', M - 6, 580, W - M * 2, 250, 100, FD);
    // un ripiano per sezione, con sopra le copertine disegnate
    const rows = D.dated ? [R.eps ? { n: R.eps, l: R.eps === 1 ? 'episodio' : 'episodi', c: C.tv, cs: D.sh.rows.map(x => tShow(x.s)) } : null, R.films ? { n: R.films, l: 'film', c: C.film, cs: D.films.map(tFilm) } : null, R.plays ? { n: R.plays, l: R.plays === 1 ? 'partita' : 'partite', c: C.game, cs: D.games.map(tGame) } : null].filter(Boolean)
      : [st.se.seen ? { n: st.se.seen, l: st.se.seen === 1 ? 'episodio visto' : 'episodi visti', c: C.tv, cs: D.mix.filter(x => x.k.startsWith('show')) } : null, st.fi.n ? { n: st.fi.n, l: st.fi.n === 1 ? 'film visto' : 'film visti', c: C.film, cs: D.mix.filter(x => x.k.startsWith('films')) } : null, st.ga.own ? { n: st.ga.own, l: st.ga.own === 1 ? 'gioco' : 'giochi', c: C.game, cs: D.mix.filter(x => x.k.startsWith('games')) } : null].filter(Boolean);
    const facts = [], sTop = D.sh.rows[0]; if (D.dated) {
      if (sTop && sTop.n >= 2) facts.push(['Serie dell\'anno', sTop.s.title, C.tv]); if (D.votes[0]) facts.push(['Voto più alto', dec(D.votes[0].r) + '  ' + D.votes[0].c.t, C.film]);
      const mx = D.tot[D.im], ms = MESIL.filter((_, i) => D.tot[i] === mx); if (D.dated >= 5 && ms.length < 3) facts.push([ms.length > 1 ? 'Mesi più intensi' : 'Mese più intenso', cap(list(ms)), C.game]); if (D.gen) facts.push(['Genere preferito', D.gen.rows[0].name, C.tv]);
      if (R.mins >= 60) facts.push(['Ore di film', (R.minsN < R.films ? 'Almeno ' : '') + num(Math.round(R.mins / 60)), C.film]); if (R.topGame && (D.games.length === 1 || D.games[1].n < D.games[0].n)) facts.push(['Gioco più giocato', R.topGame.name, C.game]); }
    const F = facts.slice(0, rows.length > 2 ? 4 : 6), fh = Math.ceil(F.length / 2) * 132, y0 = 720, y1 = 1792 - fh - (F.length ? 60 : 0), step = Math.min(390, (y1 - y0) / Math.max(1, rows.length)), off = y0 + ((y1 - y0) - step * rows.length) / 2;
    rows.forEach((r, i) => {
      const by = off + step * (i + 1) - 16, ch = Math.min(step - 34, 320), np = Math.min(170, step * .5); let x = W - M - 10;
      // il ripiano si riempie fin dove arriva il numero
      g.font = '800 ' + np + 'px ' + FD; const nw = g.measureText(num(r.n)).width; g.font = '600 42px ' + FB; const x0 = M + Math.min(460, Math.max(nw, g.measureText(r.l).width + 4)) + 56;
      for (const [k, c] of r.cs.slice(0, 5).entries()) { const hh = ch * [1, .86, .93, .8, .88][k] * (c.sq ? .8 : 1), ww = c.sq ? hh : hh * 2 / 3; if (x - ww < x0) break; x -= ww; drawCover(g, x, by - hh, ww, hh, c); x -= 14; }
      g.fillStyle = r.c; g.fillRect(M, by, W - M * 2, 14); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(M, by + 14, W - M * 2, 8);
      g.fillStyle = C.ink; fit(g, num(r.n), M, by - 84, Math.max(240, x - M - 20), np, 60, FD); g.fillStyle = r.c; fit(g, r.l, M + 4, by - 30, Math.max(240, x - M - 20), 42, 26, FB, 600);
    });
    F.forEach(([l, v, c], i) => { const x = M + (i % 2) * (W - M * 2 + 40) / 2, y = 1792 - fh + Math.floor(i / 2) * 132 + 34; g.fillStyle = c; g.fillRect(x, y - 24, 30, 6); g.fillStyle = C.mut; fit(g, l, x + 44, y - 8, 380, 32, 22, FB, 600); g.fillStyle = C.ink; fit(g, v, x, y + 46, (W - M * 2 - 40) / 2, 48, 30, FD); });
    g.fillStyle = C.mut; fit(g, !D.dated ? 'Tutto quello che abbiamo segnato finora' : D.cur && D.day.slice(5) !== '12-31' ? 'Fino ' + (d => [8, 11].includes(d) ? 'all\'' + d : 'al ' + (d === 1 ? '1°' : d))(parse(D.day).getDate()) + ' ' + MESIL[parse(D.day).getMonth()] + ' ' + D.y : 'Serie, film e giochi del ' + D.y, M, 1852, W - M * 2, 32, 22, FB, 600);
    const blob = await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('blob')), 'image/png')); return { cv, blob };
  }
  function picture() { if (!A.pic) { const a = A, p = a.pic = draw(a.D); p.then(x => { a.ready = [p, x]; }, () => { if (a.pic === p) a.pic = null; }); } return A.pic; }
  async function share(e) {
    if (!A) return; const btn = e.currentTarget, y = A.y, D = A.D, me = A; if (btn.disabled) return;
    btn.disabled = true;
    try {
      // l'immagine di solito è già pronta: così il foglio di condivisione si apre nello stesso tocco, come vuole Safari
      const p = me.ready && me.ready[0] === me.pic ? me.ready[1] : await picture(), name = D.dated ? 'il-nostro-' + y + '.png' : 'il-nostro-ripiano.png', file = typeof File === 'function' ? new File([p.blob], name, { type: 'image/png' }) : null;
      let ok = false; try { ok = !!(file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })); } catch (x) {}
      if (ok) { try { await navigator.share({ files: [file], title: D.dated ? 'Il nostro ' + y : 'Il nostro ripiano' }); return; } catch (x) { if (x && x.name === 'AbortError') return; } }
      const u = URL.createObjectURL(p.blob), a = h('a', { href: u, download: name, hidden: true }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); toast('Immagine scaricata');
    } catch (x) { console.error(x); toast('Immagine non riuscita. Riprova.'); } finally { btn.disabled = false; }
  }

  // ---------- ingresso dai numeri ----------
  const oldNumeri = SHEETS.numeri;
  if (oldNumeri) SHEETS.numeri = body => {
    oldNumeri(body);
    try {
      const nm = body.querySelector('.nm[data-t="anno"]'); if (!nm || !nm.querySelector('.nm-card')) return;
      const sel = +sheet.year || nowY(), Y = nowY(), prev = sel === Y && (jan() || !quick(Y)) && quick(Y - 1) > 0, y = prev ? Y - 1 : sel, n = quick(y); if (!n && !(sel === Y && shelfN())) return;
      const go = v => () => open(v, sel);
      const c = h('section', { class: 'an-card' }, h('div', { class: 'an-ct' }, h('h3', {}, 'Il vostro ' + y), h('p', {}, prev ? 'L\'anno appena finito, da sfogliare e condividere.' : 'Da sfogliare insieme, e da condividere.')),
        h('div', { class: 'an-cb' }, h('button', { class: 'btn', type: 'button', 'data-k': 'an-open', onclick: go(y) }, 'Guarda il ' + y), prev && quick(Y) ? h('button', { class: 'btn ghost', type: 'button', 'data-k': 'an-open2', onclick: go(Y) }, 'Il ' + Y + ' finora') : null));
      const chips = nm.querySelector(':scope > .chips'); if (chips) chips.after(c); else nm.prepend(c);
    } catch (e) { console.error(e); }
  };

  // ---------- invito nella schermata iniziale: 15 dicembre - 31 gennaio ----------
  // Sta accanto a #view, non dentro, così i ridisegni non lo toccano; il CSS lo mostra solo in Serie, "Da vedere".
  let inv = null, invT = 0;
  const due = () => { const md = today().slice(5); return { y: md >= '12-15' ? nowY() : md <= '01-31' ? nowY() - 1 : 0, ph: md <= '01-31' ? 1 : 0 }; };
  function invite() {
    const { y, ph } = due(), seen = mem.get('visto');
    const on = y && mem.get('no') !== y && !(seen && seen.y === y && seen.m >= ph) && quick(y) >= SOON, key = on ? y + ':' + ph : '';
    if ((inv ? inv.dataset.key : '') === key && (!inv || inv.isConnected)) return;
    if (inv) { inv.remove(); inv = null; } if (!on) return;
    inv = h('aside', { class: 'an-inv', 'data-key': key, 'aria-label': 'Riepilogo dell\'anno' }, h('button', { class: 'an-im', type: 'button', id: 'an-inv-go', onclick: () => open(y, 0) }, h('span', { class: 'an-mini', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', { class: 'an-it2' }, h('strong', {}, ph ? 'Il vostro ' + y + ' è pronto' : 'Il vostro ' + y + ', fin qui'), h('span', {}, ph ? 'Un anno da sfogliare insieme' : 'Un\'occhiata all\'anno che finisce'))),
      h('button', { class: 'an-ix', type: 'button', 'aria-label': 'Nascondi l\'invito', onclick: () => { mem.set('no', y); invite(); try { $('tab-' + S.tab).focus({ preventScroll: true }); } catch (e) {} } }, '×'));
    $('view').before(inv);
  }
  const later = () => { if (invT) return; invT = setTimeout(() => { invT = 0; try { invite(); } catch (e) {} }, 350); };
  new MutationObserver(later).observe($('view'), { childList: true }); later();

  window.Anno = { open, gather, build, get state() { return A; } };
} catch (e) { console.error('anno', e); } })();
