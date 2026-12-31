'use strict';
/* Ripiano: Traguardi. Medaglie di coppia dentro "I tuoi numeri", calcolate solo da ciò che è già sullo scaffale: niente di nuovo da sincronizzare,
   quindi due telefoni con gli stessi dati vedono le stesse medaglie.
   Date usate, tutte già registrate dall'app: serie wlog (episodi per giorno) e done (fine stagione); film seen e re; giochi plays e tvp (chi ha vinto, punti).
   Non hanno data, e la medaglia lo dice: episodi segnati in blocco, film senza giorno, partite importate (playsX), il giorno di un voto o di una nota.
   Le serie con stagioni ancora stimate (importate, est) non contano finché non arrivano quelle vere.
   Tre medaglie (generi, durata) hanno bisogno del catalogo dei film: finché non è in memoria restano "in attesa", né vinte né perse.
   Solo di questo telefono (localStorage ripiano.traguardi.stato): il livello già festeggiato di ogni medaglia, così la festa arriva una volta sola.
   Si ricalcola solo se i dati sono cambiati: ogni scrittura dell'app passa da LS.set, ed è lì che ci si accorge. Il conto va a pezzi di pochi
   millisecondi (quandoPronta), così il telefono resta libero anche con migliaia di titoli. */
(() => { try {
  if (typeof SHEETS === 'undefined' || !SHEETS.numeri || !window.Extra) return;
  const NS = 'http://www.w3.org/2000/svg', KEY = 'ripiano.traguardi.stato';
  const sv = (tag, at, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in at || {}) if (at[k] != null) e.setAttribute(k, at[k]); for (const c of kids.flat()) if (c) e.append(c); return e; };
  const pl = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many);
  const cut = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const MESIL = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const MESE = d => { const m = MESIL[+d.slice(5, 7) - 1]; return m[0].toUpperCase() + m.slice(1); };
  const quando = d => d.length === 7 ? MESIL[+d.slice(5) - 1] + ' ' + d.slice(0, 4) : fmtDate(d);
  const ilG = d => /-(08|11)$/.test(d) ? 'l\'' : 'il ', aM = d => /-0[48]$/.test(d) ? 'ad ' : 'a '; // l'8 marzo, l'11 marzo; ad aprile, ad agosto
  const dn = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - (d.length === 7 ? 0 : 1), +(d.slice(8) || 0)) / 864e5; // un mese compattato vale come il suo ultimo giorno: una durata si arrotonda per difetto
  // Stesse regole di lettura di extra.js (isDate, plays, seen, re, done, wlog), ma ogni giorno si convalida una volta sola: le date si ripetono migliaia di volte
  const OKD = new Map(); let okT = '';
  const okD = s => { if (typeof s !== 'string' || s.length !== 10) return false; let v = OKD.get(s); if (v === undefined) { v = Extra.isDate(s); if (OKD.size > 30000) OKD.clear(); OKD.set(s, v); } return v; };
  const giorni = (a, max) => Array.isArray(a) ? a.filter(okD).sort().slice(-max) : [];
  const byD = (a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.t < b.t ? -1 : a.t > b.t ? 1 : 0;

  // ---------- conteggi ----------
  // hits: [{ t: titolo, d: giorno o '' }]. Il giorno dell'ennesimo si sa solo se tutti ne hanno uno.
  // piu: quante altre voci senza data ci sono oltre a quelle elencate (partite importate: possono essere migliaia).
  // in ordine di giorno e titolo: prima a mucchi per giorno, che con diecimila partite costa molto meno di un ordinamento unico
  function ordina(a) { const m = new Map(); for (const x of a) { const l = m.get(x.d); if (l) l.push(x); else m.set(x.d, [x]); } let i = 0; for (const k of [...m.keys()].sort()) { const l = m.get(k); if (l.length > 1) l.sort(byD); for (const x of l) a[i++] = x; } }
  function conta(hits, why, piu) {
    ordina(hits); const n = hits.length + (piu || 0), un = hits.filter(x => !x.d).length + (piu || 0);
    return { n, hits, reach: N => n < N ? null : un ? { why: why || (un === n ? n === 1 ? 'Il giorno non è registrato.' : 'I giorni non sono registrati.' : 'Il giorno preciso non si sa: manca la data di ' + num(un) + ' su ' + num(n) + '.') } : hits[N - 1] };
  }
  // una sola voce per chiave (decennio, mese, genere...): vale la data più vecchia, nessuna se anche una sola visione non ha data
  function gruppi() { const m = new Map(); return { add(k, t, d, g) { const o = m.get(k); if (!o || (!d && o.d) || (o.d && d < o.d)) m.set(k, { t, d, g }); }, list: () => [...m.values()], size: () => m.size }; }
  const uno = x => ({ n: x ? 1 : 0, hits: x ? [x] : [], reach: () => x || null });
  // primato di un solo titolo: rows [{ t, n, at: N => giorno o '' }]
  function primato(rows) {
    rows.sort((a, b) => b.n - a.n || (a.t < b.t ? -1 : 1)); const top = rows[0];
    return { n: top ? top.n : 0, hits: top && top.n ? [{ t: top.t, d: '' }] : [], top: top && top.n ? top.t : '', reach: N => {
      const a = rows.filter(r => r.n >= N).map(r => ({ t: r.t, d: r.at(N) })); if (!a.length) return null;
      return a.some(x => !x.d) ? { t: a.length === 1 ? a[0].t : '', why: 'Il giorno non è registrato.' } : a.sort(byD)[0];
    } };
  }

  let lim = Infinity; const basta = () => performance.now() > lim; // oltre questo istante il conto si ferma e riprende al giro dopo
  function* calcola() {
    if (okT !== today()) { okT = today(); OKD.clear(); } // "nel futuro" cambia ogni giorno
    const R = {}, T = today(), Y = +T.slice(0, 4), X = window.Extra, cat = CAT.films && CAT.films.rows ? CAT.films : null;
    const fine = [], stag = [], mini = [], retro = [], lente = [], lunghe = []; let sera = null, corsa = null, best = 0;
    const voti = [], note = [], interi = gruppi(); let mezzo = null, dieci = null; const ev = [new Map(), new Map(), new Map()]; // episodi, film, partite: giorno -> un titolo, il primo in ordine alfabetico (uguale sui due telefoni)
    const evt = (d, i, t) => { const o = ev[i].get(d); if (o === undefined || t < o) ev[i].set(d, t); };
    const giudica = (o, t) => { const r = X.rate(o); if (r != null) { voti.push({ t, d: '' }); interi.add(Math.floor(r), t, ''); if (r % 1 && (!mezzo || t < mezzo.t)) mezzo = { t, d: '' }; if (r === 10 && (!dieci || t < dieci.t)) dieci = { t, d: '' }; } if (X.note(o)) note.push({ t, d: '' }); };
    // serie. Un documento rovinato si salta: non deve spegnere le medaglie di tutti gli altri
    for (const s of Object.values(S.shows)) { if (basta()) yield; try {
      const t = s.title; giudica(s, t);
      let w = s.wlog && typeof s.wlog === 'object' && !Array.isArray(s.wlog) ? s.wlog : {}; for (const k in w) if (k.length === 7) { w = X.wlog(s); break; } // con mesi compattati la regola è di extra.js
      const days = []; let logged = 0, first = '';
      for (const k in w) {
        if (!Number.isInteger(w[k]) || w[k] <= 0 || w[k] >= 2000 || k.slice(0, 7) > T.slice(0, 7)) continue;
        if (k.length === 10) { if (!okD(k)) continue; days.push([k, w[k]]); evt(k, 0, t); if (w[k] >= 3 && (!sera || k < sera.d || (k === sera.d && t < sera.t))) sera = { t, d: k }; if (w[k] > best) best = w[k]; }
        else if (!/-(0[1-9]|1[0-2])$/.test(k)) continue;
        logged += w[k]; if (!first || k < first) first = k;
      }
      let seen = 0, total = 0; const full = [];
      for (const x of s.seasons) { const v = wstr(s, x); let n = 0; for (let i = 0; i < v.length; i++) if (v[i] === '1') n++; seen += n; total += x.eps; if (n === x.eps) full.push(x); }
      if (seen && s.year > 1900 && s.year < 2000) retro.push({ t, d: first.length === 10 && logged >= seen ? first : '' });
      if (isEst(s)) continue;
      const done = {}, ds = []; if (s.done && typeof s.done === 'object') for (const x of full) if (okD(s.done[x.n])) done[x.n] = s.done[x.n];
      for (const x of full) { const d = done[x.n] || ''; stag.push({ t: t + ', stagione ' + x.n, d }); if (d) ds.push(d); }
      ds.sort();
      if (full.length) lunghe.push({ t, n: full.length, at: N => ds.length === full.length ? ds[N - 1] : '' });
      // una stagione in sette giorni: episodi segnati nella settimana, tolti quelli che possono essere di altre stagioni
      for (const x of full) {
        const d = done[x.n]; if (!d || x.eps < 6 || (corsa && d > corsa.d)) continue;
        const e = dn(d), da = addDays(d, -6); let n = 0; for (const [k, v] of days) if (k <= d && k >= da) n += v;
        for (const o of s.seasons) if (o !== x) { const od = done[o.n]; if (full.includes(o)) { if (od && dn(od) <= e && dn(od) > e - 7) n -= o.eps; } else n -= wstr(s, o).split('1').length - 1; }
        if (n >= x.eps && (!corsa || d < corsa.d || t + ', stagione ' + x.n < corsa.t)) corsa = { t: t + ', stagione ' + x.n, d };
      }
      if (s.status !== 'ended' || !total || seen !== total) continue;
      const all = ds.length === s.seasons.length, end = ds[ds.length - 1] || '';
      fine.push({ t, d: all ? end : '' });
      if (s.seasons.length === 1 && total <= 10) mini.push({ t, d: all ? end : '' });
      if (first && end) { const a = dn(first), g = dn(end) - a; if (g > 0) lente.push({ t, n: g, at: N => new Date((a + N) * 864e5).toISOString().slice(0, 10) <= end ? end : '' }); }
    } catch (e) {} }
    if (basta()) yield;
    R.fine = conta(fine); if (basta()) yield; R.stagioni = conta(stag); if (basta()) yield; R.serata = uno(sera); R.serata.best = best; R.settimana = uno(corsa); R.calma = primato(lente); R.viaggio = primato(lunghe); R.mini = conta(mini); R.retro = conta(retro);
    // film
    const dec = gruppi(), mesi = gruppi(), gen = gruppi(), vecchi = [], nuovi = [], bis = [], lunghi = [];
    for (const f of Object.values(S.films)) { if (basta()) yield; try {
      const t = f.name; giudica(f, t); if (!f.own) continue;
      const d = okD(f.seen) ? f.seen : '', re = Array.isArray(f.re) && f.re.length ? [...new Set(giorni(f.re, 30))] : [], y = Number(f.year) || 0;
      if (y > 1870 && y <= Y + 1) { dec.add(Math.floor(y / 10), t, d, 'Anni ' + Math.floor(y / 10) * 10); if (y < 1960) vecchi.push({ t, d }); }
      if (d) { mesi.add(d.slice(5, 7), t, d, MESE(d)); evt(d, 1, t); if (y && +d.slice(0, 4) === y) nuovi.push({ t, d }); }
      for (const r of re) { mesi.add(r.slice(5, 7), t, r, MESE(r)); evt(r, 1, t); }
      if (re.length) bis.push({ t, d: re[0] });
      if (cat) { const i = cat.idx.get(String(f.id)), r = i == null ? null : cat.rows[i]; if (r) { for (let b = 0; b < GENRES.length; b++) if (r.g & (1 << b)) gen.add(b, t, d, GENRES[b]); if (r.mins >= 180) lunghi.push({ t, d }); } }
    } catch (e) {} }
    if (basta()) yield;
    R.decenni = conta(dec.list()); R.epoca = conta(vecchi); if (basta()) yield; R.freschi = conta(nuovi); R.bis = conta(bis); if (basta()) yield; R.mesi = conta(mesi.list());
    R.generi = cat ? conta(gen.list()) : { wait: true }; R.intervallo = cat ? conta(lunghi) : { wait: true };
    // giochi
    const provati = [], fedeli = [], vinte = [], part = [], antichi = []; let foto = null, pxT = 0;
    for (const g of Object.values(S.games)) { if (basta()) yield; try {
      const t = g.name; giudica(g, t);
      const ps = giorni(g.plays, 500), px = X.playsX(g), n = ps.length + px; if (!n) continue;
      const d1 = px ? '' : ps[0]; provati.push({ t, d: d1 }); fedeli.push({ t, n, at: N => px ? '' : ps[N - 1] });
      if (Number(g.year) && g.year < 1980) antichi.push({ t, d: d1 });
      for (const d of ps) { part.push({ t, d }); evt(d, 2, t); }
      pxT += px;
      if (!Array.isArray(g.tvp)) continue;
      const left = new Map(); for (const d of ps) left.set(d, (left.get(d) || 0) + 1);
      for (const r of g.tvp) { // valgono solo i dettagli di partite che ci sono ancora
        if (!r || r.x || !okD(r.d) || !Array.isArray(r.w) || !r.w.length) continue;
        const k = left.get(r.d) || 0; if (k > 0) left.set(r.d, k - 1); else if (!px) continue;
        vinte.push({ t, d: r.d });
        const p = Array.isArray(r.p) ? r.p.map(q => q && q.s).filter(Number.isFinite).sort((a, b) => r.lo ? a - b : b - a) : [];
        if (p.length > 1 && p.some(Boolean) && Math.abs(p[0] - p[1]) <= 1 && (!foto || r.d < foto.d || (r.d === foto.d && t < foto.t))) foto = { t, d: r.d };
      }
    } catch (e) {} }
    if (basta()) yield;
    R.provati = conta(provati); R.partite = conta(part, '', pxT); if (basta()) yield; R.fedele = primato(fedeli); R.vittorie = conta(vinte); R.foto = uno(foto); R.antico = conta(antichi);
    // insieme
    const NV = 'Il giorno di un voto non è registrato.';
    if (basta()) yield;
    R.voti = conta(voti, NV); if (basta()) yield; R.mezzo = uno(mezzo && Object.assign(mezzo, { why: NV })); R.dieci = uno(dieci && Object.assign(dieci, { why: NV })); R.note = conta(note, 'Il giorno di una nota non è registrato.');
    R.scala = conta(interi.list(), NV); R.scala.hits = []; // quali voti, non quali titoli: l'elenco non direbbe nulla
    if (basta()) yield;
    const evs = []; for (const d of [...new Set(ev.flatMap(m => [...m.keys()]))].sort()) for (let i = 0; i < 3; i++) if (ev[i].has(d)) evs.push([d, i, ev[i].get(d)]);
    if (basta()) yield;
    const last = [null, null, null]; let tris = null, festa = null;
    for (const e of evs) {
      if (!festa && (e[0].slice(5) >= '12-24' || e[0].slice(5) <= '01-06')) festa = { t: e[2], d: e[0] };
      if (tris) continue; last[e[1]] = e; if (last[0] && last[1] && last[2]) { const z = dn(e[0]); if (last.every(x => z - dn(x[0]) < 7)) tris = { t: last.map(x => cut(x[2], 40)).join(' · '), d: e[0] }; }
    }
    R.tris = uno(tris); R.feste = uno(festa);
    for (const d of DEF) { const r = R[d.id]; if (r.wait) { r.lv = 0; r.n = 0; r.hits = []; r.reach = () => null; } else { r.lv = d.liv.filter(x => r.n >= x).length; } }
    return R;
  }

  // ---------- le medaglie ----------
  // cosa(N): che cosa chiede quel livello; u: unità; ic: tratti del disegno; pt: punti; fl: pieni
  const DEF = [
    { id: 'fine', s: 'tv', nome: 'Titoli di coda', liv: [1, 10, 30], u: ['serie', 'serie'], cosa: n => n === 1 ? 'Arrivare in fondo a una serie conclusa.' : 'Arrivare in fondo a ' + n + ' serie concluse.', ic: 'M4 5h16v12H4zM8 9h8M9.5 12.6h5M8.5 20.5h7' },
    { id: 'stagioni', s: 'tv', nome: 'Stagione dopo stagione', liv: [5, 25, 75], u: ['stagione', 'stagioni'], cosa: n => 'Completare ' + n + ' stagioni, di qualunque serie.', ic: 'M3.5 19.5h4.6V15h4.6v-4.6h4.6V5.8h3.4' },
    { id: 'serata', s: 'tv', nome: 'Ancora uno', liv: [1], cosa: () => 'Tre episodi della stessa serie nello stesso giorno.', ic: 'M19.5 14.6A8 8 0 1 1 10.2 4.4a6.6 6.6 0 0 0 9.3 10.2z', pt: 'M16.5 5.5h.01M19.8 9h.01' },
    { id: 'settimana', s: 'tv', nome: 'Tutta d\'un fiato', liv: [1], cosa: () => 'Una stagione di almeno sei episodi vista in sette giorni.', ic: 'M13 3 6 13.5h5L10 21l7.8-11h-5.4z' },
    { id: 'calma', s: 'tv', nome: 'Senza fretta', liv: [90, 180, 365], u: ['giorno', 'giorni'], best: 'La più lunga finora', cosa: n => 'Finire una serie gustandola per almeno ' + (n === 365 ? 'un anno' : n / 30 + ' mesi') + ', dal primo episodio segnato all\'ultima stagione.', ic: 'M3 19h14.2c2.2 0 3.3-1.5 3.3-3.4V11M20.5 11 19 8.4M20.5 11l1.3-2.6M4.6 19a6.4 6.4 0 1 1 12-3.2M8.3 15.8a2.7 2.7 0 1 1 5.2 0' },
    { id: 'viaggio', s: 'tv', nome: 'Compagni di viaggio', liv: [4, 7, 10], u: ['stagione', 'stagioni'], best: 'La serie più seguita', cosa: n => 'Completare ' + n + ' stagioni di una stessa serie.', ic: 'M4 8.5h16V19H4zM9 8.5v-3h6v3M8.3 8.5V19M15.7 8.5V19' },
    { id: 'mini', s: 'tv', nome: 'Breve e intensa', liv: [1, 5, 15], u: ['serie', 'serie'], cosa: n => (n === 1 ? 'Finire una serie' : 'Finire ' + n + ' serie') + ' di una sola stagione, con dieci episodi al massimo.', ic: 'M7 4h10M7 20h10M8.2 4c0 4.4 2.8 5.6 3.8 8-1 2.4-3.8 3.6-3.8 8M15.8 4c0 4.4-2.8 5.6-3.8 8 1 2.4 3.8 3.6 3.8 8' },
    { id: 'retro', s: 'tv', nome: 'Tubo catodico', liv: [1, 3, 8], u: ['serie', 'serie'], cosa: n => 'Guardare ' + (n === 1 ? 'una serie nata' : n + ' serie nate') + ' prima del 2000.', ic: 'M4 9h16v10.5H4zM8 4l4 5 4-5M14.8 9v10.5', pt: 'M17.4 12.4h.01M17.4 16h.01' },

    { id: 'decenni', s: 'film', nome: 'Macchina del tempo', liv: [3, 5, 8], u: ['decennio', 'decenni'], cosa: n => 'Vedere film di ' + n + ' decenni diversi.', ic: 'M4.6 12a7.5 7.5 0 1 0 2.5-5.6M4 3.8v4.4h4.4M12 7.8v4.6l3.2 1.9' },
    { id: 'epoca', s: 'film', nome: 'Pellicola d\'epoca', liv: [1, 5, 15], u: ['film', 'film'], cosa: n => 'Vedere ' + (n === 1 ? 'un film uscito' : n + ' film usciti') + ' prima del 1960.', ic: 'M12 4a8 8 0 1 0 .01 0M12 20h8.5', pt: 'M12 8h.01M12 16h.01M8 12h.01M16 12h.01' },
    { id: 'freschi', s: 'film', nome: 'Freschi di sala', liv: [1, 5, 15], u: ['film', 'film'], cosa: n => 'Vedere ' + (n === 1 ? 'un film' : n + ' film') + ' nello stesso anno in cui ' + (n === 1 ? 'esce.' : 'escono.'), ic: 'M3.5 7.5h17v3a1.6 1.6 0 0 0 0 3v3h-17v-3a1.6 1.6 0 0 0 0-3zM14.6 7.8v1.4M14.6 11.3v1.4M14.6 14.8v1.4' },
    { id: 'bis', s: 'film', nome: 'Rivediamolo', liv: [1, 5, 15], u: ['film', 'film'], cosa: n => 'Rivedere ' + (n === 1 ? 'un film già visto.' : n + ' film già visti.'), ic: 'M5 11a7 7 0 0 1 12-4.4l2 2M19 4.3v4.3h-4.3M19 13a7 7 0 0 1-12 4.4l-2-2M5 19.7v-4.3h4.3' },
    { id: 'generi', s: 'film', nome: 'Di tutto un po\'', liv: [8, 13, 18], u: ['genere', 'generi'], cosa: n => 'Esplorare ' + n + ' generi con i film visti.', ic: 'M7.4 4.2l3.4 5.8H4zM14 4.5h5.5V10H14zM7.4 13.8a3.1 3.1 0 1 0 .01 0M16.8 13.4l3.4 3.4-3.4 3.4-3.4-3.4z' },
    { id: 'intervallo', s: 'film', nome: 'Con l\'intervallo', liv: [1, 5, 15], u: ['film', 'film'], cosa: n => 'Vedere ' + (n === 1 ? 'un film' : n + ' film') + ' di almeno tre ore.', ic: 'M6.4 10.5h11.2L16 20.5H8zM7 10.3a2.5 2.5 0 0 1 1.1-4.5 3 3 0 0 1 5.7-1 2.7 2.7 0 0 1 3.4 5.5M10.4 10.8l.7 9.4M13.6 10.8l-.7 9.4' },
    { id: 'mesi', s: 'film', nome: 'Un film per ogni mese', liv: [4, 8, 12], u: ['mese', 'mesi'], cosa: n => n === 12 ? 'Un film con la data in ogni mese del calendario, anche in anni diversi.' : 'Film con la data in ' + n + ' mesi diversi del calendario, anche in anni diversi.', ic: 'M4.5 6h15v14h-15zM4.5 10.4h15M8.5 3.5v4M15.5 3.5v4', pt: 'M8.3 13.6h.01M12 13.6h.01M15.7 13.6h.01M8.3 17h.01M12 17h.01' },

    { id: 'provati', s: 'game', nome: 'Regole alla mano', liv: [3, 10, 30], u: ['gioco', 'giochi'], cosa: n => 'Giocare almeno una partita a ' + n + ' giochi diversi.', ic: 'M4 9.5h16V19H4zM4 9.5 7 5h10l3 4.5M12 5v4.5M9 13.6h6' },
    { id: 'partite', s: 'game', nome: 'Tiro di dadi', liv: [5, 25, 100], u: ['partita', 'partite'], cosa: n => 'Registrare ' + n + ' partite.', ic: 'M5 7.5A2.5 2.5 0 0 1 7.5 5h9A2.5 2.5 0 0 1 19 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 16.5z', pt: 'M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01' },
    { id: 'fedele', s: 'game', nome: 'Il solito, grazie', liv: [5, 10, 25], u: ['partita', 'partite'], best: 'Il più giocato', cosa: n => 'Giocare ' + n + ' volte allo stesso gioco.', ic: 'M12 19.6C5.2 14.9 3.6 11.7 4.1 9 4.7 5.7 9 4.7 12 8.3c3-3.6 7.3-2.6 7.9.7.5 2.7-1.1 5.9-7.9 10.6z' },
    { id: 'vittorie', s: 'game', nome: 'Albo d\'oro', liv: [1, 10, 30], u: ['partita', 'partite'], cosa: n => n === 1 ? 'Registrare chi ha vinto una partita, dal Tavolo da gioco.' : 'Registrare chi ha vinto ' + n + ' partite, dal Tavolo da gioco.', ic: 'M8 4h8v5.4a4 4 0 0 1-8 0zM8 5.6H4.4c0 3 1.3 4.7 3.9 5M16 5.6h3.6c0 3-1.3 4.7-3.9 5M12 13.4V17M8.5 20h7M10 17h4v3h-4z' },
    { id: 'foto', s: 'game', nome: 'Al fotofinish', liv: [1], cosa: () => 'Una partita con i punti decisa da un solo punto, o finita in parità.', ic: 'M12 7.2a6.5 6.5 0 1 0 .01 0M12 3.6v3.6M9.6 3.6h4.8M12 10.4v3.5M17.4 6.8l1.4 1.4' },
    { id: 'antico', s: 'game', nome: 'Gioco senza età', liv: [1, 3, 8], u: ['gioco', 'giochi'], cosa: n => 'Giocare a ' + (n === 1 ? 'un gioco nato' : n + ' giochi nati') + ' prima del 1980.', ic: 'M7 4.4v4.1h10V4.4M10.4 4.4v1.8M13.6 4.4v1.8M8.8 8.5 8.4 16h7.2l-.4-7.5M6.4 20h11.2l-2-4H8.4z' },

    { id: 'voti', s: 'mix', nome: 'Giuria di casa', liv: [10, 50, 200], u: ['voto', 'voti'], cosa: n => 'Dare un voto a ' + n + ' titoli.', ic: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z' },
    { id: 'mezzo', s: 'mix', nome: 'Questione di mezzo punto', liv: [1], cosa: () => 'Dare un voto con il mezzo punto.', ic: 'M12 4a8 8 0 1 0 .01 0', fl: 'M12 4a8 8 0 0 1 0 16z' },
    { id: 'dieci', s: 'mix', nome: 'Dieci e lode', liv: [1], cosa: () => 'Dare un 10 pieno.', ic: 'M5.5 8.4 8.4 6.2v11.6M15.4 6.2c-2.2 0-3.3 2.1-3.3 5.8s1.1 5.8 3.3 5.8 3.3-2.1 3.3-5.8-1.1-5.8-3.3-5.8z' },
    { id: 'scala', s: 'mix', nome: 'Tutta la scala', liv: [5, 7, 10], u: ['voto diverso', 'voti diversi'], cosa: n => n === 10 ? 'Usare tutti i voti, dall\'1 al 10.' : 'Usare ' + n + ' voti diversi tra l\'1 e il 10. I mezzi punti contano con il loro intero.', ic: 'M5 19v-3M9.7 19v-6.4M14.3 19V9.2M19 19V5' },
    { id: 'tris', s: 'mix', nome: 'Tris', liv: [1], cosa: () => 'Un episodio, un film e una partita nel giro di una settimana.', ic: 'M12 3.6a4.3 4.3 0 1 0 .01 0M7.6 11.2a4.3 4.3 0 1 0 .01 0M16.4 11.2a4.3 4.3 0 1 0 .01 0' },
    { id: 'note', s: 'mix', nome: 'Due righe a margine', liv: [1, 10, 30], u: ['nota', 'note'], cosa: n => n === 1 ? 'Scrivere una nota su un titolo.' : 'Scrivere una nota su ' + n + ' titoli.', ic: 'M5 19l1-4.2L16 4.8 19.2 8 9.2 18zM13.8 7l3.2 3.2M13 19.4h6.5' },
    { id: 'feste', s: 'mix', nome: 'Feste sul divano', liv: [1], cosa: () => 'Una visione o una partita tra la Vigilia di Natale e l\'Epifania.', ic: 'M12 3.4l4 5h-2.1l3.6 4.5h-2.6l3.6 4.6h-13L9.1 12.9H6.5L10.1 8.4H8zM12 17.5v3.1' }
  ];
  const BY = new Map(DEF.map(d => [d.id, d])), SEZ = [['tv', 'Serie'], ['film', 'Film'], ['game', 'Giochi'], ['mix', 'Insieme']];
  const kindOf = (d, lv) => !lv ? 'no' : d.liv.length === 1 ? 'sp' : ['br', 'ar', 'or'][lv - 1];
  const NOMI = { br: 'Bronzo', ar: 'Argento', or: 'Oro', sp: 'Speciale', no: 'Da conquistare' }, DI = { br: 'di bronzo', ar: 'd\'argento', or: 'd\'oro', sp: 'speciale' };

  let ver = 0, memo = null, calcMs = 0, passoMs = 0, lav = null; const attesa = [];
  const chiave = () => ver + '|' + today() + '|' + (CAT.films && CAT.films.rows ? 1 : 0), pronta = () => !!memo && memo.k === chiave();
  function dati() { // tutto d'un fiato: solo per chi chiama window.Traguardi.calc
    if (!pronta() || !memo.R) { const k = chiave(), t = performance.now(); lim = Infinity; memo = { k, R: calcola().next().value }; calcMs = performance.now() - t; }
    return memo.R;
  }
  // chiama f quando il conto è aggiornato (subito, se lo è già). Se i dati cambiano a metà si ricomincia. f: funzione stabile, in attesa una volta sola
  function quandoPronta(f) {
    if (pronta()) { f(); return; }
    if (!attesa.includes(f)) attesa.push(f);
    if (!lav) { lav = { k: '', g: null, ms: 0 }; setTimeout(passo, 0); }
  }
  function passo() {
    const t = performance.now();
    try {
      if (!pronta()) {
        const k = chiave(); if (lav.k !== k) lav = { k, g: calcola(), ms: 0 };
        lim = t + 12; const x = lav.g.next(); lim = Infinity;
        const dt = performance.now() - t; lav.ms += dt; if (dt > passoMs) passoMs = dt;
        if (!x.done) { setTimeout(passo, 0); return; }
        memo = { k, R: x.value }; calcMs = lav.ms;
      }
    } catch (e) { lim = Infinity; memo = { k: lav.k, R: null }; console.error('traguardi', e); } // R nullo: non si riprova finché i dati non cambiano
    lav = null; for (const f of attesa.splice(0)) try { f(); } catch (e) { console.error('traguardi', e); }
  }

  // ---------- disegno ----------
  // Metallo diverso, ma anche forma e numero di stelle diversi: bronzo tondo con una stella, argento smerlato con due, oro a raggi con tre,
  // speciale esagonale con una gemma. Così si riconoscono senza distinguere i colori.
  const CX = 50, CY = 68, P = (r, a) => (CX + r * Math.cos(a)).toFixed(2) + ' ' + (CY + r * Math.sin(a)).toFixed(2);
  const SH = {
    br: 'M' + P(35, 0) + 'A35 35 0 1 1 ' + P(35, Math.PI) + 'A35 35 0 1 1 ' + P(35, 0) + 'z',
    ar: (() => { let s = 'M' + P(34.5, 0); for (let i = 0; i < 12; i++) s += 'Q' + P(41.5, (i + .5) * Math.PI / 6) + ' ' + P(34.5, (i + 1) * Math.PI / 6); return s + 'z'; })(),
    or: (() => { let s = ''; for (let i = 0; i < 40; i++) s += (i ? 'L' : 'M') + P(i % 2 ? 33.5 : 40, i * Math.PI / 20 - Math.PI / 2); return s + 'z'; })(),
    sp: (() => { let s = ''; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 - Math.PI / 2, q = .13; s += (i ? 'L' : 'M') + P(38, a - q) + 'Q' + P(40.5, a) + ' ' + P(38, a + q); } return s + 'z'; })()
  };
  SH.no = SH.br;
  const STAR = (x, y, r) => { let s = ''; for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * .45 : r; s += (i ? 'L' : 'M') + (x + q * Math.cos(a)).toFixed(2) + ' ' + (y + q * Math.sin(a)).toFixed(2); } return s + 'z'; };
  // sfumature e ritagli condivisi da tutte le medaglie, una volta sola nella pagina
  function defs() {
    if ($('tr-defs')) return;
    const lg = (id, st) => sv('linearGradient', { id: 'tr-' + id, x1: .15, y1: 0, x2: .85, y2: 1 }, st.map(([o, c]) => sv('stop', { offset: o, 'stop-color': c })));
    document.body.append(sv('svg', { id: 'tr-defs', width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false', style: 'position:absolute;left:0;top:0;pointer-events:none' }, sv('defs', {},
      lg('br', [[0, '#F7CDA6'], [.45, '#C67F4C'], [1, '#7C4220']]), lg('br2', [[0, '#A8622F'], [1, '#EDB585']]),
      lg('ar', [[0, '#FFFFFF'], [.45, '#BCC6D4'], [1, '#717D92']]), lg('ar2', [[0, '#97A3B6'], [1, '#F4F7FB']]),
      lg('or', [[0, '#FFF3B8'], [.45, '#EDBB38'], [1, '#A5720F']]), lg('or2', [[0, '#CF9820'], [1, '#FFE68A']]),
      lg('sp', [[0, '#C9F4E6'], [.45, '#3FA98F'], [1, '#125848']]), lg('sp2', [[0, '#1F7C67'], [1, '#9FE5D0']]),
      sv('linearGradient', { id: 'tr-lu' }, sv('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0 }), sv('stop', { offset: .5, 'stop-color': '#fff', 'stop-opacity': .85 }), sv('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 })),
      ['br', 'ar', 'or', 'sp'].map(k => sv('clipPath', { id: 'tr-c-' + k }, sv('path', { d: SH[k] }))))));
  }
  const glifo = (d, cls, dx, dy) => sv('g', { class: cls, transform: 'translate(' + (29.4 + (dx || 0)) + ' ' + (43.6 + (dy || 0)) + ') scale(1.72)' }, d.fl ? sv('path', { d: d.fl, class: 'f' }) : null, sv('path', { d: d.ic }), d.pt ? sv('path', { d: d.pt, class: 'p' }) : null);
  const STAMPI = new Map(); // ogni medaglia si disegna una volta e poi si copia: la scheda si ridisegna spesso
  function medaglia(d, lv, cls) {
    defs(); const id = (d.id || 'mini') + lv + '/' + d.liv.length; let g = STAMPI.get(id); if (!g) STAMPI.set(id, g = disegna(d, lv));
    g = g.cloneNode(true); if (cls) g.classList.add(cls); return g;
  }
  function disegna(d, lv) {
    const k = kindOf(d, lv), g = sv('svg', { viewBox: '0 0 100 112', class: 'tr-m k-' + k + ' s-' + d.s, 'aria-hidden': 'true', focusable: 'false' });
    // nastro: due falde incrociate, con una riga diversa per sezione
    g.append(sv('path', { d: 'M20 0h23l17 40-15 9z', class: 'n1' }), sv('path', { d: 'M80 0H57L40 40l15 9z', class: 'n2' }), sv('path', { d: d.s === 'film' ? 'M69.8 0 48 45M75 0 50.5 47' : d.s === 'game' ? 'M68.5 0 47.5 44' : d.s === 'mix' ? 'M74 0 50 47' : '', class: 'nr' + (d.s === 'game' ? ' w' : '') }));
    g.append(sv('path', { d: SH[k], class: 'b' }));
    if (k === 'no') { g.append(sv('circle', { cx: CX, cy: CY, r: 28, class: 'in' }), glifo(d, 'g')); return g; }
    g.append(sv('circle', { cx: CX, cy: CY, r: 29, class: 'in' }), glifo(d, 'g lu', .9, 1.1), glifo(d, 'g'));
    if (k === 'sp') g.append(sv('path', { d: 'M50 91.6l5.6 5.8-5.6 6.8-5.6-6.8z', class: 'st' })); else for (let i = 0; i < lv; i++) g.append(sv('path', { d: STAR(CX + (i - (lv - 1) / 2) * 13, 98.4 - (lv === 3 && i !== 1 ? 2.4 : 0), 7), class: 'st' }));
    g.append(sv('g', { 'clip-path': 'url(#tr-c-' + k + ')' }, sv('g', { transform: 'rotate(24 50 68)' }, sv('rect', { x: -34, y: 10, width: 26, height: 116, fill: 'url(#tr-lu)', class: 'sh' }))));
    return g;
  }

  // ---------- scheda ----------
  const mancano = (d, r) => { const x = d.liv[r.lv]; return x == null ? '' : (x - r.n === 1 ? 'ne manca 1' : 'ne mancano ' + num(x - r.n)); };
  const barra = (d, r) => { const x = d.liv[r.lv]; return x == null || d.liv.length === 1 ? null : h('span', { class: 'tr-pg', 'aria-hidden': 'true' }, h('i', { style: 'transform:scaleX(' + Math.max(r.n ? .04 : 0, r.n / x).toFixed(3) + ')' })); };
  function apri(id) { // da toccata: apre o chiude il dettaglio sotto la medaglia
    if (!sheet) return; sheet.tr = sheet.tr === id ? '' : id; sheet.trT = performance.now(); fxBuzz(6); renderSheet();
    if (sheet && sheet.tr) requestAnimationFrame(() => { const p = $('tr-det'), sc = $('sheet-body').parentNode; if (!p) return; const a = p.getBoundingClientRect(), b = $('sheet-body').parentNode.getBoundingClientRect(), top = Math.max(b.top, $('sheet-body').getBoundingClientRect().top), el = sc.scrollHeight > sc.clientHeight + 1 ? sc : $('sheet-body'); const giu = a.bottom + 12 - innerHeight; if (giu > 0) try { el.scrollBy({ top: Math.min(giu, a.top - top - 130), behavior: FX.off.matches ? 'auto' : 'smooth' }); } catch (e) { el.scrollTop += giu; } });
  }
  function dettaglio(d, r) {
    const k = kindOf(d, r.lv), T = d.liv.length > 1, nx = d.liv[r.lv], q = r.lv ? r.reach(d.liv[r.lv - 1]) : null, mio = r.lv && st.at[d.id] ? st.at[d.id][r.lv] : '';
    const box = h('section', { class: 'tr-det s-' + d.s + ' k-' + k, id: 'tr-det', 'aria-label': d.nome });
    const el = performance.now() - (sheet.trT || -1e9); if (el < 420 && !FX.off.matches) { box.classList.add('tr-in'); box.style.setProperty('--d', Math.round(-el) + 'ms'); }
    box.append(h('div', { class: 'tr-dh' }, medaglia(d, r.lv, r.lv ? 'gira' : ''), h('div', {}, h('p', { class: 'tr-k' }, r.lv ? 'Medaglia ' + DI[k] : r.wait ? 'In attesa del catalogo' : NOMI.no), h('h4', {}, d.nome), h('p', { class: 'tr-c' }, d.cosa(r.lv && nx == null ? d.liv[r.lv - 1] : nx == null ? d.liv[0] : r.lv ? d.liv[r.lv - 1] : nx)))));
    if (r.wait) { box.append(h('p', { class: 'note' }, CAT.films && CAT.films.err ? 'Il catalogo dei film non si carica: questa medaglia si conta appena torna.' : 'Generi e durate arrivano dal catalogo dei film: un momento…')); return box; }
    if (q) box.append(h('p', { class: 'tr-q' }, q.d ? ['Raggiunta ', q.d.length === 10 ? ilG(q.d) : aM(q.d), h('strong', {}, quando(q.d)), q.t ? [' con ', h('strong', {}, cut(q.t, 130))] : null, '.'] : [q.t ? [q.why && !T ? 'Per esempio con ' : 'Con ', h('strong', {}, cut(q.t, 130)), '. '] : null, q.why || 'Il giorno non è registrato.', okD(mio) ? ' Su questo telefono è comparsa ' + ilG(mio) + fmtDate(mio) + '.' : '']));
    if (T) {
      box.append(h('ol', { class: 'tr-lv' }, d.liv.map((N, i) => { const ok = r.lv > i, a = ok ? r.reach(N) : null; return h('li', { class: ok ? 'ok' : null }, medaglia(d, ok ? i + 1 : 0), h('b', {}, ['Bronzo', 'Argento', 'Oro'][i]), h('span', { class: 'num' }, pl(N, d.u[0], d.u[1])), h('small', { class: 'num' }, ok ? (a && a.d ? quando(a.d) : 'raggiunto') : i === r.lv && d.id !== 'calma' ? mancano(d, r) : '')); })));
      box.append(h('p', { class: 'note' }, d.best ? (r.n ? d.best + ': ' + cut(r.top, 80) + ', ' + pl(r.n, d.u[0], d.u[1]) + '.' : 'Ancora niente da contare.') : 'Finora: ' + pl(r.n, d.u[0], d.u[1]) + '.'));
    } else if (!r.lv && d.id === 'serata' && r.best) box.append(h('p', { class: 'note' }, 'Finora: ' + pl(r.best, 'episodio', 'episodi') + ' in un giorno.'));
    if (T && !d.best && r.hits.length) { const l = r.hits.slice().reverse().slice(0, 4), dt = l.some(x => x.d); box.append(h('ul', { class: 'tr-h' }, l.map(x => h('li', {}, h('span', {}, x.g ? x.g + ': ' : null, x.t), x.d ? h('small', { class: 'num' }, quando(x.d)) : dt ? h('small', {}, 'senza data') : null)), r.n > l.length ? h('li', { class: 'piu' }, 'e ' + (d.u[1] === 'partite' || d.u[1] === 'stagioni' || d.u[1] === 'serie' || d.u[1] === 'note' ? 'altre ' : 'altri ') + num(r.n - l.length)) : null)); }
    return box;
  }
  function scheda(body) {
    $('sheet-title').textContent = 'I tuoi numeri';
    const nav = h('div', { class: 'chips nm-tabs tr-tabs' }, [['serie', 'Serie'], ['film', 'Film'], ['giochi', 'Giochi'], ['anno', 'Riepilogo']].map(([k, l]) => h('button', { class: 'chip', type: 'button', 'data-k': 'nm-' + k, 'aria-pressed': 'false', onclick: () => { if (!sheet || sheet.type !== 'numeri') return; sheet.tab = k; sheet.anim = true; renderSheet(); su(); } }, l)), chip(true));
    const root = h('div', { class: 'nm tr', 'data-t': 'traguardi' }); body.append(nav, root); nav.scrollLeft = 999;
    if (Object.keys(S.films).length) loadCat('films', pronto);
    if (KINDS.every(waiting)) { root.append(skel(3)); return; }
    if (!pronta()) quandoPronta(ridisegna); // intanto si mostra il conto di prima, se c'è
    if (memo && !memo.R) throw new Error('conto non riuscito');
    if (!memo) { root.append(skel(3)); return; }
    const R = memo.R, t0 = sheet.trAt || (sheet.trAt = performance.now()), gone = performance.now() - t0, entra = gone < 1500 && !FX.off.matches;
    if (!sheet.trS) { // prima apertura di questa scheda: si ricorda che cosa è nuovo, poi non lo è più
      sheet.trS = { nu: new Set(st.nu), first: st.base && !st.open ? st.first : 0 };
      if (st.base) { st.open = 1; st.nu = []; store(); }
    }
    const vinte = DEF.filter(d => R[d.id].lv), cnt = { br: 0, ar: 0, or: 0, sp: 0 }; for (const d of vinte) cnt[kindOf(d, R[d.id].lv)]++;
    const mini = k => { const d = { s: 'mix', liv: k === 'sp' ? [1] : [1, 1, 1], ic: '' }; return medaglia(d, { br: 1, ar: 2, or: 3, sp: 1 }[k]); };
    root.append(h('section', { class: 'nm-card tr-hero' }, h('div', { class: 'nm-big' }, h('strong', { class: 'num' }, vinte.length), h('span', {}, (vinte.length === 1 ? 'medaglia' : 'medaglie') + ' su ' + DEF.length)),
      h('ul', { class: 'tr-cnt' }, ['br', 'ar', 'or', 'sp'].map(k => h('li', { class: cnt[k] ? null : 'zero' }, mini(k), h('b', { class: 'num' }, cnt[k]), h('span', {}, k === 'sp' ? 'Speciali' : NOMI[k])))),
      h('p', { class: 'note' }, !vinte.length ? 'La prima arriva da sola: basta usare lo scaffale come sempre.' : sheet.trS.first ? 'Contate da quello che c\'era già sullo scaffale. Le prossime si faranno notare.' : 'Contate da quello che c\'è sullo scaffale.' + (SP ? ' Uguali su tutti e due i telefoni.' : '')), h('p', { class: 'note' }, 'Tocca una medaglia per vedere come si conquista.')));
    const vicine = DEF.filter(d => { const r = R[d.id], x = d.liv[r.lv]; return !r.wait && !d.best && d.liv.length > 1 && x != null && r.n / x >= .5; }).sort((a, b) => R[b.id].n / b.liv[R[b.id].lv] - R[a.id].n / a.liv[R[a.id].lv]).slice(0, 2);
    if (vicine.length) root.append(h('section', { class: 'nm-card tr-near' }, h('h3', {}, 'Le più vicine'), vicine.map(d => { const r = R[d.id], x = d.liv[r.lv]; return h('button', { type: 'button', class: 's-' + d.s, 'data-k': 'tr-n-' + d.id, onclick: () => { if (sheet.tr !== d.id) apri(d.id); } }, medaglia(d, r.lv), h('span', { class: 'tr-x' }, h('b', {}, d.nome), h('small', { class: 'num' }, num(r.n) + ' di ' + pl(x, d.u[0], d.u[1]) + ' per ' + ['il bronzo', 'l\'argento', 'l\'oro'][r.lv]), barra(d, r))); })));
    let i = 0;
    for (const [s, l] of SEZ) {
      const ds = DEF.filter(d => d.s === s);
      root.append(h('h3', { class: 'tr-s s-' + s }, l, h('span', { class: 'num' }, ds.filter(d => R[d.id].lv).length + ' di ' + ds.length)));
      root.append(h('div', { class: 'tr-g' }, ds.map(d => {
        const r = R[d.id], k = kindOf(d, r.lv), op = sheet.tr === d.id, x = d.liv[r.lv], nu = r.lv && sheet.trS.nu.has(d.id), sub = r.wait ? 'In attesa' : r.lv ? NOMI[k] : d.liv.length > 1 ? num(r.n) + ' di ' + pl(d.liv[0], d.u[0], d.u[1]) : NOMI.no;
        const b = h('button', { type: 'button', class: 'tr-b k-' + k + ' s-' + s + (op ? ' on' : ''), 'data-k': 'tr-' + d.id, 'aria-expanded': op ? 'true' : 'false', 'aria-label': d.nome + ', ' + (r.lv ? 'medaglia ' + DI[k] : r.wait ? 'in attesa del catalogo' : 'da conquistare') + (nu ? ', nuova' : '') + (!r.wait && d.liv.length > 1 && x != null ? ', ' + num(r.n) + ' di ' + pl(x, d.u[0], d.u[1]) + ' per ' + (r.lv === 0 ? 'il bronzo' : r.lv === 1 ? 'l\'argento' : 'l\'oro') : ''), onclick: () => apri(d.id) },
          medaglia(d, r.lv), nu ? h('span', { class: 'tr-nu' }, 'Nuova') : null, h('span', { class: 'n' }, d.nome), h('span', { class: 'l num' }, sub), r.wait ? null : barra(d, r));
        if (entra) { b.classList.add('tr-e'); b.style.setProperty('--d', Math.round(180 + i * 34 - gone) + 'ms'); } i++;
        return op ? [b, dettaglio(d, r)] : b;
      })));
    }
    if (sheet.trV) { sheet.trV = 0; requestAnimationFrame(() => { const p = $('tr-det'); if (p && p.previousElementSibling) try { p.previousElementSibling.scrollIntoView({ block: 'start' }); } catch (e) {} }); }
    root.append(h('p', { class: 'note' }, 'Se togliete qualcosa dallo scaffale la medaglia si spegne, e torna quando torna il dato. Nessuna scade.'));
  }
  const su = () => { $('sheet-body').parentNode.scrollTop = 0; $('sheet-body').scrollTop = 0; };
  function ridisegna() { if (sheet && sheet.type === 'numeri' && sheet.tab === 'traguardi') renderSheet(); }
  function pronto() { bump(); ridisegna(); } // funzione stabile: loadCat la registra una volta sola
  function chip(on) {
    const b = h('button', { class: 'chip tr-chip', type: 'button', 'data-k': 'nm-traguardi', 'aria-pressed': on ? 'true' : 'false', onclick: () => { if (!sheet || sheet.type !== 'numeri' || sheet.tab === 'traguardi') return; sheet.tab = 'traguardi'; sheet.trAt = 0; sheet.tr = ''; renderSheet(); su(); } }, 'Traguardi');
    if (!on && st.base && (!st.open || st.nu.length)) b.append(h('i', { class: 'tr-dot', role: 'img', 'aria-label': 'novità' }));
    return b;
  }
  const old = SHEETS.numeri;
  SHEETS.numeri = body => {
    if (sheet.tab === 'traguardi') { try { scheda(body); return; } catch (e) { console.error('traguardi', e); body.replaceChildren(); sheet.tab = 'serie'; } }
    old(body);
    try { const n = body.querySelector('.nm-tabs'); if (n) { n.classList.add('tr-tabs'); n.append(chip(false)); } } catch (e) { console.error('traguardi', e); }
  };

  // ---------- ciò che questo telefono ha già festeggiato ----------
  const vuoto = () => ({ v: 1, base: 0, got: {}, at: {}, nu: [], first: 0, open: 0, n: 0, es: 0, zi: 0, sp: '' });
  const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max ? v : 0, mappa = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  function leggi() { // null se non c'è o è rovinato: in quel caso si riparte in silenzio
    try {
      const o = JSON.parse(localStorage.getItem(KEY)); if (!o || o.v !== 1 || !o.got || typeof o.got !== 'object') return null;
      const s = vuoto(); for (const d of DEF) { const g = o.got[d.id]; if (Number.isInteger(g) && g >= 0 && g <= 3) s.got[d.id] = g; s.at[d.id] = mappa(mappa(o.at)[d.id]); }
      s.nu = Array.isArray(o.nu) ? o.nu.filter(id => BY.has(id)) : []; s.base = o.base ? 1 : 0; s.open = o.open ? 1 : 0; s.zi = o.zi ? 1 : 0; s.first = int(o.first, 99); s.n = int(o.n, 1e6); s.es = int(o.es, 1e6); s.sp = typeof o.sp === 'string' ? o.sp : '';
      return s;
    } catch (e) { return null; }
  }
  let st = leggi() || vuoto(), scritto = null; try { scritto = localStorage.getItem(KEY); } catch (e) {}
  // Memoria piena: meglio nessun ricordo che uno vecchio. Con quello vecchio la festa si ripeterebbe a ogni avvio, senza si riparte in silenzio.
  const store = () => { const t = JSON.stringify(st); try { localStorage.setItem(KEY, t); scritto = t; } catch (e) { scritto = null; try { localStorage.removeItem(KEY); localStorage.setItem(KEY, t); scritto = t; } catch (x) {} } };
  // "Ripristina" da una copia riscrive anche questo ricordo, con quello di allora: le medaglie prese dopo tornerebbero a far festa. Si riparte in silenzio.
  addEventListener('pagehide', () => { try { const t = localStorage.getItem(KEY); if (t && t !== scritto) localStorage.removeItem(KEY); } catch (e) {} });
  // impronta dello scaffale collegato (non il codice): se cambia, tutto quello che arriva era già là
  const spazio = () => { let s = null; try { s = JSON.parse(localStorage.getItem('ripiano.space')); } catch (e) {} if (typeof s !== 'string' || !s) return ''; let x = 7; for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x.toString(36); };
  const SP = spazio();
  // Mentre importa.js scrive, tutte le viste dell'app sono sostituite dalla stessa funzione di attesa: è questo il segnale, qualunque testo mostri
  const importa = () => { try { const v = Object.values(VIEWS); return v.length > 2 && v.includes(VIEWS.vedere) && v.filter(f => f === VIEWS.vedere).length > v.length / 2; } catch (e) { return false; } };

  const MASSA = 6, NUOVI = 8; // documenti arrivati insieme dall'altro telefono, titoli comparsi insieme: oltre, si prende nota senza festa
  let chkT = 0, bumpT = -1e9, zitto = false, arrivi = 0, massaT = -1e9; const coda = new Map(); // coda: id -> livello da festeggiare
  function bump() { ver++; bumpT = performance.now(); clearTimeout(chkT); chkT = setTimeout(() => catIdle(check), 1100); }
  const set0 = LS.set; // tutte le scritture dell'app (save, dati dall'altro telefono, importazione) passano da qui dopo aver cambiato lo stato
  LS.set = function (k) {
    const out = set0.apply(this, arguments); // prima si salva: quello che segue non può impedirlo
    try { if (k === 'shows' || k === 'films' || k === 'games') bump(); else if (k === 'import') { zitto = true; st.zi = 1; store(); bump(); } } catch (e) { console.error('traguardi', e); }
    return out;
  };
  // quanti documenti sono cambiati davvero con un arrivo dall'altro telefono (la versione rv dice quali guardare)
  const nudo = d => { const o = Object.assign({}, d); delete o.rv; delete o.rh; return JSON.stringify(o); };
  const snap0 = applySnap;
  applySnap = function (kind) {
    const a = S[kind], out = snap0.apply(this, arguments);
    try { const b = S[kind]; if (a !== b && st.base) { let n = 0; for (const id in b) { const x = a[id], y = b[id]; if (!x || (x.rv !== y.rv && nudo(x) !== nudo(y))) if (++n >= MASSA) break; } arrivi += n; } } catch (e) { console.error('traguardi', e); }
    return out;
  };
  function controlla() { if (performance.now() - bumpT > 1000) check(); } // dati appena cambiati: ci pensa il timer di bump
  function check() {
    try {
      clearTimeout(chkT);
      if (importa()) { zitto = true; chkT = setTimeout(check, 1500); return; }
      const nuovo = !st.base || st.sp !== SP; // primo avvio, o scaffale appena collegato: si aspettano i dati, poi si prende nota in silenzio
      if (nuovo && SP && !KINDS.every(k => cloud.ready[k])) return;
      if (!pronta()) { quandoPronta(controlla); return; }
      const R = memo.R; if (!R) return;
      let n = 0, es = 0; for (const k of KINDS) n += Object.keys(S[k]).length; for (const id in S.shows) if (isEst(S.shows[id])) es++;
      const T = performance.now(), massa = arrivi >= MASSA || Math.abs(n - st.n) >= NUOVI || (arrivi > 0 && T - massaT < 30000); if (massa && !nuovo) massaT = T; // un'importazione fatta sull'altro telefono arriva a ondate
      // in silenzio anche dopo un'importazione, o quando le stagioni stimate di un'importazione diventano vere
      const quiet = nuovo || zitto || st.zi || massa || es < st.es, nu = [];
      if (nuovo) st.got = {}; // altro scaffale, altra storia
      for (const d of DEF) {
        const r = R[d.id]; if (r.wait) continue; const g = st.got[d.id];
        if (g == null) st.got[d.id] = r.lv; else if (r.lv > g) { if (quiet) { st.got[d.id] = r.lv; nu.push(d.id); } else coda.set(d.id, r.lv); }
      }
      if (nuovo) { st.first = DEF.filter(d => R[d.id].lv).length; st.open = 0; st.nu = []; coda.clear(); } else for (const id of nu) if (!st.nu.includes(id)) st.nu.push(id);
      zitto = false; arrivi = 0; Object.assign(st, { base: 1, zi: 0, n, es, sp: SP }); store();
      if (coda.size) attendi(300);
    } catch (e) { console.error('traguardi', e); }
  }

  // ---------- la festa: un cartellino con la medaglia, dopo quelle di wow.js ----------
  let av = null, waitT = 0;
  const scrive = () => { const a = document.activeElement; return !!(a && a.matches && a.matches('input:not([type=checkbox]):not([type=radio]), select, textarea')); };
  function libero() {
    if (document.hidden || av || FX.cv || !$('toast').hidden || scrive() || $('sheet').classList.contains('closing')) return false;
    if (sheet && !/^(show|item|numeri)$/.test(sheet.type)) return false; // storie, tavolo da gioco, estrazioni, importazione: si aspetta
    return performance.now() - (FX.pt || -1e9) > 500 && !document.querySelector('.ww-party,.ww-flyer,.fx-confetti,[aria-modal="true"]:not(#sheet)');
  }
  function attendi(ms) { clearTimeout(waitT); if (coda.size && !document.hidden) waitT = setTimeout(prova, ms); }
  function prova() {
    if (!coda.size) return; if (!libero() || importa()) { attendi(400); return; }
    // nel frattempo può essere stato annullato, o già preso in silenzio: vale solo ciò che è vero adesso
    if (!pronta()) { quandoPronta(prova); return; }
    const R = memo.R, l = []; if (!R) return;
    const altra = leggi(); if (altra && altra.sp === st.sp) for (const id in altra.got) if (altra.got[id] > (st.got[id] || 0)) st.got[id] = altra.got[id]; // già festeggiata in un'altra finestra
    for (const [id] of coda) { const r = R[id]; if (r && !r.wait && r.lv > (st.got[id] || 0)) l.push([BY.get(id), r.lv]); } coda.clear();
    if (l.length) mostra(l);
  }
  const voce = h('div', { class: 'tr-voce', role: 'status' }); document.body.append(voce); // sempre nella pagina: un avviso creato già pieno molti lettori di schermo non lo leggono
  function mostra(l) {
    const was = l.map(([d]) => [d.id, st.got[d.id]]), T = today(); for (const [d, lv] of l) { st.got[d.id] = lv; (st.at[d.id] = st.at[d.id] || {})[lv] = T; if (!st.nu.includes(d.id)) st.nu.push(d.id); } store();
    const uno = l.length === 1, [d, lv] = l[0], k = kindOf(d, lv);
    const el = h('div', { class: 'tr-av k-' + k + (uno ? '' : ' piu') + (FX.off.matches ? ' fermo' : '') }, h('button', { type: 'button', class: 's-' + d.s, onclick: () => { const id = uno ? d.id : ''; via(); vai(id); } },
      h('span', { class: 'tr-am', 'aria-hidden': 'true' }, uno ? Array.from({ length: 10 }, (_, i) => h('i', { style: '--a:' + i * 36 + 'deg;--i:' + i % 3 })) : null, l.slice(0, 3).map(([x, v]) => medaglia(x, v))),
      h('span', { class: 'tr-at' }, h('small', {}, uno ? 'Nuova medaglia ' + DI[k] : 'Nuovi traguardi'), h('b', {}, uno ? d.nome : l.length + ' medaglie'), h('span', {}, uno ? d.cosa(d.liv[lv - 1]) : cut(l.map(x => x[0].nome).join(', '), 90)))));
    document.body.append(el); fxBuzz([10, 50, 16]);
    voce.textContent = ''; setTimeout(() => { voce.textContent = uno ? 'Nuova medaglia: ' + d.nome + ', ' + DI[k] : l.length + ' nuove medaglie: ' + l.map(x => x[0].nome).join(', '); }, 60);
    const t0 = performance.now(), me = av = { el, t: setTimeout(function fine() { if (av === me && el.matches(':focus-within')) me.t = setTimeout(fine, 1500); else via(); }, uno ? 4600 : 5400), ob: null, giu: null };
    // se parte un'altra festa o compare un messaggio questo cartellino lascia il posto; se non si è fatto in tempo a leggerlo torna dopo
    me.giu = () => { if (av !== me) return; if (performance.now() - t0 < 1400) { for (const [id, g] of was) { st.got[id] = g; const v = l.find(x => x[0].id === id)[1]; delete st.at[id][v]; st.nu = st.nu.filter(x => x !== id); coda.set(id, v); } store(); } via(); attendi(800); };
    me.ob = new MutationObserver(() => { if (!$('toast').hidden || document.querySelector('.ww-party,.fx-confetti')) me.giu(); });
    me.ob.observe(document.body, { childList: true }); me.ob.observe($('toast'), { attributes: true, attributeFilter: ['hidden', 'class'] });
  }
  function via() {
    const a = av; if (!a) return; av = null; clearTimeout(a.t); a.ob.disconnect(); a.el.classList.add('fuori'); setTimeout(() => a.el.remove(), FX.off.matches ? 0 : 220); attendi(700);
  }
  function vai(id) {
    openSheet({ type: 'numeri', tab: 'traguardi', year: +today().slice(0, 4), tr: id, trT: performance.now(), trAt: 1, trV: id ? 1 : 0 });
  }
  const open0 = openSheet; openSheet = function () { if (av) av.giu(); return open0.apply(this, arguments); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (av) av.giu(); } else attendi(1200); });

  window.Traguardi = { calc: dati, open: id => vai(id || ''), get ms() { return calcMs; }, get passo() { return passoMs; }, n: DEF.length };
  chkT = setTimeout(check, 3000);
} catch (e) { console.error('traguardi', e); } })();
