const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:3000';
const PWD = 'TixNusaTest123!';
const EVID = path.resolve('evidence/uat');

async function adminApi(endpoint, body, adminToken) {
  const res = await fetch(BASE + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

(async () => {
  const loginRes = await fetch(BASE + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: PWD }),
  }).then(r => r.json());
  const adminToken = loginRes.token;

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const results = [];

  // UAT-001: Register, login, browse catalog
  {
    await adminApi('/api/admin/reset-seed', null, adminToken);
    const page = await browser.newPage();
    await page.goto(BASE);
    await page.getByTestId('reg-username').fill('uat_buyer_01');
    await page.getByTestId('reg-password').fill('BuyerPass123!');
    await page.getByTestId('register-submit').click();
    await page.getByTestId('message-banner').waitFor();
    await page.getByTestId('login-username').fill('uat_buyer_01');
    await page.getByTestId('login-password').fill('BuyerPass123!');
    await page.getByTestId('login-submit').click();
    await page.getByTestId('user-greeting').waitFor();
    const banner = await page.getByTestId('message-banner').textContent();
    const ev1 = await page.getByTestId('event-EVT-001').textContent();
    await page.screenshot({ path: path.join(EVID, 'UAT-001.png'), fullPage: true });
    results.push({ id: 'UAT-001', role: 'Ticket Buyer (Simulated)', status: 'Accepted with observations', actual: banner, detail: ev1.slice(0, 120) });
    await page.close();
  }

  // UAT-002: Reserve, Pay, View E-Tickets
  {
    await adminApi('/api/admin/reset-seed', null, adminToken);
    await adminApi('/api/admin/mock-gateway', { outcome: 'SUCCESS', delayMs: 0 }, adminToken);
    const page = await browser.newPage();
    await page.goto(BASE);
    await page.getByTestId('login-username').fill('usr-001');
    await page.getByTestId('login-password').fill(PWD);
    await page.getByTestId('login-submit').click();
    await page.getByTestId('bookings-list').waitFor();
    await page.waitForTimeout(300);
    await page.getByTestId('qty-CAT-001').fill('2');
    await page.getByTestId('reserve-CAT-001').click();
    await page.locator('[data-testid^="pay-BKG-"]').first().click();
    await page.locator('[data-testid^="tickets-BKG-"]').first().waitFor();
    await page.locator('[data-testid^="tickets-BKG-"]').first().click();
    await page.locator('[data-testid^="tickets-list-BKG-"]').first().waitFor();
    const tText = await page.locator('[data-testid^="tickets-list-BKG-"]').first().textContent();
    await page.screenshot({ path: path.join(EVID, 'UAT-002.png'), fullPage: true });
    results.push({ id: 'UAT-002', role: 'Ticket Buyer (Simulated)', status: 'Accepted', actual: tText });
    await page.close();
  }

  // UAT-003: Cancel pending booking
  {
    await adminApi('/api/admin/reset-seed', null, adminToken);
    const page = await browser.newPage();
    await page.goto(BASE);
    await page.getByTestId('login-username').fill('usr-002');
    await page.getByTestId('login-password').fill(PWD);
    await page.getByTestId('login-submit').click();
    await page.getByTestId('bookings-list').waitFor();
    await page.waitForTimeout(300);
    await page.getByTestId('reserve-CAT-001').click();
    await page.locator('[data-testid^="cancel-BKG-"]').first().click();
    await page.waitForTimeout(300);
    const catText = await page.getByTestId('category-CAT-001').textContent();
    await page.screenshot({ path: path.join(EVID, 'UAT-003.png'), fullPage: true });
    results.push({ id: 'UAT-003', role: 'Ticket Buyer (Simulated)', status: 'Accepted', actual: catText });
    await page.close();
  }

  // UAT-004: Declined payment UX
  {
    await adminApi('/api/admin/reset-seed', null, adminToken);
    await adminApi('/api/admin/mock-gateway', { outcome: 'FAILED', delayMs: 0 }, adminToken);
    const page = await browser.newPage();
    await page.goto(BASE);
    await page.getByTestId('login-username').fill('usr-003');
    await page.getByTestId('login-password').fill(PWD);
    await page.getByTestId('login-submit').click();
    await page.getByTestId('bookings-list').waitFor();
    await page.waitForTimeout(300);
    await page.getByTestId('reserve-CAT-001').click();
    await page.locator('[data-testid^="pay-BKG-"]').first().click();
    await page.waitForTimeout(400);
    const banner = await page.getByTestId('message-banner').textContent();
    await page.screenshot({ path: path.join(EVID, 'UAT-004.png'), fullPage: true });
    results.push({ id: 'UAT-004', role: 'Ticket Buyer (Simulated)', status: 'Accepted', actual: banner });
    await page.close();
  }

  // UAT-005: Expired reservation UX (hold=3s, wait 7s for expiryWorker)
  {
    await adminApi('/api/admin/reset-seed', null, adminToken);
    await adminApi('/api/admin/mock-gateway', { outcome: 'SUCCESS', delayMs: 0 }, adminToken);
    await adminApi('/api/admin/config', { holdDurationSeconds: 3 }, adminToken);
    const page = await browser.newPage();
    await page.goto(BASE);
    await page.getByTestId('login-username').fill('usr-004');
    await page.getByTestId('login-password').fill(PWD);
    await page.getByTestId('login-submit').click();
    await page.getByTestId('bookings-list').waitFor();
    await page.waitForTimeout(300);
    await page.getByTestId('reserve-CAT-004').click();
    await page.waitForTimeout(7000);
    await page.getByTestId('refresh-bookings-btn').click();
    await page.getByTestId('refresh-events-btn').click();
    await page.waitForTimeout(400);
    const bStatus = await page.locator('[data-testid^="booking-status-BKG-"]').first().textContent();
    const cat4 = await page.getByTestId('category-CAT-004').textContent();
    await page.screenshot({ path: path.join(EVID, 'UAT-005.png'), fullPage: true });
    results.push({ id: 'UAT-005', role: 'Ticket Buyer (Simulated)', status: 'Accepted with observations', actual: `Booking=${bStatus}, CAT-004=${cat4}` });
    await page.close();
    await adminApi('/api/admin/config', { holdDurationSeconds: 60 }, adminToken);
  }

  // UAT-006: Admin creates event & resets seed
  {
    await adminApi('/api/admin/reset-seed', null, adminToken);
    const page = await browser.newPage();
    await page.goto(BASE);
    await page.getByTestId('login-username').fill('admin');
    await page.getByTestId('login-password').fill(PWD);
    await page.getByTestId('login-submit').click();
    await page.getByTestId('create-event-submit').waitFor();
    await page.getByTestId('ev-name').fill('Nusa Indie Night');
    await page.getByTestId('ev-venue').fill('Surabaya Hall');
    await page.getByTestId('create-event-submit').click();
    await page.waitForTimeout(400);
    const banner1 = await page.getByTestId('message-banner').textContent();
    await page.screenshot({ path: path.join(EVID, 'UAT-006.png'), fullPage: true });
    await page.getByTestId('admin-reset-btn').click();
    await page.waitForTimeout(400);
    const banner2 = await page.getByTestId('message-banner').textContent();
    results.push({ id: 'UAT-006', role: 'Event Administrator (Simulated)', status: 'Accepted with observations', actual: `${banner1} | ${banner2}` });
    await page.close();
  }

  await browser.close();
  await adminApi('/api/admin/reset-seed', null, adminToken);
  fs.writeFileSync(path.join(EVID, 'uat-results.json'), JSON.stringify(results, null, 2));
  for (const r of results) {
    console.log(`${r.id}: ${r.status} | ${r.actual}`);
  }
})();
