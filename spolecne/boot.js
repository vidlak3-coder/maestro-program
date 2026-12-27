/* Maestro – spouštěč online verze.
   Program (kód) je na webu, ale VŠECHNA data (historie jídelníčků, uložené jídelníčky, oblíbená, nastavení)
   jsou po přihlášení v cloudu (Firebase). Bez přihlášení se pracuje se složkou na počítači (historie.json a maestro-data.json).
   Ukládání do cloudu nic nepřepisuje naslepo: před uložením se načte stav z cloudu a změny se sloučí (spolecne/slouceni.js).
   Když se na dvou zařízeních změnil týž den, program se zeptá, která verze má zůstat. */
(function () {
  'use strict';
  var LIBS = (document.currentScript.getAttribute('data-libs') || '').split(',').filter(Boolean);
  var HISTFILE = 'historie.json', DATAFILE = 'maestro-data.json';
  var DIR = null, loading = true, timer = null, lastSaved = '';
  window.MAESTRO_DIR = function () { return DIR; };

  /* události „load“ přidané až po spuštění programu se spustí hned */
  var _ael = window.addEventListener.bind(window);
  window.addEventListener = function (t, f, o) {
    if (t === 'load' && document.readyState === 'complete') setTimeout(f, 0); else _ael(t, f, o);
  };

  /* ---------- ukládání do složky při každé změně dat ---------- */
  var _set = Storage.prototype.setItem, _rem = Storage.prototype.removeItem;
  function mine(k) { return typeof k === 'string' && k.indexOf('maestro_') === 0; }
  Storage.prototype.setItem = function (k, v) { var ch = this !== localStorage || !mine(k) || this.getItem(k) !== String(v); _set.call(this, k, v); if (this === localStorage && mine(k) && ch) later(); };
  Storage.prototype.removeItem = function (k) { _rem.call(this, k); if (this === localStorage && mine(k)) later(); };
  function snapshot() {
    var o = {};
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (mine(k)) o[k] = localStorage.getItem(k); }
    return o;
  }
  function later() { if (loading || !DIR) return; if (VIRTUAL) markDirty(); clearTimeout(timer); timer = setTimeout(flush, 400); setBadge('ukládám…'); }
  async function flush() {
    if (!DIR) return;
    clearTimeout(timer); timer = null;
    if (VIRTUAL) return syncData();
    try {
      var obj = { maestro: 'data', saved: new Date().toISOString(), keys: snapshot() };
      var body = JSON.stringify(obj);
      var fh = await DIR.getFileHandle(DATAFILE, { create: true });
      var w = await fh.createWritable(); await w.write(body); await w.close();
      lastSaved = new Date().toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
      setBadge('uloženo ' + lastSaved);
      dailyCopy(body);
      cloudPut(obj);
    } catch (e) { setBadge('⚠ nepodařilo se uložit: ' + e.message, true); }
  }

  /* ---------- cloudový režim: ukládání se sloučením změn z jiných zařízení ----------
     BASE = data, která byla v cloudu naposledy, když je toto zařízení vidělo. Dokud tu jsou neuložené změny,
     drží se BASE i v localStorage (mae_base), takže se nic neztratí ani po zavření stránky nebo bez internetu. */
  var BASE = {}, DIRTY = false, BK = 'mae_base', running = null, again = false, seenRev = '', retry = null;
  function me() { return (CUSER && (CUSER.uid || CUSER.email)) || ''; }
  function markDirty() { if (DIRTY) return; DIRTY = true; saveBase(); }
  function saveBase() { try { _set.call(localStorage, BK, JSON.stringify({ u: me(), keys: BASE })); } catch (e) { console.warn('mae_base', e); } }
  function readBase() { try { var b = JSON.parse(localStorage.getItem(BK)); return b && b.u === me() && b.keys ? b.keys : null; } catch (e) { return null; } }
  function sameKeys(a, b) { var k = Object.keys(a); return k.length === Object.keys(b).length && k.every(function (x) { return a[x] === b[x]; }); }
  function revOf(v) { return v ? v.saved + '|' + (v.json || '').length : ''; }
  function announce(keys) { if (keys.length && !loading) window.dispatchEvent(new CustomEvent('maestro-remote', { detail: { keys: keys } })); }
  /* zapíše do localStorage bez dalšího ukládání a stránce oznámí, co se změnilo */
  function putLocal(keys) {
    var ch = [], cur = snapshot();
    Object.keys(cur).forEach(function (k) { if (!(k in keys)) { _rem.call(localStorage, k); ch.push(k); } });
    Object.keys(keys).forEach(function (k) { if (mine(k) && cur[k] !== keys[k]) { _set.call(localStorage, k, keys[k]); ch.push(k); } });
    announce(ch);
  }
  /* převezme stav z cloudu a zachová místní neuložené změny */
  async function mergeIn(rem) {
    var M = window.MAESTRO_SLOUCENI, loc = snapshot(), res = M.merge(BASE, loc, rem);
    if (res.conf.length) res.keys = M.resolve(res, await askConf(res.conf), rem);
    /* co se tu změnilo během dotazu, zůstává */
    var now = snapshot(), out = sameKeys(now, loc) ? res.keys : M.merge(loc, now, res.keys).keys;
    BASE = rem; if (DIRTY) saveBase();
    putLocal(out);
  }
  async function syncOnce() {
    var ref = CLOUD.collection(COL).doc('data');
    for (var n = 0; n < 8; n++) {
      var s = await tmo(ref.get({ source: 'server' }), 20000), v = s.exists ? s.data() : null, rev = revOf(v);
      seenRev = rev;
      await mergeIn(v && v.json ? JSON.parse(v.json).keys || {} : {});
      var keys = snapshot();
      if (v && sameKeys(keys, BASE)) return done(v.json, v.saved);
      var saved = new Date().toISOString(), json = JSON.stringify({ maestro: 'data', saved: saved, keys: keys });
      if (json.length > 900000) throw new Error('data jsou příliš velká pro jeden záznam');
      /* zapíše se jen tehdy, když se cloud od načtení nezměnil; jinak znovu od začátku */
      var ok = await tmo(CLOUD.runTransaction(async function (t) {
        var d = await t.get(ref);
        if (revOf(d.exists ? d.data() : null) !== rev) return false;
        t.set(ref, { saved: saved, json: json }); return true;
      }), 20000);
      if (ok) { BASE = keys; seenRev = revOf({ saved: saved, json: json }); return done(json, saved); }
    }
    throw new Error('data se právě ukládají z jiného zařízení');
  }
  async function done(json, saved) {
    if (sameKeys(snapshot(), BASE)) { DIRTY = false; _rem.call(localStorage, BK); } else saveBase();
    lastSaved = cloudOk = new Date().toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }); cloudErr = ''; OFFLINE = false;
    DIR.keep(json, saved);
    await DIR.upload();
  }
  function syncData() {
    if (running) { again = true; return running; }
    clearTimeout(retry);
    running = (async function () {
      do { again = false; await syncOnce(); } while (again);
    })().catch(function (e) {
      if (netErr(e)) OFFLINE = true; else { cloudErr = errTxt(e); console.error('ukládání', e); }
      if (DIRTY || OFFLINE) retry = setTimeout(syncData, 30000);
    }).then(function () { running = null; setBadge(''); });
    return running;
  }
  function errTxt(e) { return e && e.code === 'permission-denied' ? 'účet nemá přístup (pravidla Firestore)' : (e && (e.message || e.code)) || String(e); }
  /* změny z jiných zařízení chodí hned, i když je stránka otevřená celý den */
  function watch() {
    CLOUD.collection(COL).doc('data').onSnapshot(function (s) {
      if (s.metadata && (s.metadata.hasPendingWrites || s.metadata.fromCache) || !s.exists) return;
      if (revOf(s.data()) !== seenRev) syncData();
    }, function (e) { console.warn('sledování cloudu', e); });
    window.addEventListener('online', function () { syncData(); });
    /* druhá záložka ve stejném prohlížeči */
    window.addEventListener('storage', function (e) { if (e.storageArea === localStorage && mine(e.key)) announce([e.key]); });
  }
  /* uloží hned a počká na výsledek (true = je v cloudu) */
  window.MAESTRO_FLUSH = async function () { if (!VIRTUAL) { if (timer) await flush(); return !!DIR; } if (timer || running || DIRTY) { await flush(); if (running) await running; } return !DIRTY && !OFFLINE && !cloudErr; };

  /* okno se střety: u každého se vybere verze; vrací [true = vzít verzi z druhého zařízení] */
  function askConf(conf) {
    var D = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'], MES = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
    var esc = function (x) { return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var den = function (s) { var a = s.split('-').map(Number); return D[new Date(a[0], a[1] - 1, a[2]).getDay()] + ' ' + a[2] + '. ' + a[1] + '. ' + a[0]; };
    var mes = function (ym) { return MES[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4); };
    var jmeno = function (ym, id) { try { var v = JSON.parse(localStorage.getItem('maestro_v2'))[ym].find(function (x) { return x.id === id; }); return v ? v.name : 'jiná varianta'; } catch (e) { return 'jiná varianta'; } };
    var obsah = function (v, p) {
      if (p[2] === 'final') return esc(jmeno(p[1], v));
      if (!v || typeof v !== 'object') return esc(v === true ? 'ano' : v === false ? 'ne' : v);
      if (v.closed) return 'Zavřeno';
      var s = v.soup && (typeof v.soup === 'string' ? v.soup : v.soup.n), L = (v.items || v.rows || []).filter(function (i) { return i && i.n; });
      return (s ? '<div>Polévka: ' + esc(s) + '</div>' : '') + L.map(function (i, k) { return '<div>' + 'ABCDEFGHIJ'[k] + ' ' + esc(i.n) + (i.p ? ' (' + esc(i.p) + ' Kč)' : '') + '</div>'; }).join('') || '(prázdné)';
    };
    /* týž den se může lišit v rozpracované i finální podobě: ptá se jednou */
    var G = [], by = {};
    conf.forEach(function (c, i) {
      var p = c.path, dd = p[0] === 'maestro_daily', id = p[0] + '|' + p[1] + '|' + p[2] + '|' + (p[4] || p[3] || '');
      if (!by[id]) { by[id] = { c: c, ix: [], t: dd ? 'Denní menu, ' + den(p[1]) : p[4] ? 'Jídelníček, ' + den(p[4]) : p[2] === 'final' ? 'Finální jídelníček, ' + mes(p[1]) : 'Jídelníček ' + mes(p[1]) + (p[3] === 'name' ? ', název' : '') }; G.push(by[id]); }
      by[id].ix.push(i);
    });
    return new Promise(function (ok) {
      var o = document.createElement('div'); o.id = 'mae-stret'; o.className = 'noprint'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
      o.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:10px;font:15px/1.4 "Segoe UI",system-ui,sans-serif;color:#222';
      var box = function (g, i, w, t, v, on) { return '<label style="flex:1 1 220px;border:1px solid #ccc;border-radius:8px;padding:9px 11px;cursor:pointer;display:block"><input type="radio" name="st' + i + '" value="' + w + '"' + (on ? ' checked' : '') + ' style="width:18px;height:18px;min-height:0;vertical-align:-3px"> <b>' + t + '</b><div style="margin-top:5px;font-size:14px">' + obsah(v, g.c.path) + '</div></label>'; };
      o.innerHTML = '<div style="background:#fff;border-radius:12px;padding:18px 20px;width:680px;max-width:100%;max-height:92vh;overflow:auto"><h2 style="margin:0 0 6px;font-size:20px;color:#9b2d20">Změněno i na jiném zařízení</h2><p style="margin:0 0 12px">Totéž jste mezitím upravili jinde. Vyberte, co má zůstat. Ostatní změny se spojily samy.</p>' +
        G.map(function (g, i) { return '<div style="border-top:1px solid #eee;padding:10px 0"><div style="font-weight:600;margin-bottom:6px">' + esc(g.t) + '</div><div style="display:flex;flex-wrap:wrap;gap:8px">' + box(g, i, 'l', 'Z tohoto zařízení', g.c.l, true) + box(g, i, 'r', 'Z druhého zařízení', g.c.r, false) + '</div></div>'; }).join('') +
        '<div style="text-align:right;margin-top:8px"><button type="button" id="mae-stret-ok" style="' + BTN + '">Uložit výběr</button></div></div>';
      document.body.appendChild(o);
      o.querySelector('#mae-stret-ok').onclick = function () {
        var take = []; G.forEach(function (g, i) { var r = o.querySelector('input[name=st' + i + ']:checked').value === 'r'; g.ix.forEach(function (x) { take[x] = r; }); });
        o.remove(); ok(take);
      };
      o.querySelector('#mae-stret-ok').focus();
    });
  }

  /* ---------- denní kopie s datem (složka zalohy, posledních 30 dní) ---------- */
  async function writeFile(path, text) {
    var parts = path.split('/'), h = DIR;
    for (var i = 0; i < parts.length - 1; i++) h = await h.getDirectoryHandle(parts[i], { create: true });
    var fh = await h.getFileHandle(parts[parts.length - 1], { create: true });
    var w = await fh.createWritable(); await w.write(text); await w.close();
  }
  async function dailyCopy(body) {
    try {
      if (!DIR || VIRTUAL) return;
      var day = new Date().toLocaleDateString('sv');
      if (localStorage.getItem('mbk_day') === day) return;
      await writeFile('zalohy/maestro-data-' + day + '.json', body);
      localStorage.setItem('mbk_day', day);
      var zd = await DIR.getDirectoryHandle('zalohy'), names = [];
      for await (var e of zd.entries()) if (e[1].kind === 'file' && /^maestro-data-\d{4}-\d\d-\d\d\.json$/.test(e[0])) names.push(e[0]);
      names.sort().reverse();
      for (var j = 30; j < names.length; j++) { try { await zd.removeEntry(names[j]); } catch (x) { } }
    } catch (e) { console.error('denní kopie', e); }
  }

  /* ---------- cloud: synchronizace přes Google účet (Firebase, kolekce "maestro") ----------
     Funguje jen při otevření přes http(s) (localhost nebo web). Z disku (file) se program chová jako dřív. */
  var CFG_URL = ((document.currentScript && document.currentScript.src) || '').replace(/spolecne\/boot\.js.*$/, 'obedy/config.js');
  var FB_VER = '10.12.2', COL = 'maestro', CLOUD = null, CUSER = null, cloudErr = '', cloudOk = '';
  function loadExt(src) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { ko(new Error('nelze načíst ' + src)); }; document.head.appendChild(s); }); }
  async function cloudInit() {
    if (!/^https?:$/.test(location.protocol)) { cloudErr = 'otevřete přes localhost nebo web'; return false; }
    try {
      var base = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/firebase-';
      await loadExt(base + 'app-compat.js'); await loadExt(base + 'auth-compat.js'); await loadExt(base + 'firestore-compat.js');
      await loadExt(CFG_URL);
      if (!window.FIREBASE_CONFIG) throw new Error('chybí nastavení Firebase');
      if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
      CUSER = await new Promise(function (ok) { var t = setTimeout(function () { ok(null); }, 4000); firebase.auth().onAuthStateChanged(function (u) { clearTimeout(t); ok(u); }); });
      CLOUD = firebase.firestore();
      return true;
    } catch (e) { cloudErr = (e && e.message) || String(e); return false; }
  }
  async function cloudLogin() {
    try {
      var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      await firebase.auth().signInWithPopup(p); location.reload();
    } catch (e) {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) { firebase.auth().signInWithRedirect(p); return; }
      if (!e || e.code !== 'auth/popup-closed-by-user') alert('Přihlášení se nepovedlo: ' + ((e && (e.code || e.message)) || e));
    }
  }
  async function cloudGet() {
    if (!CLOUD || !CUSER) return null;
    try { var s = await CLOUD.collection(COL).doc('data').get(); if (!s.exists || !s.data().json) return null; return JSON.parse(s.data().json); }
    catch (e) { cloudErr = e.code === 'permission-denied' ? 'účet nemá přístup (pravidla Firestore)' : (e.code || e.message); return null; }
  }
  async function cloudPut(obj) {
    if (!CLOUD || !CUSER || VIRTUAL) return;
    try {
      var json = JSON.stringify(obj);
      if (json.length > 900000) { cloudErr = 'data jsou příliš velká pro jeden záznam'; setBadge(''); return; }
      await CLOUD.collection(COL).doc('data').set({ saved: obj.saved, json: json });
      cloudOk = new Date().toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }); cloudErr = ''; setBadge(lastSaved ? 'uloženo ' + lastSaved : 'načteno');
    } catch (e) { cloudErr = e.code === 'permission-denied' ? 'účet nemá přístup (pravidla Firestore)' : (e.code || e.message); setBadge(lastSaved ? 'uloženo ' + lastSaved : 'načteno'); }
  }
  /* historie (asi 800 kB) se do cloudu nahrává po částech, jen když se změnila */
  async function cloudHist(hist) {
    if (!CLOUD || !CUSER || VIRTUAL) return;
    try {
      var txt = JSON.stringify(hist), m = await CLOUD.collection(COL).doc('historie').get();
      if (m.exists && m.data().len === txt.length) return;
      var SZ = 200000, n = Math.ceil(txt.length / SZ);
      for (var i = 0; i < n; i++) await CLOUD.collection(COL).doc('historie_' + i).set({ i: i, part: txt.slice(i * SZ, (i + 1) * SZ) });
      await CLOUD.collection(COL).doc('historie').set({ len: txt.length, n: n, saved: new Date().toISOString() });
    } catch (e) { cloudErr = e.code === 'permission-denied' ? 'účet nemá přístup (pravidla Firestore)' : (e.code || e.message); }
  }
  /* soubory ve složce data (jidelnicky\RRRR-MM\*.json a denni-menu\RRRR-MM\*.json) <-> cloud, kolekce "maestro_files".
     Nahraje se, co v cloudu chybí nebo je novější; stáhne se, co chybí ve složce. Mazání se přenáší voláním MAESTRO_DELETE. */
  var FILES_COL = 'maestro_files', FILE_ROOTS = ['jidelnicky', 'denni-menu'], syncing = false, syncTimer = null;
  function fileId(p) { return p.replace(/[^A-Za-z0-9_.-]/g, function (c) { return '~' + c.charCodeAt(0).toString(16) + '~'; }); }
  async function listLocal(dir, prefix, out) {
    for await (var e of dir.entries()) {
      var p = prefix + e[0];
      if (e[1].kind === 'directory') await listLocal(e[1], p + '/', out);
      else if (/\.(json|txt)$/i.test(e[0])) out.push({ path: p, handle: e[1] });
    }
  }
  async function syncFiles() {
    if (!CLOUD || !CUSER || !DIR || VIRTUAL || syncing) return;
    syncing = true;
    try {
      var cl = {}, snap = await CLOUD.collection(FILES_COL).get();
      snap.forEach(function (d) { var v = d.data(); if (v && v.path) cl[v.path] = v; });
      var loc = [];
      for (var r = 0; r < FILE_ROOTS.length; r++) { try { await listLocal(await DIR.getDirectoryHandle(FILE_ROOTS[r]), FILE_ROOTS[r] + '/', loc); } catch (e) { } }
      var seen = {}, up = 0, down = 0;
      for (var i = 0; i < loc.length; i++) {
        var f = await loc[i].handle.getFile(), text = await f.text(), c = cl[loc[i].path];
        seen[loc[i].path] = 1;
        if (text.length > 900000) continue;
        if (!c || (c.text !== text && f.lastModified > c.mtime)) {
          await CLOUD.collection(FILES_COL).doc(fileId(loc[i].path)).set({ path: loc[i].path, mtime: f.lastModified, text: text }); up++;
        } else if (c.text !== text && c.mtime > f.lastModified) {
          await writeFile(loc[i].path, c.text); down++;
        }
      }
      for (var p in cl) if (!seen[p] && FILE_ROOTS.indexOf(p.split('/')[0]) >= 0) { await writeFile(p, cl[p].text); down++; }
      cloudErr = ''; cloudOk = new Date().toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
      if (up || down) console.log('Synchronizace souborů: nahráno ' + up + ', staženo ' + down);
    } catch (e) { cloudErr = e.code === 'permission-denied' ? 'účet nemá přístup (pravidla Firestore)' : (e.code || e.message); }
    syncing = false; setBadge(lastSaved ? 'uloženo ' + lastSaved : 'načteno');
  }
  window.MAESTRO_SYNC = function () { clearTimeout(syncTimer); syncTimer = setTimeout(syncFiles, 1500); };
  window.MAESTRO_DELETE = function (relPath) { try { if (CLOUD && CUSER) CLOUD.collection(FILES_COL).doc(fileId(relPath)).delete().catch(function () { }); } catch (e) { } };
  /* rozklikávací panel s podrobnostmi o cloudu */
  function cloudPanel(anchor) {
    var old = document.getElementById('mae-cpanel'); if (old) { old.remove(); return; }
    var d = document.createElement('div'); d.id = 'mae-cpanel'; d.className = 'noprint';
    d.style.cssText = 'position:fixed;top:' + (anchor.getBoundingClientRect().bottom + 6) + 'px;right:12px;z-index:9500;width:340px;max-width:92vw;background:#fff;color:#222;border:1px solid #bbb;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);padding:14px 16px;font:13px/1.5 system-ui,sans-serif';
    var esc = function (x) { return String(x).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); };
    var row = function (k, v) { return '<div style="display:flex;gap:8px;padding:2px 0"><span style="color:#777;min-width:112px">' + k + '</span><span style="flex:1;word-break:break-word">' + v + '</span></div>'; };
    var ok = !cloudErr && !OFFLINE;
    d.innerHTML = '<div style="font-weight:700;font-size:15px;margin-bottom:6px;color:' + (ok ? '#1b6e2e' : '#b00020') + '">' + (ok ? '✔ Cloud funguje' : OFFLINE ? '⚠ Bez internetu' : '✖ Problém s cloudem') + '</div>' +
      row('Přihlášený účet', esc(CUSER.email || '?')) +
      row('Poslední synchronizace', cloudOk ? 'dnes v ' + esc(cloudOk) : 'zatím od otevření stránky neproběhla') +
      row('Stav', OFFLINE ? 'změny jsou uložené v tomto zařízení, do cloudu se pošlou samy po připojení' : !ok ? esc(cloudErr) : DIRTY ? 'ukládám změny' : 'vše je uložené') +
      row('Kde jsou data', VIRTUAL ? 'v cloudu (Firebase) a kopie v tomto zařízení' : 'složka <b>' + esc(DIR ? DIR.name : '?') + '</b> na počítači + kopie v cloudu') +
      row('Poslední uložení', lastSaved ? esc(lastSaved) : 'od otevření stránky nic neuloženo') +
      '<div style="color:#777;font-size:12px;margin:8px 0">Jídelníčky a denní menu se po přihlášení načtou na každém zařízení. Přístup má jen tento Google účet.</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button id="mae-cs" style="padding:5px 10px;cursor:pointer">🔄 Synchronizovat teď</button><button id="mae-co" style="padding:5px 10px;cursor:pointer">Odhlásit</button><button id="mae-cx" style="padding:5px 10px;cursor:pointer;margin-left:auto">Zavřít</button></div>';
    document.body.appendChild(d);
    var close = function () { d.remove(); document.removeEventListener('click', away, true); };
    var away = function (e) { if (!d.contains(e.target) && e.target !== anchor) close(); };
    setTimeout(function () { document.addEventListener('click', away, true); }, 0);
    d.querySelector('#mae-cx').onclick = close;
    d.querySelector('#mae-cs').onclick = function () { close(); try { if (VIRTUAL) syncData(); else { window.MAESTRO_SYNC(); flush(); } } catch (e) { } setTimeout(function () { setBadge(lastSaved ? 'uloženo ' + lastSaved : 'načteno'); }, 2500); };
    d.querySelector('#mae-co').onclick = function () { if (confirm('Odhlásit z Google účtu? Cloud pak přestane fungovat, dokud se znovu nepřihlásíte.')) firebase.auth().signOut().then(function () { location.reload(); }); };
  }
  /* stav cloudu: [text, druh] – v horní liště */
  function cloudStatus() {
    if (CUSER) {
      if (cloudErr) return ['✖ Neuloženo: ' + cloudErr, 'bad'];
      if (OFFLINE) return ['⚠ Bez internetu, uloženo jen v zařízení', 'warn'];
      return DIRTY || running ? ['Ukládám…', ''] : ['✓ Uloženo v cloudu', ''];
    }
    if (CLOUD) return ['Nepřihlášeno – přihlásit se', 'bad'];
    return ['Bez cloudu' + (cloudErr ? ' (' + cloudErr + ')' : ''), 'warn'];
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && timer) flush(); });

  /* ---------- malý štítek vpravo dole ---------- */
  var badge = null, cbadge = null;
  function setBadge(t, bad) {
    if (!document.body) return;
    if (!badge) {
      badge = document.createElement('div');
      badge.style.cssText = 'position:fixed;right:10px;bottom:8px;z-index:9000;font:12px system-ui,sans-serif;background:#fff;border:1px solid #bbb;border-radius:6px;padding:3px 8px;box-shadow:0 1px 4px rgba(0,0,0,.2);color:#333;cursor:default';
      badge.className = 'noprint'; badge.title = 'Data jsou ve složce na počítači (OneDrive)';
      var st = document.createElement('style'); st.textContent = '@media print{.noprint{display:none!important}}'; document.head.appendChild(st);
      document.body.appendChild(badge);
    }
    var cs = cloudStatus();
    badge.textContent = '📁 ' + (DIR ? DIR.name : '') + ' · ' + t;
    badge.style.color = bad ? '#b00020' : '#555'; badge.style.fontSize = '11px';
    /* stav cloudu (přihlášení) – vpravo v horní liště */
    var hd = document.querySelector('header');
    if (hd) {
      if (!cbadge) {
        cbadge = document.createElement('button'); cbadge.type = 'button'; cbadge.title = 'Klikněte pro podrobnosti';
        hd.appendChild(cbadge);
        cbadge.onclick = function (ev) { ev.stopPropagation(); if (CLOUD && !CUSER) cloudLogin(); else if (CUSER) cloudPanel(cbadge); };
      }
      cbadge.className = 'noprint cst ' + cs[1]; cbadge.textContent = cs[0];
      badge.style.display = VIRTUAL ? 'none' : ''; /* v cloudu stačí stav nahoře */
    } else { badge.textContent = cs[0] + '  |  ' + badge.textContent; }
    badge.style.cursor = 'default';
    badge.onclick = function () { if (CLOUD && !CUSER) cloudLogin(); };
  }

  /* ---------- zapamatování složky (IndexedDB) ---------- */
  function idb() {
    return new Promise(function (ok, ko) {
      var r = indexedDB.open('maestro_data', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('h'); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { ko(r.error); };
    });
  }
  async function getH() { try { var d = await idb(); return await new Promise(function (ok) { var q = d.transaction('h').objectStore('h').get('dir'); q.onsuccess = function () { ok(q.result || null); }; q.onerror = function () { ok(null); }; }); } catch (e) { return null; } }
  async function setH(h) { try { var d = await idb(); await new Promise(function (ok) { var t = d.transaction('h', 'readwrite'); t.objectStore('h').put(h, 'dir'); t.oncomplete = ok; t.onerror = ok; }); } catch (e) { } }

  /* ---------- úvodní okno ---------- */
  function overlay(html) {
    var o = document.getElementById('mae-ov');
    if (!o) {
      o = document.createElement('div'); o.id = 'mae-ov';
      o.style.cssText = 'position:fixed;inset:0;background:#f4f1ee;z-index:99999;display:flex;align-items:center;justify-content:center;font:16px system-ui,sans-serif;color:#222';
      document.body.appendChild(o);
    }
    o.innerHTML = '<div style="background:#fff;border:1px solid #d8cfc9;border-radius:12px;padding:26px 30px;max-width:520px;width:92%;box-shadow:0 6px 24px rgba(0,0,0,.15)">' + html + '</div>';
    return o;
  }
  var BTN = 'padding:10px 18px;font-size:16px;border:0;border-radius:8px;background:#9b2d20;color:#fff;cursor:pointer;margin:6px 8px 0 0';
  var BTN2 = 'padding:10px 18px;font-size:15px;border:1px solid #bbb;border-radius:8px;background:#fff;cursor:pointer;margin:6px 8px 0 0';
  function ask(title, text, buttons) {
    return new Promise(function (res) {
      var o = overlay('<h2 style="margin:0 0 8px">🍽 Maestro</h2><b>' + title + '</b><p style="margin:8px 0 12px;color:#555">' + text + '</p><div id="mae-b"></div>');
      var box = o.querySelector('#mae-b');
      buttons.forEach(function (b) {
        var e = document.createElement('button'); e.textContent = b[0]; e.style.cssText = b[2] ? BTN2 : BTN; e.id = b[3] || '';
        e.onclick = function () { res(b[1]); }; box.appendChild(e);
      });
    });
  }
  async function perm(h) {
    if (!h.queryPermission) return 'granted';
    var p = await h.queryPermission({ mode: 'readwrite' });
    return p;
  }
  async function pick() {
    var h = await window.showDirectoryPicker({ mode: 'readwrite', id: 'maestro-data' });
    await setH(h); return h;
  }
  async function chooseDir() {
    if (!window.showDirectoryPicker) {
      overlay('<h2 style="margin:0 0 8px">🍽 Maestro</h2><b>Tento prohlížeč neumí práci se složkou.</b><p style="color:#555">Program potřebuje Chrome nebo Edge na počítači (ne telefon).</p>');
      return new Promise(function () { });
    }
    var h = await getH();
    for (;;) {
      try {
        if (h) {
          var p = await perm(h);
          if (p !== 'granted') {
            var a = await ask('Povolte přístup ke složce s daty', 'Složka: <b>' + h.name + '</b>. Prohlížeč se zeptá, jestli smí číst a ukládat soubory – zvolte „Povolit“ (případně „Povolit při každé návštěvě“).',
              [['Pokračovat', 'ok', 0, 'mae-allow'], ['Vybrat jinou složku', 'other', 1]]);
            if (a === 'other') { h = null; continue; }
            p = await h.requestPermission({ mode: 'readwrite' });
            if (p !== 'granted') { h = null; continue; }
          }
          return h;
        }
        await ask('Vyberte složku s daty', 'Tam jsou vaše jídelníčky, historie a nastavení (třeba složka <b>Maestro-data</b> na OneDrive). Vybere se jen jednou.',
          [['📁 Vybrat složku', 'go', 0, 'mae-pick']]);
        h = await pick();
      } catch (e) { h = null; if (e && e.name !== 'AbortError') console.error(e); }
    }
  }

  async function readJSON(name) {
    try { var fh = await DIR.getFileHandle(name); var f = await fh.getFile(); return JSON.parse(await f.text()); } catch (e) { return null; }
  }
  function loadScript(src) {
    return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src + (src.indexOf('?') < 0 ? '?v=' + Date.now() : ''); s.onload = ok; s.onerror = function () { ko(new Error('Nepodařilo se načíst ' + src)); }; document.head.appendChild(s); });
  }

  /* ---------- cloudový režim: „virtuální složka“ nad Firebase ----------
     Programy dál pracují s DIR jako se složkou (getDirectoryHandle, getFileHandle, entries, createWritable, removeEntry),
     ale soubory jsou v cloudu: maestro-data.json -> maestro/data, historie.json -> maestro/historie_N, ostatní -> maestro_files. */
  var VIRTUAL = false, OFFLINE = false;
  /* kopie cloudových dat v zařízení (IndexedDB): bez internetu program běží z ní; soubory uložené bez internetu se nahrají po připojení.
     Vlastní data (maestro-data.json) se slučují zvlášť, viz syncData. */
  function cdb() { return new Promise(function (ok, ko) { var r = indexedDB.open('maestro_cache', 1); r.onupgradeneeded = function () { r.result.createObjectStore('c'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { ko(r.error); }; }); }
  async function cacheGet() { try { var d = await cdb(); return await new Promise(function (ok) { var q = d.transaction('c').objectStore('c').get(me()); q.onsuccess = function () { ok(q.result || null); }; q.onerror = function () { ok(null); }; }); } catch (e) { return null; } }
  async function cachePut(o) { try { var d = await cdb(); await new Promise(function (ok) { var t = d.transaction('c', 'readwrite'); t.objectStore('c').put(o, me()); t.oncomplete = ok; t.onerror = ok; }); } catch (e) { } }
  function tmo(p, ms) { return Promise.race([p, new Promise(function (_, ko) { setTimeout(function () { var e = new Error('časový limit'); e.code = 'timeout'; ko(e); }, ms); })]); }
  function netErr(e) { return navigator.onLine === false || !!(e && (e.code === 'unavailable' || e.code === 'timeout' || e.code === 'deadline-exceeded' || /offline|network|časový limit/i.test(e.message || ''))); }
  function makeCloudDir() {
    var files = {}, base = {}, dirty = {};
    function nf() { var e = new Error('Soubor nebo složka neexistuje'); e.name = 'NotFoundError'; return e; }
    function saveCache() { return cachePut({ files: files, base: base, dirty: dirty, t: Date.now() }); }
    async function load() {
      var cache = await cacheGet();
      if (navigator.onLine !== false) {
        try {
          await tmo(loadCloud(), 30000);
          OFFLINE = false; base = {}; for (var k in files) base[k] = files[k].mtime;
          dirty = {};
          if (cache && cache.dirty) for (var p in cache.dirty) {
            var lf = cache.files && cache.files[p]; if (!lf) continue;
            /* soubor uložený bez internetu; když se mezitím změnil i v cloudu, odloží se do zalohy */
            var q = !files[p] || files[p].mtime <= (cache.base[p] || 0) + 2000 ? p : 'zalohy/offline-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + p.split('/').pop();
            files[q] = { text: lf.text, mtime: Date.now() }; dirty[q] = 1;
          }
          await upload(); await saveCache();
          return;
        } catch (e) { if (!cache || !netErr(e)) throw e; }
      }
      if (!cache) throw new Error('Není internet a v tomto zařízení zatím nejsou uložená žádná data. Připojte se jednou k internetu a otevřete program.');
      files = cache.files || {}; base = cache.base || {}; dirty = cache.dirty || {}; OFFLINE = true;
    }
    async function upload() {
      for (var p in dirty) { await tmo(persist(p, files[p].text), 20000); delete dirty[p]; base[p] = files[p].mtime; await saveCache(); }
    }
    async function loadCloud() {
      files = {};
      var s = await CLOUD.collection(FILES_COL).get({ source: 'server' });
      s.forEach(function (d) { var v = d.data(); if (v && v.path && typeof v.text === 'string') files[v.path] = { text: v.text, mtime: v.mtime || 0 }; });
      var dd = await CLOUD.collection(COL).doc('data').get({ source: 'server' });
      if (dd.exists && dd.data().json) { files[DATAFILE] = { text: dd.data().json, mtime: Date.parse(dd.data().saved) || Date.now() }; seenRev = revOf(dd.data()); }
      var hm = await CLOUD.collection(COL).doc('historie').get({ source: 'server' });
      if (hm.exists && hm.data().n) {
        var parts = [];
        for (var i = 0; i < hm.data().n; i++) { var p = await CLOUD.collection(COL).doc('historie_' + i).get({ source: 'server' }); parts.push(p.exists ? p.data().part : ''); }
        var txt = parts.join('');
        if (txt.length === hm.data().len) files[HISTFILE] = { text: txt, mtime: Date.parse(hm.data().saved) || 0 };
      }
    }
    async function persist(path, text) {
      if (path === DATAFILE) {
        var sv = ''; try { sv = JSON.parse(text).saved || ''; } catch (e) { }
        if (text.length > 900000) throw new Error('data jsou příliš velká pro jeden záznam');
        await CLOUD.collection(COL).doc('data').set({ saved: sv || new Date().toISOString(), json: text });
      } else if (path === HISTFILE) {
        var SZ = 200000, n = Math.ceil(text.length / SZ);
        for (var i = 0; i < n; i++) await CLOUD.collection(COL).doc('historie_' + i).set({ i: i, part: text.slice(i * SZ, (i + 1) * SZ) });
        await CLOUD.collection(COL).doc('historie').set({ len: text.length, n: n, saved: new Date().toISOString() });
      } else {
        if (text.length > 900000) throw new Error('soubor je příliš velký');
        await CLOUD.collection(FILES_COL).doc(fileId(path)).set({ path: path, mtime: Date.now(), text: text });
      }
    }
    function fileHandle(path) {
      var nm = path.split('/').pop();
      return {
        kind: 'file', name: nm,
        getFile: async function () { var f = files[path]; if (!f) throw nf(); return { name: nm, lastModified: f.mtime, size: f.text.length, text: async function () { return f.text; } }; },
        createWritable: async function () {
          var buf = '';
          return {
            write: async function (x) { buf += (typeof x === 'string') ? x : (x && x.text ? await x.text() : String(x)); },
            close: async function () {
              try { await tmo(persist(path, buf), 20000); files[path] = { text: buf, mtime: Date.now() }; base[path] = files[path].mtime; delete dirty[path]; }
              catch (e) { if (!netErr(e)) throw e; OFFLINE = true; files[path] = { text: buf, mtime: Date.now() }; dirty[path] = 1; setBadge(''); clearTimeout(retry); retry = setTimeout(syncData, 30000); }
              await saveCache();
            }
          };
        }
      };
    }
    function dirHandle(prefix) {
      var nm = prefix ? prefix.replace(/\/$/, '').split('/').pop() : '☁ cloud';
      return {
        kind: 'directory', name: nm,
        queryPermission: async function () { return 'granted'; }, requestPermission: async function () { return 'granted'; },
        getDirectoryHandle: async function (n, o) {
          var pre = prefix + n + '/', has = Object.keys(files).some(function (k) { return k.indexOf(pre) === 0; });
          if (!has && !(o && o.create)) throw nf();
          return dirHandle(pre);
        },
        getFileHandle: async function (n, o) {
          var p = prefix + n;
          if (!files[p] && !(o && o.create)) throw nf();
          return fileHandle(p);
        },
        removeEntry: async function (n) {
          var p = prefix + n;
          if (!files[p]) throw nf();
          delete files[p]; delete dirty[p]; delete base[p];
          if (p !== DATAFILE && p !== HISTFILE) { try { await tmo(CLOUD.collection(FILES_COL).doc(fileId(p)).delete(), 20000); } catch (e) { if (!netErr(e)) throw e; } }
          await saveCache();
        },
        entries: async function* () {
          var seen = {};
          for (var k in files) {
            if (k.indexOf(prefix) !== 0) continue;
            var rest = k.slice(prefix.length), i = rest.indexOf('/');
            if (i < 0) yield [rest, fileHandle(k)];
            else { var dn = rest.slice(0, i); if (!seen[dn]) { seen[dn] = 1; yield [dn, dirHandle(prefix + dn + '/')]; } }
          }
        }
      };
    }
    var root = dirHandle('');
    root.load = load;
    root.upload = upload;
    root.keep = function (json, saved) { files[DATAFILE] = { text: json, mtime: Date.parse(saved) || Date.now() }; base[DATAFILE] = files[DATAFILE].mtime; saveCache(); };
    root.has = function (p) { return !!files[p]; };
    return root;
  }
  /* první spuštění cloudového režimu: v cloudu ještě nic není -> jednorázově nahrát složku data z počítače */
  async function firstImport() {
    if (!window.showDirectoryPicker) throw new Error('V cloudu zatím nejsou žádná data. Nejdřív je nahrajte z počítače (Chrome nebo Edge) – otevřete program na počítači a vyberte složku data.');
    var h;
    for (;;) {
      await ask('Nahrát data do cloudu', 'V cloudu zatím nejsou jídelníčky. Vyberte svou složku <b>data</b> (ta, kde je historie.json). Nahraje se jednou, potom už složku nebudete potřebovat.', [['📁 Vybrat složku', 'go', 0, 'mae-pick']]);
      try { h = await window.showDirectoryPicker({ mode: 'read', id: 'maestro-data' }); } catch (e) { continue; }
      try { await h.getFileHandle(HISTFILE); break; } catch (e) { await ask('V této složce chybí ' + HISTFILE, 'Vyberte složku s daty (ta, kde je historie.json).', [['Vybrat jinou složku', 'o', 0, 'mae-pick']]); }
    }
    overlay('<h2 style="margin:0 0 8px">🍽 Maestro</h2><b>Nahrávám data do cloudu…</b><p style="color:#555" id="mae-prog">Historie</p>');
    var prog = function (t) { var e = document.getElementById('mae-prog'); if (e) e.textContent = t; };
    async function rd(dir, name) { try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (e) { return null; } }
    var t1 = await rd(h, HISTFILE); await writeFile(HISTFILE, t1);
    var t2 = await rd(h, DATAFILE); if (t2) await writeFile(DATAFILE, t2);
    var loc = [];
    for (var r = 0; r < FILE_ROOTS.length; r++) { try { await listLocal(await h.getDirectoryHandle(FILE_ROOTS[r]), FILE_ROOTS[r] + '/', loc); } catch (e) { } }
    for (var i = 0; i < loc.length; i++) { prog('Soubory ' + (i + 1) + ' / ' + loc.length); await writeFile(loc[i].path, await (await loc[i].handle.getFile()).text()); }
  }

  async function start() {
    /* cloud: přihlášení Google účtem. Z disku (file) nebo bez přihlášení se program chová jako dřív (složka s daty). */
    await cloudInit();
    var useCloud = false;
    if (CLOUD && !CUSER) {
      var ch = await ask('Přihlášení', 'Přihlaste se svým Google účtem – jídelníčky a denní menu pak budou v cloudu a půjdou otevřít odkudkoli (i z telefonu).',
        [['Přihlásit přes Google', 'login', 0, 'mae-login'], ['Pracovat jen se složkou na počítači', 'folder', 1, 'mae-folder']]);
      if (ch === 'login') { await cloudLogin(); await new Promise(function () { }); }
    } else if (CLOUD && CUSER) useCloud = true;

    if (useCloud) {
      DIR = makeCloudDir(); VIRTUAL = true;
      await DIR.load();
      var hist0 = await readJSON(HISTFILE);
      if (!Array.isArray(hist0)) { await firstImport(); await DIR.load(); hist0 = await readJSON(HISTFILE); }
      if (!Array.isArray(hist0)) throw new Error('Nepodařilo se načíst historii z cloudu.');
      window.__HIST = hist0;
    } else for (;;) {
      DIR = await chooseDir();
      var hist = await readJSON(HISTFILE);
      if (!Array.isArray(hist)) {
        var r = await ask('Ve složce „' + DIR.name + '“ chybí soubor ' + HISTFILE, 'Vyberte správnou složku s daty (Maestro-data).', [['Vybrat jinou složku', 'o', 0, 'mae-pick']]);
        try { DIR = await pick(); } catch (e) { }
        await setH(DIR); DIR = null; continue;
      }
      window.__HIST = hist;
      break;
    }
    /* uložená data (jídelníčky, oblíbená, nastavení): složka (nebo cloud) je zdroj pravdy */
    var d = await readJSON(DATAFILE);
    /* složkový režim s cloudem navíc: novější verze vyhrává; starý stav ze složky se předtím uloží do zalohy */
    var fromCloud = false;
    if (CUSER && !VIRTUAL) {
      var c = await cloudGet();
      if (c && c.keys && (!d || !d.saved || String(c.saved) > String(d.saved))) {
        if (d) { try { await writeFile('zalohy/maestro-data-pred-synchronizaci-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json', JSON.stringify(d)); } catch (e) { } }
        d = c; fromCloud = true;
      }
    }
    var mb = VIRTUAL && readBase(), pend = false;
    if (mb) { /* minule tu zůstaly neuložené změny: spojit je s tím, co je teď v cloudu */
      BASE = mb; DIRTY = true;
      await mergeIn(d && d.keys || {});
      if (d && sameKeys(snapshot(), BASE)) { DIRTY = false; _rem.call(localStorage, BK); } else pend = true;
    } else if (d && d.keys) {
      if (VIRTUAL) BASE = d.keys;
      var del = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (mine(k) && !(k in d.keys)) del.push(k); }
      del.forEach(function (k) { _rem.call(localStorage, k); });
      Object.keys(d.keys).forEach(function (k) { if (mine(k)) _set.call(localStorage, k, d.keys[k]); });
    }
    await syncFiles();
    loading = false;
    for (var n = 0; n < LIBS.length; n++) await loadScript(LIBS[n]);
    var ov = document.getElementById('mae-ov'); if (ov) ov.remove();
    var list = document.querySelectorAll('script[type="text/x-maestro"]');
    for (var m = 0; m < list.length; m++) { var s = document.createElement('script'); s.textContent = list[m].textContent; document.head.appendChild(s); }
    setBadge(d ? 'načteno' : (VIRTUAL ? 'nový cloud' : 'nová složka'));
    if (VIRTUAL) { watch(); if (!d || pend) { markDirty(); flush(); } else if (OFFLINE) retry = setTimeout(syncData, 30000); }
    else if (!d || fromCloud) flush();
    else if (CUSER && d.saved) { cloudPut(d); }
    cloudHist(window.__HIST);
    if (d) dailyCopy(JSON.stringify(d));
  }

  function go() { start().catch(function (e) { overlay('<b>Chyba při spuštění</b><p style="color:#b00020">' + (e && e.message || e) + '</p>'); console.error(e); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
