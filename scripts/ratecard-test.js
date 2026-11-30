'use strict';
/* Transport rate-card reader: parser (text + pdf.js-style positional items) and the importTransportRates / importHotelRates operations. */
const { spawn } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path');
const RC = require('../public/ratecard.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', m); };
const SAMPLE = `IMPORTANT NOTES:
www.waytomecca.com UAN: 92 313 693 55 68
Route Service Sedan Staria Hi-Ace Coaster GMC Bus
JED APT - MAK HTL 220 240 299 490 370 900
MAK HTL - MED HTL / MED HTL - MAK HTL 370 400 530 800 800 1100
JED APT - MED HTL 430 460 550 830 800 1200
MAK HTL - JED APT 170 190 270 450 350 800
ZIARAH MAK / MED 200 250 320 370 350 500
MED APT / MED HTL 150 190 260 350 280 500
JED APT - JED CITY 180 220 270 320 320 500
MAK - TAIF ZIARAH - MAK On Booking On Booking On Booking On Booking MAK HTL - MAK TRAIN STATION On Booking On Booking On Booking On Booking MED HTL - MED TRAIN STATION On Booking On Booking On Booking On Booking MAK - MED VIA BADAR 520 550 660 990
MAK ZIARAH with Jurana Mosque 250 295 370 450
MED APT - MAK HTL 580 620 820 1150
TAIF APT - MAK HTL 550 650 700 800
MAK TAIF ZIARAH with MEEQAT 350 450 550 650
MAK - JED APT + CITY TOUR Per Hour Per Hour Per Hour Per Hour
AL - SULAYM
B2B TRANSPORT RATES 1448-H
All Payments must be paid in Advance
All above Rates are in Saudi Riyal (SAR)
Coaster Parking will be charged 80 SAR
Publish Date: 28 NOV, 2026
Valid Till: 20 DEC, 2026`;
const t = RC.parseText(SAMPLE), row = l => t.rows.find(r => r.label === l);
ok(t.rows.length === 16 && t.vehicles.join() === 'Sedan,Staria,Hi-Ace,Coaster,GMC,Bus', 'text: 16 routes, 6 vehicles (merged lines split correctly)');
ok(row('JED APT - MAK HTL').fares.join() === '220,240,299,490,370,900', 'text: first row fares');
ok(row('MAK - MED VIA BADAR').fares.join() === '520,550,660,990,,', 'text: 4-value row leaves GMC/Bus blank');
ok(row('MAK - TAIF ZIARAH - MAK').flags[0] === 'On booking' && row('MAK - TAIF ZIARAH - MAK').fares[0] === null, 'text: On Booking flag');
ok(row('MAK - JED APT + CITY TOUR').flags[3] === 'Per hour', 'text: Per Hour flag');
ok(t.meta.publish === '2026-11-28' && t.meta.validTill === '2026-12-20' && t.meta.title === 'B2B Transport Rates 1448-H' && t.meta.currency === 'SAR', 'text: dates, title, currency');
ok(t.notes.length === 3 && t.notes[0].startsWith('All Payments'), 'text: notes');
const sp = RC.splitRoute('MAK HTL - MED HTL / MED HTL - MAK HTL');
ok(sp.origin === 'MAK HTL' && sp.dest === 'MED HTL' && sp.both && sp.cat === 'INTERCITY', 'route split: both directions');
ok(RC.routeKey('Jeddah Airport (JED)', 'Makkah Hotel') === RC.routeKey('JED APT', 'MAK HTL'), 'route key matches abbreviations to full names');
ok(RC.vehKey('Hi-Staria') === RC.vehKey('Staria') && RC.vehKey('Hiace Van') === RC.vehKey('Hi-Ace'), 'vehicle aliases');
// positional (pdf.js style): header centres decide the column, so blank leading cells cannot shift values
const X = [300, 380, 460, 540, 620, 700], mk = (s, c, y) => ({ str: s, x: c - 15, w: 30, y });
const page = { items: [{ str: 'Route', x: 20, w: 40, y: 900 }, { str: 'Service', x: 65, w: 40, y: 900 }, ...['Sedan', 'Staria', 'Hi-Ace', 'Coaster', 'GMC', 'Bus'].map((n, i) => mk(n, X[i], 900)),
  { str: 'AIRPORT TEST', x: 20, w: 90, y: 870 }, mk('100', X[4], 870), mk('200', X[5], 870), { str: 'ZZ', x: 20, w: 20, y: 840 }, mk('On', X[0] - 6, 840), mk('Booking', X[0] + 6, 840)] };
const p = RC.parsePages([page]);
ok(p.rows.length === 2 && p.rows[0].fares.join() === ',,,,100,200', 'positional: values stay in their own columns');
ok(p.rows[1].flags[0] === 'On booking', 'positional: split "On" "Booking" items merge into one cell');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-')), PORT = 3800 + Math.floor(Math.random() * 90), B = 'http://127.0.0.1:' + PORT;
  let cookie = ''; const req = async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: { 'content-type': 'application/json', cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, ADMIN_PASSWORD: 'AdminPass#1', CRM_TEST_MODE: '1', ENV_FILE: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.on('data', () => r()));
  try {
    await req('POST', '/api/login', { login: 'admin', password: 'AdminPass#1' });
    const payload = { vehicles: t.vehicles, rows: t.rows.map(r => ({ label: r.label, fares: r.fares, flags: r.flags })), meta: t.meta, notes: t.notes, applyNotes: true };
    const r1 = await req('POST', '/api/rpc', { op: 'importTransportRates', ...payload });
    ok(r1.s === 200 && r1.j.routesAdded === 16 && r1.j.vehiclesAdded >= 1, 'import: 16 routes created (' + JSON.stringify(r1.j) + ')');
    let st = (await req('GET', '/api/state')).j, I = st.inv;
    const veh = n => I.tVehicles.find(v => RC.vehKey(v.name) === RC.vehKey(n)), rt = l => { const s = RC.splitRoute(l); return I.tRoutes.find(r => RC.routeKey(r.origin, r.dest) === RC.routeKey(s.origin, s.dest)); };
    const fare = (l, v) => (I.tPrices.find(x => x.rid === rt(l).id && x.vid === veh(v).id) || {}).amt;
    ok(fare('JED APT - MAK HTL', 'Sedan') === 220 && fare('JED APT - MAK HTL', 'Bus') === 900 && fare('MED APT - MAK HTL', 'Coaster') === 1150, 'import: fares stored per vehicle');
    ok(!I.tPrices.some(x => x.rid === rt('MAK - TAIF ZIARAH - MAK').id), 'import: "On Booking" route has no fares');
    ok(/on booking/i.test(rt('MAK HTL - MAK TRAIN STATION').notes) && /per hour/i.test(rt('MAK - JED APT + CITY TOUR').notes), 'import: special pricing saved as route note');
    ok(I.calc.rateCard && I.calc.rateCard.validTill === '2026-12-20' && /Advance/.test(I.calc.tTerms), 'import: validity + notes saved');
    const r2 = await req('POST', '/api/rpc', { op: 'importTransportRates', ...payload, rows: payload.rows.map(r => r.label === 'JED APT - MAK HTL' ? { ...r, fares: [230, 240, 299, 490, 370, 900] } : r) });
    st = (await req('GET', '/api/state')).j; I = st.inv;
    ok(r2.j.routesAdded === 0 && r2.j.vehiclesAdded === 0 && I.tRoutes.length === 16 && fare('JED APT - MAK HTL', 'Sedan') === 230, 're-import updates in place, no duplicates');
    const h = await req('POST', '/api/rpc', { op: 'importHotelRates', rows: [{ hotel: 'Test Tower', city: 'MAKKAH', room: 'Quad', occ: 'QUAD', label: 'Std', amt: 300 }, { hotel: 'Test Tower', room: 'Quad', label: 'Std', amt: 320 }, { hotel: 'Ghost', room: 'Dbl', amt: 1 }] });
    st = (await req('GET', '/api/state')).j; const th = st.inv.hotels.find(x => x.name === 'Test Tower');
    ok(h.s === 200 && th && th.rooms.length === 1 && th.rooms[0].rates.length === 1 && th.rooms[0].rates[0].amt === 320 && h.j.skipped.length === 1, 'hotel rates: add hotel/room, update period, skip unknown hotel');
    ok((await req('POST', '/api/rpc', { op: 'importTransportRates', vehicles: [], rows: [] })).s === 400, 'import: empty payload rejected');
  } finally { srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
