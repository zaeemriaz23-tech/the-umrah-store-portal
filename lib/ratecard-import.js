'use strict';
/**
 * Universal rate-card import (v3.28): previewRateImport (dry run + diff), importRateCard (merge, never duplicates), undoRateImport (one level).
 * All three work on a deep working copy first, so the preview shows exactly what the import will do.
 * Nothing here drops tables or deletes records: matching is by normalised name, rooms by normalised name, rate periods by label + start + end.
 */
const D = require('./db');
const { db, nid, today, fail, need, str, isoDate, logAct } = D;
const RC = require('../public/ratecard.js');
const E = require('../public/engine.js');
const PM = require('./perms');

const isStaff = u => u && (u.role === 'admin' || u.role === 'staff');
const clone = o => JSON.parse(JSON.stringify(o));
const OCC = E.OCC.map(o => o.v);
const ints = (v, max = 1e7) => Math.max(0, Math.min(max, Math.round(+String(v == null ? 0 : v).replace(/[^0-9.\-]/g, '') || 0)));
const key = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const hkey = s => RC.normName(s);
const CCY = ['SAR', 'USD', 'PKR'];
const TYPES = ['transport', 'hotel', 'visa', 'ziyarat', 'package'];
const FLAG = { 'on booking': 'Rate on booking - please ask the office', 'per hour': 'Charged per hour - rate on booking', tba: 'Rate to be advised - please ask the office' };
const EXTRA_KEYS = ['plan', 'extraBed', 'minStay'];
const PLANS = ['RO', 'BB', 'HB', 'FB'];

/** modules a payload touches (a package may carry several sections) */
function modulesFor(p) {
  const t = String((p && p.type) || ''), m = new Set();
  if (t === 'hotel') m.add('hotels'); else if (t === 'visa') m.add('visa'); else if (t === 'transport' || t === 'ziyarat') m.add('transport');
  else if (t === 'package') { if (p.hotels && p.hotels.length) m.add('hotels'); if (p.visa && p.visa.length) m.add('visa'); if (p.rows && p.rows.length) m.add('transport'); if (!m.size) m.add('packages'); }
  else m.add('transport');
  return [...m];
}

function money(p) {
  const ccy = String(p.currency || '').toUpperCase();
  if (!CCY.includes(ccy)) fail('Choose the currency of this rate card (SAR, USD or PKR).');
  if (ccy === 'SAR') return { ccy, rate: 1, conv: false };
  const rate = +p.rateToSar;
  if (!(rate > 0 && rate < 100000)) fail('This rate card is in ' + ccy + '. Enter how many SAR one ' + ccy + ' is worth so the amounts can be converted. ' + ccy + ' amounts are never stored as SAR.');
  return { ccy, rate, conv: true };
}
const cv = (amt, mo) => ints(mo.conv ? Math.round((+amt || 0) * mo.rate) : amt);

function guard(p) {
  if (!p || typeof p !== 'object') fail('Nothing to import');
  if (!TYPES.includes(p.type)) fail('Unknown rate card type');
  const un = Array.isArray(p.unplaced) ? p.unplaced : [];
  if (un.length && p.confirmUnplaced !== true) fail(un.length + ' value(s) in this sheet were not placed in any row. Assign or ignore them, then tick "I confirm the unplaced values are not needed" to import.');
  const bad = (Array.isArray(p.hotels) ? p.hotels : []).filter(h => h && h.check);
  if (bad.length && p.confirmUncertain !== true) fail(bad.length + ' hotel name(s) are not confirmed (e.g. "' + str(bad[0].name, 60) + '"). Correct the name in the table - or confirm them - before importing.');
  return money(p);
}

/** apply p to the working copy W = { hotels, visaTiers, tVehicles, tRoutes, tPrices, calc }; returns { res, items } */
function run(u, p, W, mo) {
  const res = { added: 0, updated: 0, disabled: 0, unchanged: 0, skipped: [], detail: { hotelsAdded: 0, roomsAdded: 0, ratesAdded: 0, ratesChanged: 0, tiersAdded: 0, tiersChanged: 0, routesAdded: 0, vehiclesAdded: 0, faresSet: 0, faresChanged: 0 } }, items = [];
  const D_ = res.detail, add = (kind, label, status, o, n) => { items.push({ kind, label, status, old: o == null ? null : o, new: n == null ? null : n }); if (status === 'new') res.added++; else if (status === 'changed') res.updated++; else if (status === 'unchanged') res.unchanged++; };

  /* ---- hotels ---- */
  const hotels = (Array.isArray(p.hotels) ? p.hotels : []).slice(0, 400), seenH = new Set();
  hotels.forEach((hh, hn) => {
    const name = str(hh.name, 100), city = hh.city === 'MADINAH' ? 'MADINAH' : hh.city === 'MAKKAH' ? 'MAKKAH' : '';
    if (!name) return res.skipped.push('Hotel ' + (hn + 1) + ': no name');
    if (!city) return res.skipped.push('"' + name + '": city must be MAKKAH or MADINAH');
    let h = W.hotels.find(x => x.city === city && hkey(x.name) === hkey(name)), hStatus = 'unchanged';
    if (!h) { h = { id: 'h' + nid(), city, name, area: str(hh.area, 80), dist: str(hh.dist, 40), stars: Math.max(0, Math.min(5, ints(hh.stars, 5))), active: true, order: 9999, img: '', rooms: [] }; W.hotels.push(h); D_.hotelsAdded++; hStatus = 'new'; }
    else {
      if (!h.area && hh.area) { h.area = str(hh.area, 80); hStatus = 'changed'; } if (!h.dist && hh.dist) { h.dist = str(hh.dist, 40); hStatus = 'changed'; } if (!h.stars && +hh.stars > 0) { h.stars = Math.min(5, ints(hh.stars, 5)); hStatus = 'changed'; }
      if (h.active === false) { h.active = true; hStatus = 'changed'; }
    }
    seenH.add(h.id);
    let anyNew = hStatus === 'new', anyChange = hStatus === 'changed';
    (Array.isArray(hh.rooms) ? hh.rooms : []).slice(0, 30).forEach(rr => {
      const rn = str(rr.name, 80); if (!rn) return res.skipped.push('"' + name + '": a room without a name was skipped');
      let rm = h.rooms.find(x => key(x.name) === key(rn));
      if (!rm) { rm = { id: 'rm' + nid(), name: rn, occ: OCC.includes(rr.occ) ? rr.occ : 'QUAD', rates: [] }; h.rooms.push(rm); D_.roomsAdded++; anyNew = true; }
      (Array.isArray(rr.rates) ? rr.rates : []).slice(0, 60).forEach(x => {
        const amt = cv(x.amt, mo), start = isoDate(x.start) || '', end = isoDate(x.end) || '', label = str(x.label, 60);
        if (!amt) return res.skipped.push('"' + name + '" / ' + rn + ': a rate without an amount was skipped');
        if (start && end && end < start) return res.skipped.push('"' + name + '" / ' + rn + ' / ' + label + ': period ends before it starts');
        const extra = {}; if (PLANS.includes(String(x.plan || '').toUpperCase())) extra.plan = String(x.plan).toUpperCase(); if (+x.extraBed > 0) extra.extraBed = cv(x.extraBed, mo); if (+x.minStay > 0) extra.minStay = ints(x.minStay, 365);
        const old = rm.rates.find(r => (r.label || '') === label && (r.start || '') === start && (r.end || '') === end), lbl = name + ' · ' + rn + ' · ' + (label || 'standing');
        if (!old) { rm.rates.push({ id: 'rt' + nid(), label, start, end, amt, ...extra }); D_.ratesAdded++; anyNew = true; add('rate', lbl, 'new', null, amt); }
        else {
          const sameExtra = EXTRA_KEYS.every(k => (old[k] || 0) === (extra[k] || 0));
          if (old.amt === amt && sameExtra) add('rate', lbl, 'unchanged', amt, amt);
          else { const o = old.amt; old.amt = amt; EXTRA_KEYS.forEach(k => { if (extra[k] !== undefined) old[k] = extra[k]; }); D_.ratesChanged++; anyChange = true; add('rate', lbl, 'changed', o, amt); }
        }
      });
    });
    items.push({ kind: 'hotel', label: name + ' (' + city + ')', status: anyNew && hStatus === 'new' ? 'new' : anyNew || anyChange ? 'changed' : 'unchanged', old: null, new: null, summaryOnly: true });
  });
  if (p.sync && hotels.length) { const cities = new Set(hotels.map(x => x.city)); W.hotels.forEach(h => { if (cities.has(h.city) && !seenH.has(h.id) && h.active !== false) { h.active = false; res.disabled++; items.push({ kind: 'hotel', label: h.name + ' (' + h.city + ')', status: 'disabled', old: null, new: null, summaryOnly: true }); } }); }

  /* ---- visa tiers ---- */
  const tiers = (Array.isArray(p.visa) ? p.visa : []).slice(0, 80), seenT = new Set();
  tiers.forEach((t, n) => {
    const type = str(t.type, 100), min = Math.max(1, ints(t.min, 999)), max = t.max === '' || t.max == null ? null : ints(t.max, 999), amt = cv(t.amt, mo);
    if (!type || !amt) return res.skipped.push('Visa row ' + (n + 1) + ': type and amount are required');
    if (max !== null && max < min) return res.skipped.push('Visa "' + type + '": max travellers is below min');
    const old = W.visaTiers.find(x => key(x.type) === key(type) && x.min === min && (x.max == null ? null : x.max) === max), lbl = type + ' · ' + min + (max == null ? '+' : '-' + max) + ' pax';
    if (!old) { const nt = { id: 'vt' + nid(), type, min, max, amt, label: str(t.label, 60), active: true }; W.visaTiers.push(nt); seenT.add(nt.id); D_.tiersAdded++; add('tier', lbl, 'new', null, amt); }
    else { seenT.add(old.id); if (old.amt === amt && old.active !== false) add('tier', lbl, 'unchanged', amt, amt); else { const o = old.amt; old.amt = amt; old.active = true; D_.tiersChanged++; add('tier', lbl, 'changed', o, amt); } }
  });
  if (p.sync && tiers.length) W.visaTiers.forEach(t => { if (!seenT.has(t.id) && t.active !== false) { t.active = false; res.disabled++; items.push({ kind: 'tier', label: t.type + ' · ' + t.min + (t.max == null ? '+' : '-' + t.max) + ' pax', status: 'disabled', old: null, new: null }); } });

  /* ---- transport / ziyarat ---- */
  const names = (Array.isArray(p.vehicles) ? p.vehicles : []).map(x => str(typeof x === 'string' ? x : x && x.name, 80)).filter(Boolean).slice(0, 30), rows = (Array.isArray(p.rows) ? p.rows : []).slice(0, 300);
  if (rows.length) {
    if (!names.length) fail('No vehicle columns were found in the rate card');
    const vids = names.map(n => { let v = W.tVehicles.find(x => RC.vehKey(x.name) === RC.vehKey(n)); if (!v) { const d = RC.vehDefaults(n); v = { id: 'v' + nid(), name: n, desc: d.desc, cap: d.cap, lug: d.lug, thr: null, chg: null, active: true, order: W.tVehicles.length + 1, img: '' }; W.tVehicles.push(v); D_.vehiclesAdded++; items.push({ kind: 'vehicle', label: n, status: 'new', old: null, new: null }); res.added++; } return v.id; });
    const seenR = new Set();
    rows.forEach(r => {
      const label = str(r.label, 160); if (!label) return;
      const sp = RC.splitRoute(label), k = RC.routeKey(sp.origin, sp.dest), note = [...new Set((Array.isArray(r.flags) ? r.flags : []).map(f => FLAG[String(f || '').toLowerCase()]).filter(Boolean))].join('. ');
      let rt = W.tRoutes.find(x => RC.routeKey(x.origin, x.dest) === k), rStatus = 'unchanged';
      if (!rt) { rt = { id: 'r' + nid(), origin: str(sp.origin, 80), dest: str(sp.dest, 80), cat: p.type === 'ziyarat' ? 'ZIYARAT' : sp.cat, dur: '', km: null, desc: sp.both ? 'Both directions' : '', notes: note, active: true, order: W.tRoutes.length + 1 }; W.tRoutes.push(rt); D_.routesAdded++; rStatus = 'new'; }
      else { if (sp.both && !rt.desc) { rt.desc = 'Both directions'; rStatus = 'changed'; } if (note && rt.notes !== note) { rt.notes = note; rStatus = 'changed'; } if (rt.active === false) { rt.active = true; rStatus = 'changed'; } }
      seenR.add(rt.id);
      vids.forEach((vid, i) => {
        const amt = cv(Array.isArray(r.fares) ? r.fares[i] : 0, mo), old = W.tPrices.find(x => x.rid === rt.id && x.vid === vid), vn = names[i], lbl = label + ' · ' + vn;
        if (amt > 0) { if (!old) { W.tPrices.push({ rid: rt.id, vid, amt, active: true }); D_.faresSet++; if (rStatus === 'unchanged') rStatus = 'changed'; add('fare', lbl, 'new', null, amt); } else if (old.amt === amt) add('fare', lbl, 'unchanged', amt, amt); else { const o = old.amt; old.amt = amt; old.active = true; D_.faresChanged++; if (rStatus === 'unchanged') rStatus = 'changed'; add('fare', lbl, 'changed', o, amt); } }
        else if (p.sync && old) { W.tPrices = W.tPrices.filter(x => x !== old); res.disabled++; items.push({ kind: 'fare', label: lbl, status: 'disabled', old: old.amt, new: null }); }
      });
      items.push({ kind: 'route', label: label, status: rStatus, old: null, new: null, summaryOnly: true });
    });
    if (p.sync) W.tRoutes.forEach(r => { if (!seenR.has(r.id) && r.active !== false && (p.type !== 'ziyarat' || r.cat === 'ZIYARAT')) { r.active = false; res.disabled++; items.push({ kind: 'route', label: r.origin + ' - ' + r.dest, status: 'disabled', old: null, new: null, summaryOnly: true }); } });
    const m = p.meta && typeof p.meta === 'object' ? p.meta : {};
    W.calc.rateCard = { title: str(m.title, 100), supplier: str(m.supplier, 80), publish: isoDate(m.publish) || '', validTill: isoDate(m.validTill) || '', currency: 'SAR', sourceCurrency: mo.ccy, importedAt: today(), by: u.name || u.login || '' };
    if (p.applyNotes && Array.isArray(p.notes) && p.notes.length) W.calc.tTerms = str(p.notes.map(n => str(n, 200)).join(' • '), 1500);
  }
  if (!hotels.length && !tiers.length && !rows.length) fail('The rate card has nothing to import');
  return { res, items };
}

const work = () => ({ hotels: clone(db.hotels), visaTiers: clone(db.visaTiers), tVehicles: clone(db.tVehicles), tRoutes: clone(db.tRoutes), tPrices: clone(db.tPrices), calc: { rateCard: clone(db.settings.calc.rateCard || null), tTerms: db.settings.calc.tTerms || '' } });
const snapshotOf = () => ({ hotels: clone(db.hotels), visaTiers: clone(db.visaTiers), tVehicles: clone(db.tVehicles), tRoutes: clone(db.tRoutes), tPrices: clone(db.tPrices), rateCard: clone(db.settings.calc.rateCard || null), tTerms: db.settings.calc.tTerms || '' });

const ops = {
  /** dry run: nothing is written. Returns the per-item diff (new / changed old->new / unchanged) and the totals. */
  previewRateImport(u, p) {
    need(isStaff(u)); const mo = money(p); if (!TYPES.includes(p.type)) fail('Unknown rate card type');
    const W = work(), { res, items } = run(u, p, W, mo);
    return { preview: true, summary: res, items: items.slice(0, 2000), currency: mo.ccy, rateToSar: mo.rate, blocked: guardMsg(p) };
  },
  importRateCard(u, p) {
    need(isStaff(u)); const mo = guard(p);
    const W = work(), { res } = run(u, p, W, mo);
    const snap = snapshotOf();
    db.hotels = W.hotels; db.visaTiers = W.visaTiers; db.tVehicles = W.tVehicles; db.tRoutes = W.tRoutes; db.tPrices = W.tPrices;
    if (p.rows && p.rows.length) { db.settings.calc.rateCard = W.calc.rateCard; db.settings.calc.tTerms = W.calc.tTerms; }
    const total = res.detail;
    if (res.added + res.updated + res.disabled > 0) db.settings.rateUndo = { at: new Date().toISOString(), by: u.name || u.login || '', type: p.type, modules: modulesFor(p), summary: { added: res.added, updated: res.updated, disabled: res.disabled, unchanged: res.unchanged, skipped: res.skipped.length }, snap };
    const line = p.type + ' rate card: ' + res.added + ' added, ' + res.updated + ' updated, ' + res.disabled + ' disabled, ' + res.unchanged + ' unchanged, ' + res.skipped.length + ' skipped' + (mo.conv ? ' (converted from ' + mo.ccy + ' at ' + mo.rate + ')' : '');
    logAct(u, 'Rate card imported', line);
    PM.audit(u, 'ratecard.imported', p.type, { added: res.added, updated: res.updated, disabled: res.disabled, unchanged: res.unchanged, skipped: res.skipped.length, currency: mo.ccy, unplacedConfirmed: (p.unplaced || []).length });
    return { ...res, detail: total, undoAvailable: true };
  },
  undoRateImport(u) {
    need(isStaff(u)); const r = db.settings.rateUndo; if (!r || !r.snap) fail('There is no rate import to undo');
    const s = r.snap;
    db.hotels = clone(s.hotels); db.visaTiers = clone(s.visaTiers); db.tVehicles = clone(s.tVehicles); db.tRoutes = clone(s.tRoutes); db.tPrices = clone(s.tPrices);
    db.settings.calc.rateCard = s.rateCard || undefined; if (!s.rateCard) delete db.settings.calc.rateCard; db.settings.calc.tTerms = s.tTerms || '';
    const at = r.at; db.settings.rateUndo = null;
    logAct(u, 'Rate import undone', 'restored the inventory as it was before the import of ' + at);
    PM.audit(u, 'ratecard.undone', String(r.type), { importedAt: at });
    return { undone: true, importedAt: at };
  }
};
function guardMsg(p) { try { guard(p); return ''; } catch (e) { return e.message; } }

module.exports = { ops, modulesFor, run, EXTRA_KEYS };
