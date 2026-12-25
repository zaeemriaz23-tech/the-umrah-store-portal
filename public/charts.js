// Dashboard charts: bookings per month and bookings by status
new MutationObserver(() => {
  const k = document.querySelector('.kpis');
  if (!k || document.querySelector('.ch2') || typeof S === 'undefined' || !S) return;
  const bs = S.bookings || [], now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1); const ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); return { l: d.toLocaleString('en', { month: 'short' }), n: bs.filter(b => b.status !== 'Cancelled' && String(b.created).slice(0, 7) === ym).length }; });
  const max = Math.max(1, ...months.map(m => m.n)), st = {}; bs.forEach(b => st[b.status] = (st[b.status] || 0) + 1);
  const col = ['#0b3b2d', '#c99a2e', '#2f9e78', '#e6cf8f', '#9aa39e']; let at = 0;
  const e = Object.entries(st), stops = e.map(([, n], i) => `${col[i % 5]} ${at}% ${at += n / bs.length * 100}%`).join(',');
  k.insertAdjacentHTML('afterend', `<div class="ch2"><div class="card"><b>Bookings, last 12 months</b><div class="bars">${months.map(m => `<i>${m.n}<s style="height:${m.n / max * 80}%"></s>${m.l}</i>`).join('')}</div></div><div class="card"><b>Bookings by status</b><div class="pie" style="background:${e.length ? `conic-gradient(${stops})` : '#e8e4d4'}"></div>${e.map(([s, n], i) => `<div><span style="color:${col[i % 5]}">●</span> ${esc(s)}: ${n}</div>`).join('') || '<div>No bookings yet</div>'}</div></div>`);
}).observe(document.getElementById('root') || document.body, { childList: true, subtree: true });
