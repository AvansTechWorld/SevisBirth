// src/utils/logger.js
// Minimal structured logger. Avoids leaking secrets by only logging what it's given.
const ts = () => new Date().toISOString();
const line = (level, args) =>
  `${ts()} ${level.padEnd(5)} ${args
    .map((a) => (typeof a === 'string' ? a : safe(a)))
    .join(' ')}`;

function safe(o) {
  try {
    return JSON.stringify(o);
  } catch {
    return String(o);
  }
}

const logger = {
  info: (...a) => console.log(line('INFO', a)),
  warn: (...a) => console.warn(line('WARN', a)),
  error: (...a) => console.error(line('ERROR', a)),
  debug: (...a) => {
    if (process.env.NODE_ENV !== 'production') console.log(line('DEBUG', a));
  },
};

export default logger;
