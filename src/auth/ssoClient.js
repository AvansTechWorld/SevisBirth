// src/auth/ssoClient.js
// SevisPass / TECH5 Digital Identity SSO integration, built to the published
// OIDC4VP third-party contract (trust-id-hn.tech5.tech/docs.html).
//
// The SSO server does the hard parts: it generates the QR (returned as an SVG
// string) and verifies the wallet's presentation. Our app is a thin relying
// party that (1) starts a session, (2) shows the QR, (3) polls status, and
// (4) fetches the authenticated user. The CLIENT_SECRET lives ONLY here in the
// backend and is never exposed to the browser (their sample puts it in
// front-end JS — we deliberately don't).
//
// Contract:
//   POST {SERVER}/api/auth/third-party/authorize
//        headers: X-Client-ID, X-Client-Secret, Origin, Content-Type
//        body:    { callback_url, state, nonce }
//        -> { qrCode:<svg>, sessionId, state, nonce }
//   GET  {SERVER}/api/session/status?session=<id>
//        -> { sessionId, authenticated, hasRedirect, redirect }
//   GET  {SERVER}/api/user?session=<id>
//        -> { user:{ sub, name, email, ageOver18, validUntil, credentials[] }, fieldMappings }
import config from '../config.js';
import logger from '../utils/logger.js';
import { randomToken } from '../utils/crypto.js';

const TIMEOUT_MS = 12_000;

async function call(path, { method = 'GET', headers = {}, body } = {}) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(config.sso.serverUrl.replace(/\/$/, '') + path, {
      method,
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const err = new Error(`sso_${res.status}`);
      err.status = res.status;
      err.body = data;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

// The auth headers every authorize call needs. Origin is REQUIRED by the SSO
// server for CORS/allow-list validation (their docs note "Invalid client
// credentials" is often actually an Origin mismatch).
function authHeaders() {
  return {
    'X-Client-ID': config.sso.clientId,
    'X-Client-Secret': config.sso.clientSecret,
    Origin: config.sso.webOrigin || config.sso.allowedOrigin || '',
  };
}

// 1) Start an authentication session -> QR (SVG) + sessionId.
export async function initiateAuth() {
  const state = randomToken();
  const nonce = randomToken();
  const data = await call('/api/auth/third-party/authorize', {
    method: 'POST',
    headers: authHeaders(),
    body: { callback_url: config.sso.callbackUrl, state, nonce },
  });
  // Tolerant extraction — the staging server may name these fields differently
  // (session_id / id / session; qr / qrSvg / qr_code / image). If we grabbed the
  // wrong key the frontend would poll /api/verify/undefined and hang on "waiting"
  // even though the scan succeeded, so we log exactly what came back and fail
  // loudly instead of silently returning an undefined session id.
  const sessionId =
    data.sessionId || data.session_id || data.sessionID || data.session || data.id || null;
  const qrSvg =
    data.qrCode || data.qr || data.qrSvg || data.qr_code || data.qrImage || data.image || data.svg || '';
  logger.info(
    `[sso] authorize <- keys=[${Object.keys(data || {}).join(',')}] sessionId=${sessionId ? 'ok' : 'MISSING'} qr=${qrSvg ? 'ok' : 'MISSING'}`
  );
  if (!sessionId) {
    const e = new Error('sso_no_session_id');
    e.body = data;
    throw e;
  }
  return { qrSvg, sessionId, state, nonce };
}

// 2) Poll whether the user has completed the wallet scan. Auth headers are
// REQUIRED here too — status/user are privileged endpoints; without the client
// credentials the real server returns 401/403 and the poll silently hangs.
export async function getStatus(sessionId) {
  return call('/api/session/status?session=' + encodeURIComponent(sessionId), { headers: authHeaders() });
}

// 3) Fetch the authenticated user's disclosed attributes (privileged — needs creds).
export async function getUser(sessionId) {
  const data = await call('/api/user?session=' + encodeURIComponent(sessionId), { headers: authHeaders() });
  return data.user ? data : { user: data };
}

export function isConfigured() {
  return config.ssoConfigured;
}

// ---- Real (SevisPass-issued) session tracking -------------------------------
// A real scan can be completed two ways: SevisPass POSTs the verified identity
// to our callback URL, OR we poll getStatus/getUser. Both funnel through this
// store so whichever arrives first completes the session the frontend polls.
const realSessions = new Map();
// Secondary index: the staging server may correlate the callback by `state`
// rather than by the sessionId it returned. Map state -> sessionId so a callback
// arriving with only `state` still resolves to the session the frontend polls.
const realByState = new Map();

export function noteRealSession(sessionId, meta = {}) {
  realSessions.set(sessionId, { createdAt: Date.now(), person: null, ...meta });
  if (meta.state) realByState.set(String(meta.state), sessionId);
}
export function isRealSession(sessionId) {
  return realSessions.has(sessionId);
}
export function getRealSession(sessionId) {
  return realSessions.get(sessionId) || null;
}
// Resolve an incoming callback identifier (which may be the sessionId OR the
// state) to the sessionId the frontend is polling. Returns null if unknown.
export function resolveRealSessionId(idOrState) {
  if (idOrState == null) return null;
  const key = String(idOrState);
  if (realSessions.has(key)) return key;
  if (realByState.has(key)) return realByState.get(key);
  return null;
}
// Called by the callback endpoint once SevisPass returns the verified person.
export function completeRealSession(sessionId, person) {
  const s = realSessions.get(sessionId) || { createdAt: Date.now() };
  s.person = person;
  s.authenticated = true;
  realSessions.set(sessionId, s);
  return s;
}
// Normalise SevisPass's user object into the shape the app records.
export function normalizePerson(user) {
  if (!user) return null;
  const g = user.given_name || user.givenName || user.first_name || user.firstName;
  const f = user.family_name || user.familyName || user.last_name || user.lastName;
  return {
    sub: user.sub || user.id || user.did || user.user_id || user.userId || user.subject || null,
    name: user.name || user.full_name || user.fullName || user.display_name || [g, f].filter(Boolean).join(' ') || null,
    tier: user.assurance_tier ?? user.tier ?? user.loa ?? null,
    ageOver18: user.ageOver18 ?? user.age_over_18 ?? user.over18 ?? null,
  };
}

// Is this status response "authenticated/verified"? Tolerant of field naming
// across SevisPass/TECH5 sandbox variants (authenticated, verified, status:...).
export function isAuthenticatedStatus(s) {
  if (!s) return false;
  if (s.authenticated === true || s.verified === true || s.done === true || s.success === true || s.completed === true) return true;
  const v = String(s.status || s.state || s.result || s.phase || '').toLowerCase();
  return ['authenticated', 'verified', 'completed', 'complete', 'success', 'succeeded', 'approved', 'done', 'ok'].includes(v);
}

// Pull the user object out of a getUser response, wherever it lives.
export function extractUser(u) {
  if (!u) return null;
  return u.user || (u.data && (u.data.user || u.data)) || u.claims || u.subject || u.profile || u;
}

if (!config.ssoConfigured) {
  logger.warn('[sso] SevisPass SSO is not configured — identity verification is disabled until SSO_SERVER_URL/CLIENT_ID/CALLBACK_URL are set.');
}
