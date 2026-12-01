'use strict';
/* Rate Card Auto-Reader v3.28: detection, transport (real PDF + text), hotel season grids (Meezab Makkah + Madinah), visa, ziyarat, zero-miss audit,
   AI validation (mocked), currency, re-import, undo, permissions and module gating, saveHotel extras.  Run: node scripts/ratecard-universal-test.js */
const { spawn } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path');
const RC = require('../public/ratecard.js'), AI = require('../lib/ratecard-ai.js');
const FX = f => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
let pass = 0, failN = 0; const ok = (c, m) => { c ? pass++ : failN++; console.log(c ? '  PASS' : '  FAIL', m); };
const sum = (rows, k) => rows.reduce((a, r) => a + r[k].filter(Boolean).length, 0);

async function pdfPages() {
  const lib = require('../public/vendor/pdf.min.js'); lib.GlobalWorkerOptions.workerSrc = path.join(__dirname, '../public/vendor/pdf.worker.min.js');
  const doc = await lib.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures/transport-al-sulaym.pdf'))), disableWorker: true }).promise, pages = [];
  for (let n = 1; n <= doc.numPages; n++) { const tc = await (await doc.getPage(n)).getTextContent(); pages.push({ items: tc.items.map(t => ({ str: t.str, x: t.transform[4], y: t.transform[5], w: t.width || 0 })) }); }
  return pages;
}

async function pure() {
  console.log('Transport sample (real PDF, positional reader + plain text)');
  const pages = await pdfPages(), P = RC.parsePages(pages), T = RC.parseText(FX('transport-al-sulaym.txt'));
  for (const [n, r] of [['pdf.js items', P], ['plain text', T]]) {
    ok(r.rows.length === 16 && r.vehicles.join() === 'Sedan,Staria,Hi-Ace,Coaster,GMC,Bus', n + ': 16 routes, 6 vehicles');
    ok(sum(r.rows, 'fares') === 62 && sum(r.rows, 'flags') === 16, n + ': 62 numeric fares, 16 flag cells');
    ok(r.audit.tokens === 78 && r.audit.captured === 78 && r.audit.unplaced === 0 && r.unplaced.length === 0, n + ': 78 price tokens, all placed, 0 unplaced');
    ok(r.notes.length === 12 && r.meta.publish === '2026-11-28' && r.meta.validTill === '2026-12-20' && r.meta.currency === 'SAR' && r.meta.title === 'B2B Transport Rates 1448-H' && r.meta.supplier === 'AL - SULAYM', n + ': 12 notes, dates, SAR, title, supplier');
  }
  ok(T.rows.find(r => r.label === 'MAK - MED VIA BADAR').fares.join() === '520,550,660,990,,' && T.rows.find(r => r.label === 'MAK HTL - MAK TRAIN STATION').flags[3] === 'On booking', 'merged three-routes-on-one-line split correctly; blank GMC/Bus legitimate');
  const a = RC.parseAny({ pages }); ok(a.type === 'transport' && a.detected === 'transport' && !a.needsAI, 'parseAny: PDF detected as transport, no AI needed');

  console.log('Missed / extra values (zero-miss audit)');
  const xr = RC.parseText(FX('transport-al-sulaym.txt').replace('JED APT - MAK HTL 220 240 299 490 370 900', 'JED APT - MAK HTL 220 240 299 490 370 900 777 5'));
  ok(xr.unplaced.length === 2 && xr.unplaced.map(u => u.token).join() === '777,5' && xr.audit.tokens === 80 && xr.audit.captured === 78, 'text: extra values "777 5" are listed as unplaced (not dropped)');
  const sd = RC.parseText(FX('transport-al-sulaym.txt').replace('JED APT - MAK HTL 220 240 299 490 370 900', 'JED APT - MAK HTL 220 240 299 490 370 5'));
  ok(sd.rows[0].fares[5] === 5 && sd.audit.unplaced === 0, 'single-digit value is read as a fare');
  const dc = RC.parseText(FX('transport-al-sulaym.txt').replace('JED APT - MAK HTL 220 240 299 490 370 900', 'JED APT - MAK HTL 220.50 240 299 490 370 1,900'));
  ok(dc.rows[0].fares[0] === 220.5 && dc.rows[0].fares[5] === 1900 && dc.warnings.some(w => /decimals/.test(w)), 'decimals and thousands separators are read; decimals flagged for rounding');
  const tb = RC.parseText(FX('transport-al-sulaym.txt').replace('JED APT - MAK HTL 220 240 299 490 370 900', 'JED APT - MAK HTL 220 TBA 299 N/A 370 900'));
  ok(tb.rows[0].flags[1] === 'TBA' && tb.rows[0].flags[3] === 'N/A' && tb.audit.unplaced === 0, 'TBA and N/A cells occupy a column');
  // positional: delete the GMC item of row 1 -> 900 must stay in the Bus column; two values in one column -> reported
  const p2 = JSON.parse(JSON.stringify(pages)), yTop = Math.max(...p2[0].items.filter(z => z.str === '220').map(z => z.y)), gmc = p2[0].items.find(i => i.str === '370' && Math.abs(i.y - yTop) < 3 && i.x > 400 && i.x < 520); // GMC value of the first route
  const rm = RC.parsePages([{ items: p2[0].items.filter(i => i !== gmc) }]);
  ok(rm.rows[0].fares.join() === '220,240,299,490,,900', 'positional: a blank cell does not shift the other values');
  const p3 = JSON.parse(JSON.stringify(pages)), bus = p3[0].items.find(i => i.str === '900'); p3[0].items.push({ ...bus, str: '777', x: bus.x + 2, y: bus.y });
  const col = RC.parsePages(p3); ok(col.unplaced.some(u => /share one column/.test(u.reason)) && col.audit.unplaced >= 1, 'positional: two values in one cell are listed as unplaced');
  console.log('Repeated page header');
  const second = JSON.parse(JSON.stringify(pages[0])); second.items.forEach(i => { i.y -= 0; });
  const rp = RC.parsePages([pages[0], second]);
  ok(rp.rows.length === 32 && !rp.rows.some(r => /route\s*service|sedan|staria/i.test(r.label)) && rp.audit.unplaced === 0, 'positional: repeated header on page 2 creates no phantom route');
  const tx = FX('transport-al-sulaym.txt').split('\n'), hdr = tx[2];
  const rt = RC.parseText([...tx.slice(0, 10), 'Page 1 of 2', 'AL - SULAYM', hdr, ...tx.slice(10, 17)].join('\n'));
  ok(rt.rows.length === 16 && !rt.rows.some(r => /route|sedan/i.test(r.label)) && rt.audit.unplaced === 0, 'text: repeated header and page-number line create no phantom route');

  console.log('Document type detection');
  ok(RC.detectType(FX('transport-al-sulaym.txt')).type === 'transport', 'transport card with ziyarat rows is transport (not ziyarat)');
  ok(RC.detectType(FX('meezab-makkah.txt')).type === 'hotel' && RC.detectType(FX('meezab-madinah.txt')).type === 'hotel', 'hotel sheet with a visa header is hotel');
  ok(RC.detectType('UMRAH VISA RATES\n01 TO 10 PAX 550 SAR\n11 TO 47 PAX 520 SAR\nVisa per person').type === 'visa', 'visa list detected');
  ok(RC.detectType('ZIARAH MAKKAH 150 SAR\nZIARAH MADINAH 120 SAR\nZiyarat tour per person').type === 'ziyarat', 'ziyarat-only list is ziyarat');
  ok(RC.detectType('hello world').type === 'unknown', 'unrelated text is unknown');

  console.log('Hotel reader: Meezab Makkah + Madinah sheets (transcribed from the supplied images)');
  const mk = RC.parseAny(FX('meezab-makkah.txt')), md = RC.parseAny(FX('meezab-madinah.txt'));
  ok(mk.type === 'hotel' && mk.hotels.length === 21 && mk.audit.tokens === 136 && mk.audit.captured === 136 && mk.audit.unplaced === 0 && !mk.needsAI, 'Makkah: 21 hotels, 136 cells (126 table + 10 header prices) captured, 0 unplaced');
  ok(md.type === 'hotel' && md.hotels.length === 14 && md.audit.tokens === 94 && md.audit.captured === 94 && md.audit.unplaced === 0, 'Madinah: 14 hotels, 94 cells captured, 0 unplaced');
  ok(mk.seasons.map(s => s.start + '>' + s.end).join() === '2026-11-18>2026-11-30,2026-11-30>2026-12-20,2026-12-20>2027-02-06', 'three date-varying seasons, year rolls over (20 Dec - 06 Feb = 2027)');
  const ar = mk.hotels[0], rr = (h, room) => h.rooms.find(r => r.name === room).rates.map(x => x.amt).join();
  ok(ar.name === 'ARAFAT ZAHBI / FAKHIR AL AZIZIA' && ar.area === 'UMM AL-MOUMIN STREET KUDAI / AZIZIA' && ar.dist === 'SHUTTLE SERVICE' && rr(ar, 'Sharing (per bed)') === '16,15,19' && rr(ar, 'Double / Triple / Quad room') === '96,90,114', 'Arafat Zahbi: name, street, distance, sharing and room rate per season');
  const daif = mk.hotels.find(h => h.name === 'DAIF AJYAD'); ok(rr(daif, 'Quint room') === '360,360,420' && rr(daif, 'Double / Triple / Quad room') === '320,320,370' && !daif.rooms.some(r => r.occ === 'SHARING'), 'Quint prefix becomes a Quint room rate; no sharing rate');
  const kis = mk.hotels.find(h => /KISWAH/.test(h.name)); ok(!kis.rooms.some(r => r.occ === 'SHARING') && rr(kis, 'Double / Triple / Quad room') === '125,125,170', 'N/A sharing cells create no rate');
  const mt = md.hotels.find(h => h.name === 'TAIF NEBRAS'); ok(mt.city === 'MADINAH' && rr(mt, 'Quint room') === '390,385,570' && rr(mt, 'Double / Triple / Quad room') === '370,360,520' && mt.area === 'BEHIND MASJID - E-GHAMAMA SIDE', 'Madinah Taif Nebras: Quint + room, 3 seasons');
  ok(mk.hotels.filter(h => h.check).length === 0 && md.hotels.filter(h => h.check).length === 0, 'known Makkah/Madinah streets are split from hotel names automatically (0 left to check)');
  const unkSt = RC.parseHotelText('MAKKAH HOTELS 30 NOV TILL 20 DEC\nSHARING DBL-TPL-QD ROOM RATE\nNEW STAR HOTEL SOME UNKNOWN LANE 300 MTR 20 100\nINSTRUCTIONS');
  ok(unkSt.hotels.length === 1 && unkSt.hotels[0].check === 'name', 'a row whose name/street boundary cannot be proven is still flagged for checking, not guessed');
  ok(mk.visa.length === 1 && mk.visa[0].amt === 550 && mk.visa[0].min === 1 && mk.visa[0].max === 47 && mk.extras.some(e => e.label === 'Only visa' && e.amt === 600), 'header visa rate 550 (1-47 pax) and side prices captured as information');
  const bad = RC.parseAny(FX('meezab-makkah.txt').replace('SNOOD MOWTAN RATE CHANGED IBRAHIM KHALIL ROAD SHUTTLE SERVICE 19 95 17 85 27 125', 'SNOOD MOWTAN RATE CHANGED IBRAHIM KHALIL ROAD SHUTTLE SERVICE 19 95 17 85 27'));
  ok(bad.unplaced.length === 5 && bad.hotels.length === 20 && bad.audit.unplaced === 5, 'hotel: a row with a missing cell is not guessed - its 5 values are listed as unplaced');
  const unk = RC.parseAny('Some random hotel list\nRoom 100\nRoom 200\nhotel hotel room per night'); ok(unk.audit.rows === 0 && unk.needsAI, 'unknown hotel layout routes to the AI fallback');

  console.log('Visa and ziyarat');
  const vs = RC.parseAny('UMRAH VISA RATE\nUmrah visa 01 TO 10 PAX 550 SAR\nUmrah visa 11 TO 47 PAX 520 SAR\nVisa per person pax group');
  ok(vs.type === 'visa' && vs.visa.length === 2 && vs.visa[1].min === 11 && vs.visa[1].max === 47 && vs.visa[1].amt === 520 && vs.audit.unplaced === 0, 'visa lines map to tiers (synthetic sample - the pattern is the real Meezab header)');
  const vu = RC.parseAny('UMRAH VISA RATE\nUmrah visa 01 TO 10 PAX 550 SAR\nExtra service charge 99 SAR\nvisa pax'); ok(vu.unplaced.length === 1 && vu.unplaced[0].token === '99 SAR', 'visa: an amount outside any tier pattern is unplaced');
  const zi = RC.parseAny('Route Service Sedan Staria Hi-Ace\nMAK ZIARAH 150 180 220\nMED ZIARAH 120 150 190', 'ziyarat'); ok(zi.type === 'ziyarat' && zi.rows.length === 2 && zi.audit.unplaced === 0, 'ziyarat list reads with the transport fare structure (synthetic sample)');

  console.log('AI fallback validation (mocked model)');
  const body = { choices: [{ message: { content: '```json\n' + JSON.stringify({ type: 'hotel', currency: 'SAR', meta: { title: 'T' }, hotels: [{ name: 'Good Hotel', city: 'MAKKAH', rooms: [{ name: 'Quad', occ: 'QUAD', rates: [{ label: 'Ramadan', start: '2027-02-18', end: '2027-03-19', amt: 900, plan: 'BB', extraBed: 100, minStay: 3 }, { label: 'bad price', start: '2027-01-01', end: '2027-01-05', amt: 'abc' }, { label: 'reversed', start: '2027-02-10', end: '2027-02-01', amt: 400 }, { label: 'neg', amt: -5 }] }] }, { name: 'Nowhere', city: 'JEDDAH', rooms: [] }] }) + '\n```' } }] };
  AI.setRequest(async () => body); AI.setRequest(async () => body);
  const imgs = [{ data: 'data:image/jpeg;base64,' + Buffer.from('x'.repeat(50)).toString('base64') }];
  const v = await AI.extract({ kind: 'hotel', text: '', images: imgs });
  ok(v.hotels.length === 1 && v.hotels[0].rooms[0].rates.length === 1 && v.hotels[0].rooms[0].rates[0].plan === 'BB' && v.hotels[0].rooms[0].rates[0].extraBed === 100, 'image path: strict JSON (code fences stripped) parsed; the valid row is kept with meal plan / extra bed / min stay');
  ok(v.errors.length >= 4 && v.errors.some(e => /not a valid amount/.test(e)) && v.errors.some(e => /ends before/.test(e)) && v.errors.some(e => /city must be/.test(e)), 'image path: malformed rows rejected and listed in errors (bad amount, reversed dates, negative, bad city)');
  const inv = AI.validate({ type: 'visa', visa: [{ type: 'Umrah visa', min: 1, max: 10, amt: 777 }, { type: 'Umrah visa', min: 11, max: 47, amt: 520 }] }, 'visa 1-10 pax 550 / 11-47 pax 520 SAR');
  ok(inv.visa.length === 1 && inv.visa[0].amt === 520 && inv.errors.some(e => /does not appear in the source text/.test(e)), 'text path: an invented amount (not printed in the source) is rejected');
  let thrown = ''; try { AI.setRequest(async () => ({ choices: [{ message: { content: 'sorry I cannot' } }] })); await AI.extract({ kind: 'hotel', text: 'x' }); } catch (e) { thrown = e.message; } ok(/JSON/.test(thrown), 'non-JSON answer is refused');
  thrown = ''; try { await AI.extract({ kind: 'hotel', images: [{ data: 'data:image/gif;base64,AAAA' }] }); } catch (e) { thrown = e.message; } ok(/JPEG, PNG or WebP/.test(thrown), 'only JPEG / PNG / WebP images accepted');
  thrown = ''; try { await AI.extract({ kind: 'hotel', images: new Array(5).fill(imgs[0]) }); } catch (e) { thrown = e.message; } ok(/at most 4/.test(thrown), 'at most 4 images');
  AI.setRequest(null);
  return { mk, md, P, T, vs };
}

async function server(fx) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-')), PORT = 4100 + Math.floor(Math.random() * 90), B = 'http://127.0.0.1:' + PORT, mock = path.join(dir, 'ai.json');
  fs.writeFileSync(mock, '{}');
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, ADMIN_PASSWORD: 'AdminPass#1', CRM_TEST_MODE: '1', ENV_FILE: '', RATECARD_AI_MOCK: mock }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.on('data', d => { if (/running/.test(d)) r(); }));
  class C { constructor() { this.c = ''; } async req(m, u, b) { const r = await fetch(B + u, { method: m, headers: { 'content-type': 'application/json', cookie: this.c }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => ({})) }; } login(l, p) { return this.req('POST', '/api/login', { login: l, password: p }); } rpc(op, p) { return this.req('POST', '/api/rpc', { op, ...p }); } get(u) { return this.req('GET', u); } }
  try {
    const A = new C(); await A.login('admin', 'AdminPass#1');
    const inv = async () => (await A.get('/api/state')).j.inv, shot = async () => { const I = await inv(); return JSON.stringify({ h: I.hotels, v: I.visaTiers, tv: I.tVehicles, tr: I.tRoutes, tp: I.tPrices, rc: I.calc.rateCard || null, tt: I.calc.tTerms || '' }); };
    const hotelPayload = (r, extra) => ({ type: 'hotel', currency: 'SAR', rateToSar: 1, unplaced: [], hotels: r.hotels, meta: r.meta, ...extra });
    const empty = await shot();

    console.log('Import guards');
    const mkP = hotelPayload({ ...fx.mk, hotels: fx.mk.hotels.map((h, i) => i === 0 ? { ...h, check: 'name' } : h) });
    let r = await A.rpc('importRateCard', mkP); ok(r.s === 400 && /not confirmed/.test(r.j.error), 'unconfirmed hotel names are refused by the server');
    r = await A.rpc('importRateCard', { ...mkP, currency: 'USD', rateToSar: 0, confirmUncertain: true }); ok(r.s === 400 && /never stored as SAR|worth/.test(r.j.error), 'USD sheet without a SAR rate is refused');
    r = await A.rpc('importRateCard', { ...mkP, currency: '', confirmUncertain: true }); ok(r.s === 400 && /Choose the currency/.test(r.j.error), 'blank currency is refused');
    r = await A.rpc('importRateCard', { ...mkP, confirmUncertain: true, unplaced: [{ line: 'x', token: '777', reason: 'extra' }] }); ok(r.s === 400 && /not placed/.test(r.j.error), 'unplaced values block the import (server-enforced)');
    ok(await shot() === empty, 'refused imports change nothing');
    const pv = await A.rpc('previewRateImport', { ...mkP, confirmUncertain: true }); ok(pv.s === 200 && pv.j.summary.added > 0 && pv.j.items.some(i => i.status === 'new') && await shot() === empty, 'preview shows the diff and writes nothing');

    console.log('Hotel import, re-import, no duplicates');
    const imp = await A.rpc('importRateCard', { ...mkP, confirmUncertain: true, unplaced: [{ line: 'x', token: '777', reason: 'extra' }], confirmUnplaced: true });
    ok(imp.s === 200 && imp.j.detail.hotelsAdded === 21 && imp.j.skipped.length === 0 && imp.j.undoAvailable, 'Makkah sheet imported: 21 hotels added (' + JSON.stringify(imp.j.detail) + ')');
    let I = await inv(); const ar = I.hotels.find(h => h.name === 'ARAFAT ZAHBI / FAKHIR AL AZIZIA');
    ok(I.hotels.length === 21 && ar.rooms.length === 2 && ar.rooms.find(x => x.occ === 'QUAD').rates.length === 3 && ar.rooms.find(x => x.occ === 'QUAD').rates[2].end === '2027-02-06', 'hotel rooms with three dated rates each (year rollover stored)');
    const rateCount = hs => hs.reduce((a, h) => a + h.rooms.reduce((b, x) => b + x.rates.length, 0), 0), before = rateCount(I.hotels);
    const again = await A.rpc('importRateCard', { ...mkP, confirmUncertain: true, unplaced: [], confirmUnplaced: true });
    I = await inv(); ok(again.s === 200 && again.j.added === 0 && again.j.updated === 0 && again.j.unchanged === before && I.hotels.length === 21 && rateCount(I.hotels) === before, 're-importing the same file changes nothing (hotels, rooms, rates: no duplicates)');
    const changed = JSON.parse(JSON.stringify(fx.mk.hotels)); changed[1].rooms[1].rates[0].amt = 99; changed[1].name = changed[1].name.replace('SNOOD', 'Snood').toLowerCase() + ' hotel';
    const ch = await A.rpc('importRateCard', hotelPayload({ hotels: changed, meta: fx.mk.meta }, { confirmUncertain: true })); I = await inv();
    ok(ch.j.updated === 1 && I.hotels.length === 21 && rateCount(I.hotels) === before, 'a changed price updates in place; hotel matched despite different case / the word "hotel"');
    const md = await A.rpc('importRateCard', hotelPayload(fx.md, { confirmUncertain: true })); I = await inv(); ok(md.j.detail.hotelsAdded === 14 && I.hotels.length === 35 && I.hotels.filter(h => h.city === 'MADINAH').length === 14, 'Madinah sheet adds 14 hotels in MADINAH');
    const bq = [{ name: 'Same Name', city: 'MAKKAH', rooms: [{ name: 'Quad', occ: 'QUAD', rates: [{ label: 'A', start: '', end: '', amt: 100 }] }] }, { name: 'Same Name', city: 'MADINAH', rooms: [{ name: 'Quad', occ: 'QUAD', rates: [{ label: 'A', start: '', end: '', amt: 120 }] }] }];
    await A.rpc('importRateCard', { type: 'hotel', currency: 'SAR', hotels: bq }); I = await inv(); ok(I.hotels.filter(h => h.name === 'Same Name').length === 2, 'same hotel name in two cities stays two hotels');

    console.log('Extras survive saveHotel (meal plan, extra bed, minimum stay)');
    await A.rpc('importRateCard', { type: 'hotel', currency: 'SAR', hotels: [{ name: 'Extras Inn', city: 'MAKKAH', rooms: [{ name: 'Double', occ: 'DOUBLE', rates: [{ label: 'Peak', start: '2027-02-18', end: '2027-03-19', amt: 700, plan: 'BB', extraBed: 90, minStay: 4 }] }] }] });
    I = await inv(); const ex = I.hotels.find(h => h.name === 'Extras Inn'), old = ex.rooms[0].rates[0];
    ok(old.plan === 'BB' && old.extraBed === 90 && old.minStay === 4, 'import stores plan / extraBed / minStay on the rate');
    const stripped = { ...ex, rooms: ex.rooms.map(r => ({ ...r, rates: r.rates.map(x => ({ id: x.id, label: x.label, start: x.start, end: x.end, amt: x.amt })) })) }; // what the old dialog sent
    await A.rpc('saveHotel', stripped); I = await inv(); const after = I.hotels.find(h => h.name === 'Extras Inn').rooms[0].rates[0];
    ok(after.plan === 'BB' && after.extraBed === 90 && after.minStay === 4 && after.amt === 700, 'editing the hotel in the dialog no longer drops them');
    await A.rpc('importRateCard', { type: 'hotel', currency: 'SAR', hotels: [{ name: 'Extras Inn', city: 'MAKKAH', rooms: [{ name: 'Double', occ: 'DOUBLE', rates: [{ label: 'Peak', start: '2027-02-18', end: '2027-03-19', amt: 700, plan: 'HB', extraBed: 90, minStay: 4 }] }] }] });
    I = await inv(); ok(I.hotels.find(h => h.name === 'Extras Inn').rooms[0].rates[0].plan === 'HB', 'a changed meal plan counts as a change');

    console.log('Transport, ziyarat, visa through the same import');
    const tp = { type: 'transport', currency: 'SAR', vehicles: fx.T.vehicles, rows: fx.T.rows.map(x => ({ label: x.label, fares: x.fares, flags: x.flags })), meta: fx.T.meta, notes: fx.T.notes, applyNotes: true, unplaced: [] };
    const t1 = await A.rpc('importRateCard', tp); I = await inv(); ok(t1.j.detail.routesAdded === 16 && t1.j.detail.faresSet === 62 && I.tRoutes.length === 16 && I.tVehicles.length === 6 && /Advance/.test(I.calc.tTerms) && I.calc.rateCard.validTill === '2026-12-20', 'transport: 16 routes, 62 fares, validity and terms');
    const t2 = await A.rpc('importRateCard', tp); ok(t2.j.added === 0 && t2.j.updated === 0 && t2.j.unchanged === 62 && (await inv()).tRoutes.length === 16, 'transport re-import: nothing changes, no duplicate routes or fares');
    const zp = await A.rpc('importRateCard', { type: 'ziyarat', currency: 'SAR', vehicles: ['Sedan', 'Staria'], rows: [{ label: 'MAK ZIARAH Special', fares: [150, 180], flags: ['', ''] }] }); I = await inv(); ok(zp.s === 200 && I.tRoutes.find(r => /Special/i.test(r.dest + r.origin)).cat === 'ZIYARAT', 'ziyarat: stored as a ZIYARAT route with transport fares');
    const vp = { type: 'visa', currency: 'SAR', visa: fx.vs.visa }; const v1 = await A.rpc('importRateCard', vp), v2 = await A.rpc('importRateCard', vp); I = await inv(); ok(v1.j.detail.tiersAdded === 2 && v2.j.added === 0 && v2.j.unchanged === 2 && I.visaTiers.length === 2, 'visa tiers imported; re-import adds no duplicate tier');
    await A.rpc('importRateCard', { ...vp, visa: [{ ...fx.vs.visa[0], amt: 560 }], sync: true }); I = await inv(); ok(I.visaTiers.find(t => t.min === 1).amt === 560 && I.visaTiers.find(t => t.min === 11).active === false && I.visaTiers.length === 2, 'visa "disable tiers not in this sheet" disables, never deletes');
    const usd = await A.rpc('importRateCard', { type: 'visa', currency: 'USD', rateToSar: 3.75, visa: [{ type: 'USD visa', min: 1, max: 5, amt: 100 }] }); I = await inv(); ok(usd.s === 200 && I.visaTiers.find(t => t.type === 'USD visa').amt === 375, 'USD sheet with a rate is converted to SAR (100 USD x 3.75 = 375)');

    console.log('Undo restores the exact previous inventory');
    const pre = await shot(); const u1 = await A.rpc('importRateCard', { type: 'hotel', currency: 'SAR', hotels: [{ name: 'Undo Tower', city: 'MAKKAH', rooms: [{ name: 'Quad', occ: 'QUAD', rates: [{ label: 'A', start: '', end: '', amt: 250 }] }] }, { ...fx.mk.hotels[2], rooms: fx.mk.hotels[2].rooms.map(r => ({ ...r, rates: r.rates.map(x => ({ ...x, amt: x.amt + 1 })) })) }], confirmUncertain: true, sync: true });
    ok(u1.s === 200 && u1.j.undoAvailable && await shot() !== pre, 'second import changes the inventory (incl. disabled hotels)');
    const st = (await A.get('/api/state')).j; ok(st.inv.calc.rateUndo && !JSON.stringify(st).includes('"snap"'), 'state exposes only a small undo summary, never the snapshot');
    const un = await A.rpc('undoRateImport', {}); ok(un.s === 200 && await shot() === pre, 'undo restores hotels, visa tiers, vehicles, routes, fares, validity and terms exactly');
    ok((await A.rpc('undoRateImport', {})).s === 400, 'only one level of undo');

    console.log('Audit and activity log');
    const au = (await A.get('/api/audit')).j; const rows = au.rows || au.items || au; ok(JSON.stringify(rows).includes('ratecard.imported') && JSON.stringify(rows).includes('ratecard.undone'), 'imports and undo are in the audit log');
    ok(JSON.stringify((await A.get('/api/state')).j.log || []).includes('Rate card imported'), 'imports are in the activity log');

    console.log('Backup-first and AI routes');
    const pr = await A.req('POST', '/api/ratecard/prepare', { type: 'hotel', hotels: [1] }); ok(pr.s === 200 && pr.j.ok && pr.j.backup, 'prepare route awaits a backup before the import');
    fs.writeFileSync(mock, JSON.stringify({ type: 'hotel', currency: 'SAR', hotels: [{ name: 'AI Hotel', city: 'MADINAH', rooms: [{ name: 'Quad', occ: 'QUAD', rates: [{ label: 'Std', amt: 300 }, { label: 'Bad', amt: 'x' }] }] }] }));
    const ai = await A.req('POST', '/api/ratecard/ai', { kind: 'hotel', images: [{ data: 'data:image/png;base64,' + Buffer.from('abc').toString('base64') }] });
    ok(ai.s === 200 && ai.j.hotels.length === 1 && ai.j.errors.length === 1 && ai.j.source === 'ai', 'AI route returns a validated preview; the invalid row lands in errors');
    I = await inv(); ok(!I.hotels.some(h => h.name === 'AI Hotel'), 'the AI never writes: nothing was saved by the AI read');
    ok((await A.req('POST', '/api/ratecard/ai', { kind: 'hotel' })).s === 400, 'AI route needs text or an image');

    console.log('Permissions and module gating');
    const roles = (await A.get('/api/state')).j.rbac.roles, rid = n => roles.find(r => r.name === n).id;
    const mkUser = async (login, role) => { const s = await A.rpc('staffSave', { login, password: 'Staff#Pass1', name: login }); await A.rpc('staffSetAccess', { id: s.j.id, roleIds: role ? [rid(role)] : [], grants: [], denies: [] }); const c = new C(); await c.login(login, 'Staff#Pass1'); return c; };
    const none = await mkUser('norates', 'Operations Executive'), hm = await mkUser('hotelmgr', 'Hotel Manager');
    const hp = { type: 'hotel', currency: 'SAR', hotels: [{ name: 'Perm Hotel', city: 'MAKKAH', rooms: [{ name: 'Quad', occ: 'QUAD', rates: [{ label: 'A', amt: 111 }] }] }] };
    ok((await none.rpc('importRateCard', hp)).s === 403 && (await none.rpc('previewRateImport', hp)).s === 403 && (await none.rpc('undoRateImport', {})).s === 403, 'a user without rates.edit is refused (import, preview, undo)');
    ok((await none.req('POST', '/api/ratecard/ai', { kind: 'hotel', text: 'x' })).s === 403 && (await none.req('POST', '/api/ratecard/prepare', hp)).s === 403, 'AI and prepare routes refuse a user without rates.edit');
    ok((await hm.rpc('importRateCard', hp)).s === 200, 'a user with rates.edit can import');
    ok((await hm.rpc('undoRateImport', {})).s === 403, 'undo needs rates.delete');
    const mods = (await A.get('/api/state')).j.settings.modules; await A.rpc('saveModules', { modules: { ...mods, hotels: false } });
    const off = await A.rpc('importRateCard', { ...hp, hotels: [{ ...hp.hotels[0], name: 'Perm Hotel 2' }] }); ok(off.s === 400 && /switched off/.test(off.j.error), 'hotel import refused while the Hotels service is off');
    ok((await A.rpc('previewRateImport', hp)).s === 400 && (await A.rpc('undoRateImport', {})).s === 400, 'preview and undo are gated by the module too');
    ok((await A.rpc('importRateCard', { type: 'visa', currency: 'SAR', visa: [{ type: 'Mod Visa', min: 1, max: 2, amt: 5 }] })).s === 200, 'other modules keep working');
    await A.rpc('saveModules', { modules: { ...mods, hotels: true } });
    console.log('Existing operations');
    const oldp = await A.rpc('importHotelRates', { rows: [{ hotel: 'Old Path Inn', city: 'MAKKAH', room: 'Quad', occ: 'QUAD', label: 'Std', amt: 300 }] }); ok(oldp.s === 200, 'importHotelRates still works');
  } finally { srv.kill(); }
}

(async () => {
  const fx = await pure(); await server(fx);
  console.log(`\n${pass} passed, ${failN} failed`); process.exit(failN ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
