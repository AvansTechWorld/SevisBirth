// server.js — SevisBirth entry point.
import config, { assertProductionSafety } from './src/config.js';
import logger from './src/utils/logger.js';
import { createApp } from './src/app.js';
import { flush as flushStore } from './src/services/store.js';

assertProductionSafety(logger);

const app = createApp();

const server = app.listen(config.port, () => {
  logger.info(`SevisBirth listening on http://localhost:${config.port}`);
  logger.info(
    `mode=${config.env} demo=${config.demoMode} sso=${config.ssoConfigured ? 'configured' : 'BLANK'} pngcir=${
      config.upstreamConfigured ? 'configured' : 'BLANK'
    }`
  );
  if (config.usingMockSso) {
    logger.warn(`Running in DEMO mode — using the bundled mock SevisPass SSO at ${config.sso.serverUrl} (no real SevisPass configured).`);
  } else if (config.demoMode) {
    logger.warn('Running in DEMO mode — SevisPass SSO is not configured and the mock is disabled.');
  }
});

// Graceful shutdown so in-flight submits/persists finish.
function shutdown(signal) {
  logger.info(`${signal} received, shutting down...`);
  try { flushStore(); } catch (e) { logger.error('flush failed:', String(e)); }
  server.close(() => {
    logger.info('closed. bye.');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (r) => logger.error('unhandledRejection:', String(r)));
