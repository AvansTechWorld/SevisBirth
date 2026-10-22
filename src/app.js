// src/app.js
// Application assembly on the dependency-free framework. Security middleware
// runs first; then routes. Every page and API route except sign-in, health and
// the installable shell assets lives behind requireHealthWorker.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import config from './config.js';
import logger from './utils/logger.js';
import { createFramework, staticDir } from './utils/http.js';
import { sessionMiddleware } from './utils/session.js';
import { rateLimit, securityHeaders, requestLogger } from './utils/security.js';
import { requireHealthWorker, ensureCsrf } from './auth/middleware.js';
import authRoutes from './routes/auth.routes.js';
import verifyRoutes from './routes/verify.routes.js';
import registerRoutes from './routes/register.routes.js';
import syncRoutes from './routes/sync.routes.js';
import registrarRoutes from './routes/registrar.routes.js';
import mockSsoRoutes from './mock/mockSso.routes.js';
import { stats } from './services/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

export function createApp() {
  const app = createFramework({ jsonLimit: 262144, urlLimit: 65536 });

  // --- Global middleware -----------------------------------------------------
  app.use(securityHeaders({ isProd: config.isProd, webOrigin: config.sso.webOrigin }));
  app.use(requestLogger(logger));
  app.use(
    sessionMiddleware({
      secret: config.appSecret,
      secure: config.isProd,
      maxAge: 1000 * 60 * 60 * 12, // one working shift
    })
  );

  // Enter straight into the system as a verified health worker. This is a
  // deliberate product choice (the SevisPass CHW login is a claimed feature, not
  // performed in the demo), and it is INDEPENDENT of whether SevisPass is
  // configured — SSO credentials only control the parent/witness QR, not worker
  // entry. Set AUTO_ENTER_CHW=false to require a real login (future work).
  app.use((req, res, next) => {
    if (config.autoEnterChw && !req.session.chw) {
      req.session.chw = { uid: 'chw', name: 'Health Care Worker', facility: '', provDist: '', demo: config.demoMode };
    }
    next();
  });

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 40 });
  const apiLimiter = rateLimit({ windowMs: 60 * 1000, max: 120 });

  // --- Public endpoints ------------------------------------------------------
  app.get('/healthz', (req, res) =>
    res.json({
      status: 'ok',
      demoMode: config.demoMode,
      ssoConfigured: config.ssoConfigured,
      upstreamConfigured: config.upstreamConfigured,
      uptime: Math.round(process.uptime()),
      records: stats(),
    })
  );

  app.get('/api/runtime', (req, res) =>
    res.json({
      demoMode: config.demoMode,
      ssoConfigured: config.ssoConfigured,
      usingMockSso: config.usingMockSso,
      upstreamConfigured: config.upstreamConfigured,
      provider: 'SevisPass',
      registry: 'PNGCIR',
    })
  );

  // Service worker + manifest + icon must be reachable pre-auth so the app shell
  // can install and run offline.
  app.get('/sw.js', (req, res) =>
    res.sendFile(path.join(PUBLIC_DIR, 'sw.js'), { headers: { 'Cache-Control': 'no-cache' } })
  );
  app.get('/manifest.webmanifest', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'manifest.webmanifest')));
  app.get('/icon.svg', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'icon.svg')));
  app.get('/favicon.ico', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'icon.svg')));

  app.use('/auth', authLimiter, authRoutes);

  // In-process mock SevisPass SSO — plays the "other side" of the identity
  // verification handshake when no real SevisPass integration is configured
  // (see config.js usingMockSso). Harmless to mount even if unused: it only
  // ever gets called by SevisBirth's own verify flow or its own operator page.
  app.use('/mock-sso', apiLimiter, mockSsoRoutes);

  // PNGCIR registrar surface (separate actor; demo-only, no CHW gate)
  app.get('/registrar', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'registrar.html')));
  app.get('/registrar.js', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'registrar.js')));
  app.use('/registrar', ensureCsrf, registrarRoutes);

  // --- Authenticated zone ----------------------------------------------------
  app.use('/assets', requireHealthWorker, staticDir(path.join(PUBLIC_DIR, 'assets')));

  app.use('/api/verify', requireHealthWorker, ensureCsrf, apiLimiter, verifyRoutes);
  app.use('/api/registrations', requireHealthWorker, ensureCsrf, apiLimiter, registerRoutes);
  app.use('/api/sync', requireHealthWorker, ensureCsrf, apiLimiter, syncRoutes);

  // The app shell.
  app.get('/', requireHealthWorker, ensureCsrf, (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

  // --- Error handler ---------------------------------------------------------
  app.useError((err, req, res) => {
    logger.error('[app] unhandled:', err && err.message);
    if (!res.writableEnded) res.status(err.status || 500).json({ error: 'internal_error' });
  });

  return app;
}
