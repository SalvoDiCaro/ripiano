'use strict';
/* Ripiano: effetti e rifiniture. Caricato per ultimo. Non aggiunge dati: avvolge alcune funzioni di app.js (openSheet, shut, renderSheet, confetti,
   fxShowDiff, fxItemDiff, addShow, toastPlace) lasciando a loro tutto il lavoro. Si animano solo transform e opacity.
   Deroghe dichiarate: la sfocatura (ferma) dello sfondo della scheda e quella di una copertina appena arrivata, 420 ms, una volta per immagine.
   Con il movimento ridotto restano la testata che si compatta di scatto, la tinta ferma, le illustrazioni ferme e il pulsante "in cima" senza corsa. */
(function () {
  const on = () => !FX.off.matches, now = () => performance.now(), main = $('main'), view = $('view'), box = $('sheet'), sbody = $('sheet-body'), scr = sbody.parentNode;
  const OUT = 'cubic-bezier(.22,.8,.26,1)', SPRING = 'cubic-bezier(.34,1.56,.64,1)', STD = 'cubic-bezier(.4,0,.2,1)';
  const safe = (what, f) => { try { return f(); } catch (e) { try { console.warn('wow: ' + what, e); } catch (x) {} } };
  const play = (el, frames, o) => { try { return el && el.animate ? el.animate(frames, o) : null; } catch (e) { return null; } };
  const lsGet = k => { try { return localStorage.getItem('ripiano.wow.' + k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem('ripiano.wow.' + k, v); } catch (e) {} };

  // ---------- 1. la locandina vola dalla card alla scheda e ritorno (FLIP con Web Animations, nessuna View Transition) ----------
  let tap = null, origin = null, flight = null, openT = -1e9, covT = 0;
  addEventListener('click', e => { const c = e.target && e.target.closest ? e.target.closest('#view .card') : null; tap = c ? { cov: c.querySelector('.sc-cov'), t: now() } : null; }, true);
  const heroCov = () => sbody.querySelector(':scope>.sc-hero>.sc-cov');
  const artOf = cov => { const i = cov && cov.querySelector('.sc-art'); return i && i.complete && i.naturalWidth ? i : null; };
  // copia della copertina con l'aspetto che ha adesso (fuori dalla scheda alcune regole non valgono più)
  function ghost(cov, art) {
    const c = cov.cloneNode(true), a = cov.querySelectorAll('span'), b = c.querySelectorAll('span');
    a.forEach((s, i) => { const cs = getComputedStyle(s); b[i].style.fontSize = cs.fontSize; b[i].style.display = cs.display; });
    c.removeAttribute('data-art'); c.removeAttribute('data-t'); c.querySelectorAll('.sc-art,.ww-sh').forEach(x => x.remove());
    c.classList.remove('fx-cov', 'ww-load'); c.style.visibility = 'visible'; c.style.animation = 'none';
    if (art) { const i = art.cloneNode(); i.className = 'sc-art'; i.style.objectFit = getComputedStyle(art).objectFit; c.append(i); }
    return c;
  }
  function endFlight() { const f = flight; if (!f) return; flight = null; clearTimeout(f.guard); f.el.remove(); box.classList.remove('ww-fly'); if (f.hid) f.hid.style.visibility = ''; if (sheet) requestAnimationFrame(() => safe('tinta', tint)); }
  // from, to: rettangoli; big, small: copertine nei due formati (si incrociano se non c'è un'immagine vera)
  function fly(from, to, big, small, art, ms, up) {
    const base = from.width >= to.width ? from : to, el = h('div', { class: 'ww-flyer', 'aria-hidden': 'true', style: 'left:' + base.left + 'px;top:' + base.top + 'px;width:' + base.width + 'px;height:' + base.height + 'px' }), x = h('div'), y = h('div');
    const g = ghost(big, art); g.style.width = g.style.height = '100%'; y.append(g);
    if (!art) {
      const s = ghost(small, null), r = base === from ? to : from;
      s.style.cssText += ';position:absolute;left:0;top:0;width:' + r.width + 'px;height:' + r.height + 'px;transform-origin:0 0;transform:scale(' + base.width / r.width + ',' + base.height / r.height + ')'; y.append(s);
      play(s, up ? [{ opacity: 1 }, { opacity: 0, offset: .5 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1 }], { duration: ms, fill: 'both' });
    }
    x.append(y); el.append(x); document.body.append(el);
    const tx = r => 'translateX(' + (r.left - base.left) + 'px)', ty = r => 'translateY(' + (r.top - base.top) + 'px) scale(' + r.width / base.width + ',' + r.height / base.height + ')';
    // due curve diverse per i due assi: la locandina percorre un arco
    play(x, [{ transform: tx(from) }, { transform: tx(to) }], { duration: ms, easing: up ? 'cubic-bezier(.3,.1,.2,1)' : 'cubic-bezier(.35,0,.25,1)', fill: 'both' });
    const a = play(y, [{ transform: ty(from) }, { transform: ty(to) }], { duration: ms, easing: up ? 'cubic-bezier(.2,.85,.25,1)' : 'cubic-bezier(.3,.6,.2,1)', fill: 'both' });
    const f = flight = { el, y, a, hid: null, guard: setTimeout(() => { if (flight === f) endFlight(); }, ms + 700) };
    return f;
  }
  const seenIn = (r, a, b) => r.width > 8 && r.height > 8 && r.top + r.height * .4 >= a && r.bottom - r.height * .4 <= b;
  function flyOpen(src) {
    const t = heroCov(); if (!t || !t.animate) return;
    box.classList.add('ww-fly', 'ww-nocov'); clearTimeout(covT); covT = setTimeout(() => box.classList.remove('ww-nocov'), 1000);
    const br = box.getBoundingClientRect(), r = t.getBoundingClientRect(), to = { left: r.left - br.left, top: r.top - br.top, width: r.width, height: r.height };
    if (!seenIn({ width: to.width, height: to.height, top: to.top, bottom: to.top + to.height }, 0, innerHeight)) { box.classList.remove('ww-fly'); return; }
    const f = fly(src.r, to, t, src.cov, artOf(src.cov), 460, true); src.cov.style.visibility = 'hidden'; f.hid = src.cov;
    if (!f.a) { endFlight(); return; }
    f.a.onfinish = () => { // l'immagine della scheda può essere ancora in arrivo: si aspetta un attimo prima di scoprirla
      if (flight !== f) return; const i = heroCov() && heroCov().querySelector('.sc-art');
      if (i && !i.complete) { i.addEventListener('load', () => { if (flight === f) endFlight(); }, { once: true }); setTimeout(() => { if (flight === f) endFlight(); }, 350); } else endFlight();
    };
  }
  // posizione vera nella lista anche mentre la pagina dietro sta tornando a grandezza piena
  function listRect(el) {
    const m = main.getBoundingClientRect(), k = m.width / main.offsetWidth || 1, r = el.getBoundingClientRect();
    return { left: main.offsetLeft + (r.left - m.left) / k, top: main.offsetTop + (r.top - m.top) / k, width: r.width / k, height: r.height / k };
  }
  const findCov = o => { const l = [...view.querySelectorAll('.card .sc-cov[data-art]')].filter(c => c.dataset.art === o.key); return l[o.n] || l[0] || null; };
  function flyBack(o, from, big, art) {
    const c = findCov(o); if (!c) return;
    const to = listRect(c); if (!seenIn({ width: to.width, height: to.height, top: to.top, bottom: to.top + to.height }, main.offsetTop + (head.classList.contains('ww-compact') ? 0 : hb), main.offsetTop + main.offsetHeight)) return;
    const f = fly(from, to, big, c, art || artOf(c), 400, false); if (!f.a) { endFlight(); return; }
    box.classList.add('ww-fly'); c.style.visibility = 'hidden'; f.hid = c;
    f.follow = () => { let n = f.hid; if (!n || !n.isConnected) { n = f.hid = findCov(o); if (n) n.style.visibility = 'hidden'; } // elenco ridisegnato a metà ritorno: la card nuova aspetta la copia
      if (n) f.el.style.transform = 'translateY(' + (listRect(n).top - to.top) + 'px)'; };
    f.a.onfinish = () => { if (flight === f) endFlight(); };
    // la card è sparita nel frattempo (cambio di vista, titolo tolto): la copia svanisce invece di atterrare nel vuoto
    requestAnimationFrame(() => { if (flight === f && !findCov(o)) { play(f.el, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'both' }); setTimeout(() => { if (flight === f) endFlight(); }, 120); } });
  }
  const open0 = openSheet, shut0 = shut, rs0 = renderSheet;
  openSheet = function (s) {
    const fresh = !sheet; let src = null;
    safe('apertura', () => {
      if (!fresh) { if (sheet.type !== s.type || sheet.id !== s.id) endFlight(); return; } // altro titolo nella stessa scheda: la copia in volo non lo riguarda più
      stopTab(); openT = now(); origin = null;
      if (tap && now() - tap.t < 120 && tap.cov && tap.cov.isConnected) {
        const same = [...view.querySelectorAll('.card .sc-cov[data-art]')].filter(c => c.dataset.art === tap.cov.dataset.art);
        origin = { key: tap.cov.dataset.art || '', n: Math.max(0, same.indexOf(tap.cov)) };
        const r = tap.cov.getBoundingClientRect(); if (on() && seenIn(r, 0, innerHeight)) src = { cov: tap.cov, r };
      }
      endFlight(); tap = null; tintClear();
    });
    const out = open0.apply(this, arguments);
    if (src && sheet) safe('volo', () => flyOpen(src));
    return out;
  };
  shut = function () {
    let from = null, o = null, big = null, art = null;
    if (sheet) safe('chiusura', () => {
      o = origin; origin = null; big = heroCov();
      if (o && big && (big.dataset.art || '') !== o.key) o = { key: big.dataset.art || '', n: 0 }; // dentro la scheda si è passati a un altro titolo: si torna alla sua card, se c'è
      if (!o || !big || !on() || document.hidden) return;
      const r = flight ? flight.y.getBoundingClientRect() : big.getBoundingClientRect(), t = scr.getBoundingClientRect();
      if (seenIn(r, flight ? 0 : t.top, innerHeight)) { from = { left: r.left, top: r.top, width: r.width, height: r.height }; art = artOf(big); }
    });
    endFlight();
    const out = shut0.apply(this, arguments);
    if (from && !sheet) safe('ritorno', () => flyBack(o, from, big, art));
    return out;
  };
  renderSheet = function () { const out = rs0.apply(this, arguments); if (sheet) safe('scheda', () => { cascade(); requestAnimationFrame(() => safe('tinta', tint)); empties(sbody); }); return out; };

  // i blocchi della scheda salgono uno dopo l'altro; un ridisegno a metà riprende dal punto giusto
  function cascade() {
    if (!on() || !/^(show|item|scat)$/.test(sheet.type)) return;
    const t = now() - openT; let i = 0;
    for (const el of [...sbody.children].slice(0, 9)) {
      const n = el.matches('.sc-hero') ? el.querySelector('.sc-facts') : el, d = 110 + i++ * 36; if (!n || t > d + 320) continue;
      const a = play(n, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: d, easing: OUT, fill: 'backwards' });
      if (a && t > 16) a.currentTime = t;
    }
  }

  // ---------- 2. la scheda prende i colori della copertina: la stessa immagine, sfocata, sotto un velo del colore di fondo ----------
  // Niente canvas (le immagini di altri siti lo bloccano) e nessuna richiesta in più: è lo stesso indirizzo già in memoria.
  const tintBox = h('div', { class: 'ww-tint', 'aria-hidden': 'true' }); box.prepend(tintBox);
  let tintK = '';
  function tintClear() { tintK = ''; tintBox.replaceChildren(); box.classList.remove('ww-tinted'); }
  function tint() {
    if (!sheet || flight) return; // in volo no: il colore sboccia quando la locandina atterra (lo richiama endFlight)
    const cov = heroCov(); if (!cov) { if (tintK) tintClear(); return; }
    const art = artOf(cov), wait = cov.querySelector('.sc-art'), k = art ? art.src : 'g' + cov.getAttribute('style'); if (k === tintK) return;
    if (!art && wait && !wait.complete && now() - openT < 250) { setTimeout(() => safe('tinta', tint), 260); return; }
    tintK = k; let l;
    if (art) { l = art.cloneNode(); l.className = 'ww-ti'; l.removeAttribute('style'); }
    else l = h('i', { class: 'ww-ti g', style: '--h:' + cov.style.getPropertyValue('--h') + ';--h2:' + cov.style.getPropertyValue('--h2') });
    const old = [...tintBox.children]; tintBox.append(l); box.classList.add('ww-tinted'); tintScroll();
    if (on()) play(l, [{ opacity: 0 }, { opacity: getComputedStyle(l).opacity }], { duration: 420, easing: 'linear' });
    setTimeout(() => old.forEach(x => x.remove()), on() ? 430 : 0);
  }
  sbody.addEventListener('load', e => { if (e.target.classList && e.target.classList.contains('sc-art') && e.target.closest('.sc-hero')) safe('tinta', tint); }, true);
  let tsT = 0;
  function tintScroll() { tsT = 0; tintBox.style.opacity = Math.max(0, 1 - scr.scrollTop / 200).toFixed(3); }
  scr.addEventListener('scroll', () => { if (!tsT && tintK) tsT = requestAnimationFrame(tintScroll); }, { passive: true });

  // ---------- 3. scorrimento verso destra sulle card di "Da vedere": segna visto il prossimo episodio ----------
  // touch-action: pan-y lascia lo scorrimento verticale al browser; i 28 px ai bordi dello schermo restano al gesto Indietro.
  const EDGE = 28, THR = 92; let sw = null, noClick = 0, hintA = null;
  const swOK = t => on() && !sheet && S.tab === 'serie' && S.seg.serie === 'vedere' && t && t.closest ? t.closest('#view .list>.card[data-flip]') : null;
  function reveal(card, text) {
    view.querySelectorAll('.ww-rev').forEach(x => x.remove());
    const v = view.getBoundingClientRect(), r = card.getBoundingClientRect();
    const el = h('div', { class: 'ww-rev', 'aria-hidden': 'true', style: 'left:' + (r.left - v.left) + 'px;top:' + (r.top - v.top) + 'px;width:' + r.width + 'px;height:' + r.height + 'px' }, h('b', {}, CHECK()), h('span', {}, text));
    view.prepend(el); return el;
  }
  const swX = dx => dx <= 0 ? 0 : dx < THR ? dx : THR + (dx - THR) * .28; // oltre la soglia la card resiste
  function swDraw(s) { s.raf = 0; if (sw !== s) return; const x = swX(s.dx); s.card.style.transform = 'translateX(' + x + 'px)'; const p = Math.min(1, x / THR); s.rev.firstChild.style.transform = 'scale(' + (s.hit ? 1.12 : .55 + p * .4) + ')'; s.rev.style.opacity = Math.min(1, p * 1.6); }
  function swBack(card, rev, x) {
    const o = { duration: 360, easing: 'cubic-bezier(.3,1.25,.5,1)' };
    if (card) { card.style.transform = ''; card.classList.add('ww-drag'); const a = play(card, [{ transform: 'translateX(' + x + 'px)' }, { transform: 'none' }], o); if (a) a.onfinish = a.oncancel = () => card.classList.remove('ww-drag'); else card.classList.remove('ww-drag'); }
    if (rev) { play(rev, [{ opacity: rev.style.opacity || 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards', easing: 'linear' }); setTimeout(() => rev.remove(), 300); }
  }
  function swEnd(ok) {
    const s = sw; sw = null; if (!s || !s.go) return;
    cancelAnimationFrame(s.raf); noClick = now() + 400;
    try { s.card.releasePointerCapture(s.id); } catch (e) {}
    const x = swX(s.dx), btn = s.card.querySelector('.check');
    if (!ok || !s.hit || !btn || !s.card.isConnected) { swBack(s.card.isConnected ? s.card : null, s.rev, x); return; }
    lsSet('swiped', '1'); s.card.style.transform = '';
    btn.click(); // stessa strada del pulsante: salvataggio, Annulla, festa
    const c = [...view.querySelectorAll('.list>.card[data-flip]')].find(q => q.dataset.flip === s.flip);
    if (c) { const r = reveal(c, s.text); r.classList.add('hit'); swBack(c, r, x); }
  }
  addEventListener('pointerdown', e => { // su tutta la pagina: un secondo dito, anche sulla barra o sulla testata, annulla il gesto
    if (hintA) hintA.cancel();
    if (sw) { swEnd(false); if (!e.isPrimary) return; } // primario: il gesto di prima è finito senza dirlo (elenco ridisegnato sotto il dito, Safari)
    if (e.pointerType === 'mouse' || !e.isPrimary || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
    const card = swOK(e.target); if (!card || !card.querySelector('.check')) return;
    sw = { id: e.pointerId, card, flip: card.dataset.flip, x: e.clientX, x0: e.clientX, y: e.clientY, dx: 0, go: false, hit: false, raf: 0, rev: null, text: '' };
  }, { passive: true });
  addEventListener('pointermove', e => {
    const s = sw; if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.go) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) || dx < -10) { sw = null; return; }
      if (dx < 12 || dx < Math.abs(dy) * 1.5) return;
      if (!s.card.isConnected) { sw = null; return; }
      s.go = true; s.x = e.clientX; s.text = s.card.querySelector('.check').textContent.trim() + ' visto'; s.card.classList.add('ww-drag'); s.rev = reveal(s.card, s.text);
      try { s.card.setPointerCapture(s.id); } catch (x) {}
    }
    if (!s.card.isConnected) { sw = null; if (s.rev) s.rev.remove(); noClick = now() + 400; return; } // elenco ridisegnato sotto il dito (dati dall'altro telefono)
    s.dx = e.clientX - s.x; const hit = s.dx >= THR && Math.abs(dy) <= Math.max(40, (e.clientX - s.x0) * .5); // se il dito ha curvato in su o in giù stava scorrendo
    if (hit !== s.hit) { s.hit = hit; s.rev.classList.toggle('hit', hit); if (hit) fxBuzz(10); }
    if (!s.raf) s.raf = requestAnimationFrame(() => swDraw(s));
  }, { passive: true });
  addEventListener('pointerup', e => { if (sw && e.pointerId === sw.id) { FX.x = e.clientX; FX.y = e.clientY; swEnd(true); } }, { passive: true });
  addEventListener('pointercancel', e => { if (sw && e.pointerId === sw.id) swEnd(false); }, { passive: true });
  addEventListener('click', e => { if (e.isTrusted && now() < noClick && view.contains(e.target)) { noClick = 0; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  // le prime volte (al massimo tre) la prima card si scosta da sola e mostra che cosa c'è sotto
  function hint() {
    const n = +lsGet('hint') || 0; if (n >= 3 || lsGet('swiped') || !on() || !matchMedia('(pointer:coarse)').matches) return;
    setTimeout(() => safe('invito', () => {
      if (sw || sheet || document.hidden || main.scrollTop > 0 || now() - (FX.pt || -1e9) < 1200) return;
      const card = view.querySelector('.list>.card[data-flip]'); if (!card || !swOK(card) || !card.querySelector('.check')) return;
      lsSet('hint', n + 1); const rev = reveal(card, card.querySelector('.check').textContent.trim() + ' visto'); card.classList.add('ww-drag');
      const a = play(card, [{ transform: 'none' }, { transform: 'translateX(58px)', offset: .35 }, { transform: 'translateX(58px)', offset: .6 }, { transform: 'none' }], { duration: 1300, easing: STD });
      hintA = a; const end = () => { hintA = null; rev.remove(); card.classList.remove('ww-drag'); }; if (a) a.onfinish = a.oncancel = end; else end();
    }), 1900);
  }

  // ---------- 4. festa a fine stagione, più grande a fine serie ----------
  let plan = null, party = null;
  const sd0 = fxShowDiff, conf0 = confetti;
  fxShowDiff = function (show, before, sm0) {
    plan = null; endParty();
    if (on()) safe('festa', () => {
      const full = w => w.length && !w.includes('0'), done = show.seasons.filter(s => full(wstr(show, s)) && !full(String((before || {})[s.n] || '').padEnd(s.eps, '0').slice(0, s.eps))).map(s => s.n), sm = summary(show);
      const all = sm.total && sm.seen === sm.total && sm0.seen < sm0.total;
      if (all && show.status === 'ended') plan = { big: true, show, a: 'Serie finita', b: show.title, c: sm.total + ' episodi visti', t: now() };
      else if (done.length) plan = { big: false, show, a: done.length > 1 ? done.length + ' stagioni finite' : 'Stagione ' + done[0] + ' finita', b: '', c: '', t: now() };
    });
    return sd0.apply(this, arguments);
  };
  confetti = function (big) {
    const p = plan; plan = null;
    if (!p || now() - p.t > 1500 || !on() || document.hidden) return conf0(big);
    if (!safe('festa', () => { feast(p); return true; })) conf0(big);
  };
  function endParty() {
    const p = party; if (!p) return; party = null; clearTimeout(p.t); removeEventListener('pointerdown', endParty, true);
    play(p.el, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); setTimeout(() => p.el.remove(), 170);
  }
  function feast(p) {
    endParty();
    const cov = p.big ? showCover(p.show) : null; if (cov) cov.classList.add('ww-pc');
    const el = h('div', { class: 'ww-party' + (p.big ? ' big' : ''), 'aria-hidden': 'true' }, p.big ? h('div', { class: 'ww-pw' }, h('i', { class: 'ww-rays' }), cov) : null, h('div', { class: 'ww-pt' }, h('strong', {}, p.a), p.b ? h('span', {}, p.b) : null, p.c ? h('small', { class: 'num' }, p.c) : null));
    document.body.append(el);
    const ts = $('toast'); if (!ts.hidden && ts.classList.contains('up')) el.style.top = Math.round(ts.offsetTop + ts.offsetHeight + (p.big ? 34 : 20)) + 'px'; // Annulla resta libero
    party = { el, t: setTimeout(endParty, p.big ? 3000 : 1700) };
    addEventListener('pointerdown', endParty, { capture: true, passive: true }); // non blocca nulla: al primo tocco si toglie
    paper(p.big);
  }
  // coriandoli a tutto schermo nei colori del tema: due cannoni dai lati bassi e, per la serie, una seconda salva e una pioggia dall'alto
  function paper(big) {
    if (FX.cv) { FX.cv.remove(); FX.cv = null; }
    const dpr = Math.min(devicePixelRatio || 1, 1.5), W = innerWidth, H = innerHeight, life = big ? 3400 : 2000;
    const cv = FX.cv = h('canvas', { class: 'fx-confetti', 'aria-hidden': 'true', width: Math.round(W * dpr), height: Math.round(H * dpr), style: 'left:0;top:0;width:' + W + 'px;height:' + H + 'px' });
    document.body.append(cv);
    const g = cv.getContext('2d'), cs = getComputedStyle(document.body), cols = ['--tv', '--film', '--game', '--warn', '--ok', '--accent'].map(v => cs.getPropertyValue(v).trim()).map(c => /^(#|rgb|hsl|color|oklch)/.test(c) ? c : cs.getPropertyValue('--tv').trim() || '#B8321B');
    const R = Math.random, P = [], v0 = Math.sqrt(H) * .72;
    const gun = (n, x, y, dir, at) => { for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + dir * (.12 + R() * .55), v = v0 * (.55 + R() * .6); P.push({ at: at + R() * 90, x, y, vx: Math.cos(a) * v * .8, vy: Math.sin(a) * v, r: R() * 6.28, vr: (R() - .5) * .34, w: 5 + R() * 6, h: 3 + R() * 5, k: P.length % 4, f: R() * 6.28, c: cols[P.length % cols.length] }); } };
    gun(big ? 60 : 38, -6, H * .9, 1, 0); gun(big ? 60 : 38, W + 6, H * .9, -1, 0);
    if (big) { gun(34, -6, H * .7, 1, 520); gun(34, W + 6, H * .7, -1, 520); for (let i = 0; i < 40; i++) P.push({ at: 500 + R() * 1300, x: R() * W, y: -14, vx: (R() - .5) * 1.2, vy: 1 + R() * 1.6, r: R() * 6.28, vr: (R() - .5) * .22, w: 5 + R() * 5, h: 3 + R() * 4, k: i % 4, f: R() * 6.28, c: cols[i % cols.length] }); }
    const stop = () => { clearTimeout(guard); cv.remove(); if (FX.cv === cv) FX.cv = null; }, guard = setTimeout(stop, life + 700), t0 = now(); let prev = t0;
    requestAnimationFrame(function frame(tm) {
      if (FX.cv !== cv) { cv.remove(); clearTimeout(guard); return; }
      const k = Math.min(3, Math.max(0, tm - prev) / 16.7), t = tm - t0; prev = tm;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); if (t >= life) { stop(); return; }
      g.globalAlpha = Math.min(1, (life - t) / 500); const drag = Math.pow(.978, k);
      for (const p of P) {
        if (t < p.at || p.y > H + 20) continue;
        p.vy = Math.min(p.vy + .3 * k, 4.6 + p.w * .16); p.vx *= drag; p.f += .09 * k; p.x += (p.vx + Math.sin(p.f) * .7) * k; p.y += p.vy * k; p.r += p.vr * k;
        const c = Math.cos(p.r) * dpr, s = Math.sin(p.r) * dpr; g.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr); g.fillStyle = p.c;
        if (p.k === 3) { g.beginPath(); g.arc(0, 0, p.w * .42, 0, 6.29); g.fill(); } else { const y = p.h * (.3 + .7 * Math.abs(Math.cos(p.f * 1.6))) * (p.k === 2 ? 2.2 : 1); g.fillRect(-p.w / 2, -y / 2, p.w * (p.k === 2 ? .5 : 1), y); }
      }
      requestAnimationFrame(frame);
    });
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { endParty(); endFlight(); } });

  // ---------- 5. copertine: riflesso mentre arrivano, poi da sfocate a nitide (una volta per immagine) ----------
  const known = new Set();
  function artIn(img) {
    if (known.has(img.src) || !on()) return;
    if (img.complete) { if (img.naturalWidth) known.add(img.src); return; }
    const c = img.parentNode; if (!c) return; img.classList.add('ww-wait');
    // ascoltata direttamente: se arriva mentre il suo elenco è staccato dalla pagina (Scopri) l'evento non passa dal documento e resterebbe invisibile
    img.addEventListener('load', () => artDone(img, true), { once: true }); img.addEventListener('error', () => artDone(img, false), { once: true });
    c.classList.add('ww-load'); c.append(h('i', { class: 'ww-sh', 'aria-hidden': 'true' }));
  }
  const artDone = (img, ok) => {
    const c = img.parentNode; if (!img.classList.contains('ww-wait')) { if (ok) known.add(img.src); return; }
    img.classList.remove('ww-wait'); if (c) { c.classList.remove('ww-load'); c.querySelectorAll('.ww-sh').forEach(x => x.remove()); }
    if (!ok) return; known.add(img.src);
    if (on() && !flight) play(img, [{ opacity: 0, filter: 'blur(9px)', transform: 'scale(1.12)' }, { opacity: 1, filter: 'blur(3px)', offset: .5 }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 420, easing: OUT });
  };
  const isArt = t => t && t.classList && t.classList.contains('sc-art');
  document.addEventListener('load', e => { if (isArt(e.target)) artDone(e.target, true); }, true);
  document.addEventListener('error', e => { if (isArt(e.target)) artDone(e.target, false); }, true);

  // ---------- 7. stati vuoti: piccole illustrazioni, tutte sul ripiano ----------
  const SH = '<path class="l" d="M10 92h140"/><path class="s" d="M24 92v9M136 92v9"/>'; // la mensola
  const ILL = {
    tv: SH + '<g class="p"><path class="l" d="M66 22l14 14 14-14"/><rect class="f" x="40" y="36" width="80" height="50" rx="9"/><rect class="a" x="48" y="44" width="52" height="34" rx="5"/><path class="o" d="M69 53v16l13-8z"/><circle class="d" cx="110" cy="52" r="2.6"/><circle class="d" cx="110" cy="62" r="2.6"/><path class="l" d="M52 86v6M108 86v6"/></g><g class="p"><path class="s" d="M136 92V76"/><path class="g" d="M136 80c-9 0-11-7-11-11 8 0 11 5 11 11zM136 76c0-7 3-11 10-11 0 7-4 11-10 11z"/></g>',
    ok: SH + '<g class="p"><rect class="f" x="22" y="40" width="72" height="46" rx="9"/><path class="l" d="M36 86v6M80 86v6"/><path class="k" d="M44 63l9 9 18-19"/></g><g class="p"><path class="f" d="M106 66h28v14a12 12 0 0 1-12 12h-4a12 12 0 0 1-12-12z"/><path class="l" d="M134 71h4a6 6 0 0 1 0 12h-5"/><path class="v" d="M114 58c-4-5 4-7 0-13M125 58c-4-5 4-7 0-13"/></g>',
    cal: SH + '<g class="p"><rect class="f" x="42" y="26" width="66" height="60" rx="9"/><path class="a" d="M42 44V35a9 9 0 0 1 9-9h48a9 9 0 0 1 9 9v9z"/><path class="l" d="M58 20v11M92 20v11M54 86v6M96 86v6"/><g class="d"><circle cx="57" cy="56" r="3"/><circle cx="69" cy="56" r="3"/><circle cx="81" cy="56" r="3"/><circle cx="93" cy="56" r="3"/><circle cx="57" cy="69" r="3"/><circle cx="69" cy="69" r="3"/></g><circle class="q" cx="87" cy="69" r="7"/></g><g class="p"><path class="g" d="M134 30a13 13 0 1 0 9 20 11 11 0 0 1-9-20z"/></g>',
    film: SH + '<g class="p"><rect class="f" x="26" y="48" width="70" height="40" rx="7"/><path class="a" d="M27 46l3-13 67-12 3 11z"/><path class="n" d="M43 43l6-13M61 40l6-13M79 37l6-13"/><path class="s" d="M36 62h34M36 73h22"/></g><g class="p"><path class="f" d="M108 60h32l-5 32h-22z"/><path class="n2" d="M118 60l2 32M130 60l-2 32"/><g class="g"><circle cx="112" cy="55" r="6"/><circle cx="121" cy="50" r="7"/><circle cx="131" cy="52" r="6.5"/><circle cx="138" cy="57" r="5"/></g></g>',
    dice: SH + '<g class="p"><rect class="f" x="26" y="54" width="60" height="38" rx="6"/><path class="a" d="M26 66v-6a6 6 0 0 1 6-6h48a6 6 0 0 1 6 6v6z"/><path class="s" d="M38 78h26"/></g><g class="p"><rect class="f" x="40" y="22" width="30" height="30" rx="7" transform="rotate(-11 55 37)"/><g class="d"><circle cx="47" cy="31" r="2.6"/><circle cx="55" cy="37" r="2.6"/><circle cx="63" cy="43" r="2.6"/></g></g><g class="p"><path class="g" d="M106 92c0-13 5-17 7-27h14c2 10 7 14 7 27z"/><circle class="g" cx="120" cy="54" r="12"/></g>',
    diary: SH + '<g class="p"><path class="f" d="M34 34a8 8 0 0 1 8-8h56a8 8 0 0 1 8 8v52a6 6 0 0 1-6 6H42a8 8 0 0 1-8-8z"/><path class="a" d="M34 34a8 8 0 0 1 8-8h8v66h-8a8 8 0 0 1-8-8z"/><path class="s" d="M62 44h30M62 56h30M62 68h18"/></g><g class="p"><path class="g" d="M122 34l12 5-19 44-9 8-2-12z"/><path class="n" d="M118 43l12 5"/></g>'
  };
  const illFor = () => { if (sheet) return 'dice'; const k = S.tab === 'film' ? (S.seg.film === 'fdiario' ? 'diary' : 'film') : S.tab === 'giochi' ? 'dice' : S.seg.serie === 'uscita' ? 'cal' : Object.keys(S.shows).length ? 'ok' : 'tv'; return k; };
  function empties(root) {
    const e = root.querySelector(':scope>.empty:not(.ww-e)'); if (!e || e.querySelector('svg')) return;
    e.classList.add('ww-e'); const d = h('div', { class: 'ww-ill', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 160 104" focusable="false">' + ILL[illFor()] + '</svg>'; e.prepend(d); // solo disegni scritti qui sopra
  }
  // un solo osservatore, senza cicli: guarda le immagini aggiunte alle copertine e i figli diretti della vista
  const mo = new MutationObserver(rs => safe('osservatore', () => {
    let top = false;
    for (const r of rs) { if (r.target === view) { top = true; continue; } for (const n of r.addedNodes) if (n.nodeType === 1 && n.className === 'sc-art') artIn(n); }
    if (top) { empties(view); if (flight && flight.follow) flight.follow(); }
  }));
  mo.observe(view, { childList: true, subtree: true }); mo.observe(sbody, { childList: true, subtree: true });

  // ---------- 6. testata che si compatta, ritorno in cima ----------
  // La lista parte da sotto la testata compatta e ha in cima lo spazio della riga del titolo: compattare sposta solo la testata (transform),
  // la lista non si muove di un pixel e la posizione di scorrimento resta quella.
  const head = document.querySelector('.top'), brand = head.querySelector('.brand'), seg = $('seg'), sync = $('sync'); let hb = 0, stT = 0, deep = false;
  const up = h('button', { class: 'ww-up', type: 'button', 'aria-label': 'Torna in cima' }); up.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/></svg>';
  up.addEventListener('click', () => {
    const H = main.clientHeight; if (!on()) { main.scrollTop = 0; return; }
    if (main.scrollTop > H * 2.5) main.scrollTop = H * 2; // da molto lontano: un salto, poi una corsa breve
    try { main.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { main.scrollTop = 0; }
  });
  $('toast').before(up);
  function measure() { const v = Math.max(0, seg.offsetTop - brand.offsetTop); if (v !== hb) { hb = v; HTML.style.setProperty('--ww-hb', hb + 'px'); } }
  const alarm = () => /^(err|full|rej)$/.test(sync.dataset.s || ''); // un salvataggio non riuscito deve restare in vista
  // Il pulsante compare solo mentre si risale da lontano e se ne va da solo: sta al centro, dove non copre né locandine né pulsanti delle card.
  let hi = 0, lo = 0, upT = 0;
  function upWant(y) {
    if (y <= main.clientHeight * 2.5) { hi = lo = y; return false; }
    hi = Math.max(hi, y); lo = Math.min(lo, y); // soglie larghe: le altezze stimate delle card correggono la posizione anche di 30 px
    if (deep ? y - lo > 64 : hi - y <= 48) { if (deep) hi = lo = y; return false; }
    if (!deep) lo = y; else hi = y;
    clearTimeout(upT); upT = setTimeout(() => { if (deep) { deep = false; up.classList.remove('on'); hi = lo = main.scrollTop; } }, 2600); return true;
  }
  function onScroll() {
    stT = 0; const y = main.scrollTop, was = head.classList.contains('ww-compact'), c = !alarm() && (was ? y > hb * .5 : y > hb + 6), s = y > 3, d = upWant(y);
    if (c !== was) head.classList.toggle('ww-compact', c);
    if (s !== head.classList.contains('ww-sc')) head.classList.toggle('ww-sc', s);
    if (d !== deep) { deep = d; up.classList.toggle('on', d); }
    if (flight && flight.follow) flight.follow();
  }
  main.addEventListener('scroll', () => { if (!stT) stT = requestAnimationFrame(onScroll); }, { passive: true });
  measure(); HTML.classList.add('ww');
  if (window.ResizeObserver) new ResizeObserver(measure).observe(brand); addEventListener('resize', measure);
  new MutationObserver(onScroll).observe(sync, { attributes: true, attributeFilter: ['data-s'] });
  const tp0 = toastPlace; // il toast in alto sta sotto la testata: se è intera, più in basso
  toastPlace = function () { tp0.apply(this, arguments); if (!head.classList.contains('ww-compact')) $('toast').style.setProperty('--toast-top', Math.round(main.offsetTop + hb + 4) + 'px'); };

  // ---------- 8. piccole reazioni: scintille sul voto, copertina che vola nella barra quando un titolo entra in lista ----------
  let tabFly = null;
  function stopTab() { if (tabFly) { tabFly.remove(); tabFly = null; } }
  function toTab(cov, tab) {
    const icon = $('tab-' + tab).querySelector('svg'); if (!on() || !cov || !cov.isConnected || !icon || document.hidden) return;
    const a = cov.getBoundingClientRect(), b = icon.getBoundingClientRect(); if (!seenIn(a, main.offsetTop, innerHeight)) return;
    stopTab(); const x = h('div'), el = tabFly = h('div', { class: 'ww-flyer', 'aria-hidden': 'true', style: 'left:' + a.left + 'px;top:' + a.top + 'px;width:' + a.width + 'px;height:' + a.height + 'px' }, x), g = ghost(cov, artOf(cov)); g.style.width = g.style.height = '100%'; x.append(g); document.body.append(el);
    const dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2;
    play(el, [{ transform: 'none' }, { transform: 'translateX(' + dx + 'px)' }], { duration: 560, easing: 'cubic-bezier(.3,.1,.5,1)', fill: 'both' });
    const an = play(x, [{ transform: 'none', opacity: 1, easing: 'cubic-bezier(.2,.7,.4,1)' }, { transform: 'translateY(-26px) scale(1.12)', opacity: 1, offset: .26, easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: 'translateY(' + dy * .94 + 'px) scale(.3)', opacity: .95, offset: .92 }, { transform: 'translateY(' + dy + 'px) scale(.16)', opacity: 0 }], { duration: 560, fill: 'both' });
    const end = () => { el.remove(); if (tabFly === el) tabFly = null; play(icon, [{ transform: 'none' }, { transform: 'translateY(3px) scale(1.18,.84)', offset: .25 }, { transform: 'translateY(-4px) scale(.94,1.1)', offset: .6 }, { transform: 'none' }], { duration: 420, easing: OUT }); };
    if (an) an.onfinish = end; else { el.remove(); tabFly = null; }
  }
  const tapCov = ms => !sheet && tap && now() - tap.t < ms && tap.cov ? (tap.cov.isConnected ? tap.cov : findCov({ key: tap.cov.dataset.art || '-', n: 0 })) : null;
  function sparks() {
    const b = sbody.querySelector('.votes button[aria-pressed="true"]:not(.half)'); if (!b || !on()) return;
    const r = b.getBoundingClientRect(); if (!r.width) return;
    const el = h('div', { class: 'ww-sparks', 'aria-hidden': 'true', style: 'left:' + (r.left + r.width / 2) + 'px;top:' + (r.top + r.height / 2) + 'px' }); document.body.append(el);
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 - 1.57, d = 34 + (i % 2) * 13, p = h('i', { class: i % 3 ? '' : 'o' }); el.append(p); play(p, [{ transform: 'translate(0,0) scale(.4)', opacity: 1 }, { transform: 'translate(' + Math.cos(a) * d + 'px,' + Math.sin(a) * d + 'px) scale(1)', opacity: 1, offset: .55 }, { transform: 'translate(' + Math.cos(a) * d * 1.2 + 'px,' + (Math.sin(a) * d * 1.2 + 5) + 'px) scale(0)', opacity: 0 }], { duration: 560, easing: OUT, fill: 'both' }); }
    setTimeout(() => el.remove(), 580);
    play(b, [{ transform: 'none' }, { transform: 'scale(1.16)', offset: .3 }, { transform: 'scale(.97)', offset: .6 }, { transform: 'none' }], { duration: 380, easing: OUT });
  }
  const id0 = fxItemDiff, add0 = addShow;
  fxItemDiff = function (kind, id, a, b) {
    const out = id0.apply(this, arguments);
    if (on()) safe('reazione', () => {
      const o = a || {}, n = b || {};
      if (n.rate != null && n.rate !== o.rate && n.rate < 10 && sheet) setTimeout(() => safe('voto', sparks), (Math.floor(n.rate) - 1) * 22 + 130);
      if ((kind === 'films' || kind === 'games') && (n.own || n.wish) && !(o.own || o.wish || o.rate != null)) { const c = tapCov(400); if (c) toTab(c, kind === 'films' ? 'film' : 'giochi'); }
    });
    return out;
  };
  addShow = function () {
    const had = Object.keys(S.shows).length, s = add0.apply(this, arguments);
    if (on() && Object.keys(S.shows).length > had) safe('aggiunta', () => { const c = tapCov(15000); if (c) toTab(c, 'serie'); }); // i dati della serie possono arrivare dopo qualche secondo
    return s;
  };
  empties(view); hint();
})();
