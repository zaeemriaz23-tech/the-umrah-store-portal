'use strict';
/**
 * "Read with AI": extracts a rate card from text and/or images through the existing OpenRouter integration.
 * The AI never writes anything. Its JSON is validated here (types, ranges, dates, currency, limits); invalid rows go to `errors`, never silently dropped.
 */
const D = require('./db');
const { str, isoDate } = D;
const E = require('../public/engine.js');
const OCC = E.OCC.map(o => o.v);
const KINDS = ['transport', 'hotel', 'visa', 'ziyarat', 'package'];
const LIM = { text: 200000, images: 4, imageBytes: 5 * 1024 * 1024, total: 15 * 1024 * 1024, rows: 300, hotels: 400, rooms: 30, rates: 60, visa: 80, vehicles: 30, notes: 40 };
const FLAGS = { 'on booking': 'On booking', 'per hour': 'Per hour', tba: 'TBA', 'n/a': 'N/A' };
let request = null; // test hook: (cfg, body) => response json
const setRequest = f => { request = f; };

const SYSTEM = 'Extract every price exactly as printed. Return ONLY JSON in the given schema. Use null for blank cells. Put "On Booking", "Per Hour" or "TBA" in flags. One row per date range. Never invent, estimate or merge values.';
const SCHEMA = `Schema (JSON only, no prose, no code fences):
{"type":"transport|hotel|visa|ziyarat|package","currency":"SAR|USD|PKR|null","meta":{"title":"","supplier":"","publish":"YYYY-MM-DD|null","validTill":"YYYY-MM-DD|null"},
"vehicles":["Sedan",...],"rows":[{"label":"route or ziyarat name","fares":[number|null per vehicle, same order],"flags":["On Booking"|"Per Hour"|"TBA"|"N/A"|"" per vehicle]}],
"hotels":[{"name":"","city":"MAKKAH|MADINAH","stars":0,"area":"","dist":"","rooms":[{"name":"Quad Haram view","occ":"SINGLE|DOUBLE|TRIPLE|QUAD|QUINT|SHARING","rates":[{"label":"season name","start":"YYYY-MM-DD|null","end":"YYYY-MM-DD|null","amt":number,"plan":"RO|BB|HB|FB|null","extraBed":number|null,"minStay":number|null}]}]}],
"visa":[{"type":"","min":1,"max":number|null,"amt":number,"label":""}],"notes":[""]}
Amounts are per night (hotels) or per person (visa) or per vehicle (transport) exactly as printed, without currency symbols. Hotel rows: one rate per date range or season. Leave unused sections as empty arrays.`;

function images(list) {
  if (!Array.isArray(list)) return [];
  if (list.length > LIM.images) throw Object.assign(new Error('Send at most ' + LIM.images + ' images.'), { status: 400 });
  let total = 0;
  return list.map(f => {
    const data = String(f && f.data || ''), m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!m) throw Object.assign(new Error('Use JPEG, PNG or WebP images.'), { status: 400 });
    const n = Buffer.byteLength(m[2], 'base64'); if (!n || n > LIM.imageBytes) throw Object.assign(new Error('Each image must be at most 5 MB.'), { status: 400 });
    total += n; if (total > LIM.total) throw Object.assign(new Error('Combined images must be 15 MB or less.'), { status: 400 });
    return data;
  });
}

const amtOk = v => typeof v === 'number' && isFinite(v) && v > 0 && v <= 1e6;
const num = v => (typeof v === 'string' && /^\d{1,3}(,\d{3})*(\.\d+)?$|^\d+(\.\d+)?$/.test(v.trim()) ? +v.replace(/,/g, '') : v);
const dateOrNull = v => { if (v == null || v === '') return ''; const d = isoDate(v); return d || null; };

/** raw: parsed AI JSON. sourceText (optional): when given, every amount must literally appear in it (anti-invention). */
function validate(raw, sourceText) {
  const errors = [], out = { type: 'package', currency: '', meta: {}, vehicles: [], rows: [], hotels: [], visa: [], notes: [], unplaced: [], errors, warnings: [] };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { errors.push('The AI answer was not a JSON object.'); return out; }
  out.type = KINDS.includes(raw.type) ? raw.type : 'package';
  const ccy = String(raw.currency || '').toUpperCase(); out.currency = ['SAR', 'USD', 'PKR'].includes(ccy) ? ccy : '';
  if (raw.currency && !out.currency) errors.push('Unknown currency "' + str(raw.currency, 20) + '" - choose it yourself in the dialog.');
  const m = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
  out.meta = { title: str(m.title, 100), supplier: str(m.supplier, 80), publish: isoDate(m.publish) || '', validTill: isoDate(m.validTill) || '', currency: out.currency };
  const seen = sourceText ? new Set((String(sourceText).match(/\d[\d,]*(?:\.\d+)?/g) || []).map(x => String(+x.replace(/,/g, '')))) : null;
  const inSource = a => !seen || seen.has(String(a));
  const bad = (what, why) => errors.push(what + ': ' + why);

  const veh = (Array.isArray(raw.vehicles) ? raw.vehicles : []).map(v => str(typeof v === 'string' ? v : v && v.name, 80)).filter(Boolean);
  if (veh.length > LIM.vehicles) errors.push('Too many vehicle columns (max ' + LIM.vehicles + '); extra columns ignored.');
  out.vehicles = veh.slice(0, LIM.vehicles);
  (Array.isArray(raw.rows) ? raw.rows : []).slice(0, LIM.rows).forEach((r, i) => {
    const label = str(r && r.label, 160), w = 'Route row ' + (i + 1) + (label ? ' "' + label + '"' : '');
    if (!label) return bad(w, 'no route name');
    if (!Array.isArray(r.fares) || r.fares.length !== out.vehicles.length) return bad(w, 'expected ' + out.vehicles.length + ' fare cells, got ' + (Array.isArray(r.fares) ? r.fares.length : 'none'));
    const fares = [], flags = []; let ok = true;
    r.fares.forEach((f, j) => {
      f = num(f); const fl = String((Array.isArray(r.flags) ? r.flags[j] : '') || '').trim().toLowerCase();
      if (f == null || f === '') { fares.push(null); flags.push(fl ? (FLAGS[fl] || null) : ''); if (fl && !FLAGS[fl]) { bad(w, 'unknown flag "' + str(fl, 20) + '"'); ok = false; } }
      else if (!amtOk(f)) { bad(w, 'fare "' + str(f, 20) + '" is not a valid amount'); ok = false; }
      else if (!inSource(f)) { bad(w, 'amount ' + f + ' does not appear in the source text - rejected'); ok = false; }
      else { fares.push(f); flags.push(''); }
    });
    if (ok) out.rows.push({ label, fares, flags });
  });
  (Array.isArray(raw.hotels) ? raw.hotels : []).slice(0, LIM.hotels).forEach((h, i) => {
    const name = str(h && h.name, 100), w = 'Hotel ' + (i + 1) + (name ? ' "' + name + '"' : '');
    if (!name) return bad(w, 'no name');
    const city = String(h.city || '').toUpperCase(); if (city !== 'MAKKAH' && city !== 'MADINAH') return bad(w, 'city must be MAKKAH or MADINAH');
    const rooms = [];
    (Array.isArray(h.rooms) ? h.rooms : []).slice(0, LIM.rooms).forEach((r, j) => {
      const rn = str(r && r.name, 80), rw = w + ' / room ' + (j + 1); if (!rn) return bad(rw, 'no room name');
      const occ = OCC.includes(String(r.occ || '').toUpperCase()) ? String(r.occ).toUpperCase() : null; if (!occ) return bad(rw, 'occupancy must be one of ' + OCC.join(', '));
      const rates = [];
      (Array.isArray(r.rates) ? r.rates : []).slice(0, LIM.rates).forEach((x, k) => {
        const xw = rw + ' / rate ' + (k + 1), amt = num(x && x.amt), s = dateOrNull(x && x.start), e = dateOrNull(x && x.end);
        if (!amtOk(amt)) return bad(xw, 'amount "' + str(x && x.amt, 20) + '" is not a valid amount');
        if (!inSource(amt)) return bad(xw, 'amount ' + amt + ' does not appear in the source text - rejected');
        if (s === null || e === null) return bad(xw, 'date is not a valid YYYY-MM-DD date');
        if (s && e && e < s) return bad(xw, 'period ends before it starts');
        const rate = { label: str(x.label, 60), start: s, end: e, amt };
        if (x.plan) { const pl = String(x.plan).toUpperCase(); if (['RO', 'BB', 'HB', 'FB'].includes(pl)) rate.plan = pl; else return bad(xw, 'meal plan must be RO, BB, HB or FB'); }
        if (x.extraBed != null && x.extraBed !== '') { const eb = num(x.extraBed); if (!amtOk(eb) || !inSource(eb)) return bad(xw, 'extra-bed rate is invalid'); rate.extraBed = eb; }
        if (x.minStay != null && x.minStay !== '') { const ms = num(x.minStay); if (!(Number.isInteger(ms) && ms >= 1 && ms <= 365)) return bad(xw, 'minimum stay is invalid'); rate.minStay = ms; }
        rates.push(rate);
      });
      if (rates.length) rooms.push({ name: rn, occ, rates });
    });
    if (rooms.length) out.hotels.push({ name, city, area: str(h.area, 80), dist: str(h.dist, 40), stars: Math.max(0, Math.min(5, Math.round(+h.stars || 0))), rooms, check: '' }); else bad(w, 'no valid room rates');
  });
  (Array.isArray(raw.visa) ? raw.visa : []).slice(0, LIM.visa).forEach((t, i) => {
    const type = str(t && t.type, 100), w = 'Visa row ' + (i + 1), amt = num(t && t.amt), min = Math.round(+t.min || 0), max = t.max == null || t.max === '' ? null : Math.round(+t.max);
    if (!type) return bad(w, 'no visa type'); if (!amtOk(amt)) return bad(w, 'amount is not valid'); if (!inSource(amt)) return bad(w, 'amount ' + amt + ' does not appear in the source text - rejected');
    if (!(min >= 1 && min <= 999) || (max !== null && !(max >= min && max <= 999))) return bad(w, 'group size range is not valid');
    out.visa.push({ type, min, max, amt, label: str(t.label, 60), active: true });
  });
  out.notes = (Array.isArray(raw.notes) ? raw.notes : []).slice(0, LIM.notes).map(n => str(n, 200)).filter(Boolean);
  const amounts = out.rows.reduce((a, r) => a + r.fares.filter(Boolean).length + r.flags.filter(Boolean).length, 0) + out.hotels.reduce((a, h) => a + h.rooms.reduce((b, r) => b + r.rates.length, 0), 0) + out.visa.length;
  const rows = out.rows.length + out.hotels.length + out.visa.length;
  out.audit = { rows, tokens: amounts + errors.length, captured: amounts, unplaced: 0, rejected: errors.length, ai: true };
  if (!rows) errors.push('The AI returned no usable rows.');
  return out;
}

const parseJson = txt => {
  let t = String(txt || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b < a) throw new Error('The AI did not return JSON.');
  return JSON.parse(t.slice(a, b + 1));
};

async function extract(body) {
  const kind = KINDS.includes(body && body.kind) ? body.kind : 'auto', text = String((body && body.text) || '').slice(0, LIM.text), imgs = images(body && body.images);
  if (!text.trim() && !imgs.length) throw Object.assign(new Error('Send the sheet text or at least one image.'), { status: 400 });
  const A = require('./assistant'), c = A.orCfg();
  if (!request && process.env.CRM_TEST_MODE === '1' && process.env.RATECARD_AI_MOCK) request = async () => ({ choices: [{ message: { content: require('fs').readFileSync(process.env.RATECARD_AI_MOCK, 'utf8') } }] }); // tests only
  if (!request && !(c.enabled && c.keys.length)) throw Object.assign(new Error('Add an OpenRouter API key in Settings > AI assistant to use "Read with AI".'), { status: 400 });
  const prompt = (kind === 'auto' ? 'Detect the list type (transport, hotel, visa, ziyarat or package).' : 'The list type is ' + kind + '.') + '\n' + SCHEMA + (text.trim() ? '\n\nSHEET TEXT:\n' + text : '');
  const content = imgs.length ? [{ type: 'text', text: prompt }, ...imgs.map(u => ({ type: 'image_url', image_url: { url: u } }))] : prompt;
  const req = { model: imgs.length ? c.visionModel : c.model, temperature: 0, max_tokens: 6000, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }] };
  const j = await (request ? request(c, req) : A.orRequest(c, req));
  const msg = j && j.choices && j.choices[0] && j.choices[0].message; if (!msg) throw Object.assign(new Error('The AI returned an empty answer.'), { status: 502 });
  let raw; try { raw = parseJson(Array.isArray(msg.content) ? msg.content.map(x => x.text || '').join('') : msg.content); } catch (e) { throw Object.assign(new Error('The AI answer could not be read as JSON. Try again or paste the table text.'), { status: 502 }); }
  const v = validate(raw, imgs.length ? '' : text);
  if (kind !== 'auto') v.type = kind;
  v.source = 'ai'; v.detected = v.type; v.warnings.push('Read by AI - compare the preview with the original sheet before importing.');
  return v;
}

module.exports = { extract, validate, parseJson, setRequest, images, SYSTEM, LIM, KINDS };
