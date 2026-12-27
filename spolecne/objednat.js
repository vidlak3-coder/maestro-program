/* Maestro – upozornění na jídla, která se musí předem objednat (úvodní stránka).
   Jídelníčky se jen čtou: z cloudu (po přihlášení), jinak z toho, co je uložené v tomto zařízení. Nic se do nich nezapisuje.
   Odškrtnutí „objednáno“ se ukládá do cloudu zvlášť (maestro/objednano), aby platilo na počítači i v telefonu.
   V aplikaci pro Android navíc plánuje oznámení na každé ráno, dokud se jídlo neodškrtne (doplněk @capacitor/local-notifications). */
(function () {
  'use strict';

  /* ---------- NASTAVENÍ: hlídaná jídla a výchozí čas oznámení ---------- */
  // „bramborový knedlík“, „br. knedlík“, „bramb.knedlík“, „bramborový + kynutý knedlík“; ne „knedlík“ vedle „brambory“
  function bramKnedl(n) { return /(^|[^\p{L}])br(am\p{L}*)?\.?\s*(\+\s*\p{L}+\s+)?knedl/u.test(n); }
  var JIDLA = [
    // „Ovocné knedlíky“, „Kynuté ovocné knedlíky s tvarohem“, „Švestkové knedlíky“… ne kynutý knedlík jako příloha
    { id: 'knedliky', test: function (n) { return /knedl/.test(n) && /ovocn|švestk|meruň|jahod|borův|třešň|višň|malin|povidl/.test(n); } },
    { id: 'buchticky', test: function (n) { return /buchtič/.test(n); } },
    // „Marinovaná žebírka“, „Vepřová žebra“, „vepřových žeber“… hovězí ne
    { id: 'zebra', test: function (n) { return /(^|[^\p{L}])žeb(ra|er|r[uůy]|írk|írek)/u.test(n) && !/hověz/.test(n); } },
    // „Plněné bramborové knedlíky“, „Bramborové knedlíky plněné uzeným masem“, „Plněné knedlíky“… ne plněný lusk s knedlíkem
    { id: 'plnene', test: function (n) { return (bramKnedl(n) && /plněn/.test(n)) || /plněn\p{L}*\s+knedl|knedl\p{L}*\s+plněn/u.test(n); } },
    { id: 'sisky', test: function (n) { return /(^|[^\p{L}])(šiš(ky|ek|k)|šulán)/u.test(n); } }, // „Šišky s mákem“, „Bramborové šulánky s mákem“
    { id: 'bramborove', test: bramKnedl } // i jako příloha
  ];
  var HLIDA = 'ovocné ani bramborové knedlíky, buchtičky, šišky ani žebra';
  var DNI_PREDEM = 7, HODINA = 7; // každé ráno od týdne předem do dne před jídlem

  var CACHE = 'mae_objednat', CFG = 'mae_objednat_cfg', DONE = 'mae_objednano'; // bez „maestro_“, ať se nemíchají do dat programu
  var FB_VER = '10.12.2';
  var BASE = ((document.currentScript && document.currentScript.src) || '').replace(/spolecne\/objednat\.js.*$/, '');
  var DN = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];

  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function pd(s) { var a = s.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); }
  function addD(s, n) { var d = pd(s); d.setDate(d.getDate() + n); return iso(d); }
  function dm(s) { var d = pd(s); return d.getDate() + '. ' + (d.getMonth() + 1) + '.'; }
  function read(k, def) { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (e) { return def; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function tmo(p, ms) { return Promise.race([p, new Promise(function (_, ko) { setTimeout(function () { ko(new Error('cloud neodpovídá')); }, ms); })]); }

  /* ---------- data: datum -> { items, navrh } ---------- */
  function soupOf(d) { return d.soup ? (typeof d.soup === 'string' ? d.soup : d.soup.n || '') : ''; }
  function buildDays(store, hist) {
    var M = {};
    (hist || []).forEach(function (d) { M[d.date] = { items: d.closed ? [] : d.items || [], soup: soupOf(d), closed: !!d.closed }; });
    for (var ym in store || {}) {
      var vs = store[ym] || [], v = vs.find(function (x) { return x.final; }) || vs[0];
      if (!v) continue;
      ((v.final && v.finalDays) || v.days || []).forEach(function (d) { M[d.date] = { items: d.closed ? [] : d.items || [], soup: soupOf(d), closed: !!d.closed, navrh: !v.final }; });
    }
    return M;
  }
  function newest(store) { var t = 0; for (var ym in store || {}) (store[ym] || []).forEach(function (v) { t = Math.max(t, v.ts || 0); }); return t; }
  function localData() {
    var c = read(CACHE, {}), l = read('maestro_v2', null);
    return { store: l && newest(l) >= newest(c.store) ? l : c.store || {}, hist: c.hist || [] };
  }
  function loadExt(src) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { ko(new Error('nelze načíst ' + src)); }; document.head.appendChild(s); }); }
  var fbReady = null;
  function fb() {
    return fbReady || (fbReady = (async function () {
      var base = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/firebase-';
      await loadExt(base + 'app-compat.js'); await loadExt(base + 'auth-compat.js'); await loadExt(base + 'firestore-compat.js');
      await loadExt(BASE + 'obedy/config.js');
      if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
    })().catch(function (e) { fbReady = null; throw e; }));
  }
  /* vrátí data z cloudu, nebo null, když nikdo není přihlášený */
  async function cloudData() {
    await tmo(fb(), 15000);
    var user = await tmo(new Promise(function (ok) { var off = firebase.auth().onAuthStateChanged(function (u) { off && off(); ok(u); }); }), 8000);
    if (!user) return null;
    var col = firebase.firestore().collection('maestro'), get = function (id) { return tmo(col.doc(id).get({ source: 'server' }), 15000); };
    var c = read(CACHE, {}), s = await get('data'), store = {};
    var keys = s.exists && s.data().json ? JSON.parse(s.data().json).keys || {} : {};
    store = JSON.parse(keys.maestro_v2 || '{}');
    /* historie (starší měsíce z Wordu) je velká, stahuje se jen po změně a ukládají se z ní jen aktuální dny */
    var hist = c.hist || [], ver = c.ver || '', h = await get('historie');
    if (h.exists && h.data().n && ver !== h.data().len + '|' + h.data().saved) {
      var parts = [], from = addD(iso(new Date()), -7);
      for (var i = 0; i < h.data().n; i++) parts.push((await get('historie_' + i)).data().part);
      var txt = parts.join('');
      if (txt.length === h.data().len) { hist = JSON.parse(txt).filter(function (d) { return d.date >= from; }); ver = h.data().len + '|' + h.data().saved; }
    }
    write(CACHE, { store: store, hist: hist, ver: ver });
    await syncDone(col).catch(function (e) { console.warn('objednáno', e); });
    return { store: store, hist: hist, daily: JSON.parse(keys.maestro_daily || '{}') };
  }
  /* počty objednaných obědů na dnešek a zítřek: { datum: { 1: A, 2: B, 3: C, n: celkem } } */
  async function counts(dates) {
    var out = {}, col = firebase.firestore().collection('orders'), M = {};
    dates.forEach(function (d) { (M[d.slice(0, 7)] = M[d.slice(0, 7)] || []).push(d); });
    for (var ym in M) {
      var q = await tmo(col.where('m', '==', ym).get({ source: 'server' }), 15000);
      M[ym].forEach(function (d) { out[d] = { 1: 0, 2: 0, 3: 0, n: 0 }; });
      q.docs.forEach(function (x) { var o = x.data(); M[ym].forEach(function (d) { String(o['d' + +d.slice(8)] || '').replace(/[1-3]/g, function (c) { out[d][c]++; out[d].n++; return c; }); }); });
    }
    return out;
  }

  /* ---------- odškrtnutí „objednáno“: klíč datum|jídlo -> { v: ano/ne, t: kdy } ; platí novější změna ---------- */
  function key(x) { return x.date + '|' + x.id; }
  function isDone(x) { var o = read(DONE, {})[key(x)]; return !!(o && o.v); }
  async function syncDone(col) {
    var ref = col.doc('objednano'), s = await tmo(ref.get({ source: 'server' }), 15000), c = (s.exists && s.data().map) || {};
    var l = read(DONE, {}), old = addD(iso(new Date()), -30), up = {}, n = 0, m = {};
    for (var k in c) if (k.slice(0, 10) >= old) m[k] = c[k];
    for (k in l) if (k.slice(0, 10) >= old && (!m[k] || l[k].t > m[k].t)) { m[k] = up[k] = l[k]; n++; }
    write(DONE, m);
    if (n) await tmo(ref.set({ map: up }, { merge: true }), 15000);
  }
  async function setDone(x, v) {
    var m = read(DONE, {}); m[key(x)] = { v: v, t: Date.now() }; write(DONE, m);
    render(DAYS, NOTE);
    if (LN()) { if (v) try { await LN().removeAllDeliveredNotifications(); } catch (e) { } await schedule(DAYS); }
    try {
      if (!/^https?:$/.test(location.protocol)) return;
      await tmo(fb(), 15000);
      if (firebase.auth().currentUser) { await syncDone(firebase.firestore().collection('maestro')); NOTE = ''; }
      else NOTE = 'Nejste přihlášeni, odškrtnutí platí zatím jen v tomto zařízení.';
    } catch (e) { console.warn('objednáno', e); NOTE = 'Odškrtnutí je uložené v tomto zařízení, do cloudu se pošle při dalším otevření s internetem.'; }
    render(DAYS, NOTE);
  }

  /* ---------- hledání jídel ---------- */
  function find(days, from, to) {
    var out = [];
    Object.keys(days).sort().forEach(function (date) {
      if (date < from || date > to) return;
      days[date].items.forEach(function (it) {
        var n = String((it && it.n) || '').trim(), l = n.toLowerCase(), j = JIDLA.find(function (x) { return x.test(l); });
        if (j) out.push({ date: date, id: j.id, n: n, navrh: days[date].navrh });
      });
    });
    return out;
  }

  /* ---------- karty Dnes a Zítra ---------- */
  var CNT = {};
  function renderDny(days) {
    var box = document.getElementById('dny'); if (!box) return;
    box.textContent = '';
    ['Dnes', 'Zítra'].forEach(function (t, i) {
      var date = addD(iso(new Date()), i), d = days[date], n = CNT[date], s = el('section', 'den'), h = el('h2', '', t);
      h.appendChild(el('small', '', DN[pd(date).getDay()] + ' ' + dm(date))); s.appendChild(h);
      if (!d) s.appendChild(el('p', '', 'Jídelníček na tento den tu zatím není.'));
      else if (d.closed) s.appendChild(el('p', '', 'Zavřeno'));
      else {
        if (d.navrh) s.appendChild(el('p', 'w', 'Jídelníček je zatím návrh.'));
        s.appendChild(el('p', '', 'Polévka: ' + (d.soup || 'není zadaná')));
      }
      for (var k = 1; k <= Math.max(3, d ? d.items.length : 0); k++) {
        var it = d && d.items[k - 1], c = n && n[k] || 0;
        if (!it && !c) continue;
        var r = el('div'); r.appendChild(el('b', '', 'ABCDEFGH'[k - 1])); r.appendChild(el('span', it ? '' : 'w', it ? it.n : d ? '⚠ objednáno, ale nevaří se' : 'objednáno'));
        if (n && k < 4) r.appendChild(el('em', '', c + '×'));
        s.appendChild(r);
      }
      if (n) { var p = el('p', 'ce', 'Objednáno obědů: '); p.appendChild(el('strong', '', String(n.n))); s.appendChild(p); }
      box.appendChild(s);
    });
  }
  /* stav přihlášení v horní liště */
  function stav(t, c, go) {
    var hd = document.querySelector('header'), e = document.getElementById('hst'); if (!hd) return;
    if (!e) { e = el('button', 'cst'); e.id = 'hst'; e.type = 'button'; hd.appendChild(e); }
    e.className = 'cst ' + (c || ''); e.textContent = t; e.onclick = function () { location.href = BASE + (go || 'nastaveni.html'); };
  }

  /* ---------- karta na úvodní stránce ---------- */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function render(days, note) {
    var box = document.getElementById('objednat'); if (!box) return;
    var today = iso(new Date()), sun = addD(today, (7 - pd(today).getDay()) % 7), mon = addD(sun, 1), end = addD(sun, 7);
    var next = find(days, mon, end), now = find(days, addD(today, 1), sun), miss = [];
    for (var d = mon; d <= end; d = addD(d, 1)) if (!days[d]) miss.push(d);
    box.textContent = '';
    var all = now.concat(next), hit = all.length, open = all.some(function (x) { return !isDone(x); }), c = el('section', 'obj' + (open ? ' on' : ''));
    if (hit) c.appendChild(el('h2', '', open ? '🛒 Nezapomeňte objednat' : '✔ Všechno je objednané'));
    function group(t, L) {
      if (!L.length) return;
      c.appendChild(el('h4', '', t));
      var ul = el('ul');
      L.forEach(function (x) {
        var li = el('li', isDone(x) ? 'ok' : ''), lab = el('label'), ch = el('input');
        ch.type = 'checkbox'; ch.checked = isDone(x); ch.onchange = function () { setDone(x, ch.checked); };
        li.appendChild(el('b', '', x.n));
        li.appendChild(el('span', '', DN[pd(x.date).getDay()] + ' ' + dm(x.date) + (x.navrh ? ' (jídelníček je zatím návrh)' : '')));
        lab.appendChild(ch); lab.appendChild(document.createTextNode(' objednáno')); li.appendChild(lab); ul.appendChild(li);
      });
      c.appendChild(ul);
    }
    group('Ještě tento týden', now);
    group('Příští týden (' + dm(mon) + ' – ' + dm(end) + ')', next);
    if (!next.length && miss.length < 7) c.appendChild(el('p', '', (hit ? '' : '✔ ') + 'Příští týden (' + dm(mon) + ' – ' + dm(end) + ') nejsou v jídelníčku ' + HLIDA + '.'));
    if (miss.length) c.appendChild(el('p', 'w', miss.length === 7 ? '⚠ Jídelníček na příští týden tu zatím není, nejde tedy zkontrolovat, co objednat.' : '⚠ V jídelníčku na příští týden chybí: ' + miss.map(dm).join(', ')));
    if (note) c.appendChild(el('p', 'w', note));
    if (LN()) c.appendChild(cfgRow());
    box.appendChild(c);
  }

  /* ---------- ranní oznámení (jen aplikace pro Android) ---------- */
  var ID0 = 7000, IDMAX = 100, oznStav = '';
  function LN() { var C = window.Capacitor; return (C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.LocalNotifications) || null; }
  function cfg() { return Object.assign({ hod: HODINA, on: true }, read(CFG, {})); }
  function plan(days, now) {
    var hod = cfg().hod, today = iso(now), T = 'Nezapomeňte objednat', out = [];
    function at(date) { var d = pd(date); d.setHours(hod, 0, 0, 0); return d; }
    function add(date, title, L) {
      var t = L.join('\n');
      if (at(date) > now && out.length < IDMAX) out.push({ id: ID0 + out.length, title: title, body: t, largeBody: t, schedule: { at: at(date), allowWhileIdle: true }, isExactNotification: false });
    }
    var L = find(days, addD(today, 1), addD(today, 97)).filter(function (x) { return !isDone(x); });
    var last = Object.keys(days).sort().pop();
    for (var i = 0, d = today; i <= 90; i++, d = addD(d, 1)) {
      var m = L.filter(function (x) { return x.date > d && x.date <= addD(d, DNI_PREDEM); });
      if (m.length) add(d, '🛒 ' + T, m.map(function (x) { return x.n + ' – ' + DN[pd(x.date).getDay()] + ' ' + dm(x.date); }));
      /* pojistka: telefon zná jídelníček jen do určitého dne, pak je potřeba aplikaci otevřít */
      if (last && (d === last || d === addD(last, -DNI_PREDEM))) add(d, 'Maestro – načíst jídelníček', ['Telefon zná jídelníček jen do ' + dm(last) + ' Otevřete Maestro, ať se načte další.']);
    }
    return out;
  }
  var busy = Promise.resolve();
  function schedule(days) { busy = busy.then(function () { return schedule1(days); }).catch(function (e) { oznStav = 'Oznámení se nepodařilo nastavit: ' + (e && e.message || e); console.error('oznámení', e); }); return busy; }
  async function schedule1(days) {
    var P = LN(); if (!P) return;
    var on = cfg().on;
    if (on) {
      var p = await P.checkPermissions();
      if (p.display !== 'granted' && p.display !== 'denied') p = await P.requestPermissions();
      if (p.display !== 'granted') { oznStav = 'Oznámení jsou v telefonu zakázaná. Povolte je v Nastavení telefonu → Aplikace → Maestro → Oznámení.'; return; }
    }
    var old = ((await P.getPending()).notifications || []).filter(function (n) { return n.id >= ID0 && n.id < ID0 + IDMAX; });
    if (old.length) await P.cancel({ notifications: old.map(function (n) { return { id: n.id }; }) });
    if (!on) { oznStav = ''; return; }
    var pl = plan(days, new Date());
    if (pl.length) await P.schedule({ notifications: pl });
    var f = pl[0], d = f && f.schedule.at;
    oznStav = f ? 'Nejbližší oznámení: ' + DN[d.getDay()] + ' ' + dm(iso(d)) + ' kolem ' + d.getHours() + ':00' : 'Zatím není na co upozornit.';
  }
  function cfgRow() {
    var c = cfg(), r = el('div', 'cfg');
    var b = el('select'); b.setAttribute('aria-label', 'V kolik hodin');
    [0, 5, 6, 7, 8, 9, 10, 11, 12].forEach(function (v) { var o = el('option', '', v ? 'každé ráno v ' + v + ':00' : 'vypnuto'); o.value = v; o.selected = v === (c.on ? c.hod : 0); b.appendChild(o); });
    b.onchange = function () { write(CFG, { on: +b.value > 0, hod: +b.value || c.hod }); schedule(DAYS).then(function () { render(DAYS, NOTE); }); };
    r.appendChild(el('span', '', '🔔 Oznámení v telefonu')); r.appendChild(b);
    if (oznStav) r.appendChild(el('small', '', oznStav));
    return r;
  }

  /* ---------- spuštění ---------- */
  var DAYS = {}, NOTE = '', lastRun = 0;
  function show(d, note) { DAYS = buildDays(d.store, d.hist); NOTE = note || ''; renderDny(DAYS); render(DAYS, NOTE); }
  async function run() {
    lastRun = Date.now();
    var loc = localData(), has = Object.keys(loc.store).length || loc.hist.length;
    if (has) show(loc);
    try {
      if (!/^https?:$/.test(location.protocol)) show(loc);
      else {
        var c = await cloudData();
        if (c) {
          show(c);
          var neu = localStorage.getItem('mae_base'); /* boot.js: v zařízení jsou změny, které ještě nejsou v cloudu */
          if (neu) stav('⚠ Neuložené změny, otevřete Jídelníčky', 'warn', 'jidelnicky/jidelnicky.html'); else stav('✓ Uloženo v cloudu');
          var t = iso(new Date());
          CNT = await counts([t, addD(t, 1)]).catch(function (e) { console.warn('počty obědů', e); return {}; });
          renderDny(DAYS);
          if (window.MENICKA && !neu) window.MENICKA.auto(window.MENICKA.complete(c.daily, c.store, c.hist)); /* 10 dní dopředu */
        } else { stav('Nepřihlášeno – přihlásit se', 'bad', 'jidelnicky/jidelnicky.html'); show(localData(), 'Nejste přihlášeni. Otevřete Jídelníčky a přihlaste se, ať je tu aktuální jídelníček.'); }
      }
    } catch (e) { console.warn('objednat', e); stav('⚠ Bez spojení s cloudem', 'warn'); show(localData(), 'Nepodařilo se načíst jídelníček z cloudu, upozornění je podle posledních dat v tomto zařízení.'); }
    if (LN() && Object.keys(DAYS).length) { await schedule(DAYS); render(DAYS, NOTE); }
  }
  /* stránka zůstává otevřená i několik dní: po návratu na ni se znovu načte */
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && Date.now() - lastRun > 60000) run(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) run(); });
  window.MAESTRO_OBJEDNAT = { find: find, buildDays: buildDays, plan: plan };
  run();
})();
