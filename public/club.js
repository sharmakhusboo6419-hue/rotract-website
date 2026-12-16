// Club login shared by the Gallery, Achievements and Meet Us pages.
// The server checks the password on every upload and delete; this file only handles the screen.
const Club = (() => {
  const KEY = 'clubPassword';
  const password = () => sessionStorage.getItem(KEY) || '';
  const headers = () => ({ 'X-Club-Password': encodeURIComponent(password()) });
  const refresh = () => document.body.classList.toggle('club-signed-in', Boolean(password()));

  function signOut() {
    sessionStorage.removeItem(KEY);
    refresh();
  }

  // fetch() with the club password. Throws a readable error when the server says no.
  async function request(url, options = {}) {
    let res;
    try {
      res = await fetch(url, { ...options, headers: headers() });
    } catch (error) {
      throw new Error('Could not reach the server. Please try again.');
    }
    const result = await res.json().catch(() => ({}));
    if (res.status === 401) signOut();
    if (!res.ok) throw new Error(result.error || `Something went wrong (server returned ${res.status}).`);
    return result;
  }

  // Hides a form card until the club password is entered, and shows a login card in its place.
  function protect(card) {
    card.classList.add('club-only');

    const gate = document.createElement('form');
    gate.className = 'form-card club-gate space-y-4';
    gate.style.marginTop = card.style.marginTop;
    gate.innerHTML = `
      <h2 class="text-2xl font-bold text-amber-400 text-center">Club members only</h2>
      <p class="text-slate-300 text-sm text-center">Enter the club password to add or delete entries.</p>
      <div class="form-field">
        <label for="clubPassword">Club password</label>
        <input type="password" id="clubPassword" required autocomplete="current-password" class="form-control">
      </div>
      <button type="submit" class="primary-button" style="width: 100%;">Sign in</button>
      <p class="text-center text-sm text-rose-400 font-medium" role="alert"></p>`;
    card.before(gate);

    const input = gate.querySelector('input');
    const button = gate.querySelector('button');
    const message = gate.querySelector('[role=alert]');
    gate.addEventListener('submit', async event => {
      event.preventDefault();
      button.disabled = true;
      message.textContent = '';
      sessionStorage.setItem(KEY, input.value.trim());
      try {
        await request('/api/club-login', { method: 'POST' });
        input.value = '';
        refresh();
      } catch (error) {
        signOut();
        message.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });

    const out = document.createElement('button');
    out.type = 'button';
    out.className = 'club-sign-out';
    out.textContent = 'Sign out of club login';
    out.addEventListener('click', signOut);
    card.append(out);
    refresh();
  }

  // A delete button for one entry. Only people signed in to the club login see it.
  function deleteButton(url, name, onDeleted) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'club-only club-delete';
    button.textContent = 'Delete';
    button.setAttribute('aria-label', `Delete ${name}`);
    button.addEventListener('click', async () => {
      if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
      button.disabled = true;
      try {
        await request(url, { method: 'DELETE' });
        onDeleted();
      } catch (error) {
        button.disabled = false;
        alert(error.message);
      }
    });
    return button;
  }

  return { request, protect, deleteButton };
})();
