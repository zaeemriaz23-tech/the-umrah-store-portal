/* Shared UI extras: extra icons, airline logo badge, lazy PDF loader, WhatsApp helper */
'use strict';
Object.assign(IC, {
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  hotel: '<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16"/><path d="M15 10h4a1 1 0 0 1 1 1v10"/><path d="M8 8h3M8 12h3M8 16h3M3 21h18"/>',
  passport: '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M9 16.5h6"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8L12 3.5z"/>',
  tag: '<path d="M3 12V4h8l9 9-8 8-9-9z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  car: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 16h18v3H3z"/><circle cx="7.5" cy="16" r="1"/><circle cx="16.5" cy="16" r="1"/>'
});
const airBadge = (code, name, sz = 44) => `<span class="alogo" style="width:${sz}px;height:${sz}px"><b style="background:${Engine.airColor(code)}">${esc(code || '?')}</b>${Engine.airLogo(code) ? `<img src="${Engine.airLogo(code)}" alt="${esc(name || code)} logo" loading="lazy" decoding="async" onerror="this.remove()">` : ''}</span>`;
const waLinkTo = text => 'https://wa.me/?text=' + encodeURIComponent(text);
const loadScript = src => new Promise((res, rej) => { if ([...document.scripts].some(s => s.src.endsWith(src))) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
const loadPdf = async () => { if (!window.pdfjsLib) await loadScript('/vendor/pdf.min.js'); if (!window.PdfParse || !PdfParse.parsePdfFile) { const old = [...document.scripts].find(s => s.src.endsWith('/pdfparse.js')); if (old) old.remove(); await loadScript('/pdfparse.js'); } };
const inv = () => S.inv || { hotels: [], visaTiers: [], tVehicles: [], tRoutes: [], tPrices: [], calc: { pkrPerSar: 0, flightPkr: 0 } };
const todayPlus = n => addDays(todayISO(), n);

/* Searchable dropdowns: every long <select> (agents, customers, hotels, accounts, suppliers) gets a search box.
   The select itself is untouched, so every existing handler keeps working; only its option list is filtered. */
(function () {
  'use strict';
  if (typeof document === 'undefined' || window.__selSearch) return; window.__selSearch = true;
  const MIN = 12, norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  function enhance(sel) {
    if (!sel || sel.dataset.srch || sel.multiple || sel.hasAttribute('data-nosearch') || sel.options.length < MIN) return;
    sel.dataset.srch = '1';
    const all = Array.from(sel.options).map(o => ({ v: o.value, t: o.textContent, d: o.disabled }));
    const box = document.createElement('input');
    box.type = 'search'; box.className = 'sel-search'; box.placeholder = 'Search ' + (all.length - 1) + ' options…'; box.autocomplete = 'off'; box.setAttribute('aria-label', 'Search list');
    box.style.cssText = 'display:block;width:100%;margin:0 0 6px;padding:8px 10px;border:1px solid var(--line,#cfd8d3);border-radius:8px;font:inherit;font-size:13px;background:var(--card,#fff);color:inherit';
    sel.parentNode.insertBefore(box, sel);
    const fill = q => {
      const cur = sel.value, words = norm(q).split(' ').filter(Boolean);
      const hit = all.filter((o, i) => i === 0 && o.v === '' || o.v === cur || words.every(w => norm(o.t).includes(w)));
      sel.innerHTML = ''; hit.forEach(o => { const e = document.createElement('option'); e.value = o.v; e.textContent = o.t; e.disabled = o.d; if (o.v === cur) e.selected = true; sel.appendChild(e); });
      sel.size = 0; return hit;
    };
    box.addEventListener('input', () => { const h = fill(box.value); if (box.value && h.length) sel.size = Math.min(8, Math.max(2, h.length)); });
    box.addEventListener('keydown', ev => {
      if (ev.key !== 'Enter' && ev.key !== 'ArrowDown') return; ev.preventDefault();
      const first = Array.from(sel.options).find(o => o.value !== '' && o.value !== sel.value) || Array.from(sel.options).find(o => o.value !== '');
      if (ev.key === 'ArrowDown') { sel.focus(); return; }
      if (first && box.value) { sel.value = first.value; sel.size = 0; sel.dispatchEvent(new Event('change', { bubbles: true })); box.value = ''; fill(''); sel.value = first.value; }
    });
    sel.addEventListener('change', () => { sel.size = 0; });
  }
  const scan = root => (root.querySelectorAll ? root : document).querySelectorAll('select').forEach(enhance);
  new MutationObserver(m => { for (const r of m) for (const n of r.addedNodes) { if (n.nodeType !== 1) continue; if (n.tagName === 'SELECT') enhance(n); else if (n.querySelectorAll) n.querySelectorAll('select').forEach(enhance); } }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => scan(document)); scan(document);
})();
