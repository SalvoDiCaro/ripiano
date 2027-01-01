/* stasera: "Cosa guardiamo stasera?".
   Due modi: "Decidi tu" (sorteggio) e "Scegliamo insieme" (mazzo di carte, prima uno poi l'altro, alla fine i sì in comune).
   La serata in corso sta solo su questo telefono (localStorage ripiano.stasera.v1). Il DOM della scheda è un nodo unico (root) che a ogni
   ridisegno viene riattaccato com'è: un aggiornamento dall'altro telefono non interrompe un trascinamento né un'animazione. Per questo il
   movimento è fatto con Web Animations (il tempo continua) o con la fisica in requestAnimationFrame, mai con @keyframes (ripartirebbero). */
(() => {
  try {
    const KEY = 'ripiano.stasera.v1', PREF = 'ripiano.stasera.pref';
    const DECK = 12, SHORT = 8, FILL = 10; // carte per giro; sotto SHORT titoli propri si completa col catalogo fino a FILL
    const LIVE = 6 * 36e5, DONE = 15 * 6e4; // una serata a metà si riprende per 6 ore, un risultato per 15 minuti
    const TIMES = [[30, '30 min'], [60, '1 ora'], [120, '2 ore'], [0, 'Senza limite']];
    const WHAT = [['serie', 'Serie'], ['film', 'Film'], ['both', 'Entrambi']];
    const PHASES = ['ready', 'swipe', 'done', 'pass', 'end', 'result'];
    const NS = 'http://www.w3.org/2000/svg';
    const ICO = {
      cards: ['M8.5 6.2 15 4.6a1.6 1.6 0 0 1 2 1.2l2.4 9.8a1.6 1.6 0 0 1-1.2 2L11.700 19.2a1.6 1.6 0 0 1-2-1.200L7.300 8.200a1.6 1.6 0 0 1 1.2-2Z', 'M5.600 9.500 4.900 9.900a1.600 1.600 0 0 0-.7 2.100l3.200 6.600'],
      go: ['M9 5l7 7-7 7'], back: ['M15 5l-7 7 7 7'], yes: ['M12 20s-7.500-4.600-7.500-10A4.200 4.200 0 0 1 12 7.300 4.200 4.200 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10Z'],
      no: ['M6 6l12 12', 'M18 6 6 18'], undo: ['M4 9h10a5.500 5.500 0 0 1 0 11H9', 'M8 5 4 9l4 4'], phone: ['M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z', 'M11 18h2'],
      dice: ['M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'M8.500 8.500h.01', 'M15.500 15.500h.01', 'M12 12h.01'], two: ['M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z', 'M2.500 20c0-3.600 2.900-6 6.500-6s6.500 2.400 6.500 6', 'M16 4.300a3.500 3.500 0 0 1 0 6.400', 'M18 14.500c2.100.8 3.500 2.700 3.500 5.500']
    };
    const ico = n => { const s = document.createElementNS(NS, 'svg'); for (const [k, v] of [['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) s.setAttribute(k, v); for (const d of ICO[n]) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); } return s; };
    const now = () => performance.now(), calm = () => FX.off.matches;
    const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
    const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
    const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    const mine = () => !!sheet && sheet.type === 'stasera';
    const hm = m => m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '') : m + ' min';

    // ---------- scelte e serata ----------
    const P0 = read(PREF) || {};
    const cfg = { time: TIMES.some(x => x[0] === P0.time) ? P0.time : 0, what: WHAT.some(x => x[0] === P0.what) ? P0.what : 'both', h: P0.h > 0 ? 2 : 0 }; // h: la carta di prova è già stata mostrata
    let ses = null;
    const store = () => { if (ses) { ses.t = Date.now(); write(KEY, ses); } else write(KEY, null); };
    function restore() {
      const s = read(KEY), strs = a => Array.isArray(a) && a.every(k => typeof k === 'string'), bin = a => Array.isArray(a) && a.every(v => v === 0 || v === 1);
      if (!s || s.v !== 1 || !PHASES.includes(s.phase) || !s.items || typeof s.items !== 'object') return null;
      const age = Date.now() - s.t; if (!(age >= 0 && age < (s.phase === 'end' || s.phase === 'result' ? DONE : LIVE))) return null;
      const has = a => a.every(k => { const it = s.items[k]; return it && typeof it.t === 'string' && it.k === k; });
      if (!strs(s.used)) s.used = [];
      if (s.A != null || s.phase !== 'result') { if (!strs(s.A) || !strs(s.B) || !s.A.length || s.A.length !== s.B.length || !has(s.A) || !has(s.B) || !bin(s.va) || !bin(s.vb) || s.va.length > s.A.length || s.vb.length > s.B.length) return null; }
      if (s.phase === 'result' && (!s.solo || !strs(s.solo.pool) || !has(s.solo.pool) || !strs(s.solo.left) || !s.solo.pool.includes(s.solo.pick))) return null;
      return s;
    }

    // ---------- titoli ----------
    const need = w => w === 'serie' ? ['series'] : w === 'film' ? ['films'] : ['series', 'films'];
    let waitFrom = 0;
    const onCat = () => { if (mine() && !ses) refresh(); };
    // pronto: i cataloghi che servono ci sono, oppure non arrivano (rete assente o troppo lenta): si va avanti con la propria lista
    function cats() {
      const st = need(cfg.what).map(k => { const c = loadCat(k, onCat); return c.rows ? 1 : c.err ? -1 : 0; });
      if (!waitFrom) { waitFrom = now(); setTimeout(onCat, 8100); }
      return { wait: st.includes(0) && now() - waitFrom < 8000, miss: st.some(x => x < 1) };
    }
    const rowOf = show => { try { const c = CAT.series, i = c && c.rows ? Scopri.findSeries(show) : -1; return i >= 0 ? c.rows[i] : null; } catch (e) { return null; } };
    const fit = m => !cfg.time || !m || m <= cfg.time;
    function own() {
      const out = [], Y = new Date().getFullYear(); let unk = 0;
      if (cfg.what !== 'film') {
        const L = Object.values(S.shows).filter(s => { try { return s && s.id && !onHold(s) && summary(s).next; } catch (e) { return false; } }).sort((a, b) => (b.last || b.added || 0) - (a.last || a.added || 0));
        for (const s of L) { const r = rowOf(s); out.push({ k: 'show:' + s.id, id: s.id, t: String(s.title || 'Senza titolo'), y: s.year || null, g: r ? r.g : 0, avg: r ? r.avg : 0, own: 1 }); }
      }
      if (cfg.what !== 'serie') {
        const L = Object.values(S.films).filter(f => f && f.id && f.wish).sort((a, b) => (b.t || 0) - (a.t || 0));
        for (const f of L) {
          const r = catInfo('films', f.id), m = r ? r.mins || 0 : 0; if ((f.year || (r && r.year) || 0) > Y || !fit(m)) continue;
          if (!m) unk++;
          out.push({ k: 'films:' + f.id, id: f.id, t: String(f.name || 'Senza titolo'), alt: r ? r.alt : '', y: f.year || (r && r.year) || null, g: r ? r.g : 0, avg: r ? r.avg : 0, m, own: 1 });
        }
      }
      out.unk = unk; return out;
    }
    // titoli molto votati del catalogo, non visti e non già in lista; con poco tempo i film famosi sono pochi e si scende di popolarità
    function top(kind) {
      const c = CAT[kind]; if (!c || !c.rows || !window.Scopri) return [];
      const film = kind === 'films', f = { q: '', cast: '', g: 0, gAll: false, min: 7.5, v0: 0, v1: 0, y0: 0, y1: new Date().getFullYear(), d0: film ? 1 : 0, d1: film ? cfg.time : 0, st: -1, s0: 0, s1: 0, prov: 0, unseen: true, wish: false, sort: 'w' };
      let rows = [];
      for (const v0 of [60000, 10000, 1000]) { f.v0 = v0; rows = Scopri.query(kind, f, 160).rows; if (rows.length >= 30) break; }
      return rows.map(i => c.rows[i]).filter(r => !(film && S.films[r.id] && S.films[r.id].wish)).map(r => ({ k: kind + ':' + r.id, id: r.id, t: r.name, alt: r.alt || '', y: r.year || null, g: r.g || 0, avg: r.avg || 0, m: film ? r.mins || 0 : 0, sea: film ? 0 : seriesNow(r).seasons || 0 }));
    }
    function extra(n, skip) {
      const lists = need(cfg.what).map(k => shuffle(top(k).filter(x => !skip.has(x.k)))), out = [];
      while (out.length < n && lists.some(l => l.length)) for (const l of lists) if (l.length && out.length < n) out.push(l.pop());
      return out;
    }
    function pool(max, used) {
      const skip = new Set(used || []), a = shuffle(own().filter(x => !skip.has(x.k))).slice(0, max);
      return a.length >= SHORT ? a : a.concat(extra(FILL - a.length, new Set([...skip, ...a.map(x => x.k)])));
    }
    const isShow = it => it.k.startsWith('show:');
    const facts = it => [it.alt && norm(it.alt) !== norm(it.t) ? it.alt : null, it.y, it.m ? hm(it.m) : null, it.sea ? pl(it.sea, 'stagione', 'stagioni') : null, it.avg ? 'IMDb ' + dec(it.avg) : null].filter(Boolean).join(' · ');
    function tag(it) {
      if (!it.own) return it.k.startsWith('films:') ? 'Film molto votato' : 'Serie molto votata';
      if (!isShow(it)) return 'Film da vedere';
      const s = S.shows[it.id]; let sm = null; try { sm = s ? summary(s) : null; } catch (e) {}
      return !sm || !sm.next ? 'Serie' : sm.seen ? 'Prossimo ' + code(sm.next) : 'Serie da iniziare';
    }
    const cov = it => Scopri.cover(it.t, it.y, it.g || 0, false, it.k);
    function openIt(it) {
      const s = isShow(it) ? S.shows[it.id] : null;
      if (isShow(it) && !s) { toast(it.t.slice(0, 60) + ' non è più tra le vostre serie'); return; }
      // voce di cronologia in più: Indietro dalla scheda del titolo torna alla serata (vedi window.shut più sotto)
      deep = true; leaving = 0; if (!popSkip) try { history.pushState({ sheet: 1, st: 1 }, ''); } catch (e) {}
      openSheet(s ? { type: 'show', id: it.id } : it.k.startsWith('films:') ? { type: 'item', tab: 'film', id: it.id, name: it.t, year: it.y } : { type: 'scat', id: it.id });
    }

    // ---------- impalcatura ----------
    let deep = false, twice = false, leaving = 0; // deep: è aperta una scheda arrivata dalla serata
    let root = null, live = null, cur = null, phase = '', phaseAt = -1e9, timer = 0;
    const say = t => { if (live) live.textContent = t; };
    const btn = (k, cls, label, fn, ic) => h('button', { class: cls, type: 'button', 'data-k': 'st-' + k, onclick: fn }, ic ? ico(ic) : null, label);
    const rise = (els, d) => els.filter(Boolean).forEach((el, i) => fxPlay(el, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], 380, '--e-out', (d || 0) + i * 55));
    function to(p) { if (ses) { ses.phase = p; store(); } build(p); }
    function build(p) {
      const a = document.activeElement, had = !!root && (root.contains(a) || (a === document.body && !!phase && root.isConnected)); // un pulsante spento perde il fuoco: vale come se fosse ancora qui
      clearTimeout(timer); stopDeck(); phase = p; phaseAt = now();
      root.className = 'st st-' + p; live = h('p', { class: 'st-sr', role: 'status' });
      root.replaceChildren(live);
      titleFor(p); SCREENS[p]();
      const sc = $('sheet-body').parentNode; if (sc) sc.scrollTop = 0;
      if (had) { const f = root.querySelector('[data-f]'); try { (f || $('sheet-x')).focus({ preventScroll: true }); } catch (e) {} }
    }
    const titleFor = p => { $('sheet-title').textContent = p === 'setup' || p === 'result' ? 'Cosa guardiamo stasera?' : 'Scegliamo insieme'; };
    const reset = () => { ses = null; store(); waitFrom = 0; build('setup'); };
    // a metà giro: si torna alle scelte, con la possibilità di ripensarci
    const restart = () => { const o = ses, p = phase; reset(); toast('Giro annullato', () => { ses = o; ses.phase = p; store(); if (mine()) build(p); }); };

    SHEETS.stasera = body => {
      const fresh = sheet !== cur; cur = sheet;
      if (fresh || !root) {
        root = h('div', { class: 'st' });
        // il secondo tocco di un doppio tocco non deve premere un pulsante della schermata appena arrivata
        root.addEventListener('click', e => { if (e.detail > 0 && now() - phaseAt < 380) { e.preventDefault(); e.stopPropagation(); } }, true);
        // tasto Invio tenuto premuto: una scelta sola
        root.addEventListener('keydown', e => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); });
        const old = ses; ses = (sheet.back && old) || restore(); waitFrom = 0; phase = '';
        // riaperta quando la prima persona ha finito: può averla in mano l'altra, che annullando vedrebbe da che parte rientra la carta
        if (ses && !sheet.back && !ses.two && ses.phase !== 'result' && ses.va.length && ses.va.length >= ses.A.length) { ses.phase = 'pass'; store(); }
        if (!ses && !sheet.back && cfg.what !== 'both') cfg.what = S.tab === 'film' ? 'film' : 'serie';
        body.append(root);
        try { build(ses ? ses.phase : 'setup'); } catch (e) { if (!ses) throw e; console.error(e); ses = null; store(); build('setup'); }
        return;
      }
      titleFor(phase); body.append(root);
      if (phase === 'setup') refresh();
    };
    const SCREENS = {};

    // ---------- scelta iniziale ----------
    let ui = null;
    SCREENS.setup = () => {
      const opts = (key, list, label) => h('div', { class: 'st-opts n' + list.length, role: 'group', 'aria-label': label }, list.map(([v, l]) => h('button', { class: 'st-opt', type: 'button', 'data-k': 'st-' + key + '-' + v, 'data-v': v, onclick: () => {
        if (cfg[key] === v) return; cfg[key] = v; write(PREF, cfg); if (key === 'what') waitFrom = 0; fxBuzz(5); refresh(); } }, l)));
      const mode = (k, ic, t, s, fn) => h('button', { class: 'st-mode st-mode-' + k, type: 'button', 'data-k': 'st-' + k, onclick: fn }, h('span', { class: 'st-mode-i' }, ico(ic)), h('span', { class: 'st-mode-b' }, h('strong', {}, t), h('span', {}, s)), ico('go'));
      ui = { sig: null, fan: h('div', { class: 'st-fan', 'aria-hidden': 'true' }), count: h('p', { class: 'st-count', role: 'status' }), note: h('p', { class: 'note' }),
        what: opts('what', WHAT, 'Che cosa'), time: opts('time', TIMES, 'Tempo a disposizione') };
      ui.solo = mode('solo', 'dice', 'Decidi tu', 'Un sorteggio e si parte', startSolo);
      ui.duo = mode('duo', 'two', 'Scegliamo insieme', 'Prima uno, poi l\'altro: contano i sì di entrambi', startDuo);
      const parts = [ui.fan, h('div', { class: 'st-q' }, h('h3', {}, 'Che cosa vi va?'), ui.what), h('div', { class: 'st-q' }, h('h3', {}, 'Quanto tempo avete?'), ui.time), h('div', { class: 'st-info' }, ui.count, ui.note), h('div', { class: 'st-modes' }, ui.solo, ui.duo)];
      root.append(...parts); refresh(); rise(parts.slice(1), 60);
    };
    function refresh() {
      if (phase !== 'setup' || !ui) return;
      for (const [k, el] of [['what', ui.what], ['time', ui.time]]) for (const b of el.children) b.setAttribute('aria-pressed', String(cfg[k]) === b.dataset.v ? 'true' : 'false');
      const c = cats(), a = own(), few = a.length < SHORT; if (!few && !(cfg.time && cfg.what !== 'serie')) c.wait = false; // la lista basta e non servono durate: niente attesa
      const more = few && !c.wait ? need(cfg.what).reduce((n, k) => n + top(k).length, 0) : 0, any = a.length + more > 0;
      ui.count.replaceChildren(...(c.wait ? [h('span', { class: 'spin' }), 'Preparo i titoli…']
        : !any ? ['Niente che ci stia, con queste scelte.']
          : !few ? [h('strong', {}, String(a.length)), ' titoli nella vostra lista']
            : a.length ? [h('strong', {}, String(a.length)), (a.length === 1 ? ' titolo' : ' titoli') + ' nella vostra lista' + (more ? ', più altri molto votati' : '')]
              : ['Lista vuota: peschiamo tra i titoli molto votati']));
      const n = [];
      if (cfg.time && cfg.what !== 'film') n.push(cfg.what === 'both' ? 'Il tempo vale solo per i film: degli episodi non sappiamo la durata.' : 'Degli episodi non sappiamo la durata: restano tutte le serie.');
      if (cfg.time && cfg.what !== 'serie' && a.unk && !c.wait) n.push('Nella lista ' + (a.unk === 1 ? 'c\'è 1 film' : 'ci sono ' + a.unk + ' film') + ' di durata sconosciuta.');
      if (few && c.miss && !c.wait) n.push('Il catalogo non si è caricato: uso solo la vostra lista.');
      ui.note.textContent = n.join(' '); ui.note.hidden = !n.length;
      ui.solo.disabled = ui.duo.disabled = c.wait || !any;
      if (a.length + more < 2 && !c.wait) ui.duo.disabled = true;
      if (a.length + more === 1 && !c.wait) { ui.note.textContent = (n.join(' ') + ' Per scegliere insieme servono almeno due titoli.').trim(); ui.note.hidden = false; }
      // il ventaglio cambia solo se cambiano i titoli in mostra
      const show = a.slice(0, 5); if (show.length < 5 && more) { const L = need(cfg.what).map(top); for (let i = 0; show.length < 5 && i < 5; i++) for (const l of L) if (l[i] && show.length < 5) show.push(l[i]); }
      const sig = show.map(x => x.k + x.g).join('|'); if (sig === ui.sig) return; ui.sig = sig;
      const mid = (show.length - 1) / 2;
      ui.fan.replaceChildren(...show.map((it, i) => { const d = i - mid, el = h('div', { class: 'st-fan-c', style: 'z-index:' + (9 - Math.round(Math.abs(d) * 2)) }, cov(it)), end = 'translate(' + d * 46 + 'px,' + d * d * 5 + 'px) rotate(' + d * 8 + 'deg) scale(' + (1 - Math.abs(d) * .05) + ')';
        el.style.transform = end; fxPlay(el, [{ opacity: 0, transform: 'translate(0,60px) rotate(0deg) scale(.7)' }, { opacity: 1, transform: end }], 620, '--e-soft', 90 + Math.abs(d) * 45); return el; }));
    }

    // ---------- "Decidi tu" ----------
    const pack = list => { const o = {}; for (const it of list) o[it.k] = it; return o; };
    function startSolo() {
      const list = pool(40); if (!list.length) return;
      ses = { v: 1, phase: 'result', items: pack(list), used: [], solo: { pool: list.map(x => x.k), left: [], pick: '' } }; roll();
    }
    function roll() {
      const o = ses.solo, first = !o.pick;
      let left = o.left.filter(k => k !== o.pick); if (!left.length) left = o.pool.filter(k => k !== o.pick || o.pool.length === 1);
      // un titolo della lista pesa tre volte uno del catalogo
      const w = left.map(k => ses.items[k].own ? 3 : 1); let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0; while (i < left.length - 1 && (r -= w[i]) > 0) i++;
      o.pick = left[i]; o.left = left.filter(k => k !== o.pick); ses.phase = 'result'; store();
      rolling = o.pool.length > 1 && !calm() ? { ms: first ? 3400 : 2300, n: first ? 30 : 20 } : { ms: 0 };
      build('result');
    }
    let rolling = null;
    SCREENS.result = () => {
      const o = ses.solo, it = ses.items[o.pick], go = rolling; rolling = null;
      const front = cov(it), poster = h('div', { class: 'st-poster' }, h('div', { class: 'st-face st-front' }, front), h('div', { class: 'st-face st-backf', 'aria-hidden': 'true' }, ico('cards')));
      const rays = h('div', { class: 'st-rays', 'aria-hidden': 'true', style: front.getAttribute('style') });
      const stage = h('div', { class: 'st-stage' }, rays, poster);
      const matches = ses.A ? common() : [];
      const text = h('div', { class: 'st-win' }, h('p', { class: 'st-tag' }, tag(it)), h('h3', { class: 'st-name' + (it.t.length > 40 ? ' st-long' : ''), tabindex: '-1' }, it.t), h('p', { class: 'note num' }, facts(it)));
      const act = h('div', { class: 'st-act' }, btn('open', 'btn', 'Apri la scheda', () => openIt(it)),
        o.pool.length > 1 ? btn('again', 'btn ghost', 'Un altro', roll, 'dice') : null,
        matches.length > 1 ? btn('tomatch', 'btn ghost', 'Torna ai match', () => to('end')) : null, btn('reset', 'btn ghost st-link', 'Cambia scelte', reset));
      act.firstChild.dataset.f = '1';
      root.append(stage, text, act);
      const reveal = () => {
        clearTimeout(timer);
        const reel = stage.querySelector('.st-reel'); if (reel) { const a = fxPlay(reel, [{ opacity: 1 }, { opacity: 0 }], 160, '--e-in'); if (a) a.onfinish = a.oncancel = () => reel.remove(); else reel.remove(); reel.style.opacity = '0'; }
        const hide = text.inert; for (const el of [poster, rays, text, act]) { el.style.visibility = ''; el.inert = false; }
        say('È uscito: ' + it.t);
        if (!go) return;
        fxPlay(poster, [{ transform: 'perspective(900px) rotateY(-180deg) scale(.62)' }, { transform: 'perspective(900px) rotateY(-70deg) scale(1.08)', offset: .5 }, { transform: 'perspective(900px) rotateY(0deg) scale(1)' }], 900, '--e-out');
        fxPlay(rays, [{ opacity: 0, transform: 'scale(.3) rotate(0deg)' }, { opacity: 1, transform: 'scale(1) rotate(40deg)', offset: .12 }, { opacity: 1, transform: 'scale(1) rotate(110deg)' }], 9000, '--e-out', 200);
        rise([...text.children, ...act.children], 420);
        if (mine()) { fxBuzz([14, 40, 22]); setTimeout(() => { if (mine() && phase === 'result') confetti(true); }, 380); }
        if (hide && document.activeElement === $('sheet-x')) try { act.firstChild.focus({ preventScroll: true }); } catch (e) {}
      };
      if (!go || !go.ms) { reveal(); return; }
      // rullo: una sola animazione di translateX su tutta la striscia, che rallenta fino a fermarsi sulla locandina estratta
      for (const el of [poster, rays, text, act]) { el.style.visibility = 'hidden'; el.inert = true; }
      const oth = shuffle(o.pool.filter(k => k !== o.pick)).slice(0, 14), seq = []; for (let i = 0; i < go.n; i++) seq.push(i === go.n - 4 ? o.pick : oth[i % oth.length]);
      const W = 132, stop = -(go.n - 4) * W, strip = h('div', { class: 'st-strip' }, seq.map(k => cov(ses.items[k])));
      strip.style.transform = 'translateX(' + stop + 'px)';
      stage.append(h('div', { class: 'st-reel', 'aria-hidden': 'true' }, strip, h('i', { class: 'st-lens' })));
      const skip = h('button', { class: 'st-skip', type: 'button', 'data-k': 'st-skip', 'data-f': '1', onclick: () => { skip.remove(); reveal(); } }, 'Salta'); stage.append(skip); delete act.firstChild.dataset.f;
      say('Sto scegliendo…');
      let an = null; const over = stop - 16;
      try { an = strip.animate([{ transform: 'translateX(0px)', easing: 'cubic-bezier(.16,.62,.12,1)' }, { transform: 'translateX(' + over + 'px)', offset: .9, easing: 'cubic-bezier(.4,0,.3,1)' }, { transform: 'translateX(' + stop + 'px)' }], { duration: go.ms, delay: 160, fill: 'backwards' }); } catch (e) {}
      timer = setTimeout(() => { skip.remove(); reveal(); }, an ? go.ms + 260 : 0);
    };

    // ---------- "Scegliamo insieme" ----------
    function startDuo() { deal([]); }
    function deal(used) {
      let list = pool(DECK, used); if (list.length < 3 && used.length) { used = []; list = pool(DECK); }
      if (list.length < 2) { toast('Sono rimasti troppo pochi titoli: cambiate le scelte'); return; }
      const ks = list.map(x => x.k);
      // la seconda persona vede le stesse carte in un altro ordine
      ses = { v: 1, phase: 'ready', items: pack(list), used: used.concat(ks), A: shuffle(ks), B: shuffle(ks), va: [], vb: [] }; to('ready');
    }
    const second = () => ses.va.length >= ses.A.length && !!ses.two;
    const votes = () => second() ? ses.vb : ses.va, order = () => second() ? ses.B : ses.A;
    const common = () => ses.A.filter((k, i) => ses.va[i] === 1 && ses.vb[ses.B.indexOf(k)] === 1);
    function screen(art, title, text, acts) {
      const kids = [art, h('h3', { class: 'st-name' }, title), h('p', {}, text), h('div', { class: 'st-act' }, acts)];
      acts[0].dataset.f = '1'; root.append(h('div', { class: 'st-pause' }, kids)); say(title + '. ' + text); rise(kids.slice(1), 120);
    }
    const back3 = () => h('div', { class: 'st-pile', 'aria-hidden': 'true' }, [-1, 1, 0].map((d, i) => { const el = h('div', { class: 'st-pile-c' }, d ? null : ico('cards')), end = 'translateX(' + d * 34 + 'px) rotate(' + d * 11 + 'deg)'; el.style.transform = end; fxPlay(el, [{ opacity: 0, transform: 'translateY(-46px) rotate(' + -d * 20 + 'deg)' }, { opacity: 1, transform: end }], 560, '--e-soft', i * 80); return el; }));
    SCREENS.ready = () => screen(back3(), 'Comincia uno di voi', ses.A.length + ' carte. A destra se ti va, a sinistra se no. L\'altro non guardi: le scelte si scoprono solo alla fine.',
      [btn('begin', 'btn', 'Comincio io', () => to('swipe')), btn('reset', 'btn ghost st-link', 'Cambia scelte', reset)]);
    SCREENS.done = () => { const last = second(); screen(back3(), last ? 'Finito!' : 'Le tue carte sono finite', last ? 'Adesso guardate lo schermo insieme.' : 'Le scelte sono al sicuro: chi viene dopo non le vedrà.',
      [last ? btn('reveal', 'btn', 'Scoprite i match', () => { celebrate = true; to('end'); }, 'yes') : btn('hand', 'btn', 'Passa il telefono', () => to('pass'), 'phone'), btn('undo', 'btn ghost', 'Annulla l\'ultima carta', () => { returning = true; to('swipe'); }, 'undo')]); };
    SCREENS.pass = () => {
      const ph = h('div', { class: 'st-phone', 'aria-hidden': 'true' }, ico('phone'));
      fxPlay(ph, [{ transform: 'translateX(-90px) rotate(-22deg)', opacity: 0 }, { transform: 'translateX(26px) rotate(9deg)', opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }], 900, '--e-out', 60);
      screen(ph, 'Ora tocca all\'altra persona', 'Stesse carte, in un altro ordine. Quello che è stato scelto prima resta segreto.', [btn('mine', 'btn', 'Ci sono, tocca a me', () => { ses.two = true; to('swipe'); }), btn('restart', 'btn ghost st-link', 'Ricominciate da capo', restart)]);
    };

    // ----- mazzo e fisica -----
    let D = null, returning = false, celebrate = false;
    function stopDeck() { if (D) { cancelAnimationFrame(D.raf); D.dead = true; D = null; } }
    const btnAt = { t: -1e9 };
    SCREENS.swipe = () => {
      const ks = order(), v = votes();
      if (v.length >= ks.length && !returning) { to('done'); return; }
      const deck = h('div', { class: 'st-deck' });
      D = { ks, v, deck, cards: [], out: [], raf: 0, last: 0, drag: null, W: 300, dead: false };
      const tap = f => e => { if (e.detail > 0 && now() - btnAt.t < 240) return; btnAt.t = now(); f(); };
      D.no = h('button', { class: 'st-b st-no', type: 'button', 'data-k': 'st-no', onclick: tap(() => vote(0, true)) }, ico('no'), h('span', {}, 'No'));
      D.undo = h('button', { class: 'st-b st-undo', type: 'button', 'data-k': 'st-back1', 'aria-label': 'Annulla l\'ultima carta', onclick: tap(undo) }, ico('undo'), h('span', {}, 'Annulla'));
      D.yes = h('button', { class: 'st-b st-yes', type: 'button', 'data-k': 'st-yes', 'data-f': '1', onclick: tap(() => vote(1, true)) }, ico('yes'), h('span', {}, 'Sì'));
      D.num = h('span', { class: 'num' }); D.bar = h('span', {});
      root.append(h('div', { class: 'st-top' }, h('p', { class: 'note' }, second() ? 'Seconda persona' : 'Prima persona', D.num, btn('restart', 'st-re', 'Ricomincia', restart)), h('div', { class: 'st-bar', 'aria-hidden': 'true' }, D.bar)), deck, h('div', { class: 'st-ctl' }, D.no, D.undo, D.yes));
      deck.addEventListener('pointerdown', grab); deck.addEventListener('dragstart', e => e.preventDefault());
      D.W = deck.clientWidth || 300; D.H = deck.clientHeight || 400;
      fill();
      if (returning) { returning = false; undo(); } else D.cards.forEach((c, i) => fxPlay(c.el.firstChild, [{ opacity: 0, transform: 'translateY(70px) scale(.9)' }, { opacity: 1, transform: 'none' }], 460, '--e-soft', (D.cards.length - i) * 70));
      // le prime due volte la carta si inclina da sola a destra e a sinistra: si capisce il gesto senza leggere
      if (!v.length && cfg.h < 2 && !calm() && D.cards[0]) { cfg.h++; write(PREF, cfg); D.cards[0].mode = 'hint'; D.cards[0].h0 = now() + 650; }
      room(); labels(); wake();
    };
    // se tutto sta nello schermo la carta segue il dito in ogni direzione; se la pagina scorre, lo scorrimento verticale resta libero
    const room = () => { if (!D) return; const sc = $('sheet-body').parentNode; D.W = D.deck.clientWidth || D.W; D.H = D.deck.clientHeight || D.H; D.deck.classList.toggle('st-free', sc.scrollHeight <= sc.clientHeight + 1); };
    addEventListener('resize', () => { room(); wake(); });
    function mkCard(i) {
      const it = ses.items[D.ks[i]], c = { i, x: 0, y: 0, vx: 0, vy: 0, side: 1, d: Math.max(0, i - D.v.length), mode: 'rest' };
      c.y1 = h('b', { class: 'st-stamp st-s1' }, 'Sì'); c.n1 = h('b', { class: 'st-stamp st-s0' }, 'No');
      c.el = h('div', { class: 'st-card', 'aria-hidden': 'true', style: 'z-index:' + (200 - i) }, h('div', { class: 'st-card-in' }, cov(it), h('div', { class: 'st-cap' }, h('p', { class: 'st-tag' }, tag(it)), h('p', { class: 'st-t' }, it.t), h('p', { class: 'note num' }, facts(it))), c.y1, c.n1));
      return c;
    }
    // in pagina ci sono solo la carta in cima e le due sotto (più quelle che stanno volando via)
    function fill() {
      const i0 = D.v.length;
      for (const c of D.cards.filter(c => c.i > i0 + 2)) { c.el.remove(); D.cards.splice(D.cards.indexOf(c), 1); }
      for (let i = i0; i < Math.min(i0 + 3, D.ks.length); i++) if (!D.cards.some(c => c.i === i)) { const c = mkCard(i); if (i > i0) c.d = 3; D.cards.push(c); place(c); D.deck.append(c.el); }
      D.cards.sort((a, b) => a.i - b.i);
    }
    function labels() {
      const i = D.v.length, n = D.ks.length, it = ses.items[D.ks[i]];
      D.num.textContent = ' · ' + Math.min(i + 1, n) + ' di ' + n; D.bar.style.transform = 'scaleX(' + i / n + ')';
      D.undo.disabled = !i;
      if (it) { D.no.setAttribute('aria-label', 'No a ' + it.t); D.yes.setAttribute('aria-label', 'Sì a ' + it.t); say('Carta ' + (i + 1) + ' di ' + n + ': ' + it.t + '. ' + tag(it) + '. ' + facts(it)); }
    }
    const lim = () => Math.min(120, D.W * .3), prog = c => Math.min(1, Math.abs(c.x) / lim());
    function place(c) {
      const d = c.d, r = c.x / D.W * 16 * c.side;
      c.el.style.transform = 'translate3d(' + c.x.toFixed(2) + 'px,' + (c.y + d * (12 + D.H * .025)).toFixed(2) + 'px,0) rotate(' + r.toFixed(3) + 'deg) scale(' + (1 - d * .05).toFixed(4) + ')';
      c.el.style.opacity = d > 2 ? Math.max(0, 3 - d).toFixed(3) : '';
      const s = Math.min(1, Math.max(0, (Math.abs(c.x) - 12) / (lim() * .8)));
      c.y1.style.opacity = c.x > 0 ? s : 0; c.n1.style.opacity = c.x < 0 ? s : 0;
    }
    const wake = () => { if (D && !D.raf) { D.last = now(); D.raf = requestAnimationFrame(tick); } };
    function tick(t) {
      if (!D || D.dead) return; D.raf = 0;
      if (!mine() || !root.isConnected) return; // scheda chiusa
      const dt = Math.min(.034, Math.max(.001, (t - D.last) / 1000)); D.last = t; let busy = false;
      for (const c of D.out.slice()) { // volo: parte con la velocità del dito, accelera verso l'esterno e cade un po'
        c.vx += c.dir * 4200 * dt; c.vy += 1100 * dt; c.x += c.vx * dt; c.y += c.vy * dt; place(c);
        if (Math.abs(c.x) > innerWidth / 2 + D.W) { c.el.remove(); D.out.splice(D.out.indexOf(c), 1); } else busy = true;
      }
      const top = D.cards[0];
      if (top && top.mode === 'spring') { // molla smorzata, a passi piccoli per restare stabile
        const n = Math.ceil(dt / .008), q = dt / n;
        for (let k = 0; k < n; k++) { top.vx += (-240 * top.x - 23 * top.vx) * q; top.vy += (-240 * top.y - 23 * top.vy) * q; top.x += top.vx * q; top.y += top.vy * q; }
        if (Math.abs(top.x) + Math.abs(top.y) < .4 && Math.abs(top.vx) + Math.abs(top.vy) < 6) { top.x = top.y = top.vx = top.vy = 0; top.mode = 'rest'; } else busy = true;
      }
      if (top && top.mode === 'hint') {
        const p = (t - top.h0) / 1900; busy = true;
        if (p >= 1) { top.x = 0; top.mode = 'rest'; } else if (p > 0) top.x = Math.sin(p * 2 * Math.PI) * Math.sin(p * Math.PI) * Math.min(96, D.W * .3);
      }
      const p = top && top.mode !== 'hint' ? prog(top) : 0, k = 1 - Math.exp(-dt * 17);
      for (const c of D.cards) { const g = c === top ? 0 : c.i - D.v.length - p; if (calm()) c.d = g; else c.d += (g - c.d) * k; if (Math.abs(g - c.d) > .002) busy = true; else c.d = g; place(c); }
      if (busy) D.raf = requestAnimationFrame(tick);
      else if (!top && !D.out.length) to('done');
    }
    // il dito si segue da window: se la carta viene staccata e riattaccata da un ridisegno, il gesto continua
    function grab(e) {
      if (!D || D.drag || (e.pointerType === 'mouse' && e.button)) return;
      const c = D.cards[0]; if (!c || !c.el.contains(e.target)) return;
      const r = D.deck.getBoundingClientRect(); D.W = r.width; D.H = r.height;
      c.mode = 'drag'; c.vx = c.vy = 0; if (Math.abs(c.x) < 4) c.side = e.clientY - r.top > r.height * .6 ? -1 : 1; // presa dal basso: ruota al contrario
      D.drag = { id: e.pointerId, c, ox: e.clientX - c.x, oy: e.clientY - c.y, s: [[e.timeStamp, e.clientX, e.clientY]], past: false };
    }
    addEventListener('pointermove', e => {
      const g = D && D.drag; if (!g || e.pointerId !== g.id) return;
      g.c.x = e.clientX - g.ox; g.c.y = e.clientY - g.oy; g.s.push([e.timeStamp, e.clientX, e.clientY]); while (g.s.length > 2 && e.timeStamp - g.s[0][0] > 90) g.s.shift();
      const past = prog(g.c) >= 1; if (past !== g.past) { g.past = past; if (past) fxBuzz(6); }
      wake();
    }, { passive: true });
    const drop = e => {
      const g = D && D.drag; if (!g || e.pointerId !== g.id) return; D.drag = null;
      const c = g.c, a = g.s[0], b = g.s[g.s.length - 1], dt = (b[0] - a[0]) / 1000;
      if (e.type === 'pointerup' && dt > .004 && e.timeStamp - b[0] < 50) { const cl = v => Math.max(-3200, Math.min(3200, v)); c.vx = cl((b[1] - a[1]) / dt); c.vy = cl((b[2] - a[2]) / dt); }
      const far = c.x + c.vx * .14, ok = e.type === 'pointerup' && Math.abs(far) > lim() && Math.abs(c.x) > 18 && (far > 0) === (c.x > 0) && Math.abs(c.x) > Math.abs(c.y) * .6 && mine(); // quasi verticale: non è una scelta
      if (ok) { vote(c.x > 0 ? 1 : 0); return; }
      if (calm()) { c.x = c.y = c.vx = c.vy = 0; c.mode = 'rest'; } else c.mode = 'spring';
      wake();
    };
    addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
    function vote(yes, tap) {
      if (!D || !D.cards.length || D.v.length >= D.ks.length || (D.drag && tap)) return;
      const c = D.cards.shift(); c.dir = yes ? 1 : -1; c.mode = 'out';
      if (tap) { c.side = 1; c.vx += c.dir * 420; c.vy -= 330; } else if (c.vx * c.dir < 500) c.vx = c.dir * 500;
      D.v.push(yes ? 1 : 0); store(); fxBuzz(yes ? 12 : 7); // la scelta è salvata prima dell'animazione
      if (calm()) c.el.remove(); else D.out.push(c);
      fill(); if (D.v.length < D.ks.length) labels(); else { D.bar.style.transform = 'scaleX(1)'; D.no.disabled = D.yes.disabled = D.undo.disabled = true; }
      wake();
    }
    function undo() {
      if (!D || !D.v.length || D.drag) return;
      const yes = D.v.pop(), i = D.v.length; store();
      let c = D.out.find(x => x.i === i); // se sta ancora volando torna indietro da dov'è
      if (c) D.out.splice(D.out.indexOf(c), 1);
      else { c = mkCard(i); c.x = (yes ? 1 : -1) * (innerWidth / 2 + D.W * .6); c.y = 60; D.deck.append(c.el); }
      c.d = 0; c.vx *= .2; c.vy *= .2; c.mode = 'spring'; if (calm()) { c.x = c.y = 0; c.mode = 'rest'; }
      D.cards.unshift(c); D.no.disabled = D.yes.disabled = false; fill(); place(c); labels(); fxBuzz(6); wake();
    }
    addEventListener('keydown', e => {
      if (!D || !mine() || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (e.key === 'ArrowRight') vote(1, true); else if (e.key === 'ArrowLeft') vote(0, true); else if (e.key === 'Backspace') undo(); else return;
      e.preventDefault();
    });

    // ---------- i match ----------
    SCREENS.end = () => {
      const m = common(), go = celebrate; celebrate = false;
      const again = btn('round', m.length ? 'btn ghost' : 'btn', 'Un altro giro', () => deal(ses.used), 'cards');
      if (!m.length) {
        const some = ses.A.filter((k, i) => ses.va[i] === 1 || ses.vb[ses.B.indexOf(k)] === 1), a = back3();
        screen(a, 'Nessun sì in comune', some.length ? 'Capita. Fate un altro giro con carte nuove, oppure lasciate decidere al caso tra i titoli che piacciono almeno a uno di voi.' : 'Stasera niente vi convince: provate con carte nuove.',
          [again, some.length ? btn('luck', 'btn ghost', 'Decidi tu', () => { ses.solo = { pool: some, left: [], pick: '' }; roll(); }, 'dice') : null, btn('reset', 'btn ghost st-link', 'Cambia scelte', reset)].filter(Boolean)); return;
      }
      const it = ses.items[m[0]], c0 = cov(it), L = h('div', { class: 'st-half st-hl', 'aria-hidden': 'true' }, c0), R = h('div', { class: 'st-half st-hr', 'aria-hidden': 'true' }, cov(it));
      const rays = h('div', { class: 'st-rays', 'aria-hidden': 'true', style: c0.getAttribute('style') }), ring = h('i', { class: 'st-ring', 'aria-hidden': 'true' }), heart = h('span', { class: 'st-heart', 'aria-hidden': 'true' }, ico('yes'));
      const stage = h('div', { class: 'st-stage' }, rays, h('div', { class: 'st-join' }, L, R, ring, heart));
      const text = h('div', { class: 'st-win' }, h('p', { class: 'st-tag' }, m.length === 1 ? 'Un sì in comune' : m.length + ' sì in comune'), h('h3', { class: 'st-name' + (it.t.length > 40 ? ' st-long' : '') }, it.t), h('p', { class: 'note num' }, tag(it) + (facts(it) ? ' · ' + facts(it) : '')));
      const rest = m.length > 1 ? h('div', { class: 'st-more' }, h('h3', {}, 'Vi piacciono anche'), h('div', { class: 'st-grid' }, m.slice(1).map(k => { const x = ses.items[k]; return h('button', { class: 'st-pick', type: 'button', 'data-k': 'st-m-' + k, 'aria-label': 'Apri ' + x.t, onclick: () => openIt(x) }, cov(x), h('span', {}, x.t)); }))) : null;
      const act = h('div', { class: 'st-act' }, btn('open', 'btn', 'Apri la scheda', () => openIt(it)), m.length > 1 ? btn('luck', 'btn ghost', 'Decidi tu', () => { ses.solo = { pool: m, left: [], pick: '' }; roll(); }, 'dice') : null, again, btn('reset', 'btn ghost st-link', 'Cambia scelte', reset));
      act.firstChild.dataset.f = '1';
      root.append(...[stage, text, act, rest].filter(Boolean)); say((m.length === 1 ? 'Un sì in comune: ' : m.length + ' sì in comune: ') + m.map(k => ses.items[k].t).join(', '));
      if (!go || calm()) return;
      // le due metà arrivano dai due lati, combaciano, poi l'onda e il cuore
      const hit = 620;
      for (const [el, s] of [[L, -1], [R, 1]]) fxPlay(el, [{ opacity: 0, transform: 'translateX(' + s * 170 + 'px) rotate(' + s * 24 + 'deg)' }, { opacity: 1, transform: 'translateX(' + s * 26 + 'px) rotate(' + s * 5 + 'deg)', offset: .45, easing: 'cubic-bezier(.5,0,.9,.5)' }, { transform: 'translateX(' + -s * 3 + 'px)', offset: .78, easing: 'ease-out' }, { opacity: 1, transform: 'none' }], 800, '--e-out');
      fxPlay(ring, [{ opacity: .9, transform: 'scale(.9)' }, { opacity: 0, transform: 'scale(1.5)' }], 700, '--e-out', hit);
      fxPlay(heart, [{ opacity: 0, transform: 'scale(0) rotate(-30deg)' }, { opacity: 1, transform: 'none' }], 560, '--e-soft', hit + 40);
      fxPlay(rays, [{ opacity: 0, transform: 'scale(.3) rotate(0deg)' }, { opacity: 1, transform: 'scale(1) rotate(40deg)', offset: .12 }, { opacity: 1, transform: 'scale(1) rotate(110deg)' }], 9000, '--e-out', hit);
      rise([...text.children, ...act.children], hit + 120); if (rest) rise([rest.firstChild, ...rest.lastChild.children].slice(0, 12), hit + 320);
      timer = setTimeout(() => { if (mine() && phase === 'end') { fxBuzz([18, 50, 30]); confetti(true); } }, hit);
    };

    // ---------- agganci ----------
    // dalla scheda del titolo si torna alla serata
    const st = () => { try { return history.state || {}; } catch (e) { return {}; } };
    const goBack = () => { if (leaving && now() - leaving < 800) return; if (st().st) { leaving = now(); history.back(); } else { deep = false; openSheet({ type: 'stasera', back: true }); } };
    for (const t of ['show', 'item', 'scat']) { const f = SHEETS[t]; if (typeof f === 'function') SHEETS[t] = body => { f(body); if (deep && sheet && sheet.type === t) body.prepend(btn('back', 'st-back', 'Torna alla serata', goBack, 'back')); }; }
    // shut() è il punto da cui passano sia Indietro sia X ed Esc. Le voci sono due (serata, titolo): Indietro ne consuma una e riapre la serata,
    // X ed Esc chiudono tutto e le consumano entrambe, una per volta.
    const shut0 = window.shut;
    if (typeof shut0 === 'function') window.shut = () => {
      const was = mine(), v = st();
      if (sheet && v.st && !deep) { popSkip++; history.back(); return; } // Avanti del browser su un titolo già lasciato
      if (sheet && deep && !v.st && v.sheet) { deep = false; openSheet({ type: 'stasera', back: true }); return; }
      if (deep && v.st) { popSkip++; twice = true; }
      deep = false; shut0(); if (was) still();
    };
    addEventListener('popstate', () => { if (twice) { twice = false; try { history.back(); } catch (e) {} } });
    // a scheda chiusa non resta nulla in movimento
    function still() {
      clearTimeout(timer); stopDeck(); if (FX.cv) { FX.cv.remove(); FX.cv = null; }
      setTimeout(() => { if (!sheet && root && root.getAnimations) try { for (const a of root.getAnimations({ subtree: true })) a.cancel(); } catch (e) {} }, 240);
    }
    const entry = () => h('button', { class: 'st-entry', type: 'button', id: 'st-open', onclick: () => openSheet({ type: 'stasera' }) }, h('span', { class: 'st-entry-i' }, ico('cards')), h('span', { class: 'st-entry-t' }, 'Cosa guardiamo stasera?'), ico('go'));
    const ved = VIEWS.vedere;
    VIEWS.vedere = r => { ved(r); if (!Object.keys(S.shows).length) return; const b = r.querySelector(':scope > .bar'); if (b) b.after(entry()); else r.prepend(entry()); };
    // film: xbar è l'aggancio previsto da app.js; sostituire VIEWS.fcoll toglierebbe il ridisegno all'arrivo del catalogo
    const xb = SHELF.film.xbar;
    SHELF.film.xbar = (r, list, st, row) => { r.prepend(entry()); return xb ? xb(r, list, st, row) : { list }; };
    render(true);
  } catch (e) { console.error('stasera', e); }
})();
