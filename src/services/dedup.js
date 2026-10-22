// src/services/dedup.js
// Composite-key deduplication. The key that catches the SAME BIRTH registered
// twice is: parent SevisPass subject + child DOB + birth place. Newborn
// biometrics are intentionally not used (unreliable); the parent's verified
// SevisPass identity is the anchor. Suspected duplicates are flagged for the
// registrar to review — never silently dropped.
import { allRegistrations } from './store.js';
import { fingerprint } from '../utils/crypto.js';

export function compositeKey({ sub, childDob, birthPlace }) {
  return fingerprint({ sub: (sub || '').toLowerCase(), dob: childDob || '', place: (birthPlace || '').trim().toLowerCase() });
}

export function serverDedup(record) {
  const key = compositeKey({ sub: record.verification?.sub, childDob: record.child?.dob, birthPlace: record.birth?.place });
  const matches = allRegistrations().filter((r) => r.compositeKey === key && r.id !== record.id);
  return {
    method: 'composite-key',
    status: matches.length ? 'match' : 'clear',
    compositeKey: key,
    matchedIds: matches.map((m) => m.id),
    decidedAt: new Date().toISOString(),
  };
}
