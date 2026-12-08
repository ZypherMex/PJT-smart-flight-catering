// Covers docs/TEST_PLAN.md "Passenger Ordering" (rows 6-15).
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('../shared/testServer');
const { newPage, closePage, freshVisit, enterSeat, adminRequest } = require('./support/helpers');
const db = require('../shared/db');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let page;
let pageB; // a second, independent browser profile: a second device

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-passenger-ordering', port: ports.passengerOrdering });
  page = await newPage(browser, 'phone');
  pageB = await newPage(browser, 'phone');
});

test.afterAll(async () => {
  await closePage(page);
  await closePage(pageB);
  await server.stop();
});

test.beforeEach(() => {
  db.resetOrders(server.dbPath);
});

test('row 6: an unknown seat number shows a friendly error', async () => {
  await page.goto(`${server.baseUrl}/order.html`);
  await enterSeat(page, '999Z');
  await expect(page.locator('#seatError')).toBeVisible();
  await expect(page.locator('#seatError')).toContainText(/couldn't find seat 999Z/i);
});

test('row 7: a valid seat shows its cabin class, which is locked not chosen', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  await page.goto(`${server.baseUrl}/order.html`);
  await enterSeat(page, seat);
  await expect(page.locator('#seatSummary')).toBeVisible();
  await expect(page.locator('#seatSummary')).toContainText(seat);
  await expect(page.locator('#seatSummary')).toContainText('Business Class');
  await expect(page.locator('#seatSummary select')).toHaveCount(0);
});

test('row 8: the admin choosing which meals are served changes what is offered', async () => {
  await expect(page.locator('[data-category-section="lunch"]')).toBeVisible();
  // The real endpoint, so the real menu:changed broadcast reaches this open page.
  await adminRequest(page, server.baseUrl, 'PUT', '/api/flight-settings', { mealServices: ['breakfast'] });
  await expect(page.locator('[data-category-section="lunch"]')).toHaveCount(0);
  await expect(page.locator('[data-category-section="snack"]')).toBeVisible(); // snacks are always offered
  await adminRequest(page, server.baseUrl, 'PUT', '/api/flight-settings', { mealServices: ['breakfast', 'lunch', 'dinner'] }); // restore
  await expect(page.locator('[data-category-section="lunch"]')).toBeVisible();
});

test('row 9: declaring egg allergy greys out an egg dish with its reason', async () => {
  await page.click('[data-condition="egg_allergy"]');
  const eggBlocked = page.locator('.op-meal.is-blocked', { hasText: /contains eggs/i });
  const blocked = eggBlocked.first(); // wine is also greyed out by default
  await expect(blocked).toBeVisible();
  await page.click('[data-condition="egg_allergy"]'); // undo for later tests
  await expect(eggBlocked).toHaveCount(0);
});

test('row 10: a 6th health condition cannot be selected', async () => {
  const ids = ['peanut_allergy', 'milk_allergy', 'sesame_allergy', 'soy_allergy', 'lactose_gluten_intolerance'];
  for (const id of ids) await page.click(`[data-condition="${id}"]`);
  await expect(page.locator('#conditionCounter')).toContainText(/5 of 5/);
  await expect(page.locator('[data-condition="diabetes"]')).toBeDisabled();
  for (const id of ids) await page.click(`[data-condition="${id}"]`); // undo
});

test('rows 11-13: place an order, one dish per category, and it survives a reload', async () => {
  await page.locator('.op-meal:not(.is-blocked)').first().click();
  await page.click('#placeOrderBtn');
  await expect(page.locator('#statusCard')).toBeVisible();
  await expect(page.locator('#statusCard')).toContainText(/ordered/i);

  await page.reload();
  await expect(page.locator('#statusCard')).toBeVisible();
  await expect(page.locator('#statusCard')).toContainText(/ordered/i);
});

test('row 14: a second device on the same seat is told it already has an order', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  await freshVisit(page, `${server.baseUrl}/order.html`);
  await enterSeat(page, seat);
  await expect(page.locator('.op-meal').first()).toBeVisible();
  await page.locator('.op-meal:not(.is-blocked)').first().click();
  await page.click('#placeOrderBtn');
  await expect(page.locator('#statusCard')).toBeVisible();

  await pageB.goto(`${server.baseUrl}/order.html`);
  await enterSeat(pageB, seat);
  await expect(pageB.locator('.op-meal').first()).toBeVisible();
  await pageB.locator('.op-meal:not(.is-blocked)').first().click();
  await pageB.click('#placeOrderBtn');
  await expect(pageB.locator('#notices')).toContainText(/already has an order/i);
});

test('row 15: a dish marked unavailable updates the open order page live', async () => {
  const seat = db.firstSeat(server.dbPath, 'First');
  await freshVisit(page, `${server.baseUrl}/order.html`);
  await enterSeat(page, seat);
  await adminRequest(page, server.baseUrl, 'PUT', '/api/flight-settings', { haulLength: 'longHaul' }); // Caviar is a long-haul dish
  await expect(page.locator('.op-meal').first()).toBeVisible();

  const dish = db.menuItem(server.dbPath, 'Caviar', 'First', 'longHaul');
  // The real admin endpoint, so the server's menu:changed broadcast fires.
  await adminRequest(page, server.baseUrl, 'PUT', `/api/admin/meals/${dish.id}`, { isAvailable: false });
  await expect(page.locator('.op-meal.is-blocked', { hasText: 'Caviar' })).toBeVisible();
  await adminRequest(page, server.baseUrl, 'PUT', `/api/admin/meals/${dish.id}`, { isAvailable: true }); // restore
  await adminRequest(page, server.baseUrl, 'PUT', '/api/flight-settings', { haulLength: 'shortHaul' }); // restore
});
