// src/services/audit.js
// Append-only, hash-chained audit log. Civil registration is a legal record, so
// every state change is written to an immutable trail. Each entry embeds the
// hash of the previous entry, so any tampering breaks the chain.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_DIR = path.join(__dirname, '..', '..', 'logs');
const AUDIT_FILE = path.join(LOG_DIR, 'audit.log');

fs.mkdirSync(LOG_DIR, { recursive: true });

let prevHash = '0'.repeat(64);
try {
  const existing = fs.readFileSync(AUDIT_FILE, 'utf8').trim().split('\n').filter(Boolean);
  if (existing.length) prevHash = JSON.parse(existing[existing.length - 1]).hash;
} catch {
  /* fresh log */
}

// Never write PII into the audit trail — only identifiers, actor, and action.
export function audit(action, meta = {}) {
  const entry = {
    at: new Date().toISOString(),
    action,
    actor: meta.actor || 'system',
    subject: meta.subject || null,
    detail: meta.detail || null,
    prev: prevHash,
  };
  entry.hash = crypto
    .createHash('sha256')
    .update(prevHash + JSON.stringify(entry))
    .digest('hex');
  prevHash = entry.hash;
  try { fs.appendFileSync(AUDIT_FILE, JSON.stringify(entry) + '\n'); } catch (e) { /* best effort */ }
  return entry;
}
