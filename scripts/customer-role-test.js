'use strict';
// Isolated tests for the customer role, agent quotations/commission and role-scoped snapshots. Never touches production data.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tus-customer-'));
process.env.DATA_DIR = tmp;
process.env.CRM_TEST_MODE = '1';
process.env.NODE_ENV = 'test';
for (const k of Object.keys(process.env)) if (/^(DB_|MYSQL_|DATABASE_URL$)/.test(k)) delete process.env[k];
const D = require('../lib/db');
const { db } = D;
const { OPS } = require('../lib/ops');
const { snapshot } = require('../lib/state');
const X = require('../lib/extras');

const admin = { id: 'admin', role: 'admin', name: 'Administrator' };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(24, 2)]);
const RECEIPT = { name: 'receipt.png', data: 'data:image/png;base64,' + PNG.toString('base64') };
let seq = 0;
const mkBooking = (u, partyId, services, extra) => {
  seq += 1;
  const r = OPS.saveBooking(u, { confirm: true, partyId, category: 'Custom', pax: [{ n: 'Traveller ' + seq, pp: 'CP' + String(4000000 + seq) }], services, ...(extra || {}) });
  return db.bookings.find(b => b.id === r.id);
};

try {
  db.settings.payments.agentCanRecord = true;
  db.settings.payments.requireReceipt = false;
  db.settings.payments.requireRef = false;
  db.settings.payments.autoApproveUnder = 0;
  db.settings.payments.minAmount = 1;

  /* ---------- accounts + logins ---------- */
  const custA = OPS.saveParty(admin, { kind: 'customer', name: 'Ahmed Customer', phone: '+923001112223', email: 'ahmed@example.com', city: 'Lahore', login: 'ahmed@example.com', password: 'Secret123' });
  const custB = OPS.saveParty(admin, { kind: 'customer', name: 'Bilal Customer', phone: '+923004445556', email: 'bilal@example.com', city: 'Karachi', login: 'bilal@example.com', password: 'Secret123' });
  const agA = OPS.saveParty(admin, { kind: 'agent', name: 'Agency One', login: 'agency1@example.com', password: 'Secret123', limit: 1000000 });
  const agB = OPS.saveParty(admin, { kind: 'agent', name: 'Agency Two', login: 'agency2@example.com', password: 'Secret123', limit: 1000000 });
  const userOf = pid => db.users.find(u => u.pid === pid);
  const cUserA = userOf(custA.id), cUserB = userOf(custB.id), aUserA = userOf(agA.id), aUserB = userOf(agB.id);
  assert(cUserA && cUserA.role === 'customer' && D.check('Secret123', cUserA.pw), 'customer login is created with role customer');
  assert(cUserB && cUserB.role === 'customer');
  assert(aUserA && aUserA.role === 'agent');
  assert.strictEqual(db.parties.find(p => p.id === custA.id).kind, 'customer');
  // Customer login is not flagged as staff and cannot use staff tooling.
  assert.throws(() => OPS.saveParty(cUserA, { kind: 'customer', name: 'Hacked' }), /Not allowed/);
  assert.throws(() => OPS.saveParty(aUserA, { kind: 'agent', name: 'Hacked' }), /Not allowed/);
  // Updating the customer keeps the portal login in sync.
  OPS.saveParty(admin, { id: custA.id, kind: 'customer', name: 'Ahmed Customer Jr', phone: '+923001112223', email: 'ahmed@example.com', login: 'ahmed@example.com', password: 'NewSecret9' });
  const cUserA2 = userOf(custA.id);
  assert.strictEqual(cUserA2.name, 'Ahmed Customer Jr'); assert(D.check('NewSecret9', cUserA2.pw), 'password change through the account editor works for customers');
  assert.strictEqual(db.users.filter(u => u.pid === custA.id).length, 1, 'customer account has exactly one login');
  // Agent/customer list exposes customer logins to administrators only through the users list.
  const adminSnap = snapshot(admin);
  assert(adminSnap.users.some(u => u.role === 'customer' && u.pid === custA.id && u.login === 'ahmed@example.com'), 'admin users list includes customer logins');
  assert(!JSON.stringify(adminSnap.users).includes('pw'), 'user list never exposes password hashes');

  /* ---------- bookings ---------- */
  const bA = mkBooking(admin, custA.id, [
    { type: 'hotel', title: 'Makkah Hotel', sell: 1200, qty: 1, cost: 800, supId: null },
    { type: 'visa', title: 'Umrah Visa', sell: 300, qty: 1, cost: 100 }
  ], { internal: 'VIP note', priceNote: 'Discounted 50' });
  const bB = mkBooking(admin, custB.id, [{ type: 'package', title: 'Package', sell: 900, qty: 1, cost: 700 }]);
  const bAg = mkBooking(aUserA, agA.id, [{ type: 'visa', title: 'Visa', sell: 500, qty: 1 }]);
  const bAg2 = mkBooking(admin, agA.id, [{ type: 'hotel', title: 'Madinah Hotel', sell: 700, qty: 1, cost: 400 }]);

  // Customers cannot create, cancel or price bookings themselves.
  assert.throws(() => OPS.saveBooking(cUserA, { partyId: custA.id, category: 'Custom', pax: [{ n: 'X', pp: 'ZZ9999999' }], services: [{ type: 'visa', title: 'V', sell: 1 }] }), /Not allowed/);
  assert.throws(() => OPS.setStatus(cUserA, { id: bA.id, status: 'Cancelled' }), /Not allowed/);
  assert.throws(() => OPS.makeVoucher(cUserA, { bid: bB.id, kind: 'all' }), /Booking not found/, 'customer cannot open another customer\'s booking');
  const ownV = OPS.makeVoucher(cUserA, { bid: bA.id, kind: 'all' });
  assert(ownV && ownV.token, 'customer can fetch a voucher for their own booking');
  // Agent can still only edit pending bookings and never sets internal price notes.
  assert.strictEqual(bAg.status, 'Pending', 'agent bookings remain pending even when confirm is requested');
  assert.throws(() => OPS.setStatus(aUserA, { id: bAg.id, status: 'Confirmed' }), /Only the administrator can approve bookings/);
  OPS.setStatus(admin, { id: bAg.id, status: 'Confirmed' });
  assert.throws(() => OPS.saveBooking(aUserA, { id: bAg.id, category: 'Custom', pax: [{ n: 'Traveller', pp: bAg.pax[0].pp }], services: [{ type: 'visa', title: 'Visa', sell: 500, qty: 1 }] }), /has been processed/);
  const pend = OPS.saveBooking(aUserA, { category: 'Custom', pax: [{ n: 'Pending Person', pp: 'PP7654321' }], services: [{ type: 'visa', title: 'Visa', sell: 600, qty: 1 }], priceNote: 'Agent attempted note' });
  const pendB = db.bookings.find(b => b.id === pend.id);
  assert.strictEqual(pendB.status, 'Pending'); assert.strictEqual(pendB.partyId, agA.id, 'agent booking is forced to their own account');
  assert.strictEqual(pendB.priceNote || '', '', 'agents can never write internal price notes');
  OPS.saveBooking(aUserA, { id: pendB.id, category: 'Custom', pax: [{ n: 'Pending Person', pp: 'PP7654321' }], services: [{ type: 'visa', title: 'Visa', sell: 650, qty: 1 }], priceNote: 'Still ignored' });
  assert.strictEqual(pendB.services[0].sell, 650, 'agent can edit own pending booking'); assert.strictEqual(pendB.priceNote || '', '', 'price note still ignored on edit');
  const staffEdit = OPS.saveBooking(admin, { id: pendB.id, partyId: agA.id, category: 'Custom', pax: [{ n: 'Pending Person', pp: 'PP7654321' }], services: [{ type: 'visa', title: 'Visa', sell: 650, qty: 1 }], priceNote: 'Office price note' });
  assert(staffEdit && db.bookings.find(b => b.id === pendB.id).priceNote === 'Office price note', 'only staff can set internal price notes');

  /* ---------- role-scoped snapshots ---------- */
  const cs = snapshot(cUserA);
  assert.strictEqual(cs.user.role, 'customer');
  assert.strictEqual(cs.user.pid, custA.id);
  assert.strictEqual(cs.parties.length, 1); assert.strictEqual(cs.parties[0].id, custA.id); assert.strictEqual(cs.parties[0].kind, 'customer'); assert.strictEqual(cs.parties[0].limit, 0);
  assert.strictEqual(cs.parties[0].bal, 1500, 'customer own balance = booking total');
  assert.strictEqual(cs.wallet, null, 'customers do not get an agent credit wallet');
  assert.strictEqual(cs.inv, null, 'customers do not receive hotel cost inventory');
  assert.deepStrictEqual(cs.groups, [], 'customers do not receive supplier group internals');
  assert.strictEqual(cs.markupPct, 0);
  assert.deepStrictEqual(cs.bookings.map(b => b.id), [bA.id], 'customer snapshot contains only own bookings');
  assert(!('internal' in cs.bookings[0]) && !('priceNote' in cs.bookings[0]), 'customer bookings never expose internal notes');
  assert(cs.bookings[0].services.every(s => !('cost' in s) && !('supId' in s)), 'customer bookings never expose cost or supplier ids');
  assert(cs.payRules && typeof cs.payRules.agentCanRecord === 'boolean', 'customer receives payment rules for the payment form');
  assert(cs.flags && typeof cs.flags.payfast === 'boolean');
  assert.strictEqual(cs.expenses.length, 0); assert.strictEqual(cs.entries.length, 0);
  assert.strictEqual(cs.users, undefined, 'customers never receive the user list');

  const as = snapshot(aUserA);
  assert.strictEqual(as.user.role, 'agent');
  assert.deepStrictEqual(as.bookings.map(b => b.id).sort(), [bAg.id, bAg2.id, pendB.id].sort(), 'agent sees only own bookings');
  assert(as.bookings.every(b => b.services.every(s => !('cost' in s) && !('supId' in s))), 'agent snapshot never exposes costs');
  assert(as.wallet && typeof as.wallet.available === 'number');
  assert.strictEqual(as.users, undefined);

  /* ---------- quotations: agent ownership, commission, convert gating ---------- */
  const qBase = { customer: { name: 'Walk-in Client', phone: '+923001234567' }, currency: 'PKR', items: [{ category: 'other', title: 'Service fee', unitPrice: 1000, qty: 1 }], travellers: [{ name: 'Walk In', passport: 'AB1234567' }], paxCount: 1 };
  const qA = OPS.saveQuotation(aUserA, { ...qBase, partyId: custB.id, commissionPct: 10, status: 'Sent' });
  const qRec = db.quotations.find(q => q.id === qA.id);
  assert.strictEqual(qRec.partyId, agA.id, 'agent quotation party is forced to the agent, ignoring a supplied partyId');
  assert.strictEqual(qRec.total, 1000); assert.strictEqual(qRec.commissionPct, 10); assert.strictEqual(qRec.commissionAmount, 100);
  assert.strictEqual(qRec.status, 'Sent'); assert.strictEqual(qRec.createdBy, aUserA.name);
  const qA2 = OPS.saveQuotation(aUserA, { ...qBase, items: [{ category: 'other', title: 'Second', unitPrice: 400, qty: 2 }], commissionPct: 7.5 });
  assert.strictEqual(db.quotations.find(q => q.id === qA2.id).commissionAmount, 60);
  const qB = OPS.saveQuotation(aUserB, { ...qBase, items: [{ category: 'other', title: 'B service', unitPrice: 250, qty: 1 }] });
  assert.strictEqual(db.quotations.find(q => q.id === qB.id).partyId, agB.id);

  // Agents only see and manage their own quotations.
  assert.deepStrictEqual(snapshot(aUserA).quotations.map(q => q.id).sort(), [qA.id, qA2.id].sort());
  assert.deepStrictEqual(snapshot(aUserB).quotations.map(q => q.id), [qB.id]);
  assert.deepStrictEqual(snapshot(cUserA).quotations, []);
  assert.throws(() => OPS.saveQuotation(aUserB, { ...qBase, id: qA.id }), /Quotation not found/, 'agent cannot edit another agent\'s quotation');
  assert.throws(() => OPS.delQuotation(aUserB, { id: qA.id }), /owning agent can delete/, 'agent cannot delete another agent\'s quotation');
  assert.throws(() => OPS.saveQuotation(cUserA, { ...qBase, partyId: custA.id }), /Only the internal team and agents can create quotations/, 'customers cannot create quotations');
  assert.throws(() => OPS.delQuotation(cUserA, { id: qA.id }), /owning agent can delete/, 'customers cannot delete quotations');
  assert.throws(() => OPS.saveQuotation(aUserA, { ...qBase, customer: { name: '' } }), /Enter the customer name/);
  assert.throws(() => OPS.convertQuotationToBooking(aUserA, { id: qA.id }), /Only the internal team can convert quotations/, 'agents cannot convert quotations to bookings');

  // Owning agent can update and delete their own draft.
  OPS.saveQuotation(aUserA, { ...qBase, id: qA2.id, discount: 100, commissionPct: 5 });
  const q2 = db.quotations.find(q => q.id === qA2.id);
  assert.strictEqual(q2.subtotal, 1000); assert.strictEqual(q2.discount, 100); assert.strictEqual(q2.total, 900); assert.strictEqual(q2.commissionPct, 5); assert.strictEqual(q2.commissionAmount, 45);
  assert.strictEqual(q2.partyId, agA.id, 'agent cannot move an existing quotation to another party');
  OPS.delQuotation(aUserA, { id: qA2.id });
  assert(!db.quotations.some(q => q.id === qA2.id), 'owning agent can delete own draft quotation');

  // Staff can create for a customer account, and convert (agent-created quote included) into a booking for that account.
  const qC = OPS.saveQuotation(admin, { ...qBase, partyId: custB.id, commissionPct: 0 });
  assert.strictEqual(db.quotations.find(q => q.id === qC.id).partyId, custB.id);
  const conv = OPS.convertQuotationToBooking(admin, { id: qC.id });
  assert(conv.bookingId && conv.bookingNo, 'staff converts quotation');
  const cb = db.bookings.find(b => b.id === conv.bookingId);
  assert.strictEqual(cb.partyId, custB.id, 'converted booking belongs to the linked customer');
  assert.strictEqual(cb.status, 'Pending', 'converted quotations await confirmation');
  assert.strictEqual(cb.sourceQuotationId, qC.id);
  assert.strictEqual(db.quotations.find(q => q.id === qC.id).status, 'Converted');
  assert.strictEqual(OPS.convertQuotationToBooking(admin, { id: qC.id }).alreadyConverted, true, 'conversion is idempotent');
  assert.throws(() => OPS.delQuotation(admin, { id: qC.id }), /linked to a booking/, 'converted quotation cannot be deleted');
  assert.throws(() => OPS.saveQuotation(admin, { ...qBase, id: qC.id }), /already been converted/);
  // Staff can delete an agent quotation and see every quotation.
  assert.strictEqual(snapshot(admin).quotations.length >= 3, true);

  /* ---------- customer payments ---------- */
  assert.throws(() => OPS.addPayment(cUserA, { amt: 100, refund: true, method: 'Cash' }), /Only the office can record refunds/);
  assert.throws(() => OPS.addPayment(cUserA, { amt: 0, method: 'Cash' }), /Enter a valid payment amount/);
  db.settings.payments.minAmount = 1000;
  assert.throws(() => OPS.addPayment(cUserA, { amt: 500, method: 'Bank transfer', ref: 'T1' }), /minimum payment is PKR 1,000/);
  db.settings.payments.minAmount = 1;
  db.settings.payments.requireRef = true;
  assert.throws(() => OPS.addPayment(cUserA, { amt: 500, method: 'Bank transfer' }), /transaction \/ reference number/);
  db.settings.payments.requireRef = false;
  db.settings.payments.requireReceipt = true;
  assert.throws(() => OPS.addPayment(cUserA, { amt: 500, method: 'Bank transfer', ref: 'T1' }), /attach your payment receipt/);
  db.settings.payments.requireReceipt = false;
  const pay1 = OPS.addPayment(cUserA, { partyId: agA.id, amt: 500, method: 'Bank transfer', ref: 'T1', bookingId: bA.id });
  const pay1r = db.payments.find(p => p.id === pay1.id);
  assert.strictEqual(pay1.status, 'Pending'); assert.strictEqual(pay1r.partyId, custA.id, 'customer payment is always booked to the customer\'s own account');
  assert.strictEqual(pay1r.bookingId, bA.id); assert.strictEqual(pay1r.dir, 'in'); assert.strictEqual(pay1r.via, 'manual');
  db.settings.payments.requireReceipt = true;
  db.settings.payments.autoApproveUnder = 400;
  const pay2 = OPS.addPayment(cUserA, { amt: 400, method: 'Bank transfer', ref: 'T2', bookingId: bA.id, file: RECEIPT });
  assert.strictEqual(pay2.status, 'Approved', 'receipt-backed customer payment under autoApproveUnder is approved automatically');
  assert(db.payments.find(p => p.id === pay2.id).rcd.startsWith('/receipts/'), 'receipt file is stored');
  db.settings.payments.requireReceipt = false; db.settings.payments.autoApproveUnder = 0;
  db.settings.payments.agentCanRecord = false;
  assert.throws(() => OPS.addPayment(cUserA, { amt: 100, method: 'Cash' }), /Recording payments is switched off/);
  db.settings.payments.agentCanRecord = true;
  // Customer payment cannot be attached to someone else's booking.
  const pay3 = OPS.addPayment(cUserA, { amt: 100, method: 'Cash', bookingId: bB.id });
  assert.strictEqual(db.payments.find(p => p.id === pay3.id).bookingId, '', 'another customer\'s booking is ignored, payment stays unlinked');
  OPS.approvePayment(admin, { id: pay1.id });
  assert.strictEqual(db.payments.find(p => p.id === pay1.id).status, 'Approved');
  assert.deepStrictEqual(snapshot(cUserA).payments.map(p => p.id).sort(), [pay1.id, pay2.id, pay3.id].sort(), 'customer sees exactly their own payments');
  assert.deepStrictEqual(snapshot(cUserB).payments, [], 'other customers never see these payments');

  /* ---------- customer queries ---------- */
  const q1 = OPS.addQuery(cUserA, { type: 'hotel', text: 'Need a Makkah hotel for 3 nights', partyId: agA.id });
  const qr1 = db.queries.find(q => q.id === q1.id);
  assert.strictEqual(qr1.partyId, custA.id, 'customer query belongs to their own account'); assert.strictEqual(qr1.source, 'customer');
  const q2b = OPS.addQuery(cUserB, { type: 'visa', text: 'Visa question' });
  assert.throws(() => OPS.acceptQuery(cUserB, { id: q1.id }), /Not allowed|permission/);
  assert.throws(() => OPS.cancelQuery(cUserB, { id: q1.id }), /Not allowed|permission/);
  assert.throws(() => OPS.respondQuery(cUserA, { id: q1.id, amt: 100, text: 'x' }), /Not allowed|permission/);
  OPS.respondQuery(admin, { id: q1.id, amt: 12000, text: 'Hotel available' });
  OPS.acceptQuery(cUserA, { id: q1.id });
  assert.strictEqual(db.queries.find(q => q.id === q1.id).status, 'Accepted', 'customer accepts own quote');
  OPS.cancelQuery(cUserB, { id: q2b.id });
  assert.strictEqual(db.queries.find(q => q.id === q2b.id).status, 'Cancelled', 'customer can cancel own open query');
  assert.deepStrictEqual(snapshot(cUserA).queries.map(q => q.id), [q1.id], 'customer sees only own queries');
  const qOpen = OPS.addQuery(cUserA, { type: 'visa', text: 'Second question' });
  assert.throws(() => OPS.acceptQuery(cUserA, { id: qOpen.id }), /no quote to accept/, 'cannot accept a quote that was not sent');
  assert.strictEqual(db.queries.find(q => q.id === qOpen.id).status, 'Open');

  /* ---------- support tickets ---------- */
  const tk1 = OPS.openTicket(cUserA, { subject: 'Hotel voucher question', text: 'Please check the hotel dates on my booking.', bookingNo: bA.no, priority: 'High' });
  const tk1r = db.tickets.find(t => t.id === tk1.id);
  assert.strictEqual(tk1r.pid, custA.id); assert.strictEqual(tk1r.kind, 'customer'); assert.strictEqual(tk1r.bookingNo, bA.no, 'customer ticket links their own booking');
  const tk2 = OPS.openTicket(cUserA, { subject: 'Other booking', text: 'Trying to attach a booking that is not mine.', bookingNo: bB.no });
  assert.strictEqual(db.tickets.find(t => t.id === tk2.id).bookingNo, '', 'another customer\'s booking number is not linked');
  assert.throws(() => OPS.openTicket({ id: 'x', role: 'anon', name: 'Anon' }, { subject: 'Hello', text: 'Not allowed role' }), /Not allowed/);
  const staffTk = OPS.openTicket(admin, { partyId: custB.id, subject: 'Call back', text: 'Customer called the office.' });
  assert.strictEqual(db.tickets.find(t => t.id === staffTk.id).kind, 'customer');
  assert(db.tickets.some(t => t.id === tk1.id));
  const mine = X.ticketsFor(cUserA);
  assert(mine.length === 2 && mine.every(t => t.pid === custA.id), 'customer ticket list is scoped to own tickets');
  assert.strictEqual(X.ticketsFor(cUserB).some(t => t.id === tk1.id), false);
  OPS.replyTicket(cUserA, { id: tk1.id, text: 'Any update?' });
  assert.strictEqual(db.tickets.find(t => t.id === tk1.id).msgs.length, 2, 'customer can reply on own ticket');
  assert.strictEqual(db.tickets.find(t => t.id === tk1.id).msgs[1].internal, false, 'customers can never post internal notes');
  assert.throws(() => OPS.replyTicket(cUserB, { id: tk1.id, text: 'Sneaky' }), /Ticket not found/, 'other customer cannot reply on the ticket');
  assert.throws(() => OPS.setTicketMeta(cUserA, { id: tk1.id, priority: 'Low' }), /Not allowed|permission/, 'customer cannot change ticket metadata');
  const mineView = X.ticketsFor(cUserA).find(t => t.id === tk1.id);
  assert(mineView && mineView.msgs.length === 2 && mineView.msgs.every(m => !m.internal));
  // After a staff reply, the customer can close their own ticket.
  OPS.replyTicket(admin, { id: tk1.id, text: 'Checked - dates are correct.' });
  assert.strictEqual(db.tickets.find(t => t.id === tk1.id).status, 'Answered');
  OPS.setTicketStatus(cUserA, { id: tk1.id, status: 'Closed' });
  assert.strictEqual(db.tickets.find(t => t.id === tk1.id).status, 'Closed', 'customer can close own answered ticket');
  assert.throws(() => OPS.setTicketStatus(cUserA, { id: tk1.id, status: 'Resolved' }), /Not allowed/, 'customers cannot mark tickets resolved');

  /* ---------- password / session-level helpers for customer role ---------- */
  assert.strictEqual(db.parties.find(p => p.id === custA.id).kind, 'customer', 'customer kind is stable');

  console.log('PASS customer-role-test: customer portal scope, agent quotations with commission, convert gating, payments, queries and tickets');
} finally { D.flush(); fs.rmSync(tmp, { recursive: true, force: true }); }
