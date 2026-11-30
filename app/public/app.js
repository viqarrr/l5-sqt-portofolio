let authToken = localStorage.getItem('txn_token') || null;
let currentUser = JSON.parse(localStorage.getItem('txn_user') || 'null');

function showMessage(text, isError = false) {
  const banner = document.getElementById('message-banner');
  banner.textContent = text;
  banner.className = `banner ${isError ? 'error' : 'info'}`;
}

async function apiFetch(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
}

function updateAuthUI() {
  const statusEl = document.getElementById('auth-status');
  const formsEl = document.getElementById('login-forms');
  const barEl = document.getElementById('logged-in-bar');
  const greetEl = document.getElementById('user-greeting');
  const bookingsSec = document.getElementById('bookings-section');
  const adminSec = document.getElementById('admin-section');

  if (authToken && currentUser) {
    statusEl.textContent = `${currentUser.username} (${currentUser.role})`;
    formsEl.classList.add('hidden');
    barEl.classList.remove('hidden');
    greetEl.textContent = `Logged in as ${currentUser.user_id} (${currentUser.username})`;
    bookingsSec.classList.remove('hidden');
    if (currentUser.role === 'ADMIN') adminSec.classList.remove('hidden');
    else adminSec.classList.add('hidden');
  } else {
    statusEl.textContent = 'Not logged in';
    formsEl.classList.remove('hidden');
    barEl.classList.add('hidden');
    bookingsSec.classList.add('hidden');
    adminSec.classList.add('hidden');
  }
}

async function loadEvents() {
  const container = document.getElementById('events-list');
  container.textContent = 'Loading events...';
  try {
    const data = await apiFetch('/api/events');
    container.textContent = '';
    for (const ev of data.events) {
      const box = document.createElement('div');
      box.className = 'event-box';
      box.dataset.testid = `event-${ev.event_id}`;

      const title = document.createElement('h3');
      title.textContent = `${ev.event_id} — ${ev.name}`;
      const meta = document.createElement('p');
      meta.textContent = `${ev.venue} | ${ev.event_date}`;
      box.appendChild(title);
      box.appendChild(meta);

      for (const cat of ev.categories) {
        const row = document.createElement('div');
        row.className = 'cat-row';
        row.dataset.testid = `category-${cat.category_id}`;

        const info = document.createElement('div');
        info.textContent = `${cat.category_id} (${cat.name}) — IDR ${cat.price.toLocaleString()} | Available: ${cat.available_quantity} / ${cat.total_quantity} (Reserved: ${cat.reserved_quantity}, Sold: ${cat.sold_quantity})`;

        const actions = document.createElement('div');
        actions.className = 'cat-actions';

        const qtyInput = document.createElement('input');
        qtyInput.type = 'number';
        qtyInput.min = '1';
        qtyInput.max = '4';
        qtyInput.value = '1';
        qtyInput.dataset.testid = `qty-${cat.category_id}`;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Reserve';
        btn.dataset.testid = `reserve-${cat.category_id}`;
        btn.addEventListener('click', async () => {
          try {
            const qty = parseInt(qtyInput.value, 10);
            const res = await apiFetch('/api/bookings', {
              method: 'POST',
              headers: { 'Idempotency-Key': crypto.randomUUID() },
              body: JSON.stringify({ category_id: cat.category_id, quantity: qty }),
            });
            showMessage(`Reserved ${res.quantity} ticket(s). Booking ID: ${res.booking_id}`);
            await loadEvents();
            await loadBookings();
          } catch (err) {
            showMessage(err.message, true);
          }
        });

        actions.appendChild(qtyInput);
        actions.appendChild(btn);
        row.appendChild(info);
        row.appendChild(actions);
        box.appendChild(row);
      }
      container.appendChild(box);
    }
  } catch (err) {
    container.textContent = '';
    showMessage(err.message, true);
  }
}

async function loadBookings() {
  if (!authToken) return;
  const container = document.getElementById('bookings-list');
  container.textContent = 'Loading bookings...';
  try {
    const data = await apiFetch('/api/bookings');
    container.textContent = '';
    if (data.bookings.length === 0) {
      container.textContent = 'No bookings yet.';
      return;
    }
    for (const b of data.bookings) {
      const box = document.createElement('div');
      box.className = 'booking-box';
      box.dataset.testid = `booking-${b.booking_id}`;

      const header = document.createElement('div');
      header.className = 'row-between';
      const title = document.createElement('strong');
      title.textContent = `${b.event_name} — ${b.category_name} (Qty: ${b.quantity}, Total: IDR ${b.total_amount.toLocaleString()})`;
      const pill = document.createElement('span');
      pill.className = 'status-pill';
      pill.dataset.testid = `booking-status-${b.booking_id}`;
      pill.textContent = b.status;
      header.appendChild(title);
      header.appendChild(pill);
      box.appendChild(header);

      const meta = document.createElement('p');
      meta.textContent = `Booking ID: ${b.booking_id} | Expires: ${b.expires_at}`;
      box.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'cat-actions';

      if (b.status === 'PENDING_PAYMENT') {
        const payBtn = document.createElement('button');
        payBtn.type = 'button';
        payBtn.textContent = 'Pay Now';
        payBtn.dataset.testid = `pay-${b.booking_id}`;
        payBtn.addEventListener('click', async () => {
          try {
            const res = await apiFetch(`/api/bookings/${b.booking_id}/pay`, {
              method: 'POST',
              headers: { 'Idempotency-Key': crypto.randomUUID() },
              body: JSON.stringify({ amount: b.total_amount }),
            });
            showMessage(`Payment ${res.payment_status}. Booking ${res.booking_status}.`);
            await loadEvents();
            await loadBookings();
          } catch (err) {
            showMessage(err.message, true);
            await loadEvents();
            await loadBookings();
          }
        });

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'danger';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.dataset.testid = `cancel-${b.booking_id}`;
        cancelBtn.addEventListener('click', async () => {
          try {
            await apiFetch(`/api/bookings/${b.booking_id}/cancel`, { method: 'POST' });
            showMessage(`Booking ${b.booking_id} cancelled.`);
            await loadEvents();
            await loadBookings();
          } catch (err) {
            showMessage(err.message, true);
          }
        });

        actions.appendChild(payBtn);
        actions.appendChild(cancelBtn);
      }

      if (b.status === 'CONFIRMED') {
        const ticketBtn = document.createElement('button');
        ticketBtn.type = 'button';
        ticketBtn.className = 'secondary';
        ticketBtn.textContent = 'View E-Tickets';
        ticketBtn.dataset.testid = `tickets-${b.booking_id}`;
        const ticketOut = document.createElement('div');
        ticketOut.dataset.testid = `tickets-list-${b.booking_id}`;
        ticketBtn.addEventListener('click', async () => {
          try {
            const res = await apiFetch(`/api/bookings/${b.booking_id}/tickets`);
            ticketOut.textContent = 'Tickets: ' + res.tickets.map((t) => t.ticket_code).join(', ');
          } catch (err) {
            showMessage(err.message, true);
          }
        });
        actions.appendChild(ticketBtn);
        box.appendChild(actions);
        box.appendChild(ticketOut);
      } else {
        box.appendChild(actions);
      }

      container.appendChild(box);
    }
  } catch (err) {
    container.textContent = '';
    showMessage(err.message, true);
  }
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const username = document.getElementById('login-username').value;
    const password = document.getElementById('login-password').value;
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    authToken = data.token;
    currentUser = data.user;
    localStorage.setItem('txn_token', authToken);
    localStorage.setItem('txn_user', JSON.stringify(currentUser));
    updateAuthUI();
    showMessage(`Welcome, ${currentUser.user_id}!`);
    await loadEvents();
    await loadBookings();
  } catch (err) {
    showMessage(err.message, true);
  }
});

document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const username = document.getElementById('reg-username').value;
    const password = document.getElementById('reg-password').value;
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    showMessage(`Registered ${data.user.username} (${data.user.user_id}). You can now log in.`);
  } catch (err) {
    showMessage(err.message, true);
  }
});

document.getElementById('logout-btn').addEventListener('click', () => {
  authToken = null;
  currentUser = null;
  localStorage.removeItem('txn_token');
  localStorage.removeItem('txn_user');
  updateAuthUI();
  showMessage('Logged out.');
});

document.getElementById('refresh-events-btn').addEventListener('click', loadEvents);
document.getElementById('refresh-bookings-btn').addEventListener('click', loadBookings);

document.getElementById('admin-reset-btn').addEventListener('click', async () => {
  try {
    const res = await apiFetch('/api/admin/reset-seed', { method: 'POST' });
    showMessage(`Database reset in ${res.duration_ms} ms.`);
    await loadEvents();
    await loadBookings();
  } catch (err) {
    showMessage(err.message, true);
  }
});

document.getElementById('gateway-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const outcome = document.getElementById('gw-outcome').value;
    const delayMs = parseInt(document.getElementById('gw-delay').value, 10);
    await apiFetch('/api/admin/mock-gateway', {
      method: 'POST',
      body: JSON.stringify({ outcome, delayMs }),
    });
    showMessage(`Mock gateway updated: ${outcome}, delay ${delayMs} ms.`);
  } catch (err) {
    showMessage(err.message, true);
  }
});

document.getElementById('create-event-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const name = document.getElementById('ev-name').value;
    const venue = document.getElementById('ev-venue').value;
    const event_date = document.getElementById('ev-date').value;
    const res = await apiFetch('/api/admin/events', {
      method: 'POST',
      body: JSON.stringify({ name, venue, event_date }),
    });
    showMessage(`Created event ${res.event.event_id}.`);
    await loadEvents();
  } catch (err) {
    showMessage(err.message, true);
  }
});

updateAuthUI();
loadEvents();
if (authToken) loadBookings();
