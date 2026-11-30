/* Transport rate-card reader (B2B supplier PDF price lists).
   Works in the browser (pdf.js text items), in Node (server + tests) and from plain pasted text.
   parsePages(pages)  pages = [{ items:[{ str, x, y, w }] }]   (y grows upwards, like pdf.js user space)
   parseText(text)    plain text / pasted table
   Result: { vehicles:[name], rows:[{ label, fares:[number|null], flags:[''|'On booking'|'Per hour'] }], meta, notes, warnings } */
(function (root) {
  'use strict';
  const DEF_VEH = ['Sedan', 'Staria', 'Hi-Ace', 'Coaster', 'GMC', 'Bus'];
  const VEH_RE = /^(sedan|staria|hi-?staria|hi-?ace|hiace|coaster|gmc|bus|van|suv|car|mini-?bus|limousine|limo)$/i;
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const END_RE = /^(AL\s*-\s*SULAYM|B2B\s+TRANSPORT|All\s+Payments|IMPORTANT\s+NOTES|Publish\s+Date|Valid\s+Till|In\s+Collaboration)/i;
  const NUM = /^\d{1,3}(?:,\d{3})+$|^\d{2,5}$/;
  const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  /* ---- naming helpers (used by the server import as well) ---- */
  const vehKey = n => { const k = String(n || '').toLowerCase().replace(/[^a-z0-9]/g, ''); if (k.includes('staria')) return 'staria'; if (k.includes('hiace')) return 'hiace'; if (k.includes('coaster')) return 'coaster'; if (k === 'gmc' || k.startsWith('gmc')) return 'gmc'; if (k === 'sedan' || k === 'car') return 'sedan'; if (k === 'bus' || k === 'bigbus') return 'bus'; return k; };
  const VEH_DEF = { sedan: { cap: 4, lug: 3, desc: 'Sedan - up to 4 passengers' }, staria: { cap: 7, lug: 5, desc: 'Hyundai Staria - up to 7 passengers' }, hiace: { cap: 11, lug: 9, desc: 'Toyota Hi-Ace van - up to 11 passengers' }, coaster: { cap: 22, lug: 20, desc: 'Toyota Coaster - up to 22 passengers' }, gmc: { cap: 7, lug: 6, desc: 'GMC Yukon - up to 7 passengers' }, bus: { cap: 45, lug: 45, desc: 'Bus - up to 45 passengers' } };
  const vehDefaults = n => VEH_DEF[vehKey(n)] || { cap: 4, lug: null, desc: '' };
  const WORD = { jeddah: 'jed', makkah: 'mak', mecca: 'mak', madinah: 'med', medina: 'med', madina: 'med', medinah: 'med', airport: 'apt', hotel: 'htl', ziarah: 'ziyarat', ziyarah: 'ziyarat', ziyarat: 'ziyarat', station: 'stn' };
  const canon = s => String(s || '').toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z0-9]+/).filter(Boolean).map(w => WORD[w] || w).join('');
  const routeKey = (o, d) => canon(o) + '>' + canon(d);

  function splitRoute(label) {
    let s = clean(label), both = false, m;
    if ((m = /^(.+?)\s*-\s*(.+?)\s*\/\s*\2\s*-\s*\1$/i.exec(s))) { s = m[1] + ' - ' + m[2]; both = true; }
    else if ((m = /^(.+?\s-\s.+?)\s*\/\s*.+\s-\s.+$/.exec(s))) { s = m[1]; both = true; }
    const ziy = /ziarah|ziyarah|ziyarat|ziarat/i.test(s);
    let origin, dest;
    if ((m = /^(.+?)\s+-\s+(.+)$/.exec(s))) { origin = m[1]; dest = m[2]; }
    else if (!ziy && (m = /^(.+?)\s*\/\s*(.+)$/.exec(s))) { origin = m[1]; dest = m[2]; }
    else { origin = s; dest = ziy ? 'Ziyarat tour' : 'Service'; }
    const t = (origin + ' ' + dest).toUpperCase();
    const cat = ziy ? 'ZIYARAT' : /\bAPT\b|AIRPORT/.test(t) ? 'AIRPORT' : (/\bMAK\b|MAKKAH/.test(t) && /\bMED\b|MADINAH/.test(t)) ? 'INTERCITY' : 'OTHER';
    return { origin: clean(origin), dest: clean(dest), cat, both };
  }

  /* ---- meta + notes ---- */
  const isoDate = s => { const m = /(\d{1,2})\s*([A-Za-z]{3,9})\.?,?\s*(\d{4})/.exec(s || ''); if (!m || !MON[m[2].slice(0, 3).toLowerCase()]) return ''; return m[3] + '-' + String(MON[m[2].slice(0, 3).toLowerCase()]).padStart(2, '0') + '-' + String(+m[1]).padStart(2, '0'); };
  function readMeta(lines) {
    const t = lines.join('\n'), meta = { title: '', publish: '', validTill: '', currency: '', supplier: '', contact: '' };
    let m;
    if ((m = /B2B\s+TRANSPORT\s+RATES\s*([0-9]{3,4}\s*-?\s*[A-Z])?/i.exec(t))) meta.title = clean('B2B Transport Rates ' + (m[1] || ''));
    if ((m = /Publish\s*Date\s*:?\s*(\d{1,2}\s*[A-Za-z]{3,9}\.?,?\s*\d{4})/i.exec(t))) meta.publish = isoDate(m[1]);
    if ((m = /Valid\s*Till\s*:?\s*(\d{1,2}\s*[A-Za-z]{3,9}\.?,?\s*\d{4})/i.exec(t))) meta.validTill = isoDate(m[1]);
    if (/Saudi\s+Riyal|\bSAR\b/i.test(t)) meta.currency = 'SAR';
    if ((m = /\b(AL\s*-\s*SULAYM)\b/i.exec(t))) meta.supplier = clean(m[1]).toUpperCase();
    if ((m = /UAN\s*:?\s*([0-9 ]{8,20})/i.exec(t))) meta.contact = clean(m[1]);
    return meta;
  }
  function readNotes(lines) {
    const a = lines.findIndex(l => /^All\s+Payments/i.test(l)); if (a < 0) return [];
    const out = [];
    for (let i = a; i < lines.length; i++) { const l = lines[i]; if (/^(Publish\s+Date|Valid\s+Till|In\s+Collaboration)/i.test(l)) break; if (l.length > 12 && !/^www\.|UAN\s*:/i.test(l)) out.push(clean(l.replace(/^[•\u2022\-*]\s*/, ''))); }
    return out;
  }

  /* ---- value tokens ---- */
  const cell = tok => { if (tok === '§OB') return { amt: null, flag: 'On booking' }; if (tok === '§PH') return { amt: null, flag: 'Per hour' }; if (NUM.test(tok)) return { amt: +tok.replace(/,/g, ''), flag: '' }; return null; };
  const protect = s => String(s).replace(/On\s*Booking/gi, '§OB').replace(/Per\s*Hour/gi, '§PH');

  function finish(vehicles, rows, lines, warnings) {
    return { vehicles, rows, meta: readMeta(lines), notes: readNotes(lines), warnings };
  }

  /** plain text (pasted, or extracted line by line) */
  function parseText(text) {
    const lines = String(text || '').split(/\r?\n/).map(clean).filter(Boolean), warnings = [];
    let h = lines.findIndex(l => /Route\s+Service/i.test(l)), vehicles = DEF_VEH.slice();
    if (h >= 0) { const names = clean(lines[h].replace(/^.*?Route\s+Service/i, '')).split(' ').filter(Boolean); if (names.length) vehicles = names; } else warnings.push('Vehicle header row not found - assumed ' + DEF_VEH.join(', ') + '.');
    const region = [];
    for (let i = h + 1; i < lines.length; i++) { if (END_RE.test(lines[i])) break; region.push(lines[i]); }
    const toks = protect(region.join(' ')).split(' ').filter(Boolean), rows = []; let label = [], vals = [];
    const push = () => {
      if (label.length && vals.length) {
        const name = clean(label.join(' ')); let v = vals.slice();
        if (v.length > vehicles.length) { warnings.push('"' + name + '" has ' + v.length + ' values for ' + vehicles.length + ' vehicles - extra values ignored.'); v = v.slice(0, vehicles.length); }
        rows.push({ label: name, fares: vehicles.map((_, i) => (v[i] && v[i].amt) || null), flags: vehicles.map((_, i) => (v[i] && v[i].flag) || '') });
      }
      label = []; vals = [];
    };
    for (const t of toks) { const c = cell(t); if (c) vals.push(c); else { if (vals.length) push(); label.push(t); } }
    push();
    if (!rows.length) warnings.push('No rate rows were found.');
    return finish(vehicles, rows, lines, warnings);
  }

  /* ---- positional reader (pdf.js items) ---- */
  function rowsOf(page) {
    const items = (page.items || []).filter(i => i && String(i.str).trim()).slice().sort((a, b) => b.y - a.y || a.x - b.x), rows = [];
    for (const it of items) { const r = rows.find(r => Math.abs(r.y - it.y) <= 3); if (r) r.items.push(it); else rows.push({ y: it.y, items: [it] }); }
    rows.forEach(r => r.items.sort((a, b) => a.x - b.x));
    return rows.sort((a, b) => b.y - a.y);
  }
  const mid = it => it.x + (it.w || 0) / 2;
  function parsePages(pages) {
    const lines = [], rows = [], warnings = []; let vehicles = null, centers = null, split = 0, inTable = false;
    for (const page of pages || []) for (const row of rowsOf(page)) {
      const text = clean(row.items.map(i => i.str).join(' ')); lines.push(text);
      if (!centers) {
        const vs = row.items.filter(i => VEH_RE.test(clean(i.str)));
        if (vs.length >= 3) { vehicles = vs.map(i => clean(i.str)); centers = vs.map(mid); split = centers[0] - ((centers[1] - centers[0]) / 2); inTable = true; }
        continue;
      }
      if (!inTable) continue;
      if (END_RE.test(text)) { inTable = false; continue; }
      const left = row.items.filter(i => mid(i) < split), right = row.items.filter(i => mid(i) >= split), label = clean(left.map(i => i.str).join(' '));
      if (!label || !right.length) continue;
      const cols = vehicles.map(() => []);
      right.forEach(i => { let b = 0; centers.forEach((c, k) => { if (Math.abs(c - mid(i)) < Math.abs(centers[b] - mid(i))) b = k; }); cols[b].push(i.str); });
      const cells = cols.map(c => cell(protect(clean(c.join(' ')))));
      if (!cells.some(Boolean)) continue;
      rows.push({ label, fares: cells.map(c => (c && c.amt) || null), flags: cells.map(c => (c && c.flag) || '') });
    }
    if (!rows.length) { const t = parseText(lines.join('\n')); t.warnings.unshift('Column positions were not usable; read the PDF as plain text instead - please check the numbers.'); return t; }
    return finish(vehicles, rows, lines, warnings);
  }

  /* ---- browser: read a PDF File with pdf.js ---- */
  async function readPdf(file) {
    if (!root.pdfjsLib) throw new Error('PDF reader has not loaded. Refresh the page and try again.');
    root.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
    const doc = await root.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise, pages = [];
    for (let n = 1; n <= doc.numPages; n++) { const tc = await (await doc.getPage(n)).getTextContent(); pages.push({ items: tc.items.map(t => ({ str: t.str, x: t.transform[4], y: t.transform[5], w: t.width || 0 })) }); }
    return pages;
  }
  const parsePdfFile = async file => parsePages(await readPdf(file));

  const api = { parseText, parsePages, parsePdfFile, readPdf, splitRoute, routeKey, vehKey, vehDefaults, DEF_VEH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RateCard = api;
})(typeof window !== 'undefined' ? window : globalThis);
