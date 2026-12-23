'use strict';
/**
 * Accounting. Ledgers are derived live from bookings, payments and journal entries,
 * so every change (edit a booking, change a supplier, cancel) is reflected instantly.
 *  - agent / customer ledger:  balance = what they owe us   (debit - credit)
 *  - supplier ledger:          balance = what we owe them   (credit - debit)
 *
 * Refund payments (payment.refund === true) reverse the normal payment direction:
 *  - refund to an agent / customer: debit  (reduces their advance / increases what they owe)
 *  - refund from a supplier:        credit (reduces what we owe them)
 */
const { db } = require('./db');

const lineSell = s => Math.round((+s.sell || 0) * (+s.qty || 1));
const lineCost = s => Math.round((+s.cost || 0) * (+s.qty || 1));
const bookingSell = b => b.services.reduce((t, s) => t + lineSell(s), 0);
const bookingCost = b => b.services.reduce((t, s) => t + lineCost(s), 0);

const svcLabel = s => ({ visa: 'Visa', hotel: 'Hotel', transport: 'Transport', flight: 'Flight', package: 'Package', other: 'Service' }[s.type] || 'Service') + ' - ' + (s.title || '');

const isApproved = x => x && x.status === 'Approved' && !x.travelportOrderId;

/** Financial profile of a single booking: charged, received, refunded, pending, net paid, outstanding and a human status. */
function bookingFinance(b) {
  if (!b) return { total: 0, received: 0, refunded: 0, pending: 0, net: 0, outstanding: 0, refundDue: 0, status: 'Not found' };
  const total = bookingSell(b);
  const pays = db.payments.filter(x => x.bookingId === b.id && !x.travelportOrderId);
  const received = pays.filter(x => x.status === 'Approved' && !x.refund).reduce((t, x) => t + (+x.amt || 0), 0);
  const refunded = pays.filter(x => x.status === 'Approved' && x.refund).reduce((t, x) => t + (+x.amt || 0), 0);
  const pending = pays.filter(x => x.status === 'Pending' && !x.refund).reduce((t, x) => t + (+x.amt || 0), 0);
  const net = received - refunded;
  const cancelled = b.status === 'Cancelled';
  const outstanding = cancelled ? 0 : Math.max(0, total - net);
  const refundDue = cancelled ? Math.max(0, net) : 0;
  let status;
  if (cancelled) status = net > 0 ? 'Refund due' : 'Cancelled';
  else if (total <= 0) status = 'No charge';
  else if (net <= 0) status = 'Unpaid';
  else if (net < total) status = 'Part paid';
  else if (net > total) status = 'Overpaid';
  else status = 'Paid';
  return { total, received, refunded, pending, net, outstanding, refundDue, status };
}

function ledger(pid) {
  const p = db.parties.find(x => x.id == pid);
  if (!p) return [];
  const sup = p.kind === 'supplier', rows = [];
  if (p.opening) rows.push({ d: p.created || '0000-00-00', ref: '', t: 'Opening balance', dr: p.opening > 0 && !sup ? p.opening : (p.opening < 0 && sup ? -p.opening : 0), cr: p.opening > 0 && sup ? p.opening : (p.opening < 0 && !sup ? -p.opening : 0), k: 'opening' });
  if (!sup) {
    db.bookings.filter(b => b.partyId == pid).forEach(b => {
      const tot = bookingSell(b);
      rows.push({ d: b.created, ref: b.no, bid: b.id, t: `Booking ${b.no} - ${b.pax[0] ? b.pax[0].n : ''}${b.pax.length > 1 ? ' +' + (b.pax.length - 1) : ''} (${b.category})`, dr: tot, cr: 0, k: 'booking' });
      if (b.status === 'Cancelled') rows.push({ d: b.cdate || b.created, ref: b.no, bid: b.id, t: `Cancellation reversal ${b.no}`, dr: 0, cr: tot, k: 'cancel' });
    });
  } else {
    db.bookings.forEach(b => {
      const mine = b.services.filter(s => s.supId == pid && lineCost(s));
      if (!mine.length) return;
      const tot = mine.reduce((t, s) => t + lineCost(s), 0), what = mine.map(svcLabel).join('; ');
      rows.push({ d: b.created, ref: b.no, bid: b.id, t: `${b.no} - ${what}`.slice(0, 160), dr: 0, cr: tot, k: 'booking' });
      if (b.status === 'Cancelled') rows.push({ d: b.cdate || b.created, ref: b.no, bid: b.id, t: `Cancellation reversal ${b.no}`, dr: tot, cr: 0, k: 'cancel' });
    });
  }
  db.payments.filter(x => x.partyId == pid && isApproved(x)).forEach(x => {
    const refund = !!x.refund;
    const label = refund ? (sup ? 'Refund received' : 'Refund paid') : (sup ? 'Payment' : 'Receipt');
    const t = label + ' - ' + (x.method || 'Cash') + (x.ref ? ' (' + x.ref + ')' : '') + (x.note ? ' - ' + x.note : '');
    // Non-supplier: payment = credit, refund = debit. Supplier: payment = debit, refund = credit.
    const debit = sup ? !refund : refund;
    rows.push(debit
      ? { d: x.date, ref: x.id, t, dr: x.amt, cr: 0, k: refund ? 'refund' : 'payment', pid: x.id }
      : { d: x.date, ref: x.id, t, dr: 0, cr: x.amt, k: refund ? 'refund' : 'payment', pid: x.id });
  });
  db.entries.filter(e => e.partyId == pid).forEach(e => rows.push({ d: e.date, ref: e.id, t: e.t, dr: e.dr, cr: e.cr, k: 'journal', eid: e.id }));
  rows.forEach((r, i) => { r.i = i; });
  rows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.i - b.i));
  let bal = 0;
  rows.forEach(r => { bal += sup ? r.cr - r.dr : r.dr - r.cr; r.bal = bal; delete r.i; });
  return rows;
}
const balance = pid => { const l = ledger(pid); return l.length ? l[l.length - 1].bal : 0; };

/** Agent's spendable position. available = credit limit - outstanding (advance deposits increase it). */
function wallet(pid) {
  const p = db.parties.find(x => x.id == pid), bal = balance(pid), limit = p ? p.limit || 0 : 0;
  const pending = db.payments.filter(x => x.partyId == pid && x.status === 'Pending' && !x.travelportOrderId && !x.refund).reduce((t, x) => t + x.amt, 0);
  return { balance: bal, limit, available: limit - bal, pending };
}

/** Date-to-date account statement: opening balance brought forward, period movement rows, closing balance. */
function statement(pid, opts) {
  const o = opts || {};
  const day = v => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : '');
  const from = day(o.from), to = day(o.to);
  const p = db.parties.find(x => x.id == pid);
  if (!p) return { party: null, kind: '', from, to, opening: 0, closing: 0, dr: 0, cr: 0, rows: [], count: 0 };
  const all = ledger(pid), sup = p.kind === 'supplier', sign = r => (sup ? (r.cr || 0) - (r.dr || 0) : (r.dr || 0) - (r.cr || 0));
  let opening = 0, bal = opening, dr = 0, cr = 0;
  const rows = [];
  all.forEach(r => {
    const d = String(r.d || '').slice(0, 10);
    if (from && d < from) { opening += sign(r); bal = opening; return; }
    if (to && d > to) return;
    rows.push({ ...r });
  });
  bal = opening;
  rows.forEach((r, i) => { bal += sign(r); dr += r.dr || 0; cr += r.cr || 0; r.bal = bal; r.n = i + 1; });
  return { party: { id: p.id, kind: p.kind, name: p.name, phone: p.phone, email: p.email, city: p.city, address: p.address, limit: p.limit, opening: p.opening }, kind: p.kind, from, to, opening, closing: bal, dr, cr, rows, count: rows.length };
}

/** Per-booking ledger: every service charge, cancellation reversal, payment and refund with a running balance. */
function bookingLedger(bid) {
  const b = db.bookings.find(x => x.id === bid || x.no === bid);
  if (!b) return null;
  const p = db.parties.find(x => x.id == b.partyId) || {};
  const rows = [];
  (b.services || []).forEach(s => rows.push({ d: b.created, ref: b.no, sid: s.id, t: svcLabel(s) + (s.qty > 1 ? ' x' + s.qty : ''), dr: lineSell(s), cr: 0, k: 'service' }));
  if (b.status === 'Cancelled') rows.push({ d: b.cdate || b.created, ref: b.no, t: 'Cancellation reversal ' + b.no, dr: 0, cr: bookingSell(b), k: 'cancel' });
  db.payments.filter(x => x.bookingId === b.id && isApproved(x)).forEach(x => {
    const t = (x.refund ? 'Refund' : 'Payment') + ' - ' + (x.method || 'Cash') + (x.ref ? ' (' + x.ref + ')' : '') + (x.note ? ' - ' + x.note : '');
    rows.push(x.refund
      ? { d: x.date, ref: x.id, t, dr: x.amt, cr: 0, k: 'refund', pid: x.id }
      : { d: x.date, ref: x.id, t, dr: 0, cr: x.amt, k: 'payment', pid: x.id });
  });
  rows.forEach((r, i) => { r.i = i; });
  rows.sort((a, c) => (a.d < c.d ? -1 : a.d > c.d ? 1 : a.i - c.i));
  let bal = 0;
  rows.forEach((r, i) => { bal += (r.dr || 0) - (r.cr || 0); r.bal = bal; r.n = i + 1; delete r.i; });
  return {
    booking: { id: b.id, no: b.no, partyId: b.partyId, partyName: p.name || '', partyKind: p.kind || '', status: b.status, created: b.created, cdate: b.cdate || '', from: b.from || '', to: b.to || '', category: b.category || '', lead: (b.pax && b.pax[0] && b.pax[0].n) || '', paxCount: (b.pax || []).length },
    finance: bookingFinance(b), rows, closing: bal
  };
}

module.exports = { ledger, balance, wallet, statement, bookingLedger, bookingFinance, lineSell, lineCost, bookingSell, bookingCost, svcLabel };
