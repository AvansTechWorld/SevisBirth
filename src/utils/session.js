// src/utils/session.js
// Server-side sessions without express-session. A signed session-id cookie
// points at an in-memory store. The HMAC signature makes the id unforgeable;
// session data never leaves the server. Single-instance by design (one process
// per clinic kit); swap the Map for Redis to scale horizontally.
import crypto from 'node:crypto';
import { safeEqual, randomToken } from './crypto.js';

const store = new Map(); // sid -> { data, expires }

function sign(sid, secret) {
  const mac = crypto.createHmac('sha256', secret).update(sid).digest('base64url');
  return `${sid}.${mac}`;
}
function unsign(signed, secret) {
  if (!signed || !signed.includes('.')) return null;
  const idx = signed.lastIndexOf('.');
  const sid = signed.slice(0, idx);
  const mac = signed.slice(idx + 1);
  const expected = crypto.createHmac('sha256', secret).update(sid).digest('base64url');
  return safeEqual(mac, expected) ? sid : null;
}

function sweep() {
  const now = Date.now();
  for (const [sid, e] of store) if (e.expires < now) store.delete(sid);
}
setInterval(sweep, 60_000).unref?.();

export function sessionMiddleware({ secret, cookieName = 'sb.sid', secure = false, maxAge = 12 * 3600 * 1000 }) {
  return function session(req, res, next) {
    const signed = req.cookies[cookieName];
    let sid = signed ? unsign(signed, secret) : null;
    let entry = sid ? store.get(sid) : null;

    if (!entry) {
      sid = randomToken(24);
      entry = { data: {}, expires: Date.now() + maxAge };
      store.set(sid, entry);
    } else {
      entry.expires = Date.now() + maxAge; // rolling expiry
    }

    const writeCookie = () =>
      res.cookie(cookieName, sign(sid, secret), { httpOnly: true, sameSite: 'Lax', secure, maxAge });

    // Bind req.session to a data object, adding non-enumerable helpers so they
    // never get iterated or serialized alongside real session data.
    const bind = (dataObj) => {
      req.session = dataObj;
      Object.defineProperty(req.session, 'destroy', {
        configurable: true,
        enumerable: false,
        value: (cb) => {
          store.delete(sid);
          cb && cb();
        },
      });
      Object.defineProperty(req.session, 'regenerate', {
        configurable: true,
        enumerable: false,
        value: (cb) => {
          store.delete(sid);
          sid = randomToken(24);
          entry = { data: {}, expires: Date.now() + maxAge };
          store.set(sid, entry);
          bind(entry.data); // req.session now points at the fresh object
          writeCookie();
          cb && cb();
        },
      });
    };

    bind(entry.data);
    writeCookie();
    next();
  };
}
