// src/routes/registrar.routes.js
// The PNGCIR REGISTRAR surface — a DIFFERENT actor from the health worker.
// Represents the registry's vetting/approval step. The worker never sees this;
// they only see the outcome (submitted -> registered / needs attention) when
// their app next syncs. Served from the app so the demo runs in one process;
// in production this lives inside PNGCIR, not SevisBirth.
import { Router } from '../utils/http.js';
import { allRegistrations, updateRegistration, getRegistration } from '../services/store.js';
import { audit } from '../services/audit.js';

const router = Router();

// Queue: everything awaiting a registrar decision.
router.get('/api/queue', (req, res) => {
  const rows = allRegistrations()
    .filter((r) => r.registryStatus === 'pending')
    .map((r) => ({
      id: r.id,
      child: `${r.child?.firstName || ''} ${r.child?.lastName || ''}`.trim(),
      dob: r.child?.dob,
      place: r.birth?.place,
      province: r.birth?.province,
      mother: r.mother?.name,
      birthType: r.birthType,
      multiplicity: r.multiplicity,
      dedupFlag: r.dedupFlag,
      matchedIds: r.dedup?.matchedIds || [],
      createdAt: r.createdAt,
    }));
  res.json({ queue: rows, count: rows.length });
});

router.post('/api/:id/approve', (req, res) => {
  const r = getRegistration(req.params.id);
  if (!r) return res.status(404).json({ error: 'not_found' });
  updateRegistration(r.id, { status: 'registered', registryStatus: 'approved', registeredAt: new Date().toISOString() });
  audit('registrar.approved', { actor: 'registrar', subject: r.id });
  res.json({ ok: true, status: 'registered' });
});

router.post('/api/:id/reject', (req, res) => {
  const r = getRegistration(req.params.id);
  if (!r) return res.status(404).json({ error: 'not_found' });
  updateRegistration(r.id, { status: 'needs_attention', registryStatus: 'returned', reason: String(req.body?.reason || 'Correction needed').slice(0, 200) });
  audit('registrar.returned', { actor: 'registrar', subject: r.id });
  res.json({ ok: true, status: 'needs_attention' });
});

export default router;
