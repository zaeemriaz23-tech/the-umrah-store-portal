'use strict';
/** TUS Operations Copilot — OpenRouter multi-key routing and image input. CRM tools are permission-scoped; writes require explicit confirmation. */
const D=require('./db');const {db,str,num,today,logAct}=D;const L=require('./ledger');const {OPS}=require('./ops');const PM=require('./perms');const Gr=require('./groups');const {fetchJson}=require('./http');const RC=require('../public/ratecard.js');
const OR=String(process.env.OPENROUTER_BASE_URL||'https://openrouter.ai/api/v1').replace(/\/+$/,''),OR_DEFAULT='openai/gpt-oss-120b',OR_VISION='google/gemini-2.5-flash',NOT_CHAT=/embed|moderation|tts|speech|transcri|image-generation|stable-diffusion|whisper/i;
const envKeys=()=>String(process.env.OPENROUTER_API_KEYS||'').split(/[\r\n,;]+/).concat([process.env.OPENROUTER_API_KEY||'']).map(x=>String(x||'').trim()).filter(Boolean);
function orKeys(){const saved=db.settings.openrouter&&Array.isArray(db.settings.openrouter.apiKeys)?db.settings.openrouter.apiKeys:[],all=envKeys().map((key,i)=>({id:'env-'+i,key})).concat(saved.filter(x=>x&&x.key).map(x=>({id:String(x.id),key:String(x.key)}))),seen=new Set(),out=[];all.forEach(x=>{if(x.key&&!seen.has(x.key)){seen.add(x.key);out.push(x);}});return out.slice(0,20);}
let keyCursor=0;
const orCfg=()=>{const s=db.settings.openrouter||{};return{keys:orKeys(),model:String(process.env.OPENROUTER_MODEL||s.model||OR_DEFAULT),visionModel:String(s.visionModel||OR_VISION),temperature:Math.max(0,Math.min(1,+s.temperature||.2)),enabled:s.enabled!==false,allowWrites:s.allowWrites!==false,maxActions:Math.max(1,Math.min(20,+s.maxActions||10)),instructions:str(s.instructions,1500)};};
const aiReady=()=>{const c=orCfg();return c.enabled&&c.keys.length>0;},aiAccess=u=>!!u&&(u.role==='admin'||(u.role==='staff'&&(PM.can(u,'assistant.use')||PM.can(u,'assistant.groups'))));
function init(){const s=db.settings.openrouter||(db.settings.openrouter={apiKeys:[],model:OR_DEFAULT,visionModel:OR_VISION,temperature:.2,enabled:true,allowWrites:true,maxActions:10,instructions:''});if(!Array.isArray(s.apiKeys))s.apiKeys=[];s.model=str(s.model,160)||OR_DEFAULT;s.visionModel=str(s.visionModel,160)||OR_VISION;}init();
async function listModels(key,vision=false){const r=await fetchJson(OR+'/models'+(vision?'?input_modalities=image':'?input_modalities=text'),{headers:{authorization:'Bearer '+key}},20000);if(!r.ok)throw new Error(r.status===401?'OpenRouter rejected this API key.':'OpenRouter model lookup failed ('+r.status+').');return(r.j.data||[]).filter(m=>m&&m.id&&!NOT_CHAT.test(m.id)).map(m=>({id:String(m.id),name:str(m.name||m.id,150)})).sort((a,b)=>a.id.localeCompare(b.id));}
const recommended=a=>['openai/gpt-oss-120b','anthropic/claude-sonnet-4','google/gemini-2.5-flash','openai/gpt-4.1-mini'].find(x=>a.some(m=>m.id===x))||(a[0]&&a[0].id)||'';
async function openrouterRequest(c,body,state={}){
  const keys=c.keys||[];
  if(!keys.length)throw new Error('Add an OpenRouter API key in Settings > AI assistant.');
  const extra=String(process.env.OPENROUTER_FALLBACK_MODELS||'openai/gpt-oss-20b:free,meta-llama/llama-3.3-70b-instruct:free,google/gemini-2.0-flash-001').split(',').map(x=>x.trim()).filter(Boolean);
  const models=[body.model].concat(extra.filter(m=>m!==body.model)).slice(0,4);
  const start=keyCursor%keys.length;let last='';
  const hdr=k=>({'content-type':'application/json',authorization:'Bearer '+k.key,'HTTP-Referer':'https://portal.theumrahstore.com','X-Title':'The Umrah Store - TUS Operations Copilot'});
  for(const model of models){
    for(let i=0;i<keys.length;i++){
      const ix=(start+i)%keys.length,k=keys[ix];
      let mt=+body.max_tokens||1500;
      for(let attempt=0;attempt<3;attempt++){
        const r=await fetchJson(OR+'/chat/completions',{method:'POST',headers:hdr(k),body:JSON.stringify({...body,model,max_tokens:mt})},90000);
        if(r.ok){keyCursor=(ix+1)%keys.length;state.model=model;if(ix!==start)state.notice='A backup OpenRouter key completed this request.';else if(model!==body.model)state.notice='Backup model '+model+' answered this request.';return r.j;}
        const e=r.j&&r.j.error||{},msg=str(e.message||'',300);
        if(r.status===402){
          // OpenRouter rejects when max_tokens x price exceeds remaining credit; it says how many tokens it can afford
          const m=/can only afford (\d+)/i.exec(msg);
          const afford=m?+m[1]:Math.floor(mt/2);
          if(afford>=200&&attempt<2){mt=Math.max(200,Math.min(mt-1,Math.floor(afford*0.9)));continue;}
          last='OpenRouter account needs credits or a higher spending limit.';break;
        }
        last=r.status===401?'OpenRouter rejected this key.':r.status===429?'OpenRouter quota or rate limit reached.':r.status>=500?'OpenRouter or the selected model provider is temporarily unavailable.':'OpenRouter error: '+(msg||'Request failed');
        break;
      }
    }
  }
  throw new Error('All configured OpenRouter keys failed. '+last);
}
async function testOpenRouter(key){const c=orCfg(),k=String(key||'').trim()||(c.keys[0]&&c.keys[0].key);if(!k)throw new Error('Paste an OpenRouter API key first.');const models=await listModels(k),vision=await listModels(k,true);return{ok:true,models,visionModels:vision,recommended:recommended(models),visionRecommended:recommended(vision),message:'OpenRouter connected. '+models.length+' chat models and '+vision.length+' image-capable models found.'};}
/* ---------------------------------------------------------------------------------------------
   Tools
   --------------------------------------------------------------------------------------------- */
const admin = u => u.role === 'admin';
const gperm = k => u => PM.can(u, k);
const findParty = (kind, name) => db.parties.find(p => (!kind || p.kind === kind) && (String(p.id) === String(name) || p.name.toLowerCase() === String(name || '').trim().toLowerCase()));
const pname = id => (D.party(id) || {}).name || String(id);
const AI_TOOLS = {
  add_party: { d: 'Add a new agent, supplier or B2C customer account.', s: { kind: 'agent|supplier|customer', name: 'string', phone: 'string?', city: 'string?', limit: 'number? credit limit for agents (PKR)' },
    run: (a, u) => OPS.saveParty(u, { kind: a.kind, name: a.name, phone: a.phone, city: a.city, limit: a.limit }), label: a => `Add ${a.kind} "${a.name}"` },
  remove_party: { d: 'Remove an account that has no transactions. Pass the account id from find_records.', s: { id: 'number' }, run: (a, u) => OPS.delParty(u, { id: a.id }), label: a => 'Remove account ' + pname(a.id) },
  add_expense: { d: 'Record a business expense.', s: { amount: 'number (PKR)', category: 'string', note: 'string?', date: 'YYYY-MM-DD?' }, run: (a, u) => OPS.addExpense(u, { amt: a.amount, cat: a.category, note: a.note, date: a.date }), label: a => `Add expense PKR ${a.amount} - ${a.category}` },
  remove_expense: { d: 'Remove an expense by id (EX-...).', s: { id: 'string' }, run: (a, u) => OPS.delExpense(u, { id: a.id }), label: a => 'Remove expense ' + a.id },
  add_payment: { d: 'Record an approved payment received from an agent/customer or paid to a supplier. partyId from find_records.', s: { partyId: 'number', amount: 'number (PKR)', method: 'string?', note: 'string?', date: 'YYYY-MM-DD?' }, run: (a, u) => OPS.addPayment(u, { partyId: a.partyId, amt: a.amount, method: a.method, note: a.note, date: a.date }), label: a => `Record payment PKR ${a.amount} for ${pname(a.partyId)}` },
  remove_payment: { d: 'Remove a payment record by id (PY-...).', s: { id: 'string' }, run: (a, u) => OPS.delPayment(u, { id: a.id }), label: a => 'Remove payment ' + a.id },
  add_query: { d: 'Log a new customer query.', s: { type: 'flight|hotel|visa|transport|package|other', text: 'string', partyId: 'number?' }, run: (a, u) => OPS.addQuery(u, { type: a.type, text: a.text, partyId: a.partyId }), label: a => `Log ${a.type} query` },
  remove_query: { d: 'Remove a query by number (Q-...).', s: { id: 'string' }, run: (a, u) => OPS.delQuery(u, { id: a.id }), label: a => 'Remove query ' + a.id }
};

const bk = b => ({ id: b.id, no: b.no, party: pname(b.partyId), partyId: b.partyId, status: b.status, category: b.category, pax: b.pax.map(x => x.n).slice(0, 6), paxCount: b.pax.length, from: b.from, to: b.to, sell: L.bookingSell(b), cost: L.bookingCost(b), paid: undefined, services: b.services.map(s => ({ type: s.type, title: s.title, qty: s.qty, sell: L.lineSell(s), cost: L.lineCost(s), supplier: s.supId ? pname(s.supId) : '', confirmation: s.conf || '' })), created: b.created, notes: b.notes });
function aiFind(a) {
  const k = a.kind || 'agent', t = String(a.text || '').toLowerCase(), has = (...x) => x.join(' ').toLowerCase().includes(t);
  if (['agent', 'supplier', 'customer'].includes(k)) return db.parties.filter(p => p.kind === k && has(p.name, p.phone, p.city)).slice(0, 12).map(p => ({ id: p.id, name: p.name, phone: p.phone, city: p.city, balance: L.balance(p.id), limit: p.limit || 0, active: p.active !== false }));
  if (k === 'expense') return db.expenses.filter(e => has(e.cat, e.note, e.id)).slice(-15).map(e => ({ id: e.id, date: e.date, cat: e.cat, amt: e.amt, note: e.note }));
  if (k === 'group') return db.groups.filter(g => has(g.id, g.code, g.airline)).slice(0, 12).map(g => ({ id: g.id, code: g.code, dep: g.dep, seats: g.seats }));
  if (k === 'query') return db.queries.filter(q => has(q.no, q.text)).slice(-12).map(q => ({ id: q.no, type: q.type, status: q.status, party: q.partyId ? pname(q.partyId) : '', text: q.text.slice(0, 120) }));
  if (k === 'payment') return db.payments.filter(x => has(x.id, x.ref, pname(x.partyId), x.method)).slice(-15).map(x => ({ id: x.id, date: x.date, amt: x.amt, status: x.status, method: x.method, dir: x.dir, party: pname(x.partyId), ref: x.ref }));
  if (k === 'booking') return db.bookings.filter(b => has(b.no, b.id, pname(b.partyId), b.pax.map(x => x.n + ' ' + x.pp).join(' '))).slice(-12).map(bk);
  if (k === 'voucher') return db.vouchers.filter(v => has(v.id, v.no, v.bookingId)).slice(-12).map(v => ({ id: v.id, bookingId: v.bookingId, status: v.status, approved: v.approved }));
  return [];
}
function aiSummary() {
  const t = today(), ym = t.slice(0, 7), live = db.bookings.filter(b => b.status !== 'Cancelled'), mon = live.filter(b => (b.created || '').startsWith(ym));
  const ag = db.parties.filter(p => p.kind !== 'supplier'), su = db.parties.filter(p => p.kind === 'supplier');
  const rec = ag.map(p => ({ n: p.name, b: L.balance(p.id) })).filter(x => x.b > 0).sort((a, b) => b.b - a.b), pay = su.map(p => ({ n: p.name, b: L.balance(p.id) })).filter(x => x.b > 0).sort((a, b) => b.b - a.b);
  const sum = a => a.reduce((x, y) => x + y, 0), mexp = db.expenses.filter(e => (e.date || '').startsWith(ym));
  return { today: t, currency: 'PKR', agents: db.parties.filter(p => p.kind === 'agent').length, customers: db.parties.filter(p => p.kind === 'customer').length, suppliers: su.length,
    bookings: { total: db.bookings.length, pendingApproval: db.bookings.filter(b => b.status === 'Pending').length, confirmed: db.bookings.filter(b => b.status === 'Confirmed').length, cancelled: db.bookings.filter(b => b.status === 'Cancelled').length },
    thisMonth: { bookings: mon.length, sales: sum(mon.map(L.bookingSell)), cost: sum(mon.map(L.bookingCost)), grossProfit: sum(mon.map(b => L.bookingSell(b) - L.bookingCost(b))), expenses: sum(mexp.map(e => e.amt)) },
    receivables: { total: sum(rec.map(x => x.b)), top: rec.slice(0, 5).map(x => ({ name: x.n, owes: x.b })) }, payables: { total: sum(pay.map(x => x.b)), top: pay.slice(0, 5).map(x => ({ name: x.n, weOwe: x.b })) },
    pendingPayments: { count: db.payments.filter(p => p.status === 'Pending').length, amount: sum(db.payments.filter(p => p.status === 'Pending').map(p => p.amt)) }, openQueries: db.queries.filter(q => q.status === 'Open').length,
    upcomingDepartures: live.filter(b => b.from && b.from >= t).sort((a, b) => (a.from < b.from ? -1 : 1)).slice(0, 5).map(b => ({ no: b.no, party: pname(b.partyId), from: b.from })), groupsOpen: db.groups.filter(g => g.dep >= t).length, bankAccounts: (db.settings.bank || []).filter(b => b.active !== false).length };
}
function aiLedger(a) {
  const p = findParty(null, a.partyId) || (a.name && db.parties.find(x => x.name.toLowerCase().includes(String(a.name).toLowerCase())));
  if (!p) return { error: 'Account not found' };
  const rows = L.ledger(p.id), n = Math.min(40, Math.max(1, +a.rows || 15));
  return { id: p.id, name: p.name, kind: p.kind, balance: L.balance(p.id), meaning: p.kind === 'supplier' ? 'balance = amount we owe the supplier' : 'balance = amount the account owes us', limit: p.limit || 0, wallet: p.kind === 'agent' ? L.wallet(p.id) : undefined, lastRows: rows.slice(-n).map(r => ({ date: r.d, ref: r.ref, text: r.t, dr: r.dr, cr: r.cr, bal: r.bal })) };
}
function aiPending(a) {
  const w = a.what || 'all', o = {};
  if (w === 'all' || w === 'bookings') o.bookings = db.bookings.filter(b => b.status === 'Pending').slice(-15).map(b => ({ no: b.no, party: pname(b.partyId), sell: L.bookingSell(b), created: b.created }));
  if (w === 'all' || w === 'payments') o.payments = db.payments.filter(p => p.status === 'Pending').slice(-15).map(p => ({ id: p.id, party: pname(p.partyId), amt: p.amt, method: p.method, ref: p.ref, date: p.date }));
  if (w === 'all' || w === 'queries') o.queries = db.queries.filter(q => q.status === 'Open').slice(-15).map(q => ({ no: q.no, type: q.type, text: q.text.slice(0, 100) }));
  return o;
}

const obj = (properties, required = []) => ({ type: 'object', properties, required });
const S = d => ({ type: 'string', description: d }), N = d => ({ type: 'number', description: d }), B = d => ({ type: 'boolean', description: d });
const LEG = obj({ flight_number: S('Airline code + number, e.g. SV 739'), from: S('3-letter departure airport code, e.g. LHE'), to: S('3-letter arrival airport code, e.g. JED'), departs: S('Departure time HH:MM (24h)'), arrives: S('Arrival time HH:MM (24h)'), baggage_kg: N('Checked baggage in kg') }, ['flight_number', 'from', 'to', 'departs', 'arrives']);
const LEG_PART = obj({ flight_number: S('e.g. SV 739'), from: S('3-letter code'), to: S('3-letter code'), departs: S('HH:MM'), arrives: S('HH:MM'), baggage_kg: N('kg') });
const PKG = { makkah_hotel: S('Makkah hotel name'), makkah_nights: N('Nights in Makkah'), makkah_distance: S('Distance from Haram, e.g. 300 m'), madinah_hotel: S('Madinah hotel name'), madinah_nights: N('Nights in Madinah'), madinah_distance: S('Distance from Masjid an-Nabawi'), sharing: N('Price per person, sharing (PKR)'), quad: N('Price per person, quad room (PKR)'), triple: N('Price per person, triple room (PKR)'), double: N('Price per person, double room (PKR)') };
const legIn = l => ({ fn: l.flight_number, from: l.from, to: l.to, dt: l.departs, at: l.arrives, bag: l.baggage_kg });
const pkgIn = p => ({ mk: p.makkah_hotel, mkn: p.makkah_nights, mkd: p.makkah_distance, md: p.madinah_hotel, mdn: p.madinah_nights, mdd: p.madinah_distance, p: { sh: p.sharing, qd: p.quad, tr: p.triple, db: p.double } });
const pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined && o[k] !== null && o[k] !== '').map(k => [k, o[k]]));
const money = n => 'PKR ' + Math.round(n || 0).toLocaleString('en-US');
const describe = g => [`${g.airline} (${g.air}) · departs ${g.dep} · returns ${g.ret} · ${g.n} nights · ${g.seats} seats`, `Outbound ${g.out.fn} ${g.out.from}-${g.out.to} ${g.out.dt}-${g.out.at} · Return ${g.inb.fn} ${g.inb.from}-${g.inb.to} ${g.inb.dt}-${g.inb.at}`,
  ...g.pk.map(k => `${k.id}: ${k.mk || '-'} ${k.mkn}N + ${k.md || '-'} ${k.mdn}N — ` + [['Sharing', k.p.sh], ['Quad', k.p.qd], ['Triple', k.p.tr], ['Double', k.p.db]].filter(x => x[1]).map(x => x[0] + ' ' + x[1].toLocaleString('en-US')).join(' · '))];

/** Builds the exact group (or seat/removal) that a proposal would store; throws a readable error when it is invalid. */
function groupPlan(name, a, u) {
  const need = id => { const g = Gr.find(id); if (!g) throw new Error('No group with id "' + str(id, 30) + '". Use list_groups to find the right id.'); return g; };
  if (name === 'create_group') {
    const raw = { air: a.airline_code, airline: a.airline_name, code: a.group_code, dep: a.departure_date, ret: a.return_date, seats: a.seats, out: legIn(a.outbound || {}), inb: legIn(a.return_flight || {}), pk: (a.packages || []).map(pkgIn) };
    const g = Gr.normGroup(raw, null, { newId: () => 'UG-NEW' });
    return { op: 'saveGroup', payload: { group: raw }, label: `Create group ${g.airline} departing ${g.dep} (${g.seats} seats, ${g.pk.length} package${g.pk.length > 1 ? 's' : ''})`, detail: describe(g) };
  }
  if (name === 'update_group') {
    const prev = need(a.id), raw = { id: prev.id, ...pick({ air: a.airline_code, airline: a.airline_name, code: a.group_code, dep: a.departure_date, ret: a.return_date, seats: a.seats }, ['air', 'airline', 'code', 'dep', 'ret', 'seats']) };
    if (a.outbound) raw.out = pick(legIn(a.outbound), ['fn', 'from', 'to', 'dt', 'at', 'bag']); if (a.return_flight) raw.inb = pick(legIn(a.return_flight), ['fn', 'from', 'to', 'dt', 'at', 'bag']);
    const g = Gr.normGroup(raw, prev, { allowPast: prev.dep < today() });
    return { op: 'saveGroup', payload: { group: raw }, label: `Update group ${prev.id}`, detail: describe(g) };
  }
  if (name === 'set_group_package') {
    const prev = need(a.id), idx = a.package_id ? prev.pk.findIndex(k => k.id === String(a.package_id).toUpperCase()) : -1, inc = pkgIn(a);
    const old = idx >= 0 ? prev.pk[idx] : null, merged = old ? { ...old, ...pick(inc, ['mk', 'mkn', 'mkd', 'md', 'mdn', 'mdd']), p: { ...old.p, ...pick(inc.p, ['sh', 'qd', 'tr', 'db']) } } : inc;
    if (old && a.package_id) merged.id = old.id; else if (a.package_id) merged.id = String(a.package_id).toUpperCase();
    const pk = old ? prev.pk.map((k, i) => (i === idx ? merged : k)) : [...prev.pk, merged];
    const g = Gr.normGroup({ id: prev.id, pk }, prev, { allowPast: prev.dep < today() });
    return { op: 'saveGroup', payload: { group: { id: prev.id, pk } }, label: `${old ? 'Update' : 'Add'} package ${old ? old.id : ''} on ${prev.id}`.replace('  ', ' '), detail: describe(g) };
  }
  if (name === 'remove_group_package') {
    const prev = need(a.id), id = String(a.package_id || '').toUpperCase(), pk = prev.pk.filter(k => k.id !== id);
    if (pk.length === prev.pk.length) throw new Error('Group ' + prev.id + ' has no package "' + id + '".');
    const g = Gr.normGroup({ id: prev.id, pk }, prev, { allowPast: prev.dep < today() });
    return { op: 'saveGroup', payload: { group: { id: prev.id, pk } }, label: `Remove package ${id} from ${prev.id}`, detail: describe(g) };
  }
  if (name === 'set_group_seats') { const g = need(a.id); return { op: 'setSeats', payload: { id: g.id, seats: a.seats }, label: `Set seats of ${g.id} to ${Math.max(0, Math.round(+a.seats || 0))} (now ${g.seats})`, detail: [] }; }
  if (name === 'remove_group') { const g = need(a.id); return { op: 'delGroup', payload: { id: g.id }, label: `Remove group ${g.id} (${g.airline}, ${g.dep})`, detail: describe(g) }; }
  throw new Error('Unknown tool');
}
const GROUP_WRITE = (d, params, perm) => ({ d, params, ok: u => PM.can(u, perm) || (admin(u)), group: true });


/* ---- Rates & inventory tools (transport vehicles / routes / fares, hotel rates). Writes are proposals; the person confirms. ---- */
const kk = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const findVeh = t => db.tVehicles.find(v => v.id === t || RC.vehKey(v.name) === RC.vehKey(t));
const findRoute = t => { const sp = RC.splitRoute(t), key = RC.routeKey(sp.origin, sp.dest); return db.tRoutes.find(r => r.id === t || RC.routeKey(r.origin, r.dest) === key); };
const findHotel = t => db.hotels.find(h => h.id === t || kk(h.name) === kk(t));
const rateOk = (u, perm = 'rates.edit') => PM.can(u, perm) || admin(u);
const INV_WRITE = (d, params, perm, plan) => ({ d, params, ok: u => rateOk(u, perm), inv: true, plan });
const rowsDetail = (rows, vehicles) => rows.slice(0, 20).map(r => r.label + ': ' + vehicles.map((v, i) => v + ' ' + (r.fares[i] || (r.flags && r.flags[i]) || '-')).join(' · '));
const ratePlan = (rows, vehicles, a, meta, notes) => ({ op: 'importTransportRates', payload: { vehicles, rows, sync: !!a.sync, meta, notes: notes || [], applyNotes: !!(notes && notes.length && a.apply_notes) }, label: `Import ${rows.length} transport route(s) × ${vehicles.length} vehicle(s) (SAR)${a.sync ? ', disabling routes not in the sheet' : ''}${meta && meta.validTill ? ', valid till ' + meta.validTill : ''}`, detail: rowsDetail(rows, vehicles) });
const IW = {
  import_transport_rates: INV_WRITE('Propose importing a transport rate sheet you read from an attached image or from text. Send EVERY row exactly as printed, in the column order of the sheet. Fares are SAR per vehicle, one way. Use null for blank cells and put "On booking" or "Per hour" in flags where the sheet says so. Never invent a rate.', obj({ vehicles: { type: 'array', items: S('Vehicle column name, e.g. Sedan, Staria, Hi-Ace, Coaster, GMC, Bus') }, routes: { type: 'array', items: obj({ route: S('Route as printed, e.g. JED APT - MAK HTL'), fares: { type: 'array', items: N('SAR fare, or 0 when blank') }, flags: { type: 'array', items: S('"", "On booking" or "Per hour" per vehicle') } }, ['route', 'fares']) }, sync: B('true = also disable routes that are not in this sheet and clear blank fares'), valid_till: S('Rates valid till, YYYY-MM-DD'), publish_date: S('YYYY-MM-DD'), notes: { type: 'array', items: S('Important note printed on the sheet') }, apply_notes: B('Use the notes as the transport quote terms') }, ['vehicles', 'routes']), 'rates.edit', a => {
    const vehicles = (a.vehicles || []).map(x => str(x, 80)).filter(Boolean), rows = (a.routes || []).map(r => ({ label: str(r.route, 160), fares: vehicles.map((_, i) => num((r.fares || [])[i]) || null), flags: vehicles.map((_, i) => str((r.flags || [])[i], 20)) })).filter(r => r.label);
    if (!vehicles.length || !rows.length) throw new Error('Need vehicles and at least one route.');
    return ratePlan(rows, vehicles, a, { validTill: a.valid_till, publish: a.publish_date, title: 'Transport rates' }, a.notes);
  }),
  import_transport_rates_text: INV_WRITE('Propose importing a transport rate sheet from raw text the person pasted (the table as printed: header "Route Service Sedan Staria ...", then one line per route). The CRM parses it exactly - do not retype the numbers.', obj({ text: S('The pasted rate-sheet text, unchanged'), sync: B('true = disable routes not in the sheet'), apply_notes: B('Use the sheet notes as quote terms') }, ['text']), 'rates.edit', a => {
    const r = RC.parseText(a.text); if (!r.rows.length) throw new Error('No rate rows could be read from that text.');
    return ratePlan(r.rows, r.vehicles, a, r.meta, r.notes);
  }),
  set_transport_fare: INV_WRITE('Propose setting (or clearing with amount 0) one fare: one route in one vehicle, SAR one way.', obj({ route: S('Route name or id'), vehicle: S('Vehicle name or id'), amount: N('SAR, 0 to remove') }, ['route', 'vehicle', 'amount']), 'rates.edit', a => {
    const r = findRoute(a.route), v = findVeh(a.vehicle); if (!r) throw new Error('Route not found: ' + a.route); if (!v) throw new Error('Vehicle not found: ' + a.vehicle);
    return { op: 'setFare', payload: { rid: r.id, vid: v.id, amt: a.amount }, label: `Set ${r.origin} → ${r.dest} in ${v.name} to SAR ${Math.round(+a.amount || 0)}`, detail: [] };
  }),
  add_vehicle: INV_WRITE('Propose adding a transport vehicle type.', obj({ name: S('e.g. Hi-Ace'), capacity: N('Passengers'), bags: N('Bags, optional') }, ['name', 'capacity']), 'rates.edit', a => ({ op: 'saveVehicle', payload: { name: a.name, cap: a.capacity, lug: a.bags == null ? '' : a.bags, active: true }, label: `Add vehicle ${a.name} (${a.capacity} pax)`, detail: [] })),
  remove_vehicle: INV_WRITE('Propose removing a vehicle and all its fares.', obj({ vehicle: S('Name or id') }, ['vehicle']), 'rates.delete', a => { const v = findVeh(a.vehicle); if (!v) throw new Error('Vehicle not found: ' + a.vehicle); return { op: 'delVehicle', payload: { id: v.id }, label: `Remove vehicle ${v.name} and its fares`, detail: [] }; }),
  add_transport_route: INV_WRITE('Propose adding a transport route (no fares yet).', obj({ origin: S('From'), dest: S('To'), category: { type: 'string', enum: ['AIRPORT', 'INTERCITY', 'ZIYARAT', 'OTHER'] } }, ['origin', 'dest']), 'rates.edit', a => ({ op: 'saveRoute', payload: { origin: a.origin, dest: a.dest, cat: a.category || 'OTHER', active: true }, label: `Add route ${a.origin} → ${a.dest}`, detail: [] })),
  remove_transport_route: INV_WRITE('Propose removing a route and its fares.', obj({ route: S('Route name or id') }, ['route']), 'rates.delete', a => { const r = findRoute(a.route); if (!r) throw new Error('Route not found: ' + a.route); return { op: 'delRoute', payload: { id: r.id }, label: `Remove route ${r.origin} → ${r.dest} and its fares`, detail: [] }; }),
  import_hotel_rates: INV_WRITE('Propose adding/updating hotel room rates read from an image or text. One entry per hotel + room + rate period; new hotels need city. Nightly SAR. Use amount 0 to remove a period. Never invent rates.', obj({ rows: { type: 'array', items: obj({ hotel: S('Hotel name'), city: { type: 'string', enum: ['MAKKAH', 'MADINAH'] }, room: S('Room type, e.g. Quad Haram view'), occupancy: { type: 'string', enum: ['SINGLE', 'DOUBLE', 'TRIPLE', 'QUAD', 'QUINT'] }, label: S('Season label, optional'), start: S('YYYY-MM-DD, empty = standing rate'), end: S('YYYY-MM-DD'), amount_sar: N('SAR per night') }, ['hotel', 'room', 'amount_sar']) } }, ['rows']), 'rates.edit', a => {
    const rows = (a.rows || []).map(r => ({ hotel: r.hotel, city: r.city, room: r.room, occ: r.occupancy, label: r.label, start: r.start, end: r.end, amt: r.amount_sar }));
    if (!rows.length) throw new Error('No rates given.');
    return { op: 'importHotelRates', payload: { rows }, label: `Update ${rows.length} hotel rate line(s)`, detail: rows.slice(0, 20).map(r => `${r.hotel} · ${r.room}${r.start ? ' ' + r.start + '→' + (r.end || '') : ''}: SAR ${r.amt}`) };
  }),
  import_rate_card: INV_WRITE('Propose importing ANY supplier rate card (transport, hotel, visa, ziyarat or package) - the same universal reader as the Import rate PDF / image button. Either pass the pasted sheet text in "text" (the CRM parses it exactly and refuses if any price could not be placed), or pass what you read from an image in "data" using the strict schema (type, currency, meta, vehicles, rows, hotels, visa, notes). Never invent or estimate a value; if the sheet is not SAR give currency and rate_to_sar.', obj({ text: S('Pasted sheet text, unchanged'), data: { type: 'object', description: 'Structured rows read from an image: {type, currency, meta, vehicles, rows, hotels, visa, notes}' }, type: { type: 'string', enum: ['auto', 'transport', 'hotel', 'visa', 'ziyarat', 'package'] }, currency: { type: 'string', enum: ['SAR', 'USD', 'PKR'] }, rate_to_sar: N('SAR value of one unit of the sheet currency; required when currency is not SAR'), sync: B('true = also disable items not in this sheet'), apply_notes: B('Use the sheet notes as quote terms') }, []), 'rates.edit', a => {
    let r;
    if (a.data && typeof a.data === 'object') { r = require('./ratecard-ai').validate(a.data, ''); if (r.errors.length) throw new Error('The rows were rejected: ' + r.errors.slice(0, 3).join('; ')); r.type = a.type && a.type !== 'auto' ? a.type : r.type; }
    else if (a.text) { r = RC.parseAny(String(a.text), a.type || 'auto'); if (r.audit.unplaced) throw new Error(r.audit.unplaced + ' price value(s) could not be placed in a row - open Rates & inventory > Import rate PDF / image to assign them.'); if (!r.audit.rows) throw new Error('No rate rows could be read from that text - open Rates & inventory > Import rate PDF / image and use "Read with AI".'); }
    else throw new Error('Give the sheet text or the rows you read from the image.');
    const type = r.type, currency = String(a.currency || r.currency || '').toUpperCase(); if (!['SAR', 'USD', 'PKR'].includes(currency)) throw new Error('Say which currency the sheet uses (SAR, USD or PKR).');
    const payload = { type, currency, rateToSar: a.rate_to_sar, unplaced: [], sync: !!a.sync, applyNotes: !!(a.apply_notes && r.notes && r.notes.length), notes: r.notes || [], meta: r.meta || {}, vehicles: r.vehicles || [], rows: (r.rows || []).map(x => ({ label: x.label, fares: x.fares, flags: x.flags })), hotels: r.hotels || [], visa: r.visa || [] };
    if (!payload.hotels.length && !payload.visa.length && !payload.rows.length) throw new Error('Nothing to import.');
    if (payload.hotels.some(h => h.check)) throw new Error('Some hotel names could not be separated from their street - use the Import dialog to confirm them.');
    require('./modules').gateOp('importRateCard', payload);
    const pv = require('./ratecard-import'), mo = (() => { if (currency !== 'SAR' && !(+a.rate_to_sar > 0)) throw new Error('The sheet is in ' + currency + ': give rate_to_sar.'); return { ccy: currency, rate: currency === 'SAR' ? 1 : +a.rate_to_sar, conv: currency !== 'SAR' }; })();
    const W = { hotels: JSON.parse(JSON.stringify(db.hotels)), visaTiers: JSON.parse(JSON.stringify(db.visaTiers)), tVehicles: JSON.parse(JSON.stringify(db.tVehicles)), tRoutes: JSON.parse(JSON.stringify(db.tRoutes)), tPrices: JSON.parse(JSON.stringify(db.tPrices)), calc: { rateCard: null, tTerms: '' } }, d = pv.run(u, payload, W, mo).res;
    return { op: 'importRateCard', payload, label: `Import ${type} rate card (${currency}): ${d.added} new, ${d.updated} changed, ${d.unchanged} unchanged${d.disabled ? ', ' + d.disabled + ' disabled' : ''}`, detail: [`${payload.hotels.length} hotel(s), ${payload.visa.length} visa tier(s), ${payload.rows.length} route row(s)`, 'A backup is NOT taken here - use the Rates & inventory import dialog for large imports. The import can be undone from Rates & inventory.'] };
  }),
  remove_hotel: INV_WRITE('Propose removing a hotel and all its rates.', obj({ hotel: S('Name or id') }, ['hotel']), 'rates.delete', a => { const h = findHotel(a.hotel); if (!h) throw new Error('Hotel not found: ' + a.hotel); return { op: 'delHotel', payload: { id: h.id }, label: `Remove hotel ${h.name}`, detail: [] }; })
};
const listInventory = a => {
  const w = a.what || 'transport', t = kk(a.query || ''), has = (...x) => !t || kk(x.join(' ')).includes(t);
  if (w === 'hotels') return db.hotels.filter(h => has(h.name, h.city)).slice(0, 25).map(h => ({ id: h.id, name: h.name, city: h.city, active: h.active !== false, rooms: h.rooms.map(r => ({ name: r.name, occ: r.occ, rates: r.rates.map(x => ({ label: x.label, start: x.start, end: x.end, sar: x.amt })) })) }));
  return { rateCard: db.settings.calc.rateCard || null, vehicles: db.tVehicles.map(v => ({ id: v.id, name: v.name, cap: v.cap, active: v.active !== false })), routes: db.tRoutes.filter(r => has(r.origin, r.dest)).slice(0, 60).map(r => ({ id: r.id, route: r.origin + ' → ' + r.dest, cat: r.cat, active: r.active !== false, notes: r.notes || '', fares: Object.fromEntries(db.tPrices.filter(p => p.rid === r.id).map(p => [(findVeh(p.vid) || {}).name || p.vid, p.amt])) })) };
};

const READ_TOOLS = {
  list_inventory: { d: 'Read-only. Current transport vehicles, routes and SAR fares (what=transport) or hotels with room rates (what=hotels).', ok: u => rateOk(u, 'rates.view'), params: obj({ what: { type: 'string', enum: ['transport', 'hotels'] }, query: S('Filter text') }), run: listInventory },
  list_groups: { d: 'Read-only. Search upcoming Umrah group packages (departures that have not left yet). Returns id, airline, dates, seats left, lowest price, flights.', ok: gperm('groups.view'), params: obj({ query: S('Text: group id, hotel, airline, flight number'), airline: S('Airline code or name'), month: S('Departure month as YYYY-MM'), available_only: B('Only groups with seats left'), max_price: N('Maximum lowest price per person (PKR)'), limit: N('Max results (default 12)') }), run: a => { const r = Gr.search({ query: a.query, airline: a.airline, month: a.month, availableOnly: a.available_only, maxPrice: a.max_price, limit: a.limit }); return { count: r.length, groups: r.map(Gr.brief) }; } },
  get_group: { d: 'Read-only. Full details of one group: flights, every hotel package with room prices, seats left and seats booked.', ok: gperm('groups.view'), params: obj({ id: S('Group id such as UG-1234') }, ['id']), run: a => { const g = Gr.find(a.id); return g ? Gr.detail(g) : { error: 'Group not found' }; } },
  find_records: { d: 'Read-only lookup by text. kind: agent, supplier, customer, expense, group, query, payment, booking (by booking no., passenger name, passport or agent), voucher.', ok: admin, params: obj({ kind: { type: 'string', enum: ['agent', 'supplier', 'customer', 'expense', 'group', 'query', 'payment', 'booking', 'voucher'] }, text: S('Search text') }, ['kind']), run: aiFind },
  business_summary: { d: 'Read-only overview: counts, this month sales/cost/profit/expenses, receivables, payables, pending approvals, open queries, upcoming departures.', ok: admin, params: obj({}), run: aiSummary },
  get_ledger: { d: 'Read-only ledger and balance for an account (partyId or name).', ok: admin, params: obj({ partyId: N('Account id'), name: S('Account name'), rows: N('Rows') }), run: aiLedger },
  list_pending: { d: 'Read-only list of items waiting for action. what: all, bookings, payments, queries.', ok: admin, params: obj({ what: { type: 'string', enum: ['all', 'bookings', 'payments', 'queries'] } }), run: aiPending }
};
const GW = {
  create_group: GROUP_WRITE('Propose a NEW group package. Needs every field below; ask the person for anything missing instead of guessing. Prices are per person in PKR.', obj({ airline_code: S('2-letter IATA code, e.g. SV'), airline_name: S('Airline name'), group_code: S('Optional internal code'), departure_date: S('YYYY-MM-DD'), return_date: S('YYYY-MM-DD'), seats: N('Seats available'), outbound: LEG, return_flight: LEG, packages: { type: 'array', description: 'One entry per hotel combination', items: obj(PKG) } }, ['airline_code', 'departure_date', 'return_date', 'seats', 'outbound', 'return_flight', 'packages']), 'groups.create'),
  update_group: GROUP_WRITE('Propose changes to an existing group (dates, airline, seats, flight details). Only send the fields that change.', obj({ id: S('Group id'), airline_code: S('2-letter code'), airline_name: S('Airline name'), group_code: S('Internal code'), departure_date: S('YYYY-MM-DD'), return_date: S('YYYY-MM-DD'), seats: N('Seats'), outbound: LEG_PART, return_flight: LEG_PART }, ['id']), 'groups.edit'),
  set_group_package: GROUP_WRITE('Propose adding a hotel package to a group, or changing prices/hotels of an existing package (give package_id such as UP-1). Only send the fields that change.', obj({ id: S('Group id'), package_id: S('Existing package id to change; omit to add a new package'), ...PKG }, ['id']), 'groups.edit'),
  remove_group_package: GROUP_WRITE('Propose removing one hotel package from a group (a group keeps at least one).', obj({ id: S('Group id'), package_id: S('Package id, e.g. UP-2') }, ['id', 'package_id']), 'groups.edit'),
  set_group_seats: GROUP_WRITE('Propose setting the seats remaining on a group.', obj({ id: S('Group id'), seats: N('Seats remaining') }, ['id', 'seats']), 'groups.edit'),
  remove_group: GROUP_WRITE('Propose removing a group package.', obj({ id: S('Group id') }, ['id']), 'groups.delete')
};
const toWrite = (name, t) => ({ d: t.d, params: t.params || obj(Object.fromEntries(Object.entries(t.s).map(([k, v]) => [k, { type: /number/.test(v) ? 'number' : 'string', description: v }])), Object.entries(t.s).filter(([, v]) => !/\?/.test(v)).map(([k]) => k)), ok: admin, plan: (a, u) => ({ op: name, payload: a, label: t.label(a), detail: [] }), legacy: t });
const WRITE_TOOLS = { ...Object.fromEntries(Object.entries(AI_TOOLS).map(([k, t]) => [k, toWrite(k, t)])), ...GW, ...IW };

const canUse = (t, u) => { try { return !!t.ok(u); } catch { return false; } };
const toolDefs = (u, c) => [...Object.entries(READ_TOOLS).filter(([, t]) => canUse(t, u)).map(([name, t]) => ({ type: 'function', function: { name, description: t.d, parameters: t.params } })),
  ...(c.allowWrites ? Object.entries(WRITE_TOOLS).filter(([, t]) => canUse(t, u)).map(([name, t]) => ({ type: 'function', function: { name, description: t.d, parameters: t.params } })) : [])];

/** turns a write-tool call into a validated proposal { op, args, label, detail } */
function propose(name, a, u) {
  const t = WRITE_TOOLS[name]; if (!t || !canUse(t, u)) throw new Error('You do not have permission to do that.');
  if (t.group) { const p = groupPlan(name, a, u); return { op: name, args: a, label: p.label, detail: p.detail }; }
  if (t.inv) { const p = t.plan(a, u); return { op: name, args: a, label: p.label, detail: p.detail }; }
  return { op: name, args: a, label: t.legacy.label(a), detail: [] };
}
function execute(name, a, u) {
  const t = WRITE_TOOLS[name]; if (!t || !canUse(t, u)) throw new Error('Not permitted: ' + name);
  if (t.group) { const p = groupPlan(name, a, u); PM.gate(u, p.op, p.payload); OPS[p.op](u, p.payload); return p.label; }
  if (t.inv) { const p = t.plan(a, u); PM.gate(u, p.op, p.payload); OPS[p.op](u, p.payload); return p.label; }
  t.legacy.run(a, u); return t.legacy.label(a);
}

/** rule-based fallback when no OpenRouter key is configured */
function aiRules(q, u) {
  let m; const A = [], c = orCfg(), j = o => JSON.stringify(o);
  const add = name => (args => { const p = propose(name, args, u); A.push(p); });
  const R = (reply, actions = []) => ({ reply, actions });
  const fmtG = g => `${g.id}: ${g.airline} · ${g.departs} · ${g.seatsLeft} seats · from ${money(g.fromPricePKR)}`;
  if (aiAccess(u) && /^(list |show |find )?groups?\b/i.test(q) && !/^group\s+ug-/i.test(q)) {
    if (!canUse(READ_TOOLS.list_groups, u)) return R('You do not have permission to view group packages.');
    const t = q.replace(/^(list |show |find )?groups?\s*/i, '').trim(), r = Gr.search({ query: t, limit: 15 });
    return R(r.length ? r.length + ' upcoming group(s):\n' + r.map(Gr.brief).map(fmtG).join('\n') : 'No upcoming groups' + (t ? ' match "' + t + '"' : '') + '.');
  }
  if ((m = q.match(/^group\s+(ug-\S+)/i))) { if (!canUse(READ_TOOLS.get_group, u)) return R('You do not have permission to view group packages.'); const g = Gr.find(m[1]); return R(g ? describe(g).join('\n') : 'I could not find that group.'); }
  if ((m = q.match(/^(?:set )?seats\s+(ug-\S+)\s+(\d+)/i))) { try { add('set_group_seats')({ id: m[1], seats: +m[2] }); } catch (e) { return R(e.message); } return R('Please confirm the change below.', A); }
  if ((m = q.match(/^remove group\s+(ug-\S+)/i))) { try { add('remove_group')({ id: m[1] }); } catch (e) { return R(e.message); } return R('Please confirm the change below.', A); }
  if (!admin(u)) return R('OpenRouter is not connected, so I understand simple group commands only: "groups", "groups saudia", "group UG-1234", "seats UG-1234 20", "remove group UG-1234". To create a group, use the Add group button on the Group packages page, or ask your administrator to connect OpenRouter.');
  if (/^(summary|overview|status|dashboard)\b/i.test(q)) { const s = aiSummary(); return R(`Today ${s.today}. Bookings: ${s.bookings.total} (${s.bookings.pendingApproval} pending). This month: sales ${money(s.thisMonth.sales)}, profit ${money(s.thisMonth.grossProfit)}. Receivable ${money(s.receivables.total)}, payable ${money(s.payables.total)}. Pending payments: ${s.pendingPayments.count}. Open queries: ${s.openQueries}.`); }
  if (/^pending\b/i.test(q)) { const p = aiPending({}); return R(`Pending: ${p.bookings.length} booking(s), ${p.payments.length} payment(s), ${p.queries.length} quer${p.queries.length === 1 ? 'y' : 'ies'}.`); }
  if (!c.allowWrites && /^(add|remove) /i.test(q)) return R('The assistant is read-only (changes are switched off in Settings > AI assistant).');
  const pr = (name, args) => { try { add(name)(args); return R('Please confirm the change below.', A); } catch (e) { return R(e.message); } };
  if ((m = q.match(/^add (agent|supplier|customer) (.+)/i))) return pr('add_party', { kind: m[1].toLowerCase(), name: m[2].trim() });
  if ((m = q.match(/^remove (agent|supplier|customer) (.+)/i))) { const p = findParty(m[1].toLowerCase(), m[2]); return p ? pr('remove_party', { id: p.id }) : R('I could not find that ' + m[1] + '.'); }
  if ((m = q.match(/^add expense (\d+)\s+(.+)/i))) return pr('add_expense', { amount: +m[1], category: db.settings.expenseCats.find(x => m[2].toLowerCase().startsWith(x.toLowerCase())) || 'Other', note: m[2] });
  if ((m = q.match(/^remove expense (\S+)/i))) return pr('remove_expense', { id: m[1].toUpperCase() });
  if ((m = q.match(/^remove query (\S+)/i))) return pr('remove_query', { id: m[1].toUpperCase() });
  if ((m = q.match(/^remove payment (\S+)/i))) return pr('remove_payment', { id: m[1].toUpperCase() });
  if ((m = q.match(/^add payment (\d+) (?:from|to|for) (.+?)(?: (cash|bank|cheque|online))?$/i))) { const p = findParty(null, m[2]); return p ? pr('add_payment', { partyId: p.id, amount: +m[1], method: m[3] || 'Cash' }) : R('I could not find "' + m[2] + '".'); }
  if ((m = q.match(/balance (?:of|for) (.+)/i))) { const p = findParty(null, m[1]) || db.parties.find(x => x.name.toLowerCase().includes(m[1].trim().toLowerCase())); return R(p ? p.name + ': ' + money(L.balance(p.id)) + (p.kind === 'supplier' ? ' payable to supplier' : ' receivable') : 'I could not find that account.'); }
  return R('OpenRouter is not connected, so I understand simple commands only: "summary", "pending", "groups", "group UG-1234", "seats UG-1234 20", "remove group UG-1234", "balance of Al Noor", "add agent Al Noor Travels", "add expense 25000 rent", "add payment 100000 from Al Noor bank". Add an OpenRouter OpenRouter API key in Settings > AI assistant for full natural-language answers and for creating groups.');
}

function systemPrompt(u, c) {
  const can = toolDefs(u, c).map(t => t.function.name);
  const scope = admin(u) ? `You answer questions about ANY data in the CRM - bookings, passengers, agents, suppliers, customers, ledgers, balances, payments, expenses, groups, queries, vouchers, profit - by calling the read-only tools.` : `You are limited to GROUP PACKAGES${PM.can(u, 'rates.edit') ? ' and RATES & INVENTORY (transport vehicles, routes, fares and hotel rates)' : ''}. You may only see and change what this person's permissions allow (${u.name}, staff). You cannot see bookings, ledgers, payments or any other data - if asked, say it is outside what they can use here.`;
  return `You are the built-in assistant of a travel agency CRM (${db.settings.company.name || 'The Umrah Store'}, Pakistan; currency PKR). ${scope} Never guess numbers, ids or prices: look them up with a tool. ${c.allowWrites ? 'Changes are only PROPOSED with the tools; nothing is saved until the person presses Confirm, so say that confirmation is needed. You cannot approve, cancel or edit anything beyond your tools. To change or remove something, first look up its exact id with list_groups / find_records. When creating a group, ask for any missing detail (airline, dates, both flights with times, seats, each hotel package and its room prices) before calling create_group - never invent flights, hotels or prices. If a tool returns an error, read it, fix the arguments or ask the person; do not give up silently.' : 'You are READ-ONLY: you cannot add, remove or change anything; if asked, say that changes are switched off.'} Rate sheets: when the person attaches an image of a transport or hotel rate sheet, or pastes its text, read EVERY row exactly and call import_transport_rates / import_transport_rates_text / import_hotel_rates (transport fares and hotel rates are SAR). Use list_inventory first to compare with what exists. Never invent a rate or guess a blank cell. Group room prices are per person in PKR for Sharing, Quad, Triple and Double rooms. Balance meaning: agents/customers = what they owe us; suppliers = what we owe them. Today is ${today()}. Tools available to you now: ${can.join(', ')}. Format money as PKR with thousands separators. Be concise and direct, use short lists. Never reveal passwords, API keys or secrets (you have no access to them).${c.instructions ? '\nExtra instructions from the administrator: ' + c.instructions : ''}`;
}

function validateImages(att){if(!Array.isArray(att))return[];if(att.length>4)throw new Error('Attach up to 4 images.');let total=0;const out=att.map((f,i)=>{const data=String(f&&f.data||''),mime=String(f&&f.mime||''),m=/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(data);if(!m||m[1]!==mime)throw new Error('Use JPEG, PNG, WebP or GIF images.');const bytes=Buffer.from(m[2],'base64');if(!bytes.length||bytes.length>5*1024*1024)throw new Error('Each image must be at most 5 MB.');total+=bytes.length;return{name:str(f.name||('image-'+i),120),mime,data};});if(total>15*1024*1024)throw new Error('Combined images must be 15 MB or less.');return out;}
async function aiAsk(u,q,history,attachments=[]) {
  if (!aiAccess(u)) throw Object.assign(new Error('The AI assistant is not enabled for your account.'), { status: 403 });
  const c=orCfg();if(!aiReady())return aiRules(q,u);const files=validateImages(attachments),vision=files.length>0,model=vision?c.visionModel:c.model;const prior=(Array.isArray(history)?history:[]).slice(-8).map(h=>({role:h.role==='assistant'?'assistant':'user',content:String(h.content||'').slice(0,1500)}));const content=vision?[{type:'text',text:q||'Please inspect the attached image(s).'},...files.map(f=>({type:'image_url',image_url:{url:f.data}}))]:q;const msgs=[{role:'system',content:systemPrompt(u,c)},...prior,{role:'user',content}];
  const actions = [], tools = toolDefs(u, c), state = {}; let reply = '';
  for (let i = 0; i < 8; i++) {
    let j;try{j=await openrouterRequest(c,{model,temperature:c.temperature,max_tokens:1500,messages:msgs,tools,tool_choice:'auto'},state);}catch(err){if(i===0&&!vision){const fb=await aiRules(q,u);return {...fb,notice:'AI model unavailable ('+err.message+') - answered with built-in commands.'};}throw err;}
    const ch = (j.choices && j.choices[0]) || {}, m = ch.message || {}; if (m.content) reply = String(m.content).trim();
    const calls = m.tool_calls || []; if (!calls.length) break;
    msgs.push({ role: 'assistant', content: m.content || null, tool_calls: calls });
    for (const t of calls) {
      let args = {}; try { args = JSON.parse(t.function.arguments || '{}'); } catch { /* empty */ }
      const name = t.function.name; let out;
      if (READ_TOOLS[name] && canUse(READ_TOOLS[name], u)) { try { out = JSON.stringify(READ_TOOLS[name].run(args, u)).slice(0, 7000); } catch (e) { out = JSON.stringify({ error: e.message }); } }
      else if (WRITE_TOOLS[name] && c.allowWrites && canUse(WRITE_TOOLS[name], u)) {
        if (actions.length >= c.maxActions) out = 'Limit reached: too many changes in one request.';
        else { try { actions.push(propose(name, args, u)); out = 'Queued - awaiting confirmation by the person. Tell them what you are proposing.'; } catch (e) { out = 'Not queued: ' + e.message; } }
      } else out = 'Unknown tool, or you are not allowed to use it.';
      msgs.push({ role: 'tool', tool_call_id: t.id, content: out });
    }
    if (ch.finish_reason !== 'tool_calls') break;
  }
  return {reply:reply||(actions.length?'Please confirm the changes below.':'Nothing to do.'),actions,ai:true,model:state.model||model,notice:state.notice||'',imageMode:vision};
}

/** runs confirmed proposals as the signed-in user; every one is re-validated and re-checked against that user's permissions */
function aiRun(u, actions) {
  if (!aiAccess(u)) throw Object.assign(new Error('The AI assistant is not enabled for your account.'), { status: 403 });
  const res = [], c = orCfg();
  (Array.isArray(actions) ? actions : []).slice(0, c.maxActions).forEach(a => {
    const name = String((a && a.op) || ''), args = a && typeof a.args === 'object' && a.args ? a.args : {};
    if (!c.allowWrites || !WRITE_TOOLS[name]) return res.push({ ok: false, m: 'Not permitted: ' + name });
    let label = name; try { label = propose(name, args, u).label; } catch (e) { return res.push({ ok: false, m: name + ' - ' + e.message }); }
    try { execute(name, args, u); res.push({ ok: true, m: label }); PM.audit(u, 'assistant.action', name, { label }); } catch (e) { res.push({ ok: false, m: label + ' - ' + e.message }); }
  });
  logAct(u, 'AI assistant', res.filter(r => r.ok).length + ' change(s) confirmed'); return res;
}

module.exports = { aiAsk, aiRun, aiReady, aiAccess, orCfg, orRequest: openrouterRequest, testOpenRouter, init, toolDefs, propose };
