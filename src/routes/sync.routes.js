// src/routes/sync.routes.js
// Batch sync endpoint. The kit's outbox posts everything it accumulated while
// offline in one call. Each event carries its own idempotency key, so the same
// batch can be retried safely — the outbox pattern end-to-end.
import { Router } from '../utils/http.js';
import config from '../config.js';
import { validateRegistration } from '../services/validation.js';
import { serverDedup, compositeKey } from '../services/dedup.js';
import { submitToPngcir } from '../services/upstream.js';
import {
  nextRegistrationId,
  findByIdempotencyKey,
  saveRegistration,
  updateRegistration,
  stats,
} from '../services/store.js';
import { sealRecord } from '../utils/crypto.js';
import { requireCsrf } from '../auth/middleware.js';
import { audit } from '../services/audit.js';

const router = Router();

router.post('/', requireCsrf, async (req, res) => {
  const chw = req.session.chw;
  const events = Array.isArray(req.body?.events) ? req.body.events : [];
  if (events.length > 200) return res.status(413).json({ error: 'batch_too_large', max: 200 });

  const results = [];

  for (const ev of events) {
    const key = ev.idempotencyKey || ev.eventId;
    if (!key) {
      results.push({ eventId: ev.eventId || null, status: 'error', error: 'missing_idempotency_key' });
      continue;
    }

    const already = findByIdempotencyKey(key);
    if (already) {
      results.push({ eventId: ev.eventId, id: already.id, status: already.status, idempotent: true });
      continue;
    }

    const { ok, data, errors } = validateRegistration(ev.registration);
    if (!ok) {
      results.push({ eventId: ev.eventId, status: 'rejected', error: 'validation_failed', details: errors });
      audit('sync.rejected', { actor: chw.uid, detail: 'validation' });
      continue;
    }

    const id = nextRegistrationId();
    const ck = compositeKey({
      sub: data.verification?.sub,
      childDob: data.child?.dob,
      birthPlace: data.birth?.place,
    });
    const record = {
      id,
      ...data,
      compositeKey: ck,
      registeredBy: chw.name,
      registeredByUid: chw.uid,
      facility: chw.facility || '',
      createdAt: ev.createdAt || new Date().toISOString(),
      source: config.demoMode ? 'demo-kit' : 'chw-kit',
      status: 'accepted',
      upstream: 'queued',
    };
    const dd = serverDedup(record);
    record.dedup = dd;
    record.dedupFlag = dd.status === 'match';
    if (record.dedupFlag) record.status = 'flagged';
    record.seal = sealRecord({ ...record, seal: undefined, upstream: undefined }, config.appSecret);

    saveRegistration(record, key);
    audit('registration.accepted', { actor: chw.uid, subject: id, detail: 'via-sync' });

    // Push upstream (idempotent). Result recorded; kit can re-sync if queued.
    const up = await submitToPngcir(record, key);
    const upstream = up.delivered ? 'delivered' : up.retryable ? 'queued' : 'rejected';
    updateRegistration(id, { upstream, upstreamAt: new Date().toISOString() });

    results.push({ eventId: ev.eventId, id, status: record.status, upstream, dedup: dd.status });
  }

  res.json({ results, serverStats: stats() });
});

export default router;
