// src/services/seedUsers.js
// A small, fixed roster of demo identities so anyone running SevisBirth on a
// public URL can pick a person and go — no password to invent or remember.
// This is a stand-in for real worker sign-in (SevisPass CHW login, or a
// proper user store); see auth.routes.js for the login flow that uses it.
//
// Only non-sensitive, made-up demo data lives here — safe to expose via
// GET /auth/users so the login screen can render the picker.

export const CHW_USERS = [
  {
    uid: 'chw-mary-songo',
    name: 'Mary Songo',
    role: 'Community Health Worker',
    facility: 'Boroko Health Centre',
    provDist: 'NCD · Moresby North-East',
    avatar: '#E8A838',
  },
  {
    uid: 'chw-john-kaupa',
    name: 'John Kaupa',
    role: 'Nurse',
    facility: 'Alotau General Hospital',
    provDist: 'Milne Bay · Alotau',
    avatar: '#3D8BFD',
  },
  {
    uid: 'chw-grace-waigani',
    name: 'Grace Waigani',
    role: 'Midwife',
    facility: 'Mt Hagen Provincial Health Authority',
    provDist: 'Western Highlands · Mt Hagen',
    avatar: '#1C9160',
  },
  {
    uid: 'chw-peter-namaliu',
    name: 'Peter Namaliu',
    role: 'Community Health Worker',
    facility: 'Wewak District Hospital',
    provDist: 'East Sepik · Wewak',
    avatar: '#C1841B',
  },
];

// Looked up by auth.routes.js when a seeded uid is posted at login.
export function findChwByUid(uid) {
  return CHW_USERS.find((u) => u.uid === uid) || null;
}

// Safe-to-expose shape for the login picker (identical today, but keeps the
// server free to add non-public fields to a seed record later).
export function publicChwList() {
  return CHW_USERS.map(({ uid, name, role, facility, provDist, avatar }) => ({
    uid, name, role, facility, provDist, avatar,
  }));
}
