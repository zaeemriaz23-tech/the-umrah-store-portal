/* Accounts, ledgers, payments, payment links, journal */
'use strict';
const KINDS = { agent: 'Agents', supplier: 'Suppliers', customer: 'B2C customers' };
const balTxt = (p, bal) => { const sup = p.kind === 'supplier'; if (!bal) return '<span class="faint">0</span>'; const owe = sup ? bal > 0 : bal > 0; return `<b class="num ${sup ? (bal > 0 ? 'neg' : 'pos') : (bal > 0 ? 'neg' : 'pos')}">${fmt(Math.abs(bal))}</b> <span class="sub">${sup ? (bal > 0 ? 'we owe' : 'advance') : (bal > 0 ? 'owes us' : 'advance')}</span>`; };

/* ---------- accounts list ---------- */
VIEWS.accounts = {
  roles: ['admin', 'staff'], title: 'Accounts & ledgers',
  render(kind) {
    kind = KINDS[kind] ? kind : (UI.accKind || 'agent'); UI.accKind = kind; const q = (UI.accQ || '').toLowerCase();
    const list = (S.parties || []).filter(p => p.kind === kind && (!q || (p.name + ' ' + p.phone + ' ' + p.city).toLowerCase().includes(q)));
    const all = (S.parties || []).filter(p => p.kind === kind), tot = sum(all, p => p.bal);
    return `<div class="ph"><div><h1>Accounts & ledgers</h1><p>Every agent, supplier and customer has a live ledger.</p></div><div class="sp">${can(UI.accKind === 'supplier' ? 'ledgers.supplier.export' : 'ledgers.agent.export') ? `<button class="btn" data-act="ledCsv">${ic('download')}Export balances</button>` : ''}${can((kind === 'customer' ? 'customers' : kind + 's') + '.create') ? `<button class="btn pri" data-act="partyEdit" data-a="new">${ic('plus')}Add ${kind === 'customer' ? 'customer' : kind}</button>` : ''}</div></div>
    <div class="row sb acc-toolbar no-print"><div class="tabs">${Object.entries(KINDS).map(([k, l]) => `<button class="${k === kind ? 'on' : ''}" data-act="accKind" data-a="${k}">${l} <span class="faint">${(S.parties || []).filter(p => p.kind === k).length}</span></button>`).join('')}</div>
    <div class="gs" style="background:#fff">${ic('search', 'sm')}<input placeholder="Search name, phone or city…" value="${esc(UI.accQ || '')}" data-inp="accQ"></div></div>
    <div class="stats acc-stats"><div class="card stat hot"><div class="l">Total ${kind === 'supplier' ? 'payable' : 'receivable'}</div><div class="v">${fmt(Math.max(0, tot))}</div><div class="s">${kind === 'supplier' ? 'across ' + all.length + ' supplier account' + (all.length === 1 ? '' : 's') : 'outstanding across ' + all.length + ' account' + (all.length === 1 ? '' : 's')}</div></div><div class="card stat"><div class="l">Accounts</div><div class="v">${all.length}</div><div class="s">${KINDS[kind].toLowerCase()}</div></div>${kind === 'agent' ? `<div class="card stat"><div class="l">Credit extended</div><div class="v">${fmt(sum(all, p => p.limit))}</div><div class="s">approved credit limits</div></div>` : ''}</div>
    <div class="card" id="acclist">${accTable(list, kind)}</div>`;
  }
};
function accTable(list, kind) {
  if (!list.length) return String(UI.accQ || '').trim() ? empty('search', 'No accounts match your search', 'Try a different name, phone or city, or clear the search box.') : empty('users', 'No ' + KINDS[kind].toLowerCase() + ' yet', isAdmin() || kind === 'customer' ? 'Add your first one to start recording bookings and ledgers.' : '');
  return `<div class="tw"><table class="t acc-table"><thead><tr><th>Name</th><th>Contact</th><th class="r">Balance</th>${kind === 'agent' ? '<th class="r">Credit limit</th><th class="r">Available</th>' : ''}<th class="r">Pending receipts</th><th></th></tr></thead><tbody>${list.sort((a, b) => a.name.localeCompare(b.name)).map(p => `<tr class="click" data-act="goAcc" data-a="${p.id}"><td><div class="row"><div class="av" style="width:32px;height:32px;font-size:12px">${esc(initials(p.name))}</div><div><b>${esc(p.name)}</b>${p.active === false ? ' <span class="bdg gray">inactive</span>' : ''}<div class="sub">${esc(p.login ? 'login: ' + p.login : '')}</div></div></div></td><td>${esc(p.phone || '')}<div class="sub">${esc(p.city || '')}</div></td><td class="r">${balTxt(p, p.bal)}</td>${kind === 'agent' ? `<td class="r num">${fmt(p.limit)}</td><td class="r num ${p.limit - p.bal < 0 ? 'neg' : ''}">${fmt(p.limit - p.bal)}</td>` : ''}<td class="r num">${p.pending ? fmt(p.pending) : '-'}</td><td class="r"><span class="acc-go">${ic('arrow', 'sm')}</span></td></tr>`).join('')}</tbody></table></div>`;
}
ACT.accKind = k => go('accounts', k);
ACT.goAcc = id => go('account', id);
INP.accQ = debounce(v => { UI.accQ = v; const l = (S.parties || []).filter(p => p.kind === UI.accKind && (!v || (p.name + p.phone + p.city).toLowerCase().includes(v.toLowerCase()))); $('#acclist').innerHTML = accTable(l, UI.accKind); });
ACT.ledCsv = async () => {
  const kind = UI.accKind || 'agent', rows = (S.parties || []).filter(p => p.kind === kind);
  if (isStaff()) { try { await rpc('logExport', { kind: kind === 'supplier' ? 'ledger-supplier' : 'ledger-agent', what: 'balances ' + kind, rows: rows.length }); } catch (e) { return toast(e.message, true); } }
  downloadCSV('balances-' + kind + '-' + todayISO() + '.csv', [['Name', 'Type', 'Balance', 'Credit limit', 'Phone'], ...rows.map(p => [p.name, p.kind, p.bal, p.limit || '', p.phone])]);
};

/* ---------- party editor ---------- */
ACT.partyEdit = id => {
  const nw = id === 'new', kind = nw ? (UI.accKind || 'agent') : P(id).kind, p = nw ? { kind, name: '', phone: '', email: '', city: '', address: '', notes: '', limit: 0, opening: 0, active: true } : P(id);
  const login = !nw && p.login;
  openModal({ title: nw ? 'Add ' + kind : 'Edit ' + p.name, body: `<div class="g2">${fld('Name *', `<input id="pe-n" value="${esc(p.name)}">`)}${fld('Phone / WhatsApp', `<input id="pe-p" value="${esc(p.phone)}">`)}${fld('Email', `<input id="pe-e" value="${esc(p.email)}">`)}${fld('City', `<input id="pe-c" value="${esc(p.city)}">`)}
  ${kind === 'agent' ? fld('Credit limit (PKR)', `<input id="pe-l" type="number" value="${p.limit || 0}">`) : ''}${isAdmin() ? fld('Opening balance (PKR)', `<input id="pe-o" type="number" value="${p.opening || 0}" placeholder="0">`) : ''}</div>
  ${fld('Address', `<input id="pe-a" value="${esc(p.address || '')}">`, '')}<div class="gap"></div>${fld('Notes', `<textarea id="pe-nt">${esc(p.notes || '')}</textarea>`)}
  ${kind !== 'supplier' && can((kind === 'customer' ? 'customers' : kind + 's') + '.edit') ? `<div class="gap"></div><div class="sec">Portal login ${login ? '(exists: ' + esc(p.login) + ')' : ''}</div><div class="g2">${login ? '' : fld('Username', '<input id="pe-u" autocomplete="off">')}${fld(login ? 'New password (leave blank to keep)' : 'Password (8+ characters)', '<input id="pe-pw" type="text" autocomplete="off">')}</div><p class="hint">${kind === 'agent' ? 'Agents can only see their own bookings, ledger and payments.' : kind === 'customer' ? 'Customers can sign in to see only their own bookings, ledger, payments and queries.' : 'Suppliers see only the services assigned to them.'}</p>` : ''}
  ${!nw ? `<div class="gap"></div><label class="chk"><input type="checkbox" id="pe-act" ${p.active !== false ? 'checked' : ''}>Account active</label>` : ''}<div class="hint" style="margin-top:8px">Opening balance: ${kind === 'supplier' ? 'positive = we owe them' : 'positive = they owe us'}.</div>`,
    foot: `${!nw && can((kind === 'customer' ? 'customers' : kind + 's') + '.delete') ? `<button class="btn ghost" style="margin-right:auto;color:var(--red)" data-act="partyDel" data-a="${id}">${ic('trash', 'sm')}Delete</button>` : ''}<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="partySave" data-a="${id}">Save</button>` });
};
ACT.partySave = async (id, b) => { const nw = id === 'new', kind = nw ? (UI.accKind || 'agent') : P(id).kind; await doRpc(b, 'saveParty', { id: nw ? undefined : +id, kind, name: val('pe-n'), phone: val('pe-p'), email: val('pe-e'), city: val('pe-c'), address: val('pe-a'), notes: val('pe-nt'), limit: val('pe-l'), opening: val('pe-o'), login: val('pe-u'), password: val('pe-pw'), active: nw ? true : $('#pe-act').checked }, 'Saved', () => closeModal()); };
ACT.partyDel = async id => { if (await confirmBox('Delete account', 'Accounts with transactions cannot be deleted. Continue?', 'Delete', true)) { try { await rpc('delParty', { id: +id }); closeModal(); toast('Deleted'); await load(); go('accounts'); } catch (e) { toast(e.message, true); } } };

/* ---------- account page + ledger ---------- */
VIEWS.account = {
  title: id => P(id).name || 'Account',
  render(id) {
    id = +id; const p = (S.parties || []).find(x => x.id === id); if (!p) return empty('search', 'Account not found', '');
    if (!isStaff() && S.user.pid !== id) return empty('shield', 'Not available', '');
    const w = isAgent() ? S.wallet : null, staff = isStaff(), tab = UI.accTab || 'ledger';
    const hero = p.kind === 'supplier' ? `<div class="stat card hot"><div class="l">${p.bal < 0 ? 'Advance to ' + esc(p.name) : p.bal > 0 ? 'Payable to ' + esc(p.name) : 'Supplier balance'}</div><div class="v">${fmt(Math.abs(p.bal || 0))}</div><div class="s">${p.bal < 0 ? 'paid ahead to this supplier' : p.bal > 0 ? 'outstanding to this supplier' : 'nothing owed either way'}</div></div>`
      : p.kind === 'customer' ? `<div class="wallet"><div class="card stat hot"><div class="l">${p.bal > 0 ? 'Outstanding balance' : 'Advance held'}</div><div class="v ${p.bal > 0 ? 'neg' : ''}">${fmt(Math.abs(p.bal || 0))}</div><div class="s">${p.bal > 0 ? 'amount due to ' + esc(S.company.name || 'us') : p.bal < 0 ? 'credit on your account' : 'your account is settled'}</div></div><div class="card stat"><div class="l">Bookings</div><div class="v">${(S.bookings || []).filter(b => b.partyId == p.id).length}</div><div class="s">on this account</div></div><div class="card stat"><div class="l">Receipts awaiting approval</div><div class="v">${fmt(w ? w.pending : p.pending)}</div></div></div>`
      : `<div class="wallet"><div class="card stat hot"><div class="l">Available balance</div><div class="v ${(p.limit || 0) - p.bal < 0 ? 'neg' : ''}">${fmtN((p.limit || 0) - p.bal)}</div><div class="s">${(p.limit || 0) - p.bal < 0 ? 'bookings stay open - settle when you can' : 'credit limit − outstanding'}</div></div><div class="card stat"><div class="l">Outstanding</div><div class="v ${p.bal > 0 ? 'neg' : ''}">${fmt(p.bal)}</div><div class="s">${p.bal < 0 ? 'advance deposit' : 'to be paid'}</div></div>${p.kind === 'agent' ? `<div class="card stat"><div class="l">Credit limit</div><div class="v">${fmt(p.limit)}</div></div>` : ''}<div class="card stat"><div class="l">Receipts awaiting approval</div><div class="v">${fmt(w ? w.pending : p.pending)}</div></div></div>`;
    return `<div class="no-print">${staff ? `<a class="btn ghost sm" href="#/accounts/${p.kind}">${ic('back', 'sm')}${KINDS[p.kind]}</a>` : ''}</div>
    <div class="ph"><div><h1>${esc(p.name)}</h1><p><span class="tag">${p.kind === 'customer' ? 'B2C customer' : p.kind}</span> ${esc([p.phone, p.email, p.city].filter(Boolean).join(' · '))}</p></div><div class="sp no-print">
    ${p.kind !== 'supplier' && !isSup() && (staff || (isAgent() || isCustomer()) && !(S.payRules && S.payRules.agentCanRecord === false)) ? `<button class="btn pri" data-act="payAdd" data-a="${p.id}">${ic('receipt')}Add payment record</button>` : ''}${staff && p.kind === 'supplier' ? `<button class="btn pri" data-act="payAdd" data-a="${p.id}">${ic('wallet')}Pay supplier</button>` : ''}${staff ? `<button class="btn" data-act="payRefund" data-a="${p.id}">${ic('swap')}Record refund</button>` : ''}
    ${isAgent() && S.flags.payfast ? `<button class="btn gold" data-act="payOnline">${ic('card')}Pay online</button>` : ''}${staff && p.kind !== 'supplier' ? `<button class="btn" data-act="linkNew" data-a="${p.id}">${ic('link')}Payment link</button>` : ''}${can(p.kind === 'supplier' ? 'ledgers.supplier.create' : 'ledgers.agent.create') ? `<button class="btn" data-act="jvNew" data-a="${p.id}">${ic('edit')}Journal entry</button><button class="btn" data-act="partyEdit" data-a="${p.id}">${ic('settings')}Edit</button>` : ''}</div></div>
    <div class="pr-only" style="margin-bottom:14px"><img src="${logoUrl()}" style="height:70px"><h2>Statement of account - ${esc(p.name)}</h2></div>${hero}
    <div class="tabs no-print" style="margin-bottom:14px">${['ledger', ...(isSup() ? [] : ['bookings']), 'payments'].map(t => `<button class="${tab === t ? 'on' : ''}" data-act="accTab" data-a="${t}">${{ ledger: 'Ledger', bookings: 'Bookings', payments: 'Payments' }[t]}</button>`).join('')}</div><div id="acc-body">${tab === 'ledger' ? '<div class="card cp"><span class="spin dk"></span></div>' : tab === 'bookings' ? accBookings(p) : accPays(p)}</div>`;
  },
  mount(id) { if ((UI.accTab || 'ledger') === 'ledger') loadLedger(+id); }
};
ACT.accTab = t => { UI.accTab = t; renderView(); };
const accBookings = p => { const bs = (S.bookings || []).filter(b => b.partyId == p.id).sort((a, b) => b.createdAt < a.createdAt ? -1 : 1); return `<div class="card">${bs.length ? bs.map(bRow).join('') : empty('briefcase', 'No bookings yet', '')}</div>`; };
const accPays = p => { const ps = (S.payments || []).filter(x => x.partyId == p.id).sort((a, b) => b.created < a.created ? -1 : 1); return `<div class="card">${payTable(ps, false)}</div>`; };
async function loadLedger(id) {
  const target = $('#acc-body');
  if (target) target.innerHTML = `<div class="ledger-loading"><div class="ledger-skeleton-head"></div><div class="ledger-skeleton-kpis"><i></i><i></i><i></i><i></i></div><div class="ledger-skeleton-table">${Array.from({length:7},()=>'<i></i>').join('')}</div></div>`;
  try { const r = await api('/api/ledger/' + id); UI.led = r; drawLedger(); }
  catch (e) { const b = $('#acc-body'); if (b) b.innerHTML = `<div class="card cp err">${esc(e.message)}</div>`; }
}
function drawLedger() {
  const r = UI.led, b = $('#acc-body'); if (!r || !b || (UI.accTab || 'ledger') !== 'ledger') return;
  const sup = r.party.kind === 'supplier', f = UI.ledF || (UI.ledF = {}), all = r.rows || [];
  const typeName = k => ({ booking: 'Booking', cancel: 'Cancellation', payment: 'Payment', refund: 'Refund', journal: 'Journal', opening: 'Opening' }[k] || k || 'Entry');
  const qp = new URLSearchParams(); if (f.from) qp.set('from', f.from); if (f.to) qp.set('to', f.to); const stQs = qp.toString() ? '?' + qp.toString() : '';
  let open = 0, rangeRows = all;
  if (f.from) { const before = all.filter(x => x.d < f.from); open = before.length ? before[before.length - 1].bal : 0; rangeRows = rangeRows.filter(x => x.d >= f.from); }
  if (f.to) rangeRows = rangeRows.filter(x => x.d <= f.to);
  const close = rangeRows.length ? rangeRows[rangeRows.length - 1].bal : open;
  const q = String(f.q || '').trim().toLowerCase();
  const rows = rangeRows.filter(x => (!f.kind || x.k === f.kind) && (!q || [x.ref,x.t,typeName(x.k),x.d].join(' ').toLowerCase().includes(q)));
  const dr = sum(rows, x => x.dr), cr = sum(rows, x => x.cr), shown = rows.length;
  const page = b.closest('.page'); if (page) page.classList.add('wide-ledger-page');
  const mine = S.user.role === 'agent', who = mine ? 'You' : esc(r.party.name), us = mine ? 'us' : 'the company';
  const say = !close ? 'Account is settled' : sup ? (close > 0 ? 'We owe ' + esc(r.party.name) : esc(r.party.name) + ' owes us') : (close > 0 ? who + (mine ? ' owe ' : ' owes ') + us : (mine ? 'We owe you' : 'We owe ' + who));
  b.innerHTML = `<div class="ledger-workspace">
    <div class="led-say"><b>${say}${close ? ': PKR ' + fnum(Math.abs(close)) : ''}</b><span>${sup ? 'Credit adds to what we owe the supplier. Debit reduces it.' : 'Debit is a charge, such as a booking. Credit is money received or refunded.'} The last column is the balance after each entry.</span></div>
    <div class="ledger-toolbar no-print">
      <div class="ledger-filters"><div class="fld ledger-search"><span>Find a transaction</span><input value="${esc(f.q || '')}" placeholder="Booking no., payment ref, description…" data-inp="ledQ"></div><div class="fld"><span>From</span><input type="date" value="${f.from || ''}" data-chg="ledF" data-k="from"></div><div class="fld"><span>To</span><input type="date" value="${f.to || ''}" data-chg="ledF" data-k="to"></div><div class="fld"><span>Entry type</span><select data-chg="ledF" data-k="kind">${opts([['booking','Bookings'],['cancel','Cancellations'],['payment','Payments'],['refund','Refunds'],['journal','Journal entries'],['opening','Opening balance']],f.kind,'All entries')}</select></div></div>
      <div class="ledger-toolbar-foot"><span class="ledger-count"><b>${shown}</b> of ${rangeRows.length} transaction${rangeRows.length === 1 ? '' : 's'} in view${f.from || f.to ? ' · ' + (f.from ? fdate(f.from) : 'start') + ' → ' + (f.to ? fdate(f.to) : 'today') : ''}</span><div class="ledger-toolbar-actions"><button class="btn sm ghost" data-act="ledClear">Clear</button><button class="btn sm" data-act="ledPrint">${ic('print','sm')}Print</button><a class="btn sm" target="_blank" rel="noopener" href="/statement/${r.party.id}${stQs}">${ic('download','sm')}Statement PDF</a><button class="btn sm" data-act="ledXls">${ic('download','sm')}Excel</button><button class="btn sm pri" data-act="ledExport">${ic('download','sm')}Export CSV</button></div></div>
    </div>
    <div class="ledger-kpis"><div class="ledger-kpi"><small>Opening balance</small><b>${fmt(f.from ? open : (all.length ? all[0].bal - ((all[0].dr||0)-(all[0].cr||0)) : 0))}</b><span>${f.from ? 'Before selected period' : 'Account starting point'}</span></div><div class="ledger-kpi"><small>Debits in view</small><b>${fmt(dr)}</b><span>${sup ? 'Reduces payable' : 'Increases receivable'}</span></div><div class="ledger-kpi"><small>Credits in view</small><b>${fmt(cr)}</b><span>${sup ? 'Increases payable' : 'Reduces receivable'}</span></div><div class="ledger-kpi emphasis"><small>Closing balance</small><b class="${close > 0 && !sup ? 'neg' : ''}">${fmt(close)}</b><span>${sup ? (close > 0 ? 'Payable to supplier' : close < 0 ? 'Advance paid to supplier' : 'Nothing owed to supplier') : (close > 0 ? 'Receivable from account' : close < 0 ? 'Advance held for account' : 'Account settled')}</span></div></div>
    ${ledChart(rangeRows, open)}<div class="ledger-table-card"><div class="ledger-table-head"><div><b>Account statement</b><small>${shown} visible transaction(s) · ${rangeRows.length} in date range</small></div><span class="ledger-live"><i></i>Live ledger</span></div><div class="tw ledger-tw"><table class="t ledger-table"><thead><tr><th>Date</th><th>Reference</th><th>Type</th><th>Description</th><th class="r">${sup ? 'Paid / reduced (Debit)' : 'Charges (Debit)'}</th><th class="r">${sup ? 'Amount due (Credit)' : 'Received (Credit)'}</th><th class="r">Balance after (PKR)</th><th class="no-print"></th></tr></thead><tbody>
    ${f.from ? `<tr class="ledger-opening"><td colspan="6"><i>Balance brought forward before ${fdate(f.from)}</i></td><td class="r num"><b>${fnum(open)}</b></td><td></td></tr>` : ''}
    ${rows.map(x => `<tr class="ledger-row ledger-${esc(x.k||'entry')}"><td class="num">${fdate(x.d)}</td><td>${x.bid ? `<a class="bno" href="#/booking/${esc(x.bid)}">${esc(x.ref)}</a>` : (x.k === 'payment' || x.k === 'refund') && x.pid ? `<a href="/receipt/${esc(x.ref)}" target="_blank" class="bno">${esc(x.ref)}</a>` : x.k === 'payment' || x.k === 'refund' ? `<a href="/receipt/${esc(x.ref)}" target="_blank" class="bno">${esc(x.ref)}</a>` : `<span class="mono">${esc(x.ref || '—')}</span>`}</td><td><span class="ledger-type ${esc(x.k||'entry')}">${esc(typeName(x.k))}</span></td><td class="ledger-desc">${esc(x.t)}${x.k === 'journal' && isAdmin() ? ` <button class="btn ghost sm no-print" data-act="jvDel" data-a="${esc(x.eid)}" title="Delete entry">${ic('trash','sm')}</button>` : ''}</td><td class="r num">${x.dr ? fnum(x.dr) : '—'}</td><td class="r num">${x.cr ? fnum(x.cr) : '—'}</td><td class="r num"><b>${fnum(x.bal)}</b></td><td class="no-print"></td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="4">Filtered totals · period closing balance ${sup ? '(payable)' : '(receivable)'}</td><td class="r num">${fnum(dr)}</td><td class="r num">${fnum(cr)}</td><td class="r num ${close > 0 && !sup ? 'neg' : ''}">${fnum(close)}</td><td></td></tr></tfoot></table></div>${!shown ? empty('book', 'No matching transactions', 'Try widening the date range or clearing the entry type and search filters.') : ''}</div>
    <div class="ledger-footnote">Balances are calculated from approved bookings, approved payments, cancellation reversals, opening balances and journal entries. Pending receipts do not change the ledger.</div>
  </div>`;
}
INP.ledQ = debounce(v => { if (UI.ledF) UI.ledF.q = v; drawLedger(); }, 170);
CHG.ledF = (v, t) => { UI.ledF[t.dataset.k] = v; drawLedger(); };
ACT.ledClear = () => { UI.ledF = {}; drawLedger(); };
ACT.ledPrint = () => window.print();
const ledFiltered = () => { const f = UI.ledF || {}; return (UI.led.rows || []).filter(x => (!f.from || x.d >= f.from) && (!f.to || x.d <= f.to) && (!f.kind || x.k === f.kind) && (!f.q || [x.ref, x.t, x.k, x.d].join(' ').toLowerCase().includes(String(f.q).toLowerCase()))); };
ACT.ledExport = () => { const rows = ledFiltered(); downloadCSV((UI.led.party.name)+'-ledger-'+todayISO()+'.csv', [['Date','Reference','Type','Description','Debit','Credit','Running balance'],...rows.map(x=>[x.d,x.ref,x.k,x.t,x.dr,x.cr,x.bal])]); };
ACT.ledXls = () => {
  if (!UI.led) return;
  const f = UI.ledF || {}, rows = ledFiltered(), all = UI.led.rows || [], sup = UI.led.party.kind === 'supplier';
  let open = 0; if (f.from) { const before = all.filter(x => x.d < f.from); open = before.length ? before[before.length - 1].bal : 0; }
  const close = rows.length ? rows[rows.length - 1].bal : open, dr = sum(rows, x => x.dr), cr = sum(rows, x => x.cr);
  const typeName = k => ({ booking: 'Booking', cancel: 'Cancellation', payment: 'Payment', refund: 'Refund', journal: 'Journal', opening: 'Opening' }[k] || k || 'Entry');
  const data = [['Date', 'Reference', 'Type', 'Description', 'Debit (PKR)', 'Credit (PKR)', 'Running balance'],
    ...(f.from ? [['', '', '', 'Balance brought forward before ' + f.from, '', '', +open || 0]] : []),
    ...rows.map(x => [x.d || '', x.pid || x.ref || '', typeName(x.k), x.t || '', +x.dr || 0, +x.cr || 0, +x.bal || 0]),
    ['', '', '', 'Period totals' + (f.from || f.to ? ' (' + (f.from || 'start') + ' to ' + (f.to || 'today') + ')' : ''), +dr, +cr, +close || 0]];
  downloadXLS(UI.led.party.name.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') + '-ledger-' + todayISO() + '.xls', data, 'Account statement - ' + UI.led.party.name + (sup ? ' (payable)' : ' (receivable)'));
};
ACT.jvNew = id => openModal({ title: 'Journal entry', body: `<div class="g1">${fld('Account', `<select id="jv-p">${opts((S.parties || []).map(p => [p.id, p.name + ' (' + p.kind + ')']), id)}</select>`)}<div class="g2">${fld('Date', `<input id="jv-d" type="date" value="${todayISO()}">`)}${fld('Description', '<input id="jv-t" placeholder="Adjustment, discount, correction...">')}</div><div class="g2">${fld('Debit (PKR)', '<input id="jv-dr" type="number" min="0">')}${fld('Credit (PKR)', '<input id="jv-cr" type="number" min="0">')}</div><p class="hint">Agents/customers: debit increases what they owe. Suppliers: credit increases what we owe.</p></div>`, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="jvSave">Post entry</button>' });
ACT.jvSave = async (a, b) => { await doRpc(b, 'addEntry', { partyId: +val('jv-p'), date: val('jv-d'), t: val('jv-t'), dr: val('jv-dr'), cr: val('jv-cr') }, 'Entry posted', closeModal); };
ACT.jvDel = async id => { if (await confirmBox('Delete entry', 'Remove this journal entry from the ledger?', 'Delete', true)) { await doRpc(null, 'delEntry', { id }, 'Entry removed'); if (UI.led) loadLedger(UI.led.party.id); } };

/* ---------- payments ---------- */
const pf = () => UI.f.pay || (UI.f.pay = {});
function payTable(ps, showParty = true) {
  if (!ps.length) return empty('wallet', 'No payments', 'Payments and receipts will appear here.');
  return `<div class="tw"><table class="t pay-table"><thead><tr><th>Date</th><th>Ref</th>${showParty ? '<th>Account</th>' : ''}<th>Method</th><th class="r">Amount</th><th>Status</th><th></th></tr></thead><tbody>${ps.map(p => `<tr class="${p.status === 'Pending' ? 'pay-pending' : ''}"><td>${fdate(p.date)}</td><td class="pay-ref"><span class="bno">${esc(p.id)}</span><div class="sub">${esc(p.ref || '')}</div></td>${showParty ? `<td class="pay-party"><a href="#/account/${p.partyId}"><b>${esc(P(p.partyId).name)}</b></a><div class="sub">${p.refund ? (p.dir === 'in' ? 'Refund received' : 'Refund paid') : (p.dir === 'out' ? 'Paid out' : 'Received')}</div></td>` : ''}<td class="pay-method">${esc(p.method)}${p.refund ? ' <span class="bdg red">Refund</span>' : ''}${p.via === 'payfast' ? ' <span class="bdg blue">online</span>' : p.via === 'link' ? ' <span class="bdg blue">link</span>' : ''}${p.bankName ? `<div class="sub">${esc(p.bankName)}</div>` : ''}${p.bookingId ? `<div class="sub">${esc(((S.bookings || []).find(b => b.id === p.bookingId) || {}).no || '')}</div>` : ''}</td><td class="r num pay-amt"><b>${fmt(p.amt)}</b>${nativePayMeta(p)}</td><td>${badge(p.status)}</td>
  <td class="r pay-acts"><div class="pay-acts-in"><a class="btn sm ghost rp-doc" target="_blank" href="/receipt/${esc(p.id)}" title="Full A4 receipt">A4</a><a class="btn sm ghost rp-doc" target="_blank" href="/receipt/${esc(p.id)}?format=thermal" title="Mini / 80mm printer receipt">80mm</a>${p.rcd ? `<a class="btn sm ghost" target="_blank" href="${esc(p.rcd)}" title="Uploaded proof">${ic('file', 'sm')}</a>` : ''}${can('payments.edit') && p.via === 'manual' && p.by !== 'system' && !/via payment link/i.test(p.note || '') ? `<button class="btn sm ghost" data-act="payEdit" data-a="${esc(p.id)}" title="Edit manual payment">${ic('edit', 'sm')}</button>` : ''}${isStaff() && p.status === 'Pending' ? `<button class="btn sm pri" data-act="payOk" data-a="${esc(p.id)}">Approve</button><button class="btn sm" data-act="payNo" data-a="${esc(p.id)}">Reject</button>` : ''}${isAdmin() ? `<button class="btn sm ghost" data-act="payDel" data-a="${esc(p.id)}">${ic('trash', 'sm')}</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`;
}
const payRows = () => { const f = pf(), q = (f.q || '').toLowerCase(); return (S.payments || []).filter(p => (!f.status || p.status === f.status) && (!f.party || p.partyId == f.party) && (!f.type || (f.type === 'refund' ? !!p.refund : !p.refund)) && (!f.from || p.date >= f.from) && (!f.to || p.date <= f.to) && (!q || (p.id + p.ref + P(p.partyId).name + p.note).toLowerCase().includes(q))).sort((a, b) => (b.created || b.date) < (a.created || a.date) ? -1 : 1); };
VIEWS.payments = {
  title: 'Payments',
  roles: ['admin', 'staff', 'agent', 'customer', 'supplier'],
  render() {
    const f = pf(), rows = payRows(), staff = isStaff(), links = (S.paylinks || []).filter(l => l.status === 'Open');
    const ok = rows.filter(p => p.status === 'Approved');
    const inn = sum(ok.filter(p => p.dir === 'in' && !p.refund), p => p.amt), out = sum(ok.filter(p => p.dir === 'out' && !p.refund), p => p.amt);
    const refOut = sum(ok.filter(p => p.dir === 'out' && p.refund), p => p.amt), refIn = sum(ok.filter(p => p.dir === 'in' && p.refund), p => p.amt);
    const pendRows = rows.filter(p => p.status === 'Pending'), pendAmt = sum(pendRows, p => p.amt);
    const canRecord = staff || ((isAgent() || isCustomer()) && !(S.payRules && S.payRules.agentCanRecord === false));
    return `<div class="ph"><div><h1>Payments</h1><p>${staff ? 'Received ' + fmt(inn) + ' · paid out ' + fmt(out) + (refOut ? ' · refunds paid ' + fmt(refOut) : '') + (refIn ? ' · refunds received ' + fmt(refIn) : '') : 'Your payment history and receipts'}</p></div><div class="sp">${isAgent() && S.flags.payfast ? `<button class="btn gold" data-act="payOnline">${ic('card')}Pay online (PayFast)</button>` : ''}<button class="btn" data-act="bankInfo">${ic('qr')}Bank details & QR</button>${staff ? `<button class="btn" data-act="linkNew">${ic('link')}Payment link</button><button class="btn" data-act="payRefund">${ic('swap')}Record refund</button>` : ''}${isSup() || !canRecord ? '' : `<button class="btn pri" data-act="payAdd">${ic('plus')}Add payment record</button>`}</div></div>
    ${staff ? `<div class="stats pay-stats"><div class="card stat hot"><div class="l">Received</div><div class="v">${fmt(inn)}</div><div class="s">approved receipts${refIn ? ' · refunds received ' + fmt(refIn) : ''}</div></div><div class="card stat"><div class="l">Paid out</div><div class="v">${fmt(out)}</div><div class="s">supplier payments${refOut ? ' · refunds paid ' + fmt(refOut) : ''}</div></div><div class="card stat"><div class="l">Awaiting approval</div><div class="v">${pendRows.length}</div><div class="s">${pendRows.length ? fmt(pendAmt) + ' in pending receipts' : 'nothing waiting'}</div></div></div>` : ''}
    <div class="fb pay-filters no-print"><div class="fld grow"><span>Search</span><input value="${esc(f.q || '')}" placeholder="Reference, account, note" data-inp="payQ"></div><div class="fld"><span>Type</span><select data-chg="payF" data-k="type">${opts([['receipt', 'Receipts / payments'], ['refund', 'Refunds']], f.type, 'All types')}</select></div><div class="fld"><span>Status</span><select data-chg="payF" data-k="status">${opts(['Pending', 'Approved', 'Rejected', 'Initiated', 'Failed'], f.status, 'All')}</select></div>${staff ? `<div class="fld"><span>Account</span><select data-chg="payF" data-k="party">${opts((S.parties || []).map(p => [p.id, p.name]), f.party, 'All')}</select></div>` : ''}<div class="fld"><span>From</span><input type="date" value="${f.from || ''}" data-chg="payF" data-k="from"></div><div class="fld"><span>To</span><input type="date" value="${f.to || ''}" data-chg="payF" data-k="to"></div><div class="qk"><button class="btn sm ghost" data-act="payClear">${ic('x', 'sm')}Clear</button></div></div>
    <div class="card" id="paylist">${payTable(rows, staff)}</div>
    ${staff && links.length ? `<div class="gap"></div><div class="card"><div class="ch"><h3>Open payment links</h3></div>${links.map(l => `<div class="item"><div class="mid"><b>${fmt(l.amt)}</b> · ${esc(P(l.partyId).name)}<div class="sub">${esc(l.purpose)} · expires ${ftime(l.expiresAt)}</div></div><button class="btn sm" data-act="linkCopy" data-a="${l.token}">${ic('copy', 'sm')}Copy</button><a class="btn sm wa" target="_blank" href="https://wa.me/?text=${encodeURIComponent('Payment link for ' + fmt(l.amt) + ' (' + l.purpose + '): ' + location.origin + '/pay/' + l.token)}">WhatsApp</a><button class="btn sm ghost" data-act="linkCancel" data-a="${l.id}">${ic('x', 'sm')}</button></div>`).join('')}</div>` : ''}`;
  }
};
CHG.payF = (v, t) => { pf()[t.dataset.k] = v; renderView(); };
INP.payQ = debounce(v => { pf().q = v; $('#paylist').innerHTML = payTable(payRows(), isStaff()); });
ACT.payClear = () => { UI.f.pay = {}; renderView(); };
ACT.payDel = async id => { if (await confirmBox('Delete payment', 'This removes the payment and its ledger entry.', 'Delete', true)) await doRpc(null, 'delPayment', { id }, 'Payment deleted'); };
ACT.payEdit = id => {
  const p = (S.payments || []).find(x => x.id === id); if (!p) return toast('Payment not found', true);
  if (p.via !== 'manual' || p.by === 'system' || p.linkId || p.travelportOrderId || /via payment link/i.test(p.note || '')) return toast('This payment is locked because it was not recorded manually.', true);
  const cur = p.currency === 'SAR' ? 'SAR' : 'PKR', amount = cur === 'SAR' && p.currencyAmount != null ? p.currencyAmount : p.amt;
  openModal({ title: 'Edit manual payment · ' + p.id, body: `<div class="g1"><div class="g2">${fld('Currency', `<select id="pe-cur">${opts([['PKR','PKR'],['SAR','SAR']], cur)}</select>`)}${fld('Amount *', `<input id="pe-amt" type="number" min="0.01" step="0.01" value="${esc(amount)}">`)}</div><div class="g2">${fld('Date', `<input id="pe-date" type="date" value="${esc(p.date || '')}">`)}${fld('Payment method *', `<select id="pe-method">${opts([...new Set([...(S.payRules&&S.payRules.methods||['Bank transfer','Cash','Cheque','Online banking / Raast','JazzCash / Easypaisa','Other']),p.method].filter(Boolean))], p.method)}</select>`)}</div>${fld('Reference / transaction ID', `<input id="pe-ref" value="${esc(p.ref || '')}">`)}${fld('Against booking', `<select id="pe-book">${bookOpts(p.partyId)}</select>`)}${fld('Note', `<textarea id="pe-note" rows="3">${esc(p.note || '')}</textarea>`)}<p class="hint">Only manually recorded payments are editable. Gateway, payment-link and imported records remain locked. Original exchange-rate snapshots and an edit history are retained.</p></div>`, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="payUpdate" data-a="' + esc(p.id) + '">Save changes</button>' });
  const book = $('#pe-book'); if (book) book.value = p.bookingId || '';
};
ACT.payUpdate = async (id, btn) => doRpc(btn, 'updatePayment', { id, currency: val('pe-cur'), amount: val('pe-amt'), date: val('pe-date'), method: val('pe-method'), ref: val('pe-ref'), bookingId: val('pe-book'), note: val('pe-note') }, 'Payment updated', closeModal);
ACT.payAdd = a => {
  const [pidArg, bid] = String(a == null ? '' : a).split('|');
  const staff = isStaff(), P0 = pidArg ? +pidArg || '' : '';
  const bkPid = isAgent() || isCustomer() ? S.user.pid : P0;
  openModal({ title: 'Add payment record', body: `<div class="g1">${staff ? fld('Account *', `<select id="py-p" data-chg="pyParty">${opts((S.parties || []).filter(p => p.active !== false).map(p => [p.id, p.name + ' (' + (p.kind === 'supplier' ? 'supplier - payment out' : p.kind + ' - receipt') + ')']), P0, 'Select account...')}</select>`) : ''}
  <div class="g2">${fld('Amount (PKR) *', '<input id="py-a" type="number" min="1">')}${fld('Date', `<input id="py-d" type="date" value="${todayISO()}">`)}</div><div class="g2">${fld('Method', `<select id="py-m">${opts([...new Set([...(S.payRules&&S.payRules.methods||['Bank transfer','Cash','Cheque','Online banking / Raast','JazzCash / Easypaisa','Other'])])])}</select>`)}${fld('Reference / transaction ID', '<input id="py-r">')}</div>
  ${fld('Against booking (optional)', `<select id="py-b">${bookOpts(bkPid, bid || '', false)}</select>`)}${fld('Note', '<input id="py-n">')}${fld('Receipt (image or PDF)', '<input id="py-f" type="file" accept="image/*,.pdf">')}${staff ? '<p class="hint">Recorded by staff - posts to the ledger immediately.</p>' : '<p class="hint">Your receipt is posted to your ledger once the office approves it.</p>'}</div>`, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="paySave">Save payment</button>' });
};
const bookOpts = (pid, sel, all) => { const party = pid ? P(pid) : null, sup = !!(party && party.kind === 'supplier'); return '<option value="">None</option>' + (S.bookings || []).filter(b => pid && (sup ? (b.services || []).some(s => s.supId == pid) : b.partyId == pid) && (all || b.status !== 'Cancelled')).map(b => `<option value="${esc(b.id)}" ${String(b.id) === String(sel || '') ? 'selected' : ''}>${esc(b.no)} - ${esc(lead(b))}${sup ? '' : ' (' + fmt(bSell(b)) + ')'}${b.status === 'Cancelled' ? ' · Cancelled' : ''}</option>`).join(''); };
CHG.pyParty = v => { const b = $('#py-b'); if (b) b.innerHTML = bookOpts(+v, '', false); };
CHG.rfParty = v => { const b = $('#rf-b'); if (b) b.innerHTML = bookOpts(+v, '', true); };
/* Staff-only refunds: posts a debit to the account ledger and reduces net receipts on the selected booking. */
ACT.payRefund = a => {
  if (!isStaff()) return toast('Only the office can record refunds', true);
  const [pidArg, bid] = String(a == null ? '' : a).split('|');
  const pid = +pidArg || '', p = pid ? P(pid) : null;
  const acct = pid && p
    ? `<input type="hidden" id="rf-p" value="${pid}"><div class="okbox" style="margin-bottom:10px">${ic('users')}<span><b>${esc(p.name)}</b> &middot; ${esc(p.kind === 'customer' ? 'B2C customer' : p.kind)}</span></div>`
    : fld('Account *', `<select id="rf-p" data-chg="rfParty">${opts((S.parties || []).filter(x => x.active !== false).map(x => [x.id, x.name + ' (' + x.kind + ')']), '', 'Select account...')}</select>`);
  openModal({ title: 'Record refund', body: `<div class="g1">${acct}
  <div class="g2">${fld('Refund amount (PKR) *', '<input id="rf-a" type="number" min="1" step="0.01">')}${fld('Date', `<input id="rf-d" type="date" value="${todayISO()}">`)}</div>
  <div class="g2">${fld('Method', `<select id="rf-m">${opts([...new Set([...(S.payRules && S.payRules.methods || ['Bank transfer','Cash','Cheque','Online banking / Raast','JazzCash / Easypaisa','Other']), 'Refund'])])}</select>`)}${fld('Reference / transaction ID', '<input id="rf-r">')}</div>
  ${fld('Against booking (recommended)', `<select id="rf-b">${bookOpts(pid, bid || '', true)}</select>`)}
  ${fld('Note / reason', '<input id="rf-n" placeholder="Cancellation refund, overpayment returned...">')}
  <p class="hint">A refund reduces the net receipts on the selected booking and posts a debit on the account ledger. It cannot exceed the net amount received for that booking, or the available credit on the account when no booking is selected. Refunds are approved immediately and appear on statements and receipts.</p></div>`, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="payRefundSave">Record refund</button>' });
};
ACT.payRefundSave = async (a, b) => {
  const pid = +val('rf-p'); if (!pid) return toast('Select an account', true);
  await doRpc(b, 'addPayment', { partyId: pid, amt: val('rf-a'), date: val('rf-d'), method: val('rf-m'), ref: val('rf-r'), note: val('rf-n'), bookingId: val('rf-b'), refund: true }, 'Refund recorded', () => { closeModal(); if (UI.led) loadLedger(UI.led.party.id); });
};
ACT.paySave = async (a, b) => {
  const f = $('#py-f').files[0]; let file; if (f) { if (f.size > 6e6) return toast('Receipt too large (max 6 MB)', true); file = { name: f.name, data: await readFile(f) }; }
  await doRpc(b, 'addPayment', { partyId: isStaff() ? +val('py-p') : undefined, amt: val('py-a'), date: val('py-d'), method: val('py-m'), ref: val('py-r'), note: val('py-n'), bookingId: val('py-b'), file }, 'Payment saved', closeModal);
};
ACT.payOnline = () => openModal({ title: 'Pay online with PayFast', body: `<div class="g1">${fld('Amount (PKR) *', '<input id="po-a" type="number" min="100" placeholder="e.g. 250000">')}${fld('For booking (optional)', `<select id="po-b">${bookOpts(S.user.pid)}</select>`)}${fld('Note', '<input id="po-n" placeholder="Account top-up">')}<p class="hint">You will be redirected to PayFast's secure page. The amount is added to your ledger automatically after a successful payment.</p></div>`, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn gold" data-act="poGo">Continue to PayFast</button>' });
ACT.poGo = async (a, b) => {
  busy(b, true);
  try { const r = await api('/api/payfast/start', { method: 'POST', body: JSON.stringify({ amt: val('po-a'), bookingId: val('po-b'), note: val('po-n') }) }); const f = document.createElement('form'); f.method = 'POST'; f.action = r.action; Object.entries(r.fields).forEach(([k, v]) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); }); document.body.appendChild(f); f.submit(); }
  catch (e) { toast(e.message, true); busy(b, false); }
};
ACT.bankInfo = () => openModal({ title: 'Bank details', wide: (S.bank || []).length > 1, body: (S.bank || []).length ? (S.bank || []).map(b => `<div class="card cp row sb" style="margin-bottom:10px;align-items:center"><div><b>${esc(b.title || b.bank)}</b><div class="sub">${esc(b.bank)}</div>${b.account ? `<div>Account: <span class="mono">${esc(b.account)}</span></div>` : ''}${b.iban ? `<div>IBAN: <span class="mono">${esc(b.iban)}</span></div>` : ''}</div>${b.qr || b.iban || b.account ? `<img src="${esc(b.qr || '/api/qr?text=' + encodeURIComponent(b.iban || b.account))}" style="width:120px;height:120px;object-fit:contain" alt="QR">` : ''}</div>`).join('') + '<p class="hint">After transferring, use "Add payment record" and attach your receipt.</p>' : empty('wallet', 'No bank account added', 'The administrator can add bank accounts and QR codes under Settings.') });
ACT.linkNew = pid => openModal({ title: 'Create payment link', body: `<div class="g1">${fld('Agent / customer *', `<select id="pl-p">${opts((S.parties || []).filter(p => p.kind !== 'supplier').map(p => [p.id, p.name]), pid, 'Select...')}</select>`)}<div class="g2">${fld('Amount (PKR) *', '<input id="pl-a" type="number" min="1">')}${fld('Valid for (days)', '<input id="pl-d" type="number" value="7">')}</div>${fld('Purpose', '<input id="pl-t" placeholder="Booking / account top-up">')}<p class="hint">The payer opens the link without logging in and pays by PayFast or bank transfer with receipt upload.</p></div>`, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="linkMake">Create link</button>' });
ACT.linkMake = async (a, b) => { try { const r = await doRpc(b, 'createPaylink', { partyId: +val('pl-p'), amt: val('pl-a'), days: val('pl-d'), purpose: val('pl-t') }); const url = location.origin + '/pay/' + r.token; openModal({ title: 'Payment link ready', body: `<div class="okbox" style="word-break:break-all">${esc(url)}</div><div class="row" style="margin-top:14px"><button class="btn pri" data-act="linkCopy" data-a="${r.token}">${ic('copy', 'sm')}Copy link</button><a class="btn wa" target="_blank" href="https://wa.me/?text=${encodeURIComponent('Payment link: ' + url)}">Share on WhatsApp</a></div>` }); } catch { /* shown */ } };
ACT.linkCopy = t => safeCopy(location.origin + '/pay/' + t).then(() => toast('Payment link copied'));
ACT.linkCancel = async id => { await doRpc(null, 'cancelPaylink', { id }, 'Link cancelled'); };

// Running-balance trend and quick date ranges for the statement
function ledChart(rows, open) {
  const chips = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months'], ['', 'All time']].map(c => `<button class="btn ghost sm" data-act="ledRange" data-a="${c[0]}">${c[1]}</button>`).join('');
  const v = [+open || 0, ...rows.map(x => +x.bal || 0)];
  let g = '';
  if (v.length > 2) {
    const lo = Math.min(0, ...v), span = (Math.max(0, ...v) - lo) || 1, y = n => (96 - (n - lo) / span * 92).toFixed(1);
    const d = v.map((n, i) => (i ? 'L' : 'M') + (i / (v.length - 1) * 600).toFixed(1) + ' ' + y(n)).join(' ');
    g = `<svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label="Balance after each entry"><path class="a" d="${d} L600 ${y(0)} L0 ${y(0)}Z"/><path class="l" d="${d}"/></svg>`;
  }
  return `<div class="led-range no-print">${chips}</div>${g ? `<div class="card led-chart no-print"><b>Balance movement, entry by entry</b>${g}</div>` : ''}`;
}
ACT.ledRange = days => {
  const f = UI.ledF || (UI.ledF = {});
  delete f.to;
  if (days) { const d = new Date(todayISO()); d.setDate(d.getDate() - +days); f.from = d.toISOString().slice(0, 10); } else delete f.from;
  drawLedger();
};
