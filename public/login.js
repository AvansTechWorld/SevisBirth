/* public/login.js — seeded-identity picker.
   Loads the demo roster from GET /auth/users and signs in on tap via
   POST /auth/login {uid}. No password: choosing the card IS signing in.
   CSP is strict (script-src 'self', no inline JS) so all behaviour lives
   here and dispatches through a single delegated click listener. */
(function () {
  const $ = (id) => document.getElementById(id);
  const cookie = (n) => document.cookie.split(';').map(c => c.trim()).find(c => c.startsWith(n + '='))?.split('=')[1];
  const esc = (s) => { const d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; };

  const roster = $('roster'), status = $('status');
  let signingIn = false;

  function initials(name) {
    return (name || '?').split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  }

  function renderRoster(users) {
    if (!users.length) {
      roster.innerHTML = '<div class="status err">No demo users configured.</div>';
      return;
    }
    roster.innerHTML = users.map((u) => `
      <button class="userbtn" data-uid="${esc(u.uid)}">
        <div class="av" style="background:${esc(u.avatar || '#C1841B')}">${esc(initials(u.name))}</div>
        <div class="who">
          <div class="nm">${esc(u.name)}</div>
          <div class="rl">${esc(u.role)}</div>
          <div class="fac">${esc(u.facility)}${u.provDist ? ' · ' + esc(u.provDist) : ''}</div>
        </div>
        <div class="go"><i class="fas fa-chevron-right"></i></div>
      </button>
    `).join('');
  }

  async function loadRoster() {
    try {
      const res = await fetch('/auth/users', { headers: { accept: 'application/json' }, credentials: 'same-origin' });
      const data = await res.json();
      renderRoster(Array.isArray(data.chw) ? data.chw : []);
    } catch {
      roster.innerHTML = '';
      status.className = 'status err';
      status.textContent = 'Could not load the sign-in list — check your connection and reload.';
    }
  }

  async function signInAs(uid, btn) {
    if (signingIn) return;
    signingIn = true;
    document.querySelectorAll('.userbtn').forEach((b) => (b.disabled = true));
    if (btn) btn.querySelector('.go').innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    status.className = 'status';
    status.textContent = 'Signing in…';

    try {
      const res = await fetch('/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': decodeURIComponent(cookie('csrf') || '') },
        credentials: 'same-origin',
        body: JSON.stringify({ uid }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        status.className = 'status ok';
        status.textContent = 'Signed in — opening…';
        window.location.href = data.redirect || '/';
        return;
      }
      throw new Error(data.error || 'sign_in_failed');
    } catch (e) {
      status.className = 'status err';
      status.textContent = 'Could not sign in — please try again.';
      signingIn = false;
      document.querySelectorAll('.userbtn').forEach((b) => (b.disabled = false));
      if (btn) btn.querySelector('.go').innerHTML = '<i class="fas fa-chevron-right"></i>';
    }
  }

  roster.addEventListener('click', (e) => {
    const btn = e.target.closest('.userbtn');
    if (btn) signInAs(btn.getAttribute('data-uid'), btn);
  });

  loadRoster();
})();
