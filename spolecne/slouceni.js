/* Maestro – sloučení změn ze dvou zařízení.
   Porovnává tři stavy: ZÁKLAD (co bylo v cloudu naposledy, když ho toto zařízení vidělo), MOJE (tady) a CIZÍ (teď v cloudu).
   Co změnila jen jedna strana, se převezme samo. Když obě strany změnily týž den (nebo totéž jídlo), vznikne střet
   a zeptá se okno: která verze má zůstat. Dny se porovnávají jako celek, nikdy se nemíchají dohromady. */
(function (root) {
  'use strict';
  function obj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  /* text nezávislý na pořadí klíčů */
  function st(x) {
    if (x === undefined) return '';
    if (Array.isArray(x)) return '[' + x.map(function (v) { return st(v === undefined ? null : v); }).join(',') + ']';
    if (obj(x)) return '{' + Object.keys(x).sort().filter(function (k) { return x[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + st(x[k]); }).join(',') + '}';
    return JSON.stringify(x);
  }
  function eq(a, b) { return a === b || st(a) === st(b); }
  /* pole s vlastním označením prvků: varianty měsíce (id) a dny (date) */
  function keyOf(a) {
    return ['id', 'date'].find(function (k) { return a.every(function (x) { return obj(x) && x[k] !== undefined; }) && a.length; });
  }
  function toMap(a, k) { var m = {}; (a || []).forEach(function (x) { m[x[k]] = x; }); return m; }

  function m3(b, l, r, path, conf) {
    if (eq(l, r)) return l;
    if (eq(l, b)) return r;
    if (eq(r, b)) return l;
    var last = path[path.length - 1];
    if (last === 'ts') return Math.max(+l || 0, +r || 0);
    var day = path[0] === 'maestro_daily' && path.length === 2 || path[0] === 'maestro_v2' && (path[3] === 'days' || path[3] === 'finalDays') && path.length === 5;
    if (!day && obj(l) && obj(r)) {
      var o = {}, B = obj(b) ? b : {};
      Object.keys(l).concat(Object.keys(r)).forEach(function (k) {
        if (k in o) return;
        var v = m3(B[k], l[k], r[k], path.concat(k), conf);
        if (v !== undefined) o[k] = v;
      });
      return o;
    }
    if (!day && Array.isArray(l) && Array.isArray(r)) {
      var ba = Array.isArray(b) ? b : [], k = keyOf(l.concat(r));
      if (k) {
        var L = toMap(l, k), R = toMap(r, k), Bm = toMap(ba.filter(obj), k), m = m3(Bm, L, R, path, conf), out = [];
        l.concat(r).forEach(function (x) { var id = x[k]; if (m[id] !== undefined && !out.some(function (y) { return y[k] === id; })) out.push(m[id]); });
        if (k === 'date') out.sort(function (x, y) { return x.date < y.date ? -1 : 1; });
        return out;
      }
      /* seznamy (nová jídla, sloučená jídla…): sjednotit přidané, vynechat smazané */
      var sb = ba.map(st), sl = l.map(st), sr = r.map(st);
      return l.filter(function (x, i) { return sr.indexOf(sl[i]) >= 0 || sb.indexOf(sl[i]) < 0; })
        .concat(r.filter(function (x, i) { return sl.indexOf(sr[i]) < 0 && sb.indexOf(sr[i]) < 0; }));
    }
    /* jídelníčky a denní menu: ptát se; ostatní nastavení: platí poslední změna tady */
    if (l === undefined || r === undefined) return l === undefined ? r : l; /* jeden smazal, druhý upravil: úprava zůstane */
    if (path[0] === 'maestro_v2' || path[0] === 'maestro_daily') conf.push({ path: path, l: l, r: r });
    return l;
  }

  function finals(a) { return (a || []).filter(function (v) { return v && v.final; }); }
  /* base/loc/rem: { klíč: text z localStorage } -> { keys, conf } */
  function merge(base, loc, rem) {
    var keys = {}, conf = [], all = {};
    [loc, rem].forEach(function (o) { Object.keys(o).forEach(function (k) { all[k] = 1; }); });
    Object.keys(all).forEach(function (k) {
      var b = base[k], l = loc[k], r = rem[k], v;
      if (l === r) v = l; else if (l === b) v = r; else if (r === b) v = l;
      else {
        var pb, pl, pr;
        try { pl = JSON.parse(l); pr = JSON.parse(r); pb = b === undefined ? undefined : JSON.parse(b); } catch (e) { pl = null; }
        if (pl && pr && typeof pl === 'object' && typeof pr === 'object') {
          var m = m3(pb, pl, pr, [k], conf);
          if (k === 'maestro_v2') Object.keys(m).forEach(function (ym) {
            /* na dvou zařízeních se označila jiná varianta jako finální: smí být jen jedna */
            var f = finals(m[ym]);
            if (f.length < 2) return;
            var a = finals(pl[ym])[0], c = finals(pr[ym])[0];
            if (a && c && a.id !== c.id) conf.push({ path: [k, ym, 'final'], l: a.id, r: c.id });
            f.forEach(function (x) { if (!a || x.id !== a.id) { x.final = false; delete x.finalDays; } });
          });
          v = JSON.stringify(m);
        } else v = l === undefined ? r : l;
      }
      if (v !== undefined) keys[k] = v;
    });
    return { keys: keys, conf: conf };
  }
  /* střety, kde se má vzít cizí verze, dosadit do výsledku */
  function resolve(res, take, rem) {
    var P = {};
    res.conf.forEach(function (c, i) {
      if (!take[i]) return;
      var k = c.path[0], o = P[k] || (P[k] = JSON.parse(res.keys[k])), p = c.path;
      if (p[2] === 'final') {
        var rv = (JSON.parse(rem[k])[p[1]] || []).find(function (v) { return v.id === c.r; }) || {};
        (o[p[1]] || []).forEach(function (v) { v.final = v.id === c.r; if (v.final) v.finalDays = v.finalDays || rv.finalDays || v.days; else delete v.finalDays; });
        return;
      }
      var cur = o;
      for (var j = 1; j < p.length; j++) {
        var lastK = j === p.length - 1;
        if (Array.isArray(cur)) {
          var ix = cur.findIndex(function (x) { return x.id === p[j] || x.date === p[j]; });
          if (!lastK) { cur = cur[ix]; if (!cur) return; continue; }
          if (c.r === undefined) { if (ix >= 0) cur.splice(ix, 1); } else if (ix >= 0) cur[ix] = c.r; else cur.push(c.r);
        } else if (!lastK) { cur = cur[p[j]]; if (!cur) return; } else if (c.r === undefined) delete cur[p[j]]; else cur[p[j]] = c.r;
      }
    });
    Object.keys(P).forEach(function (k) { res.keys[k] = JSON.stringify(P[k]); });
    return res.keys;
  }
  root.MAESTRO_SLOUCENI = { merge: merge, resolve: resolve, eq: eq };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MAESTRO_SLOUCENI;
})(typeof window !== 'undefined' ? window : globalThis);
