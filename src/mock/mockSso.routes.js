// src/mock/mockSso.routes.js
// A faithful in-process stand-in for the TECH5 / SevisPass SSO server,
// mounted at /mock-sso. It implements the exact same contract SevisBirth's
// real client (src/auth/ssoClient.js) speaks — authorize / session status /
// user — so the verification flow works end-to-end without a live SevisPass
// server. This is what makes a public demo deployment (e.g. on Render)
// completable by one person in one browser tab: nothing is faked at the
// SevisBirth end, we simply run the "other side" of the same protocol
// ourselves, in-process, instead of requiring a second real system.
//
// This is derived from tools/mock-sso.mjs (a faithful standalone version of
// the same server, kept for local two-process testing). Only ever wired up
// automatically when no real SevisPass credentials are configured — see
// config.js.
import crypto from 'node:crypto';
import { Router } from '../utils/http.js';

const router = Router();
const sessions = new Map(); // sessionId -> { authenticated, state, nonce, callbackUrl, name, createdAt }
const rid = () => crypto.randomBytes(8).toString('hex');

function qrSvg(sessionId) {
  // Visibly QR-like placeholder carrying the session id — not meant to be
  // scanned by a real device, since there's no real device in this flow.
  let cells = '';
  const seed = [...sessionId].reduce((a, c) => a + c.charCodeAt(0), 0);
  for (let y = 0; y < 21; y++)
    for (let x = 0; x < 21; x++)
      if ((x * 31 + y * 17 + seed) % 3 === 0) cells += `<rect x="${x * 9}" y="${y * 9}" width="9" height="9"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="189" height="189" viewBox="0 0 189 189"><rect width="189" height="189" fill="#fff"/><g fill="#000">${cells}</g></svg>`;
}

function credentialFor(id, s) {
  const [given, ...rest] = (s.name || 'Test Person').split(' ');
  return {
    sub: 'did:sevispass:' + id,
    name: s.name || 'Test Person',
    given_name: given,
    family_name: rest.join(' '),
    ageOver18: true,
    assurance_tier: 2,
    credentials: [],
  };
}

// Push the collected credential to the relying party's callback URL, exactly
// as the real SevisPass server would. Best-effort — polling is the fallback.
async function deliverCallback(id, s) {
  if (!s.callbackUrl) return;
  const payload = { session: id, sessionId: id, state: s.state, nonce: s.nonce, authenticated: true, user: credentialFor(id, s) };
  try {
    await fetch(s.callbackUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // The relying party's own poll of /api/session/status + /api/user covers this.
  }
}

router.post('/api/auth/third-party/authorize', (req, res) => {
  const cid = req.get('x-client-id');
  const csec = req.get('x-client-secret');
  const origin = req.get('origin');
  if (!cid || !csec) return res.status(401).json({ error: 'Invalid client credentials' });
  if (!origin) return res.status(403).json({ error: 'Invalid origin' });
  const { state, nonce, callback_url } = req.body || {};
  const sessionId = rid();
  sessions.set(sessionId, { authenticated: false, state, nonce, callbackUrl: callback_url || '', createdAt: Date.now() });
  res.json({ qrCode: qrSvg(sessionId), sessionId, state, nonce });
});

router.get('/api/session/status', (req, res) => {
  const s = sessions.get(req.query.session);
  if (!s) return res.status(404).json({ error: 'Session not found' });
  res.json({ sessionId: req.query.session, authenticated: s.authenticated, hasRedirect: false });
});

router.get('/api/user', (req, res) => {
  const id = req.query.session;
  const s = sessions.get(id);
  if (!s || !s.authenticated) return res.status(401).json({ error: 'Not authenticated' });
  res.json({ user: credentialFor(id, s), sessionId: id, fieldMappings: {} });
});

// Stands in for the person tapping "Approve" in SevisWallet after scanning.
// Called directly by the SevisBirth frontend (same origin) when running
// against the internal mock, right next to the QR — see app.js simulateScan /
// simulateWitness. No credentials required: this endpoint plays the *wallet*
// side of the handshake, not the relying party side.
router.post('/approve', async (req, res) => {
  const id = req.query.session;
  const name = (req.query.name || 'Test Person').toString().slice(0, 120);
  const s = sessions.get(id);
  if (!s) return res.status(404).json({ error: 'no_session' });
  s.authenticated = true;
  s.name = name;
  await deliverCallback(id, s);
  res.json({ ok: true });
});

// A tiny operator page — useful when demonstrating the two-actor flow (worker
// device + parent device) side by side, or for manual testing.
router.get('/', (req, res) => {
  const rows = [...sessions.entries()]
    .slice(-25)
    .reverse()
    .map(([id, s]) => `<tr><td>${id}</td><td>${s.authenticated ? '✅ ' + (s.name || '') : '⏳ pending'}</td><td>${
      s.authenticated ? '' : `<button onclick="approve('${id}')">Approve as SevisWallet</button>`
    }</td></tr>`)
    .join('');
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html><meta charset="utf-8"><title>Mock SevisPass SSO</title>
    <style>body{font-family:system-ui;margin:2rem;background:#0c0f14;color:#eee}table{border-collapse:collapse;width:100%}td{border:1px solid #333;padding:.5rem}button{padding:.4rem .8rem;background:#E8A838;border:0;border-radius:6px;cursor:pointer}h1{color:#E8A838}</style>
    <h1>Mock SevisPass SSO — operator</h1>
    <p>Stands in for a person approving in SevisWallet. Running in-process inside SevisBirth. Refreshes every 2s.</p>
    <table><tr><th>Session</th><th>Status</th><th></th></tr>${rows || '<tr><td colspan=3>No sessions yet.</td></tr>'}</table>
    <script src="/mock-sso/operator.js" defer></script>`);
});

router.get('/operator.js', (req, res) => {
  res.set('Content-Type', 'application/javascript; charset=utf-8');
  res.send(`function approve(id){const n=prompt('Name to present','Mary Songo');fetch('/mock-sso/approve?session='+id+'&name='+encodeURIComponent(n||'Test Person'),{method:'POST'}).then(()=>location.reload())}
setTimeout(()=>location.reload(),2000);`);
});

export default router;
