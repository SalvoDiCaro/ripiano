'use strict';
/* Ripiano: guida. Primo avvio, installazione, novità, versioni.
   Un messaggio alla volta, in un unico <aside> accanto a #view (come l'invito di anno.js): non copre nulla e i ridisegni non lo toccano.
   Priorità: aggiornamento, benvenuto, novità, installazione. Aggiornamento e novità nascondono per un momento l'invito dell'anno (guida.css),
   l'installazione aspetta che non ci sia. Dati solo di questo telefono: localStorage ripiano.guida.* */
(function () { try {
  // ================= NOVITÀ: si aggiorna solo qui =================
  // A ogni giro cambiare id (una data): la scheda si ripropone una volta per telefono. Quattro o cinque voci: icona (ICO), titolo, una frase, dove porta.
  const NOVITA = {
    id: '2026-12-31b',
    voci: [
      { ico: 'cal', t: 'Film e serie in uscita', p: 'I prossimi film e le nuove stagioni, con la data prevista.', go: () => { closeSheet(); S.seg.film = 'fuscita'; if (S.wantSeg) delete S.wantSeg.film; go('film'); } },
      { ico: 'year', t: 'Stato di ogni serie', p: 'In pari, completata, da iniziare: lo vedi in Tutte, e puoi filtrare.', go: () => goSerie('tutte') },
      { ico: 'star', t: 'Liste', p: 'Mettete insieme serie, film e giochi, con un nome e un\'emoji.', go: () => openSheet({ type: 'liste' }) },
      { ico: 'cards', t: 'Cosa guardiamo stasera?', p: 'Scegliete a turno, in segreto. Alla fine escono i titoli che piacciono a tutti e due.', go: () => openSheet({ type: 'stasera' }) },
      { ico: 'swipe', t: 'Scorri per segnare visto', p: 'In Da vedere trascina una serie verso destra: l\'episodio è segnato.', go: goSwipe }
    ]
  };
  const HOUR = 36e5, DAY = 24 * HOUR, now = () => Date.now(), KEY = 'ripiano.guida.';
  const ram = {}; // se la memoria del telefono non è disponibile vale per questa apertura
  const mem = {
    get(k) { if (k in ram) return ram[k]; try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (e) { return null; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(KEY + k); else localStorage.setItem(KEY + k, JSON.stringify(v)); delete ram[k]; } catch (e) { ram[k] = v; } } // riuscita: si rilegge dal telefono, così due schede aperte si vedono
  };
  const still = () => FX.off.matches, main = $('main'), view = $('view');

  // ---------- disegni originali ----------
  const S24 = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
  const ICO = {
    cards: '<rect x="9" y="4.5" width="11" height="15" rx="2.5" transform="rotate(8 14.5 12)"/><path d="M7 6.2L4.6 7a2 2 0 0 0-1.3 2.5l3 9.2"/><path d="M14.3 14.6l-2.2-2.3a1.4 1.4 0 0 1 2.2-1.7 1.4 1.4 0 0 1 2.4 1.4z"/>',
    year: '<path d="M3 20.5h18"/><rect x="4.5" y="11" width="4" height="9.5" rx="1"/><rect x="10" y="4" width="4" height="16.5" rx="1"/><rect x="15.5" y="8" width="4" height="12.5" rx="1"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="15.5" cy="15" r="1.4" fill="currentColor"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1.1" fill="currentColor"/><circle cx="15" cy="15" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/>',
    swipe: '<rect x="2.5" y="7" width="12" height="10" rx="2.5"/><path d="M17 12h5M19.5 9.2L22.3 12l-2.8 2.8"/><path d="M5.8 12l2 2 3.6-3.8"/>',
    fresh: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20.5 3v4.5H16"/>',
    star: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 16v4M16.5 18h4"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.8"/><path d="M12 7v7M9.2 11.4L12 14.2l2.8-2.8"/>',
    go: '<path d="M9 5l7 7-7 7"/>'
  };
  const svg = (cls, html) => { const s = h('span', { class: cls, 'aria-hidden': 'true' }); s.innerHTML = html; return s; }; // solo disegni scritti in questo file
  const ico = k => svg('gu-i', S24 + (ICO[k] || ICO.star) + '</svg>');

  // ---------- telefono e browser ----------
  const UA = navigator.userAgent, desk = /Macintosh/.test(UA) && navigator.maxTouchPoints > 1, big = Math.min(screen.width, screen.height) >= 600; // iPad, e iPhone con "sito desktop", si dichiarano Mac
  const ipad = /iPad/.test(UA) || (desk && big), ios = ipad || desk || /iPhone|iPod/.test(UA), android = /Android/.test(UA);
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|\bLine\/|MicroMessenger|WhatsApp|Snapchat|TikTok|musical_ly|BytedanceWebview|Telegram|; wv\)/i.test(UA) || (ios && !/Safari\//.test(UA));
  const other = ios && /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|OPX\/|GSA\/|DuckDuckGo|Ddg\/|YaBrowser|Brave|Focus\//.test(UA), safari = ios && !inApp && !other;
  const saf = safari ? +(/Version\/(\d+)/.exec(UA) || [])[1] || 0 : 0; // da iOS 26 il numero del sistema nello user agent è fermo: conta quello di Safari
  const installed = () => { try { return navigator.standalone === true || ['standalone', 'minimal-ui'].some(m => matchMedia('(display-mode: ' + m + ')').matches); } catch (e) { return false; } };

  // ---------- scaffale ----------
  const empty = () => KINDS.every(k => !Object.keys(S[k]).length);
  const space = () => { try { const v = JSON.parse(localStorage.getItem('ripiano.space')); return typeof v === 'string' && /^[A-Z2-9]{24,40}$/.test(v) ? v : ''; } catch (e) { return ''; } };
  const annoY = () => { const y = +today().slice(0, 4); return today().slice(5) <= '01-31' ? y - 1 : y; };
  if (mem.get('nov') == null && empty() && !space()) mem.set('nov', NOVITA.id); // chi parte da zero: per lui è tutto nuovo, niente elenco
  mem.set('aperture', Math.min(99, (+mem.get('aperture') || 0) + 1));

  // ================= versioni =================
  // La versione di questa pagina è nell'indirizzo dei suoi file (?v=…, vedi build.py); quella online nel nome della cache in sw.js, che il service
  // worker lascia sempre passare dalla rete. La versione è un'impronta, non un numero: si ricordano quelle già viste qui, così un server rimasto
  // indietro non fa proporre come nuova una versione vecchia.
  const VER = (() => { const s = document.querySelector('script[src*="guida.js"]'), m = s && /[?&]v=([0-9a-f]{6,40})/.exec(s.getAttribute('src')); return m ? m[1] : ''; })();
  const ran = () => { const v = mem.get('viste'); return Array.isArray(v) ? v : []; };
  if (VER && ran()[0] !== VER) { if (!ran().includes(VER)) { mem.set('online', null); } mem.set('viste', [VER].concat(ran().filter(x => x !== VER)).slice(0, 12)); }
  let checking = false, updating = false;
  // versione da proporre: diversa, mai girata qui, non rimandata e non già tentata senza riuscirci
  function pending() {
    const v = mem.get('online'); if (!VER || typeof v !== 'string' || v === VER || ran().includes(v)) return '';
    return v;
  }
  function offer() { const v = pending(); if (!v) return ''; for (const k of ['dopo', 'tentata']) { const x = mem.get(k), d = x && now() - x.t; if (x && x.v === v && d >= 0 && d < (k === 'dopo' ? DAY : 6 * HOUR)) return ''; } return v; }
  const nap = ms => new Promise(z => setTimeout(z, ms));
  async function ask(url, opt, ms, read) {
    const c = window.AbortController ? new AbortController() : null; let t = 0;
    try { return await Promise.race([(async () => { const r = await fetch(url, Object.assign({ cache: 'no-store' }, opt, c ? { signal: c.signal } : null)); return [r, read ? await r.text() : '']; })(), new Promise((_, no) => { t = setTimeout(() => { if (c) c.abort(); no(new Error('tempo')); }, ms); })]); }
    finally { clearTimeout(t); }
  }
  // I file non vengono pubblicati tutti nello stesso istante: una versione si propone solo quando la pagina nuova e ogni suo file ci sono davvero.
  async function published(v) {
    const url = 'index.html?v=' + v + '-' + now(); // indirizzo che il service worker non usa mai per aprire l'app
    try {
      const [r, html] = await ask(url, null, 15000, true), refs = r.ok ? [...html.matchAll(/(?:src|href)="([\w.-]+\.(js|css))\?v=([0-9a-f]+)"/g)] : [];
      if (!refs.some(x => x[1] === 'guida.js') || refs.some(x => x[3] !== v)) return false;
      for (let i = 0; i < refs.length; i += 6) {
        const ok = await Promise.all(refs.slice(i, i + 6).map(async x => { const [f] = await ask(x[1] + '?v=' + v, { method: 'HEAD' }, 15000); return f.ok && (x[2] === 'js' ? /javascript/ : /css/).test(f.headers.get('content-type') || ''); }));
        if (ok.includes(false)) return false;
      }
      return true;
    } catch (e) { return false; }
    finally { setTimeout(async () => { try { for (const k of await caches.keys()) if (k.startsWith('ripiano-')) await (await caches.open(k)).delete(url); } catch (e) {} }, 800); }
  }
  const later = () => { mem.set('online', null); mem.set('controllo', now() - HOUR + 6e5); setTimeout(check, 605e3); }; // non è ancora tutta online: si riguarda tra dieci minuti
  async function check() {
    if (!VER || checking || updating || document.hidden || navigator.onLine === false || !/^https?:$/.test(location.protocol)) return;
    const d = now() - (+mem.get('controllo') || 0); if (d >= 0 && d < HOUR) return;
    checking = true; mem.set('controllo', now()); // si segna prima: anche una richiesta fallita conta, al massimo una all'ora
    try {
      const [r, text] = await ask('sw.js?t=' + now(), null, 10000, true), m = r.ok ? /'ripiano-([0-9a-f]{6,40})'/.exec(text) : null, v = m && m[1];
      if (v) { if (v === VER || ran().includes(v) || v === mem.get('online') || await published(v)) mem.set('online', v); else later(); soon(); }
    } catch (e) {}
    checking = false;
  }
  setTimeout(check, 4000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(check, 1500); });
  addEventListener('pageshow', e => { if (e.persisted) setTimeout(check, 1500); });
  addEventListener('focus', () => setTimeout(check, 1500));

  // Tutto quello che è cambiato e non ancora inviato deve essere nella memoria del telefono prima di ricaricare.
  // Se lì c'è altro (un'altra scheda aperta ha scritto lo stesso titolo) le due copie si fondono, non si coprono.
  function onDisk() {
    if (!dirtyAny()) return true;
    let ok = true; const q = LS.get('dirty') || {}; let miss = false;
    for (const k of KINDS) {
      const ids = Object.keys(dirty[k]); if (!ids.length) continue;
      const d = LS.get(k) || {}, off = ids.filter(id => !sameDocs(d[id], S[k][id]));
      if (off.length) {
        for (const id of off) { if (!S[k][id]) delete d[id]; else d[id] = VALID[k](d[id]) ? mergeDoc(k, d[id], S[k][id], markBase(dirty[k][id])) : S[k][id]; }
        if (!LS.set(k, d)) ok = false;
      }
      if (ids.some(id => !q[k] || !q[k][id])) { q[k] = Object.assign({}, q[k], dirty[k]); miss = true; }
    }
    if (miss && !LS.set('dirty', q)) ok = false;
    return ok;
  }
  // Scarica la versione nuova mentre quella in uso resta intera: la copia vecchia la toglie il service worker nuovo, solo dopo aver salvato tutti i file.
  async function download(v) {
    let reg = null; try { reg = window.caches && navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null; } catch (e) {}
    if (!reg) return await published(v) ? 'ok' : 'no';
    const up = await Promise.race([reg.update().then(() => 'ok', () => 'no'), nap(20000)]); if (!up) return 'lenta';
    const w = reg.installing || reg.waiting;
    if (w) {
      await new Promise(z => { const f = () => { if (w.state === 'activated' || w.state === 'redundant') z(); }; w.addEventListener('statechange', f); setTimeout(z, 60000); f(); });
      if (w.state !== 'activated') return w.state === 'redundant' ? 'no' : 'lenta';
    }
    for (const k of await caches.keys()) { const n = /^ripiano-([0-9a-f]{6,40})$/.exec(k); if (!n || n[1] === VER) continue; const p = await (await caches.open(k)).match('./'); if (p && (await p.text()).includes('?v=' + n[1] + '"')) return 'ok'; }
    return 'no';
  }
  const typing = () => { const a = document.activeElement; return !!(a && a.matches && a.matches('input:not([type=checkbox]),textarea,select')); };
  async function update(btn) {
    if (updating) return;
    const v = pending(); if (!v) return;
    if (navigator.onLine === false) { toast('Sei senza rete: riprova quando torna la connessione.'); return; }
    updating = true; const label = btn.textContent, from = sheet; btn.disabled = true; btn.textContent = 'Scarico…';
    let out = 'no'; try { out = await download(v); } catch (e) {}
    const stop = msg => { updating = false; btn.disabled = false; btn.textContent = label; toast(msg); soon(); };
    if (out !== 'ok') { if (out === 'no' && navigator.onLine !== false) later(); stop(out === 'lenta' ? 'La connessione è lenta: riprova tra poco.' : navigator.onLine === false ? 'Sei senza rete: riprova quando torna la connessione.' : 'La nuova versione non è ancora pronta: te la ripropongo più tardi.'); return; }
    while ((sheet && sheet !== from) || typing()) await nap(600); // nel frattempo si è aperto o si sta scrivendo qualcosa: si aspetta
    // le scritture in viaggio finiscono (al massimo 5 secondi); le altre restano segnate "da inviare" e ripartono alla riapertura
    for (let i = 0; i < 25 && navigator.onLine !== false && syncState().writing; i++) await nap(200);
    if (!onDisk()) { stop('Memoria del telefono piena: prima di aggiornare scarica una copia da Condividi.'); return; }
    mem.set('tentata', { v, t: now() }); // se dopo la ricarica la versione è ancora quella di prima, non si ripropone a ripetizione
    location.reload();
  }

  // ================= installazione =================
  let bip = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e; soon(); });
  addEventListener('appinstalled', () => { bip = null; mem.set('inst', { n: 9, t: now() }); if (sheet && sheet.type === 'guinst') { sheet.done = true; renderSheet(); } soon(); });
  if (installed() && !ios) mem.set('inst', { n: 9, t: now() }); // su Android browser e app hanno la stessa memoria
  // invito dalla seconda apertura, con qualcosa sullo scaffale; chiuso una volta torna dopo 30 giorni, chiuso due volte non torna più
  const instOff = () => { const x = mem.get('inst'); return !!x && (x.n >= 2 || now() - x.t < 30 * DAY); };
  const instNo = () => { const x = mem.get('inst'); mem.set('inst', { n: ((x && x.n) || 0) + 1, t: now() }); };
  const canInst = () => !installed() && !instOff() && (bip || ios) && (+mem.get('aperture') || 0) >= 2 && !(empty() && !space());
  async function install() {
    const e = bip; if (!e) return; bip = null; // si può usare una volta sola: il browser ne manda un altro se serve
    let out = ''; try { await e.prompt(); out = ((await e.userChoice) || {}).outcome; } catch (x) {}
    if (out === 'dismissed') instNo();
    if (sheet && sheet.type === 'guinst') { if (out === 'accepted') sheet.done = true; renderSheet(); } soon();
  }

  // telefono visto di fronte: 0 il pulsante Condividi, 1 la voce del menu, 2 l'icona nella schermata Home
  const SHARE = '<path d="M-7 -3h-3v15h20v-15h-3M0 5v-17M-5 -7l5 -5 5 5"/>';
  const FRAME = '<rect class="p" x="42" y="5" width="96" height="130" rx="15"/>', shelfs = '<path class="s" d="M56 62h68M56 92h68"/><rect class="g" x="60" y="42" width="13" height="19" rx="2"/><rect class="g" x="77" y="36" width="13" height="25" rx="2"/><rect class="g" x="60" y="72" width="20" height="19" rx="2"/><rect class="g" x="84" y="68" width="12" height="23" rx="2"/>';
  const ART = [
    () => FRAME + shelfs + (saf >= 26 && !ipad ? '<rect class="g" x="50" y="107" width="' + (saf > 26 ? 80 : 58) + '" height="20" rx="10"/><path class="s" d="M76 117h' + (saf > 26 ? 34 : 14) + '"/>' + (saf > 26 ? '<path class="hl hm" d="M56 112h10M56 117h10M56 122h6"/><circle class="r" cx="61" cy="117" r="14"/>' : '<path class="hl" d="M114.500 117h.01M120 117h.01M125.500 117h.01"/><circle class="r" cx="120" cy="117" r="13"/>') : ipad || other ? '<path class="s" d="M42 29h96"/><g class="hl" transform="translate(121 18) scale(.5)">' + SHARE + '</g><circle class="r" cx="121" cy="18" r="13"/>' : '<path class="s" d="M42 109h96"/><path class="s" d="M56 122h10M114 122h10"/><g class="hl" transform="translate(90 122) scale(.6)">' + SHARE + '</g><circle class="r" cx="90" cy="121" r="16"/>'),
    () => FRAME + '<path class="s" d="M60 24h34"/><rect class="g" x="52" y="36" width="76" height="24" rx="6"/><path class="s" d="M60 48h36"/><rect class="on" x="50" y="66" width="80" height="28" rx="7"/><path class="w" d="M59 80h30"/><g class="w"><rect x="108" y="72" width="16" height="16" rx="4"/><path d="M116 76v8M112 80h8"/></g><rect class="g" x="52" y="100" width="76" height="24" rx="6"/><path class="s" d="M60 112h26"/>',
    () => FRAME + ['54 20', '82 20', '110 20', '54 48', '110 48'].map(p => '<rect class="g" x="' + p.split(' ')[0] + '" y="' + p.split(' ')[1] + '" width="18" height="18" rx="5"/>').join('') + '<rect class="ic" x="77" y="43" width="28" height="28" rx="7"/><path class="icr" d="M86 64V51h5.5a4 4 0 0 1 0 8H86M91 59l4.500 5"/><circle class="icd" cx="99.500" cy="63.500" r="2"/><path class="s" d="M60 122h60"/>'
  ];
  const step = (n, art, title, ...text) => h('li', { class: 'gu-st' }, art == null ? null : svg('gu-art', '<svg viewBox="38 2 104 136" focusable="false">' + ART[art]() + '</svg>'),
    h('div', { class: 'gu-sx' }, h('h3', {}, h('span', { class: 'gu-n num' }, n), title, art === 0 ? glyph() : null), ...text.filter(Boolean).map(t => h('p', {}, t))));

  const glyph = () => svg('gu-gl', '<svg viewBox="-13 -15 26 30" focusable="false">' + SHARE + '</svg>');
  // Dove sta Condividi: iOS 27 nel menu a sinistra dell'indirizzo, iOS 26 nei tre puntini a destra, prima e su iPad è in vista
  const see = 'Se vedi già il quadrato con la freccia, tocca quello.';
  const first = () => saf > 26 && !ipad ? step(1, 0, 'Apri il menu e tocca Condividi', 'È il pulsante a sinistra dell\'indirizzo.', see)
    : saf === 26 && !ipad ? step(1, 0, 'Tocca i tre puntini, poi Condividi', 'Sono a destra dell\'indirizzo.', see)
    : step(1, 0, 'Tocca Condividi', ipad ? 'È il quadrato con la freccia, in alto. Se manca, è nel menu accanto all\'indirizzo.' : other ? 'È il quadrato con la freccia, accanto all\'indirizzo o nel menu del browser.' : 'È il quadrato con la freccia, in basso.');

  async function copyCode(code) {
    try { await navigator.clipboard.writeText(code); return true; } catch (e) {}
    try { const a = h('textarea', { readonly: true, class: 'gu-clip', 'aria-hidden': 'true', tabindex: '-1' }); a.value = code; $('sheet-body').append(a); a.select(); a.setSelectionRange(0, 99); const ok = document.execCommand('copy'); a.remove(); return ok; } catch (e) { return false; }
  }
  // Su iPhone l'app nella schermata Home ha una memoria sua: chi ha già dei dati nel browser deve portarsi dietro il codice
  function codeBox(sh) {
    const code = space();
    if (code) {
      const left = syncState().dirty, say = h('p', { class: 'note', role: 'status' }, left ? 'Sto ancora inviando ' + (left === 1 ? '1 modifica' : left + ' modifiche') + ': resta qui un momento.' : sh.copied || 'Tutto inviato: lo scaffale ti aspetta anche lì.');
      const b = h('button', { class: 'btn', type: 'button', 'data-k': 'gu-copy', onclick: async () => { const ok = await copyCode(code); sh.show = !ok; sh.done1 = ok; sh.copied = ok ? 'Ora aggiungi Ripiano alla schermata Home.' : 'Copialo a mano: tieni premuto sul codice e scegli Copia.'; if (sheet === sh) renderSheet(); } }, sh.done1 ? 'Codice copiato' : 'Copia il codice');
      return h('section', { class: 'gu-code' }, h('h3', {}, 'Prima copia il tuo codice'), h('p', {}, 'L\'app nella schermata Home può partire vuota: con il codice ritrovi tutto.'),
        sh.show ? h('p', { class: 'num sa-code' }, code.replace(/(.{4})/g, '$1 ').trim()) : null, b, say); // il codice è una chiave: si mostra solo se non si riesce a copiarlo
    }
    if (empty()) return null;
    return h('section', { class: 'gu-code' }, h('h3', {}, 'Prima metti in salvo lo scaffale'),
      h('p', {}, 'L\'app nella schermata Home può partire vuota. Con lo scaffale condiviso hai un codice per ritrovare tutto.'),
      h('button', { class: 'btn', type: 'button', 'data-k': 'gu-make', onclick: () => { mem.set('riprendi', now()); openSheet({ type: 'dati' }); const b = [...$('sheet-body').querySelectorAll('button')].find(x => x.textContent === 'Crea lo scaffale condiviso'); if (b) b.click(); } }, 'Crea lo scaffale condiviso'),
      h('p', { class: 'note' }, 'Serve la connessione. Poi torni qui.'));
  }
  SHEETS.guinst = body => {
    const sh = sheet; $('sheet-title').textContent = 'Ripiano nella schermata Home';
    const add = (...x) => body.append(...x.filter(Boolean));
    if (sh.done || installed()) { add(h('p', {}, sh.done ? 'Fatto. Cerca l\'icona di Ripiano tra le tue app.' : 'Ripiano è già installata: la stai usando adesso.'), h('button', { class: 'btn', type: 'button', onclick: closeSheet }, 'Va bene')); return; }
    if (inApp && !bip) { const app = ios ? 'Safari' : 'Chrome'; add(h('p', {}, 'Sei dentro un\'altra app: da qui Ripiano non si può installare.'), h('ol', { class: 'gu-steps', role: 'list' }, step(1, null, 'Apri Ripiano in ' + app, ios ? 'Tocca i tre puntini o la bussola, poi Apri in Safari o Apri nel browser.' : 'Tocca i tre puntini, poi Apri in Chrome o Apri nel browser.'), step(2, null, 'Torna in questa scheda', 'Tocca il pulsante in alto accanto a Numeri, poi in fondo Installa Ripiano.'))); return; }
    if (ios) {
      const box = codeBox(sh), linked = !!space() || !empty(); if (box) add(box);
      add(h('ol', { class: 'gu-steps', role: 'list' },
        first(),
        step(2, 1, 'Aggiungi alla schermata Home', saf >= 26 || other ? 'Se non vedi la voce, scorri o tocca Visualizza altro.' : 'Scorri l\'elenco fino a questa voce.', saf >= 26 ? 'Tieni acceso Apri come app web e tocca Aggiungi.' : 'Poi tocca Aggiungi.', other ? 'Se la voce non c\'è, apri Ripiano in Safari.' : null),
        step(3, 2, 'Apri Ripiano dalla nuova icona', linked ? 'Se è vuota, tocca Ho il codice dell\'altro telefono e incollalo.' : 'Comincia direttamente da lì: i dati restano nell\'app.')));
      return;
    }
    add(h('p', {}, 'Si apre a tutto schermo, come le altre app, e funziona anche senza rete. I dati restano quelli di adesso.'));
    if (bip) { add(h('button', { class: 'btn', type: 'button', 'data-k': 'gu-inst', onclick: install }, 'Installa Ripiano')); return; }
    if (android) add(h('ol', { class: 'gu-steps', role: 'list' }, step(1, null, 'Apri il menu del browser', 'Di solito sono tre puntini o tre linee, in alto o in basso.'), step(2, null, 'Scegli Installa app', 'In alcuni browser si chiama Aggiungi a schermata Home.')), h('p', { class: 'note' }, 'Se la voce non c\'è, Ripiano potrebbe essere già installata: cercala tra le app.'));
    else add(h('p', { class: 'note' }, 'Per averla sul telefono apri questo stesso indirizzo dal telefono e torna in questa scheda.'));
  };
  addEventListener('ripiano:sync', () => { if (sheet && sheet.type === 'guinst' && !document.hidden) renderSheet(); });

  // ================= novità =================
  function goSerie(seg) { closeSheet(); S.seg.serie = seg; if (S.wantSeg) delete S.wantSeg.serie; go('serie'); }
  function goCalendar() {
    if (window.Calendario && Calendario.state) { Calendario.state.mode = 'calendario'; try { localStorage.setItem('ripiano.calendario.vista', 'calendario'); } catch (e) {} }
    goSerie('uscita');
    setTimeout(() => { if (!sheet && S.seg.serie === 'uscita' && !view.querySelector('.cal-head')) toast('Il calendario compare quando una serie ha una data di uscita.'); }, 500);
  }
  function goSwipe() {
    goSerie('vedere');
    setTimeout(() => {
      if (sheet || S.tab !== 'serie' || S.seg.serie !== 'vedere') return;
      const card = [...view.querySelectorAll('.list>.card[data-flip]')].find(c => c.querySelector('.check'));
      if (!card) { toast('Quando avrai un episodio da vedere, trascina la serie verso destra.'); return; }
      toast(still() ? 'Con il movimento ridotto si segna con il pulsante accanto al titolo.' : 'Ora prova tu: trascina una serie verso destra.');
      if (still() || !card.animate) return;
      try { card.scrollIntoView({ block: 'nearest' }); } catch (e) {}
      const a = card.animate([{ transform: 'none' }, { transform: 'translateX(64px)', offset: .3 }, { transform: 'translateX(64px)', offset: .55 }, { transform: 'none' }], { duration: 1300, easing: 'cubic-bezier(.4,0,.2,1)' });
      addEventListener('pointerdown', () => a.cancel(), { once: true, capture: true });
    }, 520);
  }
  const seenNews = () => { mem.set('nov', NOVITA.id); };
  SHEETS.gunov = body => {
    const sh = sheet; $('sheet-title').textContent = 'Novità'; seenNews();
    const l = h('ul', { class: 'gu-nov' + (sh.old || still() ? '' : ' in') }, NOVITA.voci.map((v, i) => h('li', { style: '--i:' + i }, ico(v.ico),
      h('div', { class: 'gu-nx' }, h('h3', {}, v.t), h('p', {}, v.p)),
      h('button', { class: 'btn ghost small', type: 'button', 'data-k': 'gu-try-' + i, 'aria-label': 'Provalo: ' + v.t, onclick: () => { try { v.go(); } catch (e) { console.error('guida', e); closeSheet(); } } }, 'Provalo'))));
    sh.old = true; body.append(l, h('p', { class: 'note' }, 'Le ritrovi quando vuoi dal pulsante in alto accanto a Numeri, in fondo alla scheda.'));
  };

  // ---------- in fondo a Dati e condivisione ----------
  const dati0 = SHEETS.dati;
  if (dati0) SHEETS.dati = body => {
    dati0(body);
    try {
      const v = pending();
      body.append(...[h('h2', { class: 'sec' }, 'L\'app'),
        v ? h('button', { class: 'btn', type: 'button', 'data-k': 'gu-upd', onclick: e => update(e.currentTarget) }, 'Aggiorna Ripiano') : null,
        h('button', { class: 'btn ghost', type: 'button', 'data-k': 'gu-news', onclick: () => openSheet({ type: 'gunov' }) }, 'Novità'),
        installed() ? null : h('button', { class: 'btn ghost', type: 'button', 'data-k': 'gu-how', onclick: () => openSheet({ type: 'guinst' }) }, 'Installa Ripiano')].filter(Boolean));
    } catch (e) { console.error('guida', e); }
  };
  function join() { openSheet({ type: 'dati' }); const i = $('sa-join'); if (!i) return; try { i.focus({ preventScroll: true }); i.scrollIntoView({ block: 'center' }); } catch (e) {} }

  // ================= il messaggio =================
  let box = null, stepN = 1, lateT = 0, shownAt = -1e9;
  const x = (label, fn) => h('button', { class: 'gu-x', type: 'button', 'aria-label': label, onclick: () => { fn(); refocus(); } }, '×');
  const refocus = () => { decide(); try { ((box && box.querySelector('button')) || $('tab-' + S.tab)).focus({ preventScroll: true }); } catch (e) {} };
  const strip = (i, t, p, fn, no, act) => [act ? h('div', { class: 'gu-m' }, ico(i), h('span', { class: 'gu-t' }, h('strong', {}, t), h('span', {}, p)), act)
    : h('button', { class: 'gu-m', type: 'button', onclick: fn }, ico(i), h('span', { class: 'gu-t' }, h('strong', {}, t), h('span', {}, p))), no];
  const setStep = n => { stepN = n; decide(); const f = box && box.querySelector('h2'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {} };
  const skip = () => mem.set('ben', now());
  const way = (cls, t, p, fn) => h('button', { class: 'gu-way ' + cls, type: 'button', onclick: fn }, h('span', { class: 'gu-t' }, h('strong', {}, t), p ? h('span', {}, p) : null), svg('gu-go', S24 + ICO.go + '</svg>'));
  function welcome() {
    const top = t => h('div', { class: 'gu-wh' }, h('h2', { tabindex: '-1' }, t), h('button', { class: 'gu-skip', type: 'button', onclick: () => { skip(); refocus(); } }, 'Salta'));
    const back = h('button', { class: 'gu-back', type: 'button', onclick: () => setStep(1) }, 'Indietro');
    if (stepN === 2) return [top('Da cosa cominci?'),
      way('film', 'Un film', 'Visti, da vedere e voti', () => { S.seg.film = catSeg('film'); go('film'); }),
      way('game', 'Un gioco da tavolo', 'Collezione, partite e punteggi', () => { S.seg.giochi = catSeg('giochi'); go('giochi'); }),
      view.querySelector('.imp-open') ? way('imp', 'Porto tutto da un\'altra app', 'TV Time, Trakt, Letterboxd, IMDb o BGG', () => { const b = view.querySelector('.imp-open'); if (b) b.click(); }) : null, back];
    if (stepN === 3) return [top('Prima l\'icona, poi il codice'), h('p', {}, 'Su iPhone l\'app nella schermata Home ha dati suoi: aggiungila adesso e inserisci il codice lì.'),
      way('tv', 'Mostrami come si aggiunge', '', () => openSheet({ type: 'guinst' })), way('imp', 'Inserisco il codice qui', '', join), back];
    return [top('Benvenuti su Ripiano'), h('p', {}, 'Serie, film e giochi da tavolo su un unico scaffale, anche in due.'),
      way('tv', 'Aggiungi la prima serie', 'Segni gli episodi e sai quando esce il prossimo', () => { openSheet({ type: 'add' }); }),
      way('film', 'Comincio da altro', 'Un film, un gioco o i dati di un\'altra app', () => setStep(2)),
      way('game', 'Ho il codice dell\'altro telefono', 'Vedo subito lo stesso scaffale', () => { if (ios && !installed()) setStep(3); else join(); }),
      ios && installed() ? h('p', { class: 'note' }, 'Usavi già Ripiano nel browser? I titoli sono ancora lì: aprilo, tocca il pulsante accanto a Numeri e copia il codice.') : null];
  }
  const KINDSM = {
    agg: () => strip('fresh', 'Nuova versione', 'I tuoi dati restano dove sono', null, x('Più tardi', () => mem.set('dopo', { v: pending(), t: now() })), h('button', { class: 'btn small', type: 'button', onclick: e => update(e.currentTarget) }, 'Aggiorna')),
    ben: welcome,
    nov: () => strip('star', 'Cosa c\'è di nuovo', NOVITA.voci.length + ' cose da provare insieme', () => { openSheet({ type: 'gunov' }); }, x('Nascondi le novità', seenNews)),
    ins: () => strip('phone', 'Ripiano nella schermata Home', ios ? 'Ti mostro come aggiungerla' : 'Installala: si apre come le altre app', () => openSheet({ type: 'guinst' }), x('Nascondi l\'invito a installare', instNo))
  };
  const NAMES = { agg: 'Aggiornamento', ben: 'Benvenuto', nov: 'Novità', ins: 'Installazione' };
  function want() {
    if (updating && box) return box.dataset.k;
    if (offer()) return 'agg';
    if (empty() && !space()) return mem.get('ben') ? '' : 'ben';
    if (mem.get('nov') !== NOVITA.id) return 'nov';
    if (canInst() && !main.querySelector(':scope>.an-inv')) return 'ins';
    return '';
  }
  // Il messaggio entra solo quando non disturba: niente scheda aperta, nessun campo in uso, nessun tocco nell'ultimo secondo.
  // Se la lista è già scorsa la posizione si compensa, così quello che si sta guardando non si muove.
  function decide(quick) {
    clearTimeout(lateT); lateT = 0;
    const k = want(), key = k === 'ben' ? 'ben' + stepN : k;
    if ((box ? box.dataset.s : '') === key && (!box || box.isConnected)) return;
    if (k && quick) {
      if (sheet || typing() || document.hidden || performance.now() - (FX.pt || -1e9) < 1000) { if (!sheet && !document.hidden) lateT = setTimeout(() => decide(true), 1200); if (box && box.dataset.k !== k) { box.remove(); box = null; } return; }
    }
    const y = main.scrollTop, h0 = main.scrollHeight, was = box;
    if (box) { box.remove(); box = null; }
    if (k) {
      box = h('aside', { class: 'gu-msg gu-' + k + (was && was.dataset.k === k ? ' gu-next' : ''), 'data-k': k, 'data-s': key, 'aria-label': NAMES[k] }, KINDSM[k]());
      view.before(box); shownAt = performance.now();
    }
    if (y > 4) main.scrollTop = y + main.scrollHeight - h0;
  }
  const soon = () => { if (!lateT) lateT = setTimeout(() => decide(true), 380); };
  // un tocco partito prima che il messaggio spostasse la lista non deve segnare un episodio per sbaglio
  view.addEventListener('click', e => { if (e.detail > 0 && performance.now() - shownAt < 350 && !(box && box.dataset.k === 'ben')) { e.preventDefault(); e.stopPropagation(); } }, true);
  new MutationObserver(soon).observe(view, { childList: true });
  document.addEventListener('visibilitychange', soon); document.addEventListener('focusout', soon);
  decide();

  // dopo aver creato lo scaffale dalla guida all'installazione, si riparte da lì con il codice pronto
  const r = +mem.get('riprendi') || 0;
  if (r) { if (space()) { mem.set('riprendi', null); if (now() - r < 6e5) setTimeout(() => { if (!sheet) openSheet({ type: 'guinst' }); }, 500); } else if (now() - r > 6e5) mem.set('riprendi', null); }

  window.Guida = { novita: () => openSheet({ type: 'gunov' }), installa: () => openSheet({ type: 'guinst' }), get stato() { return { ver: VER, online: mem.get('online'), mostra: box ? box.dataset.s : '', ios, safari, saf, ipad, other, inApp, installed: installed() }; } };
} catch (e) { console.error('guida', e); } })();
