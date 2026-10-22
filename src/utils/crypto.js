// src/utils/crypto.js
// Security primitives used across auth and record integrity.
import crypto from 'node:crypto';

export const b64url = (buf) =>
  Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const b64urlToBuf = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// --- PKCE (RFC 7636, S256) ---------------------------------------------------
export function createPkce() {
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge, method: 'S256' };
}

// --- CSRF / replay nonces ----------------------------------------------------
export const randomToken = (bytes = 32) => b64url(crypto.randomBytes(bytes));

// Constant-time string comparison.
export function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

// --- Record sealing (tamper evidence) ---------------------------------------
// A canonical HMAC over the record so any later mutation is detectable and the
// same logical record always produces the same idempotency fingerprint.
export function canonicalize(obj) {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(canonicalize).join(',') + ']';
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(obj[k])).join(',') + '}';
}

export function sealRecord(record, secret) {
  const payload = canonicalize(record);
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifySeal(record, seal, secret) {
  return safeEqual(sealRecord(record, secret), seal);
}

// Deterministic fingerprint for dedup / idempotency when the client didn't
// supply a key. Based on the fields that make a birth registration unique.
export function fingerprint(parts) {
  return crypto.createHash('sha256').update(canonicalize(parts)).digest('hex').slice(0, 32);
}

// --- Minimal JWT verification (for SevisPass id_token) -----------------------
// Verifies RS256/ES256 signatures against a JWKS. Kept dependency-free.
export function decodeJwt(token) {
  const [h, p, s] = String(token).split('.');
  if (!h || !p || !s) throw new Error('Malformed JWT');
  return {
    header: JSON.parse(b64urlToBuf(h).toString('utf8')),
    payload: JSON.parse(b64urlToBuf(p).toString('utf8')),
    signingInput: `${h}.${p}`,
    signature: b64urlToBuf(s),
  };
}

function jwkToKeyObject(jwk) {
  return crypto.createPublicKey({ key: jwk, format: 'jwk' });
}

export function verifyJwtSignature(decoded, jwk) {
  const alg = decoded.header.alg;
  const key = jwkToKeyObject(jwk);
  if (alg === 'RS256') {
    return crypto.verify('RSA-SHA256', Buffer.from(decoded.signingInput), key, decoded.signature);
  }
  if (alg === 'ES256') {
    return crypto.verify(
      'sha256',
      Buffer.from(decoded.signingInput),
      { key, dsaEncoding: 'ieee-p1363' },
      decoded.signature
    );
  }
  throw new Error(`Unsupported JWT alg: ${alg}`);
}
