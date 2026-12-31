'use strict';
// Importazione da altre app (TV Time, Trakt, Letterboxd, IMDb, BoardGameGeek). Specifica: work/c2/import.md.
// Caricato dopo app.js: usa h, $, norm, num, clone, LS, S, CAT, loadCat, searchCat, dirty, cloud, push, markTba, fmtDate, iso,
// openSheet, closeSheet, renderSheet, render, go, toast, SHEETS, VIEWS, HOOKS, SEGS, sheet.
// Nessuna chiamata a Claude: le serie nascono con uno scheletro di stagioni stimato (manual:true, est:true).
(() => {
  // aiuti di movimento di app.js (vibrazione, numeri che contano): se mancano, non succede nulla
  if (typeof window.fxBuzz !== 'function') window.fxBuzz = () => {};
  if (typeof window.fxNums !== 'function') window.fxNums = () => {};
  const MAX = 40 * 1024 * 1024, PAGE = 50;
  const IM = { step: 1, busy: false, run: 0, status: '', frac: -1, files: [], err: '', recs: null, cache: new Map(), choice: {}, opts: { useRates: false, never: true, q: {} }, plan: null, res: null, open: {}, lim: {}, exp: '', log: LS.get('import') || null, arm: 0, armT: 0, undoMsg: '' };
  const tick = ms => new Promise(r => setTimeout(r, ms || 0));
  const T = x => (typeof x === 'string' || typeof x === 'number') ? String(x).replace(/\s+/g, ' ').trim().slice(0, 140) : '';
  const hn = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const int = v => { const s = String(v == null ? '' : v).trim().replace(',', '.'); if (!s) return NaN; const x = Math.round(Number(s)); return Number.isFinite(x) ? x : NaN; };
  const flt = v => { const s = String(v == null ? '' : v).trim().replace(',', '.'); if (!s) return NaN; const x = Number(s); return Number.isFinite(x) ? x : NaN; };
  const yr = v => { const m = /(?:^|[^\d])((?:18|19|20)\d{2})(?!\d)/.exec(String(v == null ? '' : v)); return m ? Number(m[1]) : null; };
  const tt = v => { const m = /tt0*(\d{1,9})/i.exec(String(v == null ? '' : v)); return m ? 'tt' + m[1].padStart(7, '0') : ''; };
  const yes = v => /^(1|true|yes|y|si|sì|x)$/i.test(String(v == null ? '' : v).trim());
  const clampRate = x => Number.isFinite(x) && x > 0 ? Math.min(10, Math.max(1, Math.round(x * 2) / 2)) : null; // anche i mezzi punti (7,5 su BoardGameGeek)
  // Date in qualsiasi forma: ISO, secondi, millisecondi o microsecondi Unix. 0 se non plausibile.
  function toMs(v) {
    if (v == null || v === '') return 0;
    let n = Number(v);
    if (Number.isFinite(n) && String(v).trim() !== '') { if (n > 1e14) n /= 1000; else if (n < 1e11) n *= 1000; }
    else n = Date.parse(String(v).trim().replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})/, '$1T$2'));
    return Number.isFinite(n) && n > 6e11 && n < Date.now() + 864e5 ? Math.round(n) : 0;
  }
  const pl = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many);
  const dayOf = at => fmtDate(iso(new Date(at)));

  // ---------- lettura: testo, zip, csv ----------
  function decode(buf) {
    const b = new Uint8Array(buf);
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
    let s = new TextDecoder('utf-8').decode(b);
    // molti caratteri sostitutivi: il file non è UTF-8, quasi certamente Windows-1252
    if (s.indexOf('\uFFFD') >= 0) { try { const w = new TextDecoder('windows-1252').decode(b); if ((s.match(/\uFFFD/g) || []).length > 2) s = w; } catch (e) {} }
    return s.charCodeAt(0) === 0xFEFF ? s.slice(1) : s;
  }
  const ZIPERR = 'Non riesco ad aprire lo zip. Estrailo e scegli i file che contiene.';
  async function unzip(buf, zipName) {
    const b = new Uint8Array(buf), dv = new DataView(buf), out = [];
    let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65558); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error(ZIPERR);
    const total = dv.getUint16(e + 10, true), cdOff = dv.getUint32(e + 16, true);
    if (total === 0xFFFF || cdOff === 0xFFFFFFFF) throw new Error(ZIPERR); // ZIP64
    let p = cdOff;
    for (let k = 0; k < total; k++) {
      if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error(ZIPERR);
      const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
      const name = new TextDecoder('utf-8').decode(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      if (!/\.(csv|json)$/i.test(name) || /(^|\/)(deleted|__MACOSX)\//i.test(name) || /(^|\/)\._/.test(name)) continue;
      const full = zipName + ' / ' + name;
      if (flags & 1) throw new Error(ZIPERR); // cifrato
      if (csize === 0xFFFFFFFF || usize === 0xFFFFFFFF || lho === 0xFFFFFFFF) throw new Error(ZIPERR);
      if (usize > MAX) { out.push({ name: full, err: 'File troppo grande: il limite è 40 MB.' }); continue; }
      if (lho + 30 > b.length || dv.getUint32(lho, true) !== 0x04034b50) throw new Error(ZIPERR);
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true), raw = b.subarray(start, start + csize);
      let data;
      if (method === 0) data = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
      else if (method === 8) {
        if (typeof DecompressionStream !== 'function') throw new Error(ZIPERR);
        try { data = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(); } catch (err) { throw new Error(ZIPERR); }
        if (data.byteLength > MAX) { out.push({ name: full, err: 'File troppo grande: il limite è 40 MB.' }); continue; }
      } else throw new Error(ZIPERR);
      out.push({ name: full, short: name, text: decode(data) });
    }
    return out;
  }
  async function readFiles(list, run) {
    const out = [];
    for (const f of list) {
      if (run !== IM.run) return out;
      setStatus('Apro ' + T(f.name).slice(0, 60));
      if (f.size > MAX) { out.push({ name: T(f.name), err: 'File troppo grande: il limite è 40 MB.' }); continue; }
      let buf; try { buf = await f.arrayBuffer(); } catch (e) { out.push({ name: T(f.name), err: 'Non riesco a leggere questo file.' }); continue; }
      const b = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
      if (b.length === 4 && b[0] === 0x50 && b[1] === 0x4B && (b[2] === 3 || b[2] === 5) && (b[3] === 4 || b[3] === 6)) {
        try { const inner = await unzip(buf, T(f.name)); if (!inner.length) out.push({ name: T(f.name), err: 'Lo zip non contiene file .csv o .json.' }); for (const x of inner) out.push(x); }
        catch (e) { out.push({ name: T(f.name), err: e.message || ZIPERR }); }
      } else out.push({ name: T(f.name), short: T(f.name), text: decode(buf) });
    }
    return out;
  }
  // Parser a stati RFC 4180: virgolette, "" dentro i campi, a capo nei campi, \r\n e \n. Il separatore si deduce dalla prima riga che ne ha.
  function sepOf(text) {
    let q = false, c = { ',': 0, ';': 0, '\t': 0 }, lines = 0;
    for (let i = 0; i < text.length && i < 200000; i++) {
      const ch = text[i];
      if (ch === '"') q = !q;
      else if (!q && (ch === '\n' || ch === '\r')) { if (c[','] + c[';'] + c['\t'] > 0 || ++lines > 20) break; }
      else if (!q && ch in c) c[ch]++;
    }
    return c[';'] > c[','] && c[';'] >= c['\t'] ? ';' : c['\t'] > c[','] ? '\t' : ',';
  }
  async function parseCsv(text, onRows) {
    const sep = sepOf(text).charCodeAt(0), n = text.length, rows = [];
    let row = [], f = '', i = 0, q = false, quoted = false, mark = 0;
    while (i < n) {
      if (q) {
        const j = text.indexOf('"', i);
        if (j < 0) { f += text.slice(i); i = n; break; } // virgolette mai chiuse: il resto è un solo campo
        f += text.slice(i, j);
        if (text.charCodeAt(j + 1) === 34) { f += '"'; i = j + 2; } else { q = false; i = j + 1; }
        continue;
      }
      const ch = text.charCodeAt(i);
      if (ch === 34 && f === '' && !quoted) { q = true; quoted = true; i++; }
      else if (ch === sep) { row.push(f); f = ''; quoted = false; i++; }
      else if (ch === 10 || ch === 13) {
        if (ch === 13 && text.charCodeAt(i + 1) === 10) i++;
        i++; row.push(f); f = ''; quoted = false;
        if (row.length > 1 || row[0].trim() !== '') rows.push(row);
        row = [];
        if (rows.length - mark >= 5000) { mark = rows.length; if (onRows && await onRows(rows.length, i / n) === false) return null; }
      } else {
        let j = i + 1;
        while (j < n) { const c = text.charCodeAt(j); if (c === sep || c === 10 || c === 13) break; j++; }
        f += text.slice(i, j); i = j;
      }
    }
    if (f !== '' || row.length) { row.push(f); if (row.length > 1 || row[0].trim() !== '') rows.push(row); }
    return rows;
  }

  // ---------- riconoscimento ----------
  const has = (H, ...names) => names.some(n => H.has(n));
  function ruleOf(H) {
    if (H.has('key') && has(H, 'sid', 'seriesid', 'tvshowid')) return 'tvtime-v2';
    if (has(H, 'tvshowname', 'seriesname', 'showname') && H.has('episodenumber')) return 'tvtime-seen';
    if (H.has('moviename') && has(H, 'uuid', 'key', 'type')) return 'tvtime-film';
    if (has(H, 'letterboxduri', 'letterboxdurl') && has(H, 'name', 'title')) return 'letterboxd';
    if (H.has('const') && has(H, 'titletype', 'yourrating', 'title')) return 'imdb';
    if (H.has('objectid') && has(H, 'objectname', 'originalname')) return 'bgg';
    if (has(H, 'imdbid', 'tconst', 'imdb') || (has(H, 'title', 'name') && H.has('year'))) return 'film';
    return '';
  }
  function tableOf(rows) {
    let pick = null;
    for (let r = 0; r < Math.min(10, rows.length); r++) {
      const H = new Map(); rows[r].forEach((c, i) => { const k = hn(c); if (k && !H.has(k)) H.set(k, i); });
      const fmt = ruleOf(H);
      if (fmt && fmt !== 'film') { pick = { fmt, H, at: r }; break; }
      if (fmt && !pick) pick = { fmt, H, at: r };
    }
    if (!pick) return { fmt: '', heads: (rows[0] || []).map(T).filter(Boolean) };
    const H = pick.H;
    return { fmt: pick.fmt, H, heads: rows[pick.at].map(T), rows: rows.slice(pick.at + 1), val: (row, ...names) => { for (const n of names) { const i = H.get(n); if (i != null && row[i] != null) { const v = String(row[i]).trim(); if (v) return v; } } return ''; } };
  }

  // ---------- estrazione dei dati: voci (film e giochi) e serie ----------
  function newRecs() { return { items: [], shows: new Map(), asks: new Map(), skip: {}, lost: new Set() }; }
  const bump = (R, k, n) => { R.skip[k] = (R.skip[k] || 0) + (n == null ? 1 : n); };
  function showRec(R, key, src) { let r = R.shows.get(key); if (!r) { r = { key, src, title: '', year: null, imdb: '', eps: new Map(), n: 0, last: 0, upto: null, never: false, E: 0 }; R.shows.set(key, r); } return r; }
  function addEp(R, rec, s, e, at) {
    s = int(s); e = int(e);
    if (s === 0 && e > 0) { bump(R, 'special'); return; }
    if (!(s >= 1 && s <= 200 && e >= 1 && e <= 400)) { bump(R, 'badEp'); return; }
    let set = rec.eps.get(s); if (!set) rec.eps.set(s, set = new Set());
    if (!set.has(e)) { set.add(e); rec.n++; }
    if (at > rec.last) rec.last = at;
  }
  function exTvV2(t, file, R) {
    R.lost.add('tvtime');
    for (const row of t.rows) {
      const key = t.val(row, 'key');
      if (/^(tracking-stats|count-)/i.test(key)) continue;
      const sidRaw = t.val(row, 'sid', 'seriesid', 'tvshowid'), sidN = Math.round(Number(sidRaw));
      if (!sidRaw || !(sidN > 0)) { bump(R, 'noSid'); continue; }
      const rec = showRec(R, 'tvt:' + sidN, 'tvtime');
      const name = T(t.val(row, 'seriesname', 'tvshowname', 'showname')); if (name && !rec.title) rec.title = name;
      const sv = t.val(row, 'seasonnumber', 'sno', 'episodeseasonnumber'), ev = t.val(row, 'episodenumber', 'epno');
      const isSeries = /^user-series/i.test(key), isEp = /watch-episode/i.test(key) || (!isSeries && (sv !== '' || ev !== ''));
      if (isSeries) {
        rec.listed = true;
        if (yes(t.val(row, 'isfollowed')) || yes(t.val(row, 'isforlater')) || yes(t.val(row, 'isarchived')) || !t.H.has('isfollowed')) rec.keep = true;
        const mr = t.val(row, 'mostrecentepwatched');
        if (mr) { // mappa Go: map[ep_id:… ep_no:… s_no:… watch_date:…]
          const g = {}; mr.replace(/([a-z_]+):([^\s\]]*)/gi, (_, k, v) => { g[hn(k)] = v; return ''; });
          const s = int(g.sno), e = int(g.epno);
          if (s >= 1 && s <= 200 && e >= 1 && e <= 400) { rec.mr = { s, e }; const at = toMs(g.watchdate); if (at > rec.last) rec.last = at; }
        }
      } else if (isEp) {
        if (yes(t.val(row, 'isspecial'))) { bump(R, 'special'); continue; }
        if (sv === '' || ev === '') { bump(R, 'badEp'); continue; }
        addEp(R, rec, sv, ev, toMs(t.val(row, 'createdat', 'updatedat', 'watchdate')));
      }
    }
    for (const rec of R.shows.values()) {
      if (rec.src !== 'tvtime' || rec.n || !rec.key.startsWith('tvt:')) continue;
      if (rec.mr) rec.upto = rec.mr; else if (rec.listed && rec.keep) rec.never = true; else rec.drop = true;
    }
    return 'TV Time, serie ed episodi';
  }
  function exTvSeen(t, file, R) {
    R.lost.add('tvtime');
    for (const row of t.rows) {
      const name = T(t.val(row, 'tvshowname', 'seriesname', 'showname'));
      if (!name) { bump(R, 'noSid'); continue; }
      const rec = showRec(R, 'n:' + norm(name), 'tvtime'); if (!rec.title) rec.title = name;
      const sv = t.val(row, 'episodeseasonnumber', 'seasonnumber', 'sno'), ev = t.val(row, 'episodenumber', 'epno');
      if (sv === '' || ev === '') { bump(R, 'badEp'); continue; }
      addEp(R, rec, sv, ev, toMs(t.val(row, 'createdat', 'updatedat')));
    }
    return 'TV Time, episodi visti';
  }
  function exTvFilm(t, file, R) {
    R.lost.add('tvtime');
    const by = new Map();
    for (const row of t.rows) {
      const key = t.val(row, 'key'); if (/^count-/i.test(key)) continue;
      const name = T(t.val(row, 'moviename')), id = t.val(row, 'uuid') || (name ? 'n:' + norm(name) : '');
      if (!id) continue;
      let m = by.get(id); if (!m) by.set(id, m = { title: '', year: null, own: false, wish: false });
      if (name && !m.title) m.title = name;
      const y = yr(t.val(row, 'releasedate').slice(0, 4)); if (y && !m.year) m.year = y;
      const type = (t.val(row, 'type') || key).toLowerCase();
      if (/^towatch|^to_watch|^watchlist/.test(type)) m.wish = true; else if (/^(re)?watch/.test(type)) m.own = true;
    }
    for (const m of by.values()) {
      if (!m.title) continue;
      if (!m.own && !m.wish) { bump(R, 'noStateF'); R.noState = R.noState || []; if (R.noState.length < 500) R.noState.push({ tab: 'film', title: m.title, year: m.year, why: 'riga senza stato utile' }); continue; }
      R.items.push({ k: 'films', src: 'tvtime', file, title: m.title, year: m.year, own: m.own, wish: m.wish && !m.own, rate: null, prio: 1 });
    }
    return 'TV Time, film';
  }
  function exLetterboxd(t, file, R) {
    R.lost.add('letterboxd');
    const H = t.H, sub = H.has('review') ? 'recensioni' : H.has('watcheddate') ? 'diario' : H.has('rating') ? 'voti' : /watchlist/i.test(file) ? 'da vedere' : /(^|[\/ ])(watched|films)[^\/]*\.csv$/i.test(file) ? 'visti' : 'elenco';
    let ask = null;
    if (sub === 'elenco') { ask = 'lbx:' + file; R.asks.set(ask, { file, type: 'lbx', def: 'own' }); }
    const prio = sub === 'voti' ? 3 : 2;
    t.rows.forEach((row, i) => {
      const title = T(t.val(row, 'name', 'title')); if (!title) return;
      const r = flt(t.val(row, 'rating'));
      R.items.push({ k: 'films', src: 'letterboxd', file, title, year: yr(t.val(row, 'year')), imdb: tt(t.val(row, 'imdbid')), own: sub !== 'da vedere', wish: sub === 'da vedere', rate: r > 0 ? clampRate(r * 2) : null, prio, at: i, ask });
    });
    return 'Letterboxd, ' + sub;
  }
  function exImdb(t, file, R) {
    R.lost.add('imdb');
    const list = t.H.has('position'); let ask = null;
    if (list) { ask = 'imdb:' + file; R.asks.set(ask, { file, type: 'imdb', def: 'wish' }); }
    t.rows.forEach((row, i) => {
      const id = tt(t.val(row, 'const')); if (!id) { bump(R, 'noId'); return; }
      const rate = clampRate(flt(t.val(row, 'yourrating', 'yourating', 'rating')));
      R.items.push({ k: 'films', src: 'imdb', file, imdb: id, anyKind: true, title: T(t.val(row, 'title', 'originaltitle')), year: yr(t.val(row, 'year')), type: t.val(row, 'titletype'), own: !list || rate != null, wish: false, rate, prio: 2, at: i, ask: list && rate == null ? ask : null });
    });
    return 'IMDb, ' + (list ? 'lista' : 'voti');
  }
  function exBgg(t, file, R) {
    R.lost.add('bgg');
    t.rows.forEach((row, i) => {
      const id = parseInt(t.val(row, 'objectid'), 10); if (!(id > 0)) { bump(R, 'noId'); return; }
      const own = yes(t.val(row, 'own')), wish = yes(t.val(row, 'wishlist')) || yes(t.val(row, 'wanttobuy')) || yes(t.val(row, 'preordered')), rate = clampRate(flt(t.val(row, 'rating', 'userrating')));
      const title = T(t.val(row, 'objectname', 'originalname'));
      if (!own && !wish && rate == null) { bump(R, 'noState'); R.noState = R.noState || []; if (R.noState.length < 500) R.noState.push({ tab: 'giochi', title, year: yr(t.val(row, 'yearpublished')), why: 'riga senza stato utile' }); return; }
      R.items.push({ k: 'games', src: 'bgg', file, bgg: String(id), title, year: yr(t.val(row, 'yearpublished')), own, wish: wish && !own, rate, plays: Math.max(0, Math.min(1e6, int(t.val(row, 'numplays')) || 0)), prio: 2, at: i });
    });
    return 'BoardGameGeek, collezione';
  }
  function exFilm(t, file, R) {
    R.lost.add('film');
    const ask = 'gen:' + file; R.asks.set(ask, { file, type: 'gen', def: 'own' });
    const ten = t.H.has('rating10'), big = !ten && t.rows.some(row => flt(t.val(row, 'rating', 'yourrating')) > 5);
    t.rows.forEach((row, i) => {
      const title = T(t.val(row, 'title', 'name', 'originaltitle', 'primarytitle')), imdb = tt(t.val(row, 'imdbid', 'tconst', 'imdb', 'const'));
      if (!title && !imdb) return;
      const r = ten ? flt(t.val(row, 'rating10')) || flt(t.val(row, 'rating')) * 2 : flt(t.val(row, 'rating', 'yourrating')) * (big ? 1 : 2);
      R.items.push({ k: 'films', src: 'film', file, title, year: yr(t.val(row, 'year')), imdb, own: true, wish: false, rate: clampRate(r), prio: 1, at: i, ask });
    });
    return 'Elenco di film';
  }
  function exTrakt(json, file, R) {
    const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : null;
    let arrs = [];
    if (Array.isArray(json)) arrs = [json];
    else if (obj(json)) for (const v of Object.values(json)) { if (Array.isArray(v)) arrs.push(v); else if (obj(v)) for (const w of Object.values(v)) if (Array.isArray(w)) arrs.push(w); }
    const seen = {}, hit = k => { seen[k] = (seen[k] || 0) + 1; };
    const ids = o => obj(o.ids) || {};
    const srec = sh => { const imdb = tt(ids(sh).imdb), title = T(sh.title), y = yr(sh.year); if (!imdb && !title) return null; const r = showRec(R, imdb || 'n:' + norm(title) + '|' + (y || ''), 'trakt'); if (!r.title) r.title = title; if (!r.year) r.year = y; r.imdb = imdb; const E = int(sh.aired_episodes); if (E > 0) r.E = E; return r; };
    const film = (mv, patch, at) => { const imdb = tt(ids(mv).imdb), title = T(mv.title); if (!imdb && !title) return; R.items.push(Object.assign({ k: 'films', src: 'trakt', file, imdb, title, year: yr(mv.year), own: false, wish: false, rate: null, prio: 2, at: at || 0 }, patch)); };
    for (const a of arrs) for (const el of a) {
      if (!obj(el)) continue;
      const mv = obj(el.movie), sh = obj(el.show), ep = obj(el.episode);
      if (!mv && !sh && !ep) continue;
      if (el.rating != null && el.plays == null) { hit('voti'); if (mv && !ep && !sh) film(mv, { own: true, rate: clampRate(int(el.rating)), prio: 3 }, toMs(el.rated_at)); else bump(R, 'showRate'); continue; }
      if (ep && sh) { hit('cronologia'); const r = srec(sh); if (r) addEp(R, r, ep.season, ep.number, toMs(el.watched_at || el.last_watched_at)); continue; }
      if (sh && Array.isArray(el.seasons)) {
        hit('serie viste'); const r = srec(sh); if (!r) continue;
        for (const se of el.seasons) if (obj(se) && Array.isArray(se.episodes)) for (const e of se.episodes) if (obj(e)) addEp(R, r, se.number, e.number, toMs(e.last_watched_at));
        const at = toMs(el.last_watched_at); if (at > r.last) r.last = at;
        continue;
      }
      if (mv) { const wl = el.listed_at != null && el.watched_at == null && el.plays == null; hit(wl ? 'da vedere' : el.watched_at != null ? 'cronologia' : 'film visti'); film(mv, wl ? { wish: true } : { own: true }, toMs(el.watched_at || el.last_watched_at || el.listed_at)); continue; }
      if (sh && el.listed_at != null) { hit('da vedere'); const r = srec(sh); if (r) r.wl = true; continue; }
      bump(R, 'other');
    }
    const top = Object.keys(seen).sort((a, b) => seen[b] - seen[a]);
    if (!top.length) return '';
    R.lost.add('trakt');
    return 'Trakt, ' + top.slice(0, 2).join(' e ');
  }
  const EX = { 'tvtime-v2': exTvV2, 'tvtime-seen': exTvSeen, 'tvtime-film': exTvFilm, letterboxd: exLetterboxd, imdb: exImdb, bgg: exBgg, film: exFilm };
  const FORMATS = 'Formati riconosciuti: TV Time (tracking-prod-records-v2.csv, seen_episode_latest.csv, tracking-prod-records.csv), Trakt (file .json), Letterboxd (watched, ratings, diary, reviews, watchlist), IMDb (voti e liste), BoardGameGeek (collezione) e qualsiasi CSV con le colonne Title e Year oppure imdbID.';

  async function analyse(fileList) {
    const run = ++IM.run;
    Object.assign(IM, { step: 2, busy: true, files: [], recs: null, plan: null, res: null, err: '', choice: {}, lim: {}, open: {}, exp: '', undoMsg: '' });
    IM.cache = new Map(); IM.opts = { useRates: false, never: true, q: {} };
    redraw(true); setStatus('Apro i file');
    try {
      const entries = await readFiles(fileList, run); if (run !== IM.run) return;
      const R = newRecs();
      for (const en of entries) {
        const info = { name: en.name, label: '', rows: 0, err: en.err || '', heads: null };
        IM.files.push(info);
        if (en.err) continue;
        const text = en.text, first = (/[^\s\uFEFF]/.exec(text.slice(0, 2000)) || [''])[0];
        if (!first) { info.err = 'Il file è vuoto.'; continue; }
        if (/[\u0000-\u0008]/.test(text.slice(0, 4000))) { info.err = 'Questo file non è un testo: servono file .csv o .json, oppure lo zip che li contiene.'; continue; }
        setStatus('Leggo ' + en.short.slice(0, 60)); await tick(16);
        if (first === '[' || first === '{') {
          let json = null; try { json = JSON.parse(text); } catch (e) {}
          if (json == null) { info.err = 'Il file sembra JSON ma è incompleto o rovinato.'; continue; }
          info.rows = Array.isArray(json) ? json.length : Object.values(json).reduce((a, v) => a + (Array.isArray(v) ? v.length : 0), 0);
          info.label = exTrakt(json, en.name, R);
          if (!info.label) { info.heads = (Array.isArray(json) ? Object.keys((json[0] && typeof json[0] === 'object' && json[0]) || {}) : Object.keys(json)).slice(0, 8).map(T); info.unknown = true; }
          continue;
        }
        let total = 1; for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) total++;
        const rows = await parseCsv(text, async n => { if (run !== IM.run) return false; setStatus('Leggo ' + num(n) + ' di ' + num(Math.max(total, n)) + ' righe', n / Math.max(total, n)); await tick(16); });
        if (run !== IM.run || !rows) return;
        const t = tableOf(rows);
        if (!t.fmt) { info.unknown = true; info.heads = t.heads.slice(0, 8); info.rows = rows.length; continue; }
        info.rows = t.rows.length;
        info.label = EX[t.fmt](t, en.name, R);
        await tick();
      }
      if (run !== IM.run) return;
      mergeShows(R);
      IM.recs = R;
      for (const [k, a] of R.asks) IM.opts.q[k] = a.def;
      await matchAll(R, run); if (run !== IM.run) return;
      IM.plan = buildPlan();
    } catch (e) { if (run !== IM.run) return; IM.err = (e && e.message) || 'Qualcosa è andato storto durante la lettura.'; IM.recs = null; IM.step = IM.files.length ? 2 : 1; }
    IM.busy = false; setStatus(''); redraw(true);
  }
  // La stessa serie da due file (TV Time A + B, Trakt cronologia + serie viste): un solo record con l'unione degli episodi.
  function mergeShows(R) {
    const byImdb = new Map(), byT = new Map(), out = [];
    const list = [...R.shows.values()].filter(r => !r.drop).sort((a, b) => (b.imdb ? 1 : 0) - (a.imdb ? 1 : 0));
    for (const r of list) {
      if (!r.n && !r.upto && !r.never) { if (r.wl) r.never = true; else if (!r.title) continue; else r.never = true; }
      const nt = r.title ? norm(r.title) : '';
      let to = (r.imdb && byImdb.get(r.imdb)) || null;
      if (!to && nt) to = (byT.get(nt) || []).find(x => (!x.imdb || !r.imdb) && (!x.year || !r.year || Math.abs(x.year - r.year) <= 1)) || null;
      if (to) {
        for (const [s, set] of r.eps) { let d = to.eps.get(s); if (!d) to.eps.set(s, d = new Set()); for (const e of set) if (!d.has(e)) { d.add(e); to.n++; } }
        if (r.last > to.last) to.last = r.last; if (!to.year) to.year = r.year; if (!to.title) to.title = r.title; if (!to.E) to.E = r.E;
        if (r.upto && (!to.upto || r.upto.s > to.upto.s || (r.upto.s === to.upto.s && r.upto.e > to.upto.e))) to.upto = r.upto;
        if (to.src !== r.src) to.src = 'misto';
      } else { out.push(r); if (r.imdb) byImdb.set(r.imdb, r); if (nt) { if (!byT.has(nt)) byT.set(nt, []); byT.get(nt).push(r); } }
    }
    for (const r of out) { if (r.n) { r.upto = null; r.never = false; } else if (r.upto) r.never = false; }
    R.shows = out;
  }

  // ---------- abbinamento ----------
  const TI = {};
  const ART = /^(the|a|an|il|lo|la|i|gli|le|un|una|l) (?=.)/;
  const loadP = kind => new Promise(res => { const c = loadCat(kind, () => res(CAT[kind])); if (c.rows || c.err) res(c); });
  // La ricerca di app.js vede i titoli in tutte le lingue solo quando CAT[kind].full è vero (secondo tempo del caricamento).
  // Si aspetta quello, oppure l'errore definitivo (moreErr): in quel caso si procede con titolo principale e italiano.
  const fullWait = {};
  function fullP(kind, run) {
    const c = CAT[kind], done = () => !c || c.err || c.full || c.moreErr;
    if (done()) return Promise.resolve();
    return new Promise(res => {
      let w = fullWait[kind];
      if (!w) { w = fullWait[kind] = { list: [], tell: () => { if (done()) w.list.splice(0).forEach(f => f()); } }; }
      let iv = 0; const end = () => { clearInterval(iv); res(); };
      w.list.push(end);
      catOn(kind, w.tell); // una sola registrazione per catalogo: catOn scarta i doppioni
      iv = setInterval(() => { if (done() || run !== IM.run) { const i = w.list.indexOf(end); if (i >= 0) w.list.splice(i, 1); end(); } }, 250); // interruzione o avviso perso
    });
  }
  async function titleIndex(kind, run) {
    if (TI[kind]) return TI[kind];
    const rows = CAT[kind].rows, m = new Map();
    const put = (k, i) => { if (!k) return; const a = m.get(k); if (a == null) m.set(k, i); else if (typeof a === 'number') { if (a !== i) m.set(k, [a, i]); } else if (a[a.length - 1] !== i) a.push(i); };
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      for (const t of [r.name, r.alt]) { if (!t) continue; const k = norm(t); put(k, i); const k2 = k.replace(ART, ''); if (k2 !== k) put(k2, i); }
      if (i % 15000 === 14999) { await tick(); if (run !== IM.run) return null; }
    }
    return TI[kind] = m;
  }
  function variants(t) {
    const out = new Set(), a = norm(t); if (a) out.add(a);
    const b = norm(String(t).replace(/\s*\((?:\d{4}|[A-Za-z]{2,3})\)\s*$/, '')); if (b) out.add(b);
    for (const x of [...out]) { const y = x.replace(ART, ''); if (y) out.add(y); }
    return [...out];
  }
  // Esito: sure (entra), prob (entra con la spunta, visibile), amb (solo se scelto), none.
  function matchTitle(kind, title, year, exactOnly) {
    const rows = CAT[kind].rows, ti = TI[kind], set = new Set();
    for (const v of variants(title)) { const a = ti.get(v); if (a == null) continue; if (typeof a === 'number') set.add(a); else for (const i of a) set.add(i); }
    const cands = [...set].sort((a, b) => (rows[b].users || 0) - (rows[a].users || 0));
    if (!cands.length && exactOnly) return { st: 'none', best: -1, cands: [], skipped: true };
    if (!cands.length) {
      // nessun titolo uguale: searchCat cerca anche nei titoli in altre lingue, ma il risultato non è una corrispondenza esatta. Solo proposte.
      let hits = searchCat(kind, title) || [];
      if (year) hits = hits.filter(i => rows[i].year && Math.abs(rows[i].year - year) <= 1);
      hits = hits.slice(0, 3);
      return hits.length ? { st: 'amb', best: -1, cands: hits, loose: true } : { st: 'none', best: -1, cands: [] };
    }
    const top = first => first.concat(cands.filter(i => !first.includes(i))).slice(0, 3);
    if (year) {
      const eq = cands.filter(i => rows[i].year === year);
      if (eq.length === 1) return { st: 'sure', best: eq[0], cands: top(eq) };
      if (eq.length > 1) return { st: 'prob', best: eq[0], cands: top(eq) };
      const near = cands.filter(i => rows[i].year && Math.abs(rows[i].year - year) === 1);
      if (near.length) return { st: 'prob', best: near[0], cands: top(near) };
      return { st: 'amb', best: -1, cands: cands.slice(0, 3) };
    }
    if (cands.length === 1 || (rows[cands[0]].users || 0) + 1 >= 20 * ((rows[cands[1]].users || 0) + 1)) return { st: 'prob', best: cands[0], cands: cands.slice(0, 3) };
    return { st: 'amb', best: -1, cands: cands.slice(0, 3) };
  }
  const ckey = (kind, title, year) => kind + '|' + norm(title) + '|' + (year || '');
  async function matchAll(R, run) {
    const needF = R.items.some(i => i.k === 'films'), needG = R.items.some(i => i.k === 'games');
    const needS = R.shows.length > 0 || R.items.some(i => i.anyKind);
    const kinds = [needF && 'films', needS && 'series', needG && 'games'].filter(Boolean);
    for (const k of kinds) {
      setStatus('Carico il catalogo ' + { films: 'dei film', series: 'delle serie', games: 'dei giochi' }[k]);
      const c = await loadP(k); if (run !== IM.run) return;
      if (c.err || !c.rows) throw new Error('Non riesco a caricare il catalogo. Controlla la connessione e riprova.');
      if (k !== 'games') { await titleIndex(k, run); if (run !== IM.run) return; }
    }
    // l'abbinamento per titolo parte solo a catalogo completo: prima la ricerca non vede i titoli nelle altre lingue
    R.partial = false;
    for (const k of kinds) {
      if (k === 'games') continue; // i giochi si abbinano per numero
      if (!CAT[k].full && !CAT[k].moreErr) { setStatus('Aspetto i titoli in tutte le lingue ' + { films: 'dei film', series: 'delle serie' }[k] + '. Pochi secondi.'); await fullP(k, run); if (run !== IM.run) return; }
      if (!CAT[k].full) R.partial = true;
    }
    const want = [];
    const ask = (kind, title, year) => { if (!title) return; const k = ckey(kind, title, year); if (!IM.cache.has(k)) { IM.cache.set(k, null); want.push([k, kind, title, year]); } };
    for (const it of R.items) if (it.k === 'films' && !(it.imdb && (CAT.films.idx.has(it.imdb) || it.anyKind))) { if (!it.imdb) ask('films', it.title, it.year); }
    for (const r of R.shows) if (!(r.imdb && CAT.series.idx.has(r.imdb))) ask('series', r.title, r.year);
    let slow = 0; R.noLoose = 0;
    const t0 = performance.now(); // le proposte per i titoli senza corrispondenza esatta costano una passata sul catalogo: al massimo 6 secondi in tutto
    for (let i = 0; i < want.length; i++) {
      const [k, kind, title, year] = want[i], over = performance.now() - t0 > 6000, m = matchTitle(kind, title, year, over);
      IM.cache.set(k, m);
      if (m.skipped) R.noLoose++;
      if (m.loose || (m.st === 'none' && !m.skipped)) slow++;
      if (i % 200 === 199 || slow >= 4) { slow = 0; setStatus('Abbino ' + num(i + 1) + ' di ' + num(want.length) + ' titoli', (i + 1) / want.length); await tick(); if (run !== IM.run) return; }
    }
    // film non trovati: se il titolo è una serie lo si dice (Letterboxd contiene anche miniserie)
    const miss = want.filter(w => w[1] === 'films' && IM.cache.get(w[0]).st === 'none');
    if (miss.length && !needS && miss.length <= 400) {
      setStatus('Controllo i titoli non trovati');
      const c = await loadP('series'); if (run !== IM.run) return;
      if (c.rows) { await titleIndex('series', run); if (run !== IM.run) return; }
    }
    if (TI.series) for (const w of miss) { const m = IM.cache.get(w[0]); for (const v of variants(w[2])) if (TI.series.has(v)) { m.series = true; break; } }
  }

  // ---------- scheletro delle stagioni (specifica, punto 5) ----------
  // V: Map stagione -> Set di episodi visti. S0, E: stagioni ed episodi totali del catalogo (possono mancare).
  function skeleton(V, S0, E, fullBefore) {
    let maxS = 0; for (const s of V.keys()) if (V.get(s).size && s > maxS) maxS = s;
    const N = Math.min(200, Math.max(S0 || 0, maxS, 1)), top = [], eps = [], R = [], fixed = [];
    for (let k = 1; k <= N; k++) { let t = 0; const set = V.get(k); if (set) for (const e of set) if (e > t) t = e; top[k] = t; }
    for (let k = 1; k <= N; k++) { if (k < maxS && top[k] > 0) { eps[k] = top[k]; fixed.push(top[k]); } else R.push(k); }
    const sumF = fixed.reduce((a, b) => a + b, 0);
    let quota;
    if (E > 0) quota = Math.max(1, Math.round((E - sumF) / Math.max(1, R.length)));
    else { const f = fixed.slice().sort((a, b) => a - b); quota = f.length ? f[f.length >> 1] : top[maxS] || 10; }
    for (const k of R) eps[k] = Math.min(400, Math.max(top[k], quota, 1));
    if (E > 0) {
      let diff = E - (sumF + R.reduce((a, k) => a + eps[k], 0)), guard = 0;
      while (diff !== 0 && guard++ < 2000) {
        let moved = false;
        for (let i = R.length - 1; i >= 0 && diff !== 0; i--) {
          const k = R[i];
          if (diff > 0 && eps[k] < 400) { eps[k]++; diff--; moved = true; }
          else if (diff < 0 && eps[k] > Math.max(top[k], 1)) { eps[k]--; diff++; moved = true; }
        }
        if (!moved) break;
      }
    }
    const seasons = [], watched = {};
    for (let k = 1; k <= N; k++) {
      seasons.push({ n: k, eps: eps[k], start: null, end: null, dates: null });
      const set = V.get(k), all = fullBefore && k < maxS;
      if (!all && !(set && set.size)) continue;
      const w = new Array(Math.max(eps[k], top[k])).fill('0');
      if (all) w.fill('1'); else for (const e of set) w[e - 1] = '1';
      watched[k] = w.join('');
    }
    return { seasons, watched };
  }
  const ones = w => { let n = 0; for (const k in w) { const s = String(w[k]); for (let i = 0; i < s.length; i++) if (s[i] === '1') n++; } return n; };
  // isEst (serie con stagioni stimate) è quella di app.js

  // ---------- piano: cosa verrà scritto, confrontato con quello che c'è già ----------
  function buildPlan() {
    const R = IM.recs, o = IM.opts;
    const P = { films: { docs: new Map(), nw: 0, upd: 0, same: 0, rdiff: 0, matched: 0, unm: 0, amb: 0, off: 0 }, games: { docs: new Map(), nw: 0, upd: 0, same: 0, rdiff: 0, matched: 0, unm: 0, amb: 0, off: 0 }, shows: { list: [], nw: 0, upd: 0, same: 0, amb: 0, unm: 0, off: 0, fresh: 0, neverOff: 0, guessed: 0 }, eps: { add: 0, had: 0, out: 0 }, review: [], unmatched: [], total: 0 };
    const rev = new Map(), unm = new Map();
    const miss = (tab, title, year, why) => { const k = tab + '|' + title + '|' + (year || '') + '|' + why; if (!unm.has(k)) unm.set(k, { tab, title: title || '(senza titolo)', year, why }); };
    const viaTitle = (kind, title, year) => {
      const key = ckey(kind, title, year), m = IM.cache.get(key);
      if (!m) return { i: -1, st: 'none', m: null };
      if (m.st === 'sure') return { i: m.best, st: 'sure', m };
      if (m.st === 'none') return { i: -1, st: 'none', m };
      if (!rev.has(key)) rev.set(key, { key, kind, title, year, m });
      const c = IM.choice[key]; return { i: c == null ? m.best : c, st: m.st, m };
    };
    // film e giochi
    const agg = { films: new Map(), games: new Map() };
    for (const it of R.items) {
      let own = it.own, wish = it.wish;
      if (it.ask) { const a = o.q[it.ask]; if (a === 'skip') continue; own = a === 'own'; wish = a === 'wish'; }
      const kind = it.k, tab = kind === 'films' ? 'film' : 'giochi', cat = CAT[kind]; let id = '', name = it.title, year = it.year, off = false;
      if (kind === 'games') { id = it.bgg; const i = cat.idx.get(id); if (i != null) { name = cat.rows[i].name; year = cat.rows[i].year || year; } else { off = true; if (!name) { miss(tab, 'Gioco n. ' + id, year, 'non è nel catalogo e la riga non ha il nome'); P.games.unm++; continue; } } }
      else if (it.imdb && cat.idx.has(it.imdb)) { id = it.imdb; const r = cat.rows[cat.idx.get(id)]; name = r.name; year = r.year || year; }
      else if (it.imdb && it.anyKind) {
        const ty = it.type || '', ser = CAT.series && CAT.series.idx && CAT.series.idx.has(it.imdb);
        miss(tab, it.title || it.imdb, it.year, ser || /series|serie/i.test(ty) ? 'è una serie: aggiungila dalla sezione Serie' : /episod/i.test(ty) ? 'è un episodio' : /game/i.test(ty) ? 'è un videogioco' : 'non è nel catalogo');
        P.films.unm++; continue;
      } else if (it.imdb && !it.title) { miss(tab, it.imdb, it.year, 'non è nel catalogo'); P.films.unm++; continue; }
      else {
        const r = it.imdb ? { i: -1, st: 'none', m: null } : viaTitle('films', it.title, it.year);
        if (r.i >= 0) { const row = cat.rows[r.i]; id = row.id; name = row.name; year = row.year || year; }
        else if (r.st === 'none') { miss(tab, it.title, it.year, r.m && r.m.series ? 'è una serie, non un film: aggiungila dalla sezione Serie' : 'non è nel catalogo'); P.films.unm++; continue; }
        else { P.films.amb++; continue; }
      }
      P[kind].matched++;
      let a = agg[kind].get(id); if (!a) agg[kind].set(id, a = { id, name, year, own: false, wish: false, rate: null, rp: -1, ra: -1, off, plays: 0 });
      if (it.plays > a.plays) a.plays = it.plays;
      a.own = a.own || !!own; a.wish = a.wish || !!wish;
      if (it.rate != null && (it.prio > a.rp || (it.prio === a.rp && (it.at || 0) >= a.ra))) { a.rate = it.rate; a.rp = it.prio; a.ra = it.at || 0; }
    }
    for (const kind of ['films', 'games']) for (const a of agg[kind].values()) {
      const old = S[kind][a.id] || null, G = P[kind];
      if (a.rate != null && kind === 'films') a.own = true;
      const own = !!((old && old.own) || a.own), wish = !!(((old && old.wish) || a.wish) && !own);
      const diff = !!old && old.rate != null && a.rate != null && old.rate !== a.rate; if (diff) G.rdiff++;
      const rate = old && old.rate != null ? (diff && o.useRates ? a.rate : old.rate) : a.rate;
      if (!own && !wish && rate == null) continue;
      // partite di BGG: è un totale senza date. Si aggiunge solo quanto manca, così importare due volte non le raddoppia
      const px = old && Number(old.playsX) || 0, more = kind === 'games' ? Math.max(0, a.plays - (old && Array.isArray(old.plays) ? old.plays.length : 0) - px) : 0;
      if (old && !!old.own === own && !!old.wish === wish && (old.rate == null ? null : old.rate) === rate && !more) { G.same++; continue; }
      if (a.off) G.off++;
      const doc = Object.assign({ id: a.id, name: T(a.name), year: a.year || null }, old, { own, wish, rate }, more ? { playsX: px + more } : null);
      G.docs.set(a.id, { before: old, doc }); if (old) G.upd++; else G.nw++;
    }
    // serie
    const all = Object.values(S.shows), byImdb = new Map(), byNorm = new Map();
    for (const s of all) { if (s.imdb) byImdb.set(s.imdb, s); for (const t of [s.title, s.orig]) { const k = t ? norm(t) : ''; if (!k) continue; if (!byNorm.has(k)) byNorm.set(k, []); byNorm.get(k).push(s); } }
    const groups = new Map(), SC = CAT.series;
    for (const rec of R.shows) {
      if (rec.never && !o.never) { P.shows.neverOff++; continue; }
      if (!rec.title) { miss('serie', rec.key.startsWith('tvt:') ? 'Serie n. ' + rec.key.slice(4) + ' (id TVDB)' : rec.imdb || '', rec.year, 'il file non riporta il titolo'); P.shows.unm++; continue; }
      let row = -1;
      if (rec.imdb && SC.idx.has(rec.imdb)) row = SC.idx.get(rec.imdb);
      else if (!rec.imdb) {
        const r = viaTitle('series', rec.title, rec.year);
        if (r.i >= 0) row = r.i; else if (r.st !== 'none' && r.i !== -2) { P.shows.amb++; continue; }
      }
      const gk = row >= 0 ? 'r' + row : 'n:' + norm(rec.title);
      let g = groups.get(gk); if (!g) groups.set(gk, g = { row, title: rec.title, year: rec.year, eps: new Map(), n: 0, last: 0, upto: null, never: true, E: 0, src: rec.src });
      for (const [s, set] of rec.eps) { let d = g.eps.get(s); if (!d) g.eps.set(s, d = new Set()); for (const e of set) d.add(e); }
      g.n += rec.n; if (rec.last > g.last) g.last = rec.last; if (rec.upto) g.upto = rec.upto; if (!rec.never) g.never = false; if (rec.E) g.E = rec.E;
    }
    for (const g of groups.values()) {
      const r = g.row >= 0 ? SC.rows[g.row] : null, y = r ? r.year : g.year;
      let ex = (r && byImdb.get(r.id)) || null;
      if (!ex) for (const t of [r && r.alt, r && r.name, g.title]) { const k = t ? norm(t) : ''; if (!k || ex) continue; ex = (byNorm.get(k) || []).find(s => (!s.imdb || !r || s.imdb === r.id) && (!s.year || !y || Math.abs(s.year - y) <= 1)) || null; }
      const V = new Map(); for (const [s, set] of g.eps) V.set(s, new Set(set));
      const upto = g.eps.size ? null : g.upto, en = { g, r, ex, kind: 'nw', add: 0, had: 0, out: 0, doc: null, guessed: !!upto, never: !g.eps.size && !upto };
      const S0 = r ? r.seasons : 0, E = (r && r.eps) || g.E || 0;
      if (!ex) {
        if (upto) V.set(upto.s, new Set(Array.from({ length: upto.e }, (_, i) => i + 1)));
        const sk = skeleton(V, S0, E, !!upto);
        let status = r ? ['ended', 'running', 'upcoming', 'running'][r.st] || 'running' : 'running';
        if (status === 'upcoming' && V.size) status = 'running';
        en.add = ones(sk.watched);
        en.doc = { title: T(r ? r.alt || r.name : g.title), orig: r ? T(r.name) : '', year: r ? r.year || null : g.year || null, network: '', next: '', source: '', status, seasons: markTba(sk.seasons, status), watched: sk.watched, manual: true, est: true, imdb: r ? r.id : '' };
        if (!r) P.shows.off++;
        if (en.never) P.shows.fresh++;
      } else if (isEst(ex)) {
        const before = ones(ex.watched || {});
        for (const k in ex.watched || {}) { const n = Number(k), w = String(ex.watched[k]); if (!(n >= 1)) continue; let d = V.get(n); for (let i = 0; i < w.length; i++) if (w[i] === '1') { if (!d) V.set(n, d = new Set()); d.add(i + 1); } }
        let full = false;
        if (upto) { let mx = 0; for (const [s, set] of V) if (set.size && s > mx) mx = s; if (upto.s >= mx) { full = true; let d = V.get(upto.s); if (!d) V.set(upto.s, d = new Set()); for (let e = 1; e <= upto.e; e++) d.add(e); } }
        const sk = skeleton(V, Math.max(S0 || 0, ex.seasons.length), E, full), after = ones(sk.watched);
        en.add = after - before; en.had = g.n - Math.min(g.n, en.add);
        en.kind = en.add > 0 ? 'upd' : 'same';
        if (en.add > 0) en.doc = Object.assign({}, ex, { seasons: markTba(sk.seasons, ex.status), watched: sk.watched });
      } else {
        const watched = Object.assign({}, ex.watched), sea = new Map(ex.seasons.map(s => [s.n, s]));
        const mark = (sn, e) => { const s = sea.get(sn); let w = String(watched[sn] || ''); w = w.padEnd(Math.max(w.length, s ? s.eps : 0, e), '0'); if (w[e - 1] === '1') { en.had++; return; } watched[sn] = w.slice(0, e - 1) + '1' + w.slice(e); en.add++; if (!s || e > s.eps) en.out++; };
        if (upto) { for (const s of ex.seasons) { if (s.n > upto.s) continue; const lim = s.n === upto.s ? upto.e : s.eps; for (let e = 1; e <= lim; e++) mark(s.n, e); } }
        for (const [s, set] of V) for (const e of [...set].sort((a, b) => a - b)) mark(s, e);
        en.kind = en.add > 0 ? 'upd' : 'same';
        if (en.add > 0) en.doc = Object.assign({}, ex, { watched });
      }
      P.shows[en.kind]++; if (en.guessed && en.kind !== 'same') P.shows.guessed++;
      if (en.kind !== 'same') { P.eps.add += en.add; P.eps.out += en.out; P.shows.list.push(en); }
      P.eps.had += en.had;
    }
    for (const x of (R.noState || [])) miss(x.tab, x.title, x.year, x.why);
    P.review = [...rev.values()].sort((a, b) => (a.m.st === 'amb' ? 0 : 1) - (b.m.st === 'amb' ? 0 : 1) || a.title.localeCompare(b.title, 'it'));
    P.unmatched = [...unm.values()];
    P.nF = P.films.nw + P.films.upd; P.nG = P.games.nw + P.games.upd; P.nS = P.shows.nw + P.shows.upd;
    P.total = P.nF + P.nG + P.nS;
    return P;
  }

  // ---------- scrittura a blocchi e annullamento ----------
  // Impronta di un documento subito dopo l'importazione: Annulla tocca solo quelli che hanno ancora la stessa. Per le serie conta tutto ciò
  // che l'utente può aver fatto dopo: episodi, stagioni, voto, nota, pausa, dati aggiornati dal web. Film e giochi cambiano t a ogni modifica.
  const print = (kind, d) => kind === 'shows'
    ? [JSON.stringify(d.watched || {}), d.seasons ? d.seasons.length : 0, d.mt || 0, d.updated || 0, d.rate == null ? '' : d.rate, d.hold || '', typeof d.note === 'string' ? d.note : '', d.manual === false ? 'w' : ''].join('|')
    : String(d.t || 0);
  // stessa forma che usa save() di app.js: accanto al segno "da inviare" resta la base dell'ultima copia sincronizzata, che serve alla fusione
  const markDirty = (kind, id) => {
    if (typeof stampDoc === 'function') stampDoc(kind, id);
    if (dirty[kind][id]) return;
    const ib = kind !== 'shows' && cloud.ibase && cloud.ibase[kind] ? cloud.ibase[kind][id] : null;
    dirty[kind][id] = kind === 'shows' ? (cloud.base[id] ? { w: cloud.base[id] } : 1) : ib ? { b: ib } : 1;
  };
  // Stato del salvataggio online: syncState() e docBudget() di app.js quando ci sono, altrimenti si contano le conferme qui.
  const syncNow = () => { try { return typeof syncState === 'function' ? syncState() : null; } catch (e) { return null; } };
  const hasDb = () => !!(cloud.cols && (cloud.cols.shows || cloud.cols.films || cloud.cols.games));
  const DOC_SOFT = 24000;
  function budget(extra) {
    try { if (typeof docBudget === 'function') { const b = docBudget(extra); if (b && typeof b.ok === 'boolean') return b; } } catch (e) {}
    const used = Object.keys(S.shows).length + Object.keys(S.films).length + Object.keys(S.games).length;
    return { used, left: Math.max(0, DOC_SOFT - used), ok: used + extra <= DOC_SOFT };
  }
  const unsavedOf = keys => { let n = 0; for (const [k, id] of keys) if (dirty[k] && dirty[k][id]) n++; return n; };
  // Durante la scrittura la vista sotto la scheda non viene ridisegnata a ogni conferma del db: con migliaia di titoli bloccherebbe il telefono.
  // Allo stesso modo le conferme del db (applySnap di app.js riscrive localStorage e ridisegna a ogni documento) si applicano
  // al massimo ogni 400 ms: conta solo l'ultimo snapshot di ogni tipo, che è sempre lo stato completo. Alla fine torna tutto com'era.
  // Ripristino: sempre nel finally di writeAll. Se nel frattempo qualcun altro ha sostituito applySnap o una vista, non lo si calpesta:
  // il nostro involucro diventa un semplice passaggio. L'eco delle scritture è già ignorata da app.js (sameDocs): qui si evita solo il confronto a ogni documento.
  let parked = null, snapOrig = null, snapWrap = null, snapOn = false, snapLast = {}, snapT = 0;
  function snapFlush() { clearTimeout(snapT); snapT = 0; const l = snapLast, f = snapOrig; snapLast = {}; if (f) for (const k in l) try { f(k, l[k]); } catch (e) {} }
  const WAITVIEW = root => { root.append(h('p', { class: 'note', role: 'status' }, 'Importazione in corso…')); };
  function park(on) {
    if (on) {
      if (!snapOn && typeof window.applySnap === 'function') {
        if (window.applySnap !== snapWrap) {
          const orig = snapOrig = window.applySnap;
          snapWrap = window.applySnap = (kind, snap) => { if (!snapOn || snapOrig !== orig || !cloud.ready[kind]) { orig(kind, snap); return; } snapLast[kind] = snap; if (!snapT) snapT = setTimeout(snapFlush, 400); };
        }
        snapOn = true;
      }
      if (!parked) { parked = {}; for (const k in VIEWS) { if (VIEWS[k] === WAITVIEW) continue; parked[k] = VIEWS[k]; VIEWS[k] = WAITVIEW; } }
      return;
    }
    if (parked) { const p = parked; parked = null; for (const k in p) if (VIEWS[k] === WAITVIEW) VIEWS[k] = p[k]; }
    if (snapOn) {
      snapOn = false; // da qui l'involucro passa tutto subito
      try { snapFlush(); } finally { if (window.applySnap === snapWrap) { window.applySnap = snapOrig; snapWrap = null; snapOrig = null; } }
    }
  }
  // Spinta al db: al massimo 4 scritture insieme, riusando push() di app.js. Se il db non è pronto i documenti restano "dirty" e partono da soli.
  // Restituisce il motivo dell'arresto: '' (finito), 'full' (spazio esaurito: il db rifiuta i titoli nuovi), 'rete' (scritture che falliscono o nessuna conferma).
  // Una scrittura conclusa con il documento ancora "dirty" è una scrittura non riuscita: dopo 8 di fila ci si ferma invece di lanciare tutte le altre.
  async function drain(list, onProg) {
    let i = 0, mark = performance.now(), was = -1, fails = 0, stop = ''; const mine = new Map();
    while (i < list.length || mine.size) {
      for (const [key, v] of [...mine]) if (!cloud.pending[key]) { mine.delete(key); if (dirty[v[0]][v[1]]) fails++; else fails = 0; }
      const st = syncNow();
      if (st && st.full) stop = 'full'; else if (fails >= 8 || (st && st.retrying && fails > 0)) stop = 'rete';
      if (stop) break;
      // nessuna conferma da 20 secondi (rete assente): si smette di aspettare. I documenti restano da inviare e partono da soli al ritorno della rete.
      const at = i - mine.size; if (at !== was) { was = at; mark = performance.now(); } else if (mine.size && performance.now() - mark > 20000) { stop = 'rete'; break; }
      while (mine.size < 4 && i < list.length) {
        const [k, id] = list[i++], key = k + '/' + id;
        if (!dirty[k][id]) continue;
        if (cloud.pending[key]) cloud.pending[key].again = true; else push(k, id);
        if (cloud.pending[key]) mine.set(key, [k, id]);
      }
      onProg(i - mine.size);
      await tick(mine.size ? 12 : 0);
    }
    return stop;
  }
  // list: [kind, id, doc|null]. Stato in memoria e "dirty" nello stesso passo (uno snapshot in arrivo non li scarta), localStorage una volta sola per tipo.
  async function writeAll(list, label) {
    const kinds = new Set();
    try {
      park(true);
      for (let i = 0; i < list.length; i++) {
        const [kind, id, doc] = list[i];
        if (doc) S[kind][id] = doc; else delete S[kind][id];
        markDirty(kind, id); kinds.add(kind);
        if (i % PAGE === PAGE - 1) { setStatus(label + ' ' + num(i + 1) + ' di ' + num(list.length), (i + 1) / list.length * 0.3); await tick(); }
      }
      for (const k of kinds) LS.set(k, S[k]);
      if (typeof dirtyKeep === 'function') dirtyKeep(); else LS.set('dirty', dirty); if (typeof tombKeep === 'function') tombKeep();
      return await drain(list, n => setStatus(label + ' ' + num(n) + ' di ' + num(list.length), 0.3 + 0.7 * n / Math.max(1, list.length)));
    } finally { park(false); }
  }
  // Esito del salvataggio di un elenco di documenti: quanti sono davvero online e perché gli altri no
  function outcome(keys, stop) {
    const left = unsavedOf(keys), st = syncNow();
    return { n: keys.length, left, why: !left ? '' : !hasDb() ? 'local' : stop === 'full' || (st && st.full) ? 'full' : 'rete' };
  }
  const leftText = (o, undo) => o.why === 'full' ? 'Spazio online esaurito: ' + pl(o.n - o.left, 'titolo salvato', 'titoli salvati') + ', ' + pl(o.left, 'resta', 'restano') + ' solo su questo dispositivo.' + (undo ? '' : ' Togli qualche titolo oppure annulla l\'importazione.')
    : o.why === 'rete' ? pl(o.left, 'titolo non è ancora salvato', 'titoli non sono ancora salvati') + ' online: ' + (o.left === 1 ? 'parte da solo' : 'partono da soli') + ' quando torna la connessione.'
    : o.why === 'local' ? 'Salvati solo su questo dispositivo.' : '';
  const overText = (b, n) => 'Troppi titoli: Ripiano ne conserva al massimo 25.000 e c\'è posto per altri ' + num(b.left) + '. Questa importazione ne aggiunge ' + num(n) + ': togli qualche file.';
  async function commit() {
    const P = IM.plan; if (!P || !P.total || IM.busy) return;
    const fresh = P.films.nw + P.games.nw + P.shows.nw, bud = budget(fresh);
    if (!bud.ok) { IM.err = overText(bud, fresh); redraw(true); return; } // oltre il limite non si scrive nulla
    const now = Date.now(), impId = 'i' + now.toString(36), list = [], items = [];
    IM.run++; IM.busy = true; IM.step = 3; IM.res = null; redraw(true); setStatus('Preparo i dati', 0);
    for (const kind of ['films', 'games']) for (const [id, x] of P[kind].docs) { const cur = S[kind][id] || null, doc = Object.assign({}, x.doc, { t: now }); items.push([kind, id, cur ? clone(cur) : null, print(kind, doc)]); list.push([kind, id, doc]); }
    let seq = 0;
    for (const en of P.shows.list) {
      let doc, id, before = null;
      if (en.ex) { const cur = S.shows[en.ex.id]; if (!cur) continue; id = cur.id; before = clone(cur); doc = Object.assign({}, cur, { watched: en.doc.watched, seasons: en.doc.seasons, last: Math.max(cur.last || 0, en.g.last || now) }); }
      else { id = 's' + now.toString(36) + (seq++).toString(36).padStart(3, '0') + Math.random().toString(36).slice(2, 4); doc = Object.assign({ id, added: now, updated: now }, en.doc, { imp: impId }); if (!en.never) doc.last = en.g.last || now; }
      items.push(['shows', id, before, print('shows', doc)]); list.push(['shows', id, doc]);
    }
    const src = [...IM.recs.lost].map(k => SRC[k] || k).join(', ');
    const counts = { films: P.nF, shows: P.nS, games: P.nG, eps: P.eps.add };
    const log = { id: impId, at: now, source: src, files: IM.files.filter(f => f.label).map(f => f.name).slice(0, 20), counts, items };
    IM.log = log; LS.set('import', log);
    let stop = ''; try { stop = await writeAll(list, 'Salvo'); } catch (e) { stop = 'rete'; }
    const keys = list.map(x => [x[0], x[1]]), out = outcome(keys, stop);
    IM.res = { counts, src, keys, stop, left: out.left, P: { films: P.films, games: P.games, shows: P.shows, eps: P.eps, unm: P.unmatched.length } };
    IM.recs = null; IM.plan = null; IM.cache = new Map(); IM.busy = false; setStatus('');
    // esito: le schede entrano a cascata e i numeri contano; coriandoli e vibrazione solo se tutto è salvato e la scheda è ancora aperta
    if (on()) { fxMark('imp-done', { delay: 60 }, 1500); if (out.why !== 'full' && out.why !== 'rete') { setTimeout(() => { if (on()) confetti(true); }, 320); fxBuzz([12, 60, 24]); } }
    render(true); redraw(true);
    toast(out.why === 'full' || out.why === 'rete' ? 'Importati ' + sayCounts(counts) + '. ' + leftText(out, true) : 'Importazione completata: ' + sayCounts(counts), () => undoImport());
  }
  async function undoImport() {
    const log = IM.log; if (!log || IM.busy) return;
    const list = []; let kept = 0;
    for (const [kind, id, before, fp] of log.items) {
      const cur = S[kind][id];
      if (!cur || print(kind, cur) !== fp) { kept++; continue; } // modificato o tolto dopo l'importazione: resta com'è
      list.push([kind, id, before ? clone(before) : null]);
    }
    IM.run++; IM.busy = true; IM.arm = 0; IM.log = null; LS.set('import', null);
    IM.step = 3; IM.res = null; redraw(true); setStatus('Annullo', 0);
    let stop = ''; try { stop = await writeAll(list, 'Ripristino'); } catch (e) { stop = 'rete'; }
    const out = outcome(list.map(x => [x[0], x[1]]), stop);
    IM.busy = false; setStatus(''); IM.step = 1; IM.recs = null; IM.plan = null;
    IM.undoMsg = 'Importazione annullata.' + (kept ? ' ' + pl(kept, 'titolo modificato dopo è rimasto', 'titoli modificati dopo sono rimasti') + ' com\'era.' : '')
      + (out.why === 'rete' || out.why === 'full' ? ' Online l\'annullamento non è ancora completo: ' + pl(out.left, 'titolo parte', 'titoli partono') + ' al ritorno della connessione.' : '');
    render(true); redraw(true); toast(IM.undoMsg);
  }
  const SRC = { tvtime: 'TV Time', trakt: 'Trakt', letterboxd: 'Letterboxd', imdb: 'IMDb', bgg: 'BoardGameGeek', film: 'elenco di film' };
  const sayCounts = c => [c.films ? num(c.films) + ' film' : '', c.shows ? num(c.shows) + ' serie' : '', c.games ? pl(c.games, 'gioco', 'giochi') : ''].filter(Boolean).join(', ') || 'nessun titolo';

  // ---------- interfaccia ----------
  const on = () => typeof sheet !== 'undefined' && sheet && sheet.type === 'importa';
  function redraw(top) { if (!on()) return; sheet.id = 'p' + IM.step + (IM.busy ? 'b' : ''); renderSheet(); if (top) { const sc = $('sheet-body').parentNode; if (sc) sc.scrollTop = 0; } }
  function setStatus(text, frac) {
    IM.status = text; IM.frac = frac == null ? -1 : frac;
    const el = $('imp-status'), bar = $('imp-bar');
    if (el) el.textContent = text;
    if (bar) { bar.hidden = IM.frac < 0; bar.style.setProperty('--p', Math.max(0, Math.min(1, IM.frac)).toFixed(3)); if (IM.frac < 0) bar.removeAttribute('aria-valuenow'); else bar.setAttribute('aria-valuenow', Math.round(IM.frac * 100)); }
  }
  const picker = h('input', { type: 'file', multiple: true, id: 'imp-file', class: 'imp-file', tabindex: '-1', 'aria-hidden': 'true' });
  picker.addEventListener('change', () => { const fs = [...picker.files]; picker.value = ''; if (fs.length) analyse(fs); });
  // il testo è lo stato annunciato; la barra ha un nome e, quando la frazione non si conosce, nessun valore (non uno zero finto)
  const progress = () => h('div', { class: 'imp-wait' },
    h('div', { class: 'row' }, h('span', { class: 'spin' }), h('span', { class: 'note', id: 'imp-status', role: 'status' }, IM.status)),
    h('div', { class: 'imp-bar', id: 'imp-bar', role: 'progressbar', 'aria-label': 'Avanzamento', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': IM.frac < 0 ? null : Math.round(IM.frac * 100), hidden: IM.frac < 0, style: '--p:' + Math.max(0, Math.min(1, IM.frac)).toFixed(3) }, h('span', {})));
  function undoBox(body) {
    const log = IM.log; if (!log || !Array.isArray(log.items) || !log.items.length) return;
    const n = log.items.length, armed = IM.arm && Date.now() - IM.arm < 4000;
    body.append(h('div', { class: 'imp-box' },
      h('p', { class: 'imp-k' }, 'Ultima importazione'),
      h('p', {}, dayOf(log.at) + (log.source ? ', ' + T(log.source) : '') + ': ' + sayCounts(log.counts || {})),
      h('p', { class: 'note' }, 'Puoi annullarla da questo telefono finché non importi altro. I titoli che hai modificato dopo restano come sono.'),
      h('button', { class: 'btn ghost danger small', 'data-k': 'undo', disabled: IM.busy, onclick: () => {
        if (IM.arm && Date.now() - IM.arm < 4000) { clearTimeout(IM.armT); undoImport(); return; }
        IM.arm = Date.now(); clearTimeout(IM.armT); IM.armT = setTimeout(() => { IM.arm = 0; redraw(); }, 4000); redraw();
      } }, armed ? 'Tocca ancora per annullare ' + pl(n, 'elemento', 'elementi') : 'Annulla importazione')));
  }
  function section(body, key, title, count, openByDefault, fill) {
    const open = IM.open[key] == null ? !!openByDefault : IM.open[key];
    const box = h('div', { class: 'imp-sec' }, h('button', { class: 'imp-sum', 'data-k': 'sec-' + key, 'aria-expanded': open ? 'true' : 'false', onclick: () => { IM.open[key] = !open; redraw(); } }, h('span', {}, title), count != null ? h('em', { class: 'num' }, num(count)) : null, h('i', { 'aria-hidden': 'true' })));
    if (open) { const inn = h('div', { class: 'imp-in' }); fill(inn); box.append(inn); }
    body.append(box);
  }
  function paged(box, key, list, draw, more) {
    const lim = IM.lim[key] || PAGE;
    box.append(h('div', { class: 'imp-list' }, list.slice(0, lim).map(draw)));
    if (list.length > lim) box.append(h('button', { class: 'btn ghost small', 'data-k': 'more-' + key, onclick: () => { IM.lim[key] = lim + PAGE; redraw(); } }, more || 'Mostra altre 50'));
  }
  const candLabel = (kind, i) => { const r = CAT[kind].rows[i]; return [r.name, r.alt && norm(r.alt) !== norm(r.name) ? r.alt : '', r.year || '', kind === 'series' && r.seasons ? pl(r.seasons, 'stagione', 'stagioni') : '', r.users ? num(r.users) + ' voti' : ''].filter(Boolean).join(' · '); };
  function reviewRow(x) {
    const c = IM.choice[x.key], cur = c == null ? x.m.best : c, open = IM.exp === x.key;
    const set = v => { IM.choice[x.key] = v; IM.exp = ''; IM.plan = buildPlan(); redraw(); };
    const state = cur >= 0 ? ['ok', 'Abbinato'] : cur === -2 ? ['ok', 'Senza scheda'] : x.m.st === 'amb' && c == null ? ['hot', 'Da scegliere'] : ['', 'Escluso'];
    const row = h('div', { class: 'imp-rev' },
      h('button', { class: 'imp-row', 'data-k': 'rv-' + x.key, 'aria-expanded': open ? 'true' : 'false', onclick: () => { IM.exp = open ? '' : x.key; redraw(); } },
        h('span', { class: 'imp-main' }, h('span', { class: 'imp-t' }, x.title + (x.year ? ' (' + x.year + ')' : '')), h('span', { class: 'note' }, (x.kind === 'series' ? 'Serie' : 'Film') + ' · ' + (cur >= 0 ? 'diventa ' + candLabel(x.kind, cur) : cur === -2 ? 'importata con il titolo del file' : x.m.loose ? 'nessun titolo uguale nel catalogo' : 'più titoli possibili'))),
        h('span', { class: 'pill ' + state[0] }, state[1])));
    if (open) row.append(h('div', { class: 'imp-cands' },
      x.m.cands.map((i, n) => h('button', { class: 'chip', 'data-k': 'rc-' + n, 'aria-pressed': cur === i ? 'true' : 'false', onclick: () => set(i) }, candLabel(x.kind, i))),
      x.kind === 'series' ? h('button', { class: 'chip', 'data-k': 'rc-raw', 'aria-pressed': cur === -2 ? 'true' : 'false', onclick: () => set(-2) }, 'Importa senza abbinare') : null,
      h('button', { class: 'chip', 'data-k': 'rc-none', 'aria-pressed': cur === -1 ? 'true' : 'false', onclick: () => set(-1) }, 'Nessuno di questi')));
    return row;
  }
  function searchFor(x) {
    const tab = x.tab, seg = tab === 'film' ? 'fcat' : 'catalogo';
    if (tab === 'film' && !SEGS.film.some(s => s[0] === 'fcat') && window.Scopri) { Scopri.goScopri('films', { q: String(x.title).slice(0, 80) }); return; } // senza il segmento Catalogo la ricerca è in Scopri
    if (tab === 'serie') { closeSheet(); go('serie'); setTimeout(() => { openSheet({ type: 'add' }); const q = $('add-q'); if (q) { q.value = x.title; q.dispatchEvent(new Event('input', { bubbles: true })); } }, 260); return; }
    S.sh[tab].q = x.title; S.sh[tab].limit = 50; S.seg[tab] = seg; closeSheet(); go(tab);
  }
  function stat(body, title, big, bigLabel, parts) {
    const m = fxLive('imp-done'), k = body.querySelectorAll('.imp-stat').length + 1;
    body.append(fx(h('div', { class: 'imp-stat' }, h('div', { class: 'imp-big num' }, h('span', { 'data-n': big }, num(big)), h('small', {}, bigLabel)),
      h('div', { class: 'imp-main' }, h('span', { class: 'imp-t' }, title), h('span', { class: 'note num' }, parts.filter(Boolean).join(' · ') || 'niente da segnalare'))), 'imp-done', 'imp-pop', '', k * 90));
    if (m) fxNums(body.lastChild, { t0: m.t0, delay: m.delay + k * 90 + 120 }, 800);
  }
  const cnt = (n, one, many) => n ? num(n) + ' ' + (n === 1 ? one : many) : '';
  function fileList(body) {
    if (!IM.files.length) return;
    body.append(h('div', { class: 'imp-files' }, IM.files.map(f => h('div', { class: 'imp-fileinfo' },
      h('span', { class: 'imp-t' }, f.name),
      f.err ? h('span', { class: 'note imp-warn', role: 'alert' }, f.err)
        : f.unknown ? [h('span', { class: 'note imp-warn', role: 'alert' }, 'Non riconosco questo file.'), h('span', { class: 'note' }, f.heads && f.heads.length ? 'Intestazioni lette: ' + f.heads.map(x => x.slice(0, 30)).join(', ') : 'Nessuna intestazione leggibile.')]
          : h('span', { class: 'note num' }, f.label + ' · ' + pl(f.rows, 'riga', 'righe'))))));
    if (IM.files.some(f => f.unknown)) body.append(h('p', { class: 'note' }, FORMATS));
  }
  function step1(body) {
    if (IM.undoMsg) body.append(h('p', { class: 'note imp-okmsg', role: 'status' }, IM.undoMsg));
    body.append(h('p', {}, 'Scegli i file esportati da TV Time, Trakt, Letterboxd, IMDb o BoardGameGeek. Puoi scegliere lo zip intero o più file insieme (.csv, .json, .zip). I file restano sul telefono.'));
    if (IM.err) body.append(h('p', { class: 'note imp-warn', role: 'alert' }, IM.err));
    body.append(picker, h('button', { class: 'btn imp-pick', 'data-k': 'pick', onclick: () => picker.click() }, 'Scegli i file'));
    if (IM.recs && IM.plan) body.append(h('button', { class: 'btn ghost', 'data-k': 'back2', onclick: () => { IM.step = 2; IM.plan = buildPlan(); redraw(true); } }, 'Torna all\'anteprima'));
    undoBox(body);
    section(body, 'help', 'Dove trovo i file', null, false, box => {
      const li = (name, text) => h('p', { class: 'imp-help' }, h('strong', {}, name + '. '), text);
      box.append(li('TV Time', 'Lo zip scaricato prima della chiusura del servizio, di solito gdpr-data.zip.'),
        li('Trakt', 'Dal sito, con il tuo profilo: Impostazioni, sezione Dati, esportazione dei dati. Lo zip arriva via email.'),
        li('Letterboxd', 'Dal sito, con il tuo profilo: Impostazioni, sezione Dati, esportazione dei dati. Scarichi uno zip.'),
        li('IMDb', 'Dal sito, con il tuo profilo: apri I tuoi voti oppure la Watchlist e usa il comando Esporta della pagina.'),
        li('BoardGameGeek', 'Dal sito, con il tuo profilo: apri la tua collezione e usa il comando di esportazione in CSV.'),
        h('p', { class: 'note' }, 'Se lo zip non si apre, estrailo e scegli i file che contiene.'));
    });
  }
  function step2(body) {
    if (IM.busy) {
      body.append(progress(), h('button', { class: 'btn ghost', 'data-k': 'stop', onclick: () => { IM.run++; IM.busy = false; IM.step = 1; IM.files = []; IM.recs = null; redraw(true); } }, 'Interrompi'));
      fileList(body); return;
    }
    fileList(body);
    if (IM.err) body.append(h('p', { class: 'note imp-warn', role: 'alert' }, IM.err));
    const P = IM.plan, R = IM.recs;
    const back = h('button', { class: 'btn ghost', 'data-k': 'back', onclick: () => { IM.step = 1; redraw(true); } }, 'Indietro');
    if (!P || !R) { body.append(h('p', { class: 'note' }, 'Nessun file da importare. Torna indietro e scegli altri file.'), h('div', { class: 'imp-foot' }, back)); return; }
    const anyF = R.items.some(i => i.k === 'films'), anyG = R.items.some(i => i.k === 'games') || R.skip.noState, anyS = R.shows.length > 0;
    if (!anyF && !anyG && !anyS) { body.append(h('p', { class: 'note' }, 'Nei file riconosciuti non ci sono titoli da importare.'), h('div', { class: 'imp-foot' }, back)); return; }
    body.append(h('h2', { class: 'sec' }, 'Anteprima'));
    const F = P.films, G = P.games, W = P.shows;
    if (anyF) stat(body, 'Film', P.nF, 'da importare', [cnt(F.matched, 'titolo riconosciuto', 'titoli riconosciuti'), cnt(F.nw, 'nuovo', 'nuovi'), cnt(F.upd, 'da aggiornare', 'da aggiornare'), cnt(F.same, 'già presente', 'già presenti'), cnt(F.amb, 'da controllare', 'da controllare'), cnt(F.unm, 'non abbinato', 'non abbinati'), cnt(F.rdiff, 'voto diverso', 'voti diversi')]);
    if (anyS) {
      stat(body, 'Serie', P.nS, 'da importare', [cnt(W.nw, 'nuova', 'nuove'), cnt(W.upd, 'da aggiornare', 'da aggiornare'), cnt(W.same, 'già presente', 'già presenti'), cnt(W.amb, 'da controllare', 'da controllare'), cnt(W.unm, 'non abbinata', 'non abbinate'), cnt(W.off, 'non in catalogo', 'non in catalogo'), cnt(W.fresh, 'da iniziare', 'da iniziare')]);
      stat(body, 'Episodi', P.eps.add, 'da segnare', [cnt(P.eps.had, 'già segnato', 'già segnati'), cnt(P.eps.out, 'fuori elenco', 'fuori elenco'), cnt(R.skip.special, 'speciale ignorato', 'speciali ignorati'), cnt(R.skip.badEp, 'riga senza numero', 'righe senza numero')]);
    }
    if (anyG) stat(body, 'Giochi', P.nG, 'da importare', [cnt(G.matched, 'titolo riconosciuto', 'titoli riconosciuti'), cnt(G.nw, 'nuovo', 'nuovi'), cnt(G.upd, 'da aggiornare', 'da aggiornare'), cnt(G.same, 'già presente', 'già presenti'), cnt(G.off, 'non in catalogo', 'non in catalogo'), cnt(R.skip.noState, 'senza stato utile', 'senza stato utile'), cnt(G.rdiff, 'voto diverso', 'voti diversi')]);
    if (!P.total) body.append(h('p', { class: 'imp-okmsg', role: 'status' }, P.review.some(x => IM.choice[x.key] == null && x.m.st === 'amb') ? 'Niente di nuovo tra i titoli sicuri. Guarda quelli da controllare.' : 'Tutto già presente: non c\'è nulla da importare.'));
    if (R.partial) body.append(h('p', { class: 'note imp-warn' }, 'Non sono arrivati i titoli nelle altre lingue: l\'abbinamento ha usato solo titolo principale e titolo italiano. Per un risultato migliore ricarica la pagina e riprova.'));
    if (R.noLoose) body.append(h('p', { class: 'note' }, 'I titoli senza corrispondenza esatta sono molti: per ' + num(R.noLoose) + ' non ho cercato titoli simili. Li trovi tra i non abbinati.'));
    if (W.guessed) body.append(h('p', { class: 'note' }, 'Per ' + pl(W.guessed, 'serie', 'serie') + ' il file riporta solo l\'ultimo episodio visto: l\'avanzamento è dedotto da quello.'));
    if (W.nw) body.append(h('p', { class: 'note' }, 'Le serie nuove arrivano con un numero di episodi per stagione stimato. Quelli veri si scaricano da soli nei minuti successivi, finché l\'app è aperta.'));
    // domande del formato
    let qi = 0;
    for (const [k, a] of R.asks) {
      const n = R.items.filter(i => i.ask === k).length, qk = 'q' + (qi++); if (!n) continue; // la chiave contiene il nome del file: in data-k va un numero, il fuoco si ritrova con un selettore
      const cur = IM.opts.q[k], opts = a.type === 'imdb' ? [['wish', 'Da vedere'], ['own', 'Già visti'], ['skip', 'Non importare']] : [['own', 'Visti'], ['wish', 'Da vedere'], ['skip', 'Non importare']];
      body.append(h('div', { class: 'imp-box' }, h('p', { class: 'imp-k' }, a.file),
        h('p', {}, a.type === 'imdb' ? (n === 1 ? 'Che cos\'è questo titolo senza voto?' : 'Che cosa sono questi ' + num(n) + ' titoli senza voto?') : n === 1 ? 'Questo film l\'hai visto o è da vedere?' : 'Questi ' + num(n) + ' film li hai visti o sono da vedere?'),
        h('div', { class: 'chips' }, opts.map(([v, l]) => h('button', { class: 'chip', 'data-k': qk + '-' + v, 'aria-pressed': cur === v ? 'true' : 'false', onclick: () => { IM.opts.q[k] = v; IM.plan = buildPlan(); redraw(); } }, l)))));
    }
    if (P.review.length) section(body, 'review', 'Da controllare', P.review.length, true, box => {
      box.append(h('p', { class: 'note' }, 'Abbinamenti probabili, già inclusi, e titoli incerti, esclusi finché non scegli. Tocca una riga per cambiare.'));
      paged(box, 'review', P.review, reviewRow);
    });
    if (P.unmatched.length) section(body, 'unm', 'Non abbinati', P.unmatched.length, P.unmatched.length <= 8, box => {
      box.append(h('p', { class: 'note' }, 'Questi titoli restano fuori. Puoi cercarli a mano nel catalogo.'));
      paged(box, 'unm', P.unmatched, x => h('div', { class: 'imp-rev' }, h('div', { class: 'imp-row' },
        h('span', { class: 'imp-main' }, h('span', { class: 'imp-t' }, x.title + (x.year ? ' (' + x.year + ')' : '')), h('span', { class: 'note' }, x.why)),
        /^(Serie n\. |Gioco n\. |tt\d)/.test(x.title) ? null : h('button', { class: 'btn ghost small', 'aria-label': 'Cerca ' + x.title + ' nel catalogo', onclick: () => searchFor(x) }, 'Cerca'))), 'Mostra altri 50');
    });
    section(body, 'opts', 'Opzioni', null, F.rdiff + G.rdiff > 0, box => {
      const sw = (key, label, note) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', 'data-k': 'o-' + key, checked: IM.opts[key], onchange: e => { IM.opts[key] = e.target.checked; IM.plan = buildPlan(); redraw(); } }), h('span', {}, label, note ? h('small', { class: 'note' }, ' ' + note) : null));
      box.append(sw('useRates', 'Usa i voti del file', F.rdiff + G.rdiff ? '(' + pl(F.rdiff + G.rdiff, 'voto diverso dal tuo', 'voti diversi dai tuoi') + ')' : '(se diversi dai tuoi, restano i tuoi)'));
      if (anyS) box.append(sw('never', 'Importa anche le serie mai iniziate', W.fresh + W.neverOff ? '(' + num(W.fresh + W.neverOff) + ')' : ''));
    });
    section(body, 'lost', 'Cosa non viene importato', null, false, box => { for (const k of R.lost) box.append(h('p', { class: 'note' }, h('strong', {}, (SRC[k] || k).replace(/^e/, 'E') + '. '), LOST[k])); box.append(h('p', { class: 'note' }, 'L\'importazione aggiunge soltanto: non toglie e non sovrascrive quello che hai già segnato.')); });
    if (IM.log && IM.log.items && IM.log.items.length && P.total) body.append(h('p', { class: 'note' }, 'L\'importazione del ' + dayOf(IM.log.at) + ' non sarà più annullabile.'));
    // limite dei documenti: si dice prima di scrivere, e il pulsante resta spento
    const fresh = F.nw + G.nw + W.nw, bud = budget(fresh), stNow = syncNow();
    if (!bud.ok) body.append(h('p', { class: 'note imp-warn', role: 'alert', 'data-k': 'over' }, overText(bud, fresh)));
    else if (fresh && stNow && stNow.full) body.append(h('p', { class: 'note imp-warn', role: 'alert' }, 'Lo spazio online è esaurito: i titoli nuovi resterebbero solo su questo dispositivo.'));
    body.append(h('div', { class: 'imp-foot' }, back,
      h('button', { class: 'btn', 'data-k': 'go', disabled: !P.total || !bud.ok, onclick: commit }, P.total ? 'Importa ' + sayCounts({ films: P.nF, shows: P.nS, games: P.nG }) : 'Niente da importare')));
  }
  const LOST = {
    tvtime: 'Voti, commenti, liste, episodi speciali, visioni ripetute e date dei singoli episodi restano fuori.',
    trakt: 'Visioni ripetute, date, voti di serie ed episodi, collezione, liste personali e commenti restano fuori.',
    letterboxd: 'Recensioni, tag, date e numero di visioni, «mi piace» e liste restano fuori.',
    imdb: 'Voti a serie ed episodi, descrizioni, ordine della lista e date restano fuori.',
    bgg: 'Le date delle partite (il totale viene importato), commenti, scambi, versioni e posseduti in passato restano fuori.',
    film: 'Vengono letti solo titolo, anno, id IMDb e voto.'
  };
  function step3(body) {
    if (IM.busy || !IM.res) { body.append(progress(), h('p', { class: 'note' }, 'Puoi chiudere questa scheda: il salvataggio continua.')); return; }
    const r = IM.res, c = r.counts, P = r.P, out = outcome(r.keys || [], r.stop || ''); r.left = out.left;
    // il titolo dice il vero: "completata" solo se ogni documento è salvato online (o se il db non c'è e il dispositivo è l'unica copia)
    const bad = out.why === 'full' || out.why === 'rete';
    body.append(fx(h('div', { class: 'empty imp-done' + (bad ? ' warn' : '') }, bad ? null : h('span', { class: 'imp-ok', 'aria-hidden': 'true' }, CHECK()), h('h3', {}, out.why === 'full' ? 'Importazione salvata solo in parte' : bad ? 'Importati su questo dispositivo' : 'Importazione completata'),
      h('p', {}, sayCounts(c) + (c.eps ? ', ' + pl(c.eps, 'episodio segnato', 'episodi segnati') : '') + '.'),
      out.why ? h('p', { class: bad ? 'imp-warn' : 'note', role: bad ? 'alert' : null, 'data-k': 'left' }, leftText(out)) : null,
      out.why === 'rete' ? h('button', { class: 'btn ghost small', 'data-k': 'retry', onclick: () => { flush(); toast('Riprovo a salvare online.'); } }, 'Riprova adesso') : null), 'imp-done', 'imp-pop'));
    if (c.films) stat(body, 'Film', c.films, 'importati', [cnt(P.films.nw, 'nuovo', 'nuovi'), cnt(P.films.upd, 'aggiornato', 'aggiornati'), cnt(P.films.same, 'già presente', 'già presenti'), cnt(P.films.unm, 'non abbinato', 'non abbinati')]);
    if (c.shows) stat(body, 'Serie', c.shows, 'importate', [cnt(P.shows.nw, 'nuova', 'nuove'), cnt(P.shows.upd, 'aggiornata', 'aggiornate'), cnt(P.shows.same, 'già presente', 'già presenti'), cnt(P.shows.off, 'non in catalogo', 'non in catalogo')]);
    if (c.eps) stat(body, 'Episodi', c.eps, 'segnati', [cnt(P.eps.had, 'già segnato', 'già segnati'), cnt(P.eps.out, 'fuori elenco', 'fuori elenco')]);
    if (c.games) stat(body, 'Giochi', c.games, 'importati', [cnt(P.games.nw, 'nuovo', 'nuovi'), cnt(P.games.upd, 'aggiornato', 'aggiornati'), cnt(P.games.same, 'già presente', 'già presenti'), cnt(P.games.off, 'non in catalogo', 'non in catalogo')]);
    let nTo = 0; // un solo pulsante pieno: il primo
    const to = (tab, seg, label) => h('button', { class: 'btn' + (nTo++ ? ' ghost' : ''), 'data-k': 'to-' + tab, onclick: () => { S.seg[tab] = seg; closeSheet(); go(tab); } }, label);
    body.append(h('div', { class: 'row' }, c.films ? to('film', 'fcoll', 'Vai ai film') : null, c.shows ? to('serie', 'tutte', 'Vai alle serie') : null, c.games ? to('giochi', 'collezione', 'Vai ai giochi') : null));
    undoBox(body);
    body.append(h('button', { class: 'btn ghost', 'data-k': 'again', onclick: () => { IM.step = 1; IM.res = null; IM.files = []; redraw(true); } }, 'Importa altri file'));
  }
  // (la spunta dell'esito è CHECK() di app.js)
  // le scritture rimaste indietro arrivano dopo: l'esito a schermo segue lo stato vero (evento di app.js, se c'è)
  addEventListener('ripiano:sync', () => { if (on() && IM.step === 3 && !IM.busy && IM.res && IM.res.keys && unsavedOf(IM.res.keys) !== IM.res.left) redraw(); });
  SHEETS.importa = body => {
    $('sheet-title').textContent = 'Importa';
    body.classList.add('imp');
    body.append(h('p', { class: 'imp-steps num', 'aria-label': 'Passo ' + IM.step + ' di 3' }, ['Scegli i file', 'Anteprima', 'Esito'].map((t, i) => h('span', { class: i + 1 === IM.step ? 'on' : i + 1 < IM.step ? 'done' : '' }, (i + 1) + '. ' + t))));
    (IM.step === 3 ? step3 : IM.step === 2 ? step2 : step1)(body);
  };
  function openImport() {
    if (!IM.busy && IM.step === 3) { IM.step = 1; IM.res = null; IM.files = []; IM.undoMsg = ''; }
    if (!IM.busy && IM.step === 2 && IM.recs) IM.plan = buildPlan(); // nel frattempo l'elenco può essere cambiato
    if (!IM.busy && IM.step !== 2) IM.undoMsg = IM.step === 1 ? IM.undoMsg : '';
    openSheet({ type: 'importa', id: 'p' + IM.step + (IM.busy ? 'b' : '') });
  }

  // ---------- ingresso: pulsante negli stati vuoti e in fondo a Tutte, I miei film, Collezione ----------
  // app.js non si tocca: si osserva #view e si aggiunge il pulsante dopo ogni disegno di quelle viste.
  const HOME = { 'serie:tutte': 1, 'film:fcoll': 1, 'giochi:collezione': 1, 'serie:vedere': 2 };
  function hook() {
    const root = $('view'); if (!root || parked) return;
    const body = $('sheet-body'); if (body && !(on())) body.classList.remove('imp');
    const mode = HOME[root.dataset.k]; if (!mode || root.querySelector('.imp-open') || root.querySelector('.skel')) return;
    const kind = root.dataset.k.startsWith('serie') ? 'shows' : root.dataset.k.startsWith('film') ? 'films' : 'games';
    const empty = !Object.keys(S[kind]).length, box = root.querySelector('.empty');
    if (mode === 2 && !empty) return;
    const btn = h('button', { class: 'btn ghost imp-open', onclick: openImport }, empty && box ? 'Importa da TV Time, Trakt, Letterboxd, IMDb o BGG' : 'Importa da un\'altra app');
    if (empty && box) box.append(btn); else if (root.children.length) root.append(btn);
  }
  new MutationObserver(hook).observe($('view'), { childList: true });
  new MutationObserver(() => { const b = $('sheet-body'); if (b && !on()) b.classList.remove('imp'); }).observe($('sheet-body'), { childList: true });

  // Scheda di una serie importata: gli episodi per stagione sono una stima finché non si aggiornano i dati.
  HOOKS.show.push((body, show) => { if (isEst(show)) body.append(h('p', { class: 'note imp-est' }, 'Importata da un\'altra app. Il numero di episodi per stagione è una stima: quello vero arriva da solo a breve, o subito con Aggiorna i dati. Il punto in cui sei arrivato è esatto.')); });

  // Solo per le prove automatiche: esiste se la pagina è stata aperta con il segnale di prova, mai nell'uso normale.
  if (window.__ripianoProve === true) window.__importa = { parseCsv, tableOf, skeleton, sepOf, state: IM };
  render(true);
})();
