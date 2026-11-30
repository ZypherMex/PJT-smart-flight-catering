// Covers docs/TEST_PLAN.md "Crew Dashboard" (rows 18-24).
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('./support/testServer');
const { newPage, closePage, crewLogin, placeOrder } = require('./support/helpers');
const db = require('./support/db');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let crew; // the crew board, open throughout

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-crew-dashboard', port: ports.crewDashboard });
  crew = await newPage(browser, 'desktop');
  await crewLogin(crew, server.baseUrl);
  await crew.goto(`${server.baseUrl}/crew.html`);
});

test.afterAll(async () => {
  await closePage(crew);
  await server.stop();
});

test.beforeEach(async () => {
  db.resetOrders(server.dbPath);
  await crew.reload();
  // Events are only pushed while connected; wait for the board's own "Live"
  // indicator before the test places an order.
  await expect(crew.locator('#liveIndicator')).toHaveText('Live');
});

test('row 18: a new order appears on the crew board live, with no manual refresh', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  const result = await placeOrder(crew, server.baseUrl, seat);
  expect(result.order, JSON.stringify(result)).toBeTruthy();
  await expect(crew.locator('.cr-row')).toHaveCount(1);
  await expect(crew.locator('.cr-row .cr-seat-id')).toContainText(seat);
});

test('row 19: search narrows the board to one seat', async () => {
  const seatA = db.firstSeat(server.dbPath, 'Business');
  const seatB = db.firstSeat(server.dbPath, 'Economy');
  await placeOrder(crew, server.baseUrl, seatA);
  await placeOrder(crew, server.baseUrl, seatB);
  await expect(crew.locator('.cr-row')).toHaveCount(2);

  await crew.fill('#searchInput', seatA);
  await expect(crew.locator('.cr-row')).toHaveCount(1);
  await expect(crew.locator('.cr-row .cr-seat-id')).toContainText(seatA);
});

test('row 20: the cabin-class filter shows only that class', async () => {
  await placeOrder(crew, server.baseUrl, db.firstSeat(server.dbPath, 'Business'));
  await placeOrder(crew, server.baseUrl, db.firstSeat(server.dbPath, 'Economy'));
  await expect(crew.locator('.cr-row')).toHaveCount(2);

  await crew.selectOption('#classFilter', 'Economy');
  await expect(crew.locator('.cr-row')).toHaveCount(1);
  await expect(crew.locator('.cr-row')).toContainText('Economy');
});

test('row 21: the health-condition filter shows only orders declaring it', async () => {
  await placeOrder(crew, server.baseUrl, db.firstSeat(server.dbPath, 'Business'), 'longHaul', ['halal']);
  await expect(crew.locator('.cr-row')).toHaveCount(1);
  await crew.selectOption('#conditionFilter', 'halal');
  await expect(crew.locator('.cr-row')).toHaveCount(1);
  await expect(crew.locator('.cr-row')).toContainText(/Halal/);
});

test('row 22: the one-tap advance button moves pending to preparing', async () => {
  await placeOrder(crew, server.baseUrl, db.firstSeat(server.dbPath, 'Business'));
  await expect(crew.locator('.cr-row')).toHaveCount(1);
  await expect(crew.locator('.cr-pill').first()).toContainText(/Pending/);

  await crew.click('[data-action="advance"]');
  await expect(crew.locator('.cr-pill').first()).toContainText(/Preparing/);
});

test('row 23: release seat removes the order from the board and the database', async () => {
  await placeOrder(crew, server.baseUrl, db.firstSeat(server.dbPath, 'Business'));
  await expect(crew.locator('.cr-row')).toHaveCount(1);

  await crew.click('[data-action="release"]'); // the confirm() dialog is accepted by newPage()
  await expect(crew.locator('.cr-row')).toHaveCount(0);
  expect(db.countOrders(server.dbPath)).toBe(0);
});

test("row 24: the crew seat map opens a panel with the seat's saved details", async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  await placeOrder(crew, server.baseUrl, seat);
  await crew.goto(`${server.baseUrl}/a350.html?mode=crew`);
  await expect(crew.locator('.seat').first()).toBeVisible();
  await crew.click(`.seat[data-seat="${seat}"]`);
  await expect(crew.locator('.crew-summary')).toBeVisible();
  await expect(crew.locator('.panel-seat')).toContainText(seat);
});
