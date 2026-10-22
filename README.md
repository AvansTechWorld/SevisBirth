# SevisBirth — MVP

**Birth registration for Community Health Workers in Papua New Guinea.**
A health worker walks a parent through registering their newborn: pick the birth
type, the **parent ticks consent**, the parent verifies with **SevisPass** (QR),
the worker fills the details from the child's clinic book, and it's submitted to
the **PNGCIR** registry — working offline the whole way except the identity scan.

Zero runtime dependencies — runs with `node server.js` (Node 18+), no install.

## Run it

```bash
npm install            # optional but recommended — enables real scannable QR codes
node server.js         # open http://localhost:3000
```

The app runs with **no install** (QR shows as a pattern placeholder). Run
`npm install` once to pull in the `qrcode` library and get genuinely scannable
QR codes for the parent and witness steps.

Sign in by picking one of the seeded health workers on the login screen (see
"Seeded login" below) — no password. The registrar view is at
**http://localhost:3000/registrar**.

Full flow test: `bash test/mvp.test.sh` (17 checks) and `bash test/robustness.test.sh`
(15 checks).

## Deploying a public demo (Render)

This repo includes a `render.yaml` Blueprint, so a public, reachable-anywhere
deploy needs no manual configuration:

1. Push this repo to GitHub (or GitLab).
2. In the Render dashboard: **New → Blueprint**, point it at the repo.
3. Render provisions a free Node web service from `render.yaml` — it runs
   `npm install` then `npm start`, generates `APP_SECRET` for you, and health-
   checks `/healthz`.
4. Open the `.onrender.com` URL Render gives you. That's it — sign in, register
   a birth, open `/registrar` in another tab to approve it.

**Why this works without real SevisPass credentials.** Render sets
`RENDER_EXTERNAL_URL` automatically at runtime; `src/config.js` reads it to
work out the app's own public URL and wires the identity-verification step to
a bundled, in-process mock SevisPass server (`src/mock/mockSso.routes.js`,
mounted at `/mock-sso`) — speaking the exact same contract the real SevisPass
integration uses (`src/auth/ssoClient.js` doesn't know the difference). On the
"Verify parent" and "Verify witness" screens you'll see a **"Simulate parent
scan (demo)"** button next to the QR — tap it to play the SevisWallet side of
the handshake yourself, so the whole registration flow is completable in one
browser tab, from anywhere, with no second device and no real identity
provider. This only ever activates when no real `OIDC4VP_SERVER_URL` /
`CLIENT_ID` / `CALLBACK_URL` are set; fill those in (in Render's environment
variables, or `.env` locally) to switch to a genuine SevisPass integration,
or set `DISABLE_MOCK_SSO=true` to turn the mock off entirely.

**Data persistence on Render.** Registrations are stored in `data/registrations.json`
on disk, which is enough for a live demo session but is **not** preserved
across a redeploy or a free-tier instance restart (Render's free filesystem is
ephemeral). For a long-lived deployment, attach a
[Render Disk](https://render.com/docs/disks) mounted at `/opt/render/project/src/data`,
or swap `src/services/store.js` for a real database — the store's interface is
deliberately small so that's a contained change.

**Other hosts.** Nothing here is Render-specific beyond the auto-detected
`RENDER_EXTERNAL_URL`. On any other host, set `WEB_ORIGIN` to your public URL
(e.g. `https://your-app.example.com`) and everything above works the same way.

## Seeded login

There's no password to invent. The sign-in screen lists a small fixed roster
of demo health workers (`src/services/seedUsers.js`) — tap one to sign in as
that person. Their real name and facility then flow through everywhere that
matters: the header, every registration they submit (`registeredBy`), and the
audit log. Tap the switch-user icon next to your name (top of the app) to sign
out and pick someone else. This replaces an earlier "type any username/password"
form that accepted anything and silently logged everyone in as a generic
"Health Care Worker" regardless of what was typed — worth knowing if you're
comparing against an older build. None of this is real access control; a
production deployment would replace it with SevisPass worker sign-in (scan) or
a real user store.

## The demo, in one line each

1. **Dashboard** — today's count, big **New Registration** button, recent list with live status.
2. **Type** — Live/Still birth, one baby or twins (the real PNGCIR Form 1 axes).
3. **Consent** — English + Tok Pisin; the **parent taps "I agree"** themselves. Timestamp sealed into the record.
4. **Verify parent** — SevisPass QR; parent scans with SevisWallet and approves (or, in demo mode, tap "Simulate parent scan" yourself). Completion arrives via the `/auth/callback` push (or an authenticated status poll).
5. **Baby details** — guided from the child's **clinic book** (name, sex, DOB, "clinic book sighted").
6. **Birth details** — place, village/town, province, district, who helped, GPS.
7. **Parents** — mother's name + maiden name; father optional.
8. **Witness** — role + name; can verify with SevisPass.
9. **Review → Submit → Certificate** with QR and a Tok Pisin SMS to the parent.

Then open **/registrar** (the PNGCIR side), click **Approve**, and the worker's
record flips from **Submitted** to **Registered** — the worker only ever sees the
outcome, never the approval process.

## What's required before a birth can be certified

This is the actual gate the server enforces (`src/services/validation.js`),
grounded in the real PNGCIR Form 1 (Birth) — nothing is submittable, let alone
approvable, without all of it:

- **Consent** — the parent's own tick, with a sealed timestamp.
- **Registration type** — Live or Still birth, and single or multiple birth.
- **Child (Part A)** — first name, last name, sex, date of birth. Middle name
  and birth order are optional; "clinic book sighted" is recorded but not
  required.
- **Where** — place of birth, village or town, one of PNG's 22 provinces,
  district, and who attended the birth (doctor, nurse/midwife, CHW,
  traditional birth attendant, village birth, or unattended). GPS is optional.
- **Parents (Part B)** — mother's name is required (maiden name optional,
  captured for the certificate); father's name is optional and recorded as
  "unknown" if left blank.
- **Witness** — at least one, with a name and a role from the real form's list
  (Ward Recorder, Ward Councilor, Pastor/Religious Leader, NID Card Holder,
  Health Worker, Family Member). Can optionally verify with SevisPass too.
- **Parent identity verification** — via SevisPass (real or, in demo mode, the
  simulated wallet approval described above); recorded as `unverified` if the
  step is skipped, which is visible to the registrar.

Once submitted, a record is `submitted`/`pending` — a **PNGCIR registrar**
(`/registrar`) still has to approve it before it becomes `registered` and gets
a certificate reference. Missing any required field returns `422` with the
specific field(s) that failed, both from the API and mirrored in the app's UI.

## SevisPass integration (the core)

Built to the real TECH5 Digital Identity SSO contract
(`trust-id-hn.tech5.tech/docs.html`) in `src/auth/ssoClient.js`:

- `POST /api/auth/third-party/authorize` (headers `X-Client-ID`, `X-Client-Secret`, `Origin`) → `{ qrCode (SVG), sessionId }`
- `GET /api/session/status?session=…` → `{ authenticated }`
- `GET /api/user?session=…` → the verified person

The **SSO server generates the QR and verifies the wallet presentation**; our app
starts the session, shows the QR, polls, and reads back the user. The
**client secret stays server-side** — never in the browser (unlike the vendor's
sample). Parent and witness both authenticate through this one flow.

### Connect to the real (staged) SevisPass

Fill `.env` **locally** (never share these) with the values from your provider:

```
OIDC4VP_SERVER_URL=   # your staged SSO server
CLIENT_ID=
CLIENT_SECRET=        # backend only
CALLBACK_URL=
ALLOWED_ORIGINS=      # your registered origin (sent as the Origin header)
```

No code change — the same client hits the real SevisPass. Until then, SevisBirth
talks to the bundled **in-process** mock at `/mock-sso` automatically (see
"Deploying a public demo" above) — no separate process needed. To instead
rehearse the flow as two separate local processes (closer to how the real,
staged SevisPass is set up), run `node tools/mock-sso.mjs` (a faithful
standalone stand-in with an operator page that plays the wallet) and point
`.env` at `http://localhost:5050`.

**How verification completes (the callback).** When the parent scans the QR and
approves in SevisWallet, the SevisPass server delivers the verified credential
to your registered `CALLBACK_URL` (`POST /auth/callback`) as a server-to-server
push carrying `{ session, state, user }`. `/auth/callback`:

1. rejects any `session` this app didn't issue (unknown → 404) and checks the
   returned `state` against the one we sent, so a callback can't be spoofed or
   replayed onto another session;
2. reads the credential from the push (or, as a fallback, pulls it with
   `getUser()` using the backend client secret), and
3. completes the session — so the very next `GET /api/verify/:id` poll returns
   `verified` **without any further round-trip**. Polling remains as a backup
   path, but the callback is what unblocks the flow the instant the scan lands.

The mock SSO fires this exact callback on "Approve", so `node tools/mock-sso.mjs`
now exercises the full scan → callback → submit loop end-to-end offline.


## Bilingual (English / Tok Pisin)

Tap **EN / TP** in the header to switch the whole flow between English and Tok
Pisin. The Tok Pisin is grounded in real sources (the Tok Pisin translation of
the UDHR, a Tok Pisin dictionary, PNG storybooks, and real health-worker usage)
— e.g. consent reads *"Sapos yu orait, yu larim dispela helt wokman long yusim
SevisPass..."* and the parent taps *"Mi orait"*. The SMS to the parent is always
Tok Pisin. Hand the phone to the parent in TP for consent and the scan, then
switch back — or run the whole thing in either language.

## Offline

The whole registration workflow works offline — records queue locally and sync
automatically when back online (plus a manual **Sync** button). The one step that
needs a moment of signal is the live SevisPass scan (any online identity check
does) — everything else is offline-first.

## Layout

```
server.js                 entry point
render.yaml                Render Blueprint (one-click public deploy)
src/
  config.js               env (+ .env) loader; DEMO / mock-SSO detection
  app.js                  wiring: middleware, auto-demo session, routes
  auth/ssoClient.js       TECH5 SevisPass SSO integration (real or mock)
  auth/middleware.js      health-worker gate + CSRF
  mock/mockSso.routes.js  in-process mock SevisPass SSO (mounted at /mock-sso)
  services/               seedUsers, validation (PNGCIR Form 1), dedup, store, audit, upstream
  routes/                 auth, verify, registrations, registrar, sync
public/
  index.html app.js styles.css sw.js manifest.webmanifest icon.svg
  login.html login.js     seeded-identity sign-in picker
  registrar.html registrar.js
tools/mock-sso.mjs        standalone version of the same mock SSO (two-process local testing)
test/mvp.test.sh          end-to-end flow test (17 checks)
```

Security: strict CSP (no inline JS), CSRF, signed sessions, rate limiting,
HMAC-sealed records, hash-chained audit log. `APP_SECRET` is generated for you
on Render; set it explicitly for any other production deployment.
