// Cabin ordering limits: Economy 1 meal + appetisers, Business 1-2 meals
// (two appetisers = one meal), First up to 5 meals. Premium dishes are shown
// to Economy but cannot be ordered.
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('../shared/testServer');
const { newPage, closePage } = require('./support/helpers');
const db = require('../shared/db');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let page;

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-order-rules', port: ports.orderRules });
  db.setFlightHaul(server.dbPath, 'longHaul');
  page = await newPage(browser, 'phone');
  await page.goto(`${server.baseUrl}/index.html`);
});

test.afterAll(async () => {
  await closePage(page);
  await server.stop();
});

test.beforeEach(() => db.resetOrders(server.dbPath));

const menu = (seat) =>
  page.evaluate(async ({ baseUrl, seat }) => (await fetch(`${baseUrl}/api/portal/menu?seat=${seat}`)).json(), { baseUrl: server.baseUrl, seat });

const order = (seatId, ids) =>
  page.evaluate(
    async ({ baseUrl, seatId, ids }) => {
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seatId, conditions: [], selections: ids }),
      });
      return { status: res.status, body: await res.json() };
    },
    { baseUrl: server.baseUrl, seatId, ids }
  );

const dishes = (m, course, n) =>
  m.categories.flatMap((c) => c.items).filter((i) => i.course === course && !i.soldOut && !i.premiumOnly && !i.conflicts.length).slice(0, n);
const group = (list) => {
  const out = {};
  for (const item of list) (out[item.category] ||= []).push(item.id);
  return out;
};

test('Economy: one main course is fine, two are refused', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  const m = await menu(seat);
  const [a, b] = dishes(m, 'main', 2);
  expect((await order(seat, group([a]))).status).toBe(201);
  db.resetOrders(server.dbPath);
  const two = await order(seat, group([a, b]));
  expect(two.status).toBe(400);
  expect(two.body.error || two.body.message).toMatch(/1 meal/i);
});

test('Economy: appetisers are allowed on top of the meal, up to two', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  const m = await menu(seat);
  const [main] = dishes(m, 'main', 1);
  const starters = dishes(m, 'appetiser', 3);
  expect((await order(seat, group([main, starters[0], starters[1]]))).status).toBe(201);
  db.resetOrders(server.dbPath);
  expect((await order(seat, group([main, ...starters]))).status).toBe(400);
});

test('Economy has its own menu: First and Business dishes are not listed or orderable', async () => {
  const economySeat = db.firstSeat(server.dbPath, 'Economy');
  const economy = await menu(economySeat);
  const economyNames = new Set(economy.categories.flatMap((c) => c.items).map((i) => i.name));
  expect(economy.categories.flatMap((c) => c.items).some((i) => i.premiumOnly)).toBe(false);

  const first = await menu(db.firstSeat(server.dbPath, 'First'));
  const firstOnly = first.categories.flatMap((c) => c.items).filter((i) => !economyNames.has(i.name));
  expect(firstOnly.length).toBeGreaterThan(0);
  const result = await order(economySeat, group([firstOnly[0]]));
  expect(result.status).toBe(400);
});

test('Business: two meals on a long flight, a third is refused; two appetisers count as a meal', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  const m = await menu(seat);
  const [a, b, c] = dishes(m, 'main', 3);
  expect((await order(seat, group([a, b]))).status).toBe(201);
  db.resetOrders(server.dbPath);
  expect((await order(seat, group([a, b, c]))).status).toBe(400);
  const [s1, s2] = dishes(m, 'appetiser', 2);
  expect((await order(seat, group([a, s1, s2]))).status).toBe(201);
  db.resetOrders(server.dbPath);
  expect((await order(seat, group([a, b, s1, s2]))).status).toBe(400);
});

test('First: up to five meals, a sixth is refused', async () => {
  const seat = db.firstSeat(server.dbPath, 'First');
  const m = await menu(seat);
  const mains = dishes(m, 'main', 6);
  expect((await order(seat, group(mains.slice(0, 5)))).status).toBe(201);
  db.resetOrders(server.dbPath);
  expect((await order(seat, group(mains))).status).toBe(400);
});

test('the order page lets you add and remove dishes and shows the limit', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  await page.goto(`${server.baseUrl}/order.html`);
  await page.fill('#seatInput', seat);
  await page.click('#seatContinue');
  await expect(page.locator('.op-meal').first()).toBeVisible();
  await expect(page.locator('#orderTray')).toContainText('Meals 0 of 1');

  const mains = page.locator('.op-category[data-category-section="lunch"] .op-meal:not(.is-blocked)');
  const first = page.locator('.op-meal:not(.is-blocked)').first();
  await first.click();
  await expect(page.locator('.op-tray-list li')).toHaveCount(1);
  await page.locator('.op-tray-remove').click();
  await expect(page.locator('.op-tray-list li')).toHaveCount(0);
});

test('First: tapping a 6th dish says the order is full', async () => {
  const seat = db.firstSeat(server.dbPath, 'First');
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${server.baseUrl}/order.html`);
  await page.fill('#seatInput', seat);
  await page.click('#seatContinue');
  const cards = page.locator('.op-category:visible .op-meal:not(.is-blocked):not([data-category="beverage"])');
  await expect(cards.first()).toBeVisible();
  for (let i = 0; i < 5; i += 1) await cards.nth(i).click();
  await expect(page.locator('#orderPopup')).toHaveCount(0);
  await cards.nth(5).click();
  await expect(page.locator('#orderPopup')).toContainText('Order is full');
  await expect(page.locator('.op-tray-list li')).toHaveCount(5);
  await page.screenshot({ path: process.env.SHOT || 'tests/playwright/.results/order-full.png' });
});
