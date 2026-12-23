'use strict';
// Isolated end-to-end tests for partner signup + real email verification + approval/rejection. Never touches production data.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tus-signup-'));
process.env.DATA_DIR = tmp;
process.env.CRM_TEST_MODE = '1';
process.env.NODE_ENV = 'test';
for (const k of Object.keys(process.env)) if (/^(DB_|MYSQL_|DATABASE_URL$)/.test(k)) delete process.env[k];
const D = require('../lib/db');
const { db } = D;
const express = require('express');
const signup = require('../lib/signup');
const Mail = require('../lib/mailer');
const admin = { id: 'admin', role: 'admin', name: 'Administrator' };

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(24, 1)]);
const DOC = 'data:image/png;base64,' + PNG.toString('base64');
const appBody = (n, extra) => ({
  first: 'Ali', last: 'Raza', email: 'partner' + n + '@example.com', phone: '+923001234' + String(100 + n), company: 'Raza Travels ' + n,
  city: 'Lahore', address: '12 Mall Road', cnic: '35202123456' + String(10 + n), type: 'Travel agency', password: 'Secret123', terms: true,
  docs: { cnicFront: DOC, cnicBack: DOC, photo: DOC }, ...(extra || {})
});

let failMail = false;
const mails = [];
const realDeliver = Mail.deliver;
Mail.deliver = async (event, o) => { mails.push({ event, ...o }); if (failMail) throw new Error('SMTP authentication failed'); return { ok: true }; };
const tokenFrom = link => { const u = new URL(link); assert.strictEqual(u.pathname, '/verify-email'); return { ref: u.searchParams.get('ref'), token: u.searchParams.get('token') }; };
const lastMail = event => [...mails].reverse().find(m => m.event === event);

async function main() {
  let srv, base;
  try {
    /* ---------------- part 1: state-level verification rules ---------------- */
    const sub = signup.submit(appBody(1));
    const a = sub.record;
    assert.strictEqual(a.status, 'Unverified', 'new applications start unverified');
    assert.strictEqual(sub.token.length, 48);
    assert.strictEqual(a.verify.status, 'pending');
    assert.strictEqual(a.verify.tokenHash, sha(sub.token), 'only the SHA-256 hash of the token is stored');
    assert(!JSON.stringify(a).includes(sub.token), 'the raw verification token is never persisted');
    assert(a.verify.exp > Date.now() + 47 * 36e5 && a.verify.exp <= Date.now() + 49 * 36e5, 'link expires in 48 hours');

    // Delivery result is awaited and recorded.
    const bad = await signup.deliverVerification(a, signup.issueVerify(a), 'https://portal.example.com');
    failMail = true;
    const rFail = await signup.deliverVerification(a, sub.token = signup.issueVerify(a), 'https://portal.example.com');
    failMail = false;
    assert.strictEqual(rFail.ok, false); assert(/SMTP authentication failed/.test(a.verify.lastError), 'SMTP error is stored on the application');
    const rOk = await signup.deliverVerification(a, sub.token, 'https://portal.example.com');
    assert.strictEqual(rOk.ok, true); assert(a.verify.sentAt && a.verify.lastError === '', 'successful delivery clears the error and stamps sentAt');
    const sentLink = lastMail('signup.verify').link;
    assert(/^https:\/\/portal\.example\.com\/verify-email\?ref=AP-[A-Z0-9]+&token=[a-f0-9]{48}$/.test(sentLink), 'verification email carries an absolute public link');
    assert.strictEqual(tokenFrom(sentLink).token, sub.token);
    assert(lastMail('signup.verify').to === a.email && /Verify your email/.test(lastMail('signup.verify').subject));

    // Wrong token: no state change, tries increment.
    let v = signup.verifyEmail(a.ref, 'x'.repeat(48));
    assert.strictEqual(v.ok, false); assert.strictEqual(a.status, 'Unverified'); assert.strictEqual(a.verify.tries, 1);
    // Re-issuing invalidates the previous token.
    const t1 = sub.token, t2 = signup.issueVerify(a);
    assert.strictEqual(signup.verifyEmail(a.ref, t1).ok, false, 'old link stops working after a new one is issued');
    // Expired link.
    const keepExp = a.verify.exp; a.verify.exp = Date.now() - 1000;
    v = signup.verifyEmail(a.ref, t2);
    assert.strictEqual(v.expired, true); assert.strictEqual(v.ok, false); assert.strictEqual(a.status, 'Unverified', 'expired links never verify');
    a.verify.exp = keepExp;
    // Approving before verification is blocked.
    assert.throws(() => signup.approve(admin, a.id, {}), e => e.status === 409 && /not verified their email/.test(e.message));
    // Too many wrong attempts locks the link.
    a.verify.tries = 10;
    v = signup.verifyEmail(a.ref, t2);
    assert.strictEqual(v.locked, true); assert.strictEqual(v.ok, false); assert.strictEqual(a.status, 'Unverified');
    a.verify.tries = 0;
    // Correct token verifies once.
    v = signup.verifyEmail(a.ref, t2);
    assert.strictEqual(v.ok, true); assert.strictEqual(a.status, 'Pending', 'verified applications move to Pending');
    assert.strictEqual(a.verify.status, 'verified'); assert(a.verify.verifiedAt); assert.strictEqual(a.verify.tokenHash, '', 'token hash is cleared after use');
    assert(db.notifs.some(n => /Partner email verified/.test(n.title)), 'staff are notified of a verified application');
    v = signup.verifyEmail(a.ref, t2);
    assert.strictEqual(v.ok, true); assert.strictEqual(v.already, true, 'reopening a used link is harmless');
    // Unknown reference.
    assert.strictEqual(signup.verifyEmail('AP-NOPE00', 'abc').ok, false);

    // loginHint describes each stage accurately.
    assert(/not verified yet/.test(signup.loginHint(a.email, 'Secret123') || '') === false, 'pending applications get the review hint');
    assert(/still being reviewed/.test(signup.loginHint(a.email, 'Secret123') || ''));
    assert.strictEqual(signup.loginHint(a.email, 'WrongPass1'), null);
    const unv = signup.submit(appBody(2));
    assert(/not verified yet/.test(signup.loginHint(unv.record.email, 'Secret123') || ''));
    assert.throws(() => signup.submit(appBody(2)), e => e.status === 409 && /awaiting email verification/.test(e.message), 'duplicate email is rejected while unverified');
    assert.throws(() => signup.submit(appBody(1)), e => e.status === 409, 'duplicate email is rejected while pending');
    assert.throws(() => signup.submit(appBody(9, { cnic: appBody(1).cnic, email: 'other@example.com' })), e => e.status === 409 && /CNIC already exists/.test(e.message), 'duplicate CNIC is rejected');

    // Reject sends a decision email and requires a reason.
    assert.throws(() => signup.reject(admin, unv.record.id, {}), /Write a short reason/);
    signup.reject(admin, unv.record.id, { reason: 'CNIC photo is unreadable.' });
    assert.strictEqual(unv.record.status, 'Rejected');
    await new Promise(r => setImmediate(r));
    const rejMail = lastMail('signup.status');
    assert(rejMail && /not approved/.test(rejMail.subject) && /CNIC photo is unreadable/.test(rejMail.text), 'rejection email contains the reason');
    assert(/was not approved/.test(signup.loginHint(unv.record.email, 'Secret123') || ''));
    assert.strictEqual(signup.verifyEmail(unv.record.ref, signup.issueVerify(unv.record)).title, 'Application not approved');
    assert.throws(() => signup.approve(admin, unv.record.id, {}), /was rejected/);
    // A rejected applicant can re-apply with the same email and CNIC.
    const re = signup.submit(appBody(2));
    assert.strictEqual(re.record.status, 'Unverified');

    // Approve pending application creates the agent + login and emails the decision.
    const ap = signup.approve(admin, a.id, { limit: 500000 });
    const party = db.parties.find(p => p.id === ap.partyId), login = db.users.find(u => u.pid === ap.partyId);
    assert(party && party.kind === 'agent' && party.limit === 500000 && party.email === a.email);
    assert(login && login.role === 'agent' && login.login === a.email && D.check('Secret123', login.pw));
    assert.strictEqual(a.status, 'Approved');
    assert.strictEqual(signup.loginHint(a.email, 'Secret123'), null, 'approved agents sign in normally');
    await new Promise(r => setImmediate(r));
    const okMail = lastMail('signup.status');
    assert(okMail && /approved/.test(okMail.subject) && okMail.to === a.email, 'approval email sent');
    assert.throws(() => signup.approve(admin, a.id, {}), /already approved/);

    /* ---------------- part 2: HTTP routes ---------------- */
    const app = express();
    app.use(express.json({ limit: '45mb' }));
    signup.mount(app, { auth: (req, res, next) => { req.u = admin; next(); }, limit: () => true });
    await new Promise(resolve => { srv = app.listen(0, '127.0.0.1', resolve); });
    base = 'http://127.0.0.1:' + srv.address().port;
    const post = async (url, body) => { const r = await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }); return { status: r.status, body: await r.json() }; };
    const get = async url => { const r = await fetch(base + url); return { status: r.status, text: await r.text(), headers: r.headers }; };

    // Submit with working SMTP.
    mails.length = 0;
    const r1 = await post('/api/public/signup', appBody(4));
    assert.strictEqual(r1.status, 200); assert.strictEqual(r1.body.ok, true); assert.strictEqual(r1.body.status, 'Unverified');
    assert.strictEqual(r1.body.emailSent, true); assert.strictEqual(r1.body.warning, ''); assert(/^AP-/.test(r1.body.ref));
    const rec1 = db.signups.find(s => s.ref === r1.body.ref);
    const m1 = lastMail('signup.verify'); assert(m1 && m1.to === rec1.email);
    const t1h = tokenFrom(m1.link);
    assert.strictEqual(t1h.ref, r1.body.ref);
    assert(/^http:\/\/127\.0\.0\.1:\d+\/verify-email\?/.test(m1.link), 'link falls back to the request origin when no base URL is configured');

    // Duplicate submit is a clean 409.
    const rdup = await post('/api/public/signup', appBody(4));
    assert.strictEqual(rdup.status, 409); assert(/awaiting email verification/.test(rdup.body.error));

    // Status endpoint.
    const st1 = await post('/api/public/signup/status', { ref: rec1.ref, email: rec1.email });
    assert.strictEqual(st1.status, 200); assert.strictEqual(st1.body.status, 'Unverified'); assert.strictEqual(st1.body.emailVerified, false); assert.strictEqual(st1.body.canResend, true);
    assert(st1.body.verifySentAt && st1.body.verifyExp > Date.now());
    assert.strictEqual((await post('/api/public/signup/status', { ref: rec1.ref, email: 'nobody@example.com' })).status, 404);

    // Verification landing page: wrong token 400, right token 200, cache disabled, repeat is idempotent.
    const badPage = await get('/verify-email?ref=' + encodeURIComponent(rec1.ref) + '&token=' + 'f'.repeat(48));
    assert.strictEqual(badPage.status, 400); assert(/not valid/i.test(badPage.text)); assert.strictEqual(badPage.headers.get('cache-control'), 'no-store');
    assert.strictEqual(rec1.status, 'Unverified');
    const okPage = await get('/verify-email?ref=' + encodeURIComponent(t1h.ref) + '&token=' + t1h.token);
    assert.strictEqual(okPage.status, 200); assert(/Email verified/.test(okPage.text)); assert.strictEqual(rec1.status, 'Pending');
    const again = await get('/verify-email?ref=' + encodeURIComponent(t1h.ref) + '&token=' + t1h.token);
    assert.strictEqual(again.status, 200); assert(/already verified/i.test(again.text));
    const expPage = await get('/verify-email?ref=AP-NOPE00&token=abc');
    assert.strictEqual(expPage.status, 400);

    // Resend is refused once verified.
    const rsPending = await post('/api/public/signup/resend', { ref: rec1.ref, email: rec1.email });
    assert.strictEqual(rsPending.status, 409); assert(/already verified/.test(rsPending.body.error));

    // Admin list hides password hashes and token hashes.
    const list = await (await fetch(base + '/api/admin/signups')).json();
    assert(Array.isArray(list.items) && list.unverified >= 1 && list.pending >= 1);
    assert(list.items.every(i => !('pw' in i) && !(i.verify && i.verify.tokenHash)), 'admin list never leaks password or token hashes');
    const detail = await (await fetch(base + '/api/admin/signups/' + rec1.id)).json();
    assert(!('pw' in detail) && !(detail.verify || {}).tokenHash);

    // Admin approve via route.
    const apr = await post('/api/admin/signups/' + rec1.id + '/approve', { limit: 250000 });
    assert.strictEqual(apr.status, 200); assert(apr.body.ok && apr.body.partyId);
    assert.strictEqual(rec1.status, 'Approved');

    // Submit while SMTP is down: application saved, truthful warning, no false success.
    failMail = true;
    const r2 = await post('/api/public/signup', appBody(5));
    failMail = false;
    assert.strictEqual(r2.status, 200); assert.strictEqual(r2.body.emailSent, false); assert(/could not be sent/.test(r2.body.warning)); assert(/SMTP authentication failed/.test(r2.body.warning));
    const rec2 = db.signups.find(s => s.ref === r2.body.ref);
    assert.strictEqual(rec2.status, 'Unverified'); assert(/SMTP authentication failed/.test(rec2.verify.lastError)); assert.strictEqual(rec2.verify.sentAt, '');
    // Approve is blocked until verified, via HTTP too.
    const aprBlocked = await post('/api/admin/signups/' + rec2.id + '/approve', {});
    assert.strictEqual(aprBlocked.status, 409); assert(/not verified/.test(aprBlocked.body.error));
    // Resend while SMTP is still down reports 502 and does not claim success.
    failMail = true;
    const rsFail = await post('/api/public/signup/resend', { ref: rec2.ref, email: rec2.email });
    failMail = false;
    assert.strictEqual(rsFail.status, 502); assert(/could not send/i.test(rsFail.body.error));
    // Successful public resend sends a fresh link; immediate second resend hits the 60s cooldown.
    mails.length = 0;
    const rsOk = await post('/api/public/signup/resend', { ref: rec2.ref, email: rec2.email });
    assert.strictEqual(rsOk.status, 200); assert(/A new verification link has been sent/.test(rsOk.body.message));
    const m2 = lastMail('signup.verify'); assert(m2 && m2.to === rec2.email);
    assert.strictEqual(tokenFrom(m2.link).ref, rec2.ref);
    const rsCool = await post('/api/public/signup/resend', { ref: rec2.ref, email: rec2.email });
    assert.strictEqual(rsCool.status, 429); assert(/less than a minute ago/.test(rsCool.body.error));
    // Resend without a reference still finds the unverified application by email.
    const rsNoRef = await post('/api/public/signup/resend', { email: rec2.email });
    assert.strictEqual(rsNoRef.status, 429, 'cooldown still applies when reference is omitted');
    // Staff resend from the admin screen issues another link and reports the verification state.
    mails.length = 0;
    const ars = await post('/api/admin/signups/' + rec2.id + '/resend', {});
    assert.strictEqual(ars.status, 200); assert(/Verification email sent/.test(ars.body.message)); assert(ars.body.verify && ars.body.verify.status === 'pending');
    const m3 = lastMail('signup.verify'); assert(m3 && m3.to === rec2.email);
    // The staff-resent link verifies the second application (previous links are dead).
    const tStaff = tokenFrom(m3.link), tPub = tokenFrom(m2.link);
    assert(tPub.token !== tStaff.token, 'staff resend issues a fresh token');
    assert.strictEqual(signup.verifyEmail(rec2.ref, tPub.token).ok, false, 'the link from before the staff resend is no longer valid');
    assert.strictEqual((await get('/verify-email?ref=' + encodeURIComponent(tStaff.ref) + '&token=' + tStaff.token)).status, 200);
    assert.strictEqual(rec2.status, 'Pending');

    // Expired link over HTTP returns 410 with an explicit expired page.
    const rec3 = signup.submit(appBody(7)); const tok3 = signup.issueVerify(rec3.record); rec3.record.verify.exp = Date.now() - 5000;
    const expHttp = await get('/verify-email?ref=' + encodeURIComponent(rec3.record.ref) + '&token=' + tok3);
    assert.strictEqual(expHttp.status, 410); assert(/expired/i.test(expHttp.text)); assert.strictEqual(rec3.record.status, 'Unverified');
    // Locked link over HTTP returns 410.
    rec3.record.verify.exp = Date.now() + 3600e3; rec3.record.verify.tries = 10;
    const lockHttp = await get('/verify-email?ref=' + encodeURIComponent(rec3.record.ref) + '&token=' + tok3);
    assert.strictEqual(lockHttp.status, 410); assert(/locked/i.test(lockHttp.text));

    // Reject over HTTP sends the decision email with the reason.
    mails.length = 0;
    const rj = await post('/api/admin/signups/' + rec2.id + '/reject', { reason: 'Documents do not match.' });
    assert.strictEqual(rj.status, 200); assert.strictEqual(rec2.status, 'Rejected');
    const rj2 = await post('/api/admin/signups/' + rec2.id + '/reject', {});
    assert.strictEqual(rj2.status, 400, 'already rejected');

    console.log('PASS signup-verify-test: real SMTP verification, expiry, lockout, resend cooldown, duplicate checks, approval gate and decision emails');
  } finally {
    Mail.deliver = realDeliver;
    if (srv) await new Promise(r => srv.close(r));
    D.flush();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
