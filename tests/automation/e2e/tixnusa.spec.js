const { test, expect } = require('@playwright/test');

const BASE = 'http://127.0.0.1:3000';
const PWD = 'TixNusaTest123!';

async function resetSeed(request) {
  const loginRes = await request.post(`${BASE}/api/auth/login`, {
    data: { username: 'admin', password: PWD },
  });
  const { token } = await loginRes.json();
  await request.post(`${BASE}/api/admin/reset-seed`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  await request.post(`${BASE}/api/admin/mock-gateway`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { outcome: 'SUCCESS', delayMs: 0 },
  });
}

test.describe('TixNusa UI E2E Regression', () => {
  test.beforeEach(async ({ request }) => {
    await resetSeed(request);
  });

  test('AUTO-001: Catalog renders seeded events and categories', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('event-EVT-001')).toBeVisible();
    await expect(page.getByTestId('event-EVT-002')).toBeVisible();
    await expect(page.getByTestId('category-CAT-001')).toContainText('Available: 100 / 100');
    await expect(page.getByTestId('category-CAT-003')).toContainText('Available: 1 / 1');
  });

  test('AUTO-002: User logs in, reserves 1 ticket, and availability updates', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('login-username').fill('usr-001');
    await page.getByTestId('login-password').fill(PWD);
    await page.getByTestId('login-submit').click();

    await expect(page.getByTestId('user-greeting')).toContainText('USR-001');
    await page.getByTestId('qty-CAT-001').fill('1');
    await page.getByTestId('reserve-CAT-001').click();

    await expect(page.getByTestId('message-banner')).toContainText('Reserved 1 ticket(s)');
    await expect(page.getByTestId('category-CAT-001')).toContainText('Available: 99 / 100');
  });

  test('AUTO-003: Buyer pays pending booking and views unique e-tickets', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('login-username').fill('usr-001');
    await page.getByTestId('login-password').fill(PWD);
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('user-greeting')).toContainText('USR-001');
    await expect(page.getByTestId('bookings-list')).toContainText('No bookings yet.');

    await page.getByTestId('qty-CAT-001').fill('2');
    await page.getByTestId('reserve-CAT-001').click();
    await expect(page.getByTestId('message-banner')).toContainText('Reserved 2 ticket(s)');

    const payBtn = page.locator('[data-testid^="pay-BKG-"]').first();
    await payBtn.click();
    await expect(page.getByTestId('message-banner')).toContainText('Payment SUCCESS. Booking CONFIRMED.');

    const ticketBtn = page.locator('[data-testid^="tickets-BKG-"]').first();
    await ticketBtn.click();
    const ticketList = page.locator('[data-testid^="tickets-list-BKG-"]').first();
    await expect(ticketList).toContainText('TXN-');
  });

  test('AUTO-005: Buyer cancels pending booking and inventory is restored', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('login-username').fill('usr-002');
    await page.getByTestId('login-password').fill(PWD);
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('user-greeting')).toContainText('USR-002');
    await expect(page.getByTestId('bookings-list')).toContainText('No bookings yet.');

    await page.getByTestId('qty-CAT-001').fill('3');
    await page.getByTestId('reserve-CAT-001').click();
    await expect(page.getByTestId('category-CAT-001')).toContainText('Available: 97 / 100');

    const cancelBtn = page.locator('[data-testid^="cancel-BKG-"]').first();
    await cancelBtn.click();
    await expect(page.getByTestId('message-banner')).toContainText('cancelled');
    await expect(page.getByTestId('category-CAT-001')).toContainText('Available: 100 / 100');
  });
});
