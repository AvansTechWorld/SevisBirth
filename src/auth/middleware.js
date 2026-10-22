// src/auth/middleware.js
// Access control + CSRF. Two rules enforced everywhere that matters:
//   1. requireHealthWorker — no verified CHW session, no access. This is the
//      single chokepoint behind every page and API route.
//   2. requireCsrf — state-changing requests must carry the double-submit token
//      and originate from our own web origin.
import config from '../config.js';
import { safeEqual, randomToken } from '../utils/crypto.js';

export function requireHealthWorker(req, res, next) {
  if (req.session?.chw?.uid) return next();
  // API callers get JSON; browser page navigations go to the login page.
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ error: 'authentication_required' });
  }
  return res.redirect('/auth/login');
}

// Issues a CSRF token bound to the session (double-submit cookie pattern).
export function ensureCsrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = randomToken();
  res.cookie('csrf', req.session.csrf, {
    httpOnly: false, // must be readable by the frontend to echo it back
    sameSite: 'lax',
    secure: config.isProd,
    path: '/',
  });
  next();
}

export function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  // Origin check (defence in depth alongside the token). Only enforced in
  // production, and loopback-tolerant so localhost / 127.0.0.1 / [::1] on the
  // same port count as the same origin. This stops a WEB_ORIGIN of
  // "http://localhost:3000" from 403-ing a browser opened at "http://127.0.0.1:3000".
  if (config.isProd && config.sso.webOrigin) {
    const origin = req.get('origin');
    if (origin && !originsMatch(origin, config.sso.webOrigin)) {
      return res.status(403).json({ error: 'bad_origin' });
    }
  }

  const header = req.get('x-csrf-token');
  if (!req.session.csrf || !header || !safeEqual(header, req.session.csrf)) {
    return res.status(403).json({ error: 'csrf_failed' });
  }
  return next();
}

// Compare two origins, treating loopback hosts as equivalent.
function originsMatch(a, b) {
  const norm = (o) => {
    try {
      const u = new URL(o);
      const host = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(u.hostname) ? 'loopback' : u.hostname;
      return `${u.protocol}//${host}:${u.port}`;
    } catch {
      return o;
    }
  };
  return norm(a) === norm(b);
}
