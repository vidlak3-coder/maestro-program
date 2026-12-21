/* Maestro – Word (.docx) ve stejném vzhledu jako tisk jídelníčku (tisk-jidelnicku.html):
   strana 1 = 3 sloupce dnů 1.–24., strana 2 = poslední týden + rámeček s polévkami | čárkovaně | titulní část (Maestro, kuchař, telefon).
   maestroTiskBody(days, ym, env) vrací XML těla dokumentu (včetně sectPr). Obrázek kuchaře je vztah rId2.
   env = { pd, holiday, MN } (pomocné funkce programu). */
(function (root) {
  var WDZ = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];
  var PW = 16838, PH = 11906, M = 300, W = PW - 2 * M, H = PH - 2 * M;
  var INK = '1F3A5F', RED = 'D00000';
  function X(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function run(t, o) {
    o = o || {};
    return '<w:r><w:rPr><w:rFonts w:ascii="' + (o.font || 'Arial') + '" w:hAnsi="' + (o.font || 'Arial') + '" w:cs="' + (o.font || 'Arial') + '" w:eastAsia="' + (o.font || 'Arial') + '"/>' +
      (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') +
      (o.spacing ? '<w:spacing w:val="' + o.spacing + '"/>' : '') +
      '<w:sz w:val="' + Math.round(o.sz * 2) + '"/><w:szCs w:val="' + Math.round(o.sz * 2) + '"/>' +
      (o.bdr ? '<w:bdr w:val="single" w:sz="6" w:space="0" w:color="' + o.bdr + '"/>' : '') +
      (o.shd ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.shd + '"/>' : '') +
      '</w:rPr><w:t xml:space="preserve">' + X(t) + '</w:t></w:r>';
  }
  function tab() { return '<w:r><w:tab/></w:r>'; }
  function para(runs, o) {
    o = o || {};
    return '<w:p><w:pPr>' + (o.keep ? '<w:keepNext/>' : '') + (o.pbb ? '<w:pageBreakBefore/>' : '') +
      (o.shd ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.shd + '"/>' : '') +
      (o.tabs ? '<w:tabs><w:tab w:val="' + (o.tabLeft ? 'left' : 'right') + '" w:pos="' + o.tabs + '"/></w:tabs>' : '') +
      '<w:spacing w:before="0" w:after="' + (o.after || 0) + '"' + (o.line ? ' w:line="' + o.line + '" w:lineRule="' + (o.rule || 'exact') + '"' : '') + '/>' +
      (o.ind ? '<w:ind w:left="' + o.ind[0] + '" w:right="' + (o.right || 0) + '" w:hanging="' + o.ind[1] + '"/>' : '') +
      (o.jc ? '<w:jc w:val="' + o.jc + '"/>' : '') + '</w:pPr>' + runs + '</w:p>';
  }
  var tiny = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>';

  function cell(w, inner, o) {
    o = o || {};
    var b = '';
    if (o.borders) { b = '<w:tcBorders>' + ['top', 'left', 'bottom', 'right'].map(function (k) { var v = o.borders[k]; return v ? '<w:' + k + ' w:val="' + v[0] + '" w:sz="' + v[1] + '" w:space="0" w:color="' + v[2] + '"/>' : '<w:' + k + ' w:val="nil"/>'; }).join('') + '</w:tcBorders>'; }
    return '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (o.span ? '<w:gridSpan w:val="' + o.span + '"/>' : '') + (o.vm ? '<w:vMerge' + (o.vm === 'cont' ? '' : ' w:val="restart"') + '/>' : '') + b +
      (o.mar ? '<w:tcMar><w:top w:w="' + o.mar[0] + '" w:type="dxa"/><w:left w:w="' + o.mar[1] + '" w:type="dxa"/><w:bottom w:w="' + o.mar[2] + '" w:type="dxa"/><w:right w:w="' + o.mar[3] + '" w:type="dxa"/></w:tcMar>' : '') +
      (o.valign ? '<w:vAlign w:val="' + o.valign + '"/>' : '') + '</w:tcPr>' + (inner || para('')) + '</w:tc>';
  }
  function table(widths, rows, o) {
    o = o || {};
    var bd = o.borders ? '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (k) { return '<w:' + k + ' w:val="single" w:sz="6" w:space="0" w:color="000000"/>'; }).join('') + '</w:tblBorders>' : '';
    return '<w:tbl><w:tblPr><w:tblW w:w="' + widths.reduce(function (a, b) { return a + b; }, 0) + '" w:type="dxa"/>' + bd + '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="' + (o.padL == null ? 70 : o.padL) + '" w:type="dxa"/><w:right w:w="' + (o.padR == null ? 70 : o.padR) + '" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' +
      widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>' +
      rows.map(function (r) { return '<w:tr><w:trPr><w:cantSplit/>' + (r.h ? '<w:trHeight w:val="' + r.h + '" w:hRule="' + (r.rule || 'atLeast') + '"/>' : '') + '</w:trPr>' + r.cells.join('') + '</w:tr>'; }).join('') + '</w:tbl>';
  }

  function info(d, env) {
    var dt = env.pd(d.date), wd = dt.getDay(), we = wd === 0 || wd === 6, hol = !!env.holiday(d.date);
    var head = WDZ[wd] + ' ' + dt.getDate() + '. ' + (dt.getMonth() + 1) + '.';
    var red = we || hol; if (red) head = head.toUpperCase();
    return { dt: dt, head: head, red: red, hol: hol };
  }
  /* jeden den = několik odstavců (hlavička s polévkou + jídla) */
  function dayXml(d, env, s, tabPos, after) {
    var f = info(d, env), shd = null, col = f.red ? RED : null, out = [];
    var h = run(f.head, { b: 1, i: 1, sz: s * 1.1, color: col });
    if (f.hol) h += run('  SVÁTEK', { b: 1, sz: s * 0.7, color: '999999' });
    if (d.closed) {
      out.push(para(h + run('   Zavřeno', { sz: s * .95 }), { shd: shd, after: after, keep: 1 }));
      return out.join('');
    }
    var soup = d.soup ? (typeof d.soup === 'string' ? d.soup : d.soup.n) : '';
    h += run('   ', { sz: s }) + run('☐', { sz: s, font: 'Segoe UI Symbol' }) + run(' Polévka: ', { sz: s * .95 }) + run(soup, { b: 1, sz: s * .95, color: col });
    var items = d.items || [];
    out.push(para(h, { shd: shd, keep: 1, after: 0, ind: [0, 0] }));
    items.forEach(function (it, k) {
      var last = k === items.length - 1;
      out.push(para(run(' ' + ('ABCDEF'[k] || '') + ' ', { sz: s * .8, color: 'AAAAAA', bdr: 'BBBBBB' }) + run('  ' + it.n, { sz: s }) + tab() + run((it.p == null ? '' : it.p) + ',-', { b: 1, sz: s }),
        { tabs: tabPos, shd: shd, after: last ? after : 0, ind: [420, 420], right: 720, keep: last ? 0 : 1 }));
    });
    if (!items.length) out[out.length - 1] = out[out.length - 1].replace('<w:spacing w:before="0" w:after="0"', '<w:spacing w:before="0" w:after="' + after + '"');
    return out.join('');
  }
  /* odhad výšky dne v twips při velikosti písma s (b.) a šířce textu cw (twips) */
  function dayHeight(d, s, cw) {
    var lh = s * 1.27 * 20, cpl = Math.max(10, Math.floor((cw / 20) / (0.52 * s)));
    if (d.closed) return lh;
    var soup = d.soup ? (typeof d.soup === 'string' ? d.soup : d.soup.n) : '', n = Math.ceil((soup.length + 24) / (cpl + 4));
    (d.items || []).forEach(function (it) { n += Math.ceil(((it.n || '').length + 4) / cpl); });
    return n * lh;
  }
  function bestSize(cols, cw, avail, gapMin) {
    for (var s = 14; s >= 6; s -= 0.5) {
      var ok = cols.every(function (days) { var h = days.reduce(function (a, d) { return a + dayHeight(d, s, cw); }, 0) + Math.max(0, days.length - 1) * gapMin; return h <= avail; });
      if (ok) return s;
    }
    return 6;
  }

  function boxRow(label, s) { return run('☐', { sz: s * 1.3, font: 'Segoe UI Symbol' }) + run('  ' + label, { sz: s * 1.1 }); }

  function maestroTiskBody(days, ym, env) {
    var ym2 = ym.split('-').map(Number), y = ym2[0], m = ym2[1];
    var grid = days.slice(0, 24), tail = days.slice(24);
    var colW = Math.floor(W / 3), pad = 90, cw = colW - 2 * pad - 420 - 720;
    var cols = [0, 1, 2].map(function (c) { return grid.slice(c * 8, c * 8 + 8); });
    var avail = H - 700;
    var s = bestSize(cols, cw, avail, 60);
    var rowsP1 = [{
      h: H - 250, rule: 'atLeast', cells: cols.map(function (cd, c) {
        var hts = cd.reduce(function (a, d) { return a + dayHeight(d, s, cw); }, 0);
        var gap = cd.length > 1 ? Math.max(30, Math.min(500, Math.floor((avail - hts) / (cd.length - 1)))) : 0;
        var inner = cd.map(function (d, i) { return dayXml(d, env, s, colW - 2 * pad - 60, i < cd.length - 1 ? gap : 0); }).join('');
        return cell(colW, inner || para(''), { mar: [0, pad, 0, pad] });
      })
    }];
    var t1 = table([colW, colW, W - 2 * colW], rowsP1, { padL: 0, padR: 0 });

    /* strana 2 */
    var LW = Math.floor(W * 0.5), RW = W - LW, lpad = 120;
    var s2 = s, tcw = LW - lpad * 2 - 420 - 720;
    var tailH = tail.reduce(function (a, d) { return a + dayHeight(d, s2, tcw); }, 0);
    while (s2 > 6 && tailH + 6 * 60 + 1900 > avail) { s2 -= 0.5; tailH = tail.reduce(function (a, d) { return a + dayHeight(d, s2, tcw); }, 0); }
    var gap2 = tail.length > 1 ? Math.max(60, Math.min(260, Math.floor((avail - 2000 - tailH) / (tail.length - 1)))) : 0;
    var tailXml = tail.map(function (d, i) { return dayXml(d, env, s2, LW - lpad * 2 - 60, i < tail.length - 1 ? gap2 : 0); }).join('');
    var scW = LW - lpad * 2, half = Math.floor(scW / 2);
    var sc = table([scW], [{
      cells: [cell(scW,
        para(run('Polévky – zatrhněte jednu možnost:', { b: 1, sz: 13 }), { after: 120 }) +
        para(boxRow('ANO, každý den', 13) + tab() + boxRow('NE, žádné', 13), { after: 100, tabs: half, tabLeft: 1 }) +
        para(boxRow('Zatrhnu sám u dnů', 13), { after: 0 }), { mar: [120, 160, 120, 160] })]
    }], { borders: true, padL: 0, padR: 0 });
    var pushH = Math.max(100, Math.floor(avail - 2300 - tailH - (tail.length - 1) * gap2));
    var left = para('', { pbb: 1, line: 20 }) + tailXml + para('', { after: 0, line: Math.min(pushH, 3000) }) + sc + tiny;

    var hw = RW - 240, hmW = Math.floor(hw * 0.46);
    var hd = table([hmW, hw - hmW], [
      { h: 900, cells: [cell(hmW, para(run(env.MN[m - 1].charAt(0).toUpperCase() + env.MN[m - 1].slice(1) + ' ' + y, { b: 1, sz: 21 }), { jc: 'center' }), { valign: 'center', vm: 0 }),
        cell(hw - hmW, para(run('JMÉNO, ADRESA ZÁKAZNÍKA:', { sz: 10 })), { vm: 'start' })] },
      { h: 1100, cells: [cell(hmW, para(run('TELEFON ZÁKAZNÍKA:', { sz: 10 })), {}), cell(hw - hmW, para(''), { vm: 'cont' })] }
    ], { borders: true });
    var imgCy = 1900000, imgCx = Math.round(imgCy * 2000000 / 2080000);
    var img = '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + imgCx + '" cy="' + imgCy + '"/><wp:docPr id="1" name="Kuchař"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="chef.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + imgCx + '" cy="' + imgCy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
    var right = hd + para('', { after: 120, line: 140 }) +
      para(run('Maestro', { b: 1, i: 1, sz: 66, font: 'Georgia', color: INK }), { jc: 'right', after: 0 }) +
      para(run('RESTAURACE & PIZZERIE', { sz: 14, color: '555555', spacing: 40 }), { jc: 'right', after: 120 }) +
      para(img, { jc: 'center', after: 120 }) +
      para(run('Rozvoz jídel denně!', { b: 1, sz: 18, color: INK }), { after: 40 }) +
      para(run('Objednávky od 10.00 · rozvozy od 11.00', { sz: 14 }), { after: 40 }) +
      para(run('☎ 603 830 262', { b: 1, sz: 46, font: 'Arial' }), { after: 40 }) +
      para(run('www.maestro-restaurant.cz · Nádražní 820, Štramberk', { sz: 14 }), { after: 20 }) +
      para(run('Cena bez polévky je o 10 Kč nižší.', { sz: 12, color: '555555' }), { after: 0 });
    var t2 = table([LW, RW], [{
      cells: [cell(LW, left, { mar: [0, lpad, 0, lpad], borders: { right: ['dashed', 6, 'BBBBBB'] } }),
        cell(RW, right, { mar: [0, 120, 0, 0] })]
    }], { padL: 0, padR: 0 });

    return t1 + tiny + t2 + tiny +
      '<w:sectPr><w:pgSz w:w="' + PW + '" w:h="' + PH + '" w:orient="landscape"/><w:pgMar w:top="' + M + '" w:right="' + M + '" w:bottom="' + M + '" w:left="' + M + '" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
  }
  root.maestroTiskBody = maestroTiskBody;
  if (typeof module !== 'undefined' && module.exports) module.exports = { maestroTiskBody: maestroTiskBody };
})(typeof window !== 'undefined' ? window : globalThis);
