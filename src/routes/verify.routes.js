// src/routes/verify.routes.js
// SevisPass verification for parent and witness — REAL credential only.
//
// The demo/simulate bypass has been removed: a session can only become
// 'verified' when a genuine SevisWallet presentation is confirmed by the
// SevisPass server, delivered either as a server-to-server callback
// (POST /auth/callback) or read back via an authenticated status/user poll.
// There is no local "simulate scan" path and no fake QR fallback.
import { Router } from '../utils/http.js';
import * as sso from '../auth/ssoClient.js';
import { requireCsrf } from '../auth/middleware.js';
import { audit } from '../services/audit.js';
import logger from '../utils/logger.js';

const router = Router();

// Start a scan session and return the SevisPass-issued QR (SVG). Requires SSO to
// be configured — without real credentials there is nothing genuine to scan.
router.post('/start', requireCsrf, async (req, res) => {
  const purpose = req.body?.purpose === 'witness' ? 'witness' : 'parent';
  if (!sso.isConfigured()) {
    return res.status(503).json({ error: 'sso_not_configured', detail: 'SevisPass SSO must be configured to verify identity.' });
  }
  try {
    const real = await sso.initiateAuth(); // POST {server}/api/auth/third-party/authorize
    sso.noteRealSession(real.sessionId, { purpose, state: real.state, nonce: real.nonce });
    audit('verify.start', { actor: req.session.chw?.uid || 'chw', subject: real.sessionId, detail: purpose });
    res.json({ sessionId: real.sessionId, qrSvg: real.qrSvg, purpose, source: 'sevispass' });
  } catch (e) {
    logger.warn(`verify.start.error ${purpose} -> status=${e.status || '?'} ${e.message}` + (e.body ? ' body=' + JSON.stringify(e.body).slice(0, 300) : ''));
    res.status(502).json({ error: 'sso_unreachable', detail: e.message });
  }
});

// Poll a scan session. Verification completes only against SevisPass: either the
// callback already delivered the verified person (push), or an authenticated
// status/user poll confirms it (pull).
router.get('/:id', async (req, res) => {
  const id = req.params.id;
  if (!sso.isRealSession(id)) return res.status(404).json({ error: 'unknown_session' });
  try {
    // Push: did the callback already deliver the verified person?
    const pushed = sso.getRealSession(id);
    if (pushed && pushed.authenticated && pushed.person) {
      audit('verify.ok', { subject: id, detail: 'callback' });
      return res.json({ status: 'verified', person: pushed.person });
    }
    // Pull: poll SevisPass status, then fetch the user (both use client creds).
    const status = await sso.getStatus(id);
    logger.info(`verify.poll.status ${id} -> ${JSON.stringify(status)}`);
    if (!sso.isAuthenticatedStatus(status)) return res.json({ status: 'pending' });
    const u = await sso.getUser(id);
    logger.info(`verify.poll.user ${id} -> ${JSON.stringify(u)}`);
    const person = sso.normalizePerson(sso.extractUser(u));
    if (!person || !person.sub) return res.json({ status: 'pending', note: 'authenticated_but_no_person' });
    sso.completeRealSession(id, person);
    audit('verify.ok', { subject: id, detail: 'poll' });
    return res.json({ status: 'verified', person });
  } catch (e) {
    // Surface WHY rather than silently hanging on "waiting": a 401/403 (missing
    // creds) or 404 (wrong session id / endpoint) is logged here for diagnosis.
    logger.warn(`verify.poll.error ${id} -> status=${e.status || '?'} ${e.message}` + (e.body ? ' body=' + JSON.stringify(e.body).slice(0, 300) : ''));
    res.json({ status: 'pending', note: 'poll_error' });
  }
});

export default router;
