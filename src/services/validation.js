// src/services/validation.js
// Validation for the SevisBirth MVP, grounded in PNGCIR Form 1 (Birth):
//   Part A — child at time of birth   Part B — parents   + consent + witness.
// Field choices and wording follow the real form (Live/Still birth, single/
// multiple birth, mother's maiden name, ward/village) but the app presents them
// to parents in plain language. Server validates for truth; UI validates for UX.

export const PNG_PROVINCES = [
  'Central', 'Gulf', 'Milne Bay', 'Oro', 'Western', 'Southern Highlands',
  'Hela', 'Enga', 'Sandaun', 'Western Highlands', 'Jiwaka', 'Simbu',
  'Eastern Highlands', 'Morobe', 'Madang', 'East Sepik', 'Bougainville',
  'New Ireland', 'Manus', 'East New Britain', 'West New Britain', 'NCD',
];
const ATTENDANTS = ['Doctor', 'Nurse or Midwife', 'Community Health Worker', 'Traditional Birth Attendant', 'Village Birth', 'Unattended'];
const WITNESS_ROLES = ['Ward Recorder', 'Ward Councilor', 'Pastor or Religious Leader', 'NID Card Holder', 'Health Worker', 'Family Member'];
const BIRTH_TYPES = ['live', 'still'];        // Registration Type
const MULTIPLICITY = ['single', 'multiple'];  // Type of Birth

const E = (field, message) => ({ field, message });
const T = (v) => (typeof v === 'string' ? v.trim() : '');
const req = (o, k, label, errs, max = 120, pfx = '') => {
  const v = T(o?.[k]);
  if (!v) errs.push(E(pfx + k, `${label} is required`));
  else if (v.length > max) errs.push(E(pfx + k, `${label} is too long`));
  return v;
};
const isoDate = (v, label, errs, field, { allowEmpty = false } = {}) => {
  if (!v) { if (!allowEmpty) errs.push(E(field, `${label} is required`)); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { errs.push(E(field, `${label} must be YYYY-MM-DD`)); return null; }
  if (Number.isNaN(Date.parse(v))) errs.push(E(field, `${label} is invalid`));
  else if (new Date(v) > new Date()) errs.push(E(field, `${label} cannot be in the future`));
  return v;
};
const oneOf = (v, allowed, label, errs, field) => {
  if (!allowed.includes(v)) errs.push(E(field, `${label} is required`));
  return v;
};
const gps = (g, errs) => {
  if (g == null) return null;
  const lat = Number(g.lat), lng = Number(g.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) errs.push(E('birth.gps', 'Bad latitude'));
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) errs.push(E('birth.gps', 'Bad longitude'));
  return { lat, lng };
};

export function validateRegistration(p = {}) {
  const errs = [];

  // Consent — parent must have ticked it (captured with a timestamp).
  if (!p.consent || p.consent.agreed !== true) errs.push(E('consent', 'Parent consent is required'));

  const birthType = oneOf(p.birthType, BIRTH_TYPES, 'Registration type (live/still)', errs, 'birthType');
  const multiplicity = oneOf(p.multiplicity, MULTIPLICITY, 'One baby or twins', errs, 'multiplicity');

  // Part A — child
  const child = {
    firstName: req(p.child, 'firstName', "Child's first name", errs, 60, 'child.'),
    middleName: T(p.child?.middleName).slice(0, 60),
    lastName: req(p.child, 'lastName', "Child's last name", errs, 60, 'child.'),
    sex: oneOf(p.child?.sex, ['Male', 'Female'], "Child's sex", errs, 'child.sex'),
    // Still births may not have a live DOB but the event date is still required.
    dob: isoDate(p.child?.dob, 'Date of birth', errs, 'child.dob'),
    birthOrder: p.child?.birthOrder != null && p.child.birthOrder !== '' ? Number(p.child.birthOrder) : null,
    clinicBookSighted: !!p.child?.clinicBookSighted,
  };

  // Part A — where
  const birth = {
    place: req(p.birth, 'place', 'Place of birth', errs, 160, 'birth.'),
    villageOrTown: req(p.birth, 'villageOrTown', 'Village or town', errs, 120, 'birth.'),
    province: oneOf(p.birth?.province, PNG_PROVINCES, 'Province', errs, 'birth.province'),
    district: req(p.birth, 'district', 'District', errs, 80, 'birth.'),
    attendant: oneOf(p.birth?.attendant, ATTENDANTS, 'Who helped with the birth', errs, 'birth.attendant'),
    gps: gps(p.birth?.gps, errs),
  };

  // Part B — mother (maiden name), father optional
  const mother = {
    name: req(p.mother, 'name', "Mother's name", errs, 120, 'mother.'),
    maidenName: T(p.mother?.maidenName).slice(0, 120),
  };
  const fatherName = T(p.father?.name);
  const father = fatherName ? { name: fatherName.slice(0, 120), unknown: false } : { name: '', unknown: true };

  // Witness — required (role + name; verified ones also carry a SevisPass uid)
  const witnesses = (Array.isArray(p.witnesses) ? p.witnesses : [])
    .filter((w) => w && T(w.name))
    .map((w) => ({ name: T(w.name).slice(0, 120), role: WITNESS_ROLES.includes(w.role) ? w.role : 'Family Member', uid: w.uid ? String(w.uid).slice(0, 120) : null, verified: !!w.verified }));
  if (witnesses.length < 1) errs.push(E('witnesses', 'At least one witness is required'));

  // Parent verification evidence (from the SevisPass scan)
  const verification = {
    method: p.verification?.method === 'sevispass' ? 'sevispass' : 'unverified',
    sub: p.verification?.sub ? String(p.verification.sub).slice(0, 160) : null,
    name: T(p.verification?.name).slice(0, 120),
  };

  if (errs.length) return { ok: false, errors: errs };
  return {
    ok: true,
    data: {
      birthType, multiplicity, child, birth, mother, father, witnesses, verification,
      consent: { agreed: true, at: p.consent.at || new Date().toISOString(), version: T(p.consent.version) || 'v1' },
      notes: T(p.notes).slice(0, 1000),
    },
  };
}

export const FORM_OPTIONS = { PNG_PROVINCES, ATTENDANTS, WITNESS_ROLES, BIRTH_TYPES, MULTIPLICITY };
