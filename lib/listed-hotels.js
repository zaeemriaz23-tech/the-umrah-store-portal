'use strict';
/**
 * Hotel search over the hotels already listed in the CRM (db.hotels): active hotels that have room rates.
 * Prices come from the listed rate periods (SAR per night, same engine as the public calculator).
 * Read-only: nothing here changes stored data.
 */
const { db } = require('./db');
const E = require('../public/engine');

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIAS = { mecca: 'makkah', makka: 'makkah', mekkah: 'makkah', medina: 'madinah', madina: 'madinah', medinah: 'madinah' };
const canon = s => { const k = norm(s); return ALIAS[k] || k; };

function search(q) {
  const city = canon(q.city), name = norm(q.hotelName);
  const stars = String(q.stars || '').split(',').map(x => +x).filter(Boolean);
  const cin = String(q.cin).slice(0, 10), cout = String(q.cout).slice(0, 10);
  const nights = Math.max(1, E.nightsBetween(cin, cout));
  const items = [];
  (db.hotels || []).forEach((h, i) => {
    if (h.active === false || !E.priceable(h)) return;
    const hit = !city || canon(h.city) === city || norm(h.city).includes(city) || norm(h.name).includes(city) || norm(h.area).includes(city);
    if (!hit || (name && !norm(h.name).includes(name)) || (stars.length && !stars.includes(h.stars))) return;
    let best = null;
    (h.rooms || []).forEach(r => {
      const p = E.stayRate(r, cin, cout);
      if (p && !p.missing && p.total > 0 && (!best || p.avg < best.p.avg)) best = { r, p };
    });
    if (!best) return; // no rate covers every night of this stay
    const haram = canon(h.city) === 'madinah' ? 'Masjid an-Nabawi' : 'Masjid al-Haram';
    items.push({
      token: 'L' + h.id, name: h.name, type: 'hotel', img: h.img || '', imgs: h.img ? [h.img] : [], stars: h.stars || 0, rating: 0, reviews: 0,
      desc: '', amenities: [best.r.name, best.r.occ].filter(Boolean), cin, cout, free: false,
      near: h.dist ? [{ name: h.area ? h.area + ' · ' + haram : haram, t: h.dist }] : (h.area ? [{ name: h.area, t: '' }] : []),
      price: Math.round(best.p.avg), total: Math.round(best.p.total), currency: 'SAR', nights, _o: h.order == null ? 9999 : h.order, _i: i
    });
  });
  items.sort((a, b) => a._o - b._o || a._i - b._i);
  items.forEach(x => { delete x._o; delete x._i; });
  return { configured: true, provider: 'Listed hotels', kind: 'hotels', rooms: 1, items };
}
module.exports = { search };
