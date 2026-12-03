/* Minimaler PDF-Schreiber (Helvetica, Windows-1252) ohne Bibliothek. Aufbau: StundenPdf.build(blocks) -> Uint8Array */
(function () {
  var W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  var CP = { 8364: 128, 8218: 130, 8222: 132, 8230: 133, 8216: 145, 8217: 146, 8220: 147, 8221: 148, 8226: 149, 8211: 150, 8212: 151 };
  function code(ch) { var c = ch.charCodeAt(0); if (CP[c]) return CP[c]; if (c < 256) return c; return 63; }
  function cw(ch, bold) { var c = code(ch); var w = (c >= 32 && c <= 126) ? W[c - 32] : 556; return bold ? w * 1.06 : w; }
  function width(s, size, bold) { var t = 0; for (var i = 0; i < s.length; i++) t += cw(s[i], bold); return t * size / 1000; }
  function esc(s) { var o = ''; for (var i = 0; i < s.length; i++) { var c = code(s[i]); if (c === 40 || c === 41 || c === 92) o += '\\' + String.fromCharCode(c); else if (c < 32) o += ' '; else if (c > 126) o += '\\' + ('00' + c.toString(8)).slice(-3); else o += String.fromCharCode(c); } return o; }
  function wrap(s, size, maxW, bold) {
    var words = String(s).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (width(t, size, bold) <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } });
    if (cur) lines.push(cur); return lines.length ? lines : [''];
  }
  function build(blocks, opts) {
    var land = opts && opts.landscape, PW = land ? 842 : 595, PH = land ? 595 : 842, M = opts && opts.rand ? opts.rand : land ? 30 : 48, CW = PW - 2 * M, pages = [], ops, y;
    function newPage() { ops = []; pages.push(ops); y = PH - M; }
    function need(h) { if (y - h < M + 20) newPage(); }
    function text(x, yy, s, size, bold, al, w, col) {
      if (!s) return; var tw = width(s, size, bold), xx = al === 'r' ? x + w - tw : al === 'c' ? x + (w - tw) / 2 : x;
      ops.push((col ? col.map(function (v) { return (+v).toFixed(3); }).join(' ') + ' rg ' : '') + 'BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + xx.toFixed(1) + ' ' + yy.toFixed(1) + ' Td (' + esc(s) + ') Tj ET' + (col ? ' 0 g' : ''));
    }
    function line(x1, y1, x2, y2, g) { ops.push((g || 0.6) + ' G 0.6 w ' + x1 + ' ' + y1.toFixed(1) + ' m ' + x2 + ' ' + y2.toFixed(1) + ' l S'); }
    var imgs = [];
    function useImg(im) { var i = imgs.indexOf(im); if (i < 0) { imgs.push(im); i = imgs.length - 1; } return i; }
    function drawImg(im, x, yy, w, h) { var k = useImg(im), sc = Math.min(w / im.w, h / im.h); ops.push('q ' + (im.w * sc).toFixed(1) + ' 0 0 ' + (im.h * sc).toFixed(1) + ' ' + x.toFixed(1) + ' ' + yy.toFixed(1) + ' cm /Im' + k + ' Do Q'); }
    newPage();
    blocks.forEach(function (b) {
      if (b.t === 'lr') { need(22); if (b.l) text(M, y - 13, b.l, b.ls || 14, true); if (b.r) text(M, y - 13, b.r, b.rs || 14, true, 'r', CW); y -= 22; }
      else if (b.t === 'kopf') { // Titel links, Name und Zeitraum daneben (spart Platz)
        need(30); var tws = width(b.titel, 16, true), xk = M + tws + 28, kvs = (b.kv || []).map(function (r) { return { k: r[0] + ': ', v: r[1] || '' }; }), kvw = kvs.reduce(function (a, r) { return a + width(r.k, 10, true) + width(r.v, 10) + 22; }, 0);
        text(M, y - 17, b.titel, 16, true);
        if (xk + kvw <= PW - M) { kvs.forEach(function (r) { text(xk, y - 16, r.k, 10, true); xk += width(r.k, 10, true); text(xk, y - 16, r.v, 10); xk += width(r.v, 10) + 22; }); y -= 24; }
        else { y -= 24; xk = M; kvs.forEach(function (r) { text(xk, y - 10, r.k, 10, true); xk += width(r.k, 10, true); text(xk, y - 10, r.v, 10); xk += width(r.v, 10) + 22; }); y -= 16; }
        line(M, y, PW - M, y, 0.3); y -= 8;
      }
      else if (b.t === 'h1') { need(34); text(M, y - 20, b.text, 20, true); y -= 28; line(M, y, PW - M, y, 0.3); y -= 10; }
      else if (b.t === 'h2') { need(26); y -= 6; text(M, y - 12, b.text, 12, true); y -= 20; }
      else if (b.t === 'p') { var ls = wrap(b.text, b.size || 10, CW, b.bold); ls.forEach(function (l) { need(14); text(M, y - 10, l, b.size || 10, b.bold); y -= (b.size || 10) + 4; }); y -= 3; }
      else if (b.t === 'kv') { b.rows.forEach(function (r) { need(15); text(M, y - 10, r[0], 10, true); text(M + 130, y - 10, r[1], 10, false); y -= 15; }); y -= 4; }
      else if (b.t === 'table') {
        var tot = b.cols.reduce(function (a, c) { return a + c.w; }, 0), fs = b.fs || 9, lh = fs + 3, px = b.px || 6, pad = 8, minRow = b.minRow || 0, cols = b.cols.map(function (c) { return { w: c.w / tot * CW, al: c.al || 'l' }; });
        // Zelle: Text (mit \n für eigene Zeilen) oder { l: [{ t, c }] } mit Farbe je Zeile; c = [r, g, b]
        function zeilen(c, i, bold, rc) {
          var out = [], ls = (c && typeof c === 'object') ? (c.l || [{ t: c.t, c: c.c }]) : [{ t: c }];
          ls.forEach(function (z) { String(z.t == null ? '' : z.t).split('\n').forEach(function (s0) { wrap(s0, fs, cols[i].w - 2 * px, bold).forEach(function (w0) { var col = z.c !== undefined ? z.c : (c && typeof c === 'object' && c.c !== undefined ? c.c : rc); out.push({ t: w0, c: Array.isArray(col) ? col : null }); }); /* c: 'schwarz' = nie einfärben */ }); });
          return out.length ? out : [{ t: '' }];
        }
        function hoehe(cells, bold, ex, isHead) { var n = Math.max.apply(null, cells.map(function (c, i) { return zeilen(c, i, bold).length; })), h = n * lh + pad; if (!isHead && h < minRow) h = minRow; if (ex && ex.minH && h < ex.minH) h = ex.minH; return h; }
        if (b.fit) { // alles auf eine Seite: Schrift und Abstände verkleinern, bis es passt (nicht kleiner als 5 pt)
          var platz = y - M - 20 - (b.reserve || 0) - 8;
          for (var gi = 0; gi < 40; gi++) { var sum = hoehe(b.head, true, null, true); b.rows.forEach(function (r) { sum += hoehe(r.cells || r, !!r.bold, r.cells ? r : null); }); if (sum <= platz || fs <= 5) break; fs = Math.max(5, fs - 0.25); lh = fs + 2; pad = Math.max(2, pad - 0.5); px = Math.max(3, px - 0.25); }
        }
        function row(cells, bold, shade, ex, isHead) {
          var cl = cells.map(function (c, i) { return zeilen(c, i, bold, ex && ex.c); }), h = hoehe(cells, bold, ex, isHead);
          if (!isHead && b.head && y - h < M + 20) { newPage(); row(b.head, true, true, null, true); } // Kopfzeile auf jeder neuen Seite wiederholen
          need(h); if (shade) ops.push('0.92 g ' + M + ' ' + (y - h).toFixed(1) + ' ' + CW + ' ' + h + ' re f 0 g');
          var x = M; cl.forEach(function (ls, i) { var top = y - (h - ls.length * lh) / 2; ls.forEach(function (l, k) { text(x + px, top - k * lh - fs * 0.85, l.t, fs, bold, cols[i].al, cols[i].w - 2 * px, l.c); }); x += cols[i].w; });
          if (ex && ex.img) { var xi = M; for (var q = 0; q < ex.col; q++) xi += cols[q].w; drawImg(ex.img, xi + 6, y - h + 4, cols[ex.col].w - 12, h - 8); }
          var gx = M; line(gx, y, gx, y - h, 0.5); cols.forEach(function (c) { gx += c.w; line(gx, y, gx, y - h, 0.5); }); // Raster: senkrechte Linien
          y -= h; line(M, y, PW - M, y, 0.5);
        }
        var rowsAll = b.rows.slice();
        if (b.fill && minRow) { // leere Zeilen, bis die Seite gefüllt ist (dahinter bleibt Platz für b.reserve)
          var avail = y - M - 20 - (b.reserve || 0) - 8, free = Math.floor(avail / minRow) - rowsAll.length; while (free-- > 0) rowsAll.push(b.cols.map(function () { return ''; }));
        }
        need(24); line(M, y, PW - M, y, 0.3); row(b.head, true, true, null, true);
        rowsAll.forEach(function (r) { row(r.cells || r, !!r.bold, false, r.cells ? r : null); });
        y -= 8;
      }
      else if (b.t === 'bilder') { /* Fotos, zwei nebeneinander, mit Beschriftung darunter */
        var bw = (CW - 14) / 2, bh = Math.min(bw * 0.75, 220), rowY = y;
        (b.items || []).forEach(function (it, i) {
          var c0 = i % 2; if (c0 === 0) { need(bh + 30); rowY = y; }
          var xb = M + c0 * (bw + 14), im = it.img; if (im) drawImg(im, xb, rowY - 4 - bh, bw, bh); else line(xb, rowY - 4 - bh / 2, xb + bw, rowY - 4 - bh / 2, 0.8);
          text(xb, rowY - bh - 16, String(it.cap || '').slice(0, 70), 8, false, 'l', bw);
          if (c0 === 1 || i === b.items.length - 1) y = rowY - bh - 26;
        });
      }
      else if (b.t === 'sig') { need(70); if (b.img) drawImg(b.img, M + 4, y - 40, 190, 38); y -= 36; line(M, y, M + 200, y, 0); line(PW - M - 200, y, PW - M, y, 0); text(M, y - 12, b.l || 'Unterschrift', 9, false); text(PW - M - 200, y - 12, b.r || 'Unterschrift Firma', 9, false); y -= 24; }
      else if (b.t === 'gap') { y -= b.h || 10; }
    });
    var objs = [], offs = [], out = '';
    function add(s) { objs.push(s); return objs.length; }
    add('<< /Type /Catalog /Pages 2 0 R >>'); add(''); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    var imgNo = imgs.map(function (im) { var dd = im.jpeg || im.data, s = ''; for (var q = 0; q < dd.length; q++) s += String.fromCharCode(dd[q]); return add('<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + (im.jpeg ? ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode' : ' /ColorSpace /DeviceGray /BitsPerComponent 8') + ' /Length ' + s.length + ' >>\nstream\n' + s + '\nendstream'); }); /* Fotos als JPEG, Unterschrift als Graustufen */
    var xo = imgNo.length ? ' /XObject << ' + imgNo.map(function (n, q) { return '/Im' + q + ' ' + n + ' 0 R'; }).join(' ') + ' >>' : '';
    var kids = [];
    pages.forEach(function (p, i) {
      p.push('BT /F1 8 Tf ' + (PW / 2 - 20) + ' 24 Td (Seite ' + (i + 1) + ' von ' + pages.length + ') Tj ET');
      var st = p.join('\n'), c = add('<< /Length ' + st.length + ' >>\nstream\n' + st + '\nendstream');
      kids.push(add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Contents ' + c + ' 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' + xo + ' >> >>') + ' 0 R');
    });
    objs[1] = '<< /Type /Pages /Count ' + kids.length + ' /Kids [' + kids.join(' ') + '] >>';
    out = '%PDF-1.4\n'; objs.forEach(function (o, i) { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xr = out.length; out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    offs.forEach(function (o) { out += ('0000000000' + o).slice(-10) + ' 00000 n \n'; });
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xr + '\n%%EOF';
    var u = new Uint8Array(out.length); for (var i = 0; i < out.length; i++) u[i] = out.charCodeAt(i) & 255; return u;
  }
  window.StundenPdf = { build: build };
})();
