'use strict';
/**
 * B2B partner signup + email verification + admin approval.
 *  - Public: submit an application (owner, company, KYC documents, password). A secure, expiring email
 *    verification link is sent; the application stays "Unverified" until the applicant opens it.
 *  - Verified applications become "Pending" and are reviewed by admin / staff with "agents.create".
 *  - Approve creates the agent account + login; reject stores a reason. Both send a decision email.
 * Nothing can sign in until approved. Passwords are hashed at submit time; documents live on the persistent disk
 * under DATA/kyc/<reference>/ and are only served to signed-in reviewers.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const D = require('./db');
const { db, DATA, hash, save, nid, today, str, num, logAct } = D;
const F = require('./files');
const PM = require('./perms');
const Mail = require('./mailer');
const { isAdmin } = require('./ops');

db.signups = db.signups || [];
const KYC = path.join(DATA, 'kyc'); fs.mkdirSync(KYC, { recursive: true });

const DOCS = { cnicFront: { label: 'CNIC front', req: true, img: true }, cnicBack: { label: 'CNIC back', req: true, img: true }, photo: { label: 'Your photo', req: true, img: true }, card: { label: 'Visiting card', req: false }, licence: { label: 'Business licence / NTN', req: false } };
const MAXF = 2.5 * 1024 * 1024;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
function sniff(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 12 && b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') return 'webp';
  if (b.length > 12 && b.slice(0, 5).toString() === '%PDF-') return 'pdf';
  return null;
}
const err = (m, status = 400) => Object.assign(new Error(m), { status });
const minPw = () => Math.max(6, +((db.settings.security || {}).minPassword) || 8);
const normEmail = v => str(v, 120).toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const digits = v => String(v || '').replace(/\D/g, '');
const cnicFmt = v => { const d = digits(v); return d.length === 13 ? d.slice(0, 5) + '-' + d.slice(5, 12) + '-' + d.slice(12) : ''; };
const nowISO = () => new Date().toISOString();
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const VERIFY_HOURS = 48;
const VERIFY_MAX_TRIES = 10;
const RESEND_COOLDOWN_MS = 60000;
const newToken = () => crypto.randomBytes(24).toString('hex');

function emailTaken(email, exceptId) {
  if (db.users.some(u => u.login === email)) return 'This email already has an account. Please sign in.';
  if (db.parties.some(p => p.kind === 'agent' && String(p.email || '').toLowerCase() === email && p.active !== false)) return 'This email is already registered with us. Please sign in or contact the office.';
  const s = db.signups.find(x => x.email === email && x.id !== exceptId && (x.status === 'Unverified' || x.status === 'Pending' || x.status === 'Approved'));
  if (s) {
    if (s.status === 'Unverified') return 'An application with this email is awaiting email verification. Open the verification link we emailed you, or request a new link on the application status page.';
    if (s.status === 'Pending') return 'An application with this email is already waiting for review.';
    return 'This email is already approved. Please sign in.';
  }
  return '';
}

const refNo = () => { const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; for (;;) { const r = 'AP-' + Array.from(crypto.randomBytes(6), x => x % A.length).map(i => A[i]).join(''); if (!db.signups.some(s => s.ref === r)) return r; } };

const baseUrl = () => (db.settings.baseUrl || process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const originOf = req => { try { const proto = String((req.headers && req.headers['x-forwarded-proto']) || req.protocol || 'https').split(',')[0].trim(); const host = req.get('host'); return proto && host ? proto + '://' + host : ''; } catch { return ''; } };

/** Creates a fresh, single-use verification token for an application. Only its hash is stored. */
function issueVerify(a) {
  const token = newToken();
  a.verify = { status: 'pending', tokenHash: sha(token), exp: Date.now() + VERIFY_HOURS * 36e5, sentAt: '', lastError: '', tries: 0, verifiedAt: '' };
  return token;
}
const verifyLink = (a, token, origin) => { const base = baseUrl() || String(origin || '').replace(/\/+$/, ''); return (base || '') + '/verify-email?ref=' + encodeURIComponent(a.ref) + '&token=' + encodeURIComponent(token); };

/** Sends the verification email and waits for the real SMTP result. Records sentAt or lastError. */
async function deliverVerification(a, token, origin, opts) {
  const link = verifyLink(a, token, origin);
  const companyName = (db.settings.company || {}).name || 'The Umrah Store';
  const text = 'Assalam o Alaikum ' + a.first + ',\n\nPlease verify your email address to continue your partner application (' + a.ref + ') for ' + a.company + '.\n\nThis link is valid for ' + VERIFY_HOURS + ' hours and can be used once. If you did not apply, you can ignore this email — no account will be created.\n\nYour application is reviewed by our team after your email is verified.';
  try {
    await Mail.deliver('signup.verify', { to: a.email, subject: 'Verify your email — partner application ' + a.ref + ' · ' + companyName, text, link });
    a.verify.sentAt = nowISO(); a.verify.lastError = '';
    logAct(null, 'Signup verification email sent', a.ref + ' -> ' + a.email);
    return { ok: true };
  } catch (e) {
    a.verify.lastError = String(e.message || e).slice(0, 240);
    logAct(null, 'Signup verification email failed', a.ref + ' - ' + a.verify.lastError);
    return { ok: false, error: a.verify.lastError };
  }
}

function submit(b) {
  b = b || {};
  const first = str(b.first, 50), last = str(b.last, 50), email = normEmail(b.email), phone = str(b.phone, 24).replace(/[^\d+]/g, '');
  const company = str(b.company, 100), city = str(b.city, 60), address = str(b.address, 200), cnic = cnicFmt(b.cnic), type = str(b.type, 40);
  if (!first || !last) throw err('Enter your first and last name.');
  if (!EMAIL.test(email)) throw err('Enter a valid email address.');
  if (digits(phone).length < 10) throw err('Enter a valid phone number with country code.');
  if (!company) throw err('Enter your company name.');
  if (!city) throw err('Enter your city.');
  if (!address) throw err('Enter your office address.');
  if (!cnic) throw err('Enter your 13-digit CNIC number.');
  const pw = String(b.password || ''); if (pw.length < minPw()) throw err('Password must be at least ' + minPw() + ' characters.');
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw err('Password must contain letters and numbers.');
  if (!b.terms) throw err('Please accept the terms to continue.');
  const taken = emailTaken(email); if (taken) throw err(taken, 409);
  if (db.signups.some(s => s.cnic === cnic && (s.status === 'Unverified' || s.status === 'Pending' || s.status === 'Approved'))) throw err('An application with this CNIC already exists.', 409);

  const files = {}; let total = 0;
  for (const [k, def] of Object.entries(DOCS)) {
    const v = b.docs && b.docs[k];
    if (!v) { if (def.req) throw err(def.label + ' is required.'); continue; }
    const m = /^data:([\w/+.-]+);base64,(.+)$/s.exec(String(v)); if (!m) throw err(def.label + ' could not be read. Please upload it again.');
    const buf = Buffer.from(m[2], 'base64'), ext = sniff(buf);
    if (!ext || (def.img && ext === 'pdf')) throw err(def.label + ' must be a ' + (def.img ? 'JPG, PNG or WebP image.' : 'JPG, PNG, WebP or PDF file.'));
    if (buf.length > MAXF) throw err(def.label + ' is too large (max 2.5 MB).');
    total += buf.length; files[k] = { buf, ext };
  }
  if (total > 9 * 1024 * 1024) throw err('Documents are too large in total. Use smaller photos.');

  const ref = refNo(), dir = path.join(KYC, ref); fs.mkdirSync(dir, { recursive: true });
  const docs = {};
  for (const [k, f] of Object.entries(files)) { fs.writeFileSync(path.join(dir, k + '.' + f.ext), f.buf); F.put('kyc/' + ref + '/' + k + '.' + f.ext, f.buf); docs[k] = { ext: f.ext, size: f.buf.length }; }
  const a = { id: 'a' + nid(), ref, status: 'Unverified', createdAt: nowISO(), first, last, email, phone, cnic, company, type, city, address, website: str(b.website, 120), licenceNo: str(b.licenceNo, 60), iata: str(b.iata, 30), years: str(b.years, 20), volume: str(b.volume, 30), docs, pw: hash(pw) };
  const token = issueVerify(a);
  db.signups.push(a); logAct(null, 'Partner application', company + ' (' + ref + ') - email verification pending');
  return { ref, record: a, token };
}

const verifyPub = a => {
  const v = a.verify || {};
  return { required: a.status === 'Unverified', status: v.status || (a.status === 'Unverified' ? 'pending' : 'verified'), sentAt: v.sentAt || '', exp: v.exp || 0, verifiedAt: v.verifiedAt || '', tries: v.tries || 0, lastError: v.lastError || '' };
};
const pub = (a, full) => {
  const { pw, ...r } = a;
  const base = { id: r.id, ref: r.ref, status: r.status, createdAt: r.createdAt, first: r.first, last: r.last, company: r.company, city: r.city, phone: r.phone, email: r.email, docs: Object.keys(r.docs || {}).length, reviewedBy: r.reviewedBy, reviewedAt: r.reviewedAt, verify: verifyPub(a) };
  if (!full) return base;
  return { ...r, verify: { ...verifyPub(a), tokenHash: undefined } };
};
const canReview = u => !!u && (isAdmin(u) || (u.role === 'staff' && PM.can(u, 'agents.create')));
const pendingCount = () => db.signups.filter(s => s.status === 'Pending').length;
const unverifiedCount = () => db.signups.filter(s => s.status === 'Unverified').length;

function notifyStaffVerified(a) {
  try {
    require('./extras').push({ role: 'staff' }, 'Partner email verified', a.company + ' (' + a.ref + ') verified ' + a.email + ' - ready for review.', '#/applications', 'signup', 'agents.create');
  } catch (e) { console.error('notifyStaffVerified', e.message); }
}

function sendDecisionEmail(a, approved, extra) {
  const name = (db.settings.company || {}).name || 'The Umrah Store', base = baseUrl();
  const subject = approved ? 'Your partner application is approved — ' + a.ref + ' · ' + name : 'Your partner application was not approved — ' + a.ref + ' · ' + name;
  const text = approved
    ? 'Assalam o Alaikum ' + a.first + ',\n\nCongratulations! Your partner application for ' + a.company + ' (' + a.ref + ') has been approved.\n\nYou can now sign in to the agent portal using your email address (' + a.email + ') and the password you chose when applying.\n\n' + (extra && extra.note ? 'Note from our team: ' + extra.note + '\n\n' : '') + 'Welcome aboard.'
    : 'Assalam o Alaikum ' + a.first + ',\n\nThank you for applying for a partner account for ' + a.company + ' (' + a.ref + '). After reviewing your application, we are unable to approve it at this time.\n\nReason: ' + (extra && extra.reason ? extra.reason : 'Please contact the office for details.') + '\n\nYou may apply again with corrected details.';
  const link = approved && base ? base + '/?login=1' : (base ? base + '/#/status' : '');
  Mail.deliver('signup.status', { to: a.email, subject, text, link }).catch(e => console.error('Signup decision email failed (' + a.ref + '): ' + e.message));
}

function approve(u, id, p) {
  p = p || {};
  const a = db.signups.find(x => x.id === id); if (!a) throw err('Application not found', 404);
  if (a.status === 'Approved') throw err('This application is already approved.');
  if (a.status === 'Rejected') throw err('This application was rejected. Ask the applicant to apply again with corrected details.');
  if (a.status === 'Unverified' || (a.verify && a.verify.status === 'pending')) throw err('This applicant has not verified their email address yet. Send them the verification link and wait until it is verified before approving.', 409);
  if (db.users.some(x => x.login === a.email)) throw err('A login with this email already exists.', 409);
  let name = a.company; if (db.parties.some(x => x.kind === 'agent' && x.name.toLowerCase() === name.toLowerCase())) name += ' (' + a.city + ')'; if (db.parties.some(x => x.kind === 'agent' && x.name.toLowerCase() === name.toLowerCase())) name += ' ' + a.ref;
  const t = { id: nid(), kind: 'agent', name, phone: a.phone, email: a.email, city: a.city, address: a.address, notes: 'Owner: ' + a.first + ' ' + a.last + ' | CNIC ' + a.cnic + ' | Application ' + a.ref, limit: num(p.limit), opening: 0, active: true, created: today() };
  db.parties.push(t);
  db.users.push({ id: 'u' + t.id, role: 'agent', pid: t.id, name: a.first + ' ' + a.last, login: a.email, pw: a.pw, active: true });
  Object.assign(a, { status: 'Approved', reviewedBy: u.name, reviewedAt: nowISO(), partyId: t.id, note: str(p.note, 300), reason: '' });
  PM.audit(u, 'partner.approved', a.ref, { company: a.company, limit: t.limit }); logAct(u, 'Partner approved', a.company);
  sendDecisionEmail(a, true, { note: str(p.note, 300) });
  return { partyId: t.id };
}
function reject(u, id, p) {
  p = p || {};
  const a = db.signups.find(x => x.id === id); if (!a) throw err('Application not found', 404);
  if (a.status === 'Approved') throw err('This application is already approved. Deactivate the agent account instead.');
  if (a.status === 'Rejected') throw err('This application is already rejected.');
  const reason = str(p.reason, 300); if (!reason) throw err('Write a short reason so the applicant knows what to fix.');
  Object.assign(a, { status: 'Rejected', reason, reviewedBy: u.name, reviewedAt: nowISO() });
  PM.audit(u, 'partner.rejected', a.ref, { company: a.company }); logAct(u, 'Partner rejected', a.company);
  sendDecisionEmail(a, false, { reason });
}

/** Processes the public verification link. Returns a result object for the landing page and persists changes. */
function verifyEmail(ref, token) {
  const a = db.signups.find(x => x.ref === String(ref || '').trim().toUpperCase());
  if (!a) return { ok: false, title: 'Verification link not valid', message: 'We could not find an application for this link. Check that you opened the full link from the verification email.' };
  if (a.status === 'Unverified') {
    const v = a.verify = a.verify || { status: 'pending', tokenHash: '', exp: 0, sentAt: '', lastError: '', tries: 0, verifiedAt: '' };
    if ((v.tries || 0) >= VERIFY_MAX_TRIES) return { ok: false, locked: true, title: 'Verification link locked', message: 'This link has been locked after too many incorrect attempts. Request a new verification email below or from the application status page.' };
    if (!token || !v.tokenHash || sha(token) !== v.tokenHash) {
      v.tries = (v.tries || 0) + 1; logAct(null, 'Signup verification failed attempt', a.ref);
      return { ok: false, title: 'Verification link not valid', message: 'This verification link is incorrect. Open the latest link from your email, or request a new one below.' };
    }
    if (!v.exp || Date.now() > v.exp) return { ok: false, expired: true, title: 'Verification link expired', message: 'This verification link has expired. Request a new verification email below and open the new link.' };
    v.status = 'verified'; v.verifiedAt = nowISO(); v.tokenHash = ''; v.tries = 0; v.lastError = '';
    a.status = 'Pending';
    logAct(null, 'Signup email verified', a.ref + ' ' + a.email);
    notifyStaffVerified(a);
    return { ok: true, title: 'Email verified', message: 'Thank you, ' + a.first + '. Your email address is verified and your application (' + a.ref + ') is now waiting for review. We will email you when it is approved.' };
  }
  if (a.status === 'Pending') return { ok: true, already: true, title: 'Email already verified', message: 'This email address is already verified. Your application (' + a.ref + ') is waiting for our team to review it.' };
  if (a.status === 'Approved') return { ok: true, already: true, title: 'Email already verified', message: 'This email address is already verified and your application (' + a.ref + ') is approved. You can sign in to your agent portal.' };
  return { ok: false, title: 'Application not approved', message: 'This application was not approved: ' + (a.reason || 'please contact the office.') + ' You can apply again with corrected details.' };
}

function renderVerifyPage(r, a) {
  const R = require('./render'), esc = R.esc;
  let extra = '';
  if (a && a.status === 'Unverified') {
    const email = esc(a.email), ref = JSON.stringify(a.ref);
    extra = `<form id="rs" style="margin:0 0 16px;text-align:left"><label style="font-size:12px;font-weight:700;color:#40594c">Resend verification email</label><input id="em" type="email" value="${email}" placeholder="Email address" required style="width:100%;padding:11px;border:1px solid #dce5df;border-radius:10px;margin-top:6px;font:inherit"><button type="submit" style="margin-top:8px;width:100%;border:0;border-radius:10px;padding:12px;background:#073526;color:#fff;font:700 14px inherit;cursor:pointer">Send a new link</button><div id="rm" role="status" style="font-size:12px;margin-top:8px;color:#66736c"></div></form><script>document.getElementById('rs').addEventListener('submit',async function(e){e.preventDefault();var b=this.querySelector('button'),m=document.getElementById('rm');b.disabled=true;m.style.color='#66736c';m.textContent='Sending…';try{var r=await fetch('/api/public/signup/resend',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ref:${ref},email:document.getElementById('em').value})});var j=await r.json();if(!r.ok)throw new Error(j.error||'Could not send the verification email');m.style.color='#0f7a4f';m.textContent=j.message||'Verification email sent.';b.textContent='Sent'}catch(x){m.style.color='#b42318';m.textContent=x.message;b.disabled=false}});</script>`;
  }
  return R.infoPage(r.title, r.message, !!r.ok, r.ok ? '/?login=1' : '/#/status', extra);
}

function mount(app, { auth, limit }) {
  const need = (req, res, next) => (canReview(req.u) ? next() : res.status(req.u ? 403 : 401).json({ error: req.u ? 'You do not have permission to review applications' : 'Login required' }));
  const wrap = f => (req, res) => { try { const out = f(req) || {}; save(); res.json({ ok: true, ...out }); } catch (e) { res.status(e.status || 400).json({ error: e.message }); } };

  app.get('/api/public/signup/check', (req, res) => {
    if (!limit('sgc:' + req.ip, 40, 36e5)) return res.status(429).json({ error: 'Too many checks. Try again later.' });
    const email = normEmail(req.query.email); if (!EMAIL.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    const m = emailTaken(email); res.status(m ? 409 : 200).json(m ? { error: m } : { ok: true });
  });
  app.post('/api/public/signup', async (req, res) => {
    if (!limit('sg:' + req.ip, 5, 36e5)) return res.status(429).json({ error: 'Too many applications from this connection. Please try again later.' });
    if (req.body && req.body.website_url) return res.json({ ok: true, ref: 'AP-OK' }); // honeypot
    try {
      const r = submit(req.body);
      const sent = await deliverVerification(r.record, r.token, originOf(req));
      save();
      res.json({ ok: true, ref: r.ref, status: r.record.status, emailSent: sent.ok, verifySentTo: r.record.email, warning: sent.ok ? '' : 'Your application was saved, but the verification email could not be sent right now: ' + sent.error + ' Open the application status page to request a new link, or contact the office.' });
    } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
  });
  app.post('/api/public/signup/status', (req, res) => {
    if (!limit('sgs:' + req.ip, 20, 36e5)) return res.status(429).json({ error: 'Too many requests. Try again later.' });
    const ref = str(req.body.ref, 20).toUpperCase(), email = normEmail(req.body.email), a = db.signups.find(x => x.ref === ref && x.email === email);
    if (!a) return res.status(404).json({ error: 'No application matches that reference and email.' });
    const vp = verifyPub(a);
    res.json({ ref: a.ref, status: a.status, company: a.company, submitted: a.createdAt, reason: a.status === 'Rejected' ? a.reason : '', reviewed: a.reviewedAt || '', email: a.email, emailVerified: vp.status === 'verified' || a.status !== 'Unverified', verifySentAt: vp.sentAt, verifyExp: vp.exp, canResend: a.status === 'Unverified' });
  });
  app.post('/api/public/signup/resend', async (req, res) => {
    if (!limit('sgr:' + req.ip, 6, 36e5)) return res.status(429).json({ error: 'Too many resend requests. Try again later.' });
    try {
      const body = req.body || {}, ref = str(body.ref, 20).toUpperCase(), email = normEmail(body.email);
      if (!EMAIL.test(email)) throw err('Enter the email address you applied with.');
      let a = ref ? db.signups.find(x => x.ref === ref && x.email === email) : db.signups.slice().reverse().find(x => x.email === email && x.status === 'Unverified');
      if (!a) throw err('No application matches that reference and email.', 404);
      if (a.status === 'Pending' || a.status === 'Approved') throw err('This email address is already verified.' + (a.status === 'Pending' ? ' Your application is waiting for review.' : ' You can sign in.'), 409);
      if (a.status === 'Rejected') throw err('This application was not approved, so there is no verification email to resend.');
      if (a.status !== 'Unverified') throw err('This application does not need email verification.');
      const last = a.verify && a.verify.sentAt ? Date.parse(a.verify.sentAt) : 0;
      if (last && Date.now() - last < RESEND_COOLDOWN_MS) throw err('A verification email was sent less than a minute ago. Please check your inbox and spam folder, then try again.', 429);
      const token = issueVerify(a);
      const r = await deliverVerification(a, token, originOf(req));
      save();
      if (!r.ok) throw err('We could not send the verification email right now: ' + r.error, 502);
      res.json({ ok: true, ref: a.ref, email: a.email, message: 'A new verification link has been sent to ' + a.email + '. It expires in ' + VERIFY_HOURS + ' hours.' });
    } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
  });
  app.get('/verify-email', (req, res) => {
    if (!limit('sgv:' + req.ip, 60, 36e5)) return res.status(429).send(require('./render').infoPage('Too many requests', 'Please wait a little and try again.', false, '/'));
    try {
      const ref = str(req.query.ref, 20).toUpperCase(), token = String(req.query.token || '').slice(0, 200);
      const a = db.signups.find(x => x.ref === ref);
      const r = verifyEmail(ref, token); save();
      res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }).status(r.ok ? 200 : (r.expired || r.locked ? 410 : 400)).send(renderVerifyPage(r, a));
    } catch (e) { console.error('verify-email', e); res.status(500).send(require('./render').infoPage('Something went wrong', 'Please try again in a moment.', false, '/')); }
  });

  app.get('/api/admin/signups', auth, need, (req, res) => res.json({ items: db.signups.slice().reverse().map(a => pub(a)), pending: pendingCount(), unverified: unverifiedCount() }));
  app.get('/api/admin/signups/:id', auth, need, (req, res) => { const a = db.signups.find(x => x.id === req.params.id); if (!a) return res.status(404).json({ error: 'Not found' }); res.json(pub(a, true)); });
  app.get('/api/admin/signups/:id/doc/:kind', auth, need, (req, res) => {
    const a = db.signups.find(x => x.id === req.params.id), k = req.params.kind, d = a && a.docs && a.docs[k];
    if (!d || !DOCS[k]) return res.sendStatus(404);
    const f = path.join(KYC, a.ref, k + '.' + d.ext); if (!fs.existsSync(f)) return res.sendStatus(404);
    res.set({ 'Content-Type': MIME[d.ext], 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline; filename="' + a.ref + '-' + k + '.' + d.ext + '"', 'X-Content-Type-Options': 'nosniff' }).sendFile(f);
  });
  app.post('/api/admin/signups/:id/approve', auth, need, wrap(req => approve(req.u, req.params.id, req.body || {})));
  app.post('/api/admin/signups/:id/reject', auth, need, wrap(req => reject(req.u, req.params.id, req.body || {})));
  app.post('/api/admin/signups/:id/resend', auth, need, async (req, res) => {
    try {
      const a = db.signups.find(x => x.id === req.params.id); if (!a) throw err('Application not found', 404);
      if (a.status !== 'Unverified') throw err('This applicant has already verified their email.', 409);
      if (!EMAIL.test(a.email)) throw err('This application does not have a valid email address.');
      const token = issueVerify(a);
      const r = await deliverVerification(a, token, originOf(req));
      save();
      if (!r.ok) throw err('Could not send the verification email: ' + r.error, 502);
      PM.audit(req.u, 'partner.verification_resent', a.ref, {}); logAct(req.u, 'Verification email resent', a.ref + ' -> ' + a.email);
      res.json({ ok: true, message: 'Verification email sent to ' + a.email, verify: verifyPub(a) });
    } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
  });
}

/** Used by /api/login so an applicant who is not approved yet gets a clear message instead of "wrong password". */
function loginHint(login, password) {
  const a = db.signups.find(x => x.email === String(login || '').toLowerCase().trim() && x.status !== 'Approved');
  if (!a || !D.check(String(password || ''), a.pw)) return null;
  if (a.status === 'Unverified') return 'Your email address is not verified yet. Open the verification link we emailed you, or request a new link on the application status page (reference ' + a.ref + ').';
  if (a.status === 'Pending') return 'Your email is verified and your application (' + a.ref + ') is still being reviewed. You can sign in as soon as it is approved.';
  return 'Your application (' + a.ref + ') was not approved: ' + (a.reason || 'please contact the office') + '. You can apply again with corrected details.';
}
module.exports = { mount, loginHint, pendingCount, unverifiedCount, canReview, DOCS, submit, approve, reject, verifyEmail, issueVerify, deliverVerification, verifyPub };
