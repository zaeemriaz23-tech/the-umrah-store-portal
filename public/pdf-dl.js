/* One-click PDF download for vouchers / receipts. No external libraries.
   Renders the document to a canvas, slices it into A4 pages and saves a real .pdf file.
   Falls back to the native print dialog only if rendering is impossible. */
(function () {
  'use strict';
  var W = 794, A4R = 297 / 210; // CSS px width of A4 @96dpi, aspect ratio

  function fname() {
    var t = (document.querySelector('.bar b') || {}).textContent || document.title || 'document';
    return t.replace(/[^\w .\-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/ /g, '_') + '.pdf';
  }
  function toDataUrl(src) {
    return fetch(src, { credentials: 'same-origin' }).then(function (r) { return r.blob(); }).then(function (b) {
      return new Promise(function (res) { var f = new FileReader(); f.onload = function () { res(f.result); }; f.onerror = function () { res(''); }; f.readAsDataURL(b); });
    }).catch(function () { return ''; });
  }
  function cssText() {
    var out = '';
    Array.prototype.forEach.call(document.styleSheets, function (s) {
      try { Array.prototype.forEach.call(s.cssRules, function (r) { if (r.type === 4) return; /* skip @media (print/mobile) so desktop layout is used */ out += r.cssText + '\n'; }); } catch (e) { }
    });
    // keep desktop (non-print) @media min-width rules out; fixed A4 width makes layout deterministic
    return out.replace(/@import[^;]+;/g, '');
  }
  function build() {
    var src = document.querySelector('.rv, .sheet, .hv-sheet, .receipt-sheet, .receipt-thermal, main');
    if (!src) return Promise.reject(new Error('nothing to render'));
    var isThermal = src.classList.contains('receipt-thermal');
    var width = isThermal ? 302 : W;
    var clone = src.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll('.bar,.no-print,script'), function (n) { n.remove(); });
    var imgs = Array.prototype.slice.call(clone.querySelectorAll('img'));
    return Promise.all(imgs.map(function (im) {
      var s = im.getAttribute('src') || '';
      if (!s || /^data:/.test(s)) return null;
      return toDataUrl(im.src).then(function (d) { if (d) im.setAttribute('src', d); else im.remove(); });
    })).then(function () {
      var host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-99999px;top:0;width:' + width + 'px;background:#fff';
      clone.style.width = width + 'px'; clone.style.maxWidth = 'none'; clone.style.margin = '0'; clone.style.boxShadow = 'none'; clone.style.minHeight = '0'; clone.style.height = 'auto'; clone.style.boxSizing = 'border-box';
      host.appendChild(clone); document.body.appendChild(host);
      var h = Math.ceil(Math.max(clone.scrollHeight, clone.offsetHeight)) + 4;
      var css = cssText();
      var bg = getComputedStyle(src).backgroundColor; if (!bg || /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) bg = '#ffffff';
      var xhtml = new XMLSerializer().serializeToString(clone);
      document.body.removeChild(host);
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + h + '"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="background:' + bg + ';width:' + width + 'px"><style>' + css + ' body{margin:0}</style>' + xhtml + '</div></foreignObject></svg>';
      return { svg: svg, width: width, height: h, bg: bg, thermal: isThermal };
    });
  }
  function rasterize(o) {
    return new Promise(function (res, rej) {
      var scale = Math.min(2, 8000 / o.height), img = new Image();
      img.onload = function () {
        try {
          var c = document.createElement('canvas'); c.width = Math.round(o.width * scale); c.height = Math.round(o.height * scale);
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
          c.toDataURL('image/jpeg', .5); // throws if tainted
          res({ canvas: c, o: o });
        } catch (e) { rej(e); }
      };
      img.onerror = function () { rej(new Error('render failed')); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(o.svg);
    });
  }
  function b64ToBytes(b64) { var s = atob(b64), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function makePdf(r) {
    var c = r.canvas, o = r.o, pages = [], pw, ph;
    if (o.thermal) { pw = c.width; ph = c.height; pages.push({ w: pw, h: ph, data: b64ToBytes(c.toDataURL('image/jpeg', .92).split(',')[1]) }); }
    else {
      pw = c.width; ph = Math.floor(c.width * A4R);
      var over = c.height / ph;
      if (over <= 1.12) {
        /* one page: a document that is only slightly over (or under) A4 is scaled to fit, never split into a stray 2nd page */
        var p1 = document.createElement('canvas'); p1.width = pw; p1.height = ph; var x1 = p1.getContext('2d');
        x1.fillStyle = '#fff'; x1.fillRect(0, 0, pw, ph);
        var k = over > 1 ? 1 / over : 1; x1.drawImage(c, 0, 0, c.width, c.height, 0, 0, Math.round(pw * k), Math.round(c.height * k));
        pages.push({ w: pw, h: ph, data: b64ToBytes(p1.toDataURL('image/jpeg', .92).split(',')[1]) });
      } else {
        var n = Math.max(1, Math.ceil((c.height - 24) / ph));
        for (var i = 0; i < n; i++) {
          var p = document.createElement('canvas'); p.width = pw; p.height = ph; var x = p.getContext('2d');
          x.fillStyle = '#fff'; x.fillRect(0, 0, pw, ph); x.drawImage(c, 0, i * ph, pw, ph, 0, 0, pw, ph);
          pages.push({ w: pw, h: ph, data: b64ToBytes(p.toDataURL('image/jpeg', .92).split(',')[1]) });
        }
      }
    }
    var parts = [], len = 0, offs = [];
    function add(x) { var b = typeof x === 'string' ? new TextEncoder().encode(x) : x; parts.push(b); len += b.length; }
    function obj(id, body) { offs[id] = len; add(id + ' 0 obj\n'); if (typeof body === 'string') add(body); else body(); add('\nendobj\n'); }
    var pdfW = o.thermal ? 226.77 : 595.28, pdfH = o.thermal ? Math.round(226.77 * pages[0].h / pages[0].w * 100) / 100 : 841.89;
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    var N = pages.length, kids = [];
    for (var k = 0; k < N; k++) kids.push((3 + k * 3) + ' 0 R');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + N + ' >>');
    pages.forEach(function (pg, k) {
      var pid = 3 + k * 3, cid = pid + 1, iid = pid + 2, content = 'q ' + pdfW + ' 0 0 ' + pdfH + ' 0 0 cm /Im0 Do Q';
      obj(pid, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pdfW + ' ' + pdfH + '] /Resources << /XObject << /Im0 ' + iid + ' 0 R >> >> /Contents ' + cid + ' 0 R >>');
      obj(cid, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
      obj(iid, function () { add('<< /Type /XObject /Subtype /Image /Width ' + pg.w + ' /Height ' + pg.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + pg.data.length + ' >>\nstream\n'); add(pg.data); add('\nendstream'); });
    });
    var xref = len, total = 3 + N * 3;
    add('xref\n0 ' + total + '\n0000000000 65535 f \n');
    for (var id = 1; id < total; id++) add(('0000000000' + offs[id]).slice(-10) + ' 00000 n \n');
    add('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
    return new Blob(parts, { type: 'application/pdf' });
  }
  function save(blob, name) {
    var a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 4000);
  }
  var busy = false;
  window.tusSavePdf = function (btn) {
    if (busy) return; busy = true;
    var label = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Preparing PDF…'; }
    var done = function () { busy = false; if (btn) { btn.disabled = false; btn.textContent = label; } };
    build().then(rasterize).then(makePdf).then(function (blob) { save(blob, fname()); done(); })
      .catch(function () { done(); if (window.tusPrintPdfNative) window.tusPrintPdfNative(); });
  };
})();
