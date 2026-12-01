'use strict';
/* Regression: after a successful rate-card read the dialog must show the preview, never the "Please wait" card. */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } };
const src = fs.readFileSync(path.join(__dirname, '../public/v-inv.js'), 'utf8');
const RC = require('../public/ratecard.js');
const el = () => ({ innerHTML: '', scrollTop: 0, style: {}, addEventListener() {}, dataset: {} });
const modalBody = el(), modalFoot = el();
const toasts = [];
const ctx = {
  console, setTimeout, clearTimeout, AbortController, Promise, Error, Math, JSON, Date, String, Number, Array, Object,
  window: { RateCard: RC }, document: { scripts: [], createElement: el, head: { appendChild() {} } },
  ACT: {}, INP: {}, CHG: {}, VIEWS: {}, UI: {}, S: { user: { role: 'admin' } },
  $: s => s === '#modal .mb' ? modalBody : s === '#modal .mf' ? modalFoot : null,
  esc: x => String(x == null ? '' : x), fnum: x => String(x), fdate: x => String(x), fld: (l, h) => h, opts: () => '', ic: () => '', todayISO: () => '2026-12-01',
  toast: (m, bad) => toasts.push([m, bad]), busy() {}, rpc: async () => ({ summary: { added: 0, updated: 0, unchanged: 0, disabled: 0, skipped: [] }, items: [] }),
  api: async () => ({}), refresh: async () => {}, confirmBox: async () => true, closeModal() {}, openModal() {}, renderView() {}, loadScript: async () => {},
  Engine: { OCC: [] }, inv: () => ({ tVehicles: [], tRoutes: [], hotels: [], calc: {} }), can: () => true, isAdmin: () => true
};
ctx.window.window = ctx.window; ctx.globalThis = ctx;
vm.createContext(ctx); ctx.RateCard = RC;
let loaded = true;
try { vm.runInContext(src + '\n;globalThis.__RC = { get S() { return RCS; }, set S(v) { RCS = v; }, rcBlank, rcSet, rcBody, rcText, rcReadSource };', ctx, { filename: 'v-inv.js' }); } catch (e) { loaded = false; console.log(e.stack); }
ok(loaded, 'v-inv.js loads');
(async () => {
  if (loaded) {
    const H = ctx.__RC; H.S = H.rcBlank('transport');
    H.S.busy = 'Reading PDF…';
    const r = RC.parseAny({ text: 'Route Service Sedan Staria Hi-Ace Coaster GMC Bus\nJED APT - MAK HTL 220 240 299 490 370 900\nMAK HTL - MED HTL 450 520 650 900 700 1500' }, 'auto');
    ok(r.audit.rows === 2, 'text sheet parses into 2 rows');
    H.rcSet(r, { text: 'x' });
    ok(H.S.phase === 'preview', 'phase is preview after rcSet');
    ok(!H.S.busy, 'busy is cleared after rcSet (was the "stuck" bug)');
    ok(!/Please wait/.test(H.rcBody()), 'dialog body is not the waiting card');
    H.S = H.rcBlank('auto'); ctx.$ = s => s === '#rc-paste' ? { value: 'Route Service Sedan Staria Hi-Ace Coaster GMC Bus\nJED APT - MAK HTL 220 240 299 490 370 900' } : s === '#modal .mb' ? modalBody : s === '#modal .mf' ? modalFoot : null;
    await H.rcText();
    ok(H.S.phase === 'preview' && !H.S.busy, 'pasted text read ends in preview, not busy');
  }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
