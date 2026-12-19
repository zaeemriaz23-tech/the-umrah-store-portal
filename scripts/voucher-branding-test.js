'use strict';
// Hotel voucher rules: plain black-and-white reference layout; direct (b2c) customers see the company heading,
// agent bookings carry NO company branding anywhere (heading, title, meta tags, terms, footer, share preview).
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), Module = require('module');
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) { if (request === 'qrcode') return { toString: async () => '<svg aria-label="test qr"></svg>' }; return originalLoad.call(this, request, parent, isMain); };
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tus-voucher-brand-')); process.env.CRM_TEST_MODE = '1'; process.env.NODE_ENV = 'test';
for (const k of Object.keys(process.env)) if (/^(DB_|MYSQL_|DATABASE_URL$)/.test(k)) delete process.env[k];
const D = require('../lib/db'), R = require('../lib/render'), { db } = D;
db.settings.company = { ...db.settings.company, name: 'The Umrah Store', tagline: 'Premium Islamic Travel', phone: '+92 313 693 5568', email: 'info@theumrahstore.com', website: 'www.theumrahstore.com', terms: 'Umrah Store terms apply.', footer: 'Thanks from The Umrah Store' };
db.parties = [{ id: 'pa', kind: 'agent', name: 'Bin Suleman Travels (Umrah)' }, { id: 'pc', kind: 'customer', name: 'Direct Customer' }];
const mk = (id, partyId, status) => ({ id, no: 'TUS-' + id, partyId, category: 'Umrah', status, notes: '', createdAt: '2026-11-15T10:00:00.000Z', from: '2026-12-01', to: '2026-12-15', voucherMeta: {},
  pax: [{ n: 'TEST PILGRIM', pp: 'TEST12345', g: 'M', t: 'Adult', nat: 'Pakistani', beds: true }, { n: 'SECOND PILGRIM', pp: 'TEST67890', g: 'F', t: 'Adult', beds: true }],
  services: [{ id: 'h1', type: 'hotel', title: 'Makkah Hotel', qty: 1, sell: 100, from: '2026-12-01', to: '2026-12-06', cs: 'Requested', d: { hotel: 'Makkah Hotel', city: 'Makkah', cin: '2026-12-01', cout: '2026-12-06', room: 'Double', meal: 'RO' } }] });
db.bookings = [mk('b2c', 'pc', 'Pending'), mk('agent', 'pa', 'Pending'), mk('agent-ok', 'pa', 'Confirmed')];
const req = { protocol: 'https', get: () => 'example.test' }, V = id => ({ token: 'tok-' + id, bookingId: id, kind: 'all', no: 'VC-100', createdAt: '2026-11-15T10:00:00.000Z' });
(async () => {
  const c = await R.voucherHtml(V('b2c'), req), a = await R.voucherHtml(V('agent'), req), ok = await R.voucherHtml(V('agent-ok'), req);
  // reference layout
  for (const [n, h] of [['b2c', c], ['agent', a]]) {
    assert(h.includes('<span>Hotel Voucher</span>'), n + ': boxed "Hotel Voucher" heading');
    for (const t of ['Pilgrims Details', 'Accommodation Details:', 'Total Nights:', 'Mutamer Name']) assert(h.includes(t), n + ': contains ' + t);
    const bodyOnly = h.slice(h.indexOf('<body>')); assert(bodyOnly.includes('<main class="rv">') && !bodyOnly.includes('hv-sheet') && !bodyOnly.includes('hv-doc-title') && !bodyOnly.includes('TRAVEL DOCUMENT'), n + ': old styled layout removed');
    assert(!/min-height:\s*297mm/.test(h.slice(h.indexOf('.rv{'), h.indexOf('</style>', h.indexOf('.rv{')))), n + ': voucher sheet is not forced to a full page (no extra blank page)');
    assert(h.includes('Adults: 2') && h.includes('Total BEDS: 2'), n + ': counts fall back to real travellers');
  }
  assert(a.includes('Hotel Check In Time: 04:00 PM') && a.includes('Non-Refundable'), 'agent voucher uses the standard hotel rules');
  assert(c.includes('Umrah Store terms apply.'), 'b2c voucher uses the company terms');
  // b2c keeps the company heading
  assert(c.includes('<div class="rv-co">The Umrah Store'), 'b2c voucher heading is the company name');
  // agent: absolutely no branding
  assert(a.includes('<div class="rv-co">Bin Suleman Travels (Umrah)</div>'), 'agent voucher heading is the agent name');
  for (const bad of ['umrah store', 'theumrahstore', 'premium islamic', '313 693', 'og:site_name', 'og:image', '/brand/', 'TUS-']) assert(!a.toLowerCase().includes(bad.toLowerCase()), 'agent voucher has no "' + bad + '"');
  assert(a.includes('<title>Hotel Voucher VC-100</title>'), 'agent voucher title is neutral');
  assert(a.includes('PENDING APPROVAL') && !ok.includes('PENDING APPROVAL') && !ok.includes('class="wm'), 'pending marked, approved voucher has no watermark');
  console.log('PASS voucher-branding-test: reference B&W layout, b2c company heading, agent vouchers fully unbranded, single-page sheet');
})().catch(e => { console.error(e); process.exitCode = 1; });
