/* Rates & inventory (staff/admin): hotels + room rates, visa tiers, transport vehicles/routes/fares, exchange rate + terms */
'use strict';
const rtab = () => UI.rtab || 'hotels';
let HE = null; // hotel being edited
const stars = n => '★'.repeat(n || 0);
function hotelRowHtml(h) {
  const rates = sum(h.rooms, r => r.rates.length), from = Math.min(...h.rooms.flatMap(r => r.rates.map(x => x.amt)).concat([Infinity]));
  return `<div class="card cp irow hotel-admin-row ${h.active === false ? 'off' : ''}">${h.img ? `<img class="hotel-admin-thumb" src="${esc(h.img)}" alt="${esc(h.name)}" loading="lazy" onerror="this.style.display='none'">` : `<div class="hotel-admin-thumb hotel-admin-placeholder">${ic('hotel', 'lg')}</div>`}<div class="grow"><b>${esc(h.name)}</b> <span class="sub">${stars(h.stars)} ${esc(h.area || '')} ${h.dist ? '· ' + esc(h.dist) : ''}</span><div class="sub">${h.rooms.length} room type(s) · ${rates} rate(s)${isFinite(from) ? ' · from SAR ' + fnum(from) + '/night' : ' · <span class="neg">no rates yet - hidden from calculator</span>'}${h.active === false ? ' · inactive' : ''}</div></div><button class="btn sm" data-act="hEdit" data-a="${h.id}">${ic('edit', 'sm')}Edit</button><button class="btn sm ghost" data-act="hDel" data-a="${h.id}" aria-label="Delete">${ic('trash', 'sm')}</button></div>`;
}
const rcBar = (hint, what) => { const I = inv(), u = I.calc.rateUndo; return `<div class="card cp rc-bar" style="margin-top:14px"><div class="row sb" style="flex-wrap:wrap;gap:10px"><div><b>Rate card auto-reader</b><div class="sub">Upload the supplier's ${what} as a PDF, photo or screenshot (or paste the text). You review every value before anything is saved.${u ? ' · last import ' + fdate(u.at.slice(0, 10)) + ' by ' + esc(u.by || '') : ''}</div></div><div class="row" style="gap:8px">${u ? `<button class="btn" data-act="rcUndo">Undo last import</button>` : ''}<button class="btn pri" data-act="rcOpen" data-a="${hint}">${ic('upload', 'sm')}Import rate PDF / image</button></div></div></div>`; };
function tabHotels() {
  const I = inv();
  return rcBar('hotel', 'hotel rate list') + ['MAKKAH', 'MADINAH'].map(c => `<div class="sec" style="margin-top:18px">${CITY[c]} hotels</div>${I.hotels.filter(h => h.city === c).map(hotelRowHtml).join('') || `<div class="card cp mute">No ${CITY[c]} hotels yet.</div>`}<div style="margin-top:8px"><button class="btn" data-act="hNew" data-a="${c}">${ic('plus', 'sm')}Add ${CITY[c]} hotel</button></div>`).join('');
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
  return rcBar('visa', 'visa rate list') + `<div class="card cp" style="margin-top:14px"><div class="sec">Visa price per traveller (SAR) by group size</div><div class="hint" style="margin-bottom:10px">One row per visa type and group-size band. Leave "max" empty for "and above". Prices drop as groups grow.</div><div style="overflow:auto"><table class="t"><thead><tr><th>Visa type</th><th>Min pax</th><th>Max pax</th><th>SAR / person</th><th>Note</th><th>Active</th><th></th></tr></thead><tbody>${VT.map((t, i) => `<tr><td><input value="${esc(t.type)}" data-inp="vtF" data-i="${i}" data-k="type" placeholder="e.g. Umrah visa + insurance"></td><td><input type="number" min="1" value="${t.min}" data-inp="vtF" data-i="${i}" data-k="min"></td><td><input type="number" min="1" value="${t.max == null ? '' : t.max}" data-inp="vtF" data-i="${i}" data-k="max"></td><td><input type="number" min="0" value="${t.amt || ''}" data-inp="vtF" data-i="${i}" data-k="amt"></td><td><input value="${esc(t.label || '')}" data-inp="vtF" data-i="${i}" data-k="label"></td><td><input type="checkbox" ${t.active !== false ? 'checked' : ''} data-chg="vtA" data-i="${i}"></td><td><button class="btn sm ghost" data-act="vtDel" data-a="${i}">${ic('x', 'sm')}</button></td></tr>`).join('') || '<tr><td colspan="7" class="mute">No visa tiers yet.</td></tr>'}</tbody></table></div><div class="row" style="margin-top:12px"><button class="btn" data-act="vtAdd">${ic('plus', 'sm')}Add tier</button><span class="sp"></span><button class="btn pri" data-act="vtSave">Save visa pricing</button></div></div>`;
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
  return `<div class="card cp rc-bar"><div class="row sb" style="flex-wrap:wrap;gap:10px"><div><b>Rate card auto-reader</b><div class="sub">${rc ? esc(rc.title || 'Transport rates') + (rc.supplier ? ' · ' + esc(rc.supplier) : '') + (rc.validTill ? ' · valid till ' + fdate(rc.validTill) : '') + ' · imported ' + fdate(rc.importedAt) + (exp ? ' · <span class="neg">EXPIRED - import the new card</span>' : '') : 'Upload the supplier\'s transport price list (PDF, photo or screenshot) and the vehicles, routes and fares fill themselves in.'}</div></div><div class="row" style="gap:8px">${I.calc.rateUndo ? `<button class="btn" data-act="rcUndo">Undo last import</button>` : ''}<button class="btn pri" data-act="rcOpen" data-a="transport">${ic('upload', 'sm')}Import rate PDF / image</button></div></div></div>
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


/* ---- Rate Card Auto-Reader (v3.28): PDF / photo / pasted text -> type detection -> editable preview with audit + diff -> backup -> import -> undo ---- */
let RCS = null;
const RC_MAX_FILE = 15 * 1024 * 1024, RC_MAX_IMG = 4;
const rcLoad = async (pdf) => { if (!window.RateCard) await loadScript('/ratecard.js?v=3280'); if (pdf && !window.pdfjsLib) await loadScript('/vendor/pdf.min.js'); };
const RCT = { transport: 'Transport', hotel: 'Hotel', visa: 'Visa', ziyarat: 'Ziyarat', package: 'Package', unknown: 'Unknown' };
const rcNewVeh = n => !inv().tVehicles.some(v => RateCard.vehKey(v.name) === RateCard.vehKey(n));
const rcNewRoute = l => { const sp = RateCard.splitRoute(l), k = RateCard.routeKey(sp.origin, sp.dest); return !inv().tRoutes.some(r => RateCard.routeKey(r.origin, r.dest) === k); };
const rcBlank = hint => ({ phase: 'pick', hint: hint || 'auto', r: null, kind: 'auto', ccy: '', rate: '', unplaced: [], confirmUnplaced: false, confirmUncertain: false, sync: false, applyNotes: false, useHeaderVisa: false, diff: null, diffMsg: '', busy: '', src: null, done: null, showSame: false });
const rcShow = t => String(t == null ? '' : t);
const rcWithTimeout = (p, ms, msg) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })]).finally(() => clearTimeout(t)); };

/* ---------- reading files ---------- */
async function rcDownscale(file) {
  const bmp = await createImageBitmap(file), sc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * sc)); c.height = Math.max(1, Math.round(bmp.height * sc));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
  return c.toDataURL('image/jpeg', 0.85);
}
async function rcPdfImages(file, max = 4) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
  const doc = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise, out = [];
  for (let n = 1; n <= Math.min(doc.numPages, max); n++) {
    const page = await doc.getPage(n), v1 = page.getViewport({ scale: 1 }), sc = 1600 / Math.max(v1.width, v1.height), vp = page.getViewport({ scale: sc }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise; out.push(c.toDataURL('image/jpeg', 0.85));
  }
  return { images: out, pages: doc.numPages };
}
async function rcAi(kind, text, images) {
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 120000);
  try {
    return await api('/api/ratecard/ai', { method: 'POST', signal: ac.signal, body: JSON.stringify({ kind: kind || 'auto', text: text || '', images: (images || []).map(d => ({ data: d })) }) });
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('The AI took too long to read this sheet. Try again, or paste the table text instead.');
    throw e;
  } finally { clearTimeout(timer); }
}
function rcSet(r, src) {
  const keepKind = RCS.kind; RCS.r = r; RCS.src = src || RCS.src; RCS.phase = 'preview'; RCS.busy = '';
  RCS.ccy = ['SAR', 'USD', 'PKR'].includes(r.currency) ? r.currency : (RCS.ccy || ''); RCS.unplaced = (r.unplaced || []).map(x => ({ ...x }));
  RCS.confirmUnplaced = false; RCS.confirmUncertain = false; RCS.sync = false; RCS.useHeaderVisa = false;
  RCS.applyNotes = (r.notes || []).length > 0 && ['transport', 'ziyarat'].includes(r.type); RCS.kind = keepKind === 'auto' ? 'auto' : r.type;
  rcRedraw(); rcDiff(true);
}
async function rcReadSource(src, kind) {
  // src = { text?, pages?, images?, pdfFile? }
  await rcLoad(false);
  const text = src.text != null ? src.text : null;
  let r;
  if (src.images && src.images.length && !text && !(src.pages && src.pages.length)) r = await rcAi(kind, '', src.images);
  else {
    r = RateCard.parseAny({ text, pages: src.pages }, kind);
    src.text = src.text != null ? src.text : r.plainText;
    if (r.needsAI) {
      try { RCS.busy = 'Reading with AI…'; rcRedraw(); const ai = await rcAi(kind, src.text, src.images || []); if (ai.audit && ai.audit.rows) { r = ai; toast('The built-in reader was not sure about this layout, so the AI read it. Check every row.'); } else r.warnings.push('The AI could not read this sheet either.'); }
      catch (e) { r.warnings.push('Could not use the AI fallback: ' + e.message); }
    }
  }
  return r;
}
async function rcFiles(files) {
  files = [...files]; if (!files.length) return;
  try {
    const pdf = files.find(f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)), imgs = files.filter(f => /^image\/(png|jpe?g|webp)$/i.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name));
    if (!pdf && !imgs.length) return toast('Choose a PDF, PNG, JPG or WEBP file.', true);
    if (files.some(f => f.size > RC_MAX_FILE)) return toast('Each file must be 15 MB or smaller.', true);
    if (pdf && imgs.length) return toast('Choose either one PDF or up to ' + RC_MAX_IMG + ' images, not both.', true);
    if (imgs.length > RC_MAX_IMG) return toast('Choose at most ' + RC_MAX_IMG + ' images.', true);
    RCS.busy = 'Reading ' + (pdf ? 'PDF' : 'image(s)') + '…'; rcRedraw();
    let src;
    if (pdf) {
      await rcLoad(true); const pages = await rcWithTimeout(RateCard.readPdf(pdf), 45000, 'Reading the PDF took too long. Try a smaller file or paste the table text.'), plain = pages.map(p => p.items.map(i => i.str).join(' ')).join(' ').replace(/\s+/g, ' ');
      if (plain.length < 40) { RCS.busy = 'Scanned PDF - preparing pages for the AI…'; rcRedraw(); const im = await rcPdfImages(pdf, 4); src = { images: im.images, pdfPages: im.pages }; if (im.pages > 4) toast('Only the first 4 pages of the scanned PDF are read.'); }
      else src = { pages };
    } else { await rcLoad(false); src = { images: await Promise.all(imgs.map(rcDownscale)) }; }
    const r = await rcReadSource(src, RCS.kind); rcSet(r, src);
  } catch (e) { RCS.busy = ''; rcRedraw(); toast(e.message || 'Could not read that file.', true); }
}
async function rcText() {
  const t = ($('#rc-paste') || {}).value || ''; if (!t.trim()) return toast('Paste the rate list text first.', true);
  try { RCS.busy = 'Reading…'; rcRedraw(); const src = { text: t }, r = await rcReadSource(src, RCS.kind); rcSet(r, src); } catch (e) { RCS.busy = ''; rcRedraw(); toast(e.message, true); }
}

/* ---------- payload / validation ---------- */
function rcPayload() {
  const R = RCS.r, t = R.type, isT = t === 'transport' || t === 'ziyarat';
  return { type: t, currency: RCS.ccy, rateToSar: RCS.ccy && RCS.ccy !== 'SAR' ? +RCS.rate || 0 : 1, unplaced: RCS.unplaced.map(u => ({ line: u.line, token: u.token, reason: u.reason })), confirmUnplaced: RCS.confirmUnplaced, confirmUncertain: RCS.confirmUncertain,
    sync: RCS.sync, applyNotes: RCS.applyNotes, notes: R.notes || [], meta: R.meta || {},
    vehicles: isT || (t === 'package' && (R.rows || []).length) ? R.vehicles : [], rows: isT || t === 'package' ? (R.rows || []).map(r => ({ label: r.label, fares: r.fares, flags: r.flags })) : [],
    hotels: t === 'hotel' || t === 'package' ? (R.hotels || []) : [], visa: t === 'visa' || t === 'package' || RCS.useHeaderVisa ? (R.visa || []) : [] };
}
function rcProblem() {
  const R = RCS.r; if (!R) return 'Read a file first.';
  const n = (R.rows || []).length + (R.hotels || []).length + (R.visa || []).length; if (!n) return 'No rows to import.';
  if (!RCS.ccy) return 'Choose the currency of this sheet.';
  if (RCS.ccy !== 'SAR' && !(+RCS.rate > 0)) return 'Enter the ' + RCS.ccy + ' → SAR rate.';
  if (RCS.unplaced.length && !RCS.confirmUnplaced) return RCS.unplaced.length + ' unplaced value(s): assign or ignore them, or confirm below.';
  if ((R.hotels || []).some(h => h.check) && !RCS.confirmUncertain) return 'Check the hotel names marked in red (or confirm them).';
  return '';
}
let rcTimer = null;
function rcDiff(now) {
  clearTimeout(rcTimer); rcTimer = setTimeout(async () => {
    if (!RCS || !RCS.r || RCS.phase !== 'preview') return;
    if (!RCS.ccy || (RCS.ccy !== 'SAR' && !(+RCS.rate > 0))) { RCS.diff = null; RCS.diffMsg = 'Choose the currency (and the SAR rate if it is not SAR) to see what will change.'; return rcDrawDiff(); }
    try { const r = await rpc('previewRateImport', rcPayload()); RCS.diff = r; RCS.diffMsg = ''; } catch (e) { RCS.diff = null; RCS.diffMsg = e.message; }
    rcDrawDiff();
  }, now ? 0 : 500);
}
function rcDrawDiff() {
  const el = $('#rc-diff'); if (el) el.innerHTML = rcDiffHtml();
  const ap = $('#rc-apply'), pr = rcProblem(); if (ap) ap.disabled = !!pr || !!RCS.busy; const w = $('#rc-why'); if (w) w.textContent = pr;
  const au = $('#rc-audit'); if (au) au.innerHTML = rcAuditHtml();
}
function rcDiffHtml() {
  if (RCS.diffMsg) return `<div class="hint">${esc(RCS.diffMsg)}</div>`;
  const D = RCS.diff; if (!D) return '<div class="hint">Calculating changes…</div>';
  const s = D.summary, show = RCS.showSame ? D.items : D.items.filter(i => i.status !== 'unchanged');
  const chip = (st, t) => `<span class="rc-chip rc-${st}" style="display:inline-block;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:700;background:var(--bg);border:1px solid var(--line, #ddd)${st === 'new' ? ';color:var(--green)' : st === 'changed' ? ';color:var(--amber)' : st === 'disabled' ? ';color:var(--red)' : ''}">${t}</span>`;
  return `<div class="row" style="gap:12px;flex-wrap:wrap"><b>Changes vs current inventory</b>${chip('new', s.added + ' new')}${chip('changed', s.updated + ' changed')}${chip('unchanged', s.unchanged + ' unchanged')}${s.disabled ? chip('disabled', s.disabled + ' to disable') : ''}${s.skipped.length ? chip('disabled', s.skipped.length + ' skipped') : ''}<label class="chk" style="margin-left:auto"><input type="checkbox" ${RCS.showSame ? 'checked' : ''} data-chg="rcOpt" data-k="showSame">show unchanged</label></div>
  ${s.skipped.length ? `<div class="warnbox" style="margin-top:8px"><ul>${s.skipped.slice(0, 8).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
  <div style="max-height:220px;overflow:auto;margin-top:8px"><table class="t"><thead><tr><th>Item</th><th>Status</th><th>Old → new</th></tr></thead><tbody>${show.filter(i => !i.summaryOnly || ['hotel', 'route'].includes(i.kind)).slice(0, 400).map(i => `<tr><td>${esc(i.label)} <span class="sub">${esc(i.kind)}</span></td><td>${chip(i.status, i.status === 'new' ? 'New' : i.status === 'changed' ? 'Changed' : i.status === 'disabled' ? 'Disable' : 'Unchanged')}</td><td>${i.status === 'changed' ? fnum(i.old) + ' → ' + fnum(i.new) : i.status === 'new' && i.new != null ? fnum(i.new) : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="mute">Nothing will change.</td></tr>'}</tbody></table></div>`;
}
const rcAuditHtml = () => { const a = (RCS.r || {}).audit || {}; return `<b>Rows found ${a.rows || 0}</b> / price cells captured ${a.captured || 0} / <span class="${RCS.unplaced.length ? 'neg' : ''}"><b>unplaced ${RCS.unplaced.length}</b></span>${a.ai ? ' · read by AI' : ''}${a.rejected ? ' · <span class="neg">' + a.rejected + ' AI row(s) rejected</span>' : ''}`; };

/* ---------- dialog body ---------- */
function rcPick() {
  return `<div class="hint" style="margin-bottom:12px">Drop the supplier's rate list here: <b>PDF, PNG, JPG or WEBP</b> (scanned PDFs and photos are read with the AI). Hotel, visa, transport, ziyarat and package lists are recognised automatically. You will see every value before anything is saved.</div>
  <label id="rc-drop" class="card cp" style="display:block;text-align:center;border:2px dashed var(--line,#cfd8d3);cursor:pointer;padding:26px"><div style="font-weight:700">${ic('upload', 'sm')} Drag a file here or click to choose</div><div class="sub">PDF · PNG · JPG · WEBP · up to 15 MB (images: up to ${RC_MAX_IMG})</div><input type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp" class="hide" data-chg="rcFile"></label>
  <div class="g2" style="margin-top:12px">${fld('List type', `<select data-chg="rcKind0">${opts([['auto', 'Detect automatically'], ['transport', 'Transport'], ['hotel', 'Hotel'], ['visa', 'Visa'], ['ziyarat', 'Ziyarat'], ['package', 'Package']], RCS.kind)}</select>`)}<div></div></div>
  <div class="card cp" style="margin-top:12px;border:1px solid var(--line,#cfd8d3)"><b>Meezab Group - Makkah hotels, 30 Nov 2026 to 06 Feb 2027</b><div class="sub">21 hotels, sharing (per bed) and room rates for both seasons, already checked against the printed sheet. Works without the AI. You still see every value before anything is saved.</div><button class="btn pri" style="margin-top:8px" data-act="rcMeezab">Load this rate sheet</button></div><div class="sec" style="margin-top:16px">Or paste the table text</div><textarea id="rc-paste" rows="5" placeholder="Route Service Sedan Staria Hi-Ace Coaster GMC Bus&#10;JED APT - MAK HTL 220 240 299 490 370 900"></textarea><div class="row" style="margin-top:8px;gap:8px"><button class="btn" data-act="rcText">Read text</button><button class="btn ghost" data-act="rcAiText">Read text with AI</button></div>`;
}
function rcUnplacedHtml() {
  if (!RCS.unplaced.length) return '';
  const R = RCS.r, T = R.type === 'transport' || R.type === 'ziyarat', targets = T ? R.rows.flatMap((r, i) => R.vehicles.map((v, j) => [i + '|' + j, r.label + ' · ' + v])) : (R.hotels || []).flatMap((h, hi) => h.rooms.flatMap((rm, ri) => rm.rates.map((x, k) => [hi + '|' + ri + '|' + k, h.name + ' · ' + rm.name + ' · ' + (x.label || 'standing')])));
  return `<div class="warnbox" style="margin-top:12px;flex-direction:column;align-items:stretch;gap:6px"><b class="neg">Unplaced values (${RCS.unplaced.length}) - these prices were seen in the sheet but not put in any row</b>${RCS.unplaced.map((u, i) => `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><span class="neg" style="font-weight:800;min-width:70px">${esc(u.token)}</span><span class="sub" style="flex:1;min-width:200px">${esc(u.reason)} · <i>${esc(String(u.line).slice(0, 90))}</i></span>${targets.length && /^\d/.test(u.token) ? `<select data-chg="rcAssignSel" data-i="${i}" style="max-width:260px">${opts(targets, '', 'Assign to…')}</select>` : ''}<button class="btn sm ghost" data-act="rcIgnore" data-a="${i}">Ignore</button></div>`).join('')}
  <label class="chk"><input type="checkbox" ${RCS.confirmUnplaced ? 'checked' : ''} data-chg="rcOpt" data-k="confirmUnplaced">I confirm the remaining unplaced values are not needed - import anyway</label></div>`;
}
function rcTableTransport() {
  const R = RCS.r;
  return `<div style="overflow:auto;margin-top:12px"><table class="t"><thead><tr><th>Route</th>${R.vehicles.map(v => `<th>${esc(v)}${rcNewVeh(v) ? ' <i>new</i>' : ''}</th>`).join('')}<th></th></tr></thead><tbody>${R.rows.map((r, i) => `<tr><td><input value="${esc(r.label)}" data-inp="rcL" data-i="${i}" style="min-width:230px">${rcNewRoute(r.label) ? ' <i>new</i>' : ''}</td>${R.vehicles.map((v, j) => `<td><input type="number" min="0" step="any" value="${r.fares[j] || ''}" placeholder="${esc(r.flags[j] || '-')}" data-inp="rcN" data-i="${i}" data-j="${j}" style="width:84px"></td>`).join('')}<td><button class="btn sm ghost" data-act="rcRm" data-a="${i}">${ic('x', 'sm')}</button></td></tr>`).join('')}</tbody></table></div><div class="hint" style="margin-top:6px">Cells marked "On booking" / "Per hour" / "TBA" are saved as a route note and are not bookable online.</div>`;
}
function rcTableHotels() {
  const R = RCS.r, many = R.hotels.some(h => h.rooms.some(r => r.rates.some(x => x.plan || x.extraBed || x.minStay)));
  return R.hotels.map((h, hi) => `<div class="card cp" style="margin-top:10px;background:var(--bg);${h.check ? 'border:1px solid var(--red)' : ''}"><div class="g3" style="align-items:end">${fld('Hotel name' + (h.check ? ' - check this' : ''), `<input value="${esc(h.name)}" data-inp="rcH" data-hi="${hi}" data-k="name" ${h.check ? 'style="border-color:var(--red)"' : ''}>`)}${fld('City', `<select data-chg="rcH" data-hi="${hi}" data-k="city">${opts([['MAKKAH', 'Makkah'], ['MADINAH', 'Madinah']], h.city)}</select>`)}<div class="row" style="gap:8px;justify-content:flex-end">${hotelExists(h) ? '<i>existing</i>' : '<i>new</i>'}<button class="btn sm ghost" data-act="rcRmH" data-a="${hi}">${ic('x', 'sm')}</button></div></div>
  <div class="g2" style="margin-top:6px">${fld('Area / street', `<input value="${esc(h.area || '')}" data-inp="rcH" data-hi="${hi}" data-k="area">`)}${fld('Distance', `<input value="${esc(h.dist || '')}" data-inp="rcH" data-hi="${hi}" data-k="dist">`)}</div>
  ${h.rooms.map((rm, ri) => `<div style="margin-top:8px"><div class="row" style="gap:8px;align-items:end"><input value="${esc(rm.name)}" data-inp="rcR" data-hi="${hi}" data-ri="${ri}" data-k="name" style="min-width:220px"><select data-chg="rcR" data-hi="${hi}" data-ri="${ri}" data-k="occ">${opts(Engine.OCC.map(o => [o.v, o.label]), rm.occ)}</select></div><table class="t" style="margin-top:4px"><thead><tr><th>Season / label</th><th>From</th><th>To</th><th>SAR/night*</th>${many ? '<th>Meal</th><th>Extra bed</th><th>Min stay</th>' : ''}<th></th></tr></thead><tbody>${rm.rates.map((x, k) => `<tr><td><input value="${esc(x.label)}" data-inp="rcX" data-hi="${hi}" data-ri="${ri}" data-k2="${k}" data-k="label"></td><td><input type="date" value="${esc(x.start)}" data-inp="rcX" data-hi="${hi}" data-ri="${ri}" data-k2="${k}" data-k="start"></td><td><input type="date" value="${esc(x.end)}" data-inp="rcX" data-hi="${hi}" data-ri="${ri}" data-k2="${k}" data-k="end"></td><td><input type="number" min="0" step="any" value="${x.amt || ''}" data-inp="rcX" data-hi="${hi}" data-ri="${ri}" data-k2="${k}" data-k="amt" style="width:84px"></td>${many ? `<td>${esc(x.plan || '')}</td><td>${x.extraBed || ''}</td><td>${x.minStay || ''}</td>` : ''}<td><button class="btn sm ghost" data-act="rcRmX" data-a="${hi}|${ri}|${k}">${ic('x', 'sm')}</button></td></tr>`).join('')}</tbody></table></div>`).join('')}</div>`).join('') + `<div class="hint" style="margin-top:6px">*Per night, or per room for "room rate" columns; "Sharing" is per bed. N/A cells are simply not offered. Hotels are matched by name (ignoring the word "hotel"); rooms by name; rate periods by label + dates - nothing is duplicated.</div>`;
}
const hotelExists = h => inv().hotels.some(x => x.city === h.city && RateCard.normName(x.name) === RateCard.normName(h.name));
function rcTableVisa() {
  const R = RCS.r;
  return `<div style="overflow:auto;margin-top:12px"><table class="t"><thead><tr><th>Visa type</th><th>Min pax</th><th>Max pax</th><th>SAR / person</th><th>Note</th><th></th></tr></thead><tbody>${R.visa.map((t, i) => `<tr><td><input value="${esc(t.type)}" data-inp="rcV" data-i="${i}" data-k="type"></td><td><input type="number" min="1" value="${t.min}" data-inp="rcV" data-i="${i}" data-k="min" style="width:70px"></td><td><input type="number" min="1" value="${t.max == null ? '' : t.max}" data-inp="rcV" data-i="${i}" data-k="max" style="width:70px"></td><td><input type="number" min="0" step="any" value="${t.amt || ''}" data-inp="rcV" data-i="${i}" data-k="amt" style="width:90px"></td><td><input value="${esc(t.label || '')}" data-inp="rcV" data-i="${i}" data-k="label"></td><td><button class="btn sm ghost" data-act="rcRmV" data-a="${i}">${ic('x', 'sm')}</button></td></tr>`).join('')}</tbody></table></div>`;
}
function rcPreview() {
  const R = RCS.r, m = R.meta || {}, T = R.type === 'transport' || R.type === 'ziyarat', exp = (m.validTill || '') && m.validTill < todayISO();
  const sections = (R.type === 'package' ? [(R.hotels || []).length ? rcTableHotels() : '', (R.visa || []).length ? rcTableVisa() : '', (R.rows || []).length ? rcTableTransport() : ''] : [T ? rcTableTransport() : R.type === 'hotel' ? rcTableHotels() : R.type === 'visa' ? rcTableVisa() : '']).join('');
  return `<div class="card cp" style="background:var(--bg)"><div class="row sb" style="flex-wrap:wrap;gap:10px"><div><b>${esc(m.title || (RCT[R.type] || '') + ' rates')}</b> <span class="sub">${m.supplier ? esc(m.supplier) + ' · ' : ''}${m.publish ? 'published ' + fdate(m.publish) + ' · ' : ''}${m.vouchersFrom ? 'vouchers from ' + fdate(m.vouchersFrom) + ' · ' : ''}${m.validTill ? 'valid till ' + fdate(m.validTill) : 'no validity date found'}</span></div><div id="rc-audit" class="sub">${rcAuditHtml()}</div></div>
  <div class="g3" style="margin-top:10px">${fld('List type' + (R.detected && R.detected !== R.type ? ' (detected: ' + (RCT[R.detected] || R.detected) + ')' : ''), `<select data-chg="rcKind">${opts([['transport', 'Transport'], ['hotel', 'Hotel'], ['visa', 'Visa'], ['ziyarat', 'Ziyarat'], ['package', 'Package']], R.type)}</select>`)}${fld('Currency of the sheet' + (R.currency ? '' : ' - not found'), `<select data-chg="rcCcy">${opts([['SAR', 'SAR (Saudi riyal)'], ['USD', 'USD'], ['PKR', 'PKR']], RCS.ccy, 'Choose…')}</select>`)}${RCS.ccy && RCS.ccy !== 'SAR' ? fld('1 ' + RCS.ccy + ' = ? SAR', `<input type="number" min="0" step="any" value="${esc(RCS.rate)}" data-inp="rcRate" placeholder="e.g. ${RCS.ccy === 'USD' ? '3.75' : '0.0133'}">`) : '<div></div>'}</div>
  <div class="row" style="gap:8px;margin-top:8px"><button class="btn sm" data-act="rcAiAgain">Read with AI</button><button class="btn sm ghost" data-act="rcRestart">Choose another file</button></div></div>
  ${exp ? '<div class="warnbox" style="margin-top:10px"><ul><li>This rate card has already expired (valid till ' + fdate(m.validTill) + ').</li></ul></div>' : ''}${(R.errors || []).length ? `<div class="warnbox" style="margin-top:10px"><ul>${R.errors.slice(0, 8).map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}${(R.warnings || []).length ? `<div class="warnbox" style="margin-top:10px"><ul>${R.warnings.slice(0, 8).map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
  <div id="rc-unp">${rcUnplacedHtml()}</div>${sections}
  ${R.type === 'hotel' && (R.visa || []).length ? `<label class="chk" style="margin-top:10px"><input type="checkbox" ${RCS.useHeaderVisa ? 'checked' : ''} data-chg="rcOpt" data-k="useHeaderVisa">Also import the visa rate printed in the sheet header (${esc(R.visa[0].type)}, SAR ${fnum(R.visa[0].amt)}, ${R.visa[0].min}-${R.visa[0].max} pax)</label>` : ''}
  ${(R.extras || []).length ? `<div class="hint" style="margin-top:8px">Other prices printed in the header (shown for reference, not imported): ${R.extras.map(x => esc(x.label) + ' ' + fnum(x.amt)).join(' · ')}</div>` : ''}
  <div style="margin-top:12px;display:flex;flex-direction:column;gap:6px"><label class="chk"><input type="checkbox" ${RCS.sync ? 'checked' : ''} data-chg="rcOpt" data-k="sync">Disable items that are not in this sheet (${R.type === 'hotel' ? 'hotels of this city' : R.type === 'visa' ? 'visa tiers' : 'transport routes'})</label>${(R.notes || []).length && (T || R.type === 'package') ? `<label class="chk"><input type="checkbox" ${RCS.applyNotes ? 'checked' : ''} data-chg="rcOpt" data-k="applyNotes">Use the sheet's ${R.notes.length} important notes as the transport quote terms</label>` : ''}${(R.hotels || []).some(h => h.check) ? `<label class="chk"><input type="checkbox" ${RCS.confirmUncertain ? 'checked' : ''} data-chg="rcOpt" data-k="confirmUncertain">I checked the hotel names marked in red</label>` : ''}</div>
  <div id="rc-diff" style="margin-top:14px">${rcDiffHtml()}</div>`;
}
function rcDone() {
  const d = RCS.done, x = d.detail || {};
  return `<div class="card cp" style="background:var(--bg)"><b>Import finished</b><div class="row" style="gap:18px;flex-wrap:wrap;margin-top:8px"><span><b class="pos">${d.added}</b> added</span><span><b>${d.updated}</b> updated</span><span><b>${d.disabled}</b> disabled</span><span><b>${d.unchanged}</b> unchanged</span><span><b class="${d.skipped.length ? 'neg' : ''}">${d.skipped.length}</b> skipped</span></div>${d.skipped.length ? `<div class="warnbox" style="margin-top:10px"><ul>${d.skipped.slice(0, 20).map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}<div class="hint" style="margin-top:8px">${x.hotelsAdded ? x.hotelsAdded + ' hotel(s), ' : ''}${x.roomsAdded ? x.roomsAdded + ' room type(s), ' : ''}${x.ratesAdded ? x.ratesAdded + ' rate period(s) added, ' : ''}${x.ratesChanged ? x.ratesChanged + ' changed. ' : ''}${x.routesAdded ? x.routesAdded + ' route(s), ' : ''}${x.faresSet ? x.faresSet + ' fare(s) added, ' : ''}${x.faresChanged ? x.faresChanged + ' changed. ' : ''}${x.tiersAdded ? x.tiersAdded + ' visa tier(s) added. ' : ''}A restore point was saved first. ${d.undoAvailable ? 'You can undo this import from the button below.' : 'Nothing changed, so there is nothing to undo.'}</div></div>`;
}
function rcBody() { return RCS.busy ? `<div class="card cp" style="text-align:center"><b>${esc(RCS.busy)}</b><div class="sub">Please wait - nothing is saved yet.</div></div>` : RCS.phase === 'pick' ? rcPick() : RCS.phase === 'done' ? rcDone() : rcPreview(); }
function rcFoot() {
  if (RCS.phase === 'done') return `<button class="btn ghost" data-act="closeModal">Close</button>${RCS.done.undoAvailable ? '<button class="btn" data-act="rcUndo">Undo this import</button>' : ''}`;
  return `<span id="rc-why" class="neg" style="margin-right:auto;font-size:12.5px;max-width:55%">${esc(RCS.r ? rcProblem() : '')}</span><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn pri" id="rc-apply" data-act="rcApply" ${RCS.r && !rcProblem() && !RCS.busy ? '' : 'disabled'}>Import rates</button>`;
}
function rcRedraw() {
  const b = $('#modal .mb'); if (!b) return; const y = b.scrollTop; b.innerHTML = rcBody(); b.scrollTop = y;
  const f = $('#modal .mf') || $('#modal .foot') || $('#modal .modal-foot'); if (f) f.innerHTML = rcFoot();
  rcBindDrop();
}
function rcBindDrop() {
  const d = $('#rc-drop'); if (!d || d._b) return; d._b = 1;
  ['dragenter', 'dragover'].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.style.background = 'var(--bg)'; }));
  ['dragleave', 'drop'].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.style.background = ''; }));
  d.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files) rcFiles(e.dataTransfer.files); });
}
ACT.rcOpen = hint => { RCS = rcBlank(hint && hint !== 'auto' ? hint : 'auto'); openModal({ title: 'Import rate card', wide: true, body: rcBody(), foot: rcFoot(), onOpen: rcBindDrop }); rcBindDrop(); };
ACT.rcRestart = () => { const k = RCS.hint; RCS = rcBlank(k); rcRedraw(); };
CHG.rcFile = (v, t) => { const f = [...(t.files || [])]; t.value = ''; rcFiles(f); };
CHG.rcKind0 = v => { RCS.kind = v; };
ACT.rcMeezab = async () => { try { RCS.busy = 'Loading rate sheet…'; rcRedraw(); const r = await (await fetch('/data/meezab-makkah-hotels-1448h.json', { cache: 'no-cache' })).json(); r.source = 'builtin'; RCS.kind = 'hotel'; rcSet(r, { text: '' }); } catch (e) { RCS.busy = ''; rcRedraw(); toast('Could not load the rate sheet: ' + e.message, true); } };
ACT.rcText = () => rcText();
ACT.rcAiText = async () => { const t = ($('#rc-paste') || {}).value || ''; if (!t.trim()) return toast('Paste the rate list text first.', true); try { RCS.busy = 'Reading with AI…'; rcRedraw(); const r = await rcAi(RCS.kind, t, []); rcSet(r, { text: t }); } catch (e) { RCS.busy = ''; rcRedraw(); toast(e.message, true); } };
ACT.rcAiAgain = async () => {
  const s = RCS.src || {}; try { RCS.busy = 'Reading with AI…'; rcRedraw(); let imgs = s.images || [];
    if (!imgs.length && s.pages && window.pdfjsLib === undefined) await rcLoad(true);
    const r = await rcAi(RCS.r.type, s.text || (RCS.r.plainText || ''), imgs); rcSet(r, s); } catch (e) { RCS.busy = ''; rcRedraw(); toast(e.message, true); }
};
CHG.rcKind = async (v) => { // re-parse with the chosen type
  const s = RCS.src || {}; RCS.kind = v;
  try { if (RCS.r && RCS.r.source === 'ai') { RCS.busy = 'Reading with AI…'; rcRedraw(); rcSet(await rcAi(v, s.text || '', s.images || []), s); return; }
    await rcLoad(false); const r = RateCard.parseAny({ text: s.text, pages: s.pages }, v); rcSet(r, s); }
  catch (e) { RCS.busy = ''; rcRedraw(); toast(e.message, true); }
};
CHG.rcCcy = v => { RCS.ccy = v; RCS.diff = null; rcRedraw(); rcDiff(); };
INP.rcRate = v => { RCS.rate = v; rcDrawDiff(); rcDiff(); };
CHG.rcOpt = (v, t) => { RCS[t.dataset.k] = !!v; if (t.dataset.k === 'showSame') return rcDrawDiff(); if (['confirmUnplaced', 'confirmUncertain'].includes(t.dataset.k)) { rcDrawDiff(); return rcDiff(); } rcDrawDiff(); rcDiff(); };
const rcTouch = () => { rcDrawDiff(); rcDiff(); };
INP.rcL = (v, t) => { RCS.r.rows[+t.dataset.i].label = v; rcTouch(); };
INP.rcN = (v, t) => { RCS.r.rows[+t.dataset.i].fares[+t.dataset.j] = +v || null; rcTouch(); };
ACT.rcRm = i => { RCS.r.rows.splice(+i, 1); rcRedraw(); rcTouch(); };
INP.rcH = (v, t) => { const h = RCS.r.hotels[+t.dataset.hi]; h[t.dataset.k] = v; if (t.dataset.k === 'name') h.check = ''; rcTouch(); };
CHG.rcH = (v, t) => { RCS.r.hotels[+t.dataset.hi][t.dataset.k] = v; rcRedraw(); rcTouch(); };
INP.rcR = (v, t) => { RCS.r.hotels[+t.dataset.hi].rooms[+t.dataset.ri][t.dataset.k] = v; rcTouch(); };
CHG.rcR = (v, t) => { RCS.r.hotels[+t.dataset.hi].rooms[+t.dataset.ri][t.dataset.k] = v; rcTouch(); };
INP.rcX = (v, t) => { RCS.r.hotels[+t.dataset.hi].rooms[+t.dataset.ri].rates[+t.dataset.k2][t.dataset.k] = t.dataset.k === 'amt' ? +v || 0 : v; rcTouch(); };
ACT.rcRmX = a => { const [h, r, k] = a.split('|').map(Number), rm = RCS.r.hotels[h].rooms[r]; rm.rates.splice(k, 1); if (!rm.rates.length) RCS.r.hotels[h].rooms.splice(r, 1); if (!RCS.r.hotels[h].rooms.length) RCS.r.hotels.splice(h, 1); RCS.r.audit.rows = RCS.r.hotels.length; rcRedraw(); rcTouch(); };
ACT.rcRmH = i => { RCS.r.hotels.splice(+i, 1); RCS.r.audit.rows = RCS.r.hotels.length; rcRedraw(); rcTouch(); };
INP.rcV = (v, t) => { const x = RCS.r.visa[+t.dataset.i], k = t.dataset.k; x[k] = ['min', 'amt'].includes(k) ? +v || 0 : k === 'max' ? (v === '' ? null : +v) : v; rcTouch(); };
ACT.rcRmV = i => { RCS.r.visa.splice(+i, 1); RCS.r.audit.rows = RCS.r.visa.length; rcRedraw(); rcTouch(); };
ACT.rcIgnore = i => { RCS.unplaced.splice(+i, 1); rcRedraw(); rcTouch(); };
CHG.rcAssignSel = (v, t) => {
  if (!v) return; const i = +t.dataset.i, u = RCS.unplaced[i], amt = +String(u.token).replace(/,/g, ''), R = RCS.r;
  if (!(amt > 0)) return toast('That value is not a number.', true);
  const p = v.split('|').map(Number); if (R.type === 'transport' || R.type === 'ziyarat') { R.rows[p[0]].fares[p[1]] = amt; R.rows[p[0]].flags[p[1]] = ''; } else R.hotels[p[0]].rooms[p[1]].rates[p[2]].amt = amt;
  RCS.unplaced.splice(i, 1); R.audit.captured = (R.audit.captured || 0) + 1; rcRedraw(); rcTouch(); toast('Value assigned.');
};
ACT.rcApply = async (a, b) => {
  const pr = rcProblem(); if (pr) return toast(pr, true);
  const payload = rcPayload(); busy(b, true);
  try {
    await api('/api/ratecard/prepare', { method: 'POST', body: JSON.stringify(payload) }); // restore point first (awaited on the server), then the import
    const r = await rpc('importRateCard', payload); await refresh();
    RCS.done = r; RCS.phase = 'done'; rcRedraw(); toast('Rate card imported.');
  } catch (e) { busy(b, false); toast(e.message, true); }
};
ACT.rcUndo = async () => {
  if (!(await confirmBox('Undo last rate import', 'Restore hotels, visa tiers, vehicles, routes, fares, validity and terms exactly as they were before the last import?', 'Undo import', true))) return;
  try { await rpc('undoRateImport', {}); toast('Last import undone.'); closeModal(); await refresh(); } catch (e) { toast(e.message, true); }
};
