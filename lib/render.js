'use strict';
const QRCode = require('qrcode');
const D = require('./db');
const { db, party } = D;
const L = require('./ledger');

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fd = iso => { if (!iso) return ''; const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); if (!y) return ''; return `${DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${String(d).padStart(2, '0')} ${MON[m - 1]} ${y}`; };
const fdt = iso => { try { return new Intl.DateTimeFormat('en-GB', { timeZone: db.settings.tz, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return iso; } };
const money = n => 'PKR ' + Math.round(+n || 0).toLocaleString('en-US');
const nights = (a, b) => { if (!a || !b) return 0; const t = x => { const [y, m, d] = x.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.max(0, Math.round((t(b) - t(a)) / 864e5)); };
const logoUrl = () => '/brand/logo?v=' + (db.settings.logoV || 0);
const origin = req => db.settings.baseUrl || (req.protocol + '://' + req.get('host'));

const CSS = `
:root{--g9:#2a2a2a;--g7:#4e4e4e;--g5:#7d7d7d;--au:#929292;--au2:#d9d9d9;--ink:#1d1d1d;--mute:#707070;--line:#e0e0e0;--bg:#eaeaea;--red:#b42318}
*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Manrope','Segoe UI',system-ui,-apple-system,Roboto,Arial,sans-serif;color:var(--ink);background:var(--bg);font-size:12.5px;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;z-index:9;background:#ffffff;border-bottom:1px solid var(--line);padding:10px 16px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.bar b{margin-right:auto;font-size:13px}.bar button,.bar a{border:1px solid var(--line);background:#ffffff;border-radius:9px;padding:8px 14px;font:600 12.5px inherit;cursor:pointer;color:var(--ink);text-decoration:none}
.bar .pri{background:var(--g9);border-color:var(--g9);color:#ffffff}
.sheet{position:relative;width:210mm;min-height:297mm;margin:18px auto;background:#ffffff;padding:13mm 14mm 12mm;box-shadow:0 8px 40px rgba(42,42,42,.15);overflow:hidden}
.wm{position:absolute;left:50%;top:48%;transform:translate(-50%,-50%) rotate(-24deg);font:900 clamp(17px,2.2vw,26px)/1.2 'Manrope',Arial,sans-serif;letter-spacing:.075em;text-align:center;color:rgba(143,27,39,.43);background:rgba(255,255,255,.08);border:1.5px solid rgba(143,27,39,.46);padding:7px 16px;border-radius:4px;pointer-events:none;white-space:nowrap;z-index:5;user-select:none;text-shadow:0 1px 0 rgba(255,255,255,.35);mix-blend-mode:multiply;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.wm.cx{color:rgba(60,60,60,.40);background:rgba(255,255,255,.08);border-color:rgba(60,60,60,.42)}
.hd{display:flex;align-items:center;gap:18px;padding-bottom:12px;border-bottom:3px solid var(--g9);position:relative}
.hd::after{content:"";position:absolute;left:0;bottom:-6px;width:100%;height:2px;background:linear-gradient(90deg,var(--au),var(--au2),var(--au))}
.hd img{height:72px;width:auto;display:block}.hd .co{margin-left:auto;text-align:right;font-size:11px;color:var(--mute);line-height:1.55}.hd .co b{display:block;font:700 17px Georgia,serif;color:var(--g9);margin-bottom:1px}
.ti{display:flex;justify-content:space-between;align-items:flex-end;margin:20px 0 12px;gap:16px}
.ti h1{font:700 25px Georgia,'Times New Roman',serif;color:var(--g9);letter-spacing:.01em}.ti small{display:block;color:var(--mute);font-size:11px;margin-top:2px}
.no{text-align:right}.no .l{font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--mute);font-weight:700}.no .v{font:800 21px ui-monospace,Consolas,monospace;letter-spacing:.04em;color:var(--ink)}
.st{display:inline-block;padding:3px 11px;border-radius:20px;font-weight:800;font-size:10px;letter-spacing:.1em;text-transform:uppercase;margin-top:4px}
.st.ok{background:#efefef;color:#606060}.st.pe{background:#f0f0f0;color:var(--red)}.st.cx{background:#eeeeee;color:#555555}
.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:0;border:1px solid var(--line);border-radius:10px;margin-bottom:14px;overflow:hidden}
.meta div{padding:8px 12px;border-right:1px solid var(--line)}.meta div:last-child{border:0}.meta .l{font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:var(--mute);font-weight:700}.meta .v{font-weight:700;margin-top:1px}
h2{font:800 10px inherit;letter-spacing:.2em;text-transform:uppercase;color:var(--au);margin:16px 0 7px;display:flex;align-items:center;gap:10px}h2::after{content:"";flex:1;height:1px;background:var(--line)}
table.t{width:100%;border-collapse:collapse}table.t th{text-align:left;font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);padding:6px 8px;background:#f5f5f5;border-bottom:1px solid var(--line)}table.t td{padding:7px 8px;border-bottom:1px solid #ececec;vertical-align:top}
.svc{border:1px solid var(--line);border-left:4px solid var(--g7);border-radius:10px;margin-bottom:10px;overflow:hidden;break-inside:avoid}
.svc .sh{display:flex;align-items:center;gap:10px;padding:9px 13px;background:linear-gradient(90deg,#f7f7f7,#ffffff)}.svc .sh b{font-size:14px;color:var(--g9)}.svc .sh .ty{font-size:9px;letter-spacing:.16em;text-transform:uppercase;font-weight:800;color:#ffffff;background:var(--g7);padding:3px 9px;border-radius:5px}
.svc .sh .cf{margin-left:auto;text-align:right;font-size:10px;color:var(--mute)}.svc .sh .cf b{display:block;font:800 13px ui-monospace,Consolas,monospace;color:var(--g9)}
.kv{display:grid;grid-template-columns:repeat(3,1fr);gap:9px 16px;padding:11px 13px}.kv .l{font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:var(--mute);font-weight:700}.kv .v{font-weight:600}
.stars{color:var(--au);letter-spacing:2px;font-size:13px}
.leg{display:flex;align-items:center;gap:14px;padding:4px 13px 11px}.leg .c{font:800 20px ui-monospace,Consolas,monospace}.leg .tm{font-size:11px;color:var(--mute)}.leg .ln{flex:1;border-top:2px dotted var(--au);position:relative;height:0}.leg .ln::after{content:"\\2708";position:absolute;left:50%;top:-11px;transform:translateX(-50%);background:#ffffff;padding:0 6px;color:var(--g7);font-size:15px}
.note{background:#f8f8f8;border:1px solid var(--au2);border-radius:9px;padding:9px 12px;margin-top:6px}
.ft{display:flex;gap:18px;align-items:flex-end;margin-top:18px;padding-top:12px;border-top:1px solid var(--line);break-inside:avoid}.ft .tx{flex:1;font-size:10.5px;color:var(--mute);white-space:pre-line}.ft .qr{text-align:center;font-size:8.5px;color:var(--mute)}.ft .qr svg{width:82px;height:82px;display:block}
.cut{text-align:center;color:var(--mute);font-size:10.5px;margin-top:8px}
@media(max-width:820px){.sheet{width:auto;margin:0;min-height:0;padding:16px}.kv{grid-template-columns:1fr 1fr}.meta{grid-template-columns:1fr 1fr}.wm{font-size:22px;letter-spacing:.08em}.hd img{height:54px}.ti{flex-direction:column;align-items:flex-start}.no{text-align:left}}
@media print{body{background:#ffffff}.bar{display:none}.sheet{margin:0;box-shadow:none;width:auto;min-height:0}@page{size:A4;margin:0}}
/* Premium document layout: voucher / receipt screen and A4 print reliability */
.sheet{border-top:5px solid var(--g9);border-radius:3px;box-shadow:0 12px 44px rgba(42,42,42,.13),0 2px 8px rgba(42,42,42,.05)}
.hd{align-items:center;gap:16px;padding-bottom:15px;border-bottom:2px solid var(--g9)}
.hd img{height:66px;max-width:150px;object-fit:contain}
.hd .co{max-width:58%;overflow-wrap:anywhere;font-size:10.5px}
.hd .co b{font-family:Georgia,serif;font-size:18px;letter-spacing:-.02em}
.ti{align-items:center;margin:22px 0 15px;gap:18px}
.ti h1{font-size:27px;letter-spacing:-.025em}
.ti small{font-size:10.5px;line-height:1.5}
.no{min-width:135px;padding:10px 13px;border:1px solid var(--line);border-radius:10px;background:#fcfcfc}
.no .v{font-size:18px;overflow-wrap:anywhere}
.meta{grid-template-columns:repeat(4,minmax(0,1fr));border-color:#e6e6e6;border-radius:11px;background:#fcfcfc}
.meta div{min-width:0;padding:10px 11px;border-color:#ececec}
.meta .l{font-size:8.5px;letter-spacing:.12em}
.meta .v{font-size:11.5px;overflow-wrap:anywhere}
.sheet h2{font-size:9.5px;letter-spacing:.17em;color:#7b7b7b;margin:18px 0 9px}
.sheet table.t{table-layout:auto}
.sheet table.t th{padding:8px 9px;font-size:8.5px;letter-spacing:.095em;background:#f6f6f6;color:#6e6e6e}
.sheet table.t td{padding:8px 9px;font-size:10.5px;overflow-wrap:anywhere;word-break:normal}
.sheet table.t tr{break-inside:avoid}
.svc{border-color:#e7e7e7;border-left-width:3px;border-radius:11px;box-shadow:0 1px 2px rgba(42,42,42,.03)}
.svc .sh{padding:10px 13px;background:#f7f7f7;flex-wrap:wrap}
.svc .sh b{font-size:13px;overflow-wrap:anywhere}
.kv{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 14px;padding:12px 13px}
.kv>div{min-width:0;overflow-wrap:anywhere}
.kv .l{font-size:8px;letter-spacing:.1em}
.kv .v{font-size:10.5px;line-height:1.45}
.leg{gap:12px;padding:5px 13px 12px;break-inside:avoid}
.leg .c{font-size:18px}
.ft{margin-top:20px;padding-top:13px}
.ft .tx{font-size:9.5px;line-height:1.6}
.ft .qr svg{width:76px;height:76px}
.receipt-sheet .meta>div:last-child{background:#f4f4f4}
.receipt-sheet .meta>div:last-child .v{color:var(--g9);font-size:18px;font-weight:800;letter-spacing:-.025em}
.receipt-sheet table.t{margin-top:12px;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.receipt-sheet table.t td{padding:10px 12px}
.wm{max-width:90%;font-size:clamp(18px,2.4vw,28px);letter-spacing:.08em;padding:5px 12px;white-space:nowrap}
@media(max-width:820px){.sheet{border-top-width:4px;border-radius:0;box-shadow:none}.hd{gap:12px;align-items:flex-start}.hd .co{max-width:65%;font-size:10px}.ti{flex-direction:row;align-items:center}.ti h1{font-size:23px}.no{text-align:right;min-width:0}.meta{grid-template-columns:repeat(2,minmax(0,1fr))}.meta div:nth-child(2){border-right:0}.meta div:nth-child(-n+2){border-bottom:1px solid var(--line)}.kv{grid-template-columns:repeat(2,minmax(0,1fr))}.wm{font-size:clamp(16px,3.5vw,22px);border-width:0}}
@media(max-width:520px){.hd{flex-direction:column}.hd img{height:54px}.hd .co{max-width:100%;margin-left:0;text-align:left}.ti{align-items:flex-start;flex-direction:column}.no{text-align:left;width:100%}.meta{grid-template-columns:1fr 1fr}.svc .sh .cf{margin-left:0}.leg{flex-wrap:wrap}.leg .ln{min-width:45px}.leg>div:last-child{min-width:110px!important}.ft{align-items:flex-start}.wm{letter-spacing:.02em}}
@media print{.sheet{width:210mm;min-height:0;margin:0 auto;padding:13mm 14mm 12mm;border-top-width:4mm;border-radius:0;box-shadow:none;overflow:visible}.hd img{height:64px}.ti{flex-direction:row}.meta{grid-template-columns:repeat(4,minmax(0,1fr))}.kv{grid-template-columns:repeat(3,minmax(0,1fr))}.svc,.sheet table.t tr,.ft,.meta{break-inside:avoid}.wm{font-size:22px}@page{size:A4;margin:0}}
/* V12 hotel-voucher manifest: compact, legible and A4-ready */
/*V13*/.hv-sheet{padding:11mm 11mm 9mm;border-top:5px solid var(--g9);overflow:visible}
.hv-top{position:relative}.hv-top .hd{border-bottom:2px solid var(--g9);padding-bottom:9px}.hv-top .hd img{height:58px;max-width:140px}
.hv-doc-title{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:12px 0 9px;padding:8px 12px;background:#f6f6f6;border:1px solid #e6e6e6;border-radius:8px}
.hv-doc-title span{font-size:8px;letter-spacing:.18em;font-weight:800;color:#7b7b7b}.hv-doc-title h1{font:800 21px Georgia,serif;color:var(--g9);margin:0}
.hv-issuer{font-size:9px;color:var(--mute);margin:-3px 0 9px}.hv-refline{font-size:9px;color:var(--mute);text-align:right;margin:-5px 0 8px}
.hv-meta-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--line);border-radius:8px;overflow:hidden;margin:8px 0 11px;background:#ffffff}
.hv-meta-cell{padding:6px 8px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);min-width:0}.hv-meta-cell:nth-child(4n){border-right:0}.hv-meta-cell small{display:block;font-size:7px;letter-spacing:.12em;text-transform:uppercase;font-weight:800;color:var(--mute)}.hv-meta-cell b{display:block;font-size:9px;line-height:1.35;overflow-wrap:anywhere;color:var(--ink)}
.hv-section{margin-top:10px;break-inside:avoid}.hv-section-title{display:flex;align-items:center;gap:7px;padding:6px 8px;background:#f5f5f5;border-left:3px solid var(--au);border-radius:5px 5px 0 0;font-size:9px;font-weight:900;letter-spacing:.1em;text-transform:uppercase;color:var(--g9)}.hv-section-title>span{font:800 8px ui-monospace,monospace;color:#7e7e7e}.hv-section-title small{margin-left:auto;color:var(--mute);font-size:8px;letter-spacing:0;text-transform:none}
.hv-table-wrap{width:100%;overflow:visible;border:1px solid var(--line);border-top:0}.hv-table{table-layout:auto;width:100%;border-collapse:collapse}.hv-table th{padding:5px 5px!important;font-size:6.5px!important;letter-spacing:.055em!important;white-space:normal}.hv-table td{padding:5px 5px!important;font-size:7.5px!important;line-height:1.35;overflow-wrap:anywhere}.hv-table td b{font-size:7.7px}.hv-table tr{break-inside:avoid}.hv-table tfoot td{background:#f5f5f5;font-weight:900;border-top:1px solid var(--line)}.hv-table .hv-num{text-align:center;font-weight:900;white-space:nowrap}.hv-hotel-cell{display:flex;align-items:center;gap:7px;min-width:0}.hv-hotel-cell b{overflow-wrap:anywhere}.hv-hotel-thumb{width:34px;height:30px;object-fit:cover;border-radius:4px;flex:none;border:1px solid #e3e3e3}
.hv-accommodation{min-width:0}.hv-summary{display:flex;gap:0;flex-wrap:wrap;border:1px solid var(--line);border-top:0}.hv-summary span{flex:1;min-width:72px;padding:6px 8px;font-size:7.5px;color:var(--mute);border-right:1px solid var(--line)}.hv-summary b{margin-left:4px;color:var(--g9);font-size:9px}
.hv-note{margin-top:9px;padding:7px 9px;border:1px solid #d9d9d9;background:#fcfcfc;border-radius:6px;font-size:8px}.hv-note p{margin-top:3px;white-space:pre-wrap}
.hv-footer{display:flex;align-items:flex-end;gap:15px;margin-top:13px;padding-top:9px;border-top:1px solid var(--line);break-inside:avoid}.hv-terms{flex:1;min-width:0;white-space:pre-line;color:var(--mute);font-size:7.5px;line-height:1.5}.hv-qr{width:88px;flex:none;text-align:center;color:var(--mute);font-size:7px}.hv-qr svg{width:65px;height:65px;display:block;margin:0 auto 3px}.hv-qr b{display:block;color:var(--g9);font:800 7px ui-monospace,monospace;overflow-wrap:anywhere}.hv-bottomline{text-align:center;padding-top:6px;margin-top:6px;border-top:1px solid #efefef;color:var(--mute);font-size:7px}
@media(max-width:820px){.hv-sheet{padding:16px}.hv-meta-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.hv-meta-cell:nth-child(2n){border-right:0}.hv-meta-cell:nth-child(4n){border-right:0}.hv-table-wrap{overflow-x:auto}.hv-table{min-width:720px}}
@media print{.hv-sheet{width:210mm;min-height:297mm;margin:0 auto;padding:10mm 10mm 8mm;border-top:4mm solid var(--g9);box-shadow:none;border-radius:0}.hv-table-wrap{overflow:visible}.hv-table{min-width:0}.hv-section,.hv-table tr,.hv-meta-grid,.hv-footer{break-inside:avoid}.hv-doc-title{margin:9px 0 7px}.hv-table th{font-size:6.4px!important}.hv-table td{font-size:7.1px!important}.hv-footer{margin-top:10px}.hv-qr svg{width:58px;height:58px}}
/* V13 legibility: larger, readable voucher text */
.hv-meta-cell{padding:8px 10px}.hv-meta-cell small{font-size:9.5px!important;letter-spacing:.08em}.hv-meta-cell b{font-size:12.5px!important;line-height:1.35}
.hv-section-title{font-size:12px!important;padding:8px 10px!important}.hv-section-title>span{font-size:11px!important}.hv-section-title small{font-size:11px!important}
.hv-table th{font-size:9.5px!important;padding:7px 6px!important;letter-spacing:.04em!important;line-height:1.25}.hv-table td{font-size:11.5px!important;padding:7px 6px!important;line-height:1.4}.hv-table td b{font-size:11.5px!important}
.hv-summary span{font-size:11px!important;padding:8px 10px!important}.hv-summary b{font-size:13px!important}
.hv-note{font-size:11.5px!important;padding:9px 11px!important}.hv-terms{font-size:10px!important;line-height:1.55}.hv-qr{width:110px!important;font-size:9.5px!important}.hv-qr svg{width:80px!important;height:80px!important}.hv-qr b{font-size:10px!important}.hv-bottomline{font-size:10px!important}
.hv-hotel-thumb{width:42px!important;height:36px!important}.hv-issuer,.hv-refline{font-size:11px!important}
.hv-doc-title h1{font-size:28px!important}
.bar button,.bar a{font-size:14px!important;padding:10px 16px!important;min-height:42px}
@media print{.hv-meta-cell small{font-size:8.5px!important}.hv-meta-cell b{font-size:10.5px!important}.hv-section-title{font-size:10.5px!important}.hv-table th{font-size:8.5px!important}.hv-table td,.hv-table td b{font-size:10px!important}.hv-summary span{font-size:9.5px!important}.hv-summary b{font-size:11px!important}.hv-note{font-size:10px!important}.hv-terms{font-size:8.5px!important}.hv-qr svg{width:68px!important;height:68px!important}.hv-qr{font-size:8px!important}.hv-bottomline{font-size:8.5px!important}.hv-hotel-thumb{width:34px!important;height:30px!important}}
@media(max-width:820px){.hv-table td{font-size:13px!important}.hv-table th{font-size:10.5px!important}.hv-meta-cell b{font-size:14px!important}}
.sheet table.t td{font-size:12px}.sheet table.t th{font-size:10px}.kv .l{font-size:9.5px!important}.kv .v{font-size:12.5px!important}.meta .l{font-size:9.5px!important}.meta .v{font-size:13px!important}.ft .tx{font-size:10.5px!important}
@media print{.sheet table.t td{font-size:10.5px}.sheet table.t th{font-size:9px}.kv .v{font-size:10.5px!important}.kv .l{font-size:8.5px!important}.meta .v{font-size:11px!important}.ft .tx{font-size:9px!important}}

`;
let HOST = '';
const rememberHost = h => { HOST = h; };
const ogBase = () => (db.settings.baseUrl || process.env.PUBLIC_URL || HOST || '').replace(/\/+$/, '');
/* Link previews (WhatsApp, Facebook, Telegram, X): title, description and the brand image. Private pages stay noindex. */

const DOC_CSS = `<style>
/* Refined document masthead: clear logo, brand and compact contact details */
.hd{display:flex;align-items:center;gap:20px;padding:0 0 15px;border-bottom:2px solid var(--g9)}
.hd img{width:76px;height:76px;max-width:76px;object-fit:contain;flex:none}
.hd .co{margin-left:0;max-width:none;flex:1;text-align:left;font-size:10px;line-height:1.5;color:var(--mute)}
.hd .brandline{display:block!important;width:100%;margin:0 0 9px;line-height:1.2;text-align:left}
.hd .brand-name{display:block!important;width:100%;font:700 22px/1.2 Georgia,serif;color:var(--g9);letter-spacing:-.015em;white-space:normal;margin:0 0 7px!important}
.hd .brand-tagline{display:block!important;width:100%;margin:0!important;padding:0;font:600 11px/1.4 'Manrope','Segoe UI',Arial,sans-serif;letter-spacing:.035em;color:#626262;white-space:normal}
.hd-contacts span{padding-right:3px}
.wm.ok{color:rgba(67,67,67,.43);background:rgba(242,242,242,.08);border-color:rgba(67,67,67,.46)}
.voucher-notes{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
.voucher-notes .vn{display:inline-flex;align-items:center;padding:3px 8px;border:1px solid #dadada;border-radius:999px;background:#f9f9f9;color:#5a5a5a;font:800 8px/1.3 'Manrope',Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase}
.voucher-notes .vn.neutral{border-color:#e2e2e2;background:#f6f6f6;color:#5f5f5f}
.hd-address{font-size:10px;margin-bottom:4px}
.hd-contacts{display:flex;flex-wrap:wrap;gap:4px 17px;font-size:10px;color:#5f5f5f}
.hd-contacts span{white-space:normal;overflow-wrap:anywhere}
.hv-doc-title{padding:8px 0 9px;border:0;border-bottom:1px solid #e8e8e8;border-radius:0;background:transparent;margin:12px 0 9px}
.hv-doc-title span{display:none}
.hv-doc-title h1{font-size:25px;letter-spacing:-.02em}
.hv-top .hd img{height:72px;max-width:150px}
@media(max-width:520px){.hd{align-items:center;flex-direction:row}.hd img{height:60px;width:60px}.hd .co{max-width:none;margin-left:0;text-align:left}.hd .co b{font-size:17px}.hd .brand-name{font-size:17px}.hd .brand-tagline{font-size:10px}.hd-contacts{gap:3px 9px}}

</style>`;

const PRINT_CSS = `<style>
@media print {
  html, body { width:100% !important; min-height:0 !important; margin:0 !important; padding:0 !important; overflow:visible !important; background:#ffffff !important; }
  body { -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; }
  .bar, .no-print { display:none !important; }
  .sheet, .hv-sheet, .receipt-sheet { box-shadow:none !important; overflow:visible !important; }
  .hv-table-wrap { overflow:visible !important; }
  .hv-table { width:100% !important; min-width:0 !important; }
  .hv-table thead { display:table-header-group; }
  .hv-table tfoot { display:table-footer-group; }
  .hv-table tr, .sheet table.t tr, .hv-meta-grid, .hv-footer, .receipt-grid, .receipt-card, .ft { break-inside:avoid !important; page-break-inside:avoid !important; }
  .hv-section-title { break-after:avoid; page-break-after:avoid; }
  a { color:inherit !important; text-decoration:none !important; }
}
</style>`;
const PRINT_JS = `<script>
(function(){
  window.tusCopy = function(btn){
    var text = btn.getAttribute('data-copy') || location.href, label = btn.textContent;
    var done = function(ok){ btn.textContent = ok ? 'Link copied \u2713' : 'Copy failed'; setTimeout(function(){ btn.textContent = label; }, 1800); };
    var legacy = function(){ try { var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly',''); ta.style.cssText='position:fixed;top:0;left:0;opacity:0;font-size:16px'; document.body.appendChild(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); var ok = document.execCommand('copy'); document.body.removeChild(ta); if (!ok) window.prompt('Copy this link:', text); done(ok); } catch(e) { window.prompt('Copy this link:', text); done(false); } };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function(){ done(true); }, legacy); else legacy();
  };
  window.tusDownloadPdf = function(btn){ if (window.tusSavePdf) return window.tusSavePdf(btn); return window.tusPrintPdf(btn); };
  window.tusPrintPdfNative = function(){ return window.tusPrintPdf(); };
  window.tusPrintPdf = function(btn){
    try { var t = document.querySelector('.bar b'); if (t && t.textContent) document.title = t.textContent.replace(/[^\w .\-]+/g,' ').replace(/\s+/g,' ').trim(); } catch(e){}
    var go = function(){ try { window.focus(); } catch(e){} try { window.print(); } catch(e) { try { var w = window.open(location.href, '_blank'); if (w) w.addEventListener('load', function(){ w.print(); }); } catch(e2){} } };
    var pending = Array.prototype.slice.call(document.images || []).filter(function(i){ return !i.complete; });
    if (!pending.length) return go();
    var left = pending.length, done = false, fin = function(){ if (done) return; done = true; go(); };
    pending.forEach(function(i){ var d = function(){ if (--left <= 0) fin(); }; i.addEventListener('load', d, {once:true}); i.addEventListener('error', d, {once:true}); });
    setTimeout(fin, 1500);
  };
  document.addEventListener('keydown', function(e){ if ((e.ctrlKey||e.metaKey) && (e.key==='p'||e.key==='P')) { /* native print only; never auto-download */ } });
})();
</script><script src="/pdf-dl.js"></script>`;

const page = (title, body, extraHead = '', desc = '', neutral = false) => {
  if (neutral) return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><link rel="icon" href="data:,"><style>${CSS}</style>${DOC_CSS}${PRINT_CSS}${extraHead}</head><body>${body}${PRINT_JS}</body></html>`;
  const c = db.settings.company || {}, b = ogBase(), name = c.name || 'The Umrah Store', d = desc || (c.tagline || 'Premium Islamic Travel') + ' - Umrah packages, flights, visas and transport.', img = b ? b + '/brand/og-image.jpg' : '/brand/og-image.jpg', full = title.includes(name) ? title : title + ' | ' + name;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(full)}</title>
<meta name="description" content="${esc(d)}"><meta name="theme-color" content="#303030"><meta property="og:type" content="website"><meta property="og:site_name" content="${esc(name)}"><meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(d)}"><meta property="og:image" content="${esc(img)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(full)}"><meta name="twitter:description" content="${esc(d)}"><meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="/brand/favicon.ico" sizes="any"><link rel="apple-touch-icon" href="/brand/icon-180.png"><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'"><noscript><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&display=swap" rel="stylesheet"></noscript><style>${CSS}</style>${DOC_CSS}${PRINT_CSS}${extraHead}</head><body>${body}${PRINT_JS}</body></html>`;
};

const letterhead = () => {
  const c = db.settings.company || {};
  const address = String(c.address || '').trim();
  const cleanAddress = address && !/^branches?\s*:/i.test(address) && !/\bbranches?\b/i.test(address) ? address : '';
  const contacts = [c.phone, c.email, c.website].filter(Boolean).map(v => `<span>${esc(v)}</span>`).join('');
  return `<div class="hd"><img src="${logoUrl()}" alt="${esc(c.name || 'Company logo')}"><div class="co"><div class="brandline"><div class="brand-name">${esc(c.name || 'The Umrah Store')}</div>${c.tagline ? `<div class="brand-tagline">${esc(c.tagline)}</div>` : ''}</div>${cleanAddress ? `<div class="hd-address">${esc(cleanAddress)}</div>` : ''}${contacts ? `<div class="hd-contacts">${contacts}</div>` : ''}</div></div>`;
};
const kv = (l, v) => (v || v === 0 ? `<div><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div></div>` : '');
const stars = n => (n ? `<span class="stars">${'&#9733;'.repeat(Math.min(7, +n))}</span>` : '');

function svcBlock(s) {
  const d = s.d || {}, conf = s.conf ? `<div class="cf">Confirmation No.<b>${esc(s.conf)}</b></div>` : '';
  const head = (ty, title, extra = '') => `<div class="sh"><span class="ty">${ty}</span><b>${esc(title)}</b>${extra}${conf}</div>`;
  if (s.type === 'hotel') {
    const n = nights(d.cin || s.from, d.cout || s.to);
    return `<div class="svc">${head('Hotel', d.hotel || s.title, d.stars ? ' ' + stars(d.stars) : '')}<div class="kv">${kv('City', d.city)}${kv('Check-in', fd(d.cin || s.from))}${kv('Check-out', fd(d.cout || s.to))}${kv('Nights', n || '')}${kv('Room type', d.room)}${kv('Rooms', d.rooms)}${kv('Meal plan', d.meal)}${kv('Distance', d.dist)}${kv('Guests', d.guests || '')}</div></div>`;
  }
  if (s.type === 'transport') return `<div class="svc">${head('Transport', s.title)}<div class="kv">${kv('Route', d.route)}${kv('Vehicle', d.vehicle)}${kv('Date', fd(d.date || s.from))}${kv('Pick-up time', d.time)}${kv('Pick-up', d.pickup)}${kv('Drop-off', d.drop)}${kv('Passengers', s.qty)}</div></div>`;
  if (s.type === 'visa') return `<div class="svc">${head('Visa', s.title)}<div class="kv">${kv('Visa type', d.vtype)}${kv('Entry', d.entry)}${kv('Validity', d.duration)}${kv('Applicants', s.qty)}${kv('Reference', d.ref)}</div></div>`;
  if (s.type === 'flight') {
    const leg = (t, f, dt, a, b, dp, ar) => `<div class="leg"><div><div class="c">${esc(a)}</div><div class="tm">${esc(dp)}</div></div><div class="ln"></div><div style="text-align:right"><div class="c">${esc(b)}</div><div class="tm">${esc(ar)}</div></div><div style="min-width:150px;font-size:11px"><b>${esc(t)}</b> ${esc(f)}<br>${esc(fd(dt))}</div></div>`;
    return `<div class="svc">${head('Flight', s.title)}<div class="kv">${kv('Airline', d.airline)}${kv('PNR', d.pnr)}${kv('Class', d.cls)}${kv('Baggage', d.bag)}${kv('Passengers', s.qty)}</div>${d.from ? leg('Outbound', d.fno || '', d.date || s.from, d.from, d.to, d.dep || '', d.arr || '') : ''}${d.rfrom || d.rfno ? leg('Return', d.rfno || '', d.rdate || s.to, d.rfrom || d.to, d.rto || d.from, d.rdep || '', d.rarr || '') : ''}</div>`;
  }
  if (s.type === 'package') {
    const o = d.out, i = d.inb, leg = (t, f) => (f && f.from ? `<div class="leg"><div><div class="c">${esc(f.from)}</div><div class="tm">${esc(f.dt)}</div></div><div class="ln"></div><div style="text-align:right"><div class="c">${esc(f.to)}</div><div class="tm">${esc(f.at)}</div></div><div style="min-width:150px;font-size:11px"><b>${t}</b> ${esc(f.fn)}<br>${esc(fd(f.date))}${f.bag ? '<br>Baggage ' + esc(f.bag) + ' kg' : ''}</div></div>` : '');
    return `<div class="svc">${head('Package', s.title)}<div class="kv">${kv('Airline', d.airline)}${kv('Room type', d.room)}${kv('Group', d.code)}${kv('Makkah', d.makkah ? d.makkah + ' - ' + (d.mkn || '') + ' nights' : '')}${kv('Madinah', d.madinah ? d.madinah + ' - ' + (d.mdn || '') + ' nights' : '')}${kv('Distance', [d.mkd && 'Makkah ' + d.mkd, d.mdd && 'Madinah ' + d.mdd].filter(Boolean).join(' / '))}</div>${leg('Outbound', o)}${leg('Return', i)}</div>`;
  }
  return `<div class="svc">${head('Service', s.title)}<div class="kv">${kv('Details', d.desc)}${kv('Date', fd(s.from))}${kv('Quantity', s.qty)}</div></div>`;
}

const TITLES = { all: 'Booking Voucher', hotel: 'Hotel Voucher', transport: 'Transport Voucher', flight: 'Flight Itinerary', visa: 'Visa Voucher', package: 'Package Voucher', other: 'Service Voucher', custom: '' };

const isAgentParty = p => !!p && p.kind === 'agent';
const RV_DEFAULT_RULES = ['For Male & Female Sharing, the Accommodations Will Be Gender Wise', 'Cancellation Policy: Hotels are Non-Changeable & Non-Refundable, No Cancellation or Amendment will be Accepted.', 'All Unpaid/Tentative Reservations will be auto expired after 24 Hours.', 'Hotel Check In Time: 04:00 PM', 'Hotel Check Out Time: 12:00 PM'];
const RV_CSS = `<style>
.rv{box-sizing:border-box;position:relative;width:210mm;margin:18px auto;background:#ffffff;color:#000000;padding:10mm 10mm 8mm;font:11px/1.35 Arial,Helvetica,sans-serif;box-shadow:0 6px 30px rgba(0,0,0,.12)}
.rv *{box-sizing:border-box}
.rv .wm{color:rgba(0,0,0,.10)!important;border-color:rgba(0,0,0,.22)!important;background:none!important}
.rv-co{text-align:center;font:700 16px Arial,Helvetica,sans-serif;margin:1mm 0 5mm}.rv-co small{display:block;font:400 10px Arial,Helvetica,sans-serif;margin-top:2px}
.rv-title{text-align:center;margin-bottom:4mm}.rv-title span{display:inline-block;border:1px solid #000000;padding:3px 16px;font-size:15px}
.rv-pend{text-align:center;font:700 10.5px Arial;margin:-1mm 0 3mm;letter-spacing:.04em}
.rv table{width:100%;border-collapse:collapse}
.rv td,.rv th{border:1px solid #000000;padding:2px 4px;font-size:10.5px;text-align:left;vertical-align:middle;color:#000000;background:#ffffff}
.rv th{font-weight:400}.rv td.l{white-space:nowrap}
.rv .rvs{margin-top:3mm}.rv .rvs>.rvc{border:1px solid #000000;border-bottom:0;text-align:center;font-weight:700;padding:2px 4px;font-size:11px}
.rv .rvsum{font-size:9.5px;margin-top:1px}.rv .rvsum span{margin-right:12px}
.rv .rvt{text-align:right;margin-top:1px;font-size:10.5px}.rv .rvt b{display:inline-block;border:1px solid #000000;min-width:22px;text-align:center;padding:0 4px;margin-left:4px}
.rv .rvd{display:flex;gap:4mm;align-items:flex-start;margin-top:3mm}.rv .rvd .rvtb{flex:1;min-width:0}.rv .rvd .rvtb table th,.rv .rvd .rvtb table td{font-size:9.5px}
.rv .rvd .rvc{text-align:center;font-weight:700;border:1px solid #000000;border-bottom:0;padding:2px;font-size:10.5px}
.rv .rvtbs{display:flex;gap:4mm}.rv .rvtbs>.rvtb{flex:1}.rv td{overflow-wrap:anywhere}.rv .rvd td{white-space:nowrap}.rv .rvqr{width:27mm;flex:none;text-align:center}.rv .rvqr svg{width:27mm;height:27mm;display:block}.rv .rvqr small{display:block;font-size:8px;margin-top:1px}
.rv .rvn{margin-top:3mm;font-size:11px}
.rv ul.rvr{margin:3mm 0 0 6mm;padding:0;font:12px/1.5 'Times New Roman',Times,serif}
.rv tr{break-inside:avoid;page-break-inside:avoid}.rv .sec,.rv .dep,.rv ul.rvr{break-inside:avoid;page-break-inside:avoid}
@media screen and (max-width:820px){.rv{width:auto;margin:0;padding:14px;box-shadow:none}.rv .rvd{flex-direction:column}.rv .rvs{overflow-x:auto}}
@media print{html,body{background:#ffffff!important}.rv{width:auto!important;margin:0!important;padding:0!important;box-shadow:none!important;min-height:0!important}@page{size:A4;margin:10mm}}
</style>`;
function hotelVoucherBody(v, b, c, pty, qr, wm, st, url, neutral) {
  const m = b.voucherMeta || {}, svcs = v.kind === 'hotel' ? b.services.filter(s => s.type === 'hotel' && (!v.sid || s.id === v.sid)) : b.services;
  const hotels = svcs.filter(s => s.type === 'hotel'), flights = svcs.filter(s => s.type === 'flight'), other = svcs.filter(s => !['hotel', 'flight'].includes(s.type));
  const pax = b.pax || [], count = k => pax.filter(x => x.t === k).length;
  const num = (x, d) => (+x > 0 ? +x : d);
  const adults = num(m.adults, count('Adult')), children = num(m.children, count('Child')), infants = num(m.infants, count('Infant'));
  const totalBeds = num(m.totalBeds, pax.filter(x => x.beds !== false).length);
  const totalNights = hotels.reduce((a, s) => a + (nights(s.d && s.d.cin || s.from, s.d && s.d.cout || s.to) || +(s.d && s.d.nights) || 0), 0);
  const dShort = x => { if (!x) return ''; const [y, mo, d] = String(x).slice(0, 10).split('-'); return d && mo && y ? `${d}/${mo}/${y.slice(-2)}` : String(x); };
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const dm = (x, t) => { if (!x) return t || ''; const [, mo, d] = String(x).slice(0, 10).split('-'); return (d && mo ? `${d}-${MON[+mo - 1] || ''}` : '') + (t ? ' ' + t : ''); };
  const cell = (l, val) => `<td class="l">${esc(l)}</td><td>${esc(val === undefined || val === null ? '' : val)}</td>`;
  const grid = `<table class="rvg"><tr>${cell('IATA:', m.iata)}${cell('Voucher No:', m.supplierVoucherNo || v.no)}${cell('Branch:', m.branch)}</tr><tr>${cell('Saudi Company:', m.saudiCompany)}${cell('Date:', dShort(m.voucherDate || v.createdAt))}<td colspan="2"></td></tr><tr>${cell('Package:', m.packageName || b.category)}${cell('Manual No:', m.manualNo)}${cell('Group #:', m.groupNo)}</tr><tr>${cell('Family Head:', m.familyHead || (pax[0] && pax[0].n))}${cell('Total PAX:', m.totalPax || pax.length)}${cell('Whatsapp:', m.whatsapp)}</tr></table>`;
  const paxRows = pax.map(x => `<tr><td>${esc(x.n)}</td><td>${x.g === 'F' ? 'Female' : 'Male'}</td><td>${esc(x.pp)}</td><td>${esc(x.t || 'Adult')}</td><td>${x.beds === false ? 'No' : 'Yes'}</td><td>${esc(x.visaNo || '')}</td><td>${esc(x.pnr || '')}</td></tr>`).join('');
  const hotelRows = hotels.map(s => { const d = s.d || {}, n = nights(d.cin || s.from, d.cout || s.to) || (+d.nights || 0); return `<tr><td>${esc(d.hotel || s.title)}</td><td>${esc(d.confirm || s.conf || '')}</td><td>${esc(d.city || '')}</td><td>${esc(d.room || '')}</td><td>${esc(d.meal || '')}</td><td>${esc(dShort(d.cin || s.from))}</td><td>${esc(dShort(d.cout || s.to))}</td><td>${n || ''}</td></tr>`; }).join('');
  const svcRows = other.map(s => { const d = s.d || {}; return `<tr><td>${esc(s.title || d.route || s.type)}</td><td>${esc(d.vehicle || d.vtype || s.type)}</td><td>${esc(s.conf || '')}</td></tr>`; }).join('');
  const outRows = flights.map(s => { const d = s.d || {}; return d.fno || d.from || d.to ? `<tr><td>${esc(d.fno || '')}</td><td>${esc(((d.from || '') + (d.to ? '-' + d.to : '')))}</td><td>${esc(dm(d.date || s.from, d.dep))}</td><td>${esc(dm(d.date || s.from, d.arr))}</td></tr>` : ''; }).join('');
  const retRows = flights.map(s => { const d = s.d || {}; return d.rfno || d.rfrom || d.rto ? `<tr><td>${esc(d.rfno || '')}</td><td>${esc(((d.rfrom || d.to || '') + ((d.rto || d.from) ? '-' + (d.rto || d.from) : '')))}</td><td>${esc(dm(d.rdate || s.to, d.rdep))}</td><td>${esc(dm(d.rdate || s.to, d.rarr))}</td></tr>` : ''; }).join('');
  const flightTbl = (cap, rows) => `<div class="rvtb"><div class="rvc">${cap}</div><table><thead><tr><th>Flight</th><th>Sector</th><th>Departure</th><th>Arrival</th></tr></thead><tbody>${rows || '<tr><td>&nbsp;</td><td></td><td></td><td></td></tr>'}</tbody></table></div>`;
  const approved = b.status === 'Confirmed';
  const head = neutral ? esc((pty && (pty.company || pty.name)) || '') : `${esc(c.name || '')}${[c.phone, c.website].filter(Boolean).length ? `<small>${esc([c.phone, c.website].filter(Boolean).join(' · '))}</small>` : ''}`;
  const custom = neutral ? [] : String([c.terms, c.footer].filter(Boolean).join('\n')).split(/\n+/).map(x => x.trim()).filter(Boolean);
  const rules = custom.length ? custom : RV_DEFAULT_RULES;
  const title = neutral ? 'Hotel Voucher ' + v.no : 'Hotel Voucher · ' + b.no;
  return `<div class="bar"><b>${esc(title)}</b><button type="button" class="pri" onclick="window.tusDownloadPdf(this)">Download PDF</button><button type="button" data-copy="${esc(url)}" onclick="window.tusCopy(this)">Copy link</button><a target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Hotel Voucher ' + (neutral ? v.no : b.no) + ' - ' + url)}">Share on WhatsApp</a></div>
<main class="rv">${wm}<div class="rv-co">${head}</div><div class="rv-title"><span>Hotel Voucher</span></div>${approved || b.status === 'Cancelled' ? '' : '<div class="rv-pend">PENDING APPROVAL &middot; NOT VALID FOR TRAVEL</div>'}
${grid}
<div class="rvs"><div class="rvc">Pilgrims Details</div><table><thead><tr><th>Mutamer Name</th><th>Gender</th><th>PPNO</th><th>PAX</th><th>Beds</th><th>Visa Number</th><th>PNR</th></tr></thead><tbody>${paxRows}</tbody></table><div class="rvsum"><span>Adults: ${adults}</span><span>Childs: ${children}</span><span>Infants: ${infants}</span><span>Total PAX: ${pax.length}</span><span>Total BEDS: ${totalBeds}</span></div></div>
<div class="rvs"><div class="rvc">Accommodation Details:</div><table><thead><tr><th>Hotel Name</th><th>Confirm No</th><th>City</th><th>Room Type</th><th>Meal Plan</th><th>Check In</th><th>Checkout</th><th>Nights</th></tr></thead><tbody>${hotelRows || '<tr><td colspan="8">&nbsp;</td></tr>'}</tbody></table><div class="rvt">Total Nights:<b>${totalNights || ''}</b></div></div>
${other.length ? `<div class="rvs"><div class="rvc">Transport / Services</div><table><thead><tr><th>Name</th><th>Type</th><th>BRN</th></tr></thead><tbody>${svcRows}</tbody></table></div>` : ''}
<div class="rvd">${flights.length ? `<div class="rvtb rvtbs">${flightTbl('Departure from Pakistan to KSA', outRows)}${flightTbl('Departure from KSA to Pakistan', retRows)}</div>` : '<div class="rvtb"></div>'}<div class="rvqr">${qr}<small>${esc(v.no)}</small></div></div>
${b.notes ? `<div class="rvn"><b>Note:</b> ${esc(b.notes)}</div>` : ''}
<ul class="rvr">${rules.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
${approved || b.status === 'Cancelled' ? '' : `<div class="rvn"><b>This voucher is not valid for travel until approved.</b></div>`}</main>`;
}

function voucherStatusNotes(b) {
  const notes = [], total = Math.max(0, Number(L.bookingSell(b)) || 0);
  const paid = db.payments.filter(p => p.bookingId === b.id && p.dir !== 'out' && p.status === 'Approved').reduce((n, p) => n + (Number(p.amt) || 0), 0);
  if (total > 0 && paid + 0.5 < total) notes.push('Payment Pending');
  const serviceLabels = { visa: 'Visa Pending', hotel: 'Hotel Pending', flight: 'Flight Pending', transport: 'Transport Pending', package: 'Package Pending' };
  for (const s of (b.services || [])) {
    if (s.cs !== 'Confirmed' && serviceLabels[s.type] && !notes.includes(serviceLabels[s.type])) notes.push(serviceLabels[s.type]);
  }
  if (!notes.length && b.status !== 'Confirmed' && b.status !== 'Cancelled') notes.push('Approval Pending');
  return notes.slice(0, 3);
}

async function voucherHtml(v, req) {
  const b = db.bookings.find(x => x.id === v.bookingId); if (!b) return null;
  const c = db.settings.company, pty = party(b.partyId), url = origin(req) + '/v/' + v.token;
  const approved = b.status === 'Confirmed', cancelled = b.status === 'Cancelled';
  let svcs = v.kind === 'all' ? b.services : v.kind === 'custom' ? [] : b.services.filter(s => (v.sid ? s.id === v.sid : s.type === v.kind));
  const title = v.kind === 'custom' ? (v.custom.title || 'Voucher') : ((v.kind === 'all' || v.kind === 'hotel') ? 'Hotel Voucher' : TITLES[v.kind]);
  const qr = await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
  const neutral = isAgentParty(pty);
  const wm = cancelled ? '<div class="wm cx">CANCELLED</div>' : approved ? '' : '<div class="wm">PENDING · NOT FOR TRAVEL</div>';
  const notes = cancelled ? [] : voucherStatusNotes(b);
  const noteHtml = notes.length ? `<div class="voucher-notes">${notes.map((x, i) => `<span class="vn ${i === 2 ? 'neutral' : ''}">${esc(x)}</span>`).join('')}</div>` : '';
  const st = (cancelled ? '<span class="st cx">Cancelled</span>' : approved ? '<span class="st ok">Approved</span>' : '<span class="st pe">Pending approval</span>') + noteHtml;
  const custom = v.kind === 'custom' ? `<h2>Details</h2><table class="t"><tbody>${v.custom.rows.map(r => `<tr><td style="width:32%;color:var(--mute);font-weight:700">${esc(r.k)}</td><td>${esc(r.v)}</td></tr>`).join('')}</tbody></table>${v.custom.notes ? `<div class="note">${esc(v.custom.notes)}</div>` : ''}` : '';
  if (v.kind === 'all' || v.kind === 'hotel') return neutral ? page(title + ' ' + v.no, hotelVoucherBody(v, b, c, pty, qr, wm, st, url, true), RV_CSS, 'Hotel voucher.', true) : page(title + ' ' + b.no, hotelVoucherBody(v, b, c, pty, qr, wm, st, url, false), RV_CSS, 'Hotel voucher for booking ' + b.no + '.');
  const body = `<div class="bar"><b>${esc(title)} &middot; ${esc(neutral ? v.no : b.no)}</b><button type="button" class="pri" onclick="window.tusDownloadPdf(this)">Download PDF</button><button type="button" data-copy="${esc(url)}" onclick="window.tusCopy(this)">Copy link</button><a target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(title + ' ' + b.no + ' - ' + url)}">Share on WhatsApp</a></div>
<div class="sheet">${wm}${neutral ? `<div class="hd" style="justify-content:center;border:0"><div class="co" style="text-align:center;margin:0"><b style="font-size:20px;color:#000000">${esc((pty && (pty.company || pty.name)) || '')}</b></div></div>` : letterhead()}
<div class="ti"><div><h1>${esc(title)}</h1><small>Issued ${esc(fdt(v.createdAt))} &middot; Voucher ${esc(v.no)}</small>${st}</div><div class="no"><div class="l">Booking number</div><div class="v">${esc(neutral ? v.no : b.no)}</div></div></div>
<div class="meta"><div><div class="l">Booked by</div><div class="v">${esc(pty ? pty.name : '')}</div></div><div><div class="l">Category</div><div class="v">${esc(b.category)}</div></div><div><div class="l">Travel from</div><div class="v">${esc(fd(b.from) || '-')}</div></div><div><div class="l">Travel to</div><div class="v">${esc(fd(b.to) || '-')}</div></div></div>
<h2>Travellers (${b.pax.length})</h2><table class="t"><thead><tr><th style="width:28px">#</th><th>Name</th><th>Passport no.</th><th>Type</th><th>Nationality</th></tr></thead><tbody>${b.pax.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.n)}</b></td><td style="font-family:ui-monospace,Consolas,monospace">${esc(x.pp)}</td><td>${esc(x.t)}</td><td>${esc(x.nat)}</td></tr>`).join('')}</tbody></table>
${svcs.length ? '<h2>Services</h2>' + svcs.map(svcBlock).join('') : ''}${custom}
${b.notes ? `<h2>Notes</h2><div class="note">${esc(b.notes)}</div>` : ''}
<div class="ft"><div class="tx">${esc(neutral ? '' : [c.terms, c.footer].filter(Boolean).join('\n\n'))}${approved ? '' : (neutral ? 'This voucher is not valid for travel until it is approved.' : '\n\nThis voucher is not valid for travel until it is approved by ' + esc(c.name) + '.')}</div><div class="qr">${qr}<div>Scan to verify</div></div></div></div>`;
  return neutral ? page(title + ' ' + v.no, body, '<style>.sheet,.sheet *{color:#000000!important}.sheet{border-top:0!important;box-shadow:none}.sheet .wm{color:rgba(0,0,0,.10)!important;border-color:rgba(0,0,0,.2)!important}.sheet .st{display:none}@media print{.sheet{min-height:0!important}}</style>', 'Travel voucher.', true) : page(title + ' ' + b.no, body, '<style>@media print{.sheet{min-height:0!important}}</style>', 'Your travel voucher from ' + (db.settings.company.name || 'The Umrah Store') + '. Open the link to view, print or share it.');
}

async function receiptHtml(p, req) {
  const pty = party(p.partyId), c = db.settings.company || {}, refund = !!p.refund, outMoney = p.dir === 'out', sup = outMoney && !refund, ok = p.status === 'Approved';
  const docTitle = refund ? (outMoney ? 'Refund Receipt' : 'Refund Voucher') : (sup ? 'Payment Voucher' : 'Payment Receipt');
  const partyLabel = refund ? (outMoney ? 'Refunded to' : 'Refund received from') : (sup ? 'Paid to' : 'Received from');
  const amountLabel = refund ? (outMoney ? 'Total amount refunded' : 'Total amount received back') : (sup ? 'Total amount paid' : 'Total amount received');
  const thermal = String((req.query || {}).format || '').toLowerCase() === 'thermal';
  const url = origin(req) + '/receipt/' + p.id;
  const amount = p.currency === 'SAR' && p.currencyAmount != null
    ? 'SAR ' + (+p.currencyAmount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : money(p.amt);
  const ledger = p.currency === 'SAR' ? `<small>Ledger equivalent: ${money(p.amt)} · FX 1 SAR = PKR ${(+p.currencyFxRate || 0).toLocaleString('en-US', { maximumFractionDigits: 3 })}</small>` : '';
  const bookingNo = p.bookingId ? ((db.bookings.find(b => b.id === p.bookingId) || {}).no || '') : '';
  if (thermal) {
    const thermalCss = `<style>
      body{background:#ffffff;color:#111111;font:11px/1.4 Arial,sans-serif}.bar{position:static;padding:8px;justify-content:center}.bar b{display:none}.bar a{display:none}
      .receipt-thermal{width:76mm;max-width:100%;margin:0 auto;padding:2mm 2.5mm;background:#ffffff;color:#111111;box-shadow:none;border:0;min-height:0;border-radius:0;font:11px/1.4 Arial,sans-serif}
      .rt-brand{text-align:center;border-bottom:1px dashed #222;padding-bottom:7px;margin-bottom:8px}.rt-brand img{width:auto;height:44px;max-width:120px;object-fit:contain}.rt-brand b{display:block;font-size:15px;margin-top:3px}.rt-brand small{display:block;color:#444444}
      .rt-title{text-align:center;font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;margin:8px 0}.rt-no{text-align:center;font-size:12px;font-weight:700;margin-bottom:7px}
      .rt-status{text-align:center;border:1px solid #333333;padding:3px 7px;font-size:10px;font-weight:700;letter-spacing:.08em;margin:6px 0 9px}
      .rt-row{display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px dotted #bbb}.rt-row.method b{font-size:12px;text-transform:uppercase}.rt-row span:first-child{color:#444444}.rt-row b{text-align:right;overflow-wrap:anywhere}
      .rt-amount{border:1.5px solid #111111;text-align:center;padding:9px 5px;margin:10px 0}.rt-amount small{display:block;font-size:9px}.rt-amount b{font-size:20px}
      .rt-note{padding:6px 0;white-space:pre-wrap;overflow-wrap:anywhere}.rt-foot{text-align:center;border-top:1px dashed #222;padding-top:8px;margin-top:10px;font-size:10px}
      .no-print{display:none!important}@media print{.bar{display:none!important}.receipt-thermal{width:76mm;max-width:none;margin:0;padding:1mm 2mm;box-shadow:none}@page{size:80mm auto;margin:2mm}}
    </style>`;
    const body = `<div class="bar"><b>Thermal receipt ${esc(p.id)}</b><button class="pri" onclick="window.tusPrintPdf()">Print mini receipt</button><a href="/receipt/${esc(p.id)}">Full receipt</a></div>
      <main class="receipt-thermal">
        <div class="rt-brand"><img src="${logoUrl()}" alt=""><b>${esc(c.name || 'The Umrah Store')}</b>${c.phone ? `<small>${esc(c.phone)}</small>` : ''}${c.website ? `<small>${esc(c.website)}</small>` : ''}</div>
        <div class="rt-title">${docTitle}</div><div class="rt-no">${esc(p.id)}</div>
        <div class="rt-status">${esc(String(p.status || 'Pending').toUpperCase())}${ok ? '' : ' · NOT APPROVED'}</div>
        <div class="rt-row"><span>${partyLabel}</span><b>${esc(pty ? pty.name : '')}</b></div>
        <div class="rt-row"><span>Date</span><b>${esc(fd(p.date))}</b></div>
        <div class="rt-row method"><span>Payment method</span><b>${esc(p.method || 'Not specified')}</b></div>
        ${p.ref ? `<div class="rt-row"><span>Reference</span><b>${esc(p.ref)}</b></div>` : ''}
        ${p.bankName ? `<div class="rt-row"><span>Paid via</span><b>${esc(p.bankName)}</b></div>` : ''}${bookingNo ? `<div class="rt-row"><span>Booking</span><b>${esc(bookingNo)}</b></div>` : ''}
        <div class="rt-amount"><small>${esc(amountLabel.toUpperCase())}</small><b>${esc(amount)}</b>${ledger}</div>
        ${p.note ? `<div class="rt-note"><b>Note:</b> ${esc(p.note)}</div>` : ''}
        <div class="rt-row"><span>Recorded by</span><b>${esc(p.by || '')}</b></div>
        <div class="rt-foot">${esc(c.footer || 'Thank you for your business.')}<br>${esc(c.name || 'The Umrah Store')}</div>
      </main>`;
    return page('Mini receipt ' + p.id, body, thermalCss, 'Compact thermal receipt.');
  }
  const receiptCss = `<style>
    .receipt-sheet{min-height:0;padding:13mm 14mm 12mm}.receipt-sheet .hd{margin-bottom:21px}.receipt-hero{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;margin:16px 0 22px}.receipt-hero h1{font:800 29px Georgia,serif;color:var(--g9);letter-spacing:-.02em}.receipt-hero p{color:var(--mute);margin-top:4px}.receipt-ref{text-align:right;padding:11px 14px;border:1px solid var(--line);border-radius:12px;background:#fbfbfb;min-width:150px}.receipt-ref small{display:block;color:var(--mute);font-size:9px;letter-spacing:.15em;text-transform:uppercase}.receipt-ref b{font:800 17px ui-monospace,Consolas,monospace;display:block;overflow-wrap:anywhere;margin-top:4px}.receipt-status{display:inline-flex;margin-top:10px;padding:5px 10px;border-radius:99px;font-size:9px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;background:${ok ? '#e2f4ea' : '#fff2e9'};color:${ok ? '#0f7a4f' : '#a33a17'}}
    .receipt-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:18px 0}.receipt-card.method{background:#f4f4f4;border-color:#dcdcdc}.receipt-card.method b{color:#414141;font-size:14px}.receipt-card{padding:12px 14px;border:1px solid #e7e7e7;border-radius:12px;background:#fcfcfc;min-width:0}.receipt-card small{display:block;color:var(--mute);font-size:8.5px;letter-spacing:.13em;text-transform:uppercase;font-weight:800}.receipt-card b{display:block;margin-top:4px;font-size:12px;overflow-wrap:anywhere}.receipt-amount{margin:20px 0;padding:20px 22px;border-radius:15px;background:linear-gradient(130deg,#2a2a2a,#4e4e4e);color:#ffffff;position:relative;overflow:hidden}.receipt-amount:after{content:'';position:absolute;width:180px;height:180px;border:1px solid rgba(255,255,255,.12);border-radius:50%;right:-45px;top:-95px}.receipt-amount small{display:block;font-size:9px;letter-spacing:.16em;color:#e5e5e5;font-weight:800;text-transform:uppercase}.receipt-amount b{display:block;font:800 31px Georgia,serif;margin-top:4px}.receipt-amount em{display:block;font-style:normal;font-size:10px;color:#e1e1e1;margin-top:6px}.receipt-details{border:1px solid var(--line);border-radius:12px;overflow:hidden;margin-top:18px}.receipt-details table{margin:0}.receipt-details td:first-child{width:30%;color:var(--mute);font-weight:700}.receipt-foot{margin-top:28px;padding-top:14px;border-top:1px solid var(--line);display:flex;justify-content:space-between;gap:16px;color:var(--mute);font-size:10px}.receipt-watermark{position:absolute;left:50%;top:52%;transform:translate(-50%,-50%) rotate(-23deg);font-size:28px;letter-spacing:.14em;font-weight:800;color:rgba(180,35,24,.075);white-space:nowrap;pointer-events:none}
    @media(max-width:700px){.receipt-sheet{padding:16px}.receipt-hero{flex-direction:column}.receipt-ref{text-align:left}.receipt-grid{grid-template-columns:1fr 1fr}.receipt-amount b{font-size:25px}}
    @media print{.receipt-sheet{padding:13mm 14mm 12mm}.receipt-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.receipt-hero{flex-direction:row}.receipt-ref{text-align:right}}
  </style>`;
  const body = `<div class="bar"><b>${esc(docTitle)} ${esc(p.id)}</b><button type="button" class="pri" onclick="window.tusDownloadPdf(this)">Download PDF</button><a target="_blank" href="/receipt/${esc(p.id)}?format=thermal">Mini printer receipt</a></div>
    <main class="sheet receipt-sheet">${ok ? '' : `<div class="receipt-watermark">PENDING</div>`}${letterhead()}
      <div class="receipt-hero"><div><h1>${docTitle}</h1><p>Official transaction record · ${esc(fdt(p.created || p.date))}</p><span class="receipt-status">${esc(p.status || 'Pending')}</span></div><div class="receipt-ref"><small>Receipt reference</small><b>${esc(p.id)}</b></div></div>
      <div class="receipt-grid"><div class="receipt-card"><small>${partyLabel}</small><b>${esc(pty ? pty.name : '')}</b></div><div class="receipt-card method"><small>Payment method</small><b>${esc(p.method || 'Not specified')}</b></div><div class="receipt-card"><small>Transaction date</small><b>${esc(fd(p.date))}</b></div></div>
      <div class="receipt-amount"><small>${esc(amountLabel)}</small><b>${esc(amount)}</b>${ledger}</div>
      <div class="receipt-details"><table class="t"><tbody>${p.ref ? `<tr><td>Transaction / reference</td><td>${esc(p.ref)}</td></tr>` : ''}${bookingNo ? `<tr><td>Booking</td><td>${esc(bookingNo)}</td></tr>` : ''}${p.bankName ? `<tr><td>Paid through</td><td>${esc(p.bankName)}</td></tr>` : ''}${p.currency === 'SAR' ? `<tr><td>Original amount</td><td>SAR ${money(p.currencyAmount)}</td></tr>` : ''}${p.note ? `<tr><td>Note</td><td>${esc(p.note)}</td></tr>` : ''}<tr><td>Recorded by</td><td>${esc(p.by || '')}</td></tr></tbody></table></div>
      <div class="receipt-foot"><span>${esc(c.footer || 'Thank you for your business.')}</span><b>${esc(c.name || 'The Umrah Store')}</b></div>
    </main>`;
  return page('Receipt ' + p.id, body, receiptCss, 'Payment receipt from ' + (c.name || 'The Umrah Store') + '.');
}

/* ---------- public payment link page ---------- */

/* ---------- bank accounts: shared card renderer (public page + payment links) ---------- */
const THEMES = { green: ['#073526', '#1f9a70'], gold: ['#6b4f12', '#c9a23f'], navy: ['#0b2447', '#3b6fc4'], maroon: ['#561323', '#b5314f'], slate: ['#1f2937', '#64748b'], teal: ['#0b3b3c', '#19a3a0'] };
const KIND = { bank: 'Bank account', wallet: 'Mobile wallet', raast: 'Raast ID' };
const liveBanks = () => (db.settings.bank || []).filter(b => b.active !== false);
const publicBanks = () => (db.settings.payments.publicBankPage ? (require('./modules').enabled('bank') ? liveBanks() : []).filter(b => b.public !== false && (b.vis || 'public') === 'public') : []).map(b => ({ id: b.id, kind: b.kind, title: b.title, bank: b.bank, branch: b.branch, account: b.account, iban: b.iban, swift: b.swift, wallet: b.wallet, raast: b.raast, currency: b.currency, instructions: b.instructions, theme: b.theme, qr: b.qr || '', logo: b.logo || '' }));
const BL = require('../public/banklogo.js');
const BANK_CSS = `<style>${BL.css}
.bkc{position:relative;display:flex;flex-direction:column;margin:0;padding:0;background:#ffffff;color:#414141;border:1px solid #e5e5e5;border-radius:20px;overflow:hidden;box-shadow:0 1px 2px rgba(46,46,46,.05),0 14px 32px -20px rgba(46,46,46,.3)}
.bkc .bk-top{position:relative;padding:18px 18px 16px;color:#ffffff;overflow:hidden}.bkc .bk-top::before{content:"";position:absolute;right:-60px;top:-70px;width:200px;height:200px;border-radius:50%;background:radial-gradient(circle at 30% 30%,rgba(255,255,255,.22),rgba(255,255,255,0) 70%)}
.bkc .lg2{display:flex;gap:12px;align-items:center;position:relative;z-index:1}
.bkc .kd{font-weight:600;font-size:12px;opacity:.85}.bkc .bn{font-weight:700;font-size:19px;line-height:1.2;margin-top:2px;color:#ffffff;overflow-wrap:anywhere}.bkc .tt{position:relative;z-index:1;margin-top:14px;font-size:13px;color:rgba(255,255,255,.92);overflow-wrap:anywhere}
.bkc .bk-body{display:grid;gap:8px;padding:14px 16px 16px;flex:1;align-content:start}
.bkc .fl{display:grid;grid-template-columns:84px minmax(0,1fr) auto;gap:10px;align-items:center;margin:0;padding:8px 8px 8px 12px;border-radius:12px;background:#f7f7f7;border:1px solid #f0f0f0}
.bkc .fl span{font-weight:600;font-size:12px;color:#777777}.bkc .fl code{font:600 13px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#1e1e1e;overflow-wrap:anywhere;background:none;padding:0}
.bkc .cp{height:30px;padding:0 12px;border:1px solid #e5e5e5;border-radius:8px;background:#ffffff;color:#4f4f4f;font:700 12px 'Figtree',system-ui,sans-serif;cursor:pointer}.bkc .cp:hover{border-color:#7a7a7a;background:#f6f6f6}.bkc .cp.ok{background:#4f4f4f;border-color:#4f4f4f;color:#ffffff}
.bkc .in{margin:0;padding:10px 12px;border-radius:12px;background:#f4f4f4;border:1px solid #d9d9d9;color:#4a4a4a;font-size:12.5px;line-height:1.5}
.bkc .bk-qr{display:flex;align-items:center;gap:14px;margin-top:2px;padding-top:12px;border-top:1px dashed #e1e7e2}.bkc img.qr{width:84px;height:84px;flex:none;border:1px solid #e5e5e5;border-radius:12px;padding:5px;background:#ffffff;object-fit:contain}.bkc .bk-qr small{font-size:12.5px;color:#777777;line-height:1.45}
</style>`;
const BANK_JS = `<script>document.addEventListener('click',function(e){var b=e.target.closest('.cp');if(!b)return;var t=b.dataset.v;(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).catch(function(){var a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove()});var o=b.textContent;b.textContent='Copied';b.classList.add('ok');setTimeout(function(){b.textContent=o;b.classList.remove('ok')},1400)})</script>`;
async function bankCard(b) {
  const [c1, c2] = THEMES[b.theme] || THEMES.green, f = (l, v) => (v ? `<div class="fl"><span>${l}</span><code>${esc(v)}</code><button class="cp" data-v="${esc(v)}">Copy</button></div>` : '');
  let qr = b.qr; if (!qr) { const x = b.iban || b.account || b.wallet || b.raast; if (x) qr = 'data:image/svg+xml;utf8,' + encodeURIComponent(await QRCode.toString(x, { type: 'svg', margin: 1 })); }
  return `<div class="bkc"><div class="bk-top" style="background:linear-gradient(135deg,${c1},${c2})"><div class="lg2">${BL.html(b, 46)}<div><div class="kd">${esc(KIND[b.kind] || 'Bank account')}${b.currency && b.currency !== 'PKR' ? ' &middot; ' + esc(b.currency) : ''}</div><div class="bn">${esc(b.bank || b.title)}</div></div></div><div class="tt">${esc(b.title)}${b.branch ? ' &middot; ' + esc(b.branch) : ''}</div></div><div class="bk-body">${f('Account no.', b.account)}${f('IBAN', b.iban)}${f('Wallet no.', b.wallet)}${f('Raast ID', b.raast)}${f('SWIFT', b.swift)}${b.instructions ? `<div class="in">${esc(b.instructions)}</div>` : ''}${qr ? `<div class="bk-qr"><img class="qr" src="${qr}" alt="QR code for ${esc(b.bank || b.title)}"><small>Scan to read the ${b.iban ? 'IBAN' : 'account number'} on your phone</small></div>` : ''}</div></div>`;
}
async function bankPageHtml(req) {
  const c = db.settings.company, list = publicBanks(), cards = (await Promise.all(list.map(bankCard))).join(''), pi = db.settings.payments.instructions;
  const wa = String(c.whatsapp || c.phone || '').replace(/\D/g, '');
  const company = esc(c.name || 'The Umrah Store');
  const whatsapp = wa ? `https://wa.me/${wa}?text=${encodeURIComponent('Assalam o Alaikum, I have made a payment. I will share my receipt and booking details.')}` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Official Bank Accounts & Payment Details | ${company}</title><meta name="description" content="Official bank transfer, Raast and mobile wallet payment details for ${company}. Verify the account title before transferring."><meta name="theme-color" content="#050505"><link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap" rel="stylesheet" media="print" onload="this.media='all'"><noscript><link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap" rel="stylesheet"></noscript><meta property="og:type" content="website"><meta property="og:title" content="Official payment accounts | ${company}"><meta property="og:description" content="Verified bank transfer, Raast and mobile wallet details."><meta property="og:image" content="${esc(ogBase() || origin(req))}/brand/og-image.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/brand/favicon.ico"><style>${CSS}</style>${BANK_CSS}<style>
  *{box-sizing:border-box}.bp{min-height:100vh;background:radial-gradient(circle at 85% 3%,rgba(163,163,163,.12),transparent 28%),#f6f6f6;color:#242424;font-family:'Manrope','Segoe UI',system-ui,sans-serif}
  .bp-top{background:#ffffff;border-bottom:1px solid #e7e7e7}.bp-topin{max-width:1040px;margin:auto;padding:13px 22px;display:flex;align-items:center;justify-content:space-between;gap:14px}.bp-brand{display:flex;align-items:center;gap:11px;text-decoration:none;color:#2a2a2a}.bp-brand img{width:43px;height:43px;object-fit:contain}.bp-brand b{display:block;font:700 17px Georgia,serif}.bp-brand small{display:block;color:#777777;font-size:10px}.bp-toplink{color:#4e4e4e;text-decoration:none;font-size:12px;font-weight:800}
  .bp-hero{background:linear-gradient(120deg,#2a2a2a,#4e4e4e 68%,#727272);color:#ffffff;padding:40px 22px 47px;position:relative;overflow:hidden}.bp-hero:after{content:'';position:absolute;width:280px;height:280px;border:1px solid rgba(255,255,255,.15);border-radius:50%;right:-60px;top:-145px;box-shadow:0 0 0 28px rgba(255,255,255,.035),0 0 0 58px rgba(255,255,255,.025)}.bp-heroin{max-width:1000px;margin:auto;position:relative;z-index:1}.bp-kicker{font-size:10px;font-weight:900;letter-spacing:.2em;text-transform:uppercase;color:#dadada}.bp-hero h1{font:700 clamp(29px,5vw,42px)/1.1 Georgia,serif;margin:9px 0 9px}.bp-hero p{max-width:680px;color:#ebebeb;font-size:13px;line-height:1.7}.bp-wrap{max-width:1000px;margin:-18px auto 0;padding:0 22px 34px;position:relative;z-index:2}.bp-trust{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}.bp-trust span{background:#ffffff;border:1px solid #e7e7e7;border-radius:999px;padding:7px 11px;font-size:10px;font-weight:800;color:#4e4e4e;box-shadow:0 3px 12px rgba(42,42,42,.04)}.bank-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:14px}.bank-grid .bkc{margin:0;min-width:0;box-shadow:0 10px 28px rgba(42,42,42,.12)}.bank-grid .bkc .bn{font-size:19px;overflow-wrap:anywhere}.bank-grid .bkc .tt{overflow-wrap:anywhere}.bank-grid .bkc .fl{min-width:0}.bank-grid .bkc .fl code{min-width:0;font-size:13px}.bp-note{background:#ffffff;border:1px solid #e7e7e7;border-radius:16px;padding:16px 18px;margin-top:16px;box-shadow:0 5px 18px rgba(42,42,42,.04);font-size:12px;line-height:1.7}.bp-note b{color:#2a2a2a}.bp-note p{margin-top:4px;color:#6b6b6b;white-space:pre-line}.bp-actions{display:flex;flex-wrap:wrap;gap:9px;margin-top:17px}.bp-actions a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:11px 17px;border-radius:11px;text-decoration:none;font-size:12px;font-weight:800;background:#2a2a2a;color:#ffffff;border:1px solid #2a2a2a}.bp-actions a.alt{background:#ffffff;color:#2a2a2a}.bp-empty{background:#ffffff;border:1px dashed #c8d8cc;border-radius:16px;padding:23px;text-align:center;color:#6c6c6c}.bp-footer{max-width:1000px;margin:0 auto;padding:0 22px 28px;text-align:center;color:#818181;font-size:10px;line-height:1.7}.bp-footer a{color:#4e4e4e;text-decoration:none}.bp-safety{font-size:10px;color:#616161;background:#f9f9f9;border:1px solid #e0e0e0;border-radius:11px;padding:10px 12px;margin-top:12px}
  @media(max-width:600px){.bp-topin{padding:11px 16px}.bp-hero{padding:32px 17px 42px}.bp-wrap{padding:0 14px 28px}.bp-footer{padding:0 14px 24px}.bank-grid{grid-template-columns:1fr}.bp-actions a{flex:1}.bp-hero h1{font-size:30px}.bank-grid .bkc{padding:16px}.bank-grid .bkc .tp{gap:7px}.bank-grid .bkc img.qr{width:68px;height:68px}}
  .bp{font-family:'Figtree','Manrope','Segoe UI',system-ui,sans-serif;background:#f4f4f4}.bp-brand b,.bp-hero h1{font-family:'Fraunces',Georgia,serif;font-weight:600}.bp-brand b{font-size:17px}
.bp-hero{background-color:#050505;background-image:radial-gradient(600px 300px at 100% 0,rgba(157,157,157,.28),transparent 70%),radial-gradient(700px 400px at 0 100%,rgba(122,122,122,.3),transparent 65%),url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='72' height='72' viewBox='0 0 72 72'%3E%3Cg fill='none' stroke='%23ffffff' stroke-opacity='.07'%3E%3Cpath d='M36 6l7.500 12.900L58.400 14l-4.900 14.900L66 36l-12.500 7.100L58.400 58l-14.900-4.900L36 66l-7.500-12.900L13.600 58l4.900-14.900L6 36l12.500-7.100L13.600 14l14.900 4.900z'/%3E%3C/g%3E%3C/svg%3E");padding:48px 22px 64px}.bp-hero:after{display:none}
.bp-hero h1{font-size:clamp(30px,5vw,44px);letter-spacing:-.02em}.bp-hero p{font-size:15px;color:#d3d3d3}.bp-kicker{color:#d9d9d9;letter-spacing:.12em}
.bp-trust span{font-size:12px;padding:8px 14px}.bp-note{font-size:13.5px;border-radius:18px;padding:20px 22px}.bp-actions a{border-radius:12px;font-size:13.5px;background:#4f4f4f;border-color:#4f4f4f}.bp-actions a.alt{background:#ffffff;color:#4f4f4f}.bp-safety{font-size:12.5px;border-radius:12px}.bp-footer{font-size:12px}
.bank-grid{align-items:stretch;gap:18px}.bank-grid .bkc{min-width:0}
@media(max-width:600px){.bkc .fl{grid-template-columns:72px minmax(0,1fr) auto}}
.bp-hero{background-image:linear-gradient(90deg,#050505 25%,rgba(5,5,5,.5)),url(/media/photos/makkah-kaaba-night-960.webp)!important;background-size:cover!important;background-position:70% center!important}.bp-brand b{font-family:'Geist','Figtree',system-ui,sans-serif!important;letter-spacing:-.02em}.bp-hero h1{font-family:'Geist','Figtree',system-ui,sans-serif!important;letter-spacing:-.045em}.bp-kicker{color:#aeaeae!important}.bp-actions a{background:#0a0a0a!important;border-color:#0a0a0a!important}.bp-actions a.alt{background:#ffffff!important;color:#0a0a0a!important}.bkc .cp:hover{background:#0a0a0a;border-color:#0a0a0a;color:#ffffff}.bkc .cp.ok{background:#aeaeae;border-color:#aeaeae;color:#1a1a1a}
.bkc .bk-top{background:#0a0a0a!important;background-image:linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px)!important;background-size:20px 20px!important;border-left:4px solid #aeaeae}
</style></head><body class="bp">
  <header class="bp-top"><div class="bp-topin"><a class="bp-brand" href="/" aria-label="${company} home"><img src="${logoUrl()}" alt="${company} logo"><span><b>${company}</b><small>Official payment information</small></span></a><a class="bp-toplink" href="/">Back to website ↗</a></div></header>
  <section class="bp-hero"><div class="bp-heroin"><div class="bp-kicker">Secure payment details</div><h1>Official bank accounts</h1><p>Use the verified account details below to make your payment. Check the account title and bank before transferring funds. Never send money to an account shared from an unofficial source.</p></div></section>
  <main class="bp-wrap"><div class="bp-trust"><span>✓ Official ${company} accounts</span><span>✓ Copy account details in one tap</span><span>✓ Receipt support available</span></div>
    ${cards ? `<div class="bank-grid">${cards}</div>` : '<div class="bp-empty"><b>No bank accounts are published right now.</b><br>Please contact our team to confirm the correct payment details.</div>'}
    ${pi ? `<aside class="bp-note"><b>Payment instructions</b><p>${esc(pi)}</p></aside>` : ''}
    <aside class="bp-note"><b>After you make a payment</b><p>Send your payment receipt together with your name and booking number. This helps our accounts team identify and credit your payment correctly. Travel agents can also submit a payment record from their portal.</p><div class="bp-safety">For your security, verify the account title and details with our official team before making a transfer if anything looks different.</div>
      <div class="bp-actions"><a href="/">Agent / website portal</a>${whatsapp ? `<a class="alt" href="${whatsapp}" target="_blank" rel="noopener">Send receipt on WhatsApp</a>` : ''}</div>
    </aside>
  </main><footer class="bp-footer">${company}${c.phone ? ` · ${esc(c.phone)}` : ''}${c.email ? ` · <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}<br>Official payment details for ${company}</footer>${BANK_JS}</body></html>`;
}

async function payPageHtml(l, req, msg) {
  const c = db.settings.company, pty = party(l.partyId), pf = require('./integrations').pfConfigured();
  const banks = await Promise.all(liveBanks().map(bankCard));
  const open = l.status === 'Open';
  const css = BANK_CSS + `<style>.pay{max-width:520px;margin:0 auto;padding:18px}.card{background:#ffffff;border-radius:16px;box-shadow:0 8px 40px rgba(42,42,42,.12);padding:22px;margin-bottom:14px}.card img.lg{height:64px;display:block;margin:0 auto 10px}.amt{font:800 34px Georgia,serif;color:var(--g9);text-align:center}.sub{text-align:center;color:var(--mute);margin:2px 0 14px}.m{color:var(--mute)}
.btn{display:block;width:100%;border:0;border-radius:12px;padding:14px;font:700 15px inherit;cursor:pointer;background:var(--g9);color:#ffffff;margin-top:8px}.btn.alt{background:#ffffff;color:var(--g9);border:1px solid var(--g9)}.bk{display:flex;gap:12px;justify-content:space-between;align-items:center;border:1px solid var(--line);border-radius:12px;padding:12px;margin:8px 0}.bk img{width:96px;height:96px;object-fit:contain}code{background:#f1f1f1;padding:1px 6px;border-radius:5px;font-size:12px}
input{width:100%;padding:11px;border:1px solid var(--line);border-radius:10px;font:inherit;margin-top:6px}.ok{background:#efefef;color:#606060;padding:12px;border-radius:10px;font-weight:700;text-align:center}.er{background:#f0f0f0;color:var(--red);padding:12px;border-radius:10px;font-weight:700;text-align:center;margin-bottom:10px}h3{font:800 11px inherit;letter-spacing:.16em;text-transform:uppercase;color:var(--au);margin-bottom:6px}</style>`;
  const body = `<div class="pay"><div class="card"><img class="lg" src="${logoUrl()}" alt=""><div class="amt">${money(l.amt)}</div><div class="sub">${esc(l.purpose)}<br>For ${esc(pty ? pty.name : '')} &middot; ${esc(c.name)}</div>
${msg ? `<div class="${msg.ok ? 'ok' : 'er'}">${esc(msg.t)}</div>` : ''}${l.status === 'Paid' ? '<div class="ok">Paid - thank you.</div>' : !open ? `<div class="er">This payment link is ${esc(l.status.toLowerCase())}.</div>` : ''}
${open ? `${pf ? '<h3>Pay online</h3><button class="btn" id="pf">Pay with card / wallet / bank (PayFast)</button>' : ''}
${banks.length ? '<h3 style="margin-top:18px">Bank transfer</h3>' + banks.join('') + `<h3 style="margin-top:14px">Upload your transfer receipt</h3><input id="ref" placeholder="Transaction reference (optional)"><input id="fl" type="file" accept="image/*,.pdf"><button class="btn alt" id="sub">Submit receipt for approval</button>` : (pf ? '' : '<div class="er">No payment method is available yet. Please contact ' + esc(c.name) + '.</div>')}` : ''}</div>
<div class="m" style="text-align:center;font-size:11px">${esc(c.name)} ${esc([c.phone, c.email].filter(Boolean).join(' &middot; '))}</div></div>
${BANK_JS}<script>
const T=${JSON.stringify(l.token)},j=(u,b)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b||{})}).then(r=>r.json());
const pf=document.getElementById('pf');if(pf)pf.onclick=async()=>{pf.disabled=true;pf.textContent='Redirecting...';const r=await j('/pay/'+T+'/start');if(r.error){alert(r.error);pf.disabled=false;pf.textContent='Pay with card / wallet / bank (PayFast)';return}
const f=document.createElement('form');f.method='POST';f.action=r.action;Object.entries(r.fields).forEach(([k,v])=>{const i=document.createElement('input');i.type='hidden';i.name=k;i.value=v;f.appendChild(i)});document.body.appendChild(f);f.submit()};
const sub=document.getElementById('sub');if(sub)sub.onclick=async()=>{const fl=document.getElementById('fl').files[0];if(!fl){alert('Choose your receipt image or PDF');return}
if(fl.size>6e6){alert('File too large (max 6 MB)');return}const d=await new Promise(r=>{const x=new FileReader();x.onload=()=>r(x.result);x.readAsDataURL(fl)});
sub.disabled=true;const r=await j('/pay/'+T+'/proof',{ref:document.getElementById('ref').value,file:{name:fl.name,data:d}});if(r.error){alert(r.error);sub.disabled=false}else location.href='/pay/'+T+'?sent=1'};
</script>`;
  return page('Pay ' + money(l.amt) + ' - ' + c.name, body, css, 'Secure payment request of ' + money(l.amt) + (l.purpose ? ' for ' + l.purpose : '') + '. Pay by card, wallet or bank transfer.');
}

const infoPage = (title, msg, ok, back = '/', extra = '') => page(title, `<div style="max-width:460px;margin:12vh auto;padding:18px"><div style="background:#ffffff;border-radius:16px;box-shadow:0 8px 40px rgba(42,42,42,.12);padding:28px;text-align:center"><img src="${logoUrl()}" style="height:70px;margin-bottom:14px" alt=""><h1 style="font:700 22px Georgia,serif;color:${ok ? '#0f7a4f' : '#b42318'}">${esc(title)}</h1><p style="margin:10px 0 18px;color:#707070">${esc(msg)}</p>${extra || ''}<a href="${back}" style="display:inline-block;background:#2a2a2a;color:#ffffff;border-radius:10px;padding:11px 22px;font-weight:700;text-decoration:none">Back to ${esc(db.settings.company.name)}</a></div></div>`);

/* ---------- A4 account statement (PDF / print) built from lib/ledger.js statement() ---------- */
function statementHtml(st) {
  st = st || {};
  const p = st.party || {}, sup = p.kind === 'supplier', c = db.settings.company || {};
  const fmtA = n => (+n ? Math.round(+n).toLocaleString('en-US') : '');
  const balNum = b => (Math.round(+b || 0)).toLocaleString('en-US');
  const balLabel = b => (Math.round(+b || 0) === 0 ? 'Settled' : sup ? (b > 0 ? 'Payable to account' : 'Advance held by them') : (b > 0 ? 'Receivable from account' : 'Advance held with us'));
  const kindLabel = { agent: 'Agent account', customer: 'Customer account', supplier: 'Supplier account' }[p.kind] || 'Account';
  const period = (st.from || st.to) ? ((st.from ? fd(st.from) : 'Beginning') + ' — ' + (st.to ? fd(st.to) : 'Today')) : 'All dates';
  const stmtCss = `<style>
    .stmt-sheet{min-height:0;padding:13mm 13mm 12mm}
    .stmt-table{width:100%;border-collapse:collapse;table-layout:auto}
    .stmt-table td,.stmt-table th{font-size:10.5px}
    .stmt-table td:nth-child(1){width:28px;color:var(--mute);text-align:center}
    .stmt-table td:nth-child(2){white-space:nowrap}
    .stmt-table td:nth-child(5),.stmt-table td:nth-child(6),.stmt-table td:nth-child(7){text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
    .stmt-table th:nth-child(5),.stmt-table th:nth-child(6),.stmt-table th:nth-child(7){text-align:right}
    .stmt-table tfoot td{background:#f6f6f6;font-weight:800;border-top:1px solid var(--line)}
    .stmt-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin:14px 0}
    .stmt-card{border:1px solid #e7e7e7;border-radius:11px;background:#fcfcfc;padding:10px 12px;min-width:0}
    .stmt-card small{display:block;font-size:8px;letter-spacing:.12em;text-transform:uppercase;color:var(--mute);font-weight:800}
    .stmt-card b{display:block;font-size:14px;margin-top:3px;color:var(--g9);overflow-wrap:anywhere}
    .stmt-card em{display:block;font-style:normal;font-size:9px;color:var(--mute);margin-top:2px}
    .stmt-card.hi{background:#f6f6f6;border-color:#dbdbdb}
    .stmt-note{font-size:10px;line-height:1.6;color:var(--mute);margin-top:12px}
    @media(max-width:700px){.stmt-cards{grid-template-columns:1fr 1fr}.stmt-sheet{padding:16px}}
    @media print{.stmt-cards{grid-template-columns:repeat(4,minmax(0,1fr))}.stmt-sheet{padding:12mm 12mm 11mm}.stmt-table tr{break-inside:avoid}}
  </style>`;
  const rows = (st.rows || []).map(r => `<tr><td>${r.n}</td><td>${esc(r.d && r.d !== '0000-00-00' ? fd(r.d) : '—')}</td><td style="font-family:ui-monospace,Consolas,monospace">${esc(r.ref || '')}</td><td>${esc(r.t || '')}</td><td>${fmtA(r.dr)}</td><td>${fmtA(r.cr)}</td><td><b>${balNum(r.bal)}</b></td></tr>`).join('');
  const body = `<div class="bar"><b>Account statement · ${esc(p.name || '')} · ${esc(period)}</b><button type="button" class="pri" onclick="window.tusDownloadPdf(this)">Download PDF</button></div>
  <main class="sheet stmt-sheet">${letterhead()}
    <div class="ti"><div><h1>Account Statement</h1><small>${esc(kindLabel)} · ${esc(period)} · Generated ${esc(fdt(new Date().toISOString()))}</small></div><div class="no"><div class="l">Account</div><div class="v">${esc(p.name || '')}</div></div></div>
    <div class="meta"><div><div class="l">Account type</div><div class="v">${esc(kindLabel)}</div></div><div><div class="l">Phone</div><div class="v">${esc(p.phone || '—')}</div></div><div><div class="l">City</div><div class="v">${esc(p.city || '—')}</div></div><div><div class="l">Account ID</div><div class="v">${esc(String(p.id || ''))}</div></div></div>
    <div class="stmt-cards">
      <div class="stmt-card"><small>Opening balance</small><b>PKR ${balNum(st.opening)}</b><em>${esc(balLabel(st.opening))}</em></div>
      <div class="stmt-card"><small>Total debit</small><b>PKR ${fmtA(st.dr) || '0'}</b><em>Charges &amp; refunds paid</em></div>
      <div class="stmt-card"><small>Total credit</small><b>PKR ${fmtA(st.cr) || '0'}</b><em>Receipts &amp; reversals</em></div>
      <div class="stmt-card hi"><small>Closing balance</small><b>PKR ${balNum(st.closing)}</b><em>${esc(balLabel(st.closing))}</em></div>
    </div>
    <h2>Transactions (${st.count || 0})</h2>
    <table class="t stmt-table"><thead><tr><th>#</th><th>Date</th><th>Reference</th><th>Description</th><th>Debit (PKR)</th><th>Credit (PKR)</th><th>Balance (PKR)</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" style="text-align:center;color:var(--mute);padding:18px">No transactions in this period.</td></tr>'}</tbody>
      <tfoot><tr><td colspan="4">Period totals</td><td>${fmtA(st.dr) || '0'}</td><td>${fmtA(st.cr) || '0'}</td><td>${balNum(st.closing)}</td></tr></tfoot>
    </table>
    <div class="stmt-note">${sup ? 'Supplier balances show what the company owes the supplier (credit − debit).' : 'Agent and customer balances show what the account owes the company (debit − credit). A negative balance is an advance held with us.'} Refunds are shown against the normal payment direction: a refund paid to an agent or customer is a debit; a refund received back from a supplier is a credit.</div>
    <div class="ft"><div class="tx">${esc([c.terms, c.footer].filter(Boolean).join('\n\n'))}</div></div>
  </main>`;
  return page('Account Statement ' + (p.name || ''), body, stmtCss, 'Account statement for ' + (p.name || 'account') + (st.from || st.to ? ' (' + period + ')' : '') + '.');
}

module.exports = { rememberHost, voucherHtml, receiptHtml, statementHtml, payPageHtml, infoPage, esc, bankPageHtml, publicBanks };
