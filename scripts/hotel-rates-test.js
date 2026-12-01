'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const RC = require('../public/ratecard.js'), E = require('../public/engine.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const sheet = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data/meezab-makkah-hotels-1448h.json'), 'utf8'));
ok(sheet.hotels.length === 21, '21 hotels');
ok(sheet.seasons.length === 2 && sheet.seasons[1].end === '2027-02-06', 'two seasons, year rolls over');
const h = n => sheet.hotels.find(x => x.name.includes(n)), amt = (hotel, occ, i) => hotel.rooms.find(r => r.occ === occ).rates[i].amt;
ok(amt(h('SNOOD'), 'SHARING', 0) === 17 && amt(h('SNOOD'), 'QUAD', 1) === 125, 'Snood rates');
ok(amt(h('DAIF AJYAD'), 'QUINT', 1) === 420 && amt(h('DAIF AJYAD'), 'QUAD', 0) === 320, 'Quint rows');
ok(!h('MELLA 1').rooms.some(r => r.occ === 'SHARING'), 'N/A sharing is not imported');
ok(h('PARK INN').stars === 5 && h('TIME RUBA').stars === 5, 'five-star hotels');
// parser splits name from street
const t = 'MAKKAH HOTELS 30 NOV TILL 20 DEC 20 DEC TILL 06 FEB\nSHARING DBL-TPL-QD ROOM RATE SHARING DBL-TPL-QD ROOM RATE\nQILA AJYAD AJYAD STREET SHUTTLE SERVICE 19 90 29 135\nMELLA 2 IBRAHIM KHALIL ROAD 650-700 MTR 41 185 58 265\nINSTRUCTIONS';
const r = RC.parseHotelText(t); ok(r.hotels.length === 2 && r.hotels[0].name === 'QILA AJYAD' && r.hotels[1].area === 'IBRAHIM KHALIL ROAD' && !r.warnings.length, 'name/street split');
// night-by-night pricing across the 20 Dec boundary
const sn = h('SNOOD'), room = { ...sn.rooms.find(x => x.occ === 'QUAD'), id: 'q' }, sh = { ...sn.rooms.find(x => x.occ === 'SHARING'), id: 's' };
const st = E.stayRate(room, '2026-12-18', '2026-12-23'); ok(st.total === 85 * 2 + 125 * 3 && st.split, 'split stay');
ok(E.stayRate(room, '2027-03-01', '2027-03-03').missing === '2027-03-01', 'missing rate reported');
const q = E.priceStay('Makkah', [{ id: 'h', name: 'S', rooms: [sh, room] }], { hotelId: 'h', roomId: 's', cin: '2026-12-18', cout: '2026-12-23', rooms: 1 }, 4, []); ok(q.sar === 460, 'sharing x4 pax');
console.log(n + ' passed, 0 failed');
