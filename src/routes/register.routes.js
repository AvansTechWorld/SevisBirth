// src/routes/register.routes.js
// Accept a birth registration from the health worker. Defensive by design:
//   * Idempotency-Key -> a retried submit never creates a second record.
//   * Server-side validation (never trust the kit).
//   * Composite-key dedup -> suspected duplicates flagged, not dropped.
//   * HMAC seal -> stored record is tamper-evident.
//   * Registry status starts 'submitted'; the PNGCIR registrar flips it to
//     'registered' (or 'needs_attention'). The health worker sees outcome only.
import { Router } from '../utils/http.js';
import config from '../config.js';
import { validateRegistration } from '../services/validation.js';
import { serverDedup, compositeKey } from '../services/dedup.js';
import { submitToPngcir } from '../services/upstream.js';
import { nextRegistrationId, findByIdempotencyKey, saveRegistration, updateRegistration, listRegistrations, getRegistration } from '../services/store.js';
import { sealRecord, fingerprint } from '../utils/crypto.js';
import { requireCsrf } from '../auth/middleware.js';
import { audit } from '../services/audit.js';

const router = Router();

router.post('/', requireCsrf, async (req, res) => {
  const chw = req.session.chw || { uid: 'chw', name: 'Health Care Worker' };
  const providedKey = req.get('idempotency-key') || req.body?.idempotencyKey;
  const { ok, data, errors } = validateRegistration(req.body?.registration ?? req.body);
  if (!ok) return res.status(422).json({ error: 'validation_failed', details: errors });

  const key = providedKey || fingerprint({ sub: data.verification?.sub || '', dob: data.child?.dob || '', place: data.birth?.place || '', chw: chw.uid });
  const existing = findByIdempotencyKey(key);
  if (existing) return res.status(200).json({ status: existing.status, record: publicView(existing), idempotent: true });

  const id = nextRegistrationId();
  const record = {
    id, ...data,
    compositeKey: compositeKey({ sub: data.verification?.sub, childDob: data.child?.dob, birthPlace: data.birth?.place }),
    registeredBy: chw.name, registeredByUid: chw.uid,
    createdAt: new Date().toISOString(),
    source: config.demoMode ? 'demo-kit' : 'chw-kit',
    status: 'submitted',      // worker-facing: submitted -> registered / needs_attention
    registryStatus: 'pending', // registrar-facing at PNGCIR
  };
  const dd = serverDedup(record);
  record.dedup = dd;
  record.dedupFlag = dd.status === 'match';
  record.seal = sealRecord({ ...record, seal: undefined }, config.appSecret);

  saveRegistration(record, key);
  audit('registration.submitted', { actor: chw.uid, subject: id, detail: record.dedupFlag ? 'flagged-duplicate' : 'clear' });

  res.status(201).json({ status: record.status, record: publicView(record) });

  // Forward to PNGCIR (mock or real) in the background; queue if offline.
  submitToPngcir(record, key)
    .then((r) => updateRegistration(id, { upstream: r.delivered ? 'delivered' : 'queued', upstreamAt: new Date().toISOString() }))
    .catch(() => updateRegistration(id, { upstream: 'queued' }));
});

// List this worker's registrations with current outcome.
router.get('/', (req, res) => {
  const chw = req.session.chw || { uid: 'demo-chw' };
  res.json({ registrations: listRegistrations({ chwUid: chw.uid }).map(publicView) });
});

// Single record (used to refresh outcome after registrar approval).
router.get('/:id', (req, res) => {
  const r = getRegistration(req.params.id);
  if (!r) return res.status(404).json({ error: 'not_found' });
  res.json({ record: publicView(r) });
});

function publicView(r) {
  return {
    id: r.id, birthType: r.birthType, multiplicity: r.multiplicity,
    child: r.child, birth: r.birth, mother: r.mother, father: r.father,
    witnesses: r.witnesses, verification: r.verification, consent: r.consent,
    status: r.status,            // submitted | registered | needs_attention
    registryStatus: r.registryStatus,
    upstream: r.upstream, dedup: r.dedup, dedupFlag: r.dedupFlag,
    registeredBy: r.registeredBy, createdAt: r.createdAt, seal: r.seal,
    certificateId: r.status === 'registered' ? r.id : null,
  };
}

export default router;
