'use strict';
/** Public, crawlable pages + SEO plumbing (meta, Open Graph, JSON-LD, sitemap, robots, manifest). */
const D = require('./db');
const { db, today } = D;
const Inv = require('./inventory');
const E = require('../public/engine.js');
const GF = require('../public/group-filter.js');

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fd = iso => { const d = new Date(iso + 'T00:00:00Z'); return DOW[d.getUTCDay()] + ', ' + String(d.getUTCDate()).padStart(2, '0') + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
const fnum = n => Math.round(+n || 0).toLocaleString('en-US');

const baseUrl = req => (db.settings.baseUrl || process.env.PUBLIC_URL || (req.protocol + '://' + req.get('host'))).replace(/\/+$/, '');
const co = () => db.settings.company;
const waNumber = () => String(co().phone || '').replace(/\D/g, '').replace(/^0/, '92');
const waLink = text => waNumber() ? 'https://wa.me/' + waNumber() + '?text=' + encodeURIComponent(text) : '';

const PAGES = {
  groups: { path: '/umrah-group-packages', title: 'Umrah Group Packages from Pakistan | Airlines & Suppliers', h1: 'Umrah group packages from Pakistan', desc: 'Compare Umrah group packages from Pakistan by airline, supplier, hotels and dates. Check seats and room options with The Umrah Store in Lahore, Okara & Islamabad.', nav: 'Group packages' },
  flights: { path: '/umrah-flights', title: 'Flights to Jeddah & Madinah from Pakistan', h1: 'Flights to Jeddah and Madinah', desc: 'Compare airlines and book flights from Lahore, Karachi, Islamabad, Multan and more to Jeddah and Madinah. Live fares for travel agents, quotes for pilgrims.', nav: 'Flights' },
  hotels: { path: '/umrah-hotels', title: 'Makkah & Madinah Hotels for Umrah', h1: 'Makkah and Madinah hotels', desc: 'Hotels near Masjid al-Haram and Masjid an-Nabawi for Umrah: stars, distance to the Haram and room types. Get a quote from The Umrah Store.', nav: 'Hotels' },
  visa: { path: '/umrah-visa', title: 'Umrah Visa from Pakistan: Process & Rates', h1: 'Umrah visa from Pakistan', desc: 'How the Umrah visa works for Pakistani travellers: documents, processing, group rates and what is included. Apply through The Umrah Store.', nav: 'Visa' },
  calc: { path: '/umrah-package-calculator', title: 'Umrah Package Calculator: Instant Price', h1: 'Umrah package calculator', desc: 'Build your own Umrah package: pick Makkah and Madinah hotels, room type, dates, visa and private transport and see the price in SAR and PKR instantly.', nav: 'Calculator' },
  transport: { path: '/umrah-transport-booking', title: 'Umrah Transport Booking in Saudi Arabia', h1: 'Umrah transport booking', desc: 'Book private Umrah transport in Saudi Arabia: Jeddah airport transfers, Makkah-Madinah intercity, ziyarat tours. Sedans, vans, coasters and buses with fixed fares.', nav: 'Transport' },
  makkah: { path: '/makkah-hotels', title: 'Makkah Hotels Near Masjid al-Haram for Umrah', h1: 'Makkah hotels for Umrah', desc: 'Hotels in Makkah for Umrah: compare stars, walking distance to Masjid al-Haram and room types. Area guide, tips and quotes from The Umrah Store.', nav: 'Makkah hotels' },
  madinah: { path: '/madinah-hotels', title: "Madinah Hotels Near the Prophet's Mosque for Umrah", h1: 'Madinah hotels for Umrah', desc: "Hotels in Madinah near Masjid an-Nabawi: compare stars, distance and room types. Area guide, ziyarat tips and quotes from The Umrah Store.", nav: 'Madinah hotels' },
  offers: { path: '/umrah-offers', title: 'Umrah Offers, Hotel Deals & Special Packages', h1: 'Umrah offers and deals', desc: 'Current Umrah offers from Pakistan: complete Umrah packages, Makkah and Madinah hotel deals and special promotions from The Umrah Store.', nav: 'Offers' },
  contact: { path: '/contact', title: 'Contact The Umrah Store - Lahore, Okara, Islamabad', h1: 'Contact us', desc: 'Call, WhatsApp or email The Umrah Store. Branches in Lahore, Okara and Islamabad. Umrah packages, flights, visas and transport.', nav: 'Contact' },
  faq: { path: '/umrah-faq', title: 'Umrah FAQ: Visa, Packages & Payments', h1: 'Umrah questions, answered', desc: 'Answers on Umrah visas, group packages, payments, flights and how booking with The Umrah Store works.', nav: 'FAQ', hidden: true }
};
const FLIGHTS_ON = process.env.ENABLE_FLIGHTS === '1';
const WEB_NAV = ['groups', 'offers', ...(FLIGHTS_ON ? ['flights'] : []), 'hotels', 'visa', 'calc', 'transport', 'contact'];

function shell(req, pg, { body, ld = [], extraHead = '', scripts = '', title, desc }) {
  const c = co(), base = baseUrl(req), url = base + pg.path, name = c.name || 'The Umrah Store';
  const t = title || pg.title, d = desc || pg.desc, wa = waLink('Assalam o Alaikum, I need help with Umrah booking');
  const org = { '@context': 'https://schema.org', '@type': 'TravelAgency', '@id': base + '/#org', name, url: base + '/', logo: base + '/brand/icon-512.png', image: base + '/brand/og-image.jpg', description: 'Premium Islamic travel: Umrah packages, group departures, visas, hotels and transport.', ...(c.phone ? { telephone: c.phone } : {}), ...(c.email ? { email: c.email } : {}), ...(c.address ? { address: { '@type': 'PostalAddress', streetAddress: c.address, addressCountry: 'PK' } } : {}), areaServed: ['PK', 'SA'], priceRange: '$$', contactPoint: { '@type': 'ContactPoint', contactType: 'customer service', ...(c.phone ? { telephone: c.phone } : {}), availableLanguage: ['en', 'ur'] }, location: ['Lahore', 'Okara', 'Islamabad'].map(x => ({ '@type': 'Place', name: name + ' ' + x, address: { '@type': 'PostalAddress', addressLocality: x, addressCountry: 'PK' } })) };
  const site = { '@context': 'https://schema.org', '@type': 'WebSite', '@id': base + '/#site', url: base + '/', name, publisher: { '@id': base + '/#org' }, inLanguage: 'en-PK' };
  const pageLd = { '@context': 'https://schema.org', '@type': 'WebPage', '@id': url + '#webpage', url, name: t, description: d, inLanguage: 'en-PK', isPartOf: { '@id': base + '/#site' }, about: { '@id': base + '/#org' }, breadcrumb: { '@id': url + '#breadcrumbs' } };
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', '@id': url + '#breadcrumbs', itemListElement: [{ '@type': 'ListItem', position: 1, name, item: base + '/' }, { '@type': 'ListItem', position: 2, name: pg.nav, item: url }] };
  const nav = WEB_NAV.map(k => PAGES[k]).map(p => `<a href="${p.path}"${p.path === pg.path ? ' aria-current="page"' : ''}>${esc(p.nav)}</a>`).join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.includes(name) ? t : t + ' | ' + name)}</title>
<meta name="description" content="${esc(d)}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="${pg.path === '/404' ? 'noindex,follow' : 'index,follow,max-image-preview:large,max-snippet:-1'}">
<meta name="theme-color" content="#050505">
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(name)}"><meta property="og:title" content="${esc(t)}"><meta property="og:description" content="${esc(d)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(base)}/brand/og-image.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:alt" content="${esc(name)} - Umrah packages, flights, visas and transport"><meta property="og:locale" content="en_PK"><meta name="author" content="${esc(name)}"><meta name="format-detection" content="telephone=yes">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(t)}"><meta name="twitter:description" content="${esc(d)}"><meta name="twitter:image" content="${esc(base)}/brand/og-image.jpg"><meta name="twitter:image:alt" content="${esc(name)}">
<link rel="icon" href="/brand/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/brand/icon-32.png"><link rel="apple-touch-icon" href="/brand/icon-180.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="image" href="/brand/logo-320.webp" type="image/webp">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap" rel="stylesheet" media="print" onload="this.media='all'"><noscript><link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap" rel="stylesheet"></noscript>
<link rel="stylesheet" href="/pub.css">
<script type="application/ld+json">${json(org)}</script><script type="application/ld+json">${json(site)}</script><script type="application/ld+json">${json(pageLd)}</script><script type="application/ld+json">${json(crumbs)}</script>${ld.map(x => `<script type="application/ld+json">${json(x)}</script>`).join('')}${extraHead}
</head><body class="pg-${esc(String(pg.path || '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, ''))}">
<a class="skip" href="#main">Skip to content</a>
<header class="hd"><div class="w hdi"><a class="lg" href="/" aria-label="${esc(name)} home"><picture><source srcset="/brand/logo-320.webp 1x,/brand/logo-640.webp 2x" type="image/webp"><img src="/brand/logo-320.png" width="45" height="50" alt="${esc(name)} logo"></picture><span><b>${esc(name)}</b><small>${esc(c.tagline || 'Premium Islamic Travel')}</small></span></a>
<nav class="nv" aria-label="Main">${nav}<a href="/portal?login=1" class="si">Agent login</a></nav>${wa ? `<a class="wa" href="${esc(wa)}" rel="noopener" target="_blank">WhatsApp</a>` : ''}</div></header>
<main id="main">${body}</main>
<footer class="ft"><div class="w"><div class="fg"><div><b>${esc(name)}</b><p>${esc(c.tagline || 'Premium Islamic Travel')}</p>${c.address ? `<p>${esc(c.address)}</p>` : ''}</div><div>${c.phone ? `<p>Phone / WhatsApp: <a href="tel:${esc(c.phone.replace(/[^+\d]/g, ''))}">${esc(c.phone)}</a></p>` : ''}${c.email ? `<p>Email: <a href="mailto:${esc(c.email)}">${esc(c.email)}</a></p>` : ''}</div><div>${['groups', ...(FLIGHTS_ON ? ['flights'] : []), 'hotels', 'makkah', 'madinah', 'visa', 'calc', 'transport', 'faq'].map(k => `<p><a href="${PAGES[k].path}">${esc(PAGES[k].h1)}</a></p>`).join('')}</div></div><p class="cp">&copy; ${new Date().getFullYear()} ${esc(name)}. Prices are indicative and confirmed by our team before booking.</p></div></footer>
<script src="/chat.js" defer></script>${scripts}</body></html>`;
}

/* ---------- group packages (server-rendered for crawlers, enhanced by pub.js) ---------- */
function groupsPage(req) {
  const pg = PAGES.groups, t = today(), inv = Inv.publicSnapshot(), showP = !!inv.calc.publicPrices, base = baseUrl(req);
  const gs = db.groups.map(g => require('./groups').view(g, false)).filter(Boolean).filter(g => g.dep >= t).sort((a, b) => (a.dep < b.dep ? -1 : 1));
  const from = g => { const v = g.pk.flatMap(k => Object.values(k.p)).filter(x => x > 0); return v.length ? Math.min(...v) : 0; };
  const airlineName = g => E.airName(g.air, g.air);
  const leg = (l, lab) => `<div class="leg"><div class="lt"><b>${esc(l.from)}</b><span>${esc(l.dt)}</span></div><div class="ll"><i></i></div><div class="lt"><b>${esc(l.to)}</b><span>${esc(l.at)}</span></div><div class="lm"><b>${lab} ${esc(l.fn)}</b><span>${fd(l.date)}${l.bag ? ' · ' + l.bag + ' kg baggage' : ''}</span></div></div>`;
  const card = g => {
    const left = g.seats <= 0 ? '<span class="st out">Sold out</span>' : g.seats < 10 ? `<span class="st low">${g.seats} seats left</span>` : `<span class="st ok">${g.seats} seats</span>`;
    const hotels = g.pk.map(k => `<li><b>${esc(k.mk || '-')}</b> <span>${k.mkn} nights Makkah${k.mkd ? ' · ' + esc(k.mkd) : ''}</span> + <b>${esc(k.md || '-')}</b> <span>${k.mdn} nights Madinah${k.mdd ? ' · ' + esc(k.mdd) : ''}</span>${showP ? ` <em>from PKR ${fnum(Math.min(...Object.values(k.p).filter(x => x > 0)))}</em>` : ''}</li>`).join('');
    const msg = `Assalam o Alaikum, I am interested in the Umrah group departing ${g.dep} (${airlineName(g)}, ${g.out.fn}). Please share details.`;
    const flightData = [g.out.fn, g.inb.fn, g.out.from, g.out.to, g.inb.from, g.inb.to].filter(Boolean).join(' ');
    const hotelData = g.pk.flatMap(k => [k.mk, k.md, k.mkd, k.mdd]).filter(Boolean).join(' ');
    const makkahData = g.pk.flatMap(k => [k.mk, k.mkd]).filter(Boolean).join(' ');
    const madinahData = g.pk.flatMap(k => [k.md, k.mdd]).filter(Boolean).join(' ');
    return `<article class="gc" data-air="${esc(g.air)}" data-airline="${esc(airlineName(g))}" data-dep="${g.dep}" data-n="${g.n}" data-flight="${esc(flightData)}" data-hotel="${esc(hotelData)}" data-mk="${esc(makkahData)}" data-md="${esc(madinahData)}" data-price="${from(g)}"><div class="gd"><small>${MON[+g.dep.slice(5, 7) - 1]} ${g.dep.slice(0, 4)}</small><b>${g.dep.slice(8)}</b><span>${g.n} nights</span></div>
<div class="gb"><div class="gh"><div class="al"><span class="alogo"><b style="background:${E.airColor(g.air)}">${esc(g.air)}</b><img src="${E.airLogo(g.air)}" width="44" height="44" alt="${esc(airlineName(g))} logo" loading="lazy" decoding="async" onerror="this.remove()"></span><div><h2>${esc(airlineName(g))}</h2><p>Departs ${fd(g.dep)}</p></div></div>${left}${showP && from(g) ? `<div class="pr"><small>from</small><b>PKR ${fnum(from(g))}</b><small>per person</small></div>` : ''}</div>
<div class="legs">${leg(g.out, 'Outbound')}${leg(g.inb, 'Return')}</div><ul class="hl">${hotels}</ul><div class="ac"><button class="b pri" data-lead="group" data-ref="${esc(g.id)}" data-sum="${esc('Group ' + g.id + ' · ' + airlineName(g) + ' · departs ' + g.dep + ' · ' + g.n + ' nights')}">${g.seats <= 0 ? 'Join waiting list' : 'Enquire now'}</button>${waLink(msg) ? `<a class="b" href="${esc(waLink(msg))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div></div></article>`;
  };
  const airs = [...new Set(gs.map(g => g.air))], months = [...new Set(gs.map(g => g.dep.slice(0, 7)))];
  const ld = [{ '@context': 'https://schema.org', '@type': 'ItemList', name: pg.h1, numberOfItems: gs.length, itemListElement: gs.slice(0, 50).map((g, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'TouristTrip', name: 'Umrah group ' + airlineName(g) + ' departing ' + g.dep, description: g.n + ' nights Umrah with ' + airlineName(g) + ' flights ' + g.out.fn + ' / ' + g.inb.fn + '. ' + g.pk.slice(0, 3).map(k => k.mk + ' / ' + k.md).join('; '), touristType: 'Umrah pilgrims', url: base + pg.path + '#' + g.id, provider: { '@type': 'TravelAgency', name: co().name }, ...(showP && from(g) ? { offers: { '@type': 'Offer', price: from(g), priceCurrency: 'PKR', availability: g.seats > 0 ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut', validThrough: g.dep } } : {}) } })) },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [
      { '@type': 'Question', name: 'How do Umrah group packages work?', acceptedAnswer: { '@type': 'Answer', text: 'Each group has a fixed departure date, airline and flights. You choose a Makkah and Madinah hotel combination and a room type (sharing, quad, triple or double) and the price is per person.' } },
      { '@type': 'Question', name: 'Are the seats shown live?', acceptedAnswer: { '@type': 'Answer', text: 'Yes. Seats left update as bookings are made and a group disappears automatically after its departure date.' } },
      { '@type': 'Question', name: 'How do I book?', acceptedAnswer: { '@type': 'Answer', text: 'Press Enquire now or message us on WhatsApp. Our team confirms availability and the final price before any payment.' } }] }];
  const body = `<section class="hero"><div class="w"><h1>${pg.h1}</h1><p class="lead">${gs.length ? gs.length + ' departures with ' + gs.reduce((a, g) => a + g.seats, 0) + ' seats available' : 'Departures are published as soon as they are confirmed'} - with real airline flights, Makkah and Madinah hotels and room-wise pricing.</p></div></section>
<section class="w sec"><div class="group-filter-wrap" id="gfilters" ${gs.length ? '' : 'hidden'}>
<div class="group-filter-primary">
<label class="group-filter-airline">Airline<select id="fAir"><option value="">All airlines</option>${airs.map(a => `<option value="${esc(a)}">${esc(E.airName(a, a))}</option>`).join('')}</select></label>
<details class="group-filter-more"><summary>${'<span aria-hidden="true">☷</span> More filters'}</summary>
<div class="group-filter-grid">
<label>Month<select id="fMon"><option value="">Any month</option>${months.map(m => `<option value="${m}">${MON[+m.slice(5) - 1]} ${m.slice(0, 4)}</option>`).join('')}</select></label>
<label>Nights<select id="fN"><option value="">Any</option>${[...new Set(gs.map(g => g.n))].sort((a, b) => a - b).map(n => `<option value="${n}">${n}</option>`).join('')}</select></label>
<label>Flight / route<input type="search" id="fFlight" placeholder="PF 718 or ISB JED"></label>
<label>Any hotel<input type="search" id="fHotel" placeholder="Hotel name"></label>
<label>Departure from<input type="date" id="fFrom"></label><label>Departure to<input type="date" id="fTo"></label>
${showP ? '<label>Minimum price (PKR)<input type="number" min="0" id="fMin" placeholder="No minimum"></label><label>Maximum price (PKR)<input type="number" min="0" id="fMax" placeholder="No maximum"></label>' : ''}
<label class="group-filter-seats"><input type="checkbox" id="fSeats"> Only with seats</label>
</div></details>
<button type="button" class="group-filter-clear" id="fClear">Clear filters</button>
</div></div><p id="gcount" class="mut" role="status" aria-live="polite"></p>
<div id="glist">${gs.length ? gs.map(card).join('') : `<div class="em"><h2>No departures published right now</h2><p>Message us on WhatsApp and we will share the next available groups.</p></div>`}</div><p class="nr" id="gnone" hidden>No departures match these filters.</p></section>
<section class="w sec txt"><h2>Umrah group packages from Pakistan</h2><p>Group Umrah packages are the most economical way to perform Umrah: flights, visa, hotels and transport are booked together on a fixed departure date. ${esc(co().name || 'The Umrah Store')} lists every confirmed departure with the airline, the outbound and return flight numbers, the Makkah and Madinah hotels with their distance from the Haram, and the price for sharing, quad, triple and double rooms.</p><p>Need your own dates or a different hotel? Use the <a href="${PAGES.calc.path}">Umrah package calculator</a> or add private transfers with <a href="${PAGES.transport.path}">Umrah transport booking</a>.</p></section>
${leadDialog()}`;
  return shell(req, pg, { body, ld, scripts: '<script src="/group-filter.js" defer></script><script src="/pub.js" defer></script>' });
}

const leadDialog = () => `<dialog id="lead"><form method="dialog" id="leadf"><h2>Send enquiry</h2><p class="mut" id="leadsum"></p><label>Your name<input name="name" required autocomplete="name"></label><label>Phone / WhatsApp<input name="phone" required type="tel" autocomplete="tel" inputmode="tel"></label><label>Email (optional)<input name="email" type="email" autocomplete="email"></label><label>Message (optional)<textarea name="message" rows="2"></textarea></label><input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true"><p class="err" id="leaderr" role="alert"></p><div class="ac"><button type="button" class="b" id="leadx">Cancel</button><button class="b pri" id="leadgo">Send enquiry</button></div></form></dialog>`;

/* ---------- calculator ---------- */
function calcPage(req) {
  const pg = PAGES.calc, inv = Inv.publicSnapshot(), c = inv.calc;
  const ld = [{ '@context': 'https://schema.org', '@type': 'WebApplication', name: 'Umrah Package Calculator', url: baseUrl(req) + pg.path, applicationCategory: 'TravelApplication', operatingSystem: 'Any', description: pg.desc, offers: { '@type': 'Offer', price: '0', priceCurrency: 'PKR' } },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [
      { '@type': 'Question', name: 'How is the Umrah package price calculated?', acceptedAnswer: { '@type': 'Answer', text: 'Hotel rates are per night. Sharing rates are per person; every other room type is per room. Visa is charged per traveller on a tier that gets cheaper as the group grows, and the total is converted from Saudi riyals to Pakistani rupees at the current rate.' } },
      { '@type': 'Question', name: 'Are infants charged?', acceptedAnswer: { '@type': 'Answer', text: 'Infants do not take a bed so no hotel charge is added, but they are counted for the visa because a visa is issued per passport.' } },
      { '@type': 'Question', name: 'Is the calculator price final?', acceptedAnswer: { '@type': 'Answer', text: 'It is an instant estimate from our current rates. Our team confirms availability and the final price before you pay anything.' } }] }];
  const ready = inv.hotels.length && inv.visaTiers.length && c.pkrPerSar;
  const body = `<section class="hero"><div class="w"><h1>${pg.h1}</h1><p class="lead">Pick your hotels, dates, visa and transport. The price updates as you go, in Saudi riyals and Pakistani rupees.</p></div></section>
<section class="w sec"><div id="app" data-app="calc"><noscript><p class="em">Please enable JavaScript to use the calculator, or WhatsApp us your dates and we will quote you.</p></noscript>${ready ? '<div class="ld">Loading calculator…</div>' : '<div class="em"><h2>Calculator is being updated</h2><p>Our rates are being refreshed. Message us on WhatsApp for an instant quote.</p></div>'}</div></section>
<section class="w sec txt"><h2>How the Umrah package price is worked out</h2><p>Hotels are priced per night using the rate that applies on your check-in date. Sharing rooms are charged per person; double, triple, quad and quint rooms are charged per room. Umrah visa is priced per traveller, and the per-person visa fee drops as your group gets bigger. Add private transport between Jeddah, Makkah and Madinah and flights if you need them.</p><p>Looking for fixed-date departures instead? See our <a href="${PAGES.groups.path}">Umrah group packages</a>.</p></section>${leadDialog()}`;
  return shell(req, pg, { body, ld, scripts: ready ? '<script src="/engine.js"></script><script src="/pub.js" defer></script>' : '<script src="/pub.js" defer></script>' });
}

/* ---------- transport ---------- */
function transportPage(req) {
  const pg = PAGES.transport, inv = Inv.publicSnapshot(), c = inv.calc, base = baseUrl(req);
  const routes = inv.tRoutes.map(r => ({ r, opts: E.routeOptions(r.id, inv.tVehicles, inv.tPrices) })).filter(x => x.opts.length);
  const ld = [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Umrah transport routes', itemListElement: routes.slice(0, 50).map(({ r, opts }, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Service', name: r.origin + ' to ' + r.dest + ' transfer', serviceType: 'Umrah transport', areaServed: 'Saudi Arabia', provider: { '@type': 'TravelAgency', name: co().name }, offers: { '@type': 'AggregateOffer', priceCurrency: 'SAR', lowPrice: Math.min(...opts.map(o => o.amt)), highPrice: Math.max(...opts.map(o => o.amt)), offerCount: opts.length } } })) },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [
      { '@type': 'Question', name: 'How much is a Jeddah airport to Makkah transfer?', acceptedAnswer: { '@type': 'Answer', text: 'Fares are fixed per vehicle and route. Pick the route and vehicle in the booking tool to see the exact price in Saudi riyals and Pakistani rupees.' } },
      { '@type': 'Question', name: 'Can I book a return transfer?', acceptedAnswer: { '@type': 'Answer', text: 'Yes. Tick return trip and the reverse journey is added to the same booking.' } },
      { '@type': 'Question', name: 'What if I have more passengers than the vehicle standard capacity?', acceptedAnswer: { '@type': 'Answer', text: 'Some vehicles have a small extra-passenger charge beyond a threshold. It is added to the total automatically.' } }] }];
  const list = routes.length ? `<ul class="rl">${routes.map(({ r, opts }) => `<li><b>${esc(r.origin)} → ${esc(r.dest)}</b> <span>${esc(r.dur || '')}${r.km ? ' · ' + r.km + ' km' : ''}</span> <em>from SAR ${fnum(Math.min(...opts.map(o => o.amt)))}</em></li>`).join('')}</ul>` : '';
  const body = `<section class="hero"><div class="w"><h1>${pg.h1}</h1><p class="lead">Fixed fares for airport transfers, Makkah-Madinah intercity journeys and ziyarat tours. Choose a route, a vehicle and your date.</p></div></section>
<section class="w sec"><div id="app" data-app="transport"><noscript><p class="em">Please enable JavaScript to book online, or WhatsApp us your route and date.</p></noscript>${routes.length ? '<div class="ld">Loading transport booking…</div>' : '<div class="em"><h2>Transport fares are being updated</h2><p>Message us on WhatsApp for an instant quote.</p></div>'}</div>${list}</section>
<section class="w sec txt"><h2>Private transport for Umrah in Saudi Arabia</h2><p>We arrange sedans, family vans, coasters and buses with experienced drivers for Jeddah and Madinah airport transfers, Makkah to Madinah journeys and Makkah and Madinah ziyarat. Combine transport with a hotel quote in the <a href="${PAGES.calc.path}">Umrah package calculator</a>, or see ready-made <a href="${PAGES.groups.path}">Umrah group packages</a>.</p></section>${leadDialog()}`;
  return shell(req, pg, { body, ld, scripts: '<script src="/engine.js"></script><script src="/pub.js" defer></script>' });
}

/* ---------- promotions / offers ---------- */
function offersPage(req) {
  const pg = PAGES.offers, base = baseUrl(req), list = require('./promos').publicList();
  const price = p => (p.price ? `<div class="pr"><small>${esc(p.unit || 'from')}</small><b>PKR ${fnum(p.price)}</b>${p.oldPrice ? `<s>PKR ${fnum(p.oldPrice)}</s>` : ''}</div>` : '');
  const card = p => `<article class="gc oc" id="${esc(p.id)}">${p.image ? `<img class="oi" src="${esc(p.image)}" alt="${esc(p.title)}" width="640" height="360" loading="lazy" decoding="async">` : ''}<div class="gb"><div class="gh"><div><span class="tag">${esc(p.badge || p.typeLabel)}</span><h2>${esc(p.title)}</h2>${p.subtitle ? `<p>${esc(p.subtitle)}</p>` : ''}</div>${price(p)}</div>${p.desc ? `<p>${esc(p.desc)}</p>` : ''}${p.details.length ? `<ul class="hl">${p.details.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}${p.endsAt ? `<p class="mut">Valid until ${fd(p.endsAt)}</p>` : ''}<div class="ac"><button class="b pri" data-lead="offer" data-ref="${esc(p.id)}" data-sum="${esc(p.title)}">${esc(p.ctaText)}</button>${waLink('Assalam o Alaikum, I am interested in: ' + p.title) ? `<a class="b" href="${esc(waLink('Assalam o Alaikum, I am interested in: ' + p.title))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div></div></article>`;
  const ld = [{ '@context': 'https://schema.org', '@type': 'ItemList', name: pg.h1, numberOfItems: list.length, itemListElement: list.slice(0, 30).map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Offer', name: p.title, description: p.desc || p.subtitle || p.title, url: base + pg.path + '#' + p.id, ...(p.image ? { image: base + p.image } : {}), ...(p.price ? { price: p.price, priceCurrency: 'PKR' } : {}), ...(p.endsAt ? { priceValidUntil: p.endsAt } : {}), availability: 'https://schema.org/InStock', seller: { '@type': 'TravelAgency', name: co().name } } })) }];
  const body = `<section class="hero"><div class="w"><h1>${pg.h1}</h1><p class="lead">${list.length ? list.length + ' current offers' : 'New offers are added regularly'} - complete Umrah packages, Makkah and Madinah hotel deals and special promotions.</p></div></section><section class="w sec"><div id="glist">${list.length ? list.map(card).join('') : `<div class="em"><h2>No offers right now</h2><p>Message us on WhatsApp and we will share the best current deal for your dates.</p></div>`}</div></section>${leadDialog()}`;
  return shell(req, pg, { body, ld, scripts: '<script src="/pub.js" defer></script>' });
}

/* ---------- sitemap / robots / manifest / index meta ---------- */
const HOME_IMAGES = [['brand/og-image.jpg', 'The Umrah Store - Umrah packages, flights, visas and transport'], ['media/photos/makkah-kaaba-night-1600.webp', 'Kaaba and the Haram at night - Umrah packages from Pakistan'], ['media/photos/madinah-masjid-nabawi-day-1600.webp', 'Masjid an-Nabawi and the green dome in Madinah - Madinah hotels'], ['media/photos/saudia-boeing-777-landing-1600.webp', 'Saudia Boeing 777 - Umrah flights from Pakistan'], ['media/photos/fleet-toyota-hiace-van-1600.webp', 'Toyota Hiace van - Umrah transport in Makkah and Madinah']];
function sitemap(req) {
  const b = baseUrl(req), t = today(), urls = [['/', '1.0', 'weekly'], ...Object.values(PAGES).filter(p => FLIGHTS_ON || p !== PAGES.flights).map(p => [p.path, p.path === PAGES.groups.path ? '0.9' : p.path === PAGES.contact.path || p.path === PAGES.faq.path ? '0.6' : '0.8', p.path === PAGES.groups.path ? 'daily' : 'weekly'])];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.map(([u, p, f]) => `<url><loc>${esc(b + u)}</loc><lastmod>${t}</lastmod><changefreq>${f}</changefreq><priority>${p}</priority>${u === '/' ? HOME_IMAGES.map(([f2, cap]) => `<image:image><image:loc>${esc(b)}/${f2}</image:loc><image:caption>${esc(cap)}</image:caption></image:image>`).join('') : ''}</url>`).join('\n')}\n</urlset>\n`;
}
const robots = req => `User-agent: *\nAllow: /\nAllow: /media/\nAllow: /brand/\n${Object.values(PAGES).filter(p => FLIGHTS_ON || p !== PAGES.flights).map(p => 'Allow: ' + p.path).join('\n')}\nDisallow: /api/\nDisallow: /app\nDisallow: /v/\nDisallow: /pay/\nDisallow: /receipt\nDisallow: /receipts/\nDisallow: /payfast/\n\nSitemap: ${baseUrl(req)}/sitemap.xml\n`;
const manifest = req => ({ name: co().name || 'The Umrah Store', short_name: 'Umrah Store', description: 'Umrah packages, group departures, visas, hotels and transport.', start_url: '/', scope: '/', display: 'standalone', background_color: '#050505', theme_color: '#050505', lang: 'en', icons: [{ src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] });

/** SEO head + crawlable fallback for the app shell (index.html) */
function indexHtml(req, raw) {
  const c = co(), b = baseUrl(req), name = c.name || 'The Umrah Store', desc = 'Umrah group packages, hotels, visas, flights and private transport. Agents and suppliers sign in to manage bookings, vouchers and ledgers.';
  const org = { '@context': 'https://schema.org', '@graph': [{ '@type': 'TravelAgency', '@id': b + '/#org', name, url: b + '/', logo: b + '/brand/icon-512.png', image: b + '/brand/og-image.jpg', description: 'Premium Islamic travel: Umrah packages, group departures, visas, hotels and transport.', ...(c.phone ? { telephone: c.phone } : {}), ...(c.email ? { email: c.email } : {}), areaServed: ['PK', 'SA'] }, { '@type': 'WebSite', '@id': b + '/#site', url: b + '/', name, publisher: { '@id': b + '/#org' } }] };
  const head = `<title>${esc(name)} - Umrah Packages, Group Departures, Visas &amp; Transport</title>
<meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(b)}/"><meta name="robots" content="index,follow">
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(name)}"><meta property="og:title" content="${esc(name)} - Umrah Packages &amp; Group Departures"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(b)}/"><meta property="og:image" content="${esc(b)}/brand/og-image.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(name)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(b)}/brand/og-image.jpg">
<link rel="icon" href="/brand/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/brand/icon-32.png"><link rel="apple-touch-icon" href="/brand/icon-180.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" as="image" href="/brand/logo-320.webp" type="image/webp">
<script type="application/ld+json">${json(org)}</script>`;
  const noscript = `<noscript><main style="font-family:system-ui;max-width:640px;margin:8vh auto;padding:18px"><h1>${esc(name)}</h1><p>${esc(desc)}</p><ul><li><a href="${PAGES.groups.path}">Umrah group packages</a></li><li><a href="${PAGES.calc.path}">Umrah package calculator</a></li><li><a href="${PAGES.transport.path}">Umrah transport booking</a></li></ul><p>Please enable JavaScript to sign in.</p></main></noscript>`;
  return raw.replace(/<title>[\s\S]*?<\/title>\s*<meta name="theme-color"[^>]*>\s*<link rel="icon"[^>]*>/, '<meta name="theme-color" content="#050505">\n' + head).replace('<div id="root">', noscript + '<div id="root">');
}


/* ---------- content pages (flights, hotels, visa, contact, faq) + landing page head ---------- */
const FAQS = {
  general: [
    ['What does The Umrah Store offer?', 'Umrah group packages, custom Umrah packages, flights to Jeddah and Madinah, Makkah and Madinah hotels, Umrah visas and private transport in Saudi Arabia. Travel agents get a B2B portal with their own ledger, vouchers and live fares.'],
    ['How do I book?', 'Send an enquiry on this website or WhatsApp us. Our team confirms availability and the final price before you pay anything. Registered travel agents can book directly from their agent account.'],
    ['How can I pay?', 'You can pay by bank transfer, JazzCash, Easypaisa or online by card, wallet and bank through PayFast. We send a payment link and issue a receipt for every payment.'],
    ['Is my booking confirmed instantly?', 'Bookings are confirmed after our team approves them and the suppliers confirm each service. You receive a voucher with a shareable link once it is approved.'],
    ['What are your office locations?', 'We have branches in Lahore, Okara and Islamabad. Call or WhatsApp the office to visit or to book remotely.']
  ],
  visa: [
    ['Which documents are needed for an Umrah visa?', 'A passport valid for at least six months, a clear passport-size photo with a white background and, for some travellers, vaccination proof. Women under a certain age may need a mahram. Our team checks the current rules for every booking.'],
    ['How long does the Umrah visa take?', 'Processing time depends on the season and the Saudi authorities. We tell you the expected time when you apply and keep you updated until the visa is issued.'],
    ['Is the visa included in group packages?', 'Yes. Group packages include the visa, flights, hotels and transport as listed on each departure.'],
    ['Can I get a visa without a package?', 'Yes. Ask for a visa-only quote. Group size changes the rate, so tell us how many travellers there are.']
  ],
  hotels: [
    ['Which hotels are closest to the Haram?', 'Each hotel lists its distance from Masjid al-Haram or Masjid an-Nabawi. Closer hotels cost more, so choose by walking distance and budget.'],
    ['What room types are available?', 'Sharing (per person), double, triple, quad and quint rooms depending on the hotel. Sharing is priced per person; other room types are priced per room.'],
    ['Can I choose the number of nights in Makkah and Madinah?', 'Yes. Use the Umrah package calculator to set nights for each city and see the price instantly.']
  ],
  flights: [
    ['Which cities do you fly from?', 'Lahore, Karachi, Islamabad, Multan, Peshawar, Sialkot and other Pakistani airports to Jeddah and Madinah, plus other worldwide routes on request.'],
    ['Are fares shown live?', 'Live fares are shown to registered travel agents. Pilgrims can send an enquiry and our desk replies with the best available fare and baggage details.'],
    ['Do you sell group seats?', 'Yes. Group departures list the airline, flight numbers, dates and seats left on the group packages page.']
  ]
};
const faqLd = list => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: list.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = list => `<div class="faq">${list.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`;
const ctaBlock = (title, text, kind, summary) => `<div class="cta2"><div><h2>${esc(title)}</h2><p>${esc(text)}</p></div><div class="ac"><button class="b pri" data-lead="${kind}" data-sum="${esc(summary)}">Send enquiry</button>${waLink('Assalam o Alaikum, ' + summary) ? `<a class="b wa2" href="${esc(waLink('Assalam o Alaikum, ' + summary))}" target="_blank" rel="noopener">WhatsApp us</a>` : ''}</div></div>`;
const hero = (pg, lead, acts = '') => `<section class="hero"><div class="w"><div class="crumb"><a href="/">Home</a> / ${esc(pg.nav)}</div><h1>${esc(pg.h1)}</h1><p class="lead">${esc(lead)}</p>${acts ? `<div class="acts">${acts}</div>` : ''}</div></section>`;

const ROUTES = [['Lahore', 'LHE', 'Jeddah', 'JED'], ['Karachi', 'KHI', 'Jeddah', 'JED'], ['Islamabad', 'ISB', 'Jeddah', 'JED'], ['Multan', 'MUX', 'Jeddah', 'JED'], ['Peshawar', 'PEW', 'Jeddah', 'JED'], ['Sialkot', 'SKT', 'Jeddah', 'JED'], ['Lahore', 'LHE', 'Madinah', 'MED'], ['Karachi', 'KHI', 'Madinah', 'MED'], ['Islamabad', 'ISB', 'Madinah', 'MED']];

function flightsPage(req) {
  const pg = PAGES.flights, base = baseUrl(req);
  const cards = ROUTES.map(r => `<a class="ic2" href="/?from=${r[1]}&amp;to=${r[3]}" style="text-decoration:none"><span class="tag">${r[1]} to ${r[3]}</span><h3>${r[0]} to ${r[2]} flights</h3><p>Compare airlines, timings and baggage for Umrah travel.</p></a>`).join('');
  const ld = [faqLd(FAQS.flights), { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Umrah flight routes from Pakistan', itemListElement: ROUTES.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r[0] + ' to ' + r[2] + ' flights', url: base + '/?from=' + r[1] + '&to=' + r[3] })) }];
  const body = hero(pg, 'Flights from Pakistan to Jeddah and Madinah for Umrah. Registered agents see live fares; pilgrims get a quote from our desk.', '<a class="b pri" href="/portal">Search live fares</a><a class="b" href="/portal#/signup">Become a partner</a>') +
`<section class="w sec"><h2 style="font:800 22px var(--sans);margin-bottom:12px">Popular Umrah routes</h2><div class="cards">${cards}</div></section>
<section class="w sec txt"><h2>Book Umrah flights with confidence</h2><p>Most pilgrims fly into Jeddah (JED) for Makkah or into Madinah (MED) when starting with the Prophet's Mosque. Direct flights are available from the major Pakistani cities and one-stop options are often cheaper in peak season. Baggage allowance, flight times and fare rules differ by airline, so we confirm every detail before you pay.</p><p>Travel agents can sign in to the agent portal for live airline fares, cabin and baggage options, layover details and instant requests to our desk. Everything posts to your own ledger automatically.</p></section>
<section class="w sec txt"><h2>Flight FAQs</h2>${faqHtml(FAQS.flights)}</section>
<div class="w">${ctaBlock('Need a fare for your dates?', 'Tell us the route, dates and number of travellers and we will reply with the best fare.', 'flight', 'Flight enquiry from the website')}</div>${leadDialog()}`;
  return shell(req, pg, { body, ld, scripts: '<script src="/pub.js" defer></script>' });
}

function hotelsPage(req) {
  const pg = PAGES.hotels, inv = Inv.publicSnapshot();
  const by = c => inv.hotels.filter(h => h.city === c);
  const card = h => hotelCard(h, !!inv.calc.publicPrices);
  const sect = (t, a) => a.length ? `<section class="w sec"><h2 style="font:800 22px var(--sans);margin-bottom:12px">${t}</h2><div class="cards">${a.map(card).join('')}</div></section>` : '';
  const ld = [faqLd(FAQS.hotels), ...(inv.hotels.length ? [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Umrah hotels', itemListElement: inv.hotels.slice(0, 40).map((h, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Hotel', name: h.name, address: { '@type': 'PostalAddress', addressLocality: h.city === 'MADINAH' ? 'Madinah' : 'Makkah', addressCountry: 'SA' }, ...(h.stars ? { starRating: { '@type': 'Rating', ratingValue: h.stars } } : {}) } })) }] : [])];
  const body = hero(pg, 'Stay close to Masjid al-Haram and Masjid an-Nabawi. Choose by stars, walking distance and room type, then price the whole trip in the calculator.', `<a class="b pri" href="${PAGES.calc.path}">Price my trip</a><a class="b" href="${PAGES.makkah.path}">Makkah hotels</a><a class="b" href="${PAGES.madinah.path}">Madinah hotels</a>`) +
    (sect('Makkah hotels', by('MAKKAH')) + sect('Madinah hotels', by('MADINAH')) || `<section class="w sec"><div class="em"><h2>Hotel list is being updated</h2><p>Message us your dates and budget and we will send the best options near the Haram.</p></div></section>`) +
`<section class="w sec txt"><h2>Choosing an Umrah hotel</h2><p>The walking distance to the Haram matters most for elderly pilgrims and families. Hotels in towers close to the Haram cost more per night; hotels a short shuttle away are cheaper. In Madinah, the area around the Prophet's Mosque is compact, so even mid-range hotels are an easy walk.</p><p>Use our <a href="${PAGES.calc.path}">Umrah package calculator</a> to combine hotels, visa and transport, or send an enquiry and our team will propose a package.</p></section>
<section class="w sec txt"><h2>Hotel FAQs</h2>${faqHtml(FAQS.hotels)}</section><div class="w">${ctaBlock('Want help choosing?', 'Tell us dates, group size and budget. We reply with hotel options and a price.', 'hotel', 'Hotel enquiry from the website')}</div>${leadDialog()}`;
  return shell(req, pg, { body, ld, scripts: '<script src="/pub.js" defer></script>' });
}

/* ---------- Makkah / Madinah landing pages: real inventory + practical guidance ---------- */
const CITY = {
  MAKKAH: {
    key: 'makkah', name: 'Makkah', haram: 'Masjid al-Haram', area: 'Haram area',
    lead: 'Hotels in Makkah for Umrah, from towers beside Masjid al-Haram to good-value stays a short shuttle away. Compare stars, walking distance and room types, then price your whole trip.',
    areas: [
      ['Around the Haram (Ajyad, Clock Tower side)', 'The closest hotels, often a few minutes on foot. Highest nightly rates; ideal for elderly pilgrims, wheelchair users and families who want to return to the room between prayers.'],
      ['Misfalah, Ibrahim Al-Khalil road and nearby', 'A moderate walk or a short taxi ride. A good balance of price and access for most groups.'],
      ['Aziziyah and farther districts', 'Lower rates, larger rooms, usually with a hotel shuttle to the Haram. Best for budget groups who are comfortable with daily transfers.']
    ],
    tips: ['Ask for the walking time and the route to the Haram, not just the straight-line distance. Gates, tunnels and crowd barriers change the real walk.', 'Peak seasons (Ramadan, school holidays and the weeks before Hajj) sell out early and nightly rates rise sharply: book as soon as your dates are fixed.', 'Check the room occupancy (double, triple, quad) and whether breakfast or other meals are included before comparing prices.', 'Confirm check-in and check-out times in advance: early arrival is common after overnight flights and rooms are not always ready.'],
    faq: [['How close should my Makkah hotel be to the Haram?', 'It depends on who is travelling. For elderly pilgrims, small children or anyone who finds long walks difficult, choose a hotel within a short, level walk of the Haram. Healthy groups on a budget often save a lot by staying a little farther away and using the hotel shuttle.'],
      ['Can you book Makkah hotels together with the visa and flights?', 'Yes. We combine hotel, visa, flights and private transport in one package, or you can book the hotel only. Use the package calculator for an instant estimate.'],
      ['Are the rates per room or per person?', 'Hotels are priced per room per night for the occupancy you choose. Our calculator converts this to a per-person price for sharing rooms and confirms the final amount before you pay.']]
  },
  MADINAH: {
    key: 'madinah', name: 'Madinah', haram: "Masjid an-Nabawi (the Prophet's Mosque)", area: "area around the Prophet's Mosque",
    lead: "Hotels in Madinah for Umrah and ziyarat, close to Masjid an-Nabawi. Compare stars, walking distance and room types, then price your whole trip.",
    areas: [
      ['Markazia (central area beside the Mosque)', "The most convenient location: the Mosque is within a short walk, with shops and restaurants around. Higher nightly rates, especially in busy seasons."],
      ['Surrounding streets and nearby districts', 'A little farther out, still walkable for most people, and noticeably better value than the central area.'],
      ['Quba and farther districts', 'Quieter and cheaper. Plan on a taxi or hotel shuttle for daily prayers; convenient for visiting Quba Mosque.']
    ],
    tips: ["The area around the Prophet's Mosque is compact, so even mid-range hotels are usually an easy walk. Distance matters less here than in Makkah.", 'Madinah stays are often short (three to five nights). Match your hotel nights to your Makkah dates and your flight times so you are not paying for unused nights.', 'Ziyarat commonly includes Quba Mosque, Masjid al-Qiblatayn, the Uhud area and the Qur\'an printing complex. Our private transport covers these half-day tours.', 'Visits to the Rawdah are scheduled through the official Nusuk platform. Ask our team for the current process before you travel.'],
    faq: [['How many nights should I stay in Madinah?', 'Most Umrah itineraries spend three to five nights in Madinah. Longer stays are common for families who want more time for prayers and ziyarat. Tell us your dates and we will suggest the split between Makkah and Madinah.'],
      ['Is it better to stay right next to the Prophet\'s Mosque?', 'It is the most convenient option and especially helpful for elderly pilgrims. Because the central area is compact, many pilgrims choose a good-value hotel a few streets away and still walk to the Mosque.'],
      ['Can you arrange airport and ziyarat transport in Madinah?', 'Yes. We offer airport transfers, Makkah to Madinah intercity transport and ziyarat tours in sedans, vans, coasters and buses. See our transport booking page for fares.']]
  }
};
const hotelFrom = h => { let m = 0; (h.rooms || []).forEach(r => (r.rates || []).forEach(x => { if (x.amt && (!m || x.amt < m)) m = x.amt; })); return m; };
const hotelCard = (h, showP) => { const cn = CITY[h.city === 'MADINAH' ? 'MADINAH' : 'MAKKAH'], from = showP ? hotelFrom(h) : 0, occ = [...new Set((h.rooms || []).map(r => r.name))].slice(0, 4);
  return `<article class="ic2 hc">${h.img ? `<div class="hcimg"><img src="${esc(h.img)}" alt="${esc(h.name)} in ${esc(cn.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></div>` : ''}<span class="tag">${esc(cn.name)}${h.area ? ' · ' + esc(h.area) : ''}</span><h3>${esc(h.name)}</h3>${h.stars ? `<span class="stars" role="img" aria-label="${h.stars} star hotel">${'&#9733;'.repeat(h.stars)}<span class="mut"> ${h.stars}-star</span></span>` : ''}<ul class="hf"><li>${h.dist ? esc(h.dist) + ' from ' + (h.city === 'MADINAH' ? "the Prophet's Mosque" : 'the Haram') : 'Close to the ' + esc(cn.area)}</li>${occ.length ? `<li>Rooms: ${occ.map(esc).join(', ')}</li>` : ''}${from ? `<li class="hpr">From <b>SAR ${fnum(from)}</b> per room per night</li>` : ''}</ul><div class="ac"><button class="b pri" data-lead="hotel" data-sum="${esc('Hotel enquiry: ' + h.name + ' (' + cn.name + ')')}">Get a quote</button>${waLink('Assalam o Alaikum, I would like a quote for ' + h.name + ' in ' + cn.name) ? `<a class="b wa2" href="${esc(waLink('Assalam o Alaikum, I would like a quote for ' + h.name + ' in ' + cn.name))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div></article>`; };

function cityPage(req, code) {
  const cn = CITY[code], pg = PAGES[cn.key], inv = Inv.publicSnapshot(), base = baseUrl(req), showP = !!inv.calc.publicPrices;
  const list = inv.hotels.filter(h => h.city === code).sort((a, b) => (b.stars || 0) - (a.stars || 0) || String(a.name).localeCompare(b.name));
  const other = code === 'MAKKAH' ? PAGES.madinah : PAGES.makkah;
  const ld = [faqLd(cn.faq),
    ...(list.length ? [{ '@context': 'https://schema.org', '@type': 'ItemList', name: cn.name + ' hotels for Umrah', itemListElement: list.slice(0, 40).map((h, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Hotel', name: h.name, url: base + pg.path + '#' + 'hotels', address: { '@type': 'PostalAddress', addressLocality: cn.name, addressCountry: 'SA' }, ...(h.stars ? { starRating: { '@type': 'Rating', ratingValue: h.stars } } : {}) } })) }] : []),
    { '@context': 'https://schema.org', '@type': 'Place', name: cn.name, address: { '@type': 'PostalAddress', addressLocality: cn.name, addressCountry: 'SA' } }];
  const body = hero(pg, cn.lead, `<a class="b pri" href="${PAGES.calc.path}">Price my trip</a><a class="b" href="#hotels">See hotels</a>`) +
`<section class="w sec" id="hotels"><h2 style="font:800 22px var(--sans);margin-bottom:12px">${esc(cn.name)} hotels${list.length ? ' (' + list.length + ')' : ''}</h2>${list.length ? `<div class="cards">${list.map(h => hotelCard(h, showP)).join('')}</div>${showP ? '' : '<p class="mut" style="margin-top:10px">Rates depend on your dates and room type. Send an enquiry and we reply with an exact price.</p>'}` : `<div class="em"><h2>${esc(cn.name)} hotel list is being updated</h2><p>Message us your dates, group size and budget and we will send the best options near ${esc(cn.haram)}.</p></div>`}</section>
<section class="w sec"><h2 style="font:800 22px var(--sans);margin-bottom:12px">Where to stay in ${esc(cn.name)}</h2><div class="cards">${cn.areas.map(a => `<div class="ic2"><h3>${esc(a[0])}</h3><p>${esc(a[1])}</p></div>`).join('')}</div></section>
<section class="w sec txt"><h2>Tips for choosing your ${esc(cn.name)} hotel</h2><ul class="tips">${cn.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>
<section class="w sec"><div class="cards"><a class="ic2" href="${PAGES.calc.path}" style="text-decoration:none"><span class="tag">Calculator</span><h3>Price the whole trip</h3><p>Hotels, visa and transport in SAR and PKR.</p></a><a class="ic2" href="${PAGES.transport.path}" style="text-decoration:none"><span class="tag">Transport</span><h3>Airport and ziyarat transport</h3><p>Fixed fares in sedans, vans, coasters and buses.</p></a><a class="ic2" href="${other.path}" style="text-decoration:none"><span class="tag">Next stop</span><h3>${esc(other.h1)}</h3><p>Plan the other half of your Umrah.</p></a></div></section>
<section class="w sec txt"><h2>${esc(cn.name)} hotel FAQs</h2>${faqHtml(cn.faq)}</section>
<div class="w">${ctaBlock('Want help choosing in ' + cn.name + '?', 'Tell us dates, group size and budget. We reply with options and a price.', 'hotel', cn.name + ' hotel enquiry from the website')}</div>${leadDialog()}`;
  return shell(req, pg, { body, ld, scripts: '<script src="/pub.js" defer></script>' });
}
const makkahPage = req => cityPage(req, 'MAKKAH'), madinahPage = req => cityPage(req, 'MADINAH');

function visaPage(req) {
  const pg = PAGES.visa, inv = Inv.publicSnapshot(), showP = !!inv.calc.publicPrices;
  const tiers = inv.visaTiers.map(t => `<div class="ic2"><span class="tag">${esc(t.type || 'Umrah visa')}</span><h3>${esc(t.label || (t.min + (t.max == null ? '+' : ' to ' + t.max) + ' travellers'))}</h3><p>${t.min}${t.max == null ? '+' : ' to ' + t.max} travellers</p>${showP ? `<div class="hpr">SAR ${fnum(t.amt)} <small style="font-size:12px;color:var(--mute)">per person</small></div>` : '<p>Ask us for today\'s rate.</p>'}</div>`).join('');
  const steps = [['Send passports', 'Share clear passport scans and photos on WhatsApp or through your agent account.'], ['We check and submit', 'Our team verifies the documents and submits the visa application.'], ['Receive your visa', 'You get the visa copy and travel voucher before departure.']];
  const ld = [faqLd(FAQS.visa), { '@context': 'https://schema.org', '@type': 'Service', name: 'Umrah visa processing', serviceType: 'Umrah visa', provider: { '@type': 'TravelAgency', name: co().name || 'The Umrah Store', url: baseUrl(req) + '/' }, areaServed: 'PK', description: pg.desc }];
  const body = hero(pg, 'Visa processing for individuals, families and groups, handled by a team that does it every day.', '<button class="b pri" data-lead="visa" data-sum="Umrah visa enquiry from the website">Apply for a visa</button>') +
`<section class="w sec"><h2 style="font:800 22px var(--sans);margin-bottom:12px">How it works</h2><div class="cards">${steps.map((x, i) => `<div class="ic2"><span class="tag">Step ${i + 1}</span><h3>${x[0]}</h3><p>${x[1]}</p></div>`).join('')}</div></section>
${tiers ? `<section class="w sec"><h2 style="font:800 22px var(--sans);margin:10px 0 12px">Visa rates by group size</h2><div class="cards">${tiers}</div></section>` : ''}
<section class="w sec txt"><h2>Umrah visa from Pakistan: what to know</h2><p>You need a passport valid for at least six months and a recent photo. Visa rules and processing times are set by the Saudi authorities and can change, so we confirm the latest requirements for each application. Group size can change the per-person visa rate.</p></section>
<section class="w sec txt"><h2>Visa FAQs</h2>${faqHtml(FAQS.visa)}</section><div class="w">${ctaBlock('Ready to apply?', 'Send your details and our visa desk will contact you.', 'visa', 'Umrah visa enquiry from the website')}</div>${leadDialog()}`;
  return shell(req, pg, { body, ld, scripts: '<script src="/pub.js" defer></script>' });
}

function contactPage(req) {
  const pg = PAGES.contact, c = co(), base = baseUrl(req), tel = String(c.phone || '').replace(/[^+\d]/g, '');
  const ld = [{ '@context': 'https://schema.org', '@type': 'ContactPage', name: pg.title, url: base + pg.path, mainEntity: { '@id': base + '/#org' } }];
  const body = hero(pg, 'Talk to a real person. We reply on WhatsApp fastest.') +
`<section class="w sec"><div class="cards">${tel ? `<div class="ic2"><span class="tag">Phone</span><h3><a href="tel:${esc(tel)}">${esc(c.phone)}</a></h3><p>Call the main office.</p></div>` : ''}${waLink('Assalam o Alaikum') ? `<div class="ic2"><span class="tag">WhatsApp</span><h3><a href="${esc(waLink('Assalam o Alaikum, I need help with Umrah booking'))}" target="_blank" rel="noopener">Chat on WhatsApp</a></h3><p>Fastest way to get a quote.</p></div>` : ''}${c.email ? `<div class="ic2"><span class="tag">Email</span><h3><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></h3><p>For documents and agent enquiries.</p></div>` : ''}<div class="ic2"><span class="tag">Branches</span><h3>Lahore · Okara · Islamabad</h3><p>${esc(c.address || 'Visit any of our offices.')}</p></div></div></section>
<section class="w sec txt"><h2>Questions</h2>${faqHtml(FAQS.general)}</section><div class="w">${ctaBlock('Send us your plan', 'Share dates, travellers and budget. We will reply with options.', 'contact', 'General enquiry from the website')}</div>${leadDialog()}`;
  return shell(req, pg, { body, ld, scripts: '<script src="/pub.js" defer></script>' });
}

function faqPage(req) {
  const pg = PAGES.faq, all = [...FAQS.general, ...FAQS.visa, ...FAQS.hotels, ...FAQS.flights];
  const body = hero(pg, 'Quick answers on visas, packages, hotels, flights and payments.') + `<section class="w sec txt">${faqHtml(all)}</section><div class="w">${ctaBlock('Still have a question?', 'Ask our team directly.', 'contact', 'Question from the FAQ page')}</div>${leadDialog()}`;
  return shell(req, pg, { body, ld: [faqLd(all)], scripts: '<script src="/pub.js" defer></script>' });
}

/** Landing page (agent portal) head: full SEO + social preview + crawlable fallback content. */
function portalHtml(req, raw) {
  const c = co(), b = baseUrl(req), name = c.name || 'The Umrah Store';
  const t = name + ' | Umrah Packages, Flights & Agent Portal';
  const d = 'Umrah group packages, flights to Jeddah and Madinah, Makkah and Madinah hotels, visas and transport from Pakistan. Travel agents: live airline fares, ledger and vouchers in one B2B portal. Lahore, Okara, Islamabad.';
  const org = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'TravelAgency', '@id': b + '/#org', name, url: b + '/', logo: b + '/brand/icon-512.png', image: b + '/brand/og-image.jpg', description: d, ...(c.phone ? { telephone: c.phone } : {}), ...(c.email ? { email: c.email } : {}), areaServed: ['PK', 'SA'], priceRange: '$$', contactPoint: { '@type': 'ContactPoint', contactType: 'customer service', ...(c.phone ? { telephone: c.phone } : {}), availableLanguage: ['en', 'ur'] }, location: ['Lahore', 'Okara', 'Islamabad'].map(x => ({ '@type': 'Place', name: name + ' ' + x, address: { '@type': 'PostalAddress', addressLocality: x, addressCountry: 'PK' } })) },
    { '@type': 'WebSite', '@id': b + '/#site', url: b + '/', name, inLanguage: 'en', publisher: { '@id': b + '/#org' } },
    { '@type': 'WebPage', '@id': b + '/#home', url: b + '/', name: t, isPartOf: { '@id': b + '/#site' }, about: { '@id': b + '/#org' }, primaryImageOfPage: { '@type': 'ImageObject', url: b + '/brand/og-image.jpg', width: 1200, height: 630 } }] };
  const navLd = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Main navigation', itemListElement: ['groups', ...(FLIGHTS_ON ? ['flights'] : []), 'hotels', 'makkah', 'madinah', 'visa', 'calc', 'transport'].map((k, i) => ({ '@type': 'SiteNavigationElement', position: i + 1, name: PAGES[k].nav, url: b + PAGES[k].path })) };
  const head = `<title>${esc(t)}</title>
<meta name="description" content="${esc(d)}">
<meta name="keywords" content="Umrah packages, Umrah group packages Pakistan, flights to Jeddah, Madinah flights, Umrah visa, Makkah hotels, travel agent portal, B2B flights Pakistan, The Umrah Store">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<meta name="theme-color" content="#050505"><meta name="author" content="${esc(name)}"><meta name="format-detection" content="telephone=yes">
<link rel="canonical" href="${esc(b)}/">
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(name)}"><meta property="og:locale" content="en_PK"><meta property="og:title" content="${esc(t)}"><meta property="og:description" content="${esc(d)}"><meta property="og:url" content="${esc(b)}/"><meta property="og:image" content="${esc(b)}/brand/og-image.jpg"><meta property="og:image:secure_url" content="${esc(b)}/brand/og-image.jpg"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(name)} - Umrah packages, flights, visas and transport">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(t)}"><meta name="twitter:description" content="${esc(d)}"><meta name="twitter:image" content="${esc(b)}/brand/og-image.jpg"><meta name="twitter:image:alt" content="${esc(name)}">
<link rel="icon" href="/brand/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/brand/icon-32.png"><link rel="apple-touch-icon" href="/brand/icon-180.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" as="image" href="/media/photos/makkah-kaaba-night-1600.webp" type="image/webp" fetchpriority="high"><meta name="color-scheme" content="dark light">
<script type="application/ld+json">${json(org)}</script><script type="application/ld+json">${json(faqLd(FAQS.general))}</script><script type="application/ld+json">${json(navLd)}</script>`;
  const links = ['groups', ...(FLIGHTS_ON ? ['flights'] : []), 'hotels', 'makkah', 'madinah', 'visa', 'calc', 'transport', 'contact', 'faq'].map(k => `<li><a href="${PAGES[k].path}">${esc(PAGES[k].h1)}</a></li>`).join('');
  const seo = `<section class="seo" aria-label="About ${esc(name)}"><div class="seoin"><h2>${esc(name)}: Umrah packages, hotels and agent portal</h2><p>${esc(d)}</p><ul>${links}</ul></div></section>`;
  const nos = `<noscript><main style="font-family:system-ui;max-width:680px;margin:8vh auto;padding:18px;color:#fff"><h1>${esc(name)}</h1><p>${esc(d)}</p><ul>${links}</ul><p>Please enable JavaScript to use the agent portal.</p></main></noscript>`;
  return raw.replace(/<title>[\s\S]*?<link rel="manifest"[^>]*>/, head).replace(/<noscript>[\s\S]*?<\/noscript>/, nos).replace('<footer id="foot"></footer>', seo + '<footer id="foot"></footer>').replace(/__BASE__/g, b);
}

const notFoundPage = req => shell(req, { path: '/404', title: 'Page not found', nav: 'Not found', h1: 'Page not found', desc: 'This page does not exist.' }, { title: 'Page not found', desc: 'This page does not exist.', body: `<section class="hero"><div class="w"><h1>Page not found</h1><p class="lead">The page you are looking for has moved or does not exist.</p><div class="acts"><a class="b pri" href="/">Go home</a><a class="b" href="${PAGES.contact.path}">Contact us</a></div></div></section><section class="w sec txt"><h2>Popular pages</h2><div class="chips">${WEB_NAV.map(k => `<a href="${PAGES[k].path}">${esc(PAGES[k].h1)}</a>`).join('')}</div></section>`, extraHead: '<meta name="robots" content="noindex">' }).replace('<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">', '<meta name="robots" content="noindex">');

module.exports = { makkahPage, madinahPage, offersPage, PAGES, WEB_NAV, flightsPage, hotelsPage, visaPage, contactPage, faqPage, portalHtml, notFoundPage, groupsPage, calcPage, transportPage, sitemap, robots, manifest, indexHtml, baseUrl, esc };
