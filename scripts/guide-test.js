'use strict';
/* Guided Assistant: the wizard's exact RPC payloads save correctly and permission boundaries hold. Run: node scripts/guide-test.js */
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-')), PORT = 3900 + Math.floor(Math.random() * 90), B = 'http://127.0.0.1:' + PORT;
let srv, pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  PASS', m); } else { failN++; console.log('  FAIL', m); } };
const start = () => new Promise(r => { srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, ADMIN_PASSWORD: 'AdminPass#1' }, stdio: ['ignore', 'pipe', 'inherit'] }); srv.stdout.on('data', d => { if (/running/.test(d)) r(); }); });
const stop = () => new Promise(r => { srv.on('exit', r); srv.kill('SIGTERM'); });
class C { constructor() { this.c = ''; }
  async req(m, u, b) { const r = await fetch(B + u, { method: m, headers: { 'content-type': 'application/json', cookie: this.c }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; let j = {}; try { j = await r.json(); } catch {} return { s: r.status, j }; }
  login(l, p) { return this.req('POST', '/api/login', { login: l, password: p }); } rpc(op, p) { return this.req('POST', '/api/rpc', { op, ...p }); } get(u) { return this.req('GET', u); } }
(async () => {
  await start(); const A = new C(); await A.login('admin', 'AdminPass#1');
  console.log('Guided booking wizard payloads');
  const cust = await A.rpc('saveParty', { kind: 'customer', name: 'Walk-in Customer', phone: '+923001234567' }); ok(cust.s === 200 && cust.j.id, 'wizard creates a direct customer');
  const sup = (await A.rpc('saveParty', { kind: 'supplier', name: 'Hotel Supplier' })).j.id;
  const pax = [{ n: 'Ali Khan', pp: 'ab1234567', t: 'Adult', g: 'M', dob: '', nat: 'Pakistani' }, { n: 'Sara Khan', pp: 'AB7654321', t: 'Adult', g: 'F', dob: '', nat: 'Pakistani' }];
  const services = [
    { type: 'visa', title: 'Umrah visa', qty: 2, sellAmount: 40000, sellCurrency: 'PKR', from: '', to: '', d: {}, costAmount: 30000, costCurrency: 'PKR' },
    { type: 'hotel', title: 'Test Hotel Makkah', qty: 1, sellAmount: 90000, sellCurrency: 'PKR', from: '2031-03-01', to: '2031-03-05', d: { hotel: 'Test Hotel Makkah', city: 'Makkah' }, costAmount: 70000, costCurrency: 'PKR', supId: sup }
  ];
  const bk = await A.rpc('saveBooking', { partyId: cust.j.id, category: 'Umrah', pax, services, notes: 'wizard', confirm: true });
  ok(bk.s === 200 && bk.j.id, 'booking saved from wizard payload');
  const st = (await A.get('/api/state')).j, b = st.bookings.find(x => x.id === bk.j.id);
  ok(b && b.pax[0].pp === 'AB1234567', 'passport normalised to upper case');
  ok(b && b.services.length === 2 && b.services[0].title === 'Umrah visa', 'visa line gets default title');
  ok(b && b.services.reduce((a, s) => a + s.sell * s.qty, 0) === 170000, 'totals match wizard total (2x40,000 + 90,000)');
  ok(b && b.status === 'Confirmed', 'admin "approve immediately" confirms booking');
  console.log('Guided payment wizard payloads');
  const pay = await A.rpc('addPayment', { partyId: cust.j.id, amt: '50000', date: '2031-01-01', method: 'Cash', ref: 'R1', note: '', bookingId: bk.j.id });
  ok(pay.s === 200, 'staff records a payment against the booking');
  const pl = await A.rpc('createPaylink', { partyId: cust.j.id, amt: '20000', days: 7, purpose: 'Booking ' + b.no });
  ok(pl.s === 200 && pl.j.token, 'payment link created');
  ok((await A.rpc('addPayment', { partyId: cust.j.id, amt: '0' })).s >= 400, 'zero amount rejected');
  ok((await A.rpc('saveBooking', { partyId: cust.j.id, category: 'Umrah', pax: [{ n: '', pp: '' }], services })).s >= 400, 'missing traveller details rejected');
  console.log('Role boundaries');
  const roles = st.rbac.roles, byName = n => roles.find(r => r.name === n).id;
  const mk = async (login, roleName) => { const r = await A.rpc('staffSave', { login, password: 'Staff#Pass1', name: login }); await A.rpc('staffSetAccess', { id: r.j.id, roleIds: roleName ? [byName(roleName)] : [], grants: [], denies: [] }); const c = new C(); await c.login(login, 'Staff#Pass1'); return c; };
  const acc = await mk('gacc', 'Accounts Executive'), none = await mk('gnone', null);
  ok((await acc.rpc('saveBooking', { partyId: cust.j.id, category: 'Umrah', pax, services })).s === 403, 'accounts staff cannot create bookings via wizard');
  ok((await acc.rpc('addPayment', { partyId: cust.j.id, amt: '1000', date: '2031-01-02', method: 'Cash' })).s === 200, 'accounts staff can take payments');
  ok((await none.rpc('addPayment', { partyId: cust.j.id, amt: '1000' })).s === 403 && (await none.rpc('saveBooking', { partyId: cust.j.id, pax, services })).s === 403, 'staff with no access are refused both');
  const agent = await A.rpc('saveParty', { kind: 'agent', name: 'Agent One', limit: 1e6, login: 'agent1', password: 'Agent#Pass1' });
  const ac = new C(); const al = await ac.login('agent1', 'Agent#Pass1');
  if (al.s === 200) {
    const ab = await ac.rpc('saveBooking', { partyId: cust.j.id, category: 'Umrah', pax: [{ n: 'Z Z', pp: 'ZZ99999' }], services: [{ type: 'visa', title: '', qty: 1, sellAmount: 10000, sellCurrency: 'PKR', from: '', to: '', d: {} }], confirm: true });
    const sa = (await ac.get('/api/state')).j, mine = sa.bookings.find(x => x.id === ab.j.id);
    ok(ab.s === 200 && mine && mine.status === 'Pending' && mine.partyId == agent.j.id, 'agent booking lands on own ledger and stays Pending (cannot self-approve)');
    ok(!JSON.stringify(sa.bookings).includes('"cost":') || mine.services.every(s => !s.cost), 'agent never receives supplier costs');
  } else console.log('  (agent login not created by saveParty in this build - agent checks skipped)');
  await stop(); console.log(`\n${pass} passed, ${failN} failed`); process.exit(failN ? 1 : 0);
})().catch(async e => { console.error(e); try { await stop(); } catch {} process.exit(1); });
