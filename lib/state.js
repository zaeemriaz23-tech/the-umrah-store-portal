'use strict';
/** Role-scoped snapshot of the data the browser needs. Agents never receive costs or suppliers. */
const D = require('./db');
const { db, today } = D;
const L = require('./ledger');
const I = require('./integrations');
const Inv = require('./inventory');
const { isStaff } = require('./ops');
const PM = require('./perms');
const X = require('./extras');

function balances() {
  const m = {}; const add = (id, v) => { m[id] = (m[id] || 0) + v; };
  db.parties.forEach(p => { if (p.opening) add(p.id, p.opening); });
  db.bookings.forEach(b => {
    if (b.status === 'Cancelled') return;
    add(b.partyId, L.bookingSell(b));
    b.services.forEach(s => { if (s.supId) add(s.supId, L.lineCost(s)); });
  });
  db.payments.forEach(x => { if (x.status === 'Approved' && !x.travelportOrderId) add(x.partyId, x.refund ? x.amt : -x.amt); });
  db.entries.forEach(e => { const p = db.parties.find(y => y.id == e.partyId); if (p) add(p.id, p.kind === 'supplier' ? e.cr - e.dr : e.dr - e.cr); });
  return m;
}

const agentBooking = b => {
  // Internal notes, staff-only price notes and the full audit history never leave the office for agents or customers.
  const { internal, history, priceNote, ...r } = b;
  return { ...r, services: b.services.map(({ supId, cost, ...s }) => s), history: (history || []).map(h => ({ t: h.t, u: h.u, a: /^Edited/.test(h.a) ? 'Edited' : /^Supplier/.test(h.a) ? 'Service confirmed' : h.a })) };
};
const supplierBooking = (b, pid) => ({ id: b.id, no: b.no, category: b.category, status: b.status, pax: b.pax, from: b.from, to: b.to, created: b.created, notes: b.notes, services: b.services.filter(s => s.supId == pid).map(({ sell, ...s }) => s) });

function rawSnapshot(u) {
  const S = db.settings, t = today(), staff = !!u && isStaff(u);
  const out = {
    rev: db.rev, today: t, user: u ? { id: u.id, role: u.role, name: u.name, login: u.login, pid: u.pid, mustChange: !!u.mustChange, title: u.title || '', dept: u.dept || '' } : null,
    company: S.company, logoV: S.logoV || 0, airlineLogoV: S.airlineLogoV || 0, categories: S.categories, expenseCats: S.expenseCats, sla: S.sla, prefix: S.prefix
  };
  if (!u) return out;
  out.notifs = X.listFor(u); out.tickets = X.ticketsFor(u); out.fx = X.fxSnapshot(); out.tk = { cats: X.TK_CATS, pri: X.TK_PRI, stat: X.TK_STAT };
  if (staff && PM.can(u, 'support.reply')) out.supportStaff = db.users.filter(x => x.role === 'staff' || x.role === 'admin').map(x => ({ id: x.id, name: x.name }));
  out.groups = db.groups.filter(g => g.dep >= t).map(g => require('./groups').view(g, staff)).filter(Boolean);
  out.inv = staff ? Inv.snapshot() : Inv.publicSnapshot();
  const liveBank = (S.bank || []).filter(b => b.active !== false);
  out.bank = liveBank; out.payRules = { minAmount: S.payments.minAmount, requireReceipt: S.payments.requireReceipt, requireRef: S.payments.requireRef, methods: S.payments.methods, quickAmounts: S.payments.quickAmounts, instructions: S.payments.instructions, agentCanRecord: S.payments.agentCanRecord, autoApproveUnder: S.payments.autoApproveUnder, publicBankPage: S.payments.publicBankPage };
  out.flags = { payfast: I.pfConfigured(), search: !!I.travelportStatus().configured, travelport: I.travelportStatus(), ai: I.aiReady(), staffCanApprove: S.staffCanApprove, canApprove: u.role === 'admin' || (u.role === 'staff' && S.staffCanApprove), payfastEnv: S.payfast.env };
  const bal = balances();
  if (staff) {
    const can = k => PM.can(u, k), any = (...k) => PM.canAny(u, k);
    out.perms = u.role === 'admin' ? PM.ALL : [...PM.effective(u)];
    if (!can('groups.view')) out.groups = [];
    out.promos = can('promos.view') || can('promos.edit') ? require('./promos').adminList() : [];
    out.flags.aiAccess = u.role === 'admin' || can('assistant.groups') || can('assistant.use');
    out.flags.canApprove = can('bookings.approve');
    const costs = can('bookings.costs');
    const seeKind = {
      agent: any('agents.view', 'ledgers.agent.view', 'bookings.view', 'bookings.create', 'payments.view', 'payments.create', 'queries.view', 'queries.create', 'reports.view'),
      customer: any('customers.view', 'ledgers.agent.view', 'bookings.view', 'bookings.create', 'payments.view', 'payments.create', 'queries.view', 'queries.create', 'reports.view'),
      supplier: any('suppliers.view', 'ledgers.supplier.view', 'bookings.costs', 'payments.view', 'reports.view')
    };
    const ledKind = k => (k === 'supplier' ? can('ledgers.supplier.view') : can('ledgers.agent.view'));
    const manage = k => can((k === 'customer' ? 'customers' : k + 's') + '.edit');
    out.parties = db.parties.filter(p => seeKind[p.kind]).map(p => {
      const o = { id: p.id, kind: p.kind, name: p.name, phone: p.phone, email: p.email, city: p.city, address: p.address, notes: p.notes, active: p.active, created: p.created };
      if (ledKind(p.kind)) { o.bal = bal[p.id] || 0; o.limit = p.limit; o.opening = p.opening; } else if (p.kind === 'agent' && can('agents.edit')) o.limit = p.limit;
      if (can('payments.view')) o.pending = db.payments.filter(x => x.partyId == p.id && x.status === 'Pending').reduce((a, x) => a + x.amt, 0);
      if (manage(p.kind)) o.login = (db.users.find(x => x.pid == p.id) || {}).login || '';
      return o;
    });
    const stripCost = b => { const { internal, ...r } = b; return { ...r, services: b.services.map(({ supId, cost, ...x }) => x) }; };
    out.bookings = can('bookings.view') ? (costs ? db.bookings : db.bookings.map(stripCost)) : [];
    out.payments = can('payments.view') ? db.payments : [];
    out.paylinks = can('payments.view') ? db.paylinks : [];
    out.entries = db.entries.filter(e => { const p = db.parties.find(y => y.id == e.partyId); return p && ledKind(p.kind); });
    out.expenses = can('expenses.view') || can('reports.view') ? db.expenses : [];
    out.queries = can('queries.view') ? db.queries : [];
    out.quotations = can('quotations.view') ? db.quotations : [];
    out.vouchers = any('vouchers.view', 'bookings.view') ? db.vouchers : [];
    out.markupPct = S.markupPct; out.groupCostPct = costs ? S.groupCostPct : undefined;
    out.inv = any('rates.view', 'calculator.view', 'transport.view') ? Inv.snapshot() : Inv.publicSnapshot();
    if (!any('search.flights', 'search.hotels')) out.flags.search = false;
    out.bank = can('settings.banking') ? S.bank : (any('payments.view', 'payments.create', 'ledgers.agent.view') ? liveBank : []);
    if (any('staff.view', 'roles.manage', 'permissions.manage')) {
      out.rbac = { modules: PM.MODULES, roles: db.roles, departments: db.departments, grantable: PM.ALL.filter(PM.grantable(u)) };
      out.users = db.users.filter(x => x.role === 'staff' || x.role === 'admin').map(x => (x.role === 'admin' ? { id: x.id, name: x.name, login: x.login, role: 'admin', active: true, lastLogin: x.lastLogin || '', roleIds: [], grants: [], denies: [], sessions: 0 } : PM.pubUser(x)));
    }
    if (u.role === 'admin') out.users = [...out.users.filter(x => !['agent', 'supplier', 'customer'].includes(x.role)), ...db.users.filter(x => ['agent', 'supplier', 'customer'].includes(x.role)).map(x => ({ id: x.id, role: x.role, name: x.name, login: x.login, pid: x.pid, active: x.active !== false }))];
    if (u.role === 'admin' || can('agents.create')) out.appsPending = require('./signup').pendingCount();
    if (can('audit.view') || u.role === 'admin') out.travelportOrders = (db.travelportOrders || []).map(({ passengers, ...o }) => o);
    if (can('audit.view') || u.role === 'admin') out.log = db.log.slice(-500).reverse();
    const mask = v => (v ? '********' : '');
    const st = {};
    if (can('settings.company')) st.company = S.company;
    if (can('settings.airlines')) st.airlineLogos = require('./airline-logos').list();
    if (can('settings.banking')) st.bank = S.bank;
    if (can('settings.bookings')) Object.assign(st, { categories: S.categories, expenseCats: S.expenseCats, sla: S.sla, prefix: S.prefix });
    if (can('settings.pricing')) Object.assign(st, { markupPct: S.markupPct, groupCostPct: S.groupCostPct });
    if (can('settings.general')) Object.assign(st, { baseUrl: S.baseUrl, tz: S.tz });
    if (can('settings.security')) Object.assign(st, { staffCanApprove: S.staffCanApprove, security: S.security });
    if (can('settings.payments')) st.payments = S.payments;
    if (any('integrations.view', 'integrations.manage')) Object.assign(st, { payfast: { ...S.payfast, securedKey: mask(S.payfast.securedKey) }, travelport: I.travelportStatus(), openrouter: { model:S.openrouter.model, visionModel:S.openrouter.visionModel, temperature:S.openrouter.temperature, enabled:S.openrouter.enabled, allowWrites:S.openrouter.allowWrites, maxActions:S.openrouter.maxActions, instructions:S.openrouter.instructions, keyCount:(S.openrouter.apiKeys||[]).length, keys:(S.openrouter.apiKeys||[]).map(k=>({id:k.id,masked:'••••••••'+String(k.key||'').slice(-4),source:'Saved'})), envKey:!!(process.env.OPENROUTER_API_KEY||process.env.OPENROUTER_API_KEYS) }, mail: require('./mailer').publicConfig() });
    if (Object.keys(st).length || can('settings.view')) out.settings = st;
    if (u.role === 'admin') out.settings = { ...S, rateUndo: S.rateUndo ? { at: S.rateUndo.at, by: S.rateUndo.by, type: S.rateUndo.type, summary: S.rateUndo.summary } : null, airlineLogos: require('./airline-logos').list(), payfast: { ...S.payfast, securedKey: mask(S.payfast.securedKey) }, travelport: I.travelportStatus(), openrouter: { model:S.openrouter.model, visionModel:S.openrouter.visionModel, temperature:S.openrouter.temperature, enabled:S.openrouter.enabled, allowWrites:S.openrouter.allowWrites, maxActions:S.openrouter.maxActions, instructions:S.openrouter.instructions, keyCount:(S.openrouter.apiKeys||[]).length, keys:(S.openrouter.apiKeys||[]).map(k=>({id:k.id,masked:'••••••••'+String(k.key||'').slice(-4),source:'Saved'})), envKey:!!(process.env.OPENROUTER_API_KEY||process.env.OPENROUTER_API_KEYS) }, mail: require('./mailer').publicConfig() };
  } else if (u.role === 'agent') {
    const me = db.parties.find(p => p.id == u.pid) || {};
    out.parties = [{ id: me.id, kind: 'agent', name: me.name, phone: me.phone, email: me.email, city: me.city, limit: me.limit, bal: bal[me.id] || 0 }];
    out.wallet = L.wallet(me.id);
    out.bookings = db.bookings.filter(b => b.partyId == u.pid).map(agentBooking);
    out.payments = db.payments.filter(x => x.partyId == u.pid);
    out.travelportOrders = (db.travelportOrders || []).filter(x => x.partyId == u.pid).map(({ passengers, userId, ...o }) => o);
    out.queries = db.queries.filter(q => q.partyId == u.pid);
    out.quotations = db.quotations.filter(q => q.partyId == u.pid);
    const mine = new Set(out.bookings.map(b => b.id)); out.vouchers = db.vouchers.filter(v => mine.has(v.bookingId));
    out.expenses = []; out.entries = []; out.paylinks = [];
    out.markupPct = 0;
  } else if (u.role === 'customer') {
    const me = db.parties.find(p => p.id == u.pid) || {};
    out.parties = [{ id: me.id, kind: 'customer', name: me.name, phone: me.phone, email: me.email, city: me.city, limit: 0, bal: bal[me.id] || 0 }];
    out.wallet = null;
    out.bookings = db.bookings.filter(b => b.partyId == u.pid).map(agentBooking);
    out.payments = db.payments.filter(x => x.partyId == u.pid);
    out.travelportOrders = [];
    out.queries = db.queries.filter(q => q.partyId == u.pid);
    out.quotations = db.quotations.filter(q => q.partyId == u.pid);
    const mine = new Set(out.bookings.map(b => b.id)); out.vouchers = db.vouchers.filter(v => mine.has(v.bookingId));
    out.groups = []; out.inv = null; out.entries = []; out.expenses = []; out.paylinks = [];
    out.markupPct = 0;
  } else if (u.role === 'supplier') {
    const me = db.parties.find(p => p.id == u.pid) || {};
    out.parties = [{ id: me.id, kind: 'supplier', name: me.name, phone: me.phone, bal: bal[me.id] || 0 }];
    out.bookings = db.bookings.filter(b => b.status !== 'Cancelled' && b.services.some(s => s.supId == u.pid)).map(b => supplierBooking(b, u.pid));
    out.payments = db.payments.filter(x => x.partyId == u.pid && x.status === 'Approved');
    out.groups = []; out.inv = null; out.queries = []; out.vouchers = []; out.bank = []; out.payRules = null;
  }
  // Cloud Backup credentials are server-only encrypted secrets. Never expose even their ciphertext through /api/state.
  if (out.settings) delete out.settings.cloudBackup;
  return out;
}

/** Final layer: service switches, bank visibility, seat-sync stamp and white-label cleaning of everything agents can see. */
function snapshot(u) {
  const out = rawSnapshot(u), M = require('./modules'), B = require('./brand'), Z = require('./meezab');
  out.modules = M.state();
  { const MT = require('./maintenance'); out.maintenance = u && u.role === 'admin' ? MT.get() : MT.publicInfo(); }
  if (!u) return out;
  const sync = Z.publicStatus(), Sup = require('./supplier'), sp = Sup.publicStatus();
  if (Sup.takesOver()) { // the automatic inventory sync owns seat updates: every "seats synced" indicator follows it
    out.seatSync = { at: sp.lastOkAt || '', live: sp.status === 'ok' };
    const live = { ...sync, enabled: true, configured: true, status: sp.status, lastOkAt: sp.lastOkAt, lastError: sp.lastError, nextAt: sp.nextAt };
    if (u.role === 'admin') out.seatSyncAdmin = { ...live, history: Z.history(40) }; else if (u.role === 'staff') out.seatSyncAdmin = { ...live, history: [] };
  } else {
    out.seatSync = { at: sync.lastOkAt || '', live: sync.enabled && sync.status === 'ok' };
    if (u.role === 'admin') out.seatSyncAdmin = { ...sync, history: Z.history(40) };
    else if (u.role === 'staff') out.seatSyncAdmin = { ...sync, history: [] };
  }
  if (u.role === 'admin') out.supplierSyncAdmin = { ...sp, history: Sup.history(40) };
  if (out.groups) out.groups = out.groups.map(g => {
    // supplier internals (ids, supplier cost, raw fields) never leave the server except in the administrator's own sync page
    const { sup, ...r } = g;
    const supplierLabel = (u.role === 'admin' || u.role === 'staff')
      ? (sup && sup.src === 'meezab' ? 'Meezab e Qaba' : (sup && (sup.brandName || sup.supplierName || sup.name || sup.label)) || (g.meezab ? 'Meezab e Qaba' : (g.supplierRef || '')))
      : '';
    const base = { ...r, ...(supplierLabel ? { supplierLabel } : {}), pk: g.pk.map(({ sup: ks, auto, lock, ...k }) => k), ...(u.role === 'admin' && sup ? { sup: { oid: sup.oid, code: sup.code, adopted: !!sup.adopted, seatsKnown: sup.seatsKnown !== false } } : {}) };
    return B.seesOriginal(u) ? base : { ...base, supplierRef: undefined, meezab: undefined, soldOut: !!(g.meezab && g.meezab.soldOut) || g.seats <= 0, seatsAt: (g.meezab && g.meezab.at) || '' };
  });
  if (!B.seesOriginal(u)) {
    if (Array.isArray(out.bank)) out.bank = out.bank.filter(b => b.vis !== 'staff');
    if (!M.enabled('bank')) out.bank = [];
    if (!M.enabled('groups')) out.groups = [];
    if (!M.enabled('wallet')) out.wallet = null;
    ['groups', 'inv', 'notifs', 'tickets', 'bank', 'payRules', 'company', 'categories'].forEach(k => { if (out[k] != null) out[k] = B.cleanDeep(out[k]); });
  }
  return out;
}
module.exports = { snapshot, balances };
