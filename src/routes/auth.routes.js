// src/routes/auth.routes.js
// Session identity for the health worker.
//
// SIGN-IN — pick a seeded identity, no password.
// The login screen lists a fixed roster of demo health workers (see
// services/seedUsers.js). Choosing one signs you in as that person: their
// real name and facility flow through to every record they register, and the
// header shows who's signed in. This replaces an earlier "type anything"
// password form, which accepted any credentials and always logged everyone
// in as a generic "Health Care Worker" regardless of what was typed — this
// picker makes that explicit instead of silently faking it. A real
// deployment would replace this with SevisPass worker sign-in (scan) or a
// real user store; nothing here is an access control.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from '../utils/http.js';
import config from '../config.js';
import * as sso from '../auth/ssoClient.js';
import { ensureCsrf, requireCsrf } from '../auth/middleware.js';
import { publicChwList, findChwByUid } from '../services/seedUsers.js';
import { audit } from '../services/audit.js';
import logger from '../utils/logger.js';

const router = Router();
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');

// Serve the login page (sets the CSRF cookie so the picker can POST).
router.get('/login', ensureCsrf, (req, res) => {
  if (req.session?.chw?.uid) return res.redirect('/');
  res.sendFile(path.join(PUBLIC_DIR, 'login.html'));
});

// Serve the login page's script (pre-auth, so it can't live under /assets).
router.get('/login.js', (req, res) => {
  res.set('Content-Type', 'application/javascript; charset=utf-8');
  res.sendFile(path.join(PUBLIC_DIR, 'login.js'));
});

// The roster the login picker renders. Safe demo data only.
router.get('/users', (req, res) => {
  res.json({ chw: publicChwList() });
});

// Sign in as a seeded identity — no password, uid must match the roster.
router.post('/login', ensureCsrf, requireCsrf, (req, res) => {
  const uid = String(req.body?.uid || '').trim();
  const user = findChwByUid(uid);
  if (!user) return res.status(400).json({ ok: false, error: 'unknown_user' });

  req.session.chw = {
    uid: user.uid,
    name: user.name,
    role: user.role,
    facility: user.facility,
    provDist: user.provDist,
    demo: true,
  };
  audit('chw.login', { actor: req.session.chw.uid, detail: 'seeded-login' });
  res.json({ ok: true, redirect: '/' });
});

router.get('/me', (req, res) => {
  if (!req.session?.chw?.uid && !req.session?.chw?.name) return res.status(401).json({ authenticated: false });
  const c = req.session.chw;
  res.json({ authenticated: true, demoMode: config.demoMode, chw: { uid: c.uid, name: c.name, role: c.role, facility: c.facility, provDist: c.provDist, demo: !!c.demo } });
});

router.post('/logout', (req, res) => {
  const uid = req.session?.chw?.uid;
  req.session.destroy(() => {
    if (uid) audit('chw.logout', { actor: uid });
    res.clearCookie('sb.sid');
    res.json({ ok: true });
  });
});

// SevisPass verification callback. This is the URL registered as CALLBACK_URL
// (real SevisPass, or the bundled mock — see config.js usingMockSso). After
// SevisWallet (or the mock) confirms the person, the SSO side reaches this
// endpoint. We pull the verified identity with getUser() (which uses the
// client credentials) and complete the session the frontend is polling.
// Tolerant of delivery shape: session id may arrive as session/sessionId/state,
// and the person may be posted directly or fetched via getUser.
async function handleCallback(req, res) {
  const q = { ...(req.query || {}), ...(req.body || {}) };
  // Log the raw shape the staging server actually delivers. The first time a
  // real callback lands, its field names may differ from our mock — this line
  // makes that visible instead of guessing.
  logger.info(`verify.callback.hit ${req.method} keys=[${Object.keys(q).join(',')}]`);

  const rawId = q.session || q.sessionId || q.session_id || q.state || q.code || null;
  if (!rawId) return res.status(400).json({ error: 'missing_session' });

  // Resolve to the sessionId the frontend is polling. The staging server may
  // correlate the callback by `state` rather than the sessionId it returned —
  // resolveRealSessionId handles both. Unknown → reject (can't be spoofed).
  const sessionId = sso.resolveRealSessionId(rawId);
  if (!sessionId) {
    audit('verify.callback.unknown', { subject: String(rawId) });
    return res.status(404).json({ error: 'unknown_session' });
  }

  // Defence in depth: if the caller echoes `state`, it must match what we issued
  // for this session (guards against a callback being replayed onto another).
  const known = sso.getRealSession(sessionId);
  const providedState = q.state != null ? String(q.state) : null;
  if (known?.state && providedState && providedState !== String(known.state)) {
    audit('verify.callback.bad_state', { subject: sessionId });
    return res.status(400).json({ error: 'state_mismatch' });
  }

  try {
    let person = null;
    // Preferred path: the live server POSTs the collected credential directly.
    if (q.user || q.name || q.sub) {
      person = sso.normalizePerson(q.user || q);
    }
    // Fallback: pull it from SevisPass using our client credentials.
    if (!person || !person.sub) {
      const u = await sso.getUser(sessionId);
      logger.info(`verify.callback.user ${sessionId} -> ${JSON.stringify(u)}`);
      person = sso.normalizePerson(sso.extractUser(u));
    }
    if (!person || !person.sub) {
      audit('verify.callback.empty', { subject: sessionId });
      return res.status(202).json({ ok: false, note: 'no_identity_yet' });
    }
    sso.completeRealSession(sessionId, person);
    audit('verify.callback.ok', { subject: sessionId });
    // Browser hits (redirect flow) get a friendly page; server posts get JSON.
    if ((req.get('accept') || '').includes('text/html')) {
      return res.send('<!doctype html><meta charset="utf-8"><title>Verified</title><body style="font-family:system-ui;text-align:center;padding:48px;color:#171A21"><div style="font-size:44px">✅</div><h2>Identity verified</h2><p style="color:#727888">You can return to the health worker to continue.</p></body>');
    }
    res.json({ ok: true, sessionId });
  } catch (e) {
    audit('verify.callback.error', { subject: sessionId, detail: e.message });
    res.status(502).json({ error: 'callback_failed', detail: e.message });
  }
}
router.get('/callback', handleCallback);
router.post('/callback', handleCallback);

export default router;
