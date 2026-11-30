const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const BASE = 'http://127.0.0.1:3000';
const PWD = 'TixNusaTest123!';

async function api(method, path, { token, headers = {}, body } = {}) {
  const h = { 'Content-Type': 'application/json', ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

async function getAdminToken() {
  const r = await api('POST', '/api/auth/login', { body: { username: 'admin', password: PWD } });
  return r.body.token;
}

describe('TixNusa API Automated Regression', () => {
  let adminToken;

  beforeEach(async () => {
    adminToken = await getAdminToken();
    await api('POST', '/api/admin/reset-seed', { token: adminToken });
    await api('POST', '/api/admin/mock-gateway', { token: adminToken, body: { outcome: 'SUCCESS', delayMs: 0 } });
  });

  it('AUTO-004: Payment failure marks booking FAILED and releases reserved inventory', async () => {
    const u = (await api('POST', '/api/auth/login', { body: { username: 'usr-001', password: PWD } })).body.token;
    await api('POST', '/api/admin/mock-gateway', { token: adminToken, body: { outcome: 'FAILED', delayMs: 0 } });

    const b = await api('POST', '/api/bookings', { token: u, body: { category_id: 'CAT-001', quantity: 2 } });
    assert.equal(b.status, 201);

    const p = await api('POST', `/api/bookings/${b.body.booking_id}/pay`, { token: u, body: { amount: 500000 } });
    assert.equal(p.status, 402);
    assert.equal(p.body.booking_status, 'FAILED');

    const ev = await api('GET', '/api/events/EVT-001');
    const cat = ev.body.event.categories.find(c => c.category_id === 'CAT-001');
    assert.equal(cat.reserved_quantity, 0);
    assert.equal(cat.available_quantity, 100);
  });

  it('AUTO-006: Booking Idempotency-Key replay returns cached 201 and mismatch returns 409', async () => {
    const u = (await api('POST', '/api/auth/login', { body: { username: 'usr-003', password: PWD } })).body.token;
    const r1 = await api('POST', '/api/bookings', { token: u, headers: { 'Idempotency-Key': 'auto-k1' }, body: { category_id: 'CAT-001', quantity: 1 } });
    const r2 = await api('POST', '/api/bookings', { token: u, headers: { 'Idempotency-Key': 'auto-k1' }, body: { category_id: 'CAT-001', quantity: 1 } });
    const r3 = await api('POST', '/api/bookings', { token: u, headers: { 'Idempotency-Key': 'auto-k1' }, body: { category_id: 'CAT-001', quantity: 2 } });

    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.equal(r1.body.booking_id, r2.body.booking_id);
    assert.equal(r3.status, 409);
    assert.equal(r3.body.error, 'IDEMPOTENCY_CONFLICT');
  });

  it('AUTO-007: Payment Idempotency-Key replay returns cached 200 and mismatch returns 409', async () => {
    const u = (await api('POST', '/api/auth/login', { body: { username: 'usr-004', password: PWD } })).body.token;
    const b = await api('POST', '/api/bookings', { token: u, body: { category_id: 'CAT-001', quantity: 1 } });

    const p1 = await api('POST', `/api/bookings/${b.body.booking_id}/pay`, { token: u, headers: { 'Idempotency-Key': 'auto-p1' }, body: { amount: 250000 } });
    const p2 = await api('POST', `/api/bookings/${b.body.booking_id}/pay`, { token: u, headers: { 'Idempotency-Key': 'auto-p1' }, body: { amount: 250000 } });
    const p3 = await api('POST', `/api/bookings/${b.body.booking_id}/pay`, { token: u, headers: { 'Idempotency-Key': 'auto-p1' }, body: { amount: 500000 } });

    assert.equal(p1.status, 200);
    assert.equal(p2.status, 200);
    assert.equal(p1.body.payment_id, p2.body.payment_id);
    assert.equal(p3.status, 409);
    assert.equal(p3.body.error, 'IDEMPOTENCY_CONFLICT');
  });

  it('AUTO-008: Audit logs capture full booking & payment lifecycle transitions', async () => {
    const u = (await api('POST', '/api/auth/login', { body: { username: 'usr-005', password: PWD } })).body.token;
    const b = await api('POST', '/api/bookings', { token: u, body: { category_id: 'CAT-001', quantity: 1 } });
    await api('POST', `/api/bookings/${b.body.booking_id}/pay`, { token: u, body: { amount: 250000 } });

    const logs = await api('GET', '/api/admin/audit-logs?limit=10', { token: adminToken });
    assert.equal(logs.status, 200);
    const bookingLogs = logs.body.audit_logs.filter(l => l.entity_id === b.body.booking_id);
    assert.equal(bookingLogs.length, 2);
  });
});
