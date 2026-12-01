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
  const NUM = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$|^\d{1,5}(?:\.\d{1,2})?$/;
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
  const cell = tok => { if (tok === '§OB') return { amt: null, flag: 'On booking' }; if (tok === '§PH') return { amt: null, flag: 'Per hour' }; if (tok === '§TB') return { amt: null, flag: 'TBA' }; if (tok === '§NA') return { amt: null, flag: 'N/A' }; if (NUM.test(tok)) return { amt: +tok.replace(/,/g, ''), flag: '', dec: /\./.test(tok) }; return null; };
  const protect = s => String(s).replace(/On\s*Booking/gi, '§OB').replace(/Per\s*Hour/gi, '§PH').replace(/(^|\s)TBA(?=\s|$)/gi, '$1§TB').replace(/(^|\s)N\s*\/\s*A(?=\s|$)/gi, '$1§NA');
  const NOISE_RE = /^(page\s+\d+(\s+of\s+\d+)?|\d+\s*\/\s*\d+|-\s*\d+\s*-)$/i;

  function finish(vehicles, rows, lines, warnings) {
    return { vehicles, rows, meta: readMeta(lines), notes: readNotes(lines), warnings };
  }

  const HEAD_RE = /Route\s+Service/i;
  /** plain text (pasted, or extracted line by line). Every price-like token is either placed in a row or listed in `unplaced` with a reason. */
  function parseText(text) {
    const lines = String(text || '').split(/\r?\n/).map(clean).filter(l => l && !NOISE_RE.test(l)), warnings = [], unplaced = [];
    let h = lines.findIndex(l => HEAD_RE.test(l)), vehicles = DEF_VEH.slice();
    if (h >= 0) { const names = clean(lines[h].replace(/^.*?Route\s+Service/i, '')).split(' ').filter(Boolean); if (names.length) vehicles = names; } else warnings.push('Vehicle header row not found - assumed ' + DEF_VEH.join(', ') + '.');
    const region = []; let ended = false;
    for (let i = h + 1; i < lines.length; i++) {
      if (HEAD_RE.test(lines[i])) { ended = false; continue; } // repeated header on a later page
      if (END_RE.test(lines[i])) { ended = true; continue; }
      if (!ended) region.push(lines[i]);
    }
    const toks = protect(region.join(' ')).split(' ').filter(Boolean), rows = []; let label = [], run = [], placed = 0;
    const push = () => {
      if (run.length && run[0].tok.match(/^\d$/) && run.length > vehicles.length && label.length) label.push(run.shift().tok);
      if (label.length && run.length) {
        const name = clean(label.join(' ')); let v = run.slice();
        if (v.length > vehicles.length) { v.slice(vehicles.length).forEach(c => unplaced.push({ line: name + ' ' + run.map(x => x.tok.replace('§OB', 'On Booking').replace('§PH', 'Per Hour')).join(' '), token: c.tok.replace('§OB', 'On Booking').replace('§PH', 'Per Hour'), reason: 'Extra value beyond the ' + vehicles.length + ' vehicle columns (route "' + name + '")' })); v = v.slice(0, vehicles.length); }
        placed += v.length;
        rows.push({ label: name, fares: vehicles.map((_, i) => (v[i] && v[i].c.amt) || null), flags: vehicles.map((_, i) => (v[i] && v[i].c.flag) || ''), dec: v.some(x => x.c.dec) });
      } else if (run.length) run.forEach(c => unplaced.push({ line: run.map(x => x.tok).join(' '), token: c.tok.replace('§OB', 'On Booking').replace('§PH', 'Per Hour'), reason: 'Value with no route name in front of it' }));
      else if (label.length) warnings.push('"' + clean(label.join(' ')) + '" has no values - not imported as a route.');
      label = []; run = [];
    };
    for (const t of toks) {
      const c = cell(t);
      if (c) { run.push({ tok: t, c }); }
      else {
        if (run.length && label.length && run.every(x => /^\d$/.test(x.tok))) { run.forEach(x => label.push(x.tok)); run = []; } // a digit inside a route name, e.g. "MAK 2 MED"
        if (run.length) push();
        label.push(t);
      }
    }
    push();
    const total = placed + unplaced.length;
    if (!rows.length) warnings.push('No rate rows were found.');
    if (rows.some(r => r.dec)) warnings.push('Some fares have decimals; the portal stores whole riyals, so they are rounded.');
    const res = finish(vehicles, rows, lines, warnings);
    res.type = 'transport'; res.unplaced = unplaced; res.audit = { rows: rows.length, tokens: total, captured: placed, unplaced: unplaced.length }; res.currency = res.meta.currency || '';
    return res;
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
    const lines = [], rows = [], warnings = [], unplaced = []; let vehicles = null, centers = null, split = 0, inTable = false, pending = [], placed = 0;
    const show = c => c.replace('§OB', 'On Booking').replace('§PH', 'Per Hour').replace('§TB', 'TBA').replace('§NA', 'N/A');
    for (const page of pages || []) { pending = []; for (const row of rowsOf(page)) {
      const text = clean(row.items.map(i => i.str).join(' ')); if (NOISE_RE.test(text)) continue; lines.push(text);
      const vs = row.items.filter(i => VEH_RE.test(clean(i.str)));
      if (vs.length >= 3) { // vehicle header: first one fixes the columns, later ones are repeated page headers and are skipped
        if (!centers) { vehicles = vs.map(i => clean(i.str)); centers = vs.map(mid); split = centers[0] - ((centers[1] - centers[0]) / 2); }
        inTable = true; pending = []; continue;
      }
      if (!centers || !inTable) continue;
      if (END_RE.test(text)) { inTable = false; continue; }
      const left = row.items.filter(i => mid(i) < split), right = row.items.filter(i => mid(i) >= split);
      let label = clean(left.map(i => i.str).join(' '));
      if (!right.length) { if (label) pending.push(label); continue; } // label-only line: first half of a wrapped route name
      if (pending.length) { label = clean(pending.join(' ') + ' ' + label); pending = []; }
      const cols = vehicles.map(() => []);
      right.forEach(i => { let b = 0; centers.forEach((c, k) => { if (Math.abs(c - mid(i)) < Math.abs(centers[b] - mid(i))) b = k; }); cols[b].push(i); });
      const cells = cols.map(c => { const t = clean(protect(clean(c.map(i => i.str).join(' ')))); if (!t) return null; const one = cell(t); return one || { bad: t }; });
      cells.forEach(c => { if (c && c.bad) c.bad.split(' ').forEach(tk => { const k = cell(tk); if (k || /^\d/.test(tk) || /^§/.test(tk)) unplaced.push({ line: (label ? label + ' ' : '') + text, token: show(tk), reason: 'Two values share one column cell' + (label ? ' (route "' + label + '")' : '') }); }); });
      if (!label) { cells.forEach(c => { if (c && !c.bad) unplaced.push({ line: text, token: c.flag || String(c.amt), reason: 'Value with no route name' }); }); continue; }
      const good = cells.map(c => (c && !c.bad ? c : null));
      if (!good.some(Boolean)) continue;
      placed += good.filter(Boolean).length;
      rows.push({ label, fares: good.map(c => (c && c.amt) || null), flags: good.map(c => (c && c.flag) || ''), dec: good.some(c => c && c.dec) });
    } }
    if (!rows.length) { const t = parseText(lines.join('\n')); t.warnings.unshift('Column positions were not usable; read the PDF as plain text instead - please check the numbers.'); return t; }
    // cross-check with the plain-text count: anything the plain text sees that the columns did not place is reported
    const plain = parseText(lines.join('\n')), tokens = placed + unplaced.length;
    if (plain.audit.tokens > tokens) unplaced.push({ line: '(plain text)', token: String(plain.audit.tokens - tokens) + ' value(s)', reason: 'The plain text contains ' + (plain.audit.tokens - tokens) + ' more price value(s) than the column reader placed' });
    if (rows.some(r => r.dec)) warnings.push('Some fares have decimals; the portal stores whole riyals, so they are rounded.');
    const res = finish(vehicles, rows, lines, warnings);
    res.type = 'transport'; res.unplaced = unplaced; res.audit = { rows: rows.length, tokens: Math.max(tokens, plain.audit.tokens), captured: placed, unplaced: unplaced.length }; res.currency = res.meta.currency || ''; res.plainText = lines.join('\n');
    return res;
  }

  /* ================= v3.28: document type, currency, hotel / visa readers, one entry point ================= */
  const VEH_WORDS = /\b(sedan|staria|hi-?ace|hiace|coaster|gmc|bus|suv)\b/gi;
  function detectType(text) {
    const t = String(text || ''), n = re => (t.match(re) || []).length;
    const vehicles = new Set((t.match(VEH_WORDS) || []).map(x => vehKey(x))).size;
    const sc = {
      transport: (vehicles >= 3 ? 6 : vehicles * 1.5) + (/Route\s+Service/i.test(t) ? 3 : 0) + n(/\b(JED|MED|MAK)\s*(APT|HTL)\b|\btransfer\b|\btransport\b/gi) * .7,
      hotel: Math.min(10, n(/\bhotels?\b/gi)) * .5 + (/\b(sharing|dbl|tpl|quad|quint|room\s*rate|per\s*night|check-?\s*(in|out))\b/i.test(t) ? 4 : 0) + n(/\b\d{2,4}(\s*-\s*\d{2,4})?\s*(mtr|metres?|meters?)\b|shuttle\s+service|haram|masjid/gi) * .5 + (/\bTILL\b[\s\S]*\bTILL\b/i.test(t) ? 1.5 : 0),
      visa: n(/\bvisa\b/gi) * 1.2 + n(/\bpax\b/gi) * .6,
      ziyarat: n(/\b(ziyarat|ziarat|ziarah|ziyarah)\b/gi) * 1.5,
      package: n(/\bpackage\b/gi) * 1.2 + n(/\b(inclusive|per\s*person|ppn?)\b/gi) * .5
    };
    if (vehicles >= 3) sc.ziyarat = Math.min(sc.ziyarat, 1); // a transport card contains ziyarat ROWS: ziyarat wins only without vehicle columns
    if (sc.hotel >= 5) sc.visa = Math.min(sc.visa, sc.hotel - 1); // a hotel sheet often prints the visa rate in its header
    const best = Object.keys(sc).sort((x, y) => sc[y] - sc[x])[0], type = sc[best] >= 3 ? best : 'unknown';
    return { type: type === 'package' ? 'package' : type, scores: sc };
  }
  function detectCurrency(text) {
    const t = String(text || ''), c = { SAR: (t.match(/\bSAR\b|Saudi\s+Riyals?|\u0631\.?\u0633/gi) || []).length, USD: (t.match(/\bUSD\b|US\s*\$|US\s+Dollars?|\$\s*\d/gi) || []).length, PKR: (t.match(/\bPKR\b|\bRs\.?\s*\d|Pakistani?\s+Rupees?/gi) || []).length };
    const best = Object.keys(c).sort((a, b) => c[b] - c[a])[0]; return c[best] ? best : '';
  }
  const ISO_OF = (d, mo, y) => y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const mon3 = s => MON[String(s || '').slice(0, 3).toLowerCase()] || 0;
  const normName = s => String(s || '').toLowerCase().replace(/\bhotel\b/g, '').replace(/[^a-z0-9]/g, '');

  /** season headers like "CHECKOUT TILL 30 NOV", "30 NOV TILL 20 DEC" -> dated periods; the year rolls over automatically (20 DEC TILL 06 FEB -> next year) */
  function resolveSeasons(headText, baseISO) {
    const raw = []; const re = /(?:CHECK\s*-?\s*OUT|(\d{1,2})\s+([A-Za-z]{3,9}))\s+TILL\s+(\d{1,2})\s+([A-Za-z]{3,9})/gi; let m;
    while ((m = re.exec(headText))) if (mon3(m[4]) && (!m[2] || mon3(m[2]))) raw.push({ first: !m[1], sd: +m[1], sm: mon3(m[2]), ed: +m[3], em: mon3(m[4]), label: clean(m[0]) });
    let y = baseISO ? +baseISO.slice(0, 4) : new Date().getFullYear(), prev = baseISO ? [+baseISO.slice(5, 7), +baseISO.slice(8, 10)] : [1, 1];
    const lt = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
    return raw.map(r => {
      let start = '';
      if (r.first) start = baseISO || '';
      else { if (lt([r.sm, r.sd], prev)) y++; start = ISO_OF(r.sd, r.sm, y); prev = [r.sm, r.sd]; }
      if (lt([r.em, r.ed], prev)) y++; const end = ISO_OF(r.ed, r.em, y); prev = [r.em, r.ed];
      return { label: r.label.replace(/\s+/g, ' ').replace(/checkout/i, 'Checkout'), start, end };
    });
  }

  /** Hotel season grid (Meezab-style: HOTEL | LOCATION | DISTANCE | per season [SHARING | DBL-TPL-QD ROOM RATE]). Anything not recognised is listed, never guessed. */
  function parseHotelText(text) {
    const lines = String(text || '').split(/\r?\n/).map(clean).filter(l => l && !NOISE_RE.test(l)), warnings = [], unplaced = [], side = [];
    const full = lines.join('\n'), res = { type: 'hotel', hotels: [], seasons: [], visa: [], extras: [], warnings, unplaced, notes: [], meta: {}, currency: detectCurrency(full) };
    const cm = /(MAKKAH|MECCA|MADINAH|MADINA|MEDINAH|MEDINA)\s+HOTELS?/i.exec(full); const city = cm ? (/^MAD|^MED/i.test(cm[1]) ? 'MADINAH' : 'MAKKAH') : '';
    const vf = /VOUCHERS?\s+FROM\s+(\d{1,2}\s*[A-Za-z]{3,9}\.?,?\s*\d{4})/i.exec(full), pd = /PUBLISHED\s+DATE\s*:?\s*(\d{1,2}\s*[A-Za-z]{3,9}\.?,?\s*\d{4})/i.exec(full), sup = /\b(MEEZAB\s+GROUP)\b/i.exec(full);
    res.meta = { title: cm ? clean(cm[0]).replace(/^./, c => c.toUpperCase()).toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()) + ' rates list' : 'Hotel rates', supplier: sup ? sup[1].toUpperCase() : '', publish: pd ? isoDate(pd[1]) : '', vouchersFrom: vf ? isoDate(vf[1]) : '', validTill: '', currency: res.currency };
    const hRow = lines.findIndex(l => /\bROOM\s+RATE\b/i.test(l) || /\bSHARING\b/i.test(l)), sRows = lines.findIndex(l => /\bTILL\b/i.test(l)), endRow = lines.findIndex((l, i) => i > Math.max(hRow, 0) && /^INSTRUCTIONS/i.test(l));
    if (hRow < 0 || sRows < 0 || !city) { warnings.push('Hotel table layout was not recognised - use "Read with AI".'); res.audit = { rows: 0, tokens: 0, captured: 0, unplaced: 0 }; return res; }
    const headEnd = Math.max(hRow, ...lines.map((l, i) => (/\bTILL\b|\bROOM\s+RATE\b|\bSHARING\b|DBL-?TPL/i.test(l) && i < hRow + 4 ? i : -1)));
    res.seasons = resolveSeasons(lines.slice(0, headEnd + 1).join(' '), res.meta.vouchersFrom || res.meta.publish);
    const S = res.seasons.length; if (!S) { warnings.push('Season columns were not recognised - use "Read with AI".'); res.audit = { rows: 0, tokens: 0, captured: 0, unplaced: 0 }; return res; }
    res.meta.validTill = res.seasons[S - 1].end;
    /* header side rates (visa, ziyarat, private transport): captured as information, never silently dropped */
    const head = lines.slice(0, sRows).join(' '), used = []; let tokens = 0, captured = 0;
    const take = (re, fn) => { let m; const g = new RegExp(re.source, 'gi'); while ((m = g.exec(head))) { tokens++; captured++; used.push(m[0]); fn(m); } };
    take(/VISA\s+RATE\s+(\d{1,3})\s+TO\s+(\d{1,3})\s+PAX\s+GROUP\s+(\d[\d,]*)\s*SAR/, m => res.visa.push({ type: 'Umrah visa (round trip by bus)', min: +m[1] || 1, max: +m[2], amt: +m[3].replace(/,/g, ''), label: 'Visa rate ' + m[1] + ' to ' + m[2] + ' pax group', active: true }));
    take(/ONLY\s+VISA\s+(\d[\d,]*)\s*SAR/, m => side.push({ kind: 'visa', label: 'Only visa', amt: +m[1].replace(/,/g, '') }));
    take(/PARTIAL\s+VISA\s+(\d[\d,]*)\s*SAR/, m => side.push({ kind: 'visa', label: 'Partial visa', amt: +m[1].replace(/,/g, '') }));
    take(/(\d[\d,]*)\s*SAR\s+(\d{1,2})\s*PAX/, m => side.push({ kind: 'transport', label: 'Private transport (as printed in the header) - ' + m[2] + ' pax', amt: +m[1].replace(/,/g, '') }));
    take(/(\d[\d,]*)\s*SAR\s+INFANT/, m => side.push({ kind: 'transport', label: 'Infant (as printed in the header)', amt: +m[1].replace(/,/g, '') }));
    take(/(\d[\d,]*)\s*SAR\s+(MAKKAH|MADINAH|MADINA)\s+ZI[A-Z]+/, m => side.push({ kind: 'ziyarat', label: m[2][0] + m[2].slice(1).toLowerCase() + ' ziyarat', amt: +m[1].replace(/,/g, '') }));
    (head.match(/\d[\d,]*\s*SAR/gi) || []).forEach(x => { if (!used.some(u => u.includes(x))) { tokens++; unplaced.push({ line: head.slice(0, 160), token: x, reason: 'Amount in the sheet header that matches no known visa / transport / ziyarat pattern' }); } });
    res.extras = side;
    /* table rows */
    const body = lines.slice(hRow + 1, endRow < 0 ? lines.length : endRow), CELL = t => t === '§NA' || /^§Q\d{2,5}$/.test(t) || NUM.test(t);
    const marked = []; let pending = '';
    const rowsRaw = [];
    body.forEach(l => {
      const toks = protect(l.replace(/Quint\s*(\d{2,5})/gi, '§Q$1')).replace(/[\u2605\u2606*]/g, ' ').split(' ').filter(Boolean); let k = toks.length; while (k > 0 && CELL(toks[k - 1])) k--;
      const cells = toks.slice(k), left = toks.slice(0, k).join(' ');
      if (!cells.length) { if (left && !/^[\u2605\s]+$/.test(left)) pending = clean(pending + ' ' + left); return; }
      rowsRaw.push({ line: (pending ? pending + ' ' : '') + l, left: clean((pending ? pending + ' ' : '') + left), cells }); pending = '';
    });
    if (pending) warnings.push('Text after the last hotel row was ignored: "' + pending.slice(0, 80) + '"');
    const knownLoc = new Set(['UMM AL-MOUMIN STREET KUDAI / AZIZIA', 'UMM AL-MOUMIN STREET', 'IBRAHIM KHALIL ROAD', 'AJYAD STREET', 'MISFALAH KUBRI', 'AL TAYSIR STREET', 'AL HAJLAH ROAD', 'AL HIJRAH ROAD', 'AL HAJJ ROAD', 'AZIZIA MAKKAH', 'AL AZIZIA', 'KUDAI', 'AL MANSOOR ROAD', 'AL SHOUQIYAH', 'KING FAHAD ROAD', 'AL MARKAZIYA', 'AL MARKAZIAH', 'AL AWALI', 'QIBLATAIN ROAD', 'SALAH AL DIN ROAD', 'ABU BAKR AL SIDDIQ ROAD']); // streets printed in Meezab / supplier hotel sheets: split hotel name from street without guessing
    knownLoc.forEach(L => L);
    rowsRaw.forEach(r => { const m = /^(.*?)\s+RATE\s+CHANGED\s+(.*?)\s*(SHUTTLE\s+SERVICE|\d{2,4}(?:\s*-\s*\d{2,4})?\s*(?:MTR|METERS?|METRES?|M))$/i.exec(r.left); if (m) knownLoc.add(m[2].toUpperCase()); });
    rowsRaw.forEach(r => {
      tokens += r.cells.length;
      if (r.cells.length !== 2 * S) { r.cells.forEach(c => unplaced.push({ line: r.line, token: c.replace(/^§Q/, 'Quint ').replace('§NA', 'N/A'), reason: 'Row has ' + r.cells.length + ' value cells but the sheet has ' + 2 * S + ' columns (' + S + ' seasons x 2)' })); return; }
      const dm = /\s*(SHUTTLE\s+SERVICE|\d{2,4}(?:\s*-\s*\d{2,4})?\s*(?:MTR|METERS?|METRES?|M))$/i.exec(r.left); let name, loc = '', check = false, dist = '', rest = r.left;
      if (dm) { dist = clean(dm[1]).toUpperCase(); rest = clean(r.left.slice(0, dm.index)); }
      let mk = /^(.*?)\s+RATE\s+CHANGED\s*(.*)$/i.exec(rest);
      if (mk) { name = clean(mk[1]); loc = clean(mk[2]); }
      else { const kl = [...knownLoc].sort((a, b) => b.length - a.length).find(L => rest.toUpperCase().endsWith(' ' + L)); if (kl) { name = clean(rest.slice(0, rest.length - kl.length)); loc = rest.slice(rest.length - kl.length); } else { name = rest; check = true; } }
      if (!name) { r.cells.forEach(c => unplaced.push({ line: r.line, token: c, reason: 'Row has no hotel name' })); return; }
      const rooms = [], add = (rn, occ, amt, si) => { let rm = rooms.find(x => x.name === rn); if (!rm) rooms.push(rm = { name: rn, occ, rates: [] }); rm.rates.push({ label: res.seasons[si].label, start: res.seasons[si].start, end: res.seasons[si].end, amt }); };
      res.seasons.forEach((se, i) => {
        const a = r.cells[2 * i], b = r.cells[2 * i + 1];
        if (/^§Q/.test(a)) add('Quint room', 'QUINT', +a.slice(2), i); else if (a !== '§NA') add('Sharing (per bed)', 'SHARING', +a.replace(/,/g, ''), i);
        if (b !== '§NA' && !/^§Q/.test(b)) add('Double / Triple / Quad room', 'QUAD', +b.replace(/,/g, ''), i); else if (/^§Q/.test(b)) unplaced.push({ line: r.line, token: b, reason: 'Quint value in the room-rate column' });
      });
      captured += r.cells.length; // every cell is either an amount in a rate row or an "N/A" (not offered)
      res.hotels.push({ name, city, area: loc, dist, stars: 0, rooms, check: check ? 'name' : '' });
      if (check) warnings.push('"' + name + '": hotel name and street could not be separated - check the name before importing.');
    });
    res.audit = { rows: res.hotels.length, tokens, captured, unplaced: unplaced.length };
    return res;
  }

  /** Visa sheet: only unambiguous "<min> TO/- <max> PAX ... <amount>" lines; everything else with an amount is reported, not guessed. */
  function parseVisaText(text) {
    const lines = String(text || '').split(/\r?\n/).map(clean).filter(l => l && !NOISE_RE.test(l)), unplaced = [], tiers = [], warnings = []; let tokens = 0, captured = 0;
    lines.forEach(l => {
      const m = /^(.*?)(\d{1,3})\s*(?:TO|-|\u2013)\s*(\d{1,3}|ABOVE|\+)\s*PAX\b\s*(.*?)(\d[\d,]*(?:\.\d+)?)\s*(?:SAR)?\s*$/i.exec(l), m2 = /^(.*?)(\d{1,3})\s*(?:\+|PAX\s*(?:AND\s+)?ABOVE)\s*(.*?)(\d[\d,]*)\s*(?:SAR)?\s*$/i.exec(l);
      if (m) { tokens++; captured++; tiers.push({ type: clean((m[1] + ' ' + m[4]).replace(/\bVISA\s+RATE\b/i, 'Umrah visa')) || 'Umrah visa', min: +m[2], max: /^\d/.test(m[3]) ? +m[3] : null, amt: +m[5].replace(/,/g, ''), label: '', active: true }); }
      else if (/\b\d[\d,]{1,5}\s*SAR\b/i.test(l)) { (l.match(/\b\d[\d,]{1,5}\s*SAR\b/gi) || []).forEach(x => { tokens++; unplaced.push({ line: l, token: x, reason: 'Visa line that does not follow a "<min> TO <max> PAX <amount>" pattern' }); }); }
    });
    if (!tiers.length) warnings.push('No visa tiers were recognised - use "Read with AI".');
    return { type: 'visa', visa: tiers, hotels: [], rows: [], warnings, unplaced, notes: [], meta: { title: 'Visa rates', currency: detectCurrency(lines.join('\n')) }, currency: detectCurrency(lines.join('\n')), audit: { rows: tiers.length, tokens, captured, unplaced: unplaced.length } };
  }

  /** One entry point. input = { text?, pages?, kind? }  kind forces the type (user override). Always returns { type, detected, scores, ... , unplaced, audit }. */
  function parseAny(input, kind) {
    input = typeof input === 'string' ? { text: input } : (input || {});
    const text = input.text != null ? String(input.text) : (input.pages || []).map(p => rowsOf(p).map(r => clean(r.items.map(i => i.str).join(' '))).join('\n')).join('\n');
    const d = detectType(text), type = kind && kind !== 'auto' ? kind : d.type; let r;
    if (type === 'transport' || type === 'ziyarat') {
      r = input.pages && input.pages.length ? parsePages(input.pages) : parseText(text);
      if (type === 'ziyarat') { r.type = 'ziyarat'; r.rows.forEach(x => { if (!/ziy|ziar/i.test(x.label)) x.label += ' ZIYARAT'; }); }
      if (!r.vehicles || (r.vehicles.length && !(r.rows || []).length)) r.warnings.push('No transport rows recognised.');
    } else if (type === 'hotel') r = parseHotelText(text);
    else if (type === 'visa') r = parseVisaText(text);
    else r = { type, hotels: [], rows: [], visa: [], warnings: ['This document type is not read by the built-in rules - use "Read with AI".'], unplaced: [], notes: [], meta: { title: '' }, currency: detectCurrency(text), audit: { rows: 0, tokens: 0, captured: 0, unplaced: 0 } };
    r.detected = d.type; r.scores = d.scores; r.type = r.type || type; r.plainText = text; if (!r.currency) r.currency = detectCurrency(text);
    r.needsAI = !(r.audit && r.audit.rows) || (r.audit.unplaced > 0 && r.audit.rows < 3) || d.type === 'unknown';
    return r;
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

  const api = { parseText, parsePages, parsePdfFile, readPdf, splitRoute, routeKey, vehKey, vehDefaults, DEF_VEH, detectType, detectCurrency, parseHotelText, parseVisaText, parseAny, resolveSeasons, normName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RateCard = api;
})(typeof window !== 'undefined' ? window : globalThis);
