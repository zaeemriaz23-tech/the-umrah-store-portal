/* Bookings: list, travellers, form, detail, vouchers */
'use strict';
const BF_DEF = () => ({ id: '', partyId: '', category: (S.categories || [])[0] || 'Custom', pax: [{ n: '', pp: '', dob: '', nat: 'Pakistani', g: 'M', t: 'Adult', beds: true, visaNo: '', pnr: '' }], services: [], notes: '', internal: '', voucherMeta: { iata: '', saudiCompany: '', branch: '', voucherDate: '', manualNo: '', groupNo: '', familyHead: '', whatsapp: '', packageName: '', supplierVoucherNo: '', issuedBy: '', totalPax: '', totalBeds: '', adults: '', children: '', infants: '' }, groupRef: null, queryId: null, confirm: isAdmin(), force: false });
const SVC_DEF = type => {
  const d = { visa: { vtype: 'Umrah', entry: 'Single', duration: '', ref: '' }, hotel: { hotelId: '', roomId: '', rateAuto: false, sarNightRate: 0, rateLabel: '', city: 'Makkah', hotel: '', img: '', stars: '5', room: '', meal: 'Room only', rooms: 1, cin: '', cout: '', dist: '', confirm: '', priceBasis: 'room-night', qtyMode: 'auto' }, transport: { route: '', vehicle: '', date: '', time: '', pickup: '', drop: '' },
    flight: { airline: '', fno: '', from: '', to: '', date: '', dep: '', arr: '', pnr: '', cls: 'Economy', rfno: '', rdate: '', rfrom: '', rto: '', rdep: '', rarr: '' }, package: {}, other: { desc: '' } }[type];
  return { id: '', type, title: '', qty: 1, sell: '', cost: '', sellCurrency: 'SAR', sellAmount: '', costCurrency: 'SAR', costAmount: '', supId: '', conf: '', from: '', to: '', d: { ...d } };
};
const sfrom = s => ({ hotel: s.d.cin, flight: s.d.date, transport: s.d.date }[s.type] || s.from || ''), sto = s => ({ hotel: s.d.cout, flight: s.d.rdate || s.d.date, transport: s.d.date }[s.type] || s.to || '');

/* ======================= LIST ======================= */
const bf = () => UI.f.bookings || (UI.f.bookings = {});
const bfRate = () => +(inv().calc || {}).pkrPerSar || 0;
const bfToBase = (n, c) => { const x = Math.max(0, +n || 0); if (c !== 'SAR') return Math.round(x); const r = bfRate(); return r > 0 ? Math.round(x * r) : 0; };
const bfFromBase = (n, c) => { const x = Math.max(0, +n || 0); if (c !== 'SAR') return x; const r = bfRate(); return r > 0 ? x / r : 0; };
function bfCurrencyInit(s) { if (!s.sellCurrency) { s.sellCurrency = 'PKR'; s.sellAmount = +s.sell || 0; } else if (s.sellAmount == null) s.sellAmount = bfFromBase(s.sell, s.sellCurrency); if (!s.costCurrency) { s.costCurrency = 'PKR'; s.costAmount = +s.cost || 0; } else if (s.costAmount == null) s.costAmount = bfFromBase(s.cost, s.costCurrency); }
function bfCurrencyChange(i, kind, next) { const s = BF && BF.services[+i]; if (!s || !['sell','cost'].includes(kind) || !['SAR','PKR'].includes(next)) return; const old=s[kind+'Currency']||'PKR', native=+s[kind+'Amount']||0, rate=bfRate(); if(old==='SAR' && native>0 && !(rate>0)){toast('Set the office SAR → PKR rate before converting this amount. Your entered price has been kept.',true);return;} const base = +s[kind] || 0; s[kind + 'Currency'] = next; s[kind + 'Amount'] = bfFromBase(base, next); bfRender(); }
CHG.bfld = (v, t) => { bf()[t.dataset.k] = v; renderView(); };
INP.bsearch = debounce(v => { bf().q = v; const r = $('#bres'); if (r) { r.innerHTML = bres(); } }, 160);
ACT.bq = k => { bf().quick = bf().quick === k ? '' : k; renderView(); };
ACT.bmore = () => { bf().lim = (bf().lim || 60) + 100; renderView(); };

/* ======================= VOUCHERS ======================= */
async function makeV(bid, kind, sid, extra = {}) {
  const w = window.open('', '_blank');
  try {
    const r = await rpc('makeVoucher', { bid, kind, sid, ...extra }); S.rev = -1;
    const url = '/v/' + r.token;
    if (w && !w.closed) { try { w.opener = null; } catch (e) { /* ignore */ } w.location.replace(url); } else { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
    toast('Voucher ready'); load().then(renderView); return r;
  } catch (e) { if (w) w.close(); toast(e.message, true); }
}
ACT.v1 = id => makeV(id, 'all', '');
ACT.vk = a => { const [bid, kind, sid] = a.split('|'); makeV(bid, kind, sid || ''); };
ACT.vmenu = (id, t) => { const open = $('.pop', t.parentElement); $$('.pop').forEach(x => x.remove()); if (open) return; const b = S.bookings.find(x => x.id === id); const d = document.createElement('div'); d.className = 'pop';
  d.innerHTML = `<small>One-tap vouchers</small><button data-act="vk" data-a="${id}|all|">${ic('ticket')}Full booking voucher</button><hr><small>Per service</small>${b.services.filter(s => ['hotel', 'transport', 'flight', 'visa', 'package'].includes(s.type)).map(s => `<button data-act="vk" data-a="${id}|${s.type}|${s.id}">${ic(SVC[s.type].ic)}${esc(SVC[s.type].label)} - ${esc(s.title.slice(0, 26))}</button>`).join('')}<hr><button data-act="vcustom" data-a="${id}">${ic('edit')}Custom voucher...</button>`;
  t.parentElement.appendChild(d); setTimeout(() => document.addEventListener('click', () => $$('.pop').forEach(x => x.remove()), { once: true }), 0); };
ACT.vcustom = id => { UI.cv = [{ k: '', v: '' }, { k: '', v: '' }, { k: '', v: '' }]; openModal({ title: 'Custom voucher', body: `<div class="g1">${fld('Voucher title', '<input id="cv-t" placeholder="e.g. Ziyarat tour voucher">')}<div id="cv-rows"></div><button class="btn sm" data-act="cvAdd">${ic('plus', 'sm')}Add row</button>${fld('Notes', '<textarea id="cv-n"></textarea>')}</div>`, foot: `<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="cvGo" data-a="${id}">Create voucher</button>`, onOpen: cvDraw }); };
const cvDraw = () => { $('#cv-rows').innerHTML = UI.cv.map((r, i) => `<div class="g2" style="margin-bottom:8px"><input placeholder="Label" value="${esc(r.k)}" data-inp="cvk" data-i="${i}"><input placeholder="Value" value="${esc(r.v)}" data-inp="cvv" data-i="${i}"></div>`).join(''); };
INP.cvk = (v, t) => { UI.cv[t.dataset.i].k = v; }; INP.cvv = (v, t) => { UI.cv[t.dataset.i].v = v; };
ACT.cvAdd = () => { UI.cv.push({ k: '', v: '' }); cvDraw(); };
ACT.cvGo = async id => { closeModal(); await makeV(id, 'custom', '', { title: val('cv-t'), rows: UI.cv, notes: val('cv-n') }); };

/* ======================= DETAIL ======================= */
function svcDetail(s) {
  const d = s.d || {}, kv = (l, v) => (v ? `<div><div class="l">${l}</div><div class="v">${esc(v)}</div></div>` : '');
  const rows = { hotel: [kv('City', d.city), kv('Stars', d.stars ? '★'.repeat(+d.stars) : ''), kv('Check-in', fdate(d.cin)), kv('Check-out', fdate(d.cout)), kv('Room', d.room), kv('Rooms', d.rooms), kv('Nights', bfNights(d.cin || s.from, d.cout || s.to) || d.nights || ''), kv('Meal', d.meal), kv('Confirmation', d.confirm || s.conf), kv('Distance', d.dist)],
    transport: [kv('Route', d.route), kv('Vehicle', d.vehicle), kv('Date', d.date ? fdate(d.date) : ''), kv('Time', d.time), kv('Pick-up', d.pickup), kv('Drop-off', d.drop)],
    flight: [kv('Airline', d.airline), kv('Flight', d.fno), kv('Sector', (d.from || '') + ' → ' + (d.to || '')), kv('Date', d.date ? fdate(d.date) : ''), kv('Times', (d.dep || '') + ' - ' + (d.arr || '')), kv('PNR', d.pnr), kv('Return', d.rfno ? d.rfno + ' · ' + fdate(d.rdate) : '')],
    visa: [kv('Type', d.vtype), kv('Entry', d.entry), kv('Validity', d.duration), kv('Reference', d.ref)], package: [kv('Airline', d.airline), kv('Room', d.room), kv('Makkah', d.makkah ? d.makkah + ' (' + d.mkn + 'N)' : ''), kv('Madinah', d.madinah ? d.madinah + ' (' + d.mdn + 'N)' : ''), kv('Group', d.code)], other: [kv('Details', d.desc)] }[s.type] || [];
  const hotelMedia = s.type === 'hotel' && d.img ? `<div class=\"booking-hotel-image\"><img src=\"${esc(d.img)}\" alt=\"${esc(d.hotel || s.title || 'Hotel')}\" loading=\"lazy\" onerror=\"this.closest('.booking-hotel-image').style.display='none'\"><span><b>${esc(d.hotel || s.title || 'Hotel')}</b><small>${esc(d.city || '')}${d.stars ? ' · ' + esc(d.stars) + ' star' : ''}</small></span></div>` : '';
  return hotelMedia + rows.join('');
}
const canEdit = b => (isStaff() && can('bookings.edit')) || (isAgent() && b.status === 'Pending');
VIEWS.booking = {
  title: id => { const b = (S.bookings || []).find(x => x.id === id); return b ? 'Booking ' + b.no : 'Booking'; },
  render(id) {
    const b = (S.bookings || []).find(x => x.id === id || x.no === id); if (!b) return empty('search', 'Booking not found', 'It may have been removed.', '<a class="btn" href="#/bookings">Back to bookings</a>');
    const staff = isStaff(), sup = isSup(), vs = (S.vouchers || []).filter(v => v.bookingId === b.id);
    const sell = bSell(b), cost = bCost(b), cancelled = b.status === 'Cancelled';
    return `<div class="no-print" style="margin-bottom:10px"><a class="btn ghost sm" href="#/bookings">${ic('back', 'sm')}All bookings</a></div>
    ${b.status === 'Pending' ? `<div class="pendbar">${ic('clock')}<span>Awaiting administrator approval - vouchers show a PENDING watermark until approved.</span>${canApprove() ? `<span class="sp"><button class="btn pri sm" data-act="approve" data-a="${esc(b.id)}">${ic('check', 'sm')}Approve booking</button></span>` : ''}</div>` : ''}
    <div class="card"><div class="bhead"><div><div class="sub">Booking number</div><div class="big">${esc(b.no)}</div><div class="row" style="margin-top:6px">${sbadge(b.status)}<span class="pill">${esc(b.category)}</span>${staff ? `<span class="pill">${ic('users', 'sm')}<a href="#/account/${b.partyId}">${esc(P(b.partyId).name)}</a></span>` : ''}</div></div>
    <div class="acts no-print">${sup ? '' : `<div class="rel"><button class="btn gold" data-act="vmenu" data-a="${esc(b.id)}">${ic('ticket')}Voucher ${ic('chev', 'sm')}</button></div>`}${canEdit(b) && !cancelled ? `<a class="btn" href="#/bookingform/edit/${esc(b.id)}">${ic('edit')}Edit</a>` : ''}
    ${staff && can('bookings.edit') && b.status === 'Confirmed' ? `<button class="btn" data-act="setSt" data-a="${esc(b.id)}|Pending">Move to pending</button>` : ''}${(staff || (isAgent() && b.status === 'Pending')) && !cancelled ? `<button class="btn" data-act="cancelB" data-a="${esc(b.id)}">Cancel booking</button>` : ''}${staff && cancelled ? `<button class="btn" data-act="setSt" data-a="${esc(b.id)}|Pending">Reopen</button>` : ''}${can('bookings.delete') ? `<button class="btn ghost" data-act="delB" data-a="${esc(b.id)}" title="Delete permanently">${ic('trash')}</button>` : ''}</div></div>
    <div class="cp" style="border-top:1px solid var(--line2)"><div class="kvg"><div><div class="l">Travel start</div><div class="v">${b.from ? fdate(b.from) : '-'}</div></div><div><div class="l">Travel end / check-out</div><div class="v">${b.to ? fdate(b.to) : '-'}</div></div><div><div class="l">Booked</div><div class="v">${fdate(b.created)} &middot; ${esc(b.by)}</div></div>${b.approvedBy ? `<div><div class="l">Approved</div><div class="v">${esc(b.approvedBy)}</div></div>` : ''}${b.groupRef ? `<div><div class="l">Group package</div><div class="v">${esc(b.groupRef.gid)}</div></div>` : ''}</div></div></div>
    <div class="gap"></div><div class="gm"><div>
    <div class="card"><div class="ch"><h3>Travellers (${b.pax.length})</h3></div><div class="tw"><table class="t"><thead><tr><th>#</th><th>Name</th><th>Passport</th><th>Type</th><th>Beds</th><th>Visa no.</th><th>PNR</th><th>Nationality</th><th>DOB</th></tr></thead><tbody>${b.pax.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.n)}</b></td><td class="mono">${esc(x.pp)}</td><td>${esc(x.t)}</td><td>${x.beds === false ? 'No' : 'Yes'}</td><td>${esc(x.visaNo || '')}</td><td>${esc(x.pnr || '')}</td><td>${esc(x.nat)}</td><td>${x.dob ? fdate(x.dob) : '-'}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="gap"></div>${b.services.map(s => `<div class="card" style="margin-bottom:12px"><div class="ch"><span class="stype" style="color:${SVC[s.type].c}">${ic(SVC[s.type].ic)}${SVC[s.type].label}</span><h3>${esc(s.title)}</h3><span class="sp">${canCost() ? (s.supId ? `<span class="pill">${ic('building', 'sm')}${esc(P(s.supId).name)}</span>` : '<span class="pill">No supplier</span>') : ''}${s.cs === 'Confirmed' ? `<span class="bdg green">Conf. ${esc(s.conf)}</span>` : '<span class="bdg gray">Awaiting confirmation</span>'}</span></div>
    <div class="cp"><div class="kvg">${svcDetail(s)}</div><div class="row sb" style="margin-top:12px;padding-top:10px;border-top:1px dashed var(--line)"><span class="sub">Qty ${s.qty}${sup ? '' : ' × ' + fmt(s.sell)}${canCost() ? ' · cost ' + fmt(s.cost) + ' each' : ''}${sup ? ' · cost ' + fmt(s.cost) + ' each' : ''}${s.sellCurrency && s.sellAmount != null ? `<small class="sub" style="display:block;margin-top:3px">Original sale price: ${esc(CUR.fmtNative((+s.sellAmount||0)*(+s.qty||1),s.sellCurrency))}${s.sellCurrency==='SAR' && s.sellFxRate ? ' · FX snapshot 1 SAR = PKR '+esc(String(s.sellFxRate)) : ''}</small>` : ''}</span>${sup ? `<b>${fmt(lineCost(s))}</b>` : `<b class="num">${fmt(lineSell(s))}</b>`}</div>
    ${staff || sup ? `<div class="row no-print" style="margin-top:8px"><input id="cf-${esc(s.id)}" value="${esc(s.conf)}" placeholder="Supplier confirmation no." style="max-width:240px"><button class="btn sm" data-act="supConf" data-a="${esc(b.id)}|${esc(s.id)}">Save confirmation</button></div>` : ''}</div></div>`).join('')}
    ${b.notes ? `<div class="card cp"><div class="sec">Notes</div>${esc(b.notes)}</div>` : ''}${staff && b.internal ? `<div class="gap"></div><div class="card cp" style="background:var(--au0)"><div class="sec">Internal notes (staff only)</div>${esc(b.internal)}</div>` : ''}</div>
    <div>${sup ? '' : `<div class="card"><div class="ch"><h3>Financial summary</h3></div><div class="cp"><div class="row sb"><span>Total ${staff ? 'sale' : 'amount'}</span><b class="num">${fmt(sell)}</b></div>${staff ? `<div class="row sb"><span>Supplier cost</span><b class="num">${fmt(cost)}</b></div><div class="row sb" style="border-top:1px solid var(--line);margin-top:6px;padding-top:6px"><span>Profit</span><b class="num ${sell - cost < 0 ? 'neg' : 'pos'}">${fmt(sell - cost)}</b></div>` : ''}${cancelled ? '<div class="hint" style="margin-top:8px">Cancelled - amounts were reversed in the ledgers.</div>' : ''}</div></div><div class="gap"></div><div id="bfin" data-bid="${esc(b.id)}"></div><div class="gap"></div>`}
    ${vs.length ? `<div class="card"><div class="ch"><h3>Vouchers issued</h3></div>${vs.map(v => `<div class="item"><div class="mid"><b>${esc(v.no)}</b> <span class="pill">${esc(v.kind === 'all' ? 'Full' : v.kind)}</span><div class="sub">${ftime(v.createdAt)} &middot; ${esc(v.createdBy)}</div></div><a class="btn sm" target="_blank" href="/v/${v.token}">Open</a><button class="btn sm ghost" data-act="copyV" data-a="${v.token}" title="Copy share link">${ic('copy', 'sm')}</button></div>`).join('')}</div><div class="gap"></div>` : ''}
    <div class="card"><div class="ch"><h3>History</h3></div><div class="cp tl">${[...(b.history || [])].reverse().slice(0, 14).map(h => `<div><b style="font-size:13px">${esc(h.a)}</b><div class="sub">${esc(h.u)} &middot; ${ftime(h.t)}</div></div>`).join('')}</div></div></div></div>`;
  }
};
/* ---------- booking financial profile: server ledger (services, receipts, refunds, running balance) ---------- */
const BFIN = {};
VIEWS.booking.mount = function (id) { const b = (S.bookings || []).find(x => x.id === id || x.no === id); if (b) bfinLoad(b.id, true); };
async function bfinLoad(bid, fresh) {
  const box = $('#bfin'); if (!box) return;
  if (!fresh && BFIN[bid] && Date.now() - BFIN[bid].at < 15000) { bfinDraw(BFIN[bid].data); return; }
  box.innerHTML = `<div class="card"><div class="cp sub"><span class="spin dk"></span> Loading receipts, refunds and balance…</div></div>`;
  try { const r = await api('/api/ledger/booking/' + encodeURIComponent(bid)); BFIN[bid] = { data: r, at: Date.now() }; bfinDraw(r); }
  catch (e) { const el = $('#bfin'); if (el) el.innerHTML = `<div class="card"><div class="cp sub">${esc(e.message || 'Could not load the booking ledger')}</div></div>`; }
}
function bfinRow(r) {
  return `<tr><td class="num">${r.d ? fdate(r.d) : '-'}</td><td>${r.pid ? `<a class="bno" target="_blank" href="/receipt/${esc(r.pid)}">${esc(r.pid)}</a>` : `<span class="mono">${esc(r.ref || '—')}</span>`}</td><td><span class="ledger-type ${esc(r.k || 'entry')}">${esc({ service: 'Service', payment: 'Receipt', refund: 'Refund', cancel: 'Reversal' }[r.k] || r.k || 'Entry')}</span></td><td class="ledger-desc">${esc(r.t)}</td><td class="r num">${r.dr ? fnum(r.dr) : '—'}</td><td class="r num">${r.cr ? fnum(r.cr) : '—'}</td><td class="r num"><b>${fnum(r.bal)}</b></td></tr>`;
}
function bfinDraw(r) {
  const box = $('#bfin'); if (!box || !r) return;
  const b = r.booking || {}, f = r.finance || {}, rows = r.rows || [], staff = isStaff(), pid = b.partyId;
  const pending = (S.payments || []).filter(p => p.bookingId === b.id && p.partyId == pid && p.status === 'Pending' && !p.travelportOrderId);
  const canPay = staff || ((isAgent() || isCustomer()) && !(S.payRules && S.payRules.agentCanRecord === false));
  const stColor = STAT[f.status] || 'gray';
  const dueLbl = b.status === 'Cancelled' ? 'Refund due to account' : 'Outstanding';
  const dueVal = b.status === 'Cancelled' ? (+f.refundDue || 0) : (+f.outstanding || 0);
  box.innerHTML = `<div class="card bfin">
    <div class="ch"><h3>Payments, refunds &amp; balance</h3><span class="sp"><span class="bdg ${stColor}">${esc(f.status || '')}</span></span></div>
    <div class="cp">
      <div class="ledger-kpis bfin-kpis">
        <div class="ledger-kpi"><small>Booking charge</small><b>${fmt(f.total)}</b><span>${esc(f.total ? 'Total sale value' : 'No charge on this booking')}</span></div>
        <div class="ledger-kpi"><small>Received</small><b>${fmt(f.received)}</b><span>approved receipts</span></div>
        <div class="ledger-kpi"><small>Refunded</small><b>${fmt(f.refunded)}</b><span>approved refunds</span></div>
        <div class="ledger-kpi emphasis"><small>${dueLbl}</small><b class="${dueVal > 0 ? 'neg' : ''}">${fmt(dueVal)}</b><span>${esc(f.pending ? 'plus ' + fmt(f.pending) + ' awaiting approval' : (f.net ? 'net paid ' + fmt(f.net) : 'no payments recorded'))}</span></div>
      </div>
      <div class="row no-print" style="flex-wrap:wrap;gap:8px;margin:12px 0 4px">
        ${canPay ? `<button class="btn sm pri" data-act="payAdd" data-a="${esc(pid)}|${esc(b.id)}">${ic('receipt', 'sm')}Record payment</button>` : ''}
        ${staff ? `<button class="btn sm" data-act="payRefund" data-a="${esc(pid)}|${esc(b.id)}">${ic('swap', 'sm')}Record refund</button>` : ''}
        <a class="btn sm" target="_blank" rel="noopener" href="/statement/${esc(pid)}">${ic('download', 'sm')}Account statement</a>
        <button class="btn sm" data-act="bfinXls" data-a="${esc(b.id)}">${ic('download', 'sm')}Excel</button>
      </div>
      ${pending.length ? `<div class="sec" style="margin-top:12px">Awaiting approval</div>${pending.map(p => `<div class="item"><div class="mid"><b>${p.refund ? 'Refund · ' : ''}${fmt(p.amt)}</b> ${p.refund ? '<span class="bdg red">Refund</span>' : ''}${nativePayMeta(p)}<div class="sub">${fdate(p.date)} · ${esc(p.method)}${p.ref ? ' · ' + esc(p.ref) : ''} · by ${esc(p.by || '')}</div></div>${staff ? `<button class="btn sm pri" data-act="payOk" data-a="${esc(p.id)}">Approve</button><button class="btn sm" data-act="payNo" data-a="${esc(p.id)}">Reject</button>` : badge(p.status)}</div>`).join('')}` : ''}
      <div class="sec" style="margin-top:12px">Booking ledger</div>
      ${rows.length ? `<div class="tw"><table class="t ledger-table"><thead><tr><th>Date</th><th>Reference</th><th>Type</th><th>Description</th><th class="r">Debit (PKR)</th><th class="r">Credit (PKR)</th><th class="r">Balance</th></tr></thead><tbody>${rows.map(bfinRow).join('')}</tbody></table></div>` : '<div class="sub">No charges or payments recorded on this booking yet.</div>'}
      <div class="ledger-footnote">Only approved receipts and refunds are shown here. Pending receipts change the ledger after the office approves them.${staff ? '' : ' Debits are booking charges and refunds; credits are receipts.'}</div>
    </div></div>`;
}
ACT.bfinXls = id => {
  const r = BFIN[id] && BFIN[id].data; if (!r) return;
  const b = r.booking || {}, f = r.finance || {};
  const rows = [['Date', 'Reference', 'Type', 'Description', 'Debit (PKR)', 'Credit (PKR)', 'Running balance'], ...(r.rows || []).map(x => [x.d || '', x.ref || '', x.k || '', x.t || '', +x.dr || 0, +x.cr || 0, +x.bal || 0]),
    [], ['Summary', '', '', '', '', '', ''], ['Booking charge', '', '', '', +f.total || 0], ['Received', '', '', '', +f.received || 0], ['Refunded', '', '', '', +f.refunded || 0], ['Pending receipts', '', '', '', +f.pending || 0], ['Net paid', '', '', '', +f.net || 0], [b.status === 'Cancelled' ? 'Refund due' : 'Outstanding', '', '', '', +(b.status === 'Cancelled' ? f.refundDue : f.outstanding) || 0], ['Status', '', '', f.status || '']];
  downloadXLS('booking-' + (b.no || id) + '-ledger-' + todayISO() + '.xls', rows, 'Booking ' + (b.no || id) + ' - payments, refunds & balance');
};
ACT.copyV = t => { safeCopy(location.origin + '/v/' + t).then(() => toast('Voucher link copied')); };
ACT.setSt = async a => { const [id, status] = a.split('|'); await doRpc(null, 'setStatus', { id, status }, 'Booking updated'); };
ACT.cancelB = async id => { if (await confirmBox('Cancel booking', 'Cancelling reverses the amounts in the agent and supplier ledgers. Continue?', 'Cancel booking', true)) await doRpc(null, 'setStatus', { id, status: 'Cancelled' }, 'Booking cancelled'); };
ACT.delB = async id => { if (await confirmBox('Delete booking', 'This permanently removes the booking and its vouchers. Prefer cancelling so the history is kept.', 'Delete', true)) { await doRpc(null, 'delBooking', { id }, 'Booking deleted'); go('bookings'); } };

/* ======================= FORM ======================= */
let BF = null;
const setPath = (o, path, v) => { const k = path.split('.'); let c = o; for (let i = 0; i < k.length - 1; i++) c = c[k[i]]; c[k[k.length - 1]] = v; };
const knownPax = () => { const m = {}; (S.bookings || []).forEach(b => b.pax.forEach(x => { m[x.pp] = x; })); return m; };
function bfTotals() {
  if (!BF) return; const sell = sum(BF.services, lineSell), cost = sum(BF.services, lineCost), e = $('#bf-tot'); if (!e) return;
  e.innerHTML = `<div><span>Total</span><b>${fmt(sell)}</b></div>${canCost() ? `<div><span>Cost</span><b>${fmt(cost)}</b></div><div><span>Profit</span><b class="${sell - cost < 0 ? 'neg' : ''}">${fmt(sell - cost)}</b></div>` : ''}`;
  const dts = BF.services.flatMap(s => [sfrom(s), sto(s)]).filter(Boolean).sort(), d = $('#bf-dates'); if (d) d.textContent = dts.length ? fdate(dts[0]) + (dts.length > 1 && dts[dts.length - 1] !== dts[0] ? ' → ' + fdate(dts[dts.length - 1]) : '') : 'Set by your service dates';
}
const inpB = (path, v, ph = '', t = 'text', extra = '') => `<input type="${t}" value="${esc(v)}" placeholder="${esc(ph)}" data-inp="b" data-p="${path}" ${extra}>`;
const selB = (path, v, list) => `<select data-chg="bsel" data-p="${path}">${opts(list, v)}</select>`;
const bfNights = (a, b) => { if (!a || !b) return 0; const p = x => { const q = String(x).slice(0,10).split('-').map(Number); return Date.UTC(q[0],q[1]-1,q[2]); }; return Math.max(0, Math.round((p(b)-p(a))/86400000)); };
const bookingHotels = () => inv().hotels || [];
function selectedHotel(s) { return bookingHotels().find(h => String(h.id) === String(s && s.d && s.d.hotelId)) || null; }
function syncHotelUnits(i) { const s = BF && BF.services && BF.services[i]; if (!s || s.type !== 'hotel') return 0; const n = bfNights(s.d.cin, s.d.cout), rooms = Math.max(1, Math.round(+s.d.rooms || 1)), h=selectedHotel(s), rm=h&&(h.rooms||[]).find(x=>String(x.id)===String(s.d.roomId)), occ=rm&&Engine.occ(rm.occ), sharing=(occ&&occ.guests===null)||/sharing/i.test(s.d.room||''); const units=sharing?Math.max(1,(BF.pax||[]).filter(x=>x.beds!==false).length):rooms; s.d.unitKind=sharing?'bed-night':'room-night'; if (s.d.priceBasis === 'fixed') { if (s.d.qtyMode !== 'manual') s.qty = 1; } else if (s.d.qtyMode !== 'manual' && n > 0) s.qty = n * units; return n; }
function syncHotelRate(i) { const s=BF && BF.services && BF.services[i]; if(!s || s.type!=='hotel' || !s.d.hotelId || !s.d.roomId || !s.d.cin) return null; const h=selectedHotel(s), room=h && (h.rooms||[]).find(r=>String(r.id)===String(s.d.roomId)); if(!room) return null; const stay=Engine.stayRate(room,s.d.cin,s.d.cout), rate=stay&&!stay.missing?{amt:stay.avg,label:stay.label,split:stay.split}:null; if(!rate){s.d.sarNightRate=0;s.d.rateLabel='';if(s.d.rateAuto){s.sell=0;s.sellAmount=0;s.d.rateAuto=false;}return null;} s.d.sarNightRate=+rate.amt||0; s.d.rateLabel=rate.label||''; const fx=bfRate(); if(fx>0 && (s.d.rateAuto || !+s.sell)){s.sellCurrency='SAR';s.sellAmount=+rate.amt||0;s.sell=Math.round(rate.amt*fx);s.d.rateAuto=true;} return {rate,fx,room}; }
function updateHotelLine(i) { const s=BF && BF.services && BF.services[i]; if(!s || s.type!=='hotel') return; const n=syncHotelUnits(i), e=$('#bf-nights-'+i), u=$('#bf-units-'+i), r=$('#bf-rate-'+i), price=$('#bf-sell-'+i); if(e)e.textContent=n?`${n} night${n===1?'':'s'}`:'Set check-in and check-out'; if(u)u.textContent=`${s.qty||1} billable unit(s)`; const found=syncHotelRate(i); if(price && s.d.rateAuto)price.value=s.sellAmount||0; if(r){const fx=bfRate(), unit=s.d.unitKind==='bed-night'?'bed-night':'room-night';r.textContent=found?`Inventory rate: SAR ${found.rate.amt.toLocaleString('en-US')} / ${unit}${found.rate.label?' · '+found.rate.label:''}${fx?` · auto-filled in SAR (accounting snapshot PKR ${Math.round(found.rate.amt*fx).toLocaleString('en-US')})`: ' · Set the office SAR/PKR rate to auto-fill this price'}`:(s.d.roomId?'No rate applies to this check-in date. Enter a manual quote.':'Select a saved room type to check its rate.');} }
INP.b = (v, t) => { setPath(BF, t.dataset.p, v); const qm = /^services\.(\d+)\.qty$/.exec(t.dataset.p); if (qm) BF.services[+qm[1]].d.qtyMode = 'manual'; const moneyMatch=/^services\.(\d+)\.(sell|cost)Amount$/.exec(t.dataset.p); if (moneyMatch) { const s=BF.services[+moneyMatch[1]], k=moneyMatch[2]; s[k+'Amount']=Math.max(0,+v||0); s[k]=bfToBase(s[k+'Amount'],s[k+'Currency']||'PKR'); if(k==='sell'&&s.type==='hotel')s.d.rateAuto=false; } const dm = /^services\.(\d+)\.d\.(cin|cout|rooms|room|priceBasis)$/.exec(t.dataset.p); if (dm) updateHotelLine(+dm[1]); if (/^services\.\d+\.(qty|sellAmount|costAmount)$/.test(t.dataset.p) || /\.(cin|cout|date|rdate|from|to)$/.test(t.dataset.p)) bfTotals(); };
CHG.bsvcCurrency = (v,t) => bfCurrencyChange(t.dataset.i,t.dataset.kind,v);
CHG.bsel = (v, t) => { setPath(BF, t.dataset.p, v); if (t.dataset.p === 'partyId') bfAcct(); const dm = /^services\.(\d+)\.d\.(rooms|priceBasis)$/.exec(t.dataset.p); if (dm) { updateHotelLine(+dm[1]); bfTotals(); } };
CHG.bHotelPick = (v, t) => { const i=+t.dataset.i,s=BF.services[i],h=bookingHotels().find(x=>String(x.id)===String(v)); if(!s||!h)return; const one=(h.rooms||[]).length===1?(h.rooms||[])[0]:null; Object.assign(s.d,{hotelId:h.id,roomId:one?one.id:'',hotel:h.name,city:h.city==='MADINAH'?'Madinah':'Makkah',img:h.img||'',stars:String(h.stars||''),dist:h.dist||'',area:h.area||'',room:one?one.name:'',meal:s.d.meal||'Room only',rateAuto:false}); if(one)syncHotelRate(i); bfRender(); };
CHG.bHotelRoom = (v,t) => { const i=+t.dataset.i,s=BF.services[i],h=selectedHotel(s),r=h&&(h.rooms||[]).find(x=>String(x.id)===String(v)); if(!s||!h)return; s.d.roomId=v; s.d.room=r?r.name:''; s.d.rateAuto=false; syncHotelRate(i); bfRender(); };

CHG.bchk = (v, t) => { setPath(BF, t.dataset.p, v); (BF.services||[]).forEach((s,i)=>{if(s.type==='hotel')updateHotelLine(i);}); bfTotals(); };
CHG.bpp = (v, t) => { const k = knownPax()[String(v).toUpperCase().replace(/\s+/g, '')], i = t.dataset.i; if (k && !BF.pax[i].n) { Object.assign(BF.pax[i], { n: k.n, dob: k.dob, nat: k.nat, g: k.g, t: k.t, beds: k.beds !== false, visaNo: k.visaNo || '', pnr: k.pnr || '' }); bfRender(); toast('Traveller found from a previous booking'); } };
function paxRow(x, i) {
  return `<div class="paxrow"><div class="pax-idx"><span>${i + 1}</span>Traveller ${i + 1}</div><div class="fld"><span>Passport no. *</span><input value="${esc(x.pp)}" placeholder="AB1234567" data-inp="b" data-p="pax.${i}.pp" data-chg="bpp" data-i="${i}" list="ppl" style="text-transform:uppercase" autocomplete="off"></div>
  <div class="fld"><span>Full name *</span>${inpB('pax.' + i + '.n', x.n, 'As in passport')}</div><div class="fld"><span>Type</span>${selB('pax.' + i + '.t', x.t, ['Adult', 'Child', 'Infant'])}</div><div class="fld"><span>Sex</span>${selB('pax.' + i + '.g', x.g, [['M', 'Male'], ['F', 'Female']])}</div>
  <div class="fld"><span>Date of birth</span>${inpB('pax.' + i + '.dob', x.dob, '', 'date')}</div><div class="fld"><span>Nationality</span>${inpB('pax.' + i + '.nat', x.nat)}</div><div class="fld"><span>Visa number</span>${inpB('pax.' + i + '.visaNo', x.visaNo || '')}</div><div class="fld"><span>PNR</span>${inpB('pax.' + i + '.pnr', x.pnr || '')}</div><label class="chk pax-bed"><input type="checkbox" ${x.beds !== false ? 'checked' : ''} data-chg="bchk" data-p="pax.${i}.beds">Bed included</label><div>${BF.pax.length > 1 ? `<button class="btn ghost icon" data-act="bfDelPax" data-a="${i}">${ic('trash')}</button>` : ''}</div></div>`;
}
function svcForm(s, i) {
  bfCurrencyInit(s); const p = 'services.' + i + '.', d = p + 'd.', D = s.d, staff = canCost(), saleCurrency=s.sellCurrency||'PKR', costCurrency=s.costCurrency||'PKR', saleAmount=s.sellAmount==null?bfFromBase(s.sell,saleCurrency):s.sellAmount, costAmount=s.costAmount==null?bfFromBase(s.cost,costCurrency):s.costAmount, hotelRec = s.type === 'hotel' ? selectedHotel(s) : null, hotelRooms = hotelRec ? (hotelRec.rooms || []) : [], rateInfo = s.type === 'hotel' && D.roomId && D.cin ? (() => { const rm=hotelRooms.find(x=>String(x.id)===String(D.roomId)), stay=rm&&Engine.stayRate(rm,D.cin,D.cout), rate=stay&&!stay.missing?{amt:stay.avg,label:stay.label}:null; return rate ? `Inventory rate: SAR ${(+rate.amt).toLocaleString('en-US')} / room-night${rate.label?' · '+esc(rate.label):''}${(+(inv().calc||{}).pkrPerSar)>0?' · PKR '+Math.round(rate.amt*+(inv().calc||{}).pkrPerSar).toLocaleString('en-US')+' converted per unit':' · set SAR → PKR in Rates to auto-fill'}` : (D.roomId ? 'No inventory rate applies to this check-in date. Enter a manual quote.' : 'Select a saved room type to check its current rate.'); })() : '';
  const body = {
    hotel: `<div class="g2 hotel-pick-row">${fld('Select from hotel inventory (optional)', `<select data-chg="bHotelPick" data-i="${i}">${opts(bookingHotels().filter(h=>h.active!==false).map(h=>[h.id,h.name+' · '+(h.city==='MADINAH'?'Madinah':'Makkah')]),D.hotelId,'Choose a saved hotel…')}</select>`)}<div class="hotel-book-preview">${D.img ? `<img src="${esc(D.img)}" alt="${esc(D.hotel||'Hotel')}" onerror="this.style.display='none'">` : `<span>${ic('hotel','lg')}<small>Hotel image preview</small></span>`}</div></div>
      <div class="sg">${fld('Hotel name', inpB(d + 'hotel', D.hotel, 'Hotel name'))}${fld('City', selB(d + 'city', D.city, ['Makkah', 'Madinah', 'Jeddah', 'Other']))}${fld('Star category', selB(d + 'stars', D.stars, [['', 'Unrated'], '2', '3', '4', '5']))}${fld('Rooms', inpB(d + 'rooms', D.rooms, '', 'number', 'min=1'))}</div>
      <div class="sg">${fld('Check-in', inpB(d + 'cin', D.cin, '', 'date'))}${fld('Check-out', inpB(d + 'cout', D.cout, '', 'date'))}${hotelRec && hotelRooms.length ? fld('Saved room type (optional)', `<select data-chg="bHotelRoom" data-i="${i}">${opts(hotelRooms.map(r=>[r.id,r.name+' · '+(r.occ||'')]),D.roomId,'Choose saved room…')}</select>`) : ''}${fld('Room type shown on voucher', inpB(d + 'room', D.room, 'Double / Quad / Sharing...'))}${fld('Meal plan', selB(d + 'meal', D.meal, ['Room only', 'Breakfast', 'Half board', 'Full board']))}</div>
      <div class="hotel-nights-strip"><b id="bf-nights-${i}">${bfNights(D.cin,D.cout) ? bfNights(D.cin,D.cout)+' night(s)' : 'Set check-in and check-out'}</b><span>Auto-calculated stay duration</span><small id="bf-units-${i}">${s.qty || 1} billable unit(s)</small><em id="bf-rate-${i}">${rateInfo}</em></div>
      <div class="sg">${fld('Meal plan confirmation / hotel confirm no.', inpB(d + 'confirm', D.confirm || '', 'Optional confirmation number'))}${fld('Distance to Haram', inpB(d + 'dist', D.dist, 'e.g. 400 m'))}${fld('Pricing basis', selB(d + 'priceBasis', D.priceBasis || 'room-night', [['room-night','Per room / night'],['fixed','Fixed service total']]))}${fld('Billable units', inpB(p + 'qty', s.qty, 'Auto-calculated', 'number', 'min=1'))}</div>`,
    transport: `<div class="sg">${fld('Route', inpB(d + 'route', D.route, 'Jeddah Airport → Makkah'))}${fld('Vehicle', inpB(d + 'vehicle', D.vehicle, 'GMC / Hiace / Bus'))}${fld('Date', inpB(d + 'date', D.date, '', 'date'))}${fld('Pick-up time', inpB(d + 'time', D.time, '', 'time'))}</div><div class="g2">${fld('Pick-up point', inpB(d + 'pickup', D.pickup))}${fld('Drop-off point', inpB(d + 'drop', D.drop))}</div>`,
    flight: `<div class="sg">${fld('Airline', inpB(d + 'airline', D.airline))}${fld('Flight no.', inpB(d + 'fno', D.fno, 'SV 739'))}${fld('From', inpB(d + 'from', D.from, 'LHE'))}${fld('To', inpB(d + 'to', D.to, 'JED'))}</div><div class="sg">${fld('Date', inpB(d + 'date', D.date, '', 'date'))}${fld('Departs', inpB(d + 'dep', D.dep, '', 'time'))}${fld('Arrives', inpB(d + 'arr', D.arr, '', 'time'))}${fld('PNR', inpB(d + 'pnr', D.pnr))}</div>
      <div class="sec" style="margin:4px 0 0">Return flight (optional)</div><div class="sg">${fld('Flight no.', inpB(d + 'rfno', D.rfno))}${fld('Date', inpB(d + 'rdate', D.rdate, '', 'date'))}${fld('Departs', inpB(d + 'rdep', D.rdep, '', 'time'))}${fld('Arrives', inpB(d + 'rarr', D.rarr, '', 'time'))}</div>`,
    visa: `<div class="sg">${fld('Visa type', inpB(d + 'vtype', D.vtype))}${fld('Entry', selB(d + 'entry', D.entry, ['Single', 'Multiple']))}${fld('Validity', inpB(d + 'duration', D.duration, '30 days'))}${fld('Reference', inpB(d + 'ref', D.ref))}</div>`,
    package: `<div class="sg">${fld('Airline', inpB(d + 'airline', D.airline))}${fld('Room type', inpB(d + 'room', D.room))}${fld('Makkah hotel', inpB(d + 'makkah', D.makkah))}${fld('Madinah hotel', inpB(d + 'madinah', D.madinah))}</div><div class="sg">${fld('From', inpB(p + 'from', s.from, '', 'date'))}${fld('To', inpB(p + 'to', s.to, '', 'date'))}</div>`,
    other: `${fld('Description', inpB(d + 'desc', D.desc, 'What is being provided'))}<div class="sg">${fld('Date from', inpB(p + 'from', s.from, '', 'date'))}${fld('Date to', inpB(p + 'to', s.to, '', 'date'))}</div>`
  }[s.type];
  return `<div class="svcc" style="border-left-color:${SVC[s.type].c}"><div class="sh"><span style="color:${SVC[s.type].c}">${ic(SVC[s.type].ic)}</span><b>${SVC[s.type].label} service</b><button class="btn ghost icon sm" data-act="bfDelSvc" data-a="${i}">${ic('trash', 'sm')}</button></div><div class="sb">
  ${fld('Title shown on voucher (optional)', inpB(p + 'title', s.title, 'Auto-filled from details'))}${body}
  <div class="sg c3 bf-money-row">${s.type === 'hotel' ? '' : fld('Quantity', inpB(p + 'qty', s.qty, '', 'number', 'min=1'))}<div class="bf-money-field">${fld(staff ? (s.type === 'hotel' ? ((D.unitKind === 'bed-night' || /sharing/i.test(D.room||'')) ? 'Sell per bed / night' : 'Sell per room / night') : 'Sell price per unit') : 'Price per billable unit', inpB(p + 'sellAmount', saleAmount, '0', 'number', 'min=0 step=0.01 id="bf-sell-'+i+'"'))}<select aria-label="Sale currency" data-chg="bsvcCurrency" data-i="${i}" data-kind="sell">${opts([['SAR','SAR'],['PKR','PKR']],saleCurrency)}</select></div>${staff ? `<div class="bf-money-field">${fld(s.type === 'hotel' ? 'Supplier cost per unit' : 'Supplier cost per unit', inpB(p + 'costAmount', costAmount, '0', 'number', 'min=0 step=0.01'))}<select aria-label="Cost currency" data-chg="bsvcCurrency" data-i="${i}" data-kind="cost">${opts([['SAR','SAR'],['PKR','PKR']],costCurrency)}</select></div>` : ''}</div>
  ${staff ? `<div class="g2">${fld('Supplier (posts to supplier ledger)', `<select data-chg="bsel" data-p="${p}supId">${opts(partiesOf('supplier').map(x => [x.id, x.name]), s.supId, 'No supplier')}</select>`)}${fld('Supplier confirmation no.', inpB(p + 'conf', s.conf))}</div>` : ''}</div></div>`;
}
const bfAcct = () => { const e = $('#bf-acct'); if (e) e.innerHTML = acctBox(); };
function acctBox() {
  if (isAgent()) { const w = S.wallet; return `<div class="row"><div class="av">${esc(initials(S.user.name))}</div><div><b>${esc(S.user.name)}</b><div class="sub">This booking is created on your own ledger</div></div><div class="sp" style="margin-left:auto;text-align:right"><div class="sub">Available balance</div><b class="${w.available < 0 ? 'neg' : ''}">${fmtN(w.available)}</b></div></div>`; }
  const p = BF.partyId ? P(BF.partyId) : null;
  return `<div class="g2">${fld('Agent or customer (ledger) *', `<select data-chg="bsel" data-p="partyId">${opts((S.parties || []).filter(x => x.kind !== 'supplier' && x.active !== false).map(x => [x.id, x.name + (x.kind === 'customer' ? '  (B2C customer)' : '')]), BF.partyId, 'Select account...')}</select>`)}
  <div class="fld"><span>&nbsp;</span>${p ? `<div class="sub" style="padding:9px 0">Outstanding <b class="${p.bal > 0 ? 'neg' : ''}">${fmt(p.bal)}</b>${p.kind === 'agent' ? ' &middot; limit ' + fmt(p.limit) : ''}</div>` : '<div class="sub" style="padding:9px 0">Booking and ledger entry go to this account</div>'}</div></div>${isStaff() ? '<button class="btn sm" data-act="newCust" style="margin-top:8px">' + ic('plus', 'sm') + 'New B2C customer</button>' : ''}`;
}
function bfRender() {
  (BF.services || []).forEach(bfCurrencyInit);
  const st = isStaff(), edit = !!BF.id;
  $('#bf').innerHTML = `<datalist id="ppl">${Object.keys(knownPax()).map(k => `<option value="${esc(k)}">${esc(knownPax()[k].n)}</option>`).join('')}</datalist>
  <div class="bf-layout"><div class="bf-main">
  ${!edit && isStaff() ? `<div class="bf-import"><div class="row sb" style="flex-wrap:wrap;gap:12px"><div><b>Import a hotel voucher PDF</b><p class="hint" style="margin:2px 0 0">Prefills travellers, hotel stays, flights and transport. Review the account before importing.</p></div><label class="btn" style="position:relative;overflow:hidden;cursor:pointer">${ic('upload', 'sm')}Upload voucher<input type="file" accept="application/pdf" data-chg="bfVoucher" style="position:absolute;inset:0;opacity:0;width:100%;cursor:pointer" aria-label="Upload hotel voucher PDF"></label></div><div id="bf-voucher-state" class="sub" style="margin-top:8px"></div></div>` : ''}
  ${bfRate()>0 ? `<div class="hint bf-note ok">New Saudi service prices default to SAR. Office conversion snapshot: <b>1 SAR = PKR ${bfRate().toLocaleString('en-US')}</b>. Each saved service keeps its original currency and FX rate.</div>` : `<div class="hint bf-note warn">The office SAR → PKR rate is not configured. Set it under Rates & inventory before saving SAR prices, or choose PKR for a local service.</div>`}
  <section class="bf-step"><header class="bf-sh"><span class="bf-n">1</span><div><h3>Account</h3><p>The agent or customer whose ledger this booking posts to</p></div></header><div class="bf-sb"><div id="bf-acct">${acctBox()}</div></div></section>
  <section class="bf-step"><header class="bf-sh"><span class="bf-n">2</span><div><h3>Travellers</h3><p>Each traveller is identified by passport number</p></div><button class="btn sm" data-act="bfAddPax">${ic('plus', 'sm')}Add traveller</button></header><div class="bf-sb">${BF.pax.map(paxRow).join('')}</div></section>
  <section class="bf-step"><header class="bf-sh"><span class="bf-n">3</span><div><h3>Category and dates</h3><p>Travel dates follow the services you add</p></div></header><div class="bf-sb"><div class="g3">${fld('Booking category', selB('category', BF.category, S.categories))}<div class="fld"><span>Travel dates (from services)</span><div class="bf-dates" id="bf-dates">-</div></div></div></div></section>
  <section class="bf-step"><header class="bf-sh"><span class="bf-n">4</span><div><h3>Services</h3><p>Mix visa, hotel, transport, flights, packages and custom lines - each can use its own supplier</p></div></header><div class="bf-sb">${BF.services.map(svcForm).join('')}<div class="addsvc">${Object.keys(SVC).map(k => `<button type="button" data-act="bfAddSvc" data-a="${k}"><span style="color:${SVC[k].c}">${ic(SVC[k].ic, 'lg')}</span>${SVC[k].label}</button>`).join('')}</div>${BF.services.length ? '' : '<div class="hint" style="margin-top:10px">No services yet. Pick one above to add its details and price.</div>'}</div></section>
  <section class="bf-step"><header class="bf-sh"><span class="bf-n">5</span><div><h3>Notes</h3><p>Voucher notes are printed; internal notes stay with staff</p></div></header><div class="bf-sb"><div class="g2">${fld('Notes (printed on voucher)', `<textarea data-inp="b" data-p="notes">${esc(BF.notes)}</textarea>`)}${st ? fld('Internal notes (staff only)', `<textarea data-inp="b" data-p="internal">${esc(BF.internal)}</textarea>`) : ''}</div></div></section>
  <section class="bf-step"><details class="voucher-extra"><summary><span class="bf-n">6</span><div><h3>Voucher header details</h3><p>Optional IATA, Saudi company, branch, group and family details</p></div></summary><div class="bf-sb"><div class="g3">${fld('IATA / issuing agency', inpB('voucherMeta.iata', (BF.voucherMeta||{}).iata || ''))}${fld('Saudi company', inpB('voucherMeta.saudiCompany', (BF.voucherMeta||{}).saudiCompany || ''))}${fld('Branch', inpB('voucherMeta.branch', (BF.voucherMeta||{}).branch || ''))}${fld('Voucher date', inpB('voucherMeta.voucherDate', (BF.voucherMeta||{}).voucherDate || '', '', 'date'))}${fld('Supplier voucher no.', inpB('voucherMeta.supplierVoucherNo', (BF.voucherMeta||{}).supplierVoucherNo || ''))}${fld('Manual no.', inpB('voucherMeta.manualNo', (BF.voucherMeta||{}).manualNo || ''))}${fld('Group number', inpB('voucherMeta.groupNo', (BF.voucherMeta||{}).groupNo || ''))}${fld('Family head', inpB('voucherMeta.familyHead', (BF.voucherMeta||{}).familyHead || ''))}${fld('WhatsApp', inpB('voucherMeta.whatsapp', (BF.voucherMeta||{}).whatsapp || ''))}${fld('Package label', inpB('voucherMeta.packageName', (BF.voucherMeta||{}).packageName || ''))}${fld('Source / issuer name', inpB('voucherMeta.issuedBy', (BF.voucherMeta||{}).issuedBy || ''))}${fld('Total PAX', inpB('voucherMeta.totalPax', (BF.voucherMeta||{}).totalPax || BF.pax.length || '', '', 'number', 'min=0'))}${fld('Total beds (optional)', inpB('voucherMeta.totalBeds', (BF.voucherMeta||{}).totalBeds || '', '', 'number', 'min=0'))}${fld('Adults', inpB('voucherMeta.adults', (BF.voucherMeta||{}).adults || '', '', 'number', 'min=0'))}${fld('Children', inpB('voucherMeta.children', (BF.voucherMeta||{}).children || '', '', 'number', 'min=0'))}${fld('Infants', inpB('voucherMeta.infants', (BF.voucherMeta||{}).infants || '', '', 'number', 'min=0'))}</div></div></details></section>
  </div>
  <aside class="bf-aside"><div class="bf-summary"><h4>Booking total</h4><div class="tot" id="bf-tot"></div>${!edit && canApprove() ? `<label class="chk"><input type="checkbox" ${BF.confirm ? 'checked' : ''} data-chg="bchk" data-p="confirm">Approve immediately</label>` : ''}<button class="btn pri lg" data-act="bfSave">${edit ? 'Save changes' : 'Create booking'}</button><a class="btn" href="#/bookings">Cancel</a><p class="hint">${edit ? 'Saving updates the agent and supplier ledgers automatically.' : 'Saving posts to the ledger and creates a unique booking number.'}</p></div></aside></div>`;
  bfTotals();
}
CHG.bchk = (v, t) => { setPath(BF, t.dataset.p, v); if (/^pax\.\d+\.beds$/.test(t.dataset.p)) (BF.services||[]).forEach((s,i)=>{if(s.type==='hotel' && (s.d.unitKind==='bed-night'||/sharing/i.test(s.d.room||'')))updateHotelLine(i);}); bfTotals(); };
const syncQty = () => BF.services.forEach(s => { if (s.autoQty) s.qty = BF.pax.length; });
ACT.bfAddPax = () => { BF.pax.push({ n: '', pp: '', dob: '', nat: 'Pakistani', g: 'M', t: 'Adult', beds: true, visaNo: '', pnr: '' }); syncQty(); (BF.services||[]).forEach((s,i)=>{if(s.type==='hotel' && s.d.unitKind==='bed-night')syncHotelUnits(i);}); bfRender(); };
ACT.bfDelPax = i => { BF.pax.splice(+i, 1); syncQty(); (BF.services||[]).forEach((s,i)=>{if(s.type==='hotel' && s.d.unitKind==='bed-night')syncHotelUnits(i);}); bfRender(); };
ACT.bfAddSvc = t => { BF.services.push(SVC_DEF(t)); bfRender(); setTimeout(() => $$('.svcc').pop().scrollIntoView({ behavior: 'smooth', block: 'center' }), 30); };
ACT.bfDelSvc = i => { BF.services.splice(+i, 1); bfRender(); };
ACT.newCust = () => openModal({ title: 'New B2C customer', body: `<div class="g1">${fld('Customer name *', '<input id="nc-n">')}${fld('Phone', '<input id="nc-p">')}</div><p class="hint" style="margin-top:10px">Customers get their own separate ledger. Add a portal login later from Accounts &amp; ledgers if they want to sign in.</p>`, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="ncSave">Add customer</button>' });
ACT.ncSave = async (a, b) => { try { const r = await rpc('saveParty', { kind: 'customer', name: val('nc-n'), phone: val('nc-p') }); closeModal(); await load(); BF.partyId = r.id; bfRender(); } catch (e) { toast(e.message, true); } };
function voucherPartyMatch(name) {
  const target = String(name || '').toLowerCase().replace(/\b(lat|travel|travels|travel\s+and\s+tours|tours|agency|agency\s+services)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  if (!target) return '';
  const rows = (S.parties || []).filter(p => p.kind !== 'supplier' && p.active !== false).map(p => ({ p, n: String(p.name || '').toLowerCase().replace(/\b(lat|travel|travels|travel\s+and\s+tours|tours|agency|agency\s+services)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ') }));
  const matches = rows.filter(x => x.n && (x.n === target || x.n.replace(/\s/g, '') === target.replace(/\s/g, '')));
  return matches.length === 1 ? String(matches[0].p.id) : '';
}
function voucherToBooking(v) {
  const services = [];
  (v.hotels || []).forEach((h, i) => { const key=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' '), matches=bookingHotels().filter(x=>x.active!==false && key(x.name)===key(h.hotel) && (!h.city || x.city===String(h.city).toUpperCase())); const saved=matches.length===1?matches[0]:null, rm=saved&&(saved.rooms||[]).find(x=>key(x.name)===key(h.roomType)); services.push({ ...SVC_DEF('hotel'), title: h.hotel || (h.city + ' accommodation'), qty: Math.max(1, +h.nights || 1), from: h.cin, to: h.cout, d: { ...SVC_DEF('hotel').d, hotelId: saved?saved.id:'', roomId:rm?rm.id:'', city: h.city, hotel: h.hotel, img: saved?saved.img||'':'', stars: saved?String(saved.stars||''):'', dist:saved?saved.dist||'':'', room: rm?rm.name:h.roomType, meal: h.meal, rooms: 1, cin: h.cin, cout: h.cout, nights: +h.nights || 0, confirm: h.confirm || '', priceBasis: 'room-night', qtyMode: 'auto' } }); });
  if (v.legs && v.legs.length) {
    const out = v.legs[0], back = v.legs[1] || {};
    services.push({ ...SVC_DEF('flight'), title: [out.fno + ' ' + out.from + '-' + out.to, back.fno ? back.fno + ' ' + back.from + '-' + back.to : ''].filter(Boolean).join(' / '), qty: Math.max(1, v.pax.length), from: out.date, to: back.date || out.date,
      d: { ...SVC_DEF('flight').d, fno: out.fno, from: out.from, to: out.to, date: out.date, dep: out.dep, arr: out.arr, rfno: back.fno || '', rfrom: back.from || '', rto: back.to || '', rdate: back.date || '', rdep: back.dep || '', rarr: back.arr || '' } });
  }
  if (v.transport) services.push({ ...SVC_DEF('transport'), title: [v.transport.name, v.transport.type].filter(Boolean).join(' - ') || 'Transport / Services', d: { ...SVC_DEF('transport').d, route: v.transport.name || '', vehicle: v.transport.type || '' } });
  const notes = [v.note, v.voucherNo ? 'Supplier voucher ' + v.voucherNo : ''].filter(Boolean).join(' | ');
  const internal = ['Imported hotel voucher', v.issuedBy ? 'Issued by: ' + v.issuedBy : '', v.branch ? 'Branch: ' + v.branch : '', v.familyHead ? 'Family head: ' + v.familyHead : '', v.voucherDate ? 'Voucher date: ' + v.voucherDate : '', v.iata ? 'IATA / source: ' + v.iata : '', v.saudiCompany ? 'Saudi company: ' + v.saudiCompany : '', v.groupNo ? 'Supplier group: ' + v.groupNo : '', v.manualNo ? 'Manual no.: ' + v.manualNo : '', v.totalBeds ? 'Total beds: ' + v.totalBeds : '', v.counts ? 'Adults / children / infants: ' + [v.counts.adults, v.counts.children, v.counts.infants].join(' / ') : '', v.whatsapp ? 'Supplier WhatsApp: ' + v.whatsapp : ''].filter(Boolean).join('\n');
  return { category: v.packageName || 'Custom', pax: v.pax, services, notes, internal, voucherMeta: { iata: v.iata || '', saudiCompany: v.saudiCompany || '', branch: v.branch || '', voucherDate: v.voucherDate || '', manualNo: v.manualNo || '', groupNo: v.groupNo || '', familyHead: v.familyHead || '', whatsapp: v.whatsapp || '', packageName: v.packageName || '', supplierVoucherNo: v.voucherNo || '', issuedBy: v.issuedBy || '', totalPax: v.totalPax || v.pax.length || '', totalBeds: v.totalBeds || '', adults: v.counts && v.counts.adults || '', children: v.counts && v.counts.children || '', infants: v.counts && v.counts.infants || '' } };
}
CHG.bfVoucher = async (v, t) => {
  const file = t.files && t.files[0]; if (!file) return;
  t.value = '';
  const state = $('#bf-voucher-state');
  try {
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) throw new Error('Please choose a PDF hotel voucher.');
    if (file.size > 15 * 1024 * 1024) throw new Error('PDF must be 15 MB or smaller.');
    if (BF && BF.id) throw new Error('Voucher import is only available when creating a new booking, to protect existing booking data.');
    const hasDraft = BF && (BF.services.length || BF.pax.some(x => x.n || x.pp) || BF.notes || BF.partyId);
    if (hasDraft && !(await confirmBox('Replace current draft?', 'Importing this voucher will replace the unsaved fields in this new booking form. Existing saved bookings are never changed.', 'Replace draft', true))) return;
    if (state) state.textContent = 'Reading voucher PDF…';
    await loadPdf();
    const parsed = await PdfParse.parseHotelVoucherFile(file);
    const candidate = voucherToBooking(parsed);
    if (!candidate.pax.length) throw new Error('No traveller rows could be read from this voucher.');
    UI.bfVoucherImport = { parsed, candidate, matchedPartyId: voucherPartyMatch(parsed.accountName) };
    const accountOptions = (S.parties || []).filter(x => x.kind !== 'supplier' && x.active !== false).map(x => [x.id, x.name + (x.kind === 'customer' ? ' (Customer)' : ' (Agent)')]);
    const summary = `<div class="card cp" style="margin-bottom:12px"><b>${esc(parsed.voucherNo || file.name)}</b><p class="sub" style="margin:6px 0">${esc(parsed.issuedBy || 'Issuing agent not detected')} · ${esc(parsed.branch || 'Branch not detected')} · ${parsed.totalPax || parsed.pax.length} passenger(s)</p><div class="g3"><div><b>${parsed.pax.length}</b><div class="sub">Travellers read</div></div><div><b>${parsed.hotels.length}</b><div class="sub">Hotel stays read</div></div><div><b>${parsed.legs.length}</b><div class="sub">Flight legs read</div></div></div></div>
      <div class="voucher-import-facts"><span>Family head <b>${esc(parsed.familyHead || '-')}</b></span><span>Adults / children / infants <b>${parsed.counts.adults} / ${parsed.counts.children} / ${parsed.counts.infants}</b></span><span>Total beds <b>${parsed.totalBeds || 'Not stated'}</b></span><span>Supplier voucher <b>${esc(parsed.voucherNo || '-')}</b></span></div><div class="sub" style="margin:8px 0">Hotel stays: ${parsed.hotels.map(h => esc((h.hotel || h.city) + ' · ' + h.city + ' · ' + h.cin + ' to ' + h.cout + ' · ' + h.nights + ' nights' + (h.confirm ? ' · Conf. ' + h.confirm : ''))).join('<br>') || 'None detected'}</div>
      ${parsed.warnings.length ? `<div class="warnbox" style="margin:10px 0">${parsed.warnings.map(esc).join('<br>')}</div>` : ''}
      ${isStaff() ? `<div class="fld"><span>Agent / customer account *</span><select id="bvi-party">${opts(accountOptions, UI.bfVoucherImport.matchedPartyId, 'Select the correct account…')}</select><small class="sub">The voucher issuer is ${esc(parsed.accountName || 'unknown')}. Confirm the correct ledger account before importing.</small></div>` : ''}
      <p class="hint" style="margin-top:12px">Prices, supplier costs, confirmation numbers and missing passenger details are not present in this PDF; those fields will remain blank for manual review. No booking is saved until you press Create booking.</p>`;
    openModal({ title: 'Review imported hotel voucher', wide: true, body: summary, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="bfApplyVoucher">Import into booking</button>' });
    if (state) state.textContent = `Read ${parsed.pax.length} travellers and ${parsed.hotels.length} hotel stays. Review the account and press Import.`;
  } catch (e) {
    if (state) state.textContent = '';
    toast(e.message || 'Could not read this PDF voucher.', true);
  }
};
ACT.bfApplyVoucher = () => {
  const imp = UI.bfVoucherImport; if (!imp || !BF) return toast('Voucher import has expired. Upload the PDF again.', true);
  const partyId = isStaff() ? val('bvi-party') : (BF.partyId || '');
  if (isStaff() && !partyId) return toast('Please select the correct agent or customer account before importing.', true);
  const keep = { id: '', force: false, confirm: BF.confirm, groupRef: null, queryId: null };
  BF = { ...BF_DEF(), ...imp.candidate, ...keep, voucherMeta: { ...BF_DEF().voucherMeta, ...(imp.candidate.voucherMeta || {}) }, partyId: partyId || '' };
  delete UI.bfVoucherImport;
  closeModal(); bfRender(); toast('Voucher details imported. Review all fields and prices, then create the booking.');
};

ACT.bfSave = async (a, btn) => {
  if (!BF || BF.saving) return;
  BF.saving = true;
  BF.services.forEach((s, i) => { if (s.type === 'hotel' && s.d.qtyMode !== 'manual') syncHotelUnits(i); });
  const body = { ...BF, services: BF.services.map(s => ({ ...s, from: sfrom(s), to: sto(s) })) };
  busy(btn, true);
  try { const r = await rpc('saveBooking', body); toast((BF.id ? 'Booking updated ' : 'Booking created ') + r.no); await load(); BF = null; go('booking', r.id); }
  catch (e) {
    if ((e.dup || e.limit || e.seats) && isStaff()) {
      const yes = await confirmBox(e.dup ? 'Similar booking exists' : e.seats ? 'Not enough seats' : 'Limit exceeded', esc(e.message) + '<br><br>Create it anyway?', 'Create anyway', true);
      if (yes && BF) { BF.force = true; BF.saving = false; return ACT.bfSave(a, btn); }
    }
    if (BF) BF.saving = false;
    busy(btn, false);
    const bx = $('#bf-err'); if (bx) { bx.innerHTML = `<div class="errbox">${ic('alert')} ${esc(e.message)}${e.dupNo ? ` <a href="#/bookings" data-act="dupGo" data-a="${esc(e.dupNo)}"><u>Open ${esc(e.dupNo)}</u></a>` : ''}</div>`; bx.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    toast(e.message, true);
  }
};
ACT.dupGo = no => { UI.f.bookings = { q: no }; };
VIEWS.bookingform = {
  noLive: true, title: (m, id) => (m === 'edit' ? 'Edit booking' : 'New booking'),
  render(mode, id) {
    if (isSup() || isCustomer()) return empty('shield', 'Not available', 'Only staff and agents can create or edit bookings.');
    if (mode === 'edit') { const b = S.bookings.find(x => x.id === id); if (!b) return empty('search', 'Booking not found', ''); BF = JSON.parse(JSON.stringify(b)); BF.partyId = b.partyId; BF.services.forEach(s => { s.supId = s.supId || ''; bfCurrencyInit(s); }); BF.force = false; }
    else { BF = BF_DEF(); if (UI.prefill) { Object.assign(BF, UI.prefill); UI.prefill = null; (BF.services || []).forEach(s => { if (s.sellAmount === '' && +s.sell > 0) { s.sellCurrency = 'PKR'; s.sellAmount = +s.sell; } if (s.costAmount === '' && +s.cost > 0) { s.costCurrency = 'PKR'; s.costAmount = +s.cost; } bfCurrencyInit(s); }); } }
    return `<div class="ph"><div><h1>${mode === 'edit' ? 'Edit booking ' + esc(BF.no || '') : 'New booking'}</h1><p>${mode === 'edit' ? 'Every field is editable - ledgers update automatically.' : isAgent() ? 'Created on your own ledger. The office approves it before vouchers become valid.' : 'Passport number first. A unique booking number is generated on save.'}</p></div></div><div id="bf-err"></div><div id="bf"></div>`;
  },
  mount() { bfRender(); }
};
