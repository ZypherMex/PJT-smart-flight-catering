// Covers docs/TEST_PLAN.md "Health & Safety" (rows 16-17).
// Row 9 (the UI blocking a dish with a reason) is in 02-passenger-ordering.
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('../shared/testServer');
const { newPage, closePage, enterSeat } = require('./support/helpers');
const db = require('../shared/db');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let page;

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-health-safety', port: ports.healthSafety });
  page = await newPage(browser, 'phone');
  await page.goto(`${server.baseUrl}/index.html`); // a loaded page so relative fetches resolve
});

test.afterAll(async () => {
  await closePage(page);
  await server.stop();
});

test.beforeEach(() => {
  db.resetOrders(server.dbPath);
});

test('row 16: the server rejects a conflicting dish even if the UI is bypassed', async () => {
  db.setFlightHaul(server.dbPath, 'longHaul'); // the dish below is on the long-haul menu
  const seat = db.firstSeat(server.dbPath, 'Business');
  const eggDish = db.menuItem(server.dbPath, 'Kale and Spinach Frittata', 'Business', 'longHaul');

  const result = await page.evaluate(
    async ({ seat, itemId }) => {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seatId: seat, haulLength: 'longHaul', conditions: ['egg_allergy'], selections: { breakfast: itemId } }),
      });
      return { status: res.status, body: await res.json() };
    },
    { seat, itemId: eggDish.id }
  );

  expect(result.status, JSON.stringify(result)).toBe(422);
  expect(result.body.problems[0].reason).toBe('health_conflict');
  expect(result.body.problems[0].message).toMatch(/eggs/i);
  expect(db.countOrders(server.dbPath), 'a rejected order must not be saved').toBe(0);
});

test('row 17: ordering with no health conditions declared blocks nothing', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  await page.goto(`${server.baseUrl}/order.html`);
  await enterSeat(page, seat);
  await expect(page.locator('.op-meal').first()).toBeVisible();
  // Not blocked by health: First/Business dishes are shown to Economy but marked, and alcohol
  // stays off until the passenger opts in with "Wine" - both are skipped here.
  await expect(page.locator('.op-meal.is-blocked:not(:has(.op-note-premium)):not(:has-text("Wines, Beers"))')).toHaveCount(0);

  await page.locator('.op-meal:not(.is-blocked)').first().click();
  await page.click('#placeOrderBtn');
  await expect(page.locator('#statusCard')).toBeVisible();
  await expect(page.locator('#statusCard')).toContainText(/ordered/i);
});
