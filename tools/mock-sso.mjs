// tools/mock-sso.mjs
// A faithful local stand-in for the TECH5 Digital Identity SSO server, matching
// the published contract (authorize / session status / user). It lets you test
// and demo the REAL integration flow end-to-end without the live staged server:
// SevisBirth calls these endpoints exactly as it would call SevisPass.
//
// Run:  node tools/mock-sso.mjs        (listens on :5050)
// Then in SevisBirth's .env:
//   OIDC4VP_SERVER_URL=http://localhost:5050
//   CLIENT_ID=demo-client
//   CLIENT_SECRET=demo-secret
//   CALLBACK_URL=http://localhost:3000/auth/callback
//   ALLOWED_ORIGINS=http://localhost:3000
//
// A tiny operator page at http://localhost:5050/ lets you "scan" (approve) a
// pending session, standing in for a person tapping approve in SevisWallet.
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = 5050;
const sessions = new Map();
const rid = () => crypto.randomBytes(8).toString('hex');

function send(res, code, obj, type = 'application/json') {
  const body = type === 'application/json' ? JSON.stringify(obj) : obj;
  res.writeHead(code, {
    'content-type': type,
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type,x-client-id,x-client-secret,origin',
  });
  res.end(body);
}

function qrSvg(sessionId) {
  // A visibly QR-like placeholder that also shows the session id. (The real
  // server returns a genuinely scannable SVG.)
  let cells = '';
  const rngSeed = [...sessionId].reduce((a, c) => a + c.charCodeAt(0), 0);
  for (let y = 0; y < 21; y++)
    for (let x = 0; x < 21; x++)
      if ((x * 31 + y * 17 + rngSeed) % 3 === 0) cells += `<rect x="${x * 9}" y="${y * 9}" width="9" height="9"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="189" height="189" viewBox="0 0 189 189"><rect width="189" height="189" fill="#fff"/><g fill="#000">${cells}</g></svg>`;
}

// The verified-identity object the wallet discloses. Mirrors the shape the real
// SevisPass /api/user returns, so the relying party's normaliser handles both.
function credentialFor(id, s) {
  const [given, ...rest] = (s.name || 'Test User').split(' ');
  return {
    sub: 'did:sevispass:' + id,
    name: s.name || 'Test User',
    given_name: given,
    family_name: rest.join(' '),
    ageOver18: true,
    assurance_tier: 2,
    credentials: [],
  };
}

// Deliver the collected credential to the relying party's callback_url. Retries
// a couple of times because the callback is what unblocks the field flow — a
// single dropped packet shouldn't strand the health worker on the QR screen.
// The relying party can ALSO poll, so this is defence in depth, not the only
// path — but when it lands, verification completes without any polling at all.
async function deliverCallback(id, s) {
  if (!s.callbackUrl) return { attempted: false, reason: 'no_callback_url' };
  const payload = {
    session: id,
    sessionId: id,
    state: s.state,
    nonce: s.nonce,
    authenticated: true,
    user: credentialFor(id, s),
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(s.callbackUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const text = await r.text().catch(() => '');
      if (r.ok || r.status === 202) {
        console.log(`[mock-sso] callback delivered for ${id} -> ${r.status}`);
        return { attempted: true, ok: true, status: r.status, body: text.slice(0, 200) };
      }
      console.log(`[mock-sso] callback ${id} attempt ${attempt} -> HTTP ${r.status}: ${text.slice(0, 200)}`);
      if (attempt === 3) return { attempted: true, ok: false, status: r.status, body: text.slice(0, 200) };
    } catch (e) {
      console.log(`[mock-sso] callback ${id} attempt ${attempt} failed: ${e.message}`);
      if (attempt === 3) return { attempted: true, ok: false, error: e.message };
    }
    await new Promise((r) => setTimeout(r, 400 * attempt));
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === 'OPTIONS') return send(res, 204, {});

  // --- authorize -------------------------------------------------------------
  if (req.method === 'POST' && url.pathname === '/api/auth/third-party/authorize') {
    const cid = req.headers['x-client-id'];
    const csec = req.headers['x-client-secret'];
    const origin = req.headers['origin'];
    if (!cid || !csec) return send(res, 401, { error: 'Invalid client credentials' });
    if (!origin) return send(res, 403, { error: 'Invalid origin' });
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { state, nonce, callback_url } = JSON.parse(body || '{}');
      const sessionId = rid();
      sessions.set(sessionId, { authenticated: false, state, nonce, callbackUrl: callback_url || '', createdAt: Date.now() });
      console.log(`[mock-sso] authorize -> session ${sessionId} (origin ${origin}, callback ${callback_url || 'none'})`);
      send(res, 200, { qrCode: qrSvg(sessionId), sessionId, state, nonce });
    });
    return;
  }

  // --- session status --------------------------------------------------------
  if (req.method === 'GET' && url.pathname === '/api/session/status') {
    const id = url.searchParams.get('session');
    const s = sessions.get(id);
    if (!s) return send(res, 404, { error: 'Session not found' });
    return send(res, 200, { sessionId: id, authenticated: s.authenticated, hasRedirect: false });
  }

  // --- user ------------------------------------------------------------------
  if (req.method === 'GET' && url.pathname === '/api/user') {
    const id = url.searchParams.get('session');
    const s = sessions.get(id);
    if (!s || !s.authenticated) return send(res, 401, { error: 'Not authenticated' });
    const [given, ...rest] = (s.name || 'Test User').split(' ');
    return send(res, 200, {
      user: {
        sub: 'did:sevispass:' + id,
        name: s.name || 'Test User',
        given_name: given,
        family_name: rest.join(' '),
        ageOver18: true,
        assurance_tier: 2,
        credentials: [],
      },
      sessionId: id,
      fieldMappings: {},
    });
  }

  // --- operator "wallet": approve a pending session --------------------------
  // This stands in for a person tapping "approve" in SevisWallet after scanning
  // the QR. On approval the live server does two things: it flips the session to
  // authenticated (so a polling relying party sees it), AND — the important part
  // for an offline-tolerant relying party — it PUSHES the collected credential
  // to the relying party's registered callback_url. That push is exactly what
  // "the live system collects the credential and the submission proceeds" needs.
  if (req.method === 'POST' && url.pathname === '/approve') {
    const id = url.searchParams.get('session');
    const name = url.searchParams.get('name') || 'Test User';
    const s = sessions.get(id);
    if (!s) return send(res, 404, { error: 'no session' });
    s.authenticated = true;
    s.name = name;
    console.log(`[mock-sso] approved ${id} as ${name}`);
    // Fire-and-forget the callback delivery; report its outcome back to the
    // operator page so a misconfigured callback_url is visible immediately.
    const delivery = await deliverCallback(id, s);
    return send(res, 200, { ok: true, callback: delivery });
  }

  // --- operator page ---------------------------------------------------------
  if (req.method === 'GET' && url.pathname === '/') {
    const rows = [...sessions.entries()]
      .map(
        ([id, s]) =>
          `<tr><td>${id}</td><td>${s.authenticated ? '✅ ' + (s.name || '') : '⏳ pending'}</td><td>${
            s.authenticated ? '' : `<button onclick="approve('${id}')">Approve as SevisWallet</button>`
          }</td></tr>`
      )
      .join('');
    return send(
      res,
      200,
      `<!doctype html><meta charset=utf8><title>Mock SevisPass SSO</title>
      <style>body{font-family:system-ui;margin:2rem;background:#0c0f14;color:#eee}table{border-collapse:collapse;width:100%}td{border:1px solid #333;padding:.5rem}button{padding:.4rem .8rem;background:#E8A838;border:0;border-radius:6px;cursor:pointer}h1{color:#E8A838}</style>
      <h1>Mock SevisPass SSO — operator</h1>
      <p>Stands in for a person approving in SevisWallet. Refreshes every 2s.</p>
      <table><tr><th>Session</th><th>Status</th><th></th></tr>${rows || '<tr><td colspan=3>No sessions yet — start a scan in SevisBirth.</td></tr>'}</table>
      <script>function approve(id){const n=prompt('Name to present','Mary Songo');fetch('/approve?session='+id+'&name='+encodeURIComponent(n||'Test User'),{method:'POST'}).then(()=>location.reload())}
      setTimeout(()=>location.reload(),2000)</script>`,
      'text/html'
    );
  }

  send(res, 404, { error: 'not_found' });
});

server.listen(PORT, () => console.log(`[mock-sso] SevisPass SSO mock on http://localhost:${PORT}`));
