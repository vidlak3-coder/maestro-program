/* Maestro – spouštěč online verze.
   Program (kód) je na webu, ale VŠECHNA data (historie jídelníčků, uložené jídelníčky, oblíbená, nastavení)
   jsou ve složce na počítači (OneDrive). Při prvním spuštění se složka vybere, pak si ji prohlížeč pamatuje.
   Soubory ve složce: historie.json (historie 2017+) a maestro-data.json (vše, co program ukládá). */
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
  Storage.prototype.setItem = function (k, v) { _set.call(this, k, v); if (this === localStorage && mine(k)) later(); };
  Storage.prototype.removeItem = function (k) { _rem.call(this, k); if (this === localStorage && mine(k)) later(); };
  function snapshot() {
    var o = {};
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (mine(k)) o[k] = localStorage.getItem(k); }
    return o;
  }
  function later() { if (loading || !DIR) return; clearTimeout(timer); timer = setTimeout(flush, 400); setBadge('ukládám…'); }
  async function flush() {
    if (!DIR) return;
    try {
      var body = JSON.stringify({ maestro: 'data', saved: new Date().toISOString(), keys: snapshot() });
      var fh = await DIR.getFileHandle(DATAFILE, { create: true });
      var w = await fh.createWritable(); await w.write(body); await w.close();
      lastSaved = new Date().toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
      setBadge('uloženo ' + lastSaved);
    } catch (e) { setBadge('⚠ nepodařilo se uložit: ' + e.message, true); }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && timer) { clearTimeout(timer); timer = null; flush(); } });

  /* ---------- malý štítek vpravo dole ---------- */
  var badge = null;
  function setBadge(t, bad) {
    if (!document.body) return;
    if (!badge) {
      badge = document.createElement('div');
      badge.style.cssText = 'position:fixed;right:10px;bottom:8px;z-index:9000;font:12px system-ui,sans-serif;background:#fff;border:1px solid #bbb;border-radius:6px;padding:3px 8px;box-shadow:0 1px 4px rgba(0,0,0,.2);color:#333;cursor:default';
      badge.className = 'noprint'; badge.title = 'Data jsou ve složce na počítači (OneDrive)';
      var st = document.createElement('style'); st.textContent = '@media print{.noprint{display:none!important}}'; document.head.appendChild(st);
      document.body.appendChild(badge);
    }
    badge.style.color = bad ? '#b00020' : '#333';
    badge.textContent = '📁 ' + (DIR ? DIR.name : '') + ' · ' + t;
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

  async function start() {
    for (;;) {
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
    /* uložená data (jídelníčky, oblíbená, nastavení): složka je zdroj pravdy */
    var d = await readJSON(DATAFILE);
    if (d && d.keys) {
      var del = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (mine(k) && !(k in d.keys)) del.push(k); }
      del.forEach(function (k) { _rem.call(localStorage, k); });
      Object.keys(d.keys).forEach(function (k) { if (mine(k)) _set.call(localStorage, k, d.keys[k]); });
    }
    loading = false;
    for (var n = 0; n < LIBS.length; n++) await loadScript(LIBS[n]);
    var ov = document.getElementById('mae-ov'); if (ov) ov.remove();
    var list = document.querySelectorAll('script[type="text/x-maestro"]');
    for (var m = 0; m < list.length; m++) { var s = document.createElement('script'); s.textContent = list[m].textContent; document.head.appendChild(s); }
    setBadge(d ? 'načteno' : 'nová složka');
    if (!d) flush();
  }

  function go() { start().catch(function (e) { overlay('<b>Chyba při spuštění</b><p style="color:#b00020">' + (e && e.message || e) + '</p>'); console.error(e); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
