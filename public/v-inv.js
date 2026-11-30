/* Rates & inventory (staff/admin): hotels + room rates, visa tiers, transport vehicles/routes/fares, exchange rate + terms */
'use strict';
const rtab = () => UI.rtab || 'hotels';
let HE = null; // hotel being edited
const stars = n => '★'.repeat(n || 0);
function hotelRowHtml(h) {
  const rates = sum(h.rooms, r => r.rates.length), from = Math.min(...h.rooms.flatMap(r => r.rates.map(x => x.amt)).concat([Infinity]));
  return `<div class="card cp irow hotel-admin-row ${h.active === false ? 'off' : ''}">${h.img ? `<img class="hotel-admin-thumb" src="${esc(h.img)}" alt="${esc(h.name)}" loading="lazy" onerror="this.style.display='none'">` : `<div class="hotel-admin-thumb hotel-admin-placeholder">${ic('hotel', 'lg')}</div>`}<div class="grow"><b>${esc(h.name)}</b> <span class="sub">${stars(h.stars)} ${esc(h.area || '')} ${h.dist ? '· ' + esc(h.dist) : ''}</span><div class="sub">${h.rooms.length} room type(s) · ${rates} rate(s)${isFinite(from) ? ' · from SAR ' + fnum(from) + '/night' : ' · <span class="neg">no rates yet - hidden from calculator</span>'}${h.active === false ? ' · inactive' : ''}</div></div><button class="btn sm" data-act="hEdit" data-a="${h.id}">${ic('edit', 'sm')}Edit</button><button class="btn sm ghost" data-act="hDel" data-a="${h.id}" aria-label="Delete">${ic('trash', 'sm')}</button></div>`;
}
function tabHotels() {
  const I = inv();
  return ['MAKKAH', 'MADINAH'].map(c => `<div class="sec" style="margin-top:18px">${CITY[c]} hotels</div>${I.hotels.filter(h => h.city === c).map(hotelRowHtml).join('') || `<div class="card cp mute">No ${CITY[c]} hotels yet.</div>`}<div style="margin-top:8px"><button class="btn" data-act="hNew" data-a="${c}">${ic('plus', 'sm')}Add ${CITY[c]} hotel</button></div>`).join('');
}
function hEditorBody() {
  const h = HE;
  return `<div class="g3">${fld('Hotel name', `<input value="${esc(h.name)}" data-inp="heF" data-k="name">`)}${fld('City', `<select data-chg="heF" data-k="city">${opts([['MAKKAH', 'Makkah'], ['MADINAH', 'Madinah']], h.city)}</select>`)}${fld('Stars', `<select data-chg="heF" data-k="stars">${opts([0, 1, 2, 3, 4, 5], h.stars)}</select>`)}</div>
  <div class="g3" style="margin-top:10px">${fld('Area', `<input value="${esc(h.area)}" data-inp="heF" data-k="area" placeholder="e.g. Ajyad">`)}${fld('Distance to Haram', `<input value="${esc(h.dist)}" data-inp="heF" data-k="dist" placeholder="e.g. 250 m">`)}<label class="chk" style="align-self:end;height:40px"><input type="checkbox" ${h.active !== false ? 'checked' : ''} data-chg="heF" data-k="active">Active</label></div>
  <div class="hotel-image-editor"><div><b>Hotel photography</b><small>Add a real hotel image by URL or upload a compressed JPG / PNG / WebP. The image is used on live hotel results and in booking selection.</small><input value="${esc(h.img || '')}" data-inp="heF" data-k="img" placeholder="https://... hotel image URL"></div><div class="hotel-image-preview" id="he-img-preview">${h.img ? `<img src="${esc(h.img)}" alt="Hotel preview" onerror="this.replaceWith(document.createTextNode('Image preview unavailable'))">` : `<span>${ic('image', 'lg')}<small>Image preview</small></span>`}</div><label class="btn sm">${ic('upload', 'sm')}Upload photo<input type="file" accept="image/jpeg,image/png,image/webp" class="hide" data-chg="heImg"></label></div>
  <div class="sec" style="margin-top:16px">Room types and nightly rates (SAR)</div>
  ${h.rooms.map((r, i) => `<div class="card cp" style="margin-bottom:10px;background:var(--bg)"><div class="g3" style="align-items:end">${fld('Room name', `<input value="${esc(r.name)}" data-inp="heR" data-i="${i}" data-k="name" placeholder="e.g. Quad Haram view">`)}${fld('Sleeps / charged', `<select data-chg="heR" data-i="${i}" data-k="occ">${opts(Engine.OCC.map(o => [o.v, o.label]), r.occ)}</select>`)}<button class="btn sm ghost" data-act="heRmRoom" data-a="${i}">${ic('trash', 'sm')}Remove room</button></div>
  <table class="t" style="margin-top:8px"><thead><tr><th>Label</th><th>From</th><th>To</th><th>SAR / night</th><th></th></tr></thead><tbody>${r.rates.map((x, j) => `<tr><td><input value="${esc(x.label)}" data-inp="heX" data-i="${i}" data-j="${j}" data-k="label" placeholder="Standard / Ramadan"></td><td><input type="date" value="${esc(x.start)}" data-inp="heX" data-i="${i}" data-j="${j}" data-k="start"></td><td><input type="date" value="${esc(x.end)}" data-inp="heX" data-i="${i}" data-j="${j}" data-k="end"></td><td><input type="number" min="0" value="${x.amt || ''}" data-inp="heX" data-i="${i}" data-j="${j}" data-k="amt"></td><td><button class="btn sm ghost" data-act="heRmRate" data-a="${i}|${j}">${ic('x', 'sm')}</button></td></tr>`).join('')}</tbody></table>
  <div class="row sb" style="margin-top:6px"><button class="btn sm" data-act="heAddRate" data-a="${i}">${ic('plus', 'sm')}Add rate period</button><span class="hint">Leave both dates empty for a standing rate. A dated period overrides it.</span></div></div>`).join('')}
  <button class="btn" data-act="heAddRoom">${ic('plus', 'sm')}Add room type</button>`;
}
const heRedraw = () => { const b = $('#modal .mb'); if (b) { const y = b.scrollTop; b.innerHTML = hEditorBody(); b.scrollTop = y; } };
const heOpen = () => openModal({ title: HE.id ? 'Edit hotel' : 'Add hotel', wide: true, body: hEditorBody(), foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="heSave">Save hotel</button>' });
ACT.hNew = c => { HE = { id: '', city: c, name: '', stars: 4, area: '', dist: '', img: '', active: true, order: 0, rooms: [{ id: '', name: '', occ: 'QUAD', rates: [{ id: '', label: '', start: '', end: '', amt: 0 }] }] }; heOpen(); };
ACT.hEdit = id => { HE = JSON.parse(JSON.stringify(inv().hotels.find(h => h.id === id))); heOpen(); };
ACT.hDel = async id => { if (await confirmBox('Delete hotel', 'Delete this hotel and all its rates?', 'Delete', true)) doRpc(null, 'delHotel', { id }, 'Hotel deleted'); };
INP.heF = (v, t) => { HE[t.dataset.k] = v; if (t.dataset.k === 'img') { const p = $('#he-img-preview'); if (p) p.innerHTML = v ? `<img src="${esc(v)}" alt="Hotel preview" onerror="this.replaceWith(document.createTextNode('Image preview unavailable'))">` : '<span>Image preview</span>'; } };
CHG.heF = (v, t) => { HE[t.dataset.k] = t.dataset.k === 'stars' ? +v : v; };
CHG.heImg = async (v, t) => {
  const f = t.files && t.files[0]; if (!f || !HE) return;
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { t.value = ''; return toast('Choose a JPG, PNG or WebP hotel image.', true); }
  try {
    let data = await readFile(f);
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(f), scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)), canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bmp.width * scale)); canvas.height = Math.max(1, Math.round(bmp.height * scale));
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height); bmp.close && bmp.close();
      data = canvas.toDataURL('image/jpeg', .78);
    }
    if (data.length > 390000) throw new Error('Image is still too large after compression. Use a smaller image or paste a hosted image URL.');
    HE.img = data; const p = $('#he-img-preview'); if (p) p.innerHTML = `<img src="${data}" alt="Hotel preview">`; toast('Hotel photo added. Save the hotel to keep it.');
  } catch (e) { toast(e.message || 'Could not process image.', true); } finally { t.value = ''; }
};
INP.heR = (v, t) => { HE.rooms[t.dataset.i][t.dataset.k] = v; }; CHG.heR = (v, t) => { HE.rooms[t.dataset.i][t.dataset.k] = v; };
INP.heX = (v, t) => { HE.rooms[t.dataset.i].rates[t.dataset.j][t.dataset.k] = t.dataset.k === 'amt' ? +v || 0 : v; };
ACT.heAddRoom = () => { HE.rooms.push({ id: '', name: '', occ: 'QUAD', rates: [{ id: '', label: '', start: '', end: '', amt: 0 }] }); heRedraw(); };
ACT.heRmRoom = i => { HE.rooms.splice(+i, 1); heRedraw(); };
ACT.heAddRate = i => { HE.rooms[+i].rates.push({ id: '', label: '', start: '', end: '', amt: 0 }); heRedraw(); };
ACT.heRmRate = a => { const [i, j] = a.split('|'); HE.rooms[+i].rates.splice(+j, 1); heRedraw(); };
ACT.heSave = async (a, b) => { await doRpc(b, 'saveHotel', HE, 'Hotel saved', closeModal); };

/* ---- visa ---- */
let VT = null;
function tabVisa() {
  VT = VT || JSON.parse(JSON.stringify(inv().visaTiers));
  return `<div class="card cp"><div class="sec">Visa price per traveller (SAR) by group size</div><div class="hint" style="margin-bottom:10px">One row per visa type and group-size band. Leave "max" empty for "and above". Prices drop as groups grow.</div><div style="overflow:auto"><table class="t"><thead><tr><th>Visa type</th><th>Min pax</th><th>Max pax</th><th>SAR / person</th><th>Note</th><th>Active</th><th></th></tr></thead><tbody>${VT.map((t, i) => `<tr><td><input value="${esc(t.type)}" data-inp="vtF" data-i="${i}" data-k="type" placeholder="e.g. Umrah visa + insurance"></td><td><input type="number" min="1" value="${t.min}" data-inp="vtF" data-i="${i}" data-k="min"></td><td><input type="number" min="1" value="${t.max == null ? '' : t.max}" data-inp="vtF" data-i="${i}" data-k="max"></td><td><input type="number" min="0" value="${t.amt || ''}" data-inp="vtF" data-i="${i}" data-k="amt"></td><td><input value="${esc(t.label || '')}" data-inp="vtF" data-i="${i}" data-k="label"></td><td><input type="checkbox" ${t.active !== false ? 'checked' : ''} data-chg="vtA" data-i="${i}"></td><td><button class="btn sm ghost" data-act="vtDel" data-a="${i}">${ic('x', 'sm')}</button></td></tr>`).join('') || '<tr><td colspan="7" class="mute">No visa tiers yet.</td></tr>'}</tbody></table></div><div class="row" style="margin-top:12px"><button class="btn" data-act="vtAdd">${ic('plus', 'sm')}Add tier</button><span class="sp"></span><button class="btn pri" data-act="vtSave">Save visa pricing</button></div></div>`;
}
INP.vtF = (v, t) => { const r = VT[t.dataset.i], k = t.dataset.k; r[k] = ['min', 'amt'].includes(k) ? +v || 0 : k === 'max' ? (v === '' ? null : +v) : v; };
CHG.vtA = (v, t) => { VT[t.dataset.i].active = v; };
ACT.vtAdd = () => { VT.push({ id: '', type: (VT[VT.length - 1] || {}).type || '', min: 1, max: null, amt: 0, label: '', active: true }); renderView(); };
ACT.vtDel = i => { VT.splice(+i, 1); renderView(); };
ACT.vtSave = async (a, b) => { await doRpc(b, 'saveVisaTiers', { tiers: VT }, 'Visa pricing saved'); VT = null; renderView(); };

/* ---- transport ---- */
let TE = null;
function tabTransport() {
  const I = inv();
  const rc = I.calc.rateCard, exp = rc && rc.validTill && rc.validTill < todayISO();
  return `<div class="card cp rc-bar"><div class="row sb" style="flex-wrap:wrap;gap:10px"><div><b>Rate card auto-reader</b><div class="sub">${rc ? esc(rc.title || 'Transport rates') + (rc.supplier ? ' · ' + esc(rc.supplier) : '') + (rc.validTill ? ' · valid till ' + fdate(rc.validTill) : '') + ' · imported ' + fdate(rc.importedAt) + (exp ? ' · <span class="neg">EXPIRED - import the new card</span>' : '') : 'Upload the supplier\'s transport price-list PDF and the vehicles, routes and fares fill themselves in.'}</div></div><button class="btn pri" data-act="rcOpen">${ic('upload', 'sm')}Import rate PDF</button></div></div>
  <div class="row sb" style="margin-top:18px"><div class="sec" style="margin:0">Vehicles</div><button class="btn sm" data-act="vhEdit" data-a="">${ic('plus', 'sm')}Add vehicle</button></div>${I.tVehicles.map(v => `<div class="card cp irow ${v.active === false ? 'off' : ''}" style="margin-top:8px"><div class="grow"><b>${esc(v.name)}</b> <span class="sub">${v.cap} pax${v.lug ? ' · ' + v.lug + ' bags' : ''}${v.thr != null ? ' · +SAR ' + v.chg + ' per pax above ' + v.thr : ''}</span><div class="sub">${esc(v.desc || '')}</div></div><button class="btn sm" data-act="vhEdit" data-a="${v.id}">${ic('edit', 'sm')}Edit</button><button class="btn sm ghost" data-act="vhDel" data-a="${v.id}">${ic('trash', 'sm')}</button></div>`).join('') || '<div class="card cp mute" style="margin-top:8px">No vehicles yet.</div>'}
  <div class="row sb" style="margin-top:22px"><div class="sec" style="margin:0">Routes</div><button class="btn sm" data-act="rtEdit" data-a="">${ic('plus', 'sm')}Add route</button></div>${I.tRoutes.map(r => `<div class="card cp irow ${r.active === false ? 'off' : ''}" style="margin-top:8px"><div class="grow"><b>${esc(r.origin)} → ${esc(r.dest)}</b> <span class="sub">${esc(TCATS[r.cat] || r.cat)}${r.dur ? ' · ' + esc(r.dur) : ''}${r.km ? ' · ' + r.km + ' km' : ''}</span></div><button class="btn sm" data-act="rtEdit" data-a="${r.id}">${ic('edit', 'sm')}Edit</button><button class="btn sm ghost" data-act="rtDel" data-a="${r.id}">${ic('trash', 'sm')}</button></div>`).join('') || '<div class="card cp mute" style="margin-top:8px">No routes yet.</div>'}
  ${I.tRoutes.length && I.tVehicles.length ? `<div class="sec" style="margin-top:22px">Fare matrix (SAR per vehicle, one way)</div><div class="card cp" style="overflow:auto"><table class="t"><thead><tr><th>Route</th>${I.tVehicles.map(v => `<th>${esc(v.name)}</th>`).join('')}</tr></thead><tbody>${I.tRoutes.map(r => `<tr><td>${esc(r.origin)} → ${esc(r.dest)}</td>${I.tVehicles.map(v => { const p = I.tPrices.find(x => x.rid === r.id && x.vid === v.id); return `<td><input type="number" min="0" value="${p ? p.amt : ''}" placeholder="-" data-chg="fare" data-r="${r.id}" data-v="${v.id}" style="width:90px"></td>`; }).join('')}</tr>`).join('')}</tbody></table><div class="hint" style="margin-top:8px">Empty = that vehicle is not offered on that route. Saves as you type each cell.</div></div>` : ''}`;
}
CHG.fare = async (v, t) => { try { await rpc('setFare', { rid: t.dataset.r, vid: t.dataset.v, amt: v }); toast('Fare saved'); await load(); } catch (e) { toast(e.message, true); } };
ACT.vhEdit = id => { TE = id ? { ...inv().tVehicles.find(v => v.id === id) } : { id: '', name: '', cap: 4, lug: '', thr: '', chg: '', desc: '', active: true, order: 0, img: '' }; openModal({ title: id ? 'Edit vehicle' : 'Add vehicle', body: `<div class="g2">${fld('Name', `<input id="vh-name" value="${esc(TE.name)}" placeholder="e.g. Hiace Van">`)}${fld('Passengers it carries', `<input id="vh-cap" type="number" min="1" value="${TE.cap}">`)}${fld('Bags (optional)', `<input id="vh-lug" type="number" min="0" value="${TE.lug == null ? '' : TE.lug}">`)}${fld('Sort order', `<input id="vh-ord" type="number" min="0" value="${TE.order || 0}">`)}${fld('Extra-pax threshold', `<input id="vh-thr" type="number" min="0" value="${TE.thr == null ? '' : TE.thr}" placeholder="e.g. 4">`)}${fld('SAR per pax above threshold', `<input id="vh-chg" type="number" min="0" value="${TE.chg == null ? '' : TE.chg}" placeholder="e.g. 15">`)}</div><div style="margin-top:10px">${fld('Description', `<input id="vh-desc" value="${esc(TE.desc || '')}">`)}</div><div style="margin-top:10px">${fld('Photo (optional, small image)', `<input id="vh-img" type="file" accept="image/png,image/jpeg,image/webp">`)}</div><label class="chk" style="margin-top:10px"><input id="vh-act" type="checkbox" ${TE.active !== false ? 'checked' : ''}>Active</label>`, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="vhSave">Save vehicle</button>' }); };
const shrink = (file, max = 640) => new Promise(res => { const im = new Image(), u = URL.createObjectURL(file); im.onload = () => { const r = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * r); c.height = Math.round(im.height * r); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/webp', 0.78)); }; im.src = u; });
ACT.vhSave = async (a, b) => { const f = $('#vh-img').files[0]; const img = f ? await shrink(f) : TE.img || ''; await doRpc(b, 'saveVehicle', { id: TE.id, name: val('vh-name'), cap: val('vh-cap'), lug: val('vh-lug'), order: val('vh-ord'), thr: val('vh-thr'), chg: val('vh-chg'), desc: val('vh-desc'), active: $('#vh-act').checked, img }, 'Vehicle saved', closeModal); };
ACT.vhDel = async id => { if (await confirmBox('Delete vehicle', 'Delete this vehicle and its fares?', 'Delete', true)) doRpc(null, 'delVehicle', { id }, 'Vehicle deleted'); };
ACT.rtEdit = id => { TE = id ? { ...inv().tRoutes.find(r => r.id === id) } : { id: '', origin: '', dest: '', cat: 'AIRPORT', dur: '', km: '', desc: '', notes: '', active: true, order: 0 }; openModal({ title: id ? 'Edit route' : 'Add route', body: `<div class="g2">${fld('From', `<input id="rt-o" value="${esc(TE.origin)}" placeholder="Jeddah Airport (JED)">`)}${fld('To', `<input id="rt-d" value="${esc(TE.dest)}" placeholder="Makkah hotel">`)}${fld('Category', `<select id="rt-c">${opts(Object.entries(TCATS), TE.cat)}</select>`)}${fld('Duration', `<input id="rt-dur" value="${esc(TE.dur || '')}" placeholder="~ 1h 30m">`)}${fld('Distance (km)', `<input id="rt-km" type="number" min="0" value="${TE.km == null ? '' : TE.km}">`)}${fld('Sort order', `<input id="rt-ord" type="number" min="0" value="${TE.order || 0}">`)}</div><div style="margin-top:10px">${fld('Description', `<input id="rt-desc" value="${esc(TE.desc || '')}">`)}</div><div style="margin-top:10px">${fld('Notes shown to customer', `<input id="rt-n" value="${esc(TE.notes || '')}">`)}</div><label class="chk" style="margin-top:10px"><input id="rt-act" type="checkbox" ${TE.active !== false ? 'checked' : ''}>Active</label>`, foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" data-act="rtSave">Save route</button>' }); };
ACT.rtSave = async (a, b) => { await doRpc(b, 'saveRoute', { id: TE.id, origin: val('rt-o'), dest: val('rt-d'), cat: val('rt-c'), dur: val('rt-dur'), km: val('rt-km'), order: val('rt-ord'), desc: val('rt-desc'), notes: val('rt-n'), active: $('#rt-act').checked }, 'Route saved', closeModal); };
ACT.rtDel = async id => { if (await confirmBox('Delete route', 'Delete this route and its fares?', 'Delete', true)) doRpc(null, 'delRoute', { id }, 'Route deleted'); };

/* ---- exchange + terms ---- */
function tabRates() {
  const c = inv().calc;
  return `<div class="card cp"><div class="sec">Exchange rate & defaults</div><div class="g3">${fld('1 SAR = PKR', `<input id="cs-rate" type="number" step="0.01" min="0" value="${c.pkrPerSar || ''}" placeholder="e.g. 75.5">`)}${fld('Default flight per person (PKR)', `<input id="cs-fl" type="number" min="0" value="${c.flightPkr || ''}">`)}<div class="hint" style="align-self:end">${c.rateUpdated ? 'Rate last changed ' + fdate(c.rateUpdated) : 'Rate not set yet'}</div></div>
  <div class="g2" style="margin-top:12px">${fld('Terms under hotel quotes', `<textarea id="cs-terms" rows="3">${esc(c.terms || '')}</textarea>`)}${fld('Terms under transport quotes', `<textarea id="cs-tt" rows="3">${esc(c.tTerms || '')}</textarea>`)}</div>
  <div class="sec" style="margin-top:16px">Public website</div><label class="chk"><input id="cs-leads" type="checkbox" ${c.publicLeads ? 'checked' : ''}>Accept enquiries from the public pages (they arrive in Queries)</label><label class="chk" style="margin-top:8px"><input id="cs-pp" type="checkbox" ${c.publicPrices ? 'checked' : ''}>Show group package prices on the public Group packages page</label>
  <div class="hint" style="margin-top:10px">Public pages: <a href="/umrah-group-packages" target="_blank" rel="noopener">Group packages</a> · <a href="/umrah-package-calculator" target="_blank" rel="noopener">Calculator</a> · <a href="/umrah-transport-booking" target="_blank" rel="noopener">Transport</a> · <a href="/sitemap.xml" target="_blank" rel="noopener">sitemap.xml</a></div><div class="row" style="margin-top:14px"><span class="sp"></span><button class="btn pri" data-act="csSave">Save</button></div></div>`;
}
ACT.csSave = (a, b) => doRpc(b, 'saveCalcSettings', { pkrPerSar: val('cs-rate') || 0, flightPkr: val('cs-fl') || 0, terms: val('cs-terms'), tTerms: val('cs-tt'), publicLeads: $('#cs-leads').checked, publicPrices: $('#cs-pp').checked }, 'Saved');
VIEWS.rates = {
  title: 'Rates & inventory', roles: ['admin', 'staff'],
  render() {
    const t = rtab(), I = inv(), tabs = [['hotels', 'Hotels', hotelsCount()], ['visa', 'Visa', I.visaTiers.length], ['transport', 'Transport', I.tRoutes.length], ['rates', 'Exchange & terms', '']];
    return `<div class="ph"><div><h1>Rates & inventory</h1><p>Everything the calculator, the transport engine and the public website price from. Nothing is hard-coded.</p></div></div>
    <div class="tabs" role="tablist">${tabs.map(x => `<button class="tab ${t === x[0] ? 'on' : ''}" data-act="rTab" data-a="${x[0]}">${x[1]}${x[2] !== '' ? ` <i>${x[2]}</i>` : ''}</button>`).join('')}</div>${t === 'hotels' ? tabHotels() : t === 'visa' ? tabVisa() : t === 'transport' ? tabTransport() : tabRates()}`;
  }
};
const hotelsCount = () => inv().hotels.length;
ACT.rTab = t => { UI.rtab = t; VT = null; renderView(); };


/* ---- rate-card PDF auto-reader: PDF -> preview (editable) -> one-click import ---- */
let RCS = null;
const rcLoad = async () => { if (!window.RateCard) await loadScript('/ratecard.js'); if (!window.pdfjsLib) await loadScript('/vendor/pdf.min.js'); };
const rcNewVeh = n => !inv().tVehicles.some(v => RateCard.vehKey(v.name) === RateCard.vehKey(n));
const rcNewRoute = l => { const sp = RateCard.splitRoute(l), k = RateCard.routeKey(sp.origin, sp.dest); return !inv().tRoutes.some(r => RateCard.routeKey(r.origin, r.dest) === k); };
function rcBody() {
  if (!RCS) return `<div class="hint" style="margin-bottom:12px">Choose the supplier's transport rate PDF (like "B2B Transport Rates"). You will see every row before anything is saved. Existing vehicles and routes are matched by name; new ones are created.</div>
  <label class="btn pri">${ic('upload', 'sm')}Choose PDF<input type="file" accept="application/pdf" class="hide" data-chg="rcFile"></label>
  <div class="sec" style="margin-top:18px">Or paste the table text</div><textarea id="rc-paste" rows="6" placeholder="Route Service Sedan Staria Hi-Ace Coaster GMC Bus&#10;JED APT - MAK HTL 220 240 299 490 370 900"></textarea><div style="margin-top:8px"><button class="btn" data-act="rcText">Read text</button></div>`;
  const R = RCS, m = R.meta || {}, newV = R.vehicles.filter(rcNewVeh).length, newR = R.rows.filter(r => rcNewRoute(r.label)).length;
  return `<div class="card cp" style="background:var(--bg)"><b>${esc(m.title || 'Transport rates')}</b> <span class="sub">${m.supplier ? esc(m.supplier) + ' · ' : ''}${m.publish ? 'published ' + fdate(m.publish) + ' · ' : ''}${m.validTill ? 'valid till ' + fdate(m.validTill) : 'no validity date found'} · SAR</span><div class="sub">${R.rows.length} route(s) · ${R.vehicles.length} vehicle(s) · ${newV} new vehicle(s) · ${newR} new route(s)</div></div>
  ${R.warnings.length ? `<div class="warnbox" style="margin-top:10px"><ul>${R.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}${m.validTill && m.validTill < todayISO() ? '<div class="warnbox" style="margin-top:10px"><ul><li>This rate card has already expired.</li></ul></div>' : ''}
  <div style="overflow:auto;margin-top:12px"><table class="t"><thead><tr><th>Route</th>${R.vehicles.map(v => `<th>${esc(v)}${rcNewVeh(v) ? ' <i>new</i>' : ''}</th>`).join('')}<th></th></tr></thead><tbody>${R.rows.map((r, i) => `<tr><td><input value="${esc(r.label)}" data-inp="rcL" data-i="${i}" style="min-width:230px">${rcNewRoute(r.label) ? ' <i>new</i>' : ''}</td>${R.vehicles.map((v, j) => `<td><input type="number" min="0" value="${r.fares[j] || ''}" placeholder="${esc(r.flags[j] || '-')}" data-inp="rcN" data-i="${i}" data-j="${j}" style="width:84px"></td>`).join('')}<td><button class="btn sm ghost" data-act="rcRm" data-a="${i}">${ic('x', 'sm')}</button></td></tr>`).join('')}</tbody></table></div>
  <div class="hint" style="margin-top:6px">Blank cells marked "On booking" / "Per hour" are saved as a route note and are not bookable online. Fix any cell above before importing.</div>
  <label class="chk" style="margin-top:12px"><input type="checkbox" ${R.sync ? 'checked' : ''} data-chg="rcOpt" data-k="sync">Switch off routes that are not in this rate card</label>
  ${R.notes.length ? `<label class="chk" style="margin-top:8px"><input type="checkbox" ${R.applyNotes ? 'checked' : ''} data-chg="rcOpt" data-k="applyNotes">Use the card's ${R.notes.length} important notes as the transport quote terms</label>` : ''}`;
}
const rcRedraw = () => { const b = $('#modal .mb'); if (b) { const y = b.scrollTop; b.innerHTML = rcBody(); b.scrollTop = y; } const f = $('#modal .mf, #modal .foot'); const ap = $('#rc-apply'); if (ap) ap.disabled = !RCS || !RCS.rows.length; };
ACT.rcOpen = () => { RCS = null; openModal({ title: 'Import transport rate card', wide: true, body: rcBody(), foot: '<button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" id="rc-apply" data-act="rcApply" disabled>Import rates</button>' }); };
const rcSet = r => { RCS = { ...r, sync: false, applyNotes: r.notes.length > 0 }; rcRedraw(); toast(r.rows.length ? 'Read ' + r.rows.length + ' routes - check the table, then import.' : 'No rate rows found in that file.', !r.rows.length); };
CHG.rcFile = async (v, t) => {
  const f = t.files && t.files[0]; if (!f) return;
  try { toast('Reading PDF…'); await rcLoad(); rcSet(await RateCard.parsePdfFile(f)); } catch (e) { toast(e.message || 'Could not read that PDF.', true); } finally { t.value = ''; }
};
ACT.rcText = async () => { try { await rcLoad(); rcSet(RateCard.parseText(($('#rc-paste') || {}).value || '')); } catch (e) { toast(e.message, true); } };
INP.rcL = (v, t) => { RCS.rows[+t.dataset.i].label = v; };
INP.rcN = (v, t) => { RCS.rows[+t.dataset.i].fares[+t.dataset.j] = +v || null; };
CHG.rcOpt = (v, t) => { RCS[t.dataset.k] = !!v; };
ACT.rcRm = i => { RCS.rows.splice(+i, 1); rcRedraw(); };
ACT.rcApply = async (a, b) => {
  if (!RCS || !RCS.rows.length) return;
  await doRpc(b, 'importTransportRates', { vehicles: RCS.vehicles, rows: RCS.rows.map(r => ({ label: r.label, fares: r.fares, flags: r.flags })), sync: RCS.sync, applyNotes: RCS.applyNotes, notes: RCS.notes, meta: RCS.meta }, 'Transport rates imported', () => { RCS = null; closeModal(); });
};
