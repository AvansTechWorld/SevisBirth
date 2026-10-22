// src/config.js
// Loads configuration from process.env and an optional .env file (parsed here,
// so there's no dotenv dependency). The SevisPass and PNGCIR integration fields
// are intentionally allowed to be blank: when blank, the app runs in DEMO mode
// with simulated verification so it can be piloted offline in the field.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// --- minimal .env loader (no dependency) ------------------------------------
function loadDotEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const rawLine of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}
loadDotEnv();

const str = (v, d = '') => (v == null ? d : String(v).trim());
const num = (v, d) => (v == null || v === '' ? d : Number(v));

// Tolerant env lookup: matches keys case-insensitively and ignores spaces,
// underscores, and hyphens. So OIDC4VP_SERVER_URL, SSOSERVERURL, "sso server
// url", Client_ID, CLIENT-ID, "web origin" etc. all resolve correctly — people
// type these differently and a silent mismatch just drops you into demo mode.
const _envNorm = {};
for (const [k, v] of Object.entries(process.env)) {
  if (v == null || String(v).trim() === '') continue; // don't let blank .env lines clobber real values
  _envNorm[k.toLowerCase().replace(/[\s_-]/g, '')] = v;
}
const env = (...names) => {
  for (const n of names) {
    const hit = _envNorm[n.toLowerCase().replace(/[\s_-]/g, '')];
    if (hit != null && String(hit).trim() !== '') return String(hit).trim();
  }
  return '';
};

const APP_SECRET =
  env('APP_SECRET', 'APPSECRET') ||
  // Ephemeral fallback so dev works out-of-the-box. NOT for production —
  // sessions reset on restart and records signed with it can't be re-verified.
  crypto.randomBytes(48).toString('hex');

// Best-effort external origin so a deploy needs zero manual config to be
// reachable at its own URL. Render sets RENDER_EXTERNAL_URL automatically;
// other hosts can still set WEB_ORIGIN explicitly.
const inferredOrigin =
  env('WEB_ORIGIN', 'WEBORIGIN', 'ORIGIN') ||
  str(process.env.RENDER_EXTERNAL_URL) ||
  (str(process.env.NODE_ENV) === 'production' ? '' : `http://localhost:${num(process.env.PORT, 3000)}`);

const sso = {
  // Accepts OIDC4VP_SERVER_URL, SSO_SERVER_URL, SSOSERVERURL, "SSO Server URL"…
  serverUrl: env('OIDC4VP_SERVER_URL', 'SSO_SERVER_URL', 'SSOSERVERURL', 'SSO_URL'),
  clientId: env('CLIENT_ID', 'CLIENTID'),
  clientSecret: env('CLIENT_SECRET', 'CLIENTSECRET'),
  callbackUrl: env('CALLBACK_URL', 'CALLBACKURL', 'REDIRECT_URI', 'REDIRECT_URL'),
  webOrigin: inferredOrigin,
  // Registered origin sent as the `Origin` header on authorize calls (required
  // by the SSO server for allow-list validation). Falls back to WEB_ORIGIN.
  allowedOrigin: env('ALLOWED_ORIGINS', 'ALLOWEDORIGINS').split(',')[0].trim() || inferredOrigin,
  scopes: str(process.env.SSO_SCOPES, 'openid profile health_worker'),
  roleClaim: str(process.env.CHW_ROLE_CLAIM, 'role'),
  roleValue: str(process.env.CHW_ROLE_VALUE, 'health_worker'),
  // Verifier profile (fill from DICT for live SevisPass). Blank trustedIssuers
  // = accept any validly-signed issuer (correct for DEMO with the mock wallet).
  expectedVct: str(process.env.SEVISPASS_VCT, 'SevisPassIdentityCredential'),
  trustedIssuers: str(process.env.SEVISPASS_TRUSTED_ISSUERS)
    ? str(process.env.SEVISPASS_TRUSTED_ISSUERS).split(',').map((x) => x.trim()).filter(Boolean)
    : [],
};

const pngcir = {
  submitUrl: str(process.env.PNGCIR_SUBMIT_URL),
  apiKey: str(process.env.PNGCIR_API_KEY),
};

// A real SevisPass integration was explicitly supplied.
const realSsoConfigured = Boolean(sso.serverUrl && sso.clientId && sso.callbackUrl);

// No real SevisPass? Wire the identity-verification step to the bundled
// in-process mock SSO server (src/mock/mockSso.routes.js, mounted at
// /mock-sso) instead of leaving it dead. Set DISABLE_MOCK_SSO=true to turn
// this off and run with verification genuinely unavailable.
const mockSsoDisabled = env('DISABLE_MOCK_SSO', 'DISABLEMOCKSSO').toLowerCase() === 'true';
const usingMockSso = !realSsoConfigured && !mockSsoDisabled && Boolean(inferredOrigin);
if (usingMockSso) {
  sso.serverUrl = inferredOrigin.replace(/\/$/, '') + '/mock-sso';
  sso.clientId = sso.clientId || 'demo-client';
  sso.clientSecret = sso.clientSecret || 'demo-secret';
  sso.callbackUrl = sso.callbackUrl || inferredOrigin.replace(/\/$/, '') + '/auth/callback';
  sso.allowedOrigin = sso.allowedOrigin || inferredOrigin;
}

const ssoConfigured = realSsoConfigured || usingMockSso;
const upstreamConfigured = Boolean(pngcir.submitUrl);

const config = {
  env: str(process.env.NODE_ENV, 'development'),
  isProd: str(process.env.NODE_ENV) === 'production',
  port: num(process.env.PORT, 3000),
  appSecret: APP_SECRET,
  appSecretProvided: Boolean(str(process.env.APP_SECRET)),
  sso,
  pngcir,
  ssoConfigured,
  realSsoConfigured,
  usingMockSso,
  upstreamConfigured,
  // demoMode = nothing here is talking to the real, live PNGCIR ecosystem.
  demoMode: !realSsoConfigured,
  // Worker entry. By default the app shows the sign-in picker. Set
  // AUTO_ENTER_CHW=true to skip it and enter straight in (used by the test
  // harness). Independent of SevisPass config either way.
  autoEnterChw: env('AUTO_ENTER_CHW', 'AUTOENTERCHW').toLowerCase() === 'true',
  dedup: { nearMatchThreshold: num(process.env.DEDUP_NEARMATCH_THRESHOLD, 0.8) },
};

// Fail fast on genuinely unsafe production configs, but never block DEMO piloting.
export function assertProductionSafety(log) {
  if (!config.isProd) return;
  const problems = [];
  if (!config.appSecretProvided) problems.push('APP_SECRET must be set in production');
  if (!ssoConfigured) problems.push('SevisPass SSO (SSO_SERVER_URL/CLIENT_ID/CALLBACK_URL) must be configured in production');
  if (!sso.clientSecret && ssoConfigured) problems.push('CLIENT_SECRET should be set for a confidential Relying Party');
  if (!sso.webOrigin) problems.push('WEB_ORIGIN must be set in production');
  if (problems.length) {
    for (const p of problems) log.error(`[config] ${p}`);
    throw new Error('Refusing to start in production with unsafe configuration. See errors above.');
  }
}

export default config;
