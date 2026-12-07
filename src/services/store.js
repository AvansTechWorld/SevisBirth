// src/services/store.js
// Server-side persistence. Uses an atomic-write JSON file so the pilot needs no
// database. The interface is deliberately small so it can be swapped for
// Postgres/SQLite in production without touching callers.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import logger from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'registrations.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

let db = {
  registrations: [], // canonical, server-accepted records
  idempotency: {}, // idempotencyKey -> registrationId (dedupe retries)
  seq: 0, // monotonically increasing counter for human-readable ids
};

function load() {
  try {
    if (fs.existsSync(DB_FILE)) {
      db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      db.registrations ||= [];
      db.idempotency ||= {};
      db.seq ||= db.registrations.length;
    }
  } catch (e) {
    logger.error('[store] failed to load db, starting empty:', e.message);
  }
}

function persist() {
  // Atomic write: write to temp then rename (rename is atomic on POSIX).
  // Synchronous so a crash or restart never loses an accepted registration.
  try {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DB_FILE);
  } catch (e) {
    logger.error('[store] persist failed:', e.message);
  }
}

// Kept for callers that expect an explicit flush (now a no-op; writes are sync).
export function flush() {
  persist();
}

load();

export function nextRegistrationId(year = new Date().getFullYear()) {
  db.seq += 1;
  return `SB-${year}-${String(db.seq).padStart(5, '0')}`;
}

export function findByIdempotencyKey(key) {
  const id = db.idempotency[key];
  if (!id) return null;
  return db.registrations.find((r) => r.id === id) || null;
}

export function saveRegistration(record, idempotencyKey) {
  db.registrations.push(record);
  if (idempotencyKey) db.idempotency[idempotencyKey] = record.id;
  persist();
  return record;
}

export function updateRegistration(id, patch) {
  const r = db.registrations.find((x) => x.id === id);
  if (!r) return null;
  Object.assign(r, patch);
  persist();
  return r;
}

export function getRegistration(id) {
  return db.registrations.find((r) => r.id === id) || null;
}

export function listRegistrations(filter = {}) {
  let rows = db.registrations;
  if (filter.chwUid) rows = rows.filter((r) => r.registeredByUid === filter.chwUid);
  if (filter.status) rows = rows.filter((r) => r.status === filter.status);
  return rows;
}

// Exposed for the dedup service: records that could collide with a new one.
export function allRegistrations() {
  return db.registrations;
}

export function stats() {
  return {
    total: db.registrations.length,
    pending: db.registrations.filter((r) => r.status === 'submitted' || r.status === 'accepted' || r.status === 'queued' || r.status === 'flagged').length,
    registered: db.registrations.filter((r) => r.status === 'registered').length,
    needsAttention: db.registrations.filter((r) => r.status === 'needs_attention').length,
    accepted: db.registrations.filter((r) => r.status === 'accepted').length,
    flagged: db.registrations.filter((r) => r.dedupFlag).length,
  };
}
