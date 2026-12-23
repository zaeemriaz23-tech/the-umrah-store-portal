'use strict';
// Isolated ledger / booking-finance / refund / date-range statement tests. Never touches production data.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tus-finance-'));
process.env.DATA_DIR = tmp;
process.env.CRM_TEST_MODE = '1';
process.env.NODE_ENV = 'test';
for (const k of Object.keys(process.env)) if (/^(DB_|MYSQL_|DATABASE_URL$)/.test(k)) delete process.env[k];
const D = require('../lib/db');
const { db } = D;
const { OPS } = require('../lib/ops');
const L = require('../lib/ledger');
const { snapshot } = require('../lib/state');

const admin = { id: 'admin', role: 'admin', name: 'Administrator' };
const STAFF_USER = { id: 'st-approve', role: 'staff', name: 'Finance Desk', grants: ['payments.approve'] };
const STAFF_NOAPPROVE = { id: 'st-basic', role: 'staff', name: 'Front Desk', grants: [] };
const adminU = u => ({ ...u });
let n = 0;
const mkBooking = (partyId, services, extra) => {
  n += 1;
  const r = OPS.saveBooking(admin, { confirm: true, partyId, category: 'Custom', pax: [{ n: 'Pilgrim ' + n, pp: 'FP' + String(1000000 + n) }], services, ...(extra || {}) });
  return db.bookings.find(b => b.id === r.id);
};
const mkPay = (u, p) => OPS.addPayment(u, { method: 'Cash', date: '2030-01-10', ...p });
const payRow = id => db.payments.find(p => p.id === id);

try {
  assert.strictEqual(snapshot(admin).user.role, 'admin');
  db.settings.payments.agentCanRecord = true;
  db.settings.payments.requireReceipt = false;
  db.settings.payments.requireRef = false;
  db.settings.payments.autoApproveUnder = 0;
  db.settings.payments.minAmount = 1;

  /* ---------- fixtures: agent, customer, supplier ---------- */
  db.parties.push({ id: 2001, kind: 'agent', name: 'Ledger Travels', active: true, opening: 0, limit: 5000000, created: '2020-01-01' });
  db.parties.push({ id: 2002, kind: 'supplier', name: 'Makkah Hotels Co', active: true, opening: 0, created: '2020-01-01' });
  db.parties.push({ id: 2003, kind: 'customer', name: 'Walk-in Customer', active: true, opening: 0, created: '2020-01-01' });
  const agent = { id: 'u-agent', role: 'agent', pid: 2001, name: 'Agent One' };
  const customer = { id: 'u-cust', role: 'customer', pid: 2003, name: 'Customer One' };
  const supplier = { id: 'u-supplier', role: 'supplier', pid: 2002, name: 'Supplier One' };

  /* ---------- 1. booking finance lifecycle ---------- */
  const b1 = mkBooking(2001, [{ type: 'hotel', title: 'Makkah Hotel 5 nights', sell: 1000, qty: 1, from: '2030-01-01', to: '2030-01-06' }]);
  let f = L.bookingFinance(b1);
  assert.strictEqual(f.total, 1000); assert.strictEqual(f.received, 0); assert.strictEqual(f.outstanding, 1000); assert.strictEqual(f.status, 'Unpaid');
  assert.strictEqual(f.net, 0); assert.strictEqual(f.refunded, 0); assert.strictEqual(f.refundDue, 0);

  const p1 = mkPay(admin, { partyId: 2001, amt: 400, date: '2030-01-10', bookingId: b1.id, ref: 'TRX-1' });
  assert.strictEqual(p1.status, 'Approved', 'administrator payments approve immediately');
  f = L.bookingFinance(b1);
  assert.strictEqual(f.received, 400); assert.strictEqual(f.outstanding, 600); assert.strictEqual(f.status, 'Part paid'); assert.strictEqual(f.net, 400);

  const p2 = mkPay(admin, { partyId: 2001, amt: 600, date: '2030-02-05', bookingId: b1.id, ref: 'TRX-2' });
  f = L.bookingFinance(b1);
  assert.strictEqual(f.received, 1000); assert.strictEqual(f.outstanding, 0); assert.strictEqual(f.status, 'Paid');

  const over = mkPay(admin, { partyId: 2001, amt: 50, date: '2030-02-06', bookingId: b1.id });
  assert.strictEqual(over.status, 'Approved');
  f = L.bookingFinance(b1);
  assert.strictEqual(f.net, 1050); assert.strictEqual(f.status, 'Overpaid'); assert.strictEqual(f.outstanding, 0);
  OPS.delPayment(admin, { id: over.id });

  /* ---------- 2. refunds: cap, approval, ledger direction ---------- */
  assert.throws(() => OPS.addPayment(agent, { partyId: 2001, amt: 100, refund: true, bookingId: b1.id }), /Only the office can record refunds/);
  assert.throws(() => OPS.addPayment(admin, { partyId: 2001, amt: 1200, refund: true, bookingId: b1.id, method: 'Cash' }), /cannot exceed the net amount received/);
  assert.throws(() => OPS.addPayment(admin, { partyId: 2001, amt: 100, refund: true, bookingId: 'does-not-exist', method: 'Cash' }), /Select a booking that belongs to this account/);

  const r1 = mkPay(admin, { partyId: 2001, amt: 300, date: '2030-02-10', bookingId: b1.id, refund: true, method: 'Bank transfer', ref: 'RF-1', note: 'Hotel shortened' });
  assert.strictEqual(r1.refund, true); assert.strictEqual(r1.status, 'Approved', 'refund by administrator auto-approves');
  const rr = payRow(r1.id);
  assert.strictEqual(rr.dir, 'out'); assert.strictEqual(rr.refund, true);
  f = L.bookingFinance(b1);
  assert.strictEqual(f.received, 1000); assert.strictEqual(f.refunded, 300); assert.strictEqual(f.net, 700); assert.strictEqual(f.outstanding, 300); assert.strictEqual(f.status, 'Part paid');

  let bl = L.bookingLedger(b1.id);
  assert.strictEqual(bl.finance.refunded, 300); assert.strictEqual(bl.closing, 300, 'booking closing balance equals outstanding');
  assert.strictEqual(bl.rows.length, 4);
  const refundRow = bl.rows.find(r => r.k === 'refund');
  assert(refundRow && refundRow.dr === 300 && refundRow.cr === 0, 'refund to agent is a debit on the booking ledger');
  assert(/^Refund - Bank transfer/.test(refundRow.t));
  assert.deepStrictEqual(bl.rows.map(r => r.n), [1, 2, 3, 4]);
  assert.deepStrictEqual(bl.rows.map(r => r.bal), [1000, 600, 0, 300]);

  /* ---------- 3. pending refunds do not move balances until approved ---------- */
  const pend = mkPay(STAFF_NOAPPROVE, { partyId: 2001, amt: 100, date: '2030-02-11', bookingId: b1.id, refund: true, method: 'Cash' });
  assert.strictEqual(pend.status, 'Pending', 'staff without payments.approve cannot auto-approve a refund');
  f = L.bookingFinance(b1);
  assert.strictEqual(f.refunded, 300, 'pending refund is excluded from refunded total');
  assert.strictEqual(f.pending, 0, 'pending refunds are not counted as incoming pending payments');
  assert.strictEqual(f.net, 700);
  assert.strictEqual(L.balance(2001), 300 + 0, 'pending refund not in ledger yet');
  const wBefore = L.wallet(2001);
  assert(wBefore.pending >= 0);
  OPS.approvePayment(STAFF_USER, { id: pend.id });
  f = L.bookingFinance(b1);
  assert.strictEqual(f.refunded, 400); assert.strictEqual(f.net, 600); assert.strictEqual(f.outstanding, 400);
  assert.strictEqual(L.balance(2001), 400);

  /* ---------- 4. date-to-date statement with opening / closing ---------- */
  // Reset to a clean account for deterministic statement figures.
  db.parties.push({ id: 2004, kind: 'agent', name: 'Statement Travels', active: true, opening: 250, limit: 1000000, created: '2020-01-01' });
  const b4 = mkBooking(2004, [{ type: 'visa', title: 'Umrah Visa', sell: 1000, qty: 1 }]); // created today (before 2030)
  const sp1 = mkPay(admin, { partyId: 2004, amt: 400, date: '2030-01-10', bookingId: b4.id });
  const sp2 = mkPay(admin, { partyId: 2004, amt: 600, date: '2030-02-05', bookingId: b4.id });
  const sr1 = mkPay(admin, { partyId: 2004, amt: 150, date: '2030-02-15', bookingId: b4.id, refund: true, method: 'Bank transfer' });

  const jan = L.statement(2004, { from: '2030-01-01', to: '2030-01-31' });
  assert.strictEqual(jan.kind, 'agent'); assert.strictEqual(jan.from, '2030-01-01'); assert.strictEqual(jan.to, '2030-01-31');
  assert.strictEqual(jan.opening, 1250, 'opening = opening balance + booking created before the period');
  assert.strictEqual(jan.dr, 0); assert.strictEqual(jan.cr, 400); assert.strictEqual(jan.closing, 850); assert.strictEqual(jan.count, 1);
  assert.strictEqual(jan.rows[0].k, 'payment'); assert.strictEqual(jan.rows[0].bal, 850); assert.strictEqual(jan.rows[0].n, 1);
  assert(jan.rows[0].pid === sp1.id, 'statement rows carry the payment id for receipt links');

  const feb = L.statement(2004, { from: '2030-02-01', to: '2030-02-28' });
  assert.strictEqual(feb.opening, jan.closing, 'next period opens at previous closing');
  assert.strictEqual(feb.cr, 600); assert.strictEqual(feb.dr, 150); assert.strictEqual(feb.closing, 400); assert.strictEqual(feb.count, 2);
  assert.deepStrictEqual(feb.rows.map(r => r.k), ['payment', 'refund']);
  assert.strictEqual(feb.rows[1].t.startsWith('Refund paid'), true);
  assert.deepStrictEqual(feb.rows.map(r => r.n), [1, 2]); assert.deepStrictEqual(feb.rows.map(r => r.bal), [250, 400]);

  const all = L.statement(2004);
  assert.strictEqual(all.from, ''); assert.strictEqual(all.to, '');
  assert.strictEqual(all.opening, 0); assert.strictEqual(all.closing, L.balance(2004), 'full-period closing equals ledger balance');
  assert.strictEqual(all.closing, 400); assert.strictEqual(all.count, 5, 'opening row + booking + 2 payments + refund');
  assert.strictEqual(all.rows[0].k, 'opening'); assert.strictEqual(all.rows[0].dr, 250);

  const untilJan = L.statement(2004, { to: '2030-01-31' });
  assert.strictEqual(untilJan.opening, 0); assert.strictEqual(untilJan.closing, 850); assert.strictEqual(untilJan.count, 3);
  const empty = L.statement(2004, { from: '2031-01-01', to: '2031-01-31' });
  assert.strictEqual(empty.count, 0); assert.strictEqual(empty.opening, 400); assert.strictEqual(empty.closing, 400); assert.strictEqual(empty.dr, 0); assert.strictEqual(empty.cr, 0);
  assert.strictEqual(L.statement(999999, { from: '2030-01-01' }).count, 0, 'unknown account returns an empty statement');

  /* ---------- 5. cancelled booking: refund due, reversal row ---------- */
  const b5 = mkBooking(2003, [{ type: 'package', title: 'Umrah Package', sell: 500, qty: 1 }]);
  const cp = mkPay(admin, { partyId: 2003, amt: 500, bookingId: b5.id });
  assert.strictEqual(L.bookingFinance(b5).status, 'Paid');
  OPS.setStatus(admin, { id: b5.id, status: 'Cancelled' });
  f = L.bookingFinance(b5);
  assert.strictEqual(f.outstanding, 0); assert.strictEqual(f.refundDue, 500); assert.strictEqual(f.status, 'Refund due');
  const cl = L.ledger(2003);
  assert(cl.some(r => r.k === 'cancel' && r.cr === 500), 'cancellation reversal credits the customer ledger');
  assert.strictEqual(L.balance(2003), -500, 'cancelled paid booking leaves a 500 credit until refunded');
  assert.throws(() => OPS.addPayment(admin, { partyId: 2003, amt: 600, refund: true, bookingId: b5.id, method: 'Cash' }), /cannot exceed the net amount received/);
  const cr1 = mkPay(admin, { partyId: 2003, amt: 200, date: '2030-02-16', refund: true, bookingId: b5.id, method: 'Bank transfer' });
  f = L.bookingFinance(b5);
  assert.strictEqual(f.refundDue, 300); assert.strictEqual(f.status, 'Refund due'); assert.strictEqual(f.net, 300);
  assert.throws(() => OPS.addPayment(admin, { partyId: 2003, amt: 400, refund: true, bookingId: b5.id, method: 'Cash' }), /cannot exceed the net amount received for this booking \(PKR 300\)/);
  mkPay(admin, { partyId: 2003, amt: 300, date: '2030-02-17', refund: true, bookingId: b5.id, method: 'Bank transfer' });
  f = L.bookingFinance(b5);
  assert.strictEqual(f.refundDue, 0); assert.strictEqual(f.net, 0); assert.strictEqual(f.status, 'Cancelled');
  assert.strictEqual(L.balance(2003), 0, 'full refund of a cancelled paid booking clears the credit');
  assert.throws(() => OPS.addPayment(admin, { partyId: 2003, amt: 10, refund: true, method: 'Cash' }), /cannot exceed the available credit/, 'no further refund once the credit is used');

  /* partial refund of a paid, still-active booking leaves the balance outstanding (original use case preserved) */
  const balBeforeB8 = L.balance(2001);
  const b8 = mkBooking(2001, [{ type: 'visa', title: 'Visa adjustment', sell: 1000, qty: 1 }]);
  mkPay(admin, { partyId: 2001, amt: 1000, date: '2030-02-18', bookingId: b8.id });
  assert.strictEqual(L.bookingFinance(b8).status, 'Paid');
  mkPay(admin, { partyId: 2001, amt: 300, date: '2030-02-19', refund: true, bookingId: b8.id, method: 'Cash' });
  f = L.bookingFinance(b8);
  assert.strictEqual(f.net, 700); assert.strictEqual(f.outstanding, 300); assert.strictEqual(f.status, 'Part paid');
  assert.strictEqual(L.balance(2001), balBeforeB8 + 300, 'agent owes the refunded portion again');

  /* mixed linked + unlinked refunds can never refund more than the credit held */
  db.parties.push({ id: 2005, kind: 'agent', name: 'Advance Travels', active: true, opening: -500, limit: 0, created: '2020-01-01' });
  db.parties.push({ id: 2006, kind: 'agent', name: 'Zero Credit Travels', active: true, opening: 0, limit: 0, created: '2020-01-01' });
  const b7 = mkBooking(2006, [{ type: 'other', title: 'Service', sell: 500, qty: 1 }]);
  mkPay(admin, { partyId: 2006, amt: 500, date: '2030-02-20', bookingId: b7.id });
  OPS.setStatus(admin, { id: b7.id, status: 'Cancelled' });
  assert.strictEqual(L.balance(2006), -500);
  mkPay(admin, { partyId: 2006, amt: 100, date: '2030-02-21', refund: true, method: 'Cash' }); // unlinked refund from the credit
  assert.strictEqual(L.balance(2006), -400);
  assert.throws(() => OPS.addPayment(admin, { partyId: 2006, amt: 500, refund: true, bookingId: b7.id, method: 'Cash' }), /already has PKR 100 refunded without a booking/, 'booking refund is limited after an unlinked refund');
  assert.throws(() => OPS.addPayment(admin, { partyId: 2006, amt: 450, refund: true, bookingId: b7.id, method: 'Cash' }), /The most that can be refunded on this booking is PKR 400/, 'unlinked refunds are subtracted from the booking cap');
  mkPay(admin, { partyId: 2006, amt: 400, date: '2030-02-22', refund: true, bookingId: b7.id, method: 'Cash' });
  assert.strictEqual(L.balance(2006), 0, 'total refunds never exceed the amount received');
  assert.throws(() => OPS.addPayment(admin, { partyId: 2006, amt: 1, refund: true, bookingId: b7.id, method: 'Cash' }), /refunded without a booking/);
  assert.throws(() => OPS.addPayment(admin, { partyId: 2006, amt: 1, refund: true, method: 'Cash' }), /cannot exceed the available credit on this account \(PKR 0\)/);
  const adv = mkPay(admin, { partyId: 2005, amt: 300, date: '2030-02-23', refund: true, method: 'Cash' });
  assert.strictEqual(adv.status, 'Approved');
  assert.strictEqual(L.balance(2005), -200, 'advance refund reduces the advance held');
  assert.throws(() => OPS.addPayment(admin, { partyId: 2005, amt: 201, refund: true, method: 'Cash' }), /cannot exceed the available credit on this account \(PKR 200\)/);
  mkPay(admin, { partyId: 2005, amt: 200, date: '2030-02-24', refund: true, method: 'Cash' });
  assert.strictEqual(L.balance(2005), 0);

  /* ---------- 6. customer payments: own account, pending, then approved ---------- */
  const cb = mkBooking(2003, [{ type: 'visa', title: 'Visa', sell: 800, qty: 1 }]);
  const cp1 = OPS.addPayment(customer, { partyId: 2001, amt: 300, bookingId: cb.id, method: 'Bank transfer', ref: 'CUST-1' });
  assert.strictEqual(cp1.status, 'Pending', 'customer payment waits for office approval');
  assert.strictEqual(payRow(cp1.id).partyId, 2003, 'customer cannot record a payment against another account');
  assert.strictEqual(payRow(cp1.id).bookingId, cb.id);
  f = L.bookingFinance(cb);
  assert.strictEqual(f.received, 0); assert.strictEqual(f.pending, 300); assert.strictEqual(f.outstanding, 800);
  assert.strictEqual(L.wallet(2003).pending >= 300, true, 'wallet reports pending receipts');
  db.settings.payments.agentCanRecord = false;
  assert.throws(() => OPS.addPayment(customer, { amt: 100, ref: 'X' }), /Recording payments is switched off/);
  db.settings.payments.agentCanRecord = true;
  OPS.approvePayment(admin, { id: cp1.id });
  f = L.bookingFinance(cb);
  assert.strictEqual(f.received, 300); assert.strictEqual(f.pending, 0); assert.strictEqual(f.outstanding, 500); assert.strictEqual(f.status, 'Part paid');
  db.settings.payments.autoApproveUnder = 500;
  const cp2 = OPS.addPayment(customer, { amt: 400, bookingId: cb.id, method: 'Bank transfer', ref: 'C-REF', file: { name: 'receipt.png', data: 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0]).toString('base64') } });
  assert.strictEqual(cp2.status, 'Approved', 'receipt-backed payment under autoApproveUnder approves automatically');
  db.settings.payments.autoApproveUnder = 0;
  f = L.bookingFinance(cb);
  assert.strictEqual(f.received, 700); assert.strictEqual(f.outstanding, 100); assert.strictEqual(f.status, 'Part paid');
  OPS.delPayment(admin, { id: cp2.id });
  OPS.delPayment(admin, { id: cp1.id });

  /* ---------- 7. supplier ledger: booking credit, payment debit, refund credit ---------- */
  const b6 = mkBooking(2004, [{ type: 'hotel', title: 'Madinah Hotel', sell: 900, qty: 1, cost: 600, supId: 2002, from: '2030-03-01', to: '2030-03-04' }]);
  const sl = L.ledger(2002);
  assert(sl.some(r => r.k === 'booking' && r.cr === 600), 'supplier booking cost is a credit');
  assert.strictEqual(L.balance(2002), 600, 'positive supplier balance = we owe the supplier');
  const spay = mkPay(admin, { partyId: 2002, amt: 600, date: '2030-02-10', bookingId: b6.id, method: 'Bank transfer' });
  assert.strictEqual(payRow(spay.id).dir, 'out');
  assert.strictEqual(L.balance(2002), 0);
  assert.throws(() => OPS.addPayment(supplier, { amt: 10, method: 'Cash' }), /Not allowed/, 'supplier logins cannot record payments');
  assert.throws(() => OPS.addPayment(admin, { partyId: 2002, amt: 700, refund: true, bookingId: b6.id, method: 'Cash' }), /cannot exceed the net amount paid to this supplier/);
  const sref = mkPay(admin, { partyId: 2002, amt: 200, date: '2030-02-12', refund: true, bookingId: b6.id, method: 'Bank transfer' });
  assert.strictEqual(payRow(sref.id).dir, 'in', 'refund from a supplier is money coming in');
  const sl2 = L.ledger(2002);
  const srefRow = sl2.find(r => r.k === 'refund');
  assert(srefRow && srefRow.cr === 200 && /^Refund received/.test(srefRow.t), 'refund from supplier is a credited "Refund received" row');
  assert.strictEqual(L.balance(2002), 200);
  assert.throws(() => OPS.addPayment(admin, { partyId: 2002, amt: 200, refund: true, method: 'Cash' }), /cannot exceed the advance we hold with this supplier/, 'no account-level refund while we still owe the supplier');
  mkPay(admin, { partyId: 2002, amt: 200, date: '2030-02-13', method: 'Bank transfer' }); // clears what we owed
  assert.strictEqual(L.balance(2002), 0);
  mkPay(admin, { partyId: 2002, amt: 300, date: '2030-02-14', method: 'Bank transfer' }); // prepayment / advance
  assert.strictEqual(L.balance(2002), -300);
  assert.throws(() => OPS.addPayment(admin, { partyId: 2002, amt: 301, refund: true, method: 'Cash' }), /cannot exceed the advance we hold with this supplier \(PKR 300\)/);
  mkPay(admin, { partyId: 2002, amt: 300, date: '2030-02-15', refund: true, method: 'Cash' });
  assert.strictEqual(L.balance(2002), 0, 'account-level supplier refund returns the unused advance');
  const supJan = L.statement(2002, { from: '2030-01-01', to: '2030-01-31' });
  assert.strictEqual(supJan.kind, 'supplier'); assert.strictEqual(supJan.rows.length, 0);
  assert.strictEqual(supJan.opening, 600, 'supplier opening is what we owed at period start');
  assert.strictEqual(supJan.closing, 600);
  const supFeb = L.statement(2002, { from: '2030-02-01', to: '2030-02-28' });
  assert.strictEqual(supFeb.opening, 600); assert.strictEqual(supFeb.dr, 1100); assert.strictEqual(supFeb.cr, 500); assert.strictEqual(supFeb.closing, 0);
  assert.deepStrictEqual(supFeb.rows.map(r => r.k), ['payment', 'refund', 'payment', 'payment', 'refund']);
  assert.strictEqual(L.statement(2002).closing, L.balance(2002));

  /* ---------- 8. preview snapshot exposes the same finance figures ---------- */
  const snap = snapshot(admin);
  assert(Array.isArray(snap.bookings) && snap.bookings.length >= 5);

  console.log('PASS finance-test: booking finance, refunds, pending approvals, date-range statements, cancellation and supplier ledger');
} finally { D.flush(); fs.rmSync(tmp, { recursive: true, force: true }); }
