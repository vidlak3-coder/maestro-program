/* Maestro – feed pro Meníčka.cz (XML) a jeho publikace na GitHub Pages.
   Nastavení (jen v tomto prohlížeči, NE v datech programu): localStorage mnk_repo, mnk_token.
   Meníčka.cz si soubor sama stahují každý den v 6:00 (a pak ještě 8–13 h). */
(function () {
  var RK = 'mnk_repo', TK = 'mnk_token', DEFAULT_REPO = 'vidlak3-coder/maestro-menicka', FILE = 'menicka.xml', DAYS_BACK = 1, DAYS_AHEAD = 21;
  function get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function repo() { return (get(RK) || DEFAULT_REPO).trim(); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function ymd(d) { var z = function (x) { return String(x).padStart(2, '0'); }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function cz(s) { var m = s.split('-'); return +m[2] + '.' + +m[1] + '.' + m[0]; }
  function priceOf(p) { var m = String(p == null ? '' : p).replace(',', '.').match(/\d+(\.\d+)?/); return m ? m[0] : ''; }
  function nameOf(r) { var g = String(r.g == null ? '' : r.g).trim(), n = String(r.n || '').trim(); return (g ? g + (/\d$/.test(g) ? 'g ' : ' ') : '') + n; }
  /* DM = { 'RRRR-MM-DD': { soup, rows:[{n,g,p}] } } */
  function build(DM, today) {
    today = today || new Date();
    var a = new Date(today); a.setDate(a.getDate() - DAYS_BACK); var b = new Date(today); b.setDate(b.getDate() + DAYS_AHEAD);
    var from = ymd(a), to = ymd(b), days = Object.keys(DM || {}).filter(function (d) { return /^\d{4}-\d\d-\d\d$/.test(d) && d >= from && d <= to; }).sort();
    var out = ['<?xml version="1.0" encoding="utf-8"?>', '<MENICKA>'], cnt = 0;
    days.forEach(function (d) {
      var e = DM[d] || {}, items = [];
      if (e.soup && String(e.soup).trim()) items.push({ t: 'polevka', n: String(e.soup).trim(), c: '' });
      (e.rows || []).forEach(function (r) { if (r && String(r.n || '').trim()) items.push({ t: 'jidlo', n: nameOf(r), c: priceOf(r.p) }); });
      items.forEach(function (it) {
        cnt++;
        out.push('  <MENU>', '    <DATUM>' + cz(d) + '</DATUM>', '    <JIDLO>', '      <TYP>' + it.t + '</TYP>', '      <NAZEV><![CDATA[' + it.n.replace(/\]\]>/g, ']]]]><![CDATA[>') + ']]></NAZEV>');
        if (it.c) out.push('      <CENA>' + it.c + '</CENA>');
        out.push('    </JIDLO>', '  </MENU>');
      });
    });
    out.push('</MENICKA>');
    return { xml: out.join('\n') + '\n', items: cnt, days: days.length };
  }
  function currentDM() { try { return JSON.parse(localStorage.getItem('maestro_daily') || '{}'); } catch (e) { return {}; } }
  function b64(s) { var by = new TextEncoder().encode(s), bin = ''; for (var i = 0; i < by.length; i++) bin += String.fromCharCode(by[i]); return btoa(bin); }
  /* token se navíc ukládá do cloudu (Firestore, kolekce maestro_secrets) – chráněno pravidly jen pro váš Google účet */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function cdb() {
    for (var i = 0; i < 25; i++) {
      if (window.firebase && firebase.apps && firebase.apps.length) {
        var u = await new Promise(function (ok) { var t = setTimeout(function () { ok(null); }, 3000), off = firebase.auth().onAuthStateChanged(function (x) { clearTimeout(t); off(); ok(x); }); });
        return u ? firebase.firestore() : null;
      }
      await sleep(200);
    }
    return null;
  }
  async function ensureToken() {
    var t = get(TK); if (t) return t;
    try { var db = await cdb(); if (!db) return ''; var d = await db.collection('maestro_secrets').doc('menicka').get(); if (d.exists && d.data().token) { set(TK, d.data().token); return d.data().token; } } catch (e) {}
    return '';
  }
  async function saveToken(v) {
    v = (v || '').trim(); set(TK, v);
    var db = await cdb(); if (!db) return false;
    var ref = db.collection('maestro_secrets').doc('menicka');
    if (v) await ref.set({ token: v, saved: new Date().toISOString() }); else await ref.delete();
    return true;
  }
  function feedUrl() { var p = repo().split('/'); return 'https://' + p[0] + '.github.io/' + p[1] + '/' + FILE; }
  async function publish() {
    var tok = await ensureToken();
    if (!tok) throw new Error('Chybí přístupový token (Nastavení → Meníčka.cz).');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo())) throw new Error('Repozitář musí mít tvar vlastnik/nazev.');
    var f = build(currentDM());
    if (!f.items) throw new Error('V denním menu není na nejbližší dny nic uloženo.');
    var api = 'https://api.github.com/repos/' + repo() + '/contents/' + FILE, h = { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' };
    var sha = null, g = await fetch(api, { headers: h });
    if (g.ok) { var j = await g.json(); sha = j.sha; try { if (atob(j.content.replace(/\n/g, '')) === atob(b64(f.xml))) return { same: true, items: f.items, days: f.days }; } catch (e) {} }
    else if (g.status !== 404) throw new Error('GitHub ' + g.status + (g.status === 401 || g.status === 403 ? ' – token je neplatný nebo nemá právo zapisovat do repozitáře' : ''));
    var body = { message: 'Meníčka: denní menu ' + new Date().toISOString().slice(0, 16).replace('T', ' '), content: b64(f.xml) };
    if (sha) body.sha = sha;
    var p = await fetch(api, { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, h), body: JSON.stringify(body) });
    if (!p.ok) { var t = ''; try { t = (await p.text()).slice(0, 200); } catch (e) {} throw new Error('GitHub ' + p.status + ' ' + t); }
    return { same: false, items: f.items, days: f.days };
  }
  window.MENICKA = { build: build, currentDM: currentDM, publish: publish, feedUrl: feedUrl, repo: repo, defaultRepo: DEFAULT_REPO,
    getToken: function () { return get(TK); }, ensureToken: ensureToken, saveToken: saveToken, setRepo: function (v) { set(RK, (v || '').trim()); } };
})();
