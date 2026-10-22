// src/utils/http.js
// A tiny, dependency-free web framework built on node:http with an
// Express-compatible surface (app.get/post/use, Router, req.query/body/params,
// res.json/status/redirect/sendFile/cookie). This removes the entire npm
// supply chain: SevisBirth installs with `node server.js` and nothing else —
// which matters when the target is a clinic with no reliable connectivity.
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { URL } from 'node:url';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function parseCookies(header = '') {
  const out = {};
  header.split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i < 0) return;
    const k = p.slice(0, i).trim();
    const v = p.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  });
  return out;
}

function serializeCookie(name, value, opts = {}) {
  let s = `${name}=${encodeURIComponent(value)}`;
  if (opts.maxAge != null) s += `; Max-Age=${Math.floor(opts.maxAge / 1000)}`;
  if (opts.expires) s += `; Expires=${opts.expires.toUTCString()}`;
  s += `; Path=${opts.path || '/'}`;
  if (opts.httpOnly) s += '; HttpOnly';
  if (opts.secure) s += '; Secure';
  s += `; SameSite=${opts.sameSite || 'Lax'}`;
  return s;
}

function readBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limitBytes) {
        reject(Object.assign(new Error('payload_too_large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Enhance the raw req/res into express-like objects.
function enhance(req, res, baseUrl) {
  const u = new URL(req.url, baseUrl);
  req.pathname = u.pathname;
  req.path = u.pathname;
  req.query = Object.fromEntries(u.searchParams.entries());
  req.params = {};
  req.cookies = parseCookies(req.headers.cookie || '');
  req.get = (h) => req.headers[String(h).toLowerCase()];

  res.locals = {};
  res._handled = false; // set true the moment any response method is invoked
  res.set = (k, v) => {
    res.setHeader(k, v);
    return res;
  };
  res.status = (c) => {
    res.statusCode = c;
    return res;
  };
  res._cookies = [];
  res.cookie = (name, value, opts) => {
    res._cookies.push(serializeCookie(name, value, opts));
    res.setHeader('Set-Cookie', res._cookies.slice());
    return res;
  };
  res.clearCookie = (name, opts = {}) => {
    res.cookie(name, '', { ...opts, maxAge: 0, expires: new Date(0) });
    return res;
  };
  res.json = (obj) => {
    if (res._handled || res.writableEnded) return;
    res._handled = true;
    const body = JSON.stringify(obj);
    if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    endMaybeGzip(req, res, Buffer.from(body));
  };
  res.send = (data) => {
    if (res._handled || res.writableEnded) return;
    if (typeof data === 'object' && data !== null && !Buffer.isBuffer(data)) return res.json(data);
    res._handled = true;
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data));
    if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'text/html; charset=utf-8');
    endMaybeGzip(req, res, buf);
  };
  res.redirect = (loc) => {
    if (res._handled || res.writableEnded) return;
    res._handled = true;
    res.statusCode = 302;
    res.setHeader('Location', loc);
    res.end();
  };
  res.sendFile = (filePath, options = {}) => {
    res._handled = true; // claim responsibility synchronously (read is async)
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      if (options.headers) for (const [k, v] of Object.entries(options.headers)) res.setHeader(k, v);
      endMaybeGzip(req, res, data);
    });
  };
  return req;
}

function endMaybeGzip(req, res, buf) {
  const accept = req.headers['accept-encoding'] || '';
  const ctype = String(res.getHeader('Content-Type') || '');
  const compressible = /json|text|javascript|svg|manifest/.test(ctype);
  if (compressible && buf.length > 1024 && /\bgzip\b/.test(accept)) {
    zlib.gzip(buf, (err, gz) => {
      if (err) {
        res.end(buf);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.end(gz);
    });
  } else {
    res.end(buf);
  }
}

// --- Router ------------------------------------------------------------------
function compilePath(prefix) {
  // Supports '/a/:id' style params; prefix mounts match by startsWith.
  const keys = [];
  const pattern = prefix
    .replace(/\/+$/, '')
    .replace(/:[^/]+/g, (m) => {
      keys.push(m.slice(1));
      return '([^/]+)';
    });
  return { keys, re: new RegExp('^' + (pattern || '') + '/?$') };
}

export function Router() {
  const stack = [];
  const add = (method, pathStr, handlers) => {
    const { keys, re } = compilePath(pathStr);
    stack.push({ method, pathStr, keys, re, handlers: handlers.flat(), mount: false });
  };
  const router = {
    stack,
    get: (p, ...h) => (add('GET', p, h), router),
    post: (p, ...h) => (add('POST', p, h), router),
    put: (p, ...h) => (add('PUT', p, h), router),
    delete: (p, ...h) => (add('DELETE', p, h), router),
    use: (p, ...h) => {
      if (typeof p === 'function') {
        h = [p, ...h];
        p = '/';
      }
      stack.push({ method: '*', pathStr: p, mount: true, handlers: h.flat() });
      return router;
    },
  };
  return router;
}

async function runStack(stack, req, res, basePath = '') {
  for (const layer of stack) {
    if (res._handled || res.writableEnded) return;
    const rel = req.path.slice(basePath.length) || '/';

    if (layer.mount) {
      const mp = layer.pathStr === '/' ? '' : layer.pathStr;
      if (rel === mp || rel.startsWith(mp + '/') || mp === '') {
        const nextBase = basePath + mp;
        for (const h of layer.handlers) {
          if (res._handled || res.writableEnded) return;
          if (h.stack) {
            await runStack(h.stack, req, res, nextBase);
            if (res._handled || res.writableEnded) return;
          } else {
            const done = await invoke(h, req, res);
            if (!done) return; // handler didn't call next -> stop chain
          }
        }
      }
      continue;
    }

    if (layer.method !== '*' && layer.method !== req.method) continue;
    const m = layer.re.exec(rel);
    if (!m) continue;
    layer.keys.forEach((k, i) => (req.params[k] = decodeURIComponent(m[i + 1])));
    for (const h of layer.handlers) {
      if (res.writableEnded) return;
      const done = await invoke(h, req, res);
      if (!done) return;
    }
    return; // matched a route; stop
  }
}

// Invoke a single (req,res,next) handler. Resolves true if next() was called.
function invoke(handler, req, res) {
  return new Promise((resolve, reject) => {
    let called = false;
    const next = (err) => {
      called = true;
      if (err) return reject(err);
      resolve(true);
    };
    Promise.resolve(handler(req, res, next))
      .then(() => {
        if (!called) resolve(false); // handler ended the response itself
      })
      .catch(reject);
  });
}

export function createFramework({ jsonLimit = 262144, urlLimit = 65536 } = {}) {
  const app = Router();
  const errorHandlers = [];
  app.useError = (fn) => errorHandlers.push(fn);

  const server = http.createServer(async (req, res) => {
    const base = `http://${req.headers.host || 'localhost'}`;
    enhance(req, res, base);
    try {
      // Body parsing (json / urlencoded) for methods that carry a body.
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        const ctype = String(req.headers['content-type'] || '');
        const limit = ctype.includes('json') ? jsonLimit : urlLimit;
        const raw = await readBody(req, limit);
        if (raw.length) {
          if (ctype.includes('application/json')) {
            try {
              req.body = JSON.parse(raw.toString('utf8'));
            } catch {
              // Malformed JSON is a client error, not a server crash.
              res.statusCode = 400;
              res.json({ error: 'invalid_json' });
              return;
            }
          } else if (ctype.includes('application/x-www-form-urlencoded')) {
            req.body = Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
          } else {
            req.rawBody = raw;
            req.body = {};
          }
        } else {
          req.body = {};
        }
      } else {
        req.body = {};
      }

      await runStack(app.stack, req, res, '');
      if (!res._handled && !res.writableEnded) {
        res.statusCode = 404;
        res.json({ error: 'not_found' });
      }
    } catch (err) {
      if (errorHandlers.length && !res._handled && !res.writableEnded) {
        try {
          await errorHandlers[0](err, req, res, () => {});
          return;
        } catch {
          /* fall through */
        }
      }
      if (!res._handled && !res.writableEnded) {
        res.statusCode = err.status || 400;
        res.json({ error: err.status === 413 ? 'payload_too_large' : 'bad_request' });
      }
    }
  });

  app.listen = (...args) => server.listen(...args);
  app.server = server;
  return app;
}

// Static file middleware factory. The stat check is synchronous so next() and
// sendFile happen inside the handler's lifecycle (the framework's invoke model
// treats a returned-without-next handler as terminal; an async next() here would
// race the 404 fallback). Files are small app-shell assets, so statSync is fine.
export function staticDir(root) {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const name = path.basename(req.path); // leaf only — no path traversal
    const filePath = path.join(root, name);
    if (!filePath.startsWith(root)) return next();
    let st;
    try {
      st = fs.statSync(filePath);
    } catch {
      return next();
    }
    if (!st.isFile()) return next();
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.sendFile(filePath); // claims res._handled synchronously
  };
}
