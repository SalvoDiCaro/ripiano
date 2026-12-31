/* Ripiano: calendario delle uscite (Serie > In uscita). Caricato dopo app.js, extra.js e standalone.js.
   - Elenco / Calendario: la scelta resta su questo telefono (ripiano.calendario.vista). L'elenco è quello di app.js, qui si aggiunge la testata.
   - Solo date vere: quelle di seasons[].dates; senza elenco, il primo episodio alla data di inizio e l'ultimo a quella di fine.
     Le date stimate dell'elenco ("data stimata") qui e nel file .ics non entrano mai.
   - "Aggiungi al calendario del telefono": file .ics (RFC 5545) di una serie (dalla sua scheda) o di più serie (scheda calics). */
(() => {
  'use strict';
  try {
    if (typeof VIEWS === 'undefined' || typeof VIEWS.uscita !== 'function') return;
    const KEY = 'ripiano.calendario.vista';
    const MESE = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
    const GG = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
    // cur null = mese di oggi (così a Capodanno la vista passa da sola a gennaio); sel null = giorno scelto da noi
    const st = { mode: 'elenco', cur: null, sel: null, day: '' };
    let G = null, ctl = null, heard = false; // dito in corso e calendario a schermo: stanno fuori dal disegno, così un aggiornamento dall'altro telefono non interrompe il gesto
    try { if (localStorage.getItem(KEY) === 'calendario') st.mode = 'calendario'; } catch (e) {}

    // ---------- date: sempre stringhe AAAA-MM-GG del calendario locale, mai istanti ----------
    const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parse(s)) === s;
    const ymOf = d => d.slice(0, 7);
    const ymAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number), k = y * 12 + m - 1 + n; return String(Math.floor(k / 12)).padStart(4, '0') + '-' + pad(k % 12 + 1); };
    const monthName = ym => MESE[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4);
    const longDay = (d, year) => { const p = parse(d); return GG[p.getDay()] + ' ' + p.getDate() + ' ' + MESE[p.getMonth()] + (year || p.getFullYear() !== new Date().getFullYear() ? ' ' + p.getFullYear() : ''); };
    const near = (d, n) => n < 60 ? longDay(d).replace(/ \d{4}$/, '') : longDay(d); // a pochi giorni l'anno è superfluo, anche a Capodanno
    const rel = (d, t) => { const n = days(t, d); return n === 0 ? 'oggi' : n === 1 ? 'domani' : n === -1 ? 'ieri' : n > 0 ? 'tra ' + n + ' giorni' : -n + ' giorni fa'; };
    const many = (n, a, b) => n + ' ' + (n === 1 ? a : b);
    const isArr = Array.isArray;

    // ---------- uscite di una serie: un gruppo per stagione e giorno ----------
    const memo = new WeakMap();
    function groupsOf(s) {
      const m = memo.get(s); if (m && m.s === s.seasons && m.w === s.watched) return m.v;
      const out = [];
      for (const se of isArr(s.seasons) ? s.seasons : []) {
        const n = se && se.eps | 0; if (!(n > 0)) continue;
        const by = new Map(), put = (i, d) => { if (!isDay(d)) return; const g = by.get(d); if (g) g.push(i + 1); else by.set(d, [i + 1]); };
        let only = false;
        if (isArr(se.dates) && se.dates.some(isDay)) for (let i = 0; i < n; i++) put(i, se.dates[i]);
        else if (isDay(se.start)) {
          if (se.end === se.start) for (let i = 0; i < n; i++) put(i, se.start); // stagione uscita tutta insieme
          else { put(0, se.start); if (n > 1 && isDay(se.end) && se.end > se.start) put(n - 1, se.end); only = n > 1; }
        } else put(n - 1, se.end);
        const w = wstr(s, se);
        for (const [date, eps] of by) out.push({ id: s.id, date, s: se.n, eps, seen: eps.filter(e => w[e - 1] === '1').length, only: only && eps[0] === 1 });
      }
      memo.set(s, { s: s.seasons, w: s.watched, v: out }); return out;
    }
    // "E4", "E1-8", "E1, E3-5"
    function epText(g) {
      const r = []; for (const e of g.eps) { const l = r[r.length - 1]; if (l && l[1] === e - 1) l[1] = e; else r.push([e, e]); }
      return 'S' + g.s + ' · ' + r.map(([a, b]) => 'E' + a + (b > a ? '-' + b : '')).join(', ');
    }
    const followed = () => Object.values(S.shows).filter(s => s && s.hold !== 'stop'); // le abbandonate non escono, quelle in pausa restano come nell'elenco
    const byShow = (a, b) => (a.hold === 'pausa') - (b.hold === 'pausa') || (b.last || 0) - (a.last || 0) || String(a.title).localeCompare(String(b.title), 'it');
    function dayMap() {
      const map = new Map(), rows = followed().sort(byShow);
      for (const s of rows) for (const g of groupsOf(s)) { const l = map.get(g.date); if (l) l.push(g); else map.set(g.date, [g]); }
      return map;
    }
    const future = (s, t) => groupsOf(s).filter(g => g.date >= t && g.seen < g.eps.length);
    function nextOut(t) {
      let best = null;
      for (const pass of ['', 'pausa']) { // una serie in pausa vale solo se non c'è altro in arrivo
        for (const s of followed().filter(x => (x.hold === 'pausa' ? 'pausa' : '') === pass).sort(byShow)) for (const g of future(s, t)) {
          if (!best || g.date < best.date) best = { date: g.date, list: [g] }; else if (g.date === best.date) best.list.push(g);
        }
        if (best) break;
      }
      return best;
    }

    // ---------- pezzi ----------
    const NS = 'http://www.w3.org/2000/svg';
    const icon = (...d) => { const s = document.createElementNS(NS, 'svg'); for (const [k, v] of [['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2.2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) s.setAttribute(k, v); for (const x of d) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', x); s.append(p); } return s; };
    const ICAL = () => icon('M4 6.5h16V20H4z', 'M8 3.5v4M16 3.5v4', 'M12 10.5v6M9 13.5h6');
    const openShow = id => openSheet({ type: 'show', id });
    const still = () => FX.off.matches || document.hidden;
    const cover = s => { try { return showCover(s); } catch (e) { return null; } };
    const exportBtn = () => h('button', { class: 'btn ghost cal-exp', type: 'button', onclick: openExport }, ICAL(), 'Aggiungi al calendario del telefono');

    // ---------- riquadro "Prossima uscita": i fogli si strappano fino al giorno giusto ----------
    const hero = { id: '', n: null, t0: 0, from: 0 };
    const LEAF = 260, TEAR = 620;
    const leafFace = n => [h('i', { class: 'cal-leaf-top' }), h('b', { class: 'num' + (n > 999 ? ' xs' : n > 99 ? ' sm' : '') + (n ? '' : ' w') }, n || 'Oggi'), h('small', {}, n === 0 ? fmtDate(today()).split(' ').slice(0, 2).join(' ') : n === 1 ? 'giorno' : 'giorni')];
    function heroBox(t) {
      const nx = nextOut(t); if (!nx) return null;
      const g = nx.list[0], s = S.shows[g.id], n = days(t, nx.date), key = g.id + ':' + g.s + ':' + g.eps[0] + ':' + nx.date, now = performance.now();
      if (hero.id !== key || hero.n !== n) { hero.from = hero.id === key && hero.n > n ? Math.min(3, hero.n - n) : 3; hero.id = key; hero.n = n; hero.t0 = still() ? -1e9 : now; }
      const el = now - hero.t0, tile = h('span', { class: 'cal-tile', 'aria-hidden': 'true' }, h('span', { class: 'cal-leaf base' }, leafFace(n)));
      const run = el < hero.from * LEAF + TEAR + 500;
      if (run) {
        for (let k = 1; k <= hero.from; k++) { const d = (hero.from - k) * LEAF + 200 - el; if (d + TEAR > 0) tile.append(h('span', { class: 'cal-leaf tear', style: '--d:' + Math.round(d) + 'ms;--z:' + (k % 2 ? 1 : -1) }, leafFace(n + k))); }
        tile.style.setProperty('--d', Math.round(hero.from * LEAF + 120 - el) + 'ms'); tile.classList.add('run');
        setTimeout(() => { tile.classList.remove('run'); tile.querySelectorAll('.tear').forEach(x => x.remove()); }, hero.from * LEAF + TEAR + 560 - el);
      }
      const others = [...new Set(nx.list.map(x => x.id))].filter(id => id !== g.id).map(id => S.shows[id]), cov = cover(s), when = n === 0 ? 'esce oggi' : n === 1 ? 'domani' : 'tra ' + n + ' giorni';
      const mine = nx.list.filter(x => x.id === g.id).map(epText).join(', ');
      const box = h('section', { class: 'cal-hero' + (n === 0 ? ' now' : ''), 'aria-label': 'Prossima uscita' },
        h('button', { class: 'cal-hero-main', type: 'button', 'aria-label': 'Prossima uscita: ' + s.title + ', ' + mine + ', ' + when + ', ' + longDay(nx.date) + '. Apri la serie', onclick: () => openShow(s.id) }, tile,
          h('span', { class: 'cal-hero-tx' }, h('span', { class: 'cal-eye' }, n === 0 ? 'Esce oggi' : 'Prossima uscita'), h('span', { class: 'cal-hero-t' }, s.title), h('span', { class: 'cal-hero-m num' }, h('strong', {}, mine), ' · ' + (n === 1 ? 'domani, ' : '') + near(nx.date, n), s.hold === 'pausa' ? ' · in pausa' : '')), cov),
        others.length ? h('button', { class: 'cal-hero-more', type: 'button', onclick: () => { st.cur = ymOf(nx.date) === ymOf(t) ? null : ymOf(nx.date); st.sel = nx.date; setMode('calendario', true); } }, h('span', {}, 'Lo stesso giorno: ', h('strong', {}, others[0].title), others.length > 1 ? ' e ' + (others.length === 2 ? 'un\'altra' : 'altre ' + (others.length - 1)) : '')) : null);
      if (cov) { const hue = cov.style.getPropertyValue('--h'); if (hue) box.style.setProperty('--h', hue); }
      return box;
    }

    // ---------- interruttore ----------
    function setMode(m, show) {
      const was = st.mode; st.mode = m; try { localStorage.setItem(KEY, m); } catch (e) {}
      if (was === m && !show) return;
      render(); const root = $('view');
      if (was !== m && !still() && root.animate) {
        const pill = root.querySelector('.cal-pill'); if (pill && pill.animate) pill.animate([{ transform: m === 'calendario' ? 'none' : 'translateX(100%)' }, { transform: m === 'calendario' ? 'translateX(100%)' : 'none' }], { duration: 320, easing: EASE });
        let i = 0; for (const c of root.children) { if (c.matches('.cal-head,.cal-hero')) continue; if (i > 7) break; c.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i++ * 35, easing: EASE, fill: 'backwards' }); }
        const box = root.querySelector('.cal-pane'); if (box) box.classList.add('pop');
      }
      if (show) toPanel(root.querySelector('.cal-panel'), root.querySelector('.cal-d[aria-pressed="true"]'));
    }
    const headBar = () => h('div', { class: 'cal-head' },
      h('div', { class: 'cal-tog', role: 'group', 'aria-label': 'Come vedere le uscite', 'data-m': st.mode }, h('i', { class: 'cal-pill', 'aria-hidden': 'true' }),
        [['elenco', 'Elenco'], ['calendario', 'Calendario']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': st.mode === k ? 'true' : 'false', onclick: () => setMode(k) }, l))),
      h('button', { class: 'cal-ico', type: 'button', 'aria-label': 'Porta le uscite nel calendario del telefono', onclick: openExport }, ICAL()));

    // ---------- calendario ----------
    // porta in vista le uscite del giorno, senza far sparire il giorno appena toccato
    function toPanel(p, day) {
      const m = $('main'); if (!p || !m) return;
      const r = p.getBoundingClientRect(), b = m.getBoundingClientRect(), need = Math.min(Math.min(r.bottom, r.top + 150) - b.bottom + 12, (day || p).getBoundingClientRect().top - b.top - 8); if (need <= 0) return;
      try { m.scrollTo({ top: m.scrollTop + need, behavior: still() ? 'auto' : 'smooth' }); } catch (e) { m.scrollTop += need; }
    }
    // solo in verticale: scrollIntoView sposterebbe anche il mese che sta entrando di lato
    function see(el) {
      const m = $('main'), r = el.getBoundingClientRect(), b = m.getBoundingClientRect();
      if (r.top < b.top + 8) m.scrollTop -= b.top + 8 - r.top; else if (r.bottom > b.bottom - 8) m.scrollTop += r.bottom - b.bottom + 8;
    }
    // giorno mostrato accanto alla griglia: quello toccato, altrimenti oggi o la prima uscita utile del mese
    function selOf(ym, map, t) {
      if (st.sel && ymOf(st.sel) === ym) return st.sel;
      const ds = [...map.keys()].filter(d => ymOf(d) === ym).sort(), now = ymOf(t) === ym;
      return now ? ds.find(d => d >= t) || t : ds[0] || null;
    }
    function calendar(t) {
      const map = dayMap(), keys = [...map.keys()].sort(), now = ymOf(t);
      const lo = keys.length && ymOf(keys[0]) < now ? ymOf(keys[0]) : now, hi = keys.length && ymOf(keys[keys.length - 1]) > now ? ymOf(keys[keys.length - 1]) : now;
      if (st.day && st.day < t && st.sel && st.sel >= st.day && st.sel < t) st.sel = null; // passata la mezzanotte, la scelta di ieri non resta
      st.day = t;
      const ok = ym => ym >= lo && ym <= hi, cur = () => st.cur || now;
      if (st.cur && !ok(st.cur)) st.cur = st.sel = null;
      const protos = new Map(), mini = id => { if (!protos.has(id)) protos.set(id, cover(S.shows[id])); const p = protos.get(id); return p ? p.cloneNode(true) : h('span', { class: 'cal-dot' }); };

      function cell(d, ym, sel) {
        const gs = map.get(d) || [], out = ymOf(d) !== ym, ids = [...new Set(gs.map(g => g.id))], n = gs.reduce((a, g) => a + g.eps.length, 0), seen = n > 0 && gs.every(g => g.seen === g.eps.length), k = Math.min(ids.length, 2);
        const lab = longDay(d) + (d === t ? ', oggi' : '') + (n ? ': ' + many(n, 'episodio', 'episodi') + ' di ' + ids.slice(0, 3).map(id => S.shows[id].title).join(', ') + (ids.length > 3 ? ids.length === 4 ? ' e un\'altra' : ' e altre ' + (ids.length - 3) : '') + (seen ? ', già visti' : '') : ', nessuna uscita');
        return h('button', { id: out ? null : 'cal-' + d, class: 'cal-d num' + (out ? ' out' : '') + (d === t ? ' today' : '') + (seen ? ' seen' : '') + (n ? ' has' : ''), type: 'button', 'data-d': d, disabled: out && !ok(ymOf(d)), tabindex: d === sel && !out ? '0' : '-1', 'aria-pressed': d === sel ? 'true' : 'false', 'aria-current': d === t ? 'date' : null, 'aria-label': lab, onclick: () => pick(d) },
          h('span', { class: 'cal-n' }, +d.slice(8)),
          n ? h('span', { class: 'cal-cs c' + k, 'aria-hidden': 'true' }, ids.slice(0, 2).map(mini), n > k ? h('em', {}, n > 99 ? '99+' : n) : null) : null);
      }
      function pane(ym) {
        const first = ym + '-01', from = addDays(first, -((parse(first).getDay() + 6) % 7)), sel = selOf(ym, map, t), p = h('div', { class: 'cal-pane', 'data-ym': ym });
        const n = days(from, ymAdd(ym, 1) + '-01') > 35 ? 42 : 35; // sei settimane solo quando servono
        for (let i = 0; i < n; i++) { const c = cell(addDays(from, i), ym, sel); c.style.setProperty('--k', i); p.append(c); }
        if (!p.querySelector('[tabindex="0"]')) p.querySelector('.cal-d:not(.out)').tabIndex = 0;
        return p;
      }
      const title = h('h2', { class: 'cal-mt', 'aria-live': 'polite' }), prev = h('button', { class: 'cal-ico', type: 'button', 'aria-label': 'Mese precedente', onclick: () => go(-1) }, icon('M14.5 5.5L8 12l6.5 6.5')), next = h('button', { class: 'cal-ico', type: 'button', 'aria-label': 'Mese successivo', onclick: () => go(1) }, icon('M9.5 5.5L16 12l-6.5 6.5'));
      const back = h('button', { class: 'cal-back', type: 'button', onclick: () => jump(now, t) }, 'Oggi');
      const track = h('div', { class: 'cal-track' }, pane(cur())), vp = h('div', { class: 'cal-vp', role: 'group', 'aria-label': 'Giorni del mese' }, track), panel = h('section', { class: 'cal-panel' });

      function heading() { const ym = cur(); title.textContent = monthName(ym); prev.disabled = !ok(ymAdd(ym, -1)); next.disabled = !ok(ymAdd(ym, 1)); back.hidden = ym === now; }
      function fill(dir) {
        const ym = cur(), d = selOf(ym, map, t), gs = d && map.get(d) || [], kids = [];
        const inMonth = keys.some(k => ymOf(k) === ym);
        if (d) kids.push(h('h2', { class: 'sec cal-dt' }, near(d, Math.abs(days(t, d))), h('span', {}, rel(d, t))));
        const byId = new Map(); for (const g of gs) { const l = byId.get(g.id); if (l) l.push(g); else byId.set(g.id, [g]); }
        if (gs.length) kids.push(h('div', { class: 'list' }, [...byId].map(([id, l]) => {
          const s = S.shows[id], n = l.reduce((a, g) => a + g.eps.length, 0), seen = l.reduce((a, g) => a + g.seen, 0);
          const state = seen === n ? (n > 1 ? 'visti' : 'visto') : d <= t ? (seen ? n - seen + ' da vedere' : 'da vedere') : '';
          return h('div', { class: 'card' }, cover(s), h('button', { class: 'main', type: 'button', 'aria-label': 'Apri ' + s.title + ', ' + l.map(epText).join(', '), onclick: () => openShow(id) }, h('span', { class: 't' }, s.title),
            h('span', { class: 'm num' }, h('strong', {}, l.map(epText).join(', ')), n > 1 ? ' · ' + n + ' episodi' : '', state ? ' · ' + state : '', s.hold === 'pausa' ? ' · in pausa' : ''),
            l.some(g => g.only) && d >= t ? h('span', { class: 'm' }, 'Inizio stagione. Per gli altri episodi manca ancora la data esatta.') : s.network ? h('span', { class: 'm' }, s.network) : null));
        })));
        else {
          const to = inMonth ? null : keys.map(ymOf).find(k => k > ym) || keys.map(ymOf).reverse().find(k => k < ym);
          kids.push(h('p', { class: 'note' }, inMonth ? (d === t ? 'Oggi non esce niente.' : 'Nessuna uscita in questo giorno.') : 'Nessuna uscita con una data certa in questo mese.'));
          if (to) kids.push(h('button', { class: 'btn ghost small', type: 'button', onclick: () => jump(to) }, 'Vai a ' + monthName(to)));
        }
        panel.replaceChildren(...kids);
        if (dir != null && !still() && panel.animate) panel.animate([{ opacity: 0, transform: dir ? 'translateX(' + dir * 24 + 'px)' : 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
      }
      function mark(p) {
        const sel = selOf(cur(), map, t);
        for (const c of p.children) { const on = c.dataset.d === sel; c.setAttribute('aria-pressed', on ? 'true' : 'false'); c.tabIndex = on && !c.classList.contains('out') ? 0 : -1; }
      }
      function pick(d, keys) {
        const ym = ymOf(d); st.sel = d;
        if (ym !== cur()) { jump(ym, d); return; }
        settle(); mark(track.firstElementChild); fill(0); if (!keys) { fxBuzz(6); toPanel(panel, track.querySelector('[aria-pressed="true"]')); }
      }
      // ---------- passaggio di mese: il pannello accanto entra di lato; lo stato cambia subito, così un ridisegno a metà mostra il mese giusto ----------
      let settleFn = null;
      const settle = () => { if (settleFn) settleFn(); };
      const side = (p, dir) => { p.classList.add('side'); p.style.transform = 'translateX(' + dir * 100 + '%)'; };
      function slide(ym, dir, from, ready) {
        const old = track.firstElementChild, fresh = ready || pane(ym), W = vp.clientWidth || 1;
        for (const c of [...track.children]) if (c !== old && c !== fresh) c.remove();
        if (!ready) { side(fresh, dir); if (!still()) fresh.classList.add('pop'); track.append(fresh); }
        // il mese nuovo dà subito l'altezza (cinque o sei settimane), quello che esce gli sta sopra
        old.classList.add('side'); fresh.classList.remove('side');
        const a = document.activeElement, had = old.contains(a) || a === back || panel.contains(a);
        mark(fresh); heading(); fill(dir);
        let an = null, tm = 0;
        const end = settleFn = () => { settleFn = null; clearTimeout(tm); if (an) { an.onfinish = null; an.cancel(); } old.remove(); fresh.classList.remove('side'); fresh.style.transform = ''; track.style.transform = ''; };
        if (had || a && a.disabled) { const f = fresh.querySelector('[tabindex="0"]'); if (f) f.focus({ preventScroll: true }); } // anche quando il comando usato sparisce o si spegne
        if (still() || !track.animate) { end(); return; }
        const left = Math.max(.35, 1 - Math.abs(from || 0) / W), ms = Math.round(340 * left);
        track.style.transform = 'translateX(' + -dir * 100 + '%)';
        an = track.animate([{ transform: 'translateX(' + (from || 0) + 'px)' }, { transform: 'translateX(' + -dir * W + 'px)' }], { duration: ms, easing: EASE }); an.onfinish = end; tm = setTimeout(end, ms + 120);
      }
      function setCur(ym, d) { st.cur = ym === now ? null : ym; st.sel = d || null; }
      function jump(ym, d) { settle(); const was = cur(); if (!ok(ym)) return; setCur(ym, d); if (ym === was) { mark(track.firstElementChild); fill(0); return; } slide(ym, ym > was ? 1 : -1); }
      function go(dir, from, ready) { settle(); const ym = ymAdd(cur(), dir); if (!ok(ym)) return; setCur(ym); slide(ym, dir, from, ready); }

      // ---------- dito: si segue in orizzontale, lo scorrimento verticale resta del browser (touch-action: pan-y) ----------
      let dragAt = -1e9;
      function follow() { // mette mese e vicino dove li tiene il dito
        const g = G, dir = g.dx < 0 ? 1 : -1, ym = ymAdd(cur(), dir), can = ok(ym);
        if (g.p && (!can || g.p.dataset.ym !== ym || g.p.parentNode !== track)) { g.p.remove(); g.p = null; }
        if (can && !g.p) { g.p = pane(ym); side(g.p, dir); track.append(g.p); }
        g.tx = can ? g.dx : g.dx * .22; track.style.transform = 'translateX(' + g.tx + 'px)';
      }
      function move(e) {
        const g = G; if (!g || e.pointerId !== g.id) return;
        if (!e.buttons) { drop(e); return; } // rilasciato dove non potevamo sentirlo
        const dx = e.clientX - g.x, dy = e.clientY - g.y;
        if (!g.on) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { G = null; return; }
          if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
          settle(); g.on = true; g.x += dx > 0 ? 9 : -9;
        }
        if (g.vp !== vp) { g.vp = vp; try { vp.setPointerCapture(e.pointerId); } catch (x) {} }
        g.dx = e.clientX - g.x;
        const dt = e.timeStamp - g.pt; if (dt > 0) { g.v = .6 * g.v + .4 * (e.clientX - g.px) / dt; g.px = e.clientX; g.pt = e.timeStamp; }
        follow();
      }
      function drop(e) {
        const q = G; if (!q || e.pointerId !== q.id) return; G = null; if (!q.on) return;
        dragAt = performance.now(); settle();
        const W = vp.clientWidth || 1, dir = q.dx < 0 ? 1 : -1, v = e.timeStamp - q.pt > 90 ? 0 : q.v, far = Math.abs(q.dx) > W * .28 && v * dir < .2, fast = Math.abs(v) > .35 && v * dir < 0 && Math.abs(q.dx) > 18;
        const p = q.p && q.p.parentNode === track && q.p.dataset.ym === ymAdd(cur(), dir) ? q.p : null;
        if (e.type === 'pointerup' && p && (far || fast)) { fxBuzz(6); go(dir, q.tx, p); return; }
        track.style.transform = ''; const gone = () => { if (q.p) q.p.remove(); };
        if (still() || !track.animate) { gone(); return; }
        const an = track.animate([{ transform: 'translateX(' + (q.tx || 0) + 'px)' }, { transform: 'none' }], { duration: 260, easing: EASE });
        const tm = setTimeout(() => settleFn === end && end(), 380), end = settleFn = () => { settleFn = null; clearTimeout(tm); an.onfinish = null; an.cancel(); gone(); }; an.onfinish = end;
      }
      // dopo un ridisegno gli eventi possono arrivare ancora al vecchio riquadro (Safari) o già a quello nuovo (Chrome): entrambi parlano al calendario a schermo
      ctl = { move, drop };
      vp.addEventListener('pointerdown', e => { if (e.button || !e.isPrimary) return; G = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, on: false, px: e.clientX, pt: e.timeStamp, v: 0 }; });
      vp.addEventListener('pointermove', e => ctl.move(e)); for (const n of ['pointerup', 'pointercancel']) vp.addEventListener(n, e => ctl.drop(e));
      if (!heard) { heard = true; for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, e => { if (G && ctl) ctl.drop(e); }); } // il dito può alzarsi su altro, se un aggiornamento ha spostato il calendario a gesto aperto
      vp.addEventListener('click', e => { if (e.detail > 0 && performance.now() - dragAt < 120) { e.preventDefault(); e.stopPropagation(); } }, true); // fine di uno scorrimento, non un tocco
      vp.addEventListener('keydown', e => {
        const c = e.target.closest && e.target.closest('.cal-d'); if (!c || e.altKey || e.ctrlKey || e.metaKey) return;
        const wd = (parse(c.dataset.d).getDay() + 6) % 7, step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -wd, End: 6 - wd }[e.key];
        if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); go(e.key === 'PageUp' ? -1 : 1); }
        else if (step != null) {
          e.preventDefault(); const d = addDays(c.dataset.d, step); if (!step || !ok(ymOf(d))) return;
          pick(d, true); const f = vp.querySelector('.cal-pane:last-child [data-d="' + d + '"]'); if (f) f.focus({ preventScroll: true });
        } else return;
        if (vp.contains(document.activeElement)) see(document.activeElement);
      });
      heading(); fill(null); if (G && G.on) { G.p = null; follow(); }
      return [h('div', { class: 'cal-duo' }, h('div', { class: 'cal-box' }, h('div', { class: 'cal-bar' }, prev, h('div', { class: 'cal-mid' }, title, back), next),
        h('div', { class: 'cal-w', 'aria-hidden': 'true' }, ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => h('span', {}, x))), vp), panel)];
    }

    // serie con episodi in arrivo ma senza nessuna data certa: restano nell'elenco, qui lo si dice
    const undated = t => followed().filter(s => !future(s, t).length && s.status !== 'ended' && (summary(s).coming.length || s.next)).length;

    const list0 = VIEWS.uscita;
    VIEWS.uscita = root => {
      let parts = null;
      try {
        const t = today();
        if (followed().some(s => groupsOf(s).length)) { parts = [headBar(), heroBox(t)]; if (st.mode === 'calendario') parts.push(...calendar(t)); }
        if (parts && st.mode === 'calendario') {
          const u = undated(t), run = Object.values(S.shows).some(s => s.status !== 'ended' && s.hold !== 'stop');
          parts.push(exportBtn(),
            run ? h('div', { class: 'bar' }, h('button', { class: 'btn ghost', style: 'flex:1', id: 'refresh-all', disabled: !!refreshing, onclick: refreshAll }, refreshing ? [h('span', { class: 'spin' }), refreshing] : 'Aggiorna le date delle serie in corso')) : null,
            u ? h('button', { class: 'cal-more', type: 'button', onclick: () => setMode('elenco') }, many(u, 'serie aspetta', 'serie aspettano') + ' una data certa: vedi l\'elenco') : null,
            h('p', { class: 'note' }, 'Solo date certe, quelle della prima messa in onda originale.'));
        }
      } catch (e) { parts = null; try { console.warn('calendario', e); } catch (x) {} }
      if (parts) root.append(...parts.filter(Boolean));
      if (!parts || st.mode !== 'calendario') list0(root);
    };

    // ---------- file .ics (RFC 5545) ----------
    const enc = new TextEncoder(), bytes = s => enc.encode(s).length;
    const txt = s => String(s == null ? '' : s).replace(/\r\n?|\n/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    // righe di 75 ottetti al massimo, senza spezzare un carattere; le continuazioni cominciano con uno spazio, che conta
    function fold(line) {
      let out = '', n = 0;
      for (const c of line) { const b = bytes(c); if (n + b > 75) { out += '\r\n '; n = 1; } out += c; n += b; }
      return out;
    }
    const uidPart = s => String(s).replace(/[^A-Za-z0-9]/g, c => '-' + c.codePointAt(0).toString(16) + '-');
    const compact = d => d.replace(/-/g, '');
    // Un evento per serie, stagione e giorno. L'UID dipende dal primo episodio del gruppo, non dalla data: se la data cambia, il calendario aggiorna l'evento invece di raddoppiarlo.
    function events(ids, t) {
      const out = [];
      for (const id of ids) { const s = S.shows[id]; if (!s) continue; for (const g of future(s, t)) out.push({ g, s, uid: 'ripiano-' + uidPart(id) + '-s' + g.s + 'e' + g.eps[0] + '@ripiano' }); }
      return out.sort((a, b) => a.g.date < b.g.date ? -1 : a.g.date > b.g.date ? 1 : 0);
    }
    function ics(ids, t) {
      const now = new Date(), stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ripiano//Uscite serie TV//IT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Ripiano'];
      const ev = events(ids, t || today());
      for (const { g, s, uid } of ev) {
        const desc = [g.eps.length > 1 ? g.eps.length + ' episodi in uscita' : '', s.network || '', g.only ? 'Inizio stagione' : '', 'Data della prima messa in onda originale'].filter(Boolean).join('\n');
        L.push('BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stamp, 'SEQUENCE:' + Math.floor(now / 6e4), 'DTSTART;VALUE=DATE:' + compact(g.date), 'DTEND;VALUE=DATE:' + compact(addDays(g.date, 1)),
          'SUMMARY:' + txt(s.title + ' ' + epText(g)), 'DESCRIPTION:' + txt(desc), 'TRANSP:TRANSPARENT', 'END:VEVENT');
      }
      L.push('END:VCALENDAR'); return { text: L.map(fold).join('\r\n') + '\r\n', n: ev.length };
    }
    const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    let sharing = false;
    function download(text, name) {
      const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' })), download: name });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
    async function send(ids) {
      if (sharing) return;
      const r = ics(ids); if (!r.n) { toast('Nessuna uscita con una data certa.'); return; }
      const one = ids.length === 1 && S.shows[ids[0]], slug = one ? norm(one.title).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') : '', name = 'ripiano-' + (slug || 'uscite') + '.ics';
      if (isIOS() && navigator.share && navigator.canShare) {
        sharing = true;
        try {
          const f = new File([r.text], name, { type: 'text/calendar' });
          if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; }
        } catch (e) { if (e && (e.name === 'AbortError' || e.name === 'InvalidStateError')) return; } // chiusa da chi usa l'app; per ogni altro errore si scarica
        finally { sharing = false; }
      }
      download(r.text, name);
      toast('File scaricato: aprilo per aggiungere ' + (r.n === 1 ? 'l\'uscita' : 'le ' + r.n + ' uscite') + ' al calendario.');
    }

    // ---------- scheda: quali serie portare nel calendario ----------
    function openExport() { openSheet({ type: 'calics', off: {} }); }
    SHEETS.calics = body => {
      $('sheet-title').textContent = 'Nel calendario del telefono';
      const t = today(), off = sheet.off || (sheet.off = {}), rows = followed().map(s => ({ s, l: future(s, t) })).filter(r => r.l.length).sort((a, b) => byShow(a.s, b.s));
      if (!rows.length) { body.append(h('p', {}, 'Nessuna delle tue serie ha uscite con una data certa.'), h('p', { class: 'note' }, 'Aggiorna le date da In uscita: appena vengono annunciate, le trovi qui.')); return; }
      const isOn = s => off[s.id] === undefined ? s.hold !== 'pausa' : !off[s.id]; // quelle in pausa si aggiungono solo se scelte
      const btn = h('button', { class: 'btn', type: 'button', 'data-k': 'calgo', onclick: () => send(rows.filter(r => isOn(r.s)).map(r => r.s.id)) }), all = h('button', { class: 'btn ghost small', type: 'button', 'data-k': 'calall', onclick: () => { const v = rows.every(r => isOn(r.s)); for (const r of rows) off[r.s.id] = v; renderSheet(); } });
      const draw = () => { const n = rows.reduce((a, r) => a + (isOn(r.s) ? r.l.length : 0), 0); btn.disabled = !n; btn.replaceChildren(ICAL(), n ? 'Aggiungi ' + many(n, 'uscita', 'uscite') : 'Scegli almeno una serie'); all.textContent = rows.every(r => isOn(r.s)) ? 'Togli tutte' : 'Scegli tutte'; };
      body.append(h('p', { class: 'note' }, 'Ogni uscita diventa un evento di tutto il giorno. Se una data cambia, ripeti da qui: gli eventi mantengono lo stesso codice, così il calendario può aggiornarli.'),
        rows.length > 1 ? h('div', { class: 'row' }, all) : '',
        h('div', { class: 'cal-pick' }, rows.map(({ s, l }) => { const d = l.reduce((a, g) => g.date < a ? g.date : a, l[0].date);
          return h('label', { class: 'cal-row' }, h('input', { type: 'checkbox', 'data-k': 'cal-' + s.id, checked: isOn(s), onchange: e => { off[s.id] = !e.target.checked; draw(); } }), h('span', {}, h('b', {}, s.title), h('small', { class: 'num' }, (l.length === 1 ? '' : l.length + ' uscite, la prima ') + near(d, days(t, d)) + (s.hold === 'pausa' ? ' · in pausa' : '')))); })),
        btn, h('p', { class: 'note' }, isIOS() ? 'Scegli Calendario nel foglio di condivisione, oppure salva il file e aprilo.' : 'Il telefono scarica un file: aprilo e scegli il calendario.'));
      draw();
    };

    // nella scheda della serie: solo le sue uscite
    HOOKS.show.push((body, show) => {
      try {
        if (show.hold === 'stop' || !future(show, today()).length) return;
        const u = body.querySelector('[data-k="upd"]'), row = u && u.parentNode, b = h('button', { class: 'btn ghost small', type: 'button', 'data-k': 'calone', onclick: () => send([show.id]) }, ICAL(), 'Aggiungi al calendario del telefono');
        if (row) row.prepend(b); else body.append(b);
      } catch (e) {}
    });

    window.Calendario = { ics, groupsOf, nextOut, fold, state: st };
  } catch (e) { try { console.warn('calendario', e); } catch (x) {} }
})();
