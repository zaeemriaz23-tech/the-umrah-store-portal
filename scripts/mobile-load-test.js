'use strict';
// Guards the v3.30 mobile-loading fixes: nothing may block the first paint or the app start on a slow font host.
const assert = require('assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
for (const f of ['public/index.html', 'public/portal.html', 'lib/seo.js', 'lib/render.js', 'lib/maintenance.js']) {
  const s = read(f); const blocking = (s.match(/<link href="https:\/\/fonts\.googleapis\.com\/[^"]+" rel="stylesheet">/g) || []).length;
  const nonBlocking = (s.match(/<link href="https:\/\/fonts\.googleapis\.com\/[^"]+" rel="stylesheet" media="print" onload=/g) || []).length;
  ok(nonBlocking >= 1, f + ' loads fonts without blocking');
  ok(blocking === nonBlocking, f + ' has no render-blocking font link (only inside <noscript>)');
}
for (const f of ['public/tus.css', 'public/portal-tus.css']) ok(!/@import\s+url\(['"]?https?:/.test(read(f)), f + ' has no blocking @import');
const core = read('public/core.js'); ok(/DOMContentLoaded', boot/.test(core), 'app starts on DOMContentLoaded, not only on window load');
for (const f of ['logo-320.png', 'logo-320.webp', 'logo-640.webp', 'logo-full.png', 'logo-full.webp', 'icon-512.png', 'icon-192.png', 'icon-180.png', 'favicon.ico', 'og-image.jpg']) ok(fs.existsSync(path.join(__dirname, '../public/brand', f)), 'brand/' + f + ' exists');
ok(fs.existsSync(path.join(__dirname, '../public/data/meezab-makkah-hotels-1448h.json')), 'rate sheet is in the repo');
ok(/^\/data\/$/m.test(read('.gitignore')) && !/^data\/$/m.test(read('.gitignore')), '.gitignore only ignores the root data folder');
console.log(n + ' passed, 0 failed');
