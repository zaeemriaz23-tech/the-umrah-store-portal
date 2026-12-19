/* Guided Assistant (#/guide): one place to start any job.
 * - Task hub filtered by the signed-in user's role and permissions (the server enforces the same rules on every RPC).
 * - Booking wizard: client -> travellers -> services -> review -> save, then next-step actions (payment, link, voucher).
 * - Payment wizard: account -> amount/booking -> record / payment link / PayFast.
 * - "Needs attention" queue and setup checklist for staff/admin.
 * Uses only existing RPC operations (saveParty, saveBooking, addPayment, createPaylink) - no new server surface. */
'use strict';
(function () {
  const G = () => UI.gw || (UI.gw = { flow: '', step: 0, d: null });
  const fx = () => +((inv().calc || {}).pkrPerSar) || 0;
  const num = v => { const n = +v; return Number.isFinite(n) ? n : 0; };
  const setPath = (o, p, v) => { const k = p.split('.'); let t = o; for (let i = 0; i < k.length - 1; i++) t = t[k[i]]; t[k[k.length - 1]] = v; };
  const canBook = () => isAgent() || (isStaff() && can('bookings.create'));
  const canPay = () => isStaff() ? can('payments.create') : isAgent();
  const showCost = () => isStaff() && canCost();

  const SVC_HELP = {
    visa: ['Umrah visa', 'Per traveller. Quantity follows the number of travellers.'],
    hotel: ['Hotel stay', 'Hotel, city, dates and number of rooms.'],
    transport: ['Transport', 'Route or transfer, vehicle and date.'],
    flight: ['Flight', 'Route and travel dates.'],
    package: ['Full package', 'One price covering the whole trip.'],
    other: ['Other service', 'Anything else: ziyarat, meals, SIM, insurance.']
  };
  const newSvc = type => ({ type, title: '', qty: type === 'visa' ? (G().d ? G().d.pax.length : 1) : 1, cur: fx() ? 'SAR' : 'PKR', price: '', cost: '', supId: '', from: '', to: '', city: '', detail: '' });
  const newPax = () => ({ n: '', pp: '', t: 'Adult', g: 'M', dob: '', nat: 'Pakistani' });
  const fresh = flow => {
    const g = G(); g.flow = flow; g.step = 0; g.done = null;
    g.d = flow === 'booking'
      ? { partyId: isAgent() ? S.user.pid : '', category: 'Umrah', pax: [newPax()], services: [], notes: '', approve: false }
      : { partyId: isAgent() ? S.user.pid : '', amt: '', bookingId: '', method: 'Bank transfer', ref: '', note: '', date: todayISO() };
    if (flow === 'payment' && isAgent()) g.step = 1;
  };

  /* ---------------- stepper ---------------- */
  const stepper = (labels, cur) => `<ol class="wz-steps" aria-label="Progress">${labels.map((l, i) => `<li class="${i < cur ? 'done' : i === cur ? 'on' : ''}" ${i === cur ? 'aria-current="step"' : ''}><span class="n">${i < cur ? ic('check', 'sm') : i + 1}</span><span class="t">${esc(l)}</span></li>`).join('')}</ol>`;
  const nav = (back, nextLabel, nextAct, extra = '') => `<div class="wz-nav"><button class="btn ghost" data-act="gwBack">${ic('chev', 'sm')}${esc(back || 'Back')}</button><span class="wz-sp"></span>${extra}<button class="btn pri" data-act="${nextAct}">${esc(nextLabel)}</button></div>`;

  /* ---------------- hub ---------------- */
  function tasks() {
    const t = [];
    if (canBook()) t.push(['booking', 'plus', 'Create a booking', 'Travellers, services and price in four short steps.', 'gwStart', 'booking']);
    if (canPay()) t.push(['pay', 'wallet', isAgent() ? 'Make a payment' : 'Take a payment', isAgent() ? 'Pay online, or send a bank receipt.' : 'Record money received, or send a payment link.', 'gwStart', 'payment']);
    if (isStaff() && can('quotations.create')) t.push(['quote', 'file', 'Prepare a quotation', 'Customer-ready A4 quote you can convert to a booking.', 'gwHref', '#/quotationform/new']);
    if (can('queries.view') || isAgent()) t.push(['qry', 'bell', isAgent() ? 'Ask for a quote' : 'Answer quotes & queries', 'Hotels, visas, transport and flights.', 'gwHref', '#/queries']);
    if (isStaff() && (can('agents.create') || can('customers.create'))) t.push(['cli', 'users', 'Add an agent or customer', 'Create the account before booking for them.', 'gwHref', '#/accounts']);
    if (isStaff() && can('rates.view')) t.push(['inv', 'tag', 'Manage inventory & rates', 'Hotels, rooms, visa tiers, vehicles and fares.', 'gwHref', '#/rates']);
    if (can('groups.view') || isAgent()) t.push(['grp', 'layers', 'Browse group packages', 'Live departures with seats and prices.', 'gwHref', '#/groups']);
    if (can('calculator.view') || isAgent()) t.push(['calc', 'terminal', 'Price an Umrah package', 'Calculator with hotels, visa and transport.', 'gwHref', '#/calculator']);
    return t;
  }

  function attention() {
    if (!isStaff()) {
      const q = (S.queries || []).filter(x => x.status === 'Quoted').length, p = (S.bookings || []).filter(b => b.status === 'Pending').length;
      return [q && ['bell', q + ' quote' + (q > 1 ? 's' : '') + ' waiting for your reply', 'queries'], p && ['briefcase', p + ' booking' + (p > 1 ? 's' : '') + ' awaiting office approval', 'bookings']].filter(Boolean);
    }
    const pb = (S.bookings || []).filter(b => b.status === 'Pending').length, pp = (S.payments || []).filter(p => p.status === 'Pending').length, oq = (S.queries || []).filter(q => q.status === 'Open').length, ap = S.appsPending || 0;
    return [
      pb && can('bookings.view') && ['briefcase', pb + ' booking' + (pb > 1 ? 's' : '') + ' pending' + (canApprove() || isAdmin() ? ' approval' : ''), 'bookings'],
      pp && can('payments.view') && ['wallet', pp + ' payment' + (pp > 1 ? 's' : '') + ' to review', 'payments'],
      oq && can('queries.view') && ['bell', oq + ' open ' + (oq > 1 ? 'queries' : 'query') + ' to answer', 'queries'],
      ap && can('agents.create') && ['users', ap + ' agent application' + (ap > 1 ? 's' : '') + ' to review', 'applications']
    ].filter(Boolean);
  }

  function readiness() {
    if (!isStaff() || !can('rates.view')) return '';
    const I = inv(), hotels = (I.hotels || []).length, items = [
      [fx() > 0, 'Set the SAR → PKR exchange rate', 'rates'],
      [hotels > 0, (hotels ? hotels + ' hotel' + (hotels === 1 ? '' : 's') + ' with room rates' : 'Add hotels with room rates'), 'rates'],
      [(I.visaTiers || []).length > 0, 'Enter visa price tiers', 'rates'],
      [(I.tRoutes || []).length > 0 && (I.tVehicles || []).length > 0, 'Add transport routes and vehicles', 'rates'],
      [(S.bank || []).length > 0, 'Add a bank account for receipts', 'banking'],
      [partiesOf('agent').length + partiesOf('customer').length > 0, 'Add your first agent or customer', 'accounts']
    ], done = items.filter(i => i[0]).length;
    if (done === items.length) return '';
    return `<section class="wz-card"><div class="wz-h"><h2>Finish setting up</h2><span class="wz-pill">${done}/${items.length}</span></div><div class="wz-bar"><i style="width:${Math.round(done / items.length * 100)}%"></i></div><ul class="wz-check">${items.map(i => `<li class="${i[0] ? 'ok' : ''}">${ic(i[0] ? 'check' : 'alert', 'sm')}<span>${esc(i[1])}</span>${i[0] ? '' : `<a href="#/${i[2]}">Fix</a>`}</li>`).join('')}</ul></section>`;
  }

  function hub() {
    const hr = new Date().getHours(), greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    const who = isAdmin() ? 'Administrator' : isStaff() ? (S.user.title || 'Staff') : 'Agent';
    const tk = tasks(), at = attention();
    return `<div class="wz"><div class="wz-hero"><div><span class="wz-pill gold">${esc(who)}</span><h1>${greet}, ${esc((S.user.name || '').split(' ')[0] || 'there')}</h1><p>What would you like to do? Pick a task and the assistant walks you through it.</p></div></div>
    ${at.length ? `<section class="wz-card"><div class="wz-h"><h2>Needs attention</h2></div><div class="wz-att">${at.map(a => `<a href="#/${a[2]}" class="wz-att-i">${ic(a[0])}<span>${esc(a[1])}</span>${ic('chev', 'sm')}</a>`).join('')}</div></section>` : ''}
    <div class="wz-grid">${tk.map(t => `<button type="button" class="wz-task" data-act="${t[4]}" data-a="${esc(t[5])}"><span class="ic">${ic(t[1])}</span><b>${esc(t[2])}</b><small>${esc(t[3])}</small></button>`).join('') || empty('shield', 'Nothing assigned yet', 'Ask an administrator to give you access.')}</div>
    ${readiness()}</div>`;
  }

  /* ---------------- booking wizard ---------------- */
  const BSTEPS = ['Travellers', 'Services', 'Review'];
  const partyOpts = () => opts((S.parties || []).filter(p => p.active !== false && p.kind !== 'supplier').map(p => [p.id, p.name + ' (' + p.kind + ')']), G().d.partyId, 'Select agent or customer…');

  function bClient() {
    const d = G().d;
    if (isAgent()) return `<div class="wz-card"><h2>Booking for your account</h2><p class="wz-mute">This booking is posted to your own ledger automatically.</p><div class="g2">${fld('Category', `<select data-chg="gw" data-p="category">${opts(['Umrah', 'Hajj', 'Visa only', 'Hotel only', 'Transport only', 'Ziyarat', 'Custom'], d.category)}</select>`)}</div></div>`;
    return `<div class="wz-card"><h2>Who is this booking for?</h2><div class="g1">${fld('Agent or customer *', `<select data-chg="gw" data-p="partyId" id="gw-party">${partyOpts()}</select>`)}</div>
      ${can('customers.create') ? `<details class="wz-more"><summary>${ic('plus', 'sm')}New direct customer</summary><div class="g2">${fld('Name', '<input id="gw-nn" placeholder="Full name">')}${fld('Phone', '<input id="gw-np" placeholder="+92…">')}</div><button class="btn" data-act="gwNewCust">Create customer</button></details>` : ''}
      <div class="g2" style="margin-top:12px">${fld('Category', `<select data-chg="gw" data-p="category">${opts(['Umrah', 'Hajj', 'Visa only', 'Hotel only', 'Transport only', 'Ziyarat', 'Custom'], d.category)}</select>`)}</div></div>`;
  }

  function bPax() {
    const d = G().d;
    return `<div class="wz-card"><div class="wz-h" style="margin-top:4px"><h2>Travellers</h2><span class="wz-pill">${d.pax.length}</span></div><p class="wz-mute">Name exactly as on the passport. The first traveller is the lead.</p>
    ${d.pax.map((x, i) => `<div class="wz-row"><div class="wz-rn">${i + 1}</div><div class="wz-rf">
      <div class="g2">${fld('Full name *', `<input data-inp="gw" data-p="pax.${i}.n" value="${esc(x.n)}" autocomplete="off">`)}${fld('Passport no. *', `<input data-inp="gw" data-p="pax.${i}.pp" value="${esc(x.pp)}" style="text-transform:uppercase" autocomplete="off">`)}</div>
      <div class="g4">${fld('Type', `<select data-chg="gw" data-p="pax.${i}.t">${opts(['Adult', 'Child', 'Infant'], x.t)}</select>`)}${fld('Gender', `<select data-chg="gw" data-p="pax.${i}.g">${opts([['M', 'Male'], ['F', 'Female']], x.g)}</select>`)}${fld('Date of birth', `<input type="date" data-chg="gw" data-p="pax.${i}.dob" value="${esc(x.dob)}">`)}${fld('Nationality', `<input data-inp="gw" data-p="pax.${i}.nat" value="${esc(x.nat)}">`)}</div></div>
      ${d.pax.length > 1 ? `<button class="btn ghost icon sm" data-act="gwDelPax" data-a="${i}" aria-label="Remove traveller">${ic('x', 'sm')}</button>` : ''}</div>`).join('')}
    <button class="btn" data-act="gwAddPax">${ic('plus', 'sm')}Add traveller</button></div>`;
  }

  const sTitlePh = { visa: 'Umrah visa', hotel: 'Hotel name', transport: 'Route, e.g. Jeddah airport → Makkah', flight: 'Route, e.g. LHE → JED', package: 'Package name', other: 'Description' };
  function svcRow(s, i) {
    const dated = ['hotel', 'flight', 'transport', 'package'].includes(s.type);
    return `<div class="wz-svc" data-t="${s.type}"><div class="wz-svc-h"><span class="wz-chip">${ic(SVC[s.type].ic, 'sm')}${esc(SVC_HELP[s.type][0])}</span><button class="btn ghost icon sm" data-act="gwDelSvc" data-a="${i}" aria-label="Remove service">${ic('x', 'sm')}</button></div>
      <div class="g1">${fld(s.type === 'hotel' ? 'Hotel *' : s.type === 'visa' ? 'Details (optional)' : 'Details *', `<input data-inp="gw" data-p="services.${i}.title" value="${esc(s.title)}" placeholder="${esc(sTitlePh[s.type])}" ${s.type === 'hotel' ? 'list="wz-hotels"' : ''}>`)}</div>
      ${dated ? `<div class="g4">${fld(s.type === 'hotel' ? 'Check-in' : 'From', `<input type="date" data-chg="gw" data-p="services.${i}.from" value="${esc(s.from)}">`)}${fld(s.type === 'hotel' ? 'Check-out' : 'To', `<input type="date" data-chg="gw" data-p="services.${i}.to" value="${esc(s.to)}">`)}${s.type === 'hotel' ? fld('City', `<select data-chg="gw" data-p="services.${i}.city">${opts(['Makkah', 'Madinah', 'Jeddah', 'Other'], s.city, 'City')}</select>`) : '<span></span>'}<span></span></div>` : ''}
      <div class="g4">${fld(s.type === 'hotel' ? 'Rooms' : s.type === 'visa' ? 'Visas' : 'Qty', `<input type="number" min="1" data-inp="gw" data-p="services.${i}.qty" data-t="1" value="${esc(s.qty)}">`)}
      ${fld('Currency', `<select data-chg="gw" data-p="services.${i}.cur">${opts(['PKR', 'SAR'], s.cur)}</select>`)}
      ${fld('Selling price (each) *', `<input type="number" min="0" data-inp="gw" data-p="services.${i}.price" data-t="1" value="${esc(s.price)}">`)}
      ${showCost() ? fld('Cost (each)', `<input type="number" min="0" data-inp="gw" data-p="services.${i}.cost" data-t="1" value="${esc(s.cost)}">`) : '<span></span>'}</div>
      ${showCost() ? `<div class="g2">${fld('Supplier', `<select data-chg="gw" data-p="services.${i}.supId">${opts(partiesOf('supplier').map(p => [p.id, p.name]), s.supId, 'No supplier yet')}</select>`)}</div>` : ''}</div>`;
  }
  function bSvc() {
    const d = G().d;
    return `<div class="wz-card"><h2>What is being sold?</h2><p class="wz-mute">Add each service as a line. For rate-card hotel pricing use the <a href="#/bookingform/new">advanced booking form</a>.</p>
    <button type="button" class="wz-preset" data-act="gwPreset">${ic('spark')}<span><b>Umrah package set</b><small>Adds visa + Makkah hotel + Madinah hotel + transport. Fill in the prices.</small></span></button>
    <datalist id="wz-hotels">${(inv().hotels || []).map(h => `<option value="${esc(h.name)}">${esc(h.city || '')}</option>`).join('')}</datalist>
    <div class="wz-types">${Object.keys(SVC_HELP).map(t => `<button type="button" class="wz-type" data-act="gwAddSvc" data-a="${t}">${ic(SVC[t].ic)}<b>${esc(SVC_HELP[t][0])}</b><small>${esc(SVC_HELP[t][1])}</small></button>`).join('')}</div></div>
    ${d.services.map(svcRow).join('')}
    <div class="wz-total" id="gw-total">${totalHtml()}</div>${nav('Back', 'Review', 'gwNext')}`;
  }
  const lineTotals = s => { const a = num(s.price) * Math.max(1, num(s.qty)); return s.cur === 'SAR' ? { sar: a, pkr: a * fx() } : { sar: 0, pkr: a }; };
  function totalHtml() {
    const d = G().d, t = d.services.reduce((a, s) => { const l = lineTotals(s); a.sar += l.sar; a.pkr += l.pkr; return a; }, { sar: 0, pkr: 0 });
    const cost = d.services.reduce((a, s) => a + num(s.cost) * Math.max(1, num(s.qty)) * (s.cur === 'SAR' ? fx() : 1), 0);
    return `<div><small>Booking total</small><b class="num">${fmt(Math.round(t.pkr))}</b>${t.sar ? `<em>incl. SAR ${fnum(t.sar)} at ${fx()}</em>` : ''}</div>${showCost() && cost ? `<div><small>Margin</small><b class="num">${fmt(Math.round(t.pkr - cost))}</b></div>` : ''}`;
  }

  function issues() {
    const d = G().d, out = [];
    if (!isAgent() && !d.partyId) out.push('Choose who the booking is for.');
    if (d.pax.some(x => !x.n.trim() || !x.pp.trim())) out.push('Every traveller needs a name and passport number.');
    const pp = d.pax.map(x => x.pp.trim().toUpperCase()).filter(Boolean); if (new Set(pp).size !== pp.length) out.push('A passport number is repeated.');
    if (!d.services.length) out.push('Add at least one service.');
    d.services.forEach((s, i) => {
      if (!s.title.trim() && s.type !== 'visa') out.push(SVC_HELP[s.type][0] + ': add the details.');
      if (!(num(s.price) >= 0) || s.price === '') out.push(SVC_HELP[s.type][0] + ': enter a selling price.');
      if (s.cur === 'SAR' && !fx() && num(s.price) > 0) out.push('SAR prices need the exchange rate in Rates & inventory. Switch the line to PKR.');
      if (s.from && s.to && s.to < s.from) out.push(SVC_HELP[s.type][0] + ': end date is before the start date.');
    });
    return out;
  }
  function bReview() {
    const d = G().d, iss = issues(), pty = d.partyId ? P(d.partyId) : null;
    return `<div class="wz-card"><h2>Review</h2><div class="wz-sum"><div><small>For</small><b>${esc(isAgent() ? S.user.name : pty ? pty.name : '—')}</b></div><div><small>Category</small><b>${esc(d.category)}</b></div><div><small>Travellers</small><b>${d.pax.length} · ${esc(d.pax[0].n || '—')}</b></div><div><small>Total</small><b class="num">${fmt(Math.round(d.services.reduce((a, s) => a + lineTotals(s).pkr, 0)))}</b></div></div>
    <ul class="wz-lines">${d.services.map(s => `<li>${ic(SVC[s.type].ic, 'sm')}<span>${esc(s.title || SVC_HELP[s.type][0])}${s.from ? ` <em>${fdate(s.from)}${s.to ? ' → ' + fdate(s.to) : ''}</em>` : ''}</span><b class="num">${s.cur} ${fnum(num(s.price) * Math.max(1, num(s.qty)))}</b></li>`).join('')}</ul>
    ${fld('Notes for the office (optional)', `<textarea rows="2" data-inp="gw" data-p="notes">${esc(d.notes)}</textarea>`)}
    ${canApprove() && isStaff() ? `<label class="wz-check1"><input type="checkbox" data-chg="gw" data-p="approve" ${d.approve ? 'checked' : ''}> Approve immediately (voucher becomes valid)</label>` : ''}
    ${iss.length ? `<div class="warnbox"><ul>${iss.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>` : ''}</div>${nav('Back', 'Save booking', 'gwSaveBooking')}`;
  }

  function bDone() {
    const r = G().done, b = (S.bookings || []).find(x => x.id === r.id);
    return `<div class="wz-card wz-ok"><span class="wz-big">${ic('check')}</span><h2>Booking saved</h2><p class="wz-mute">Number <b class="mono">${esc(r.no)}</b>${r.status === 'Pending' && !isAgent() ? ' · awaiting approval' : ''}${isAgent() ? ' · the office will confirm it shortly' : ''}</p>
    <div class="wz-next">${canPay() ? `<button class="btn pri" data-act="gwPayFor" data-a="${esc(r.id)}">${ic('wallet', 'sm')}${isAgent() ? 'Pay now' : 'Take payment'}</button>` : ''}${isStaff() && can('payments.create') ? `<button class="btn" data-act="gwLink" data-a="${esc(r.id)}">${ic('send', 'sm')}Send payment link</button>` : ''}<a class="btn" href="#/booking/${esc(r.id)}">${ic('file', 'sm')}Open booking & voucher</a><button class="btn ghost" data-act="gwStart" data-a="booking">Create another</button><a class="btn ghost" href="#/guide">Back to assistant</a></div></div>`;
  }

  /* ---------------- payment wizard ---------------- */
  const PSTEPS = ['Account', 'Amount', 'Method'];
  const accBookings = pid => (S.bookings || []).filter(b => pid && b.partyId == pid && b.status !== 'Cancelled');
  function pAccount() {
    const d = G().d;
    if (isAgent()) return pAmount();
    return `<div class="wz-card"><h2>Which account is this payment for?</h2><div class="g1">${fld('Agent or customer *', `<select data-chg="gw" data-p="partyId" data-r="1">${partyOpts()}</select>`)}</div></div>${nav('Hub', 'Continue', 'gwNext')}`;
  }
  function pAmount() {
    const d = G().d;
    return `<div class="wz-card"><h2>How much?</h2><div class="g2">${fld('Amount (PKR) *', `<input type="number" min="1" data-inp="gw" data-p="amt" value="${esc(d.amt)}" autofocus>`)}${fld('Date', `<input type="date" data-chg="gw" data-p="date" value="${esc(d.date)}">`)}</div>
    ${fld('For booking (optional)', `<select data-chg="gw" data-p="bookingId">${opts(accBookings(isAgent() ? S.user.pid : d.partyId).map(b => [b.id, b.no + ' · ' + lead(b) + ' · ' + fmt(bSell(b))]), d.bookingId, 'Account payment (no booking)')}</select>`)}</div>${nav(isAgent() ? 'Hub' : 'Back', 'Continue', 'gwNext')}`;
  }
  function pMethod() {
    const d = G().d, staff = isStaff();
    return `<div class="wz-card"><h2>How is it being paid?</h2><p class="wz-mute">${fmt(num(d.amt))}${d.bookingId ? ' against ' + esc((S.bookings.find(b => b.id === d.bookingId) || {}).no || '') : ''}</p>
    <div class="wz-types">
      ${staff ? `<button type="button" class="wz-type" data-act="gwLink2">${ic('send')}<b>Send payment link</b><small>Customer pays by PayFast or bank transfer, no login needed.</small></button>` : `<button type="button" class="wz-type" data-act="gwPayfast">${ic('card')}<b>Pay online (PayFast)</b><small>Card or wallet. Posts to your ledger automatically.</small></button>`}
      <button type="button" class="wz-type" data-act="gwRecordOpen">${ic('receipt')}<b>${staff ? 'Record money received' : 'I paid by bank transfer'}</b><small>${staff ? 'Cash, bank or cheque. Posts to the ledger immediately.' : 'Upload your receipt. Posted once the office approves.'}</small></button>
      ${!staff ? `<button type="button" class="wz-type" data-act="bankInfo">${ic('wallet')}<b>Show bank details</b><small>Account numbers and QR codes.</small></button>` : ''}</div>
    <div id="gw-rec" hidden><div class="g2">${fld('Method', `<select data-chg="gw" data-p="method">${opts((S.payRules && S.payRules.methods) || ['Bank transfer', 'Cash', 'Cheque', 'Online banking / Raast', 'JazzCash / Easypaisa', 'Other'], d.method)}</select>`)}${fld('Reference / transaction ID', `<input data-inp="gw" data-p="ref" value="${esc(d.ref)}">`)}</div>
    ${fld('Receipt (image or PDF)', '<input id="gw-file" type="file" accept="image/*,.pdf">')}${fld('Note', `<input data-inp="gw" data-p="note" value="${esc(d.note)}">`)}<button class="btn pri" data-act="gwRecord">Save payment</button></div></div>${nav('Back', 'Cancel', 'gwHub')}`;
  }
  function pDone() { return `<div class="wz-card wz-ok"><span class="wz-big">${ic('check')}</span><h2>${esc(G().done.title)}</h2><p class="wz-mute">${esc(G().done.sub || '')}</p><div class="wz-next"><button class="btn pri" data-act="gwStart" data-a="payment">Another payment</button><a class="btn" href="#/payments">View payments</a><a class="btn ghost" href="#/guide">Back to assistant</a></div></div>`; }

  /* ---------------- view ---------------- */
  VIEWS.guide = {
    title: 'Assistant', roles: ['admin', 'staff', 'agent'], noLive: true,
    render(flow) {
      const g = G();
      if (!flow) { g.flow = ''; return hub(); }
      if (!g.d || g.flow !== flow) fresh(flow);
      const labels = flow === 'booking' ? BSTEPS : PSTEPS;
      const head = `<div class="wz"><a class="wz-back" href="#/guide">${ic('chev', 'sm')}Assistant</a><h1 class="wz-title">${flow === 'booking' ? 'Create a booking' : isAgent() ? 'Make a payment' : 'Take a payment'}</h1>`;
      if (g.done) return head + (flow === 'booking' ? bDone() : pDone()) + '</div>';
      const body = flow === 'booking' ? [() => bClient() + bPax() + nav('Hub', 'Continue to services', 'gwNext'), bSvc, bReview][g.step]() : [pAccount, pAmount, pMethod][g.step]();
      return head + stepper(labels, g.step) + body + '</div>';
    }
  };
  const focusFirst = () => setTimeout(() => { const e = Array.from(document.querySelectorAll('.wz input:not([type=hidden]):not([type=file]):not([type=checkbox]),.wz select')).find(x => !x.value); if (e && e.tagName === 'INPUT') e.focus({ preventScroll: true }); }, 60);
  const rerender = () => { renderView(); window.scrollTo(0, 0); focusFirst(); };

  /* ---------------- actions ---------------- */
  INP.gw = (v, t) => { const d = G().d; if (!d) return; setPath(d, t.dataset.p, t.dataset.t ? v : v); if (/^services\./.test(t.dataset.p) || t.dataset.p === 'services') { const e = $('#gw-total'); if (e) e.innerHTML = totalHtml(); } };
  CHG.gw = (v, t) => { const d = G().d; if (!d) return; setPath(d, t.dataset.p, v); if (/^services\.\d+\.(cur)$/.test(t.dataset.p)) { const e = $('#gw-total'); if (e) e.innerHTML = totalHtml(); } if (t.dataset.p === 'partyId' || t.dataset.r) { if (G().flow === 'payment') { d.bookingId = ''; } } };
  ACT.gwStart = f => { if (f === 'booking' || f === 'payment') { UI.gw = { flow: '', step: 0, d: null }; fresh(f); go('guide', f); } };
  ACT.gwHref = h => { location.hash = h; };
  ACT.gwHub = () => { UI.gw = { flow: '', step: 0, d: null }; go('guide'); };
  ACT.gwBack = () => { const g = G(); if (g.step <= 0 || (isAgent() && g.flow === 'payment' && g.step <= 1)) return ACT.gwHub(); g.step--; rerender(); };
  ACT.gwAddPax = () => { G().d.pax.push(newPax()); renderView(); setTimeout(() => { const r = document.querySelectorAll('.wz-row'); const e = r[r.length - 1] && r[r.length - 1].querySelector('input'); if (e) { e.scrollIntoView({ block: 'center' }); e.focus(); } }, 60); };
  ACT.gwDelPax = i => { G().d.pax.splice(+i, 1); G().d.services.forEach(s => { if (s.type === 'visa') s.qty = G().d.pax.length; }); rerender(); };
  ACT.gwAddSvc = t => { G().d.services.push(newSvc(t)); rerender(); setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 30); };
  ACT.gwPreset = () => { const d = G().d; [['visa', ''], ['hotel', 'Makkah'], ['hotel', 'Madinah'], ['transport', '']].forEach(([t, c]) => { const x = newSvc(t); x.city = c; d.services.push(x); }); rerender(); };
  ACT.gwDelSvc = i => { G().d.services.splice(+i, 1); rerender(); };
  ACT.gwNewCust = async (a, b) => { const n = val('gw-nn').trim(); if (!n) return toast('Enter the customer name', true); busy(b, true); try { const r = await rpc('saveParty', { kind: 'customer', name: n, phone: val('gw-np') }); await load(); G().d.partyId = r.id; toast('Customer created'); rerender(); } catch (e) { toast(e.message, true); busy(b, false); } };
  ACT.gwNext = () => {
    const g = G(), d = g.d;
    if (g.flow === 'booking') {
      if (g.step === 0) { if (!isAgent() && !d.partyId) return toast('Choose who the booking is for', true); if (d.pax.some(x => !x.n.trim() || !x.pp.trim())) return toast('Enter name and passport for every traveller', true); d.services.forEach(s => { if (s.type === 'visa') s.qty = d.pax.length; }); }
      if (g.step === 1) { if (!d.services.length) return toast('Add at least one service', true); }
    } else {
      if (g.step === 0 && !d.partyId) return toast('Select the account', true);
      if (g.step === 1 && !(num(d.amt) > 0)) return toast('Enter a valid amount', true);
    }
    g.step++; rerender();
  };
  ACT.gwSaveBooking = async (a, b) => {
    const d = G().d, iss = issues(); if (iss.length) return toast(iss[0], true);
    const services = d.services.map(s => { const o = { type: s.type, title: s.title.trim() || (s.type === 'visa' ? 'Umrah visa' : ''), qty: Math.max(1, Math.round(num(s.qty))), sellAmount: num(s.price), sellCurrency: s.cur, from: s.from, to: s.to, d: s.type === 'hotel' ? { hotel: s.title.trim(), city: s.city } : s.type === 'transport' ? { route: s.title.trim() } : {} }; if (showCost()) { o.costAmount = num(s.cost); o.costCurrency = s.cur; if (s.supId) o.supId = +s.supId; } return o; });
    const pax = d.pax.map(x => ({ n: x.n.trim(), pp: x.pp.trim(), t: x.t, g: x.g, dob: x.dob, nat: x.nat }));
    busy(b, true);
    try {
      const r = await rpc('saveBooking', { partyId: isAgent() ? undefined : +d.partyId, category: d.category, pax, services, notes: d.notes, confirm: !!d.approve });
      await load(); renderShellBits(); const nb = (S.bookings || []).find(x => x.id === r.id) || r;
      G().done = { id: r.id || nb.id, no: r.no || nb.no, status: nb.status }; G().last = { partyId: d.partyId }; rerender();
    } catch (e) { toast(e.message, true); busy(b, false); }
  };
  ACT.gwPayFor = (id, el, ev, toMethod) => { const bk = (S.bookings || []).find(x => x.id === id); UI.gw = { flow: 'payment', step: 1, d: null }; fresh('payment'); const d = G().d; if (bk) { d.partyId = isAgent() ? S.user.pid : bk.partyId; d.bookingId = bk.id; d.amt = bSell(bk); } G().step = toMethod ? 2 : 1; go('guide', 'payment'); };
  ACT.gwLink = id => ACT.gwPayFor(id, null, null, true);
  ACT.gwLink2 = async (a, b) => { const d = G().d; busy(b, true); try { const r = await rpc('createPaylink', { partyId: +d.partyId, amt: d.amt, days: 7, purpose: d.bookingId ? 'Booking ' + ((S.bookings.find(x => x.id === d.bookingId) || {}).no || '') : 'Account payment' }); const url = location.origin + '/pay/' + r.token; busy(b, false); openModal({ title: 'Payment link ready', body: `<div class="okbox" style="word-break:break-all">${esc(url)}</div><div class="row" style="margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="linkCopy" data-a="${esc(r.token)}">${ic('copy', 'sm')}Copy link</button><a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Payment link: ' + url)}">Share on WhatsApp</a></div>` }); } catch (e) { toast(e.message, true); busy(b, false); } };
  ACT.gwPayfast = async (a, b) => { const d = G().d; busy(b, true); try { const r = await api('/api/payfast/start', { method: 'POST', body: JSON.stringify({ amt: d.amt, bookingId: d.bookingId, note: d.note || 'Account payment' }) }); const f = document.createElement('form'); f.method = 'POST'; f.action = r.action; Object.entries(r.fields).forEach(([k, v]) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); }); document.body.appendChild(f); f.submit(); } catch (e) { toast(e.message, true); busy(b, false); } };
  ACT.gwRecordOpen = () => { const e = $('#gw-rec'); if (e) { e.hidden = false; e.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
  ACT.gwRecord = async (a, b) => {
    const d = G().d, f = $('#gw-file') && $('#gw-file').files[0]; let file;
    if (f) { if (f.size > 6e6) return toast('Receipt too large (max 6 MB)', true); file = { name: f.name, data: await readFile(f) }; }
    busy(b, true);
    try { await rpc('addPayment', { partyId: isStaff() ? +d.partyId : undefined, amt: d.amt, date: d.date, method: d.method, ref: d.ref, note: d.note, bookingId: d.bookingId, file }); await load(); renderShellBits(); G().done = { title: 'Payment saved', sub: isStaff() ? 'Posted to the ledger.' : 'The office will approve it shortly.' }; rerender(); }
    catch (e) { toast(e.message, true); busy(b, false); }
  };
  /* ---- Bookings list: search + chips up front, detailed filters behind a button ---- */
  const bfActive = f => ['cat', 'party', 'sup', 'from', 'to'].filter(k => f[k]).length + (f.df && f.df !== 'created' ? 1 : 0) + (f.sort && f.sort !== 'new' ? 1 : 0);
  if (typeof filterBar === 'function' && typeof bf === 'function') {
    const origFB = filterBar, origK = typeof bkKpis === 'function' ? bkKpis : null;
    filterBar = function () {
      const html = origFB(), f = bf(), n = bfActive(f), open = UI.bfOpen || n > 0;
      const i = html.indexOf('<div class="fld">'), j = html.indexOf('<div class="qk">');
      if (i < 0 || j < 0) return html;
      const head = html.slice(0, i), adv = html.slice(i, j), qk = html.slice(j);
      return head.replace('<div class="fb no-print">', '<div class="fb bk2 no-print"><div class="bk2-top">') + `<button type="button" class="btn ${n ? 'pri' : ''}" data-act="bfToggle" aria-expanded="${open}">${ic('list', 'sm')}Filters${n ? ' · ' + n : ''}</button></div><div class="bk2-adv" id="bk2-adv" ${open ? '' : 'hidden'}>${adv}</div>` + qk;
    };
    if (origK) bkKpis = function () { return (S.bookings || []).length ? origK() : ''; };
    ACT.bfToggle = (a, t) => { UI.bfOpen = !UI.bfOpen; const e = $('#bk2-adv'); if (e) e.hidden = !UI.bfOpen; if (t) t.setAttribute('aria-expanded', !!UI.bfOpen); };
  }

  /* ---- Booking page: pay right where you are (total / paid / balance + one-tap pay) ---- */
  const bkMoney = b => {
    const rows = (S.payments || []).filter(p => p.bookingId === b.id && p.dir !== 'out');
    const sell = bSell(b), paid = rows.filter(p => p.status === 'Approved').reduce((a, p) => a + (+p.amt || 0), 0), pend = rows.filter(p => p.status === 'Pending').reduce((a, p) => a + (+p.amt || 0), 0);
    return { sell, paid, pend, bal: Math.max(0, sell - paid - pend), due: Math.max(0, sell - paid) };
  };
  const payPanel = b => {
    if (isSup() || b.status === 'Cancelled') return '';
    const m = bkMoney(b), pct = m.sell ? Math.min(100, Math.round(m.paid / m.sell * 100)) : 0, canStaff = isStaff() && can('payments.create');
    if (isStaff() && !canStaff) return '';
    const act = m.due <= 0 && m.sell > 0 ? `<span class="pb-ok">${ic('check', 'sm')}Fully paid</span>`
      : canStaff ? `<button class="btn pri" data-act="bkPay" data-a="${esc(b.id)}">${ic('wallet', 'sm')}Record payment</button><button class="btn" data-act="bkLink" data-a="${esc(b.id)}">${ic('send', 'sm')}Send payment link</button>`
      : `<button class="btn pri" data-act="bkPay" data-a="${esc(b.id)}">${ic('wallet', 'sm')}Pay now</button>`;
    return `<div class="pb no-print"><div class="pb-top"><div><small>Total</small><b class="num">${fmt(m.sell)}</b></div><div><small>Paid</small><b class="num">${fmt(m.paid)}</b></div><div><small>Balance</small><b class="num ${m.due > 0 ? 'neg' : ''}">${fmt(m.due)}</b></div>${m.pend ? `<div><small>Awaiting approval</small><b class="num">${fmt(m.pend)}</b></div>` : ''}<div class="pb-act">${act}</div></div><div class="pb-bar"><i style="width:${pct}%"></i></div></div>`;
  };
  if (VIEWS.booking && VIEWS.booking.render) {
    const _br = VIEWS.booking.render;
    VIEWS.booking.render = function (id) {
      const h = _br.call(this, id), b = (S.bookings || []).find(x => x.id === id || x.no === id);
      if (!b || typeof h !== 'string') return h;
      const k = '<div class="bstrip no-print">', pnl = payPanel(b);
      return pnl && h.includes(k) ? h.replace(k, pnl + k) : h;
    };
  }
  const methodList = () => (S.payRules && S.payRules.methods) || ['Bank transfer', 'Cash', 'Cheque', 'Online banking / Raast', 'JazzCash / Easypaisa', 'Other'];
  ACT.bkPay = id => {
    const b = (S.bookings || []).find(x => x.id === id); if (!b) return;
    const m = bkMoney(b), staff = isStaff(), pty = staff ? P(b.partyId) : null, dflt = m.bal || m.due || '';
    const chips = [['Full balance', m.due], ['Half', Math.round(m.due / 2)]].filter(c => c[1] > 0).map(c => `<button type="button" class="chip" data-act="bkAmt" data-a="${c[1]}">${c[0]} · ${fnum(c[1])}</button>`).join('');
    openModal({
      title: staff ? 'Record payment' : 'Pay for this booking',
      body: `<div class="pb-sum"><b>${esc(b.no)}</b> · ${esc(lead(b))}${pty ? ` · ${esc(pty.name)}` : ''}<br><span>Total ${fmt(m.sell)} · Paid ${fmt(m.paid)} · <b>Balance ${fmt(m.due)}</b></span></div>
      <div class="g1">${fld('Amount (PKR) *', `<input id="bk-a" type="number" min="1" value="${esc(dflt)}" autofocus>`)}<div class="pb-chips">${chips}</div>
      <div class="g2">${fld('Method', `<select id="bk-m">${opts(methodList(), UI.lastMethod || '')}</select>`)}${fld('Reference / transaction ID', '<input id="bk-r" placeholder="optional">')}</div>
      ${fld('Receipt (image or PDF)', '<input id="bk-f" type="file" accept="image/*,.pdf">')}
      <p class="hint">${staff ? 'Posts to the ledger immediately and is linked to this booking.' : 'Your receipt is posted to your ledger once the office approves it.'}</p></div>`,
      foot: `<button class="btn ghost" data-act="closeModal">Cancel</button>${!staff && S.flags && S.flags.payfast ? `<button class="btn gold" data-act="bkPayfast" data-a="${esc(b.id)}">Pay online (PayFast)</button>` : ''}<button class="btn pri" data-act="bkSave" data-a="${esc(b.id)}">${staff ? 'Save payment' : 'Submit bank receipt'}</button>`
    });
  };
  ACT.bkAmt = v => { const e = $('#bk-a'); if (e) { e.value = v; e.focus(); } };
  ACT.bkSave = async (id, b) => {
    const bk = (S.bookings || []).find(x => x.id === id), amt = val('bk-a'); if (!(num(amt) > 0)) return toast('Enter the amount', true);
    const f = $('#bk-f') && $('#bk-f').files[0]; let file; if (f) { if (f.size > 6e6) return toast('Receipt too large (max 6 MB)', true); file = { name: f.name, data: await readFile(f) }; }
    UI.lastMethod = val('bk-m');
    await doRpc(b, 'addPayment', { partyId: isStaff() ? bk.partyId : undefined, amt, date: todayISO(), method: val('bk-m'), ref: val('bk-r'), note: '', bookingId: id, file }, 'Payment saved', closeModal);
  };
  ACT.bkPayfast = async (id, b) => {
    const amt = val('bk-a'); if (!(num(amt) > 0)) return toast('Enter the amount', true); busy(b, true);
    try { const r = await api('/api/payfast/start', { method: 'POST', body: JSON.stringify({ amt, bookingId: id, note: 'Booking payment' }) }); const f = document.createElement('form'); f.method = 'POST'; f.action = r.action; Object.entries(r.fields).forEach(([k, v]) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); }); document.body.appendChild(f); f.submit(); } catch (e) { toast(e.message, true); busy(b, false); }
  };
  ACT.bkLink = async (id, b) => {
    const bk = (S.bookings || []).find(x => x.id === id); if (!bk) return; const m = bkMoney(bk); if (!(m.due > 0)) return toast('Nothing left to pay', true);
    busy(b, true);
    try { const r = await rpc('createPaylink', { partyId: bk.partyId, amt: m.due, days: 7, purpose: 'Booking ' + bk.no }); busy(b, false); const url = location.origin + '/pay/' + r.token; openModal({ title: 'Payment link ready', body: `<div class="okbox" style="word-break:break-all">${esc(url)}</div><p class="hint">Valid for 7 days. Amount ${fmt(m.due)}.</p><div class="row" style="margin-top:14px;flex-wrap:wrap"><button class="btn pri" data-act="linkCopy" data-a="${esc(r.token)}">${ic('copy', 'sm')}Copy link</button><a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Payment link for ' + bk.no + ': ' + url)}">Share on WhatsApp</a></div>` }); } catch (e) { toast(e.message, true); busy(b, false); }
  };
  window.guideLaunch = f => ACT.gwStart(f);
})();
