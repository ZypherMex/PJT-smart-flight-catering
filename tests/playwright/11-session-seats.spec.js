// One device per seat, the read-only "My order" view, the crew's "Clear all
// seats", allergen labels and the order list on the crew seat panel.
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('../shared/testServer');
const { newPage, closePage } = require('./support/helpers');
const db = require('../shared/db');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let page;
let crewToken;

const api = (method, url, { body, token, crew } = {}) =>
  fetch(`${server.baseUrl}${url}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { 'x-order-token': token } : {}),
      ...(crew ? { Authorization: `Bearer ${crewToken}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (res) => ({ status: res.status, body: await res.json().catch(() => ({})) }));

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-session', port: ports.session });
  db.setFlightHaul(server.dbPath, 'longHaul');
  page = await newPage(browser, 'phone');
  const login = await api('POST', '/api/crew/login', { body: { passkey: '123490' } });
  crewToken = login.body.token;
});

test.afterAll(async () => {
  await closePage(page);
  await server.stop();
});

test.beforeEach(() => db.resetOrders(server.dbPath));

async function firstDish(seat, token) {
  const menu = (await api('GET', `/api/portal/menu?seat=${seat}`, { token })).body;
  const dish = menu.categories.flatMap((c) => c.items).find((i) => !i.soldOut && !i.conflicts.length && i.course === 'main');
  return { id: dish.id, category: dish.category, name: dish.name };
}

test('a second device cannot claim a seat that is already in use', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  const a = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  expect(a.status).toBe(200);
  const again = await api('POST', `/api/seats/${seat}/claim`, { body: {}, token: a.body.token });
  expect(again.body.token).toBe(a.body.token); // same device keeps the seat
  const b = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  expect(b.status).toBe(409);
  expect(b.body.code).toBe('seat_taken');

  const dish = await firstDish(seat, a.body.token);
  const intruder = await api('POST', '/api/orders', { body: { seatId: seat, conditions: [], selections: { [dish.category]: [dish.id] } } });
  expect(intruder.status).toBe(403);
  const owner = await api('POST', '/api/orders', { token: a.body.token, body: { seatId: seat, conditions: [], selections: { [dish.category]: [dish.id] } } });
  expect(owner.status).toBe(201);
  expect(db.countOrders(server.dbPath)).toBe(1);
});

test('a completed order still belongs to its device; others cannot take the seat', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  const a = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  const dish = await firstDish(seat, a.body.token);
  const placed = await api('POST', '/api/orders', { token: a.body.token, body: { seatId: seat, conditions: [], selections: { [dish.category]: [dish.id] } } });
  await api('PATCH', `/api/orders/${placed.body.order.id}/status`, { crew: true, body: { status: 'completed' } });
  const other = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  expect(other.status).toBe(409);
});

test('Change seat frees a seat that was never ordered on', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  const a = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  await api('DELETE', `/api/seats/${seat}/claim`, { token: a.body.token });
  const b = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  expect(b.status).toBe(200);
});

test('My order says nothing is ordered, then shows the order and "Completed"', async () => {
  await page.goto(`${server.baseUrl}/index.html`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${server.baseUrl}/order.html?my=1`);
  await expect(page.locator('#statusCard')).toContainText(/haven't ordered anything/i);
  await expect(page.locator('#seatCard')).toBeHidden();

  const seat = db.firstSeat(server.dbPath, 'Economy');
  const claim = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  const dish = await firstDish(seat, claim.body.token);
  const placed = await api('POST', '/api/orders', { token: claim.body.token, body: { seatId: seat, conditions: [], selections: { [dish.category]: [dish.id] } } });
  await page.evaluate(({ seat, token }) => {
    localStorage.setItem('meal.seat', seat);
    localStorage.setItem(`meal.token.${seat}`, token);
  }, { seat, token: claim.body.token });
  await page.goto(`${server.baseUrl}/order.html?my=1`);
  await expect(page.locator('#statusCard')).toContainText(dish.name);
  await api('PATCH', `/api/orders/${placed.body.order.id}/status`, { crew: true, body: { status: 'completed' } });
  await expect(page.locator('#statusCard .op-ordered-badge')).toContainText(/completed/i);
});

test('crew seat details list what the seat ordered and the meal times', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  const claim = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  const dish = await firstDish(seat, claim.body.token);
  await api('POST', '/api/orders', { token: claim.body.token, body: { seatId: seat, conditions: [], selections: { [dish.category]: [dish.id] } } });
  const prefs = await api('GET', `/api/seats/${seat}/preferences`, { crew: true });
  expect(prefs.body.order.status).toBe('pending');
  expect(prefs.body.order.items[dish.category].map((i) => i.name)).toContain(dish.name);
  expect(prefs.body.servedMeals.length).toBeGreaterThan(0);
  expect(prefs.body.flightHaulLength).toBe('longHaul'); // the flight's haul, shown even for a seat with no order
});

test('dishes list their allergens', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  const menu = (await api('GET', `/api/portal/menu?seat=${seat}`)).body;
  const items = menu.categories.flatMap((c) => c.items);
  expect(items.every((i) => Array.isArray(i.allergens))).toBe(true);
  expect(items.some((i) => i.allergens.length)).toBe(true);
});

test('Economy never sees First or Business dishes', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  const menu = (await api('GET', `/api/portal/menu?seat=${seat}`)).body;
  expect(menu.categories.flatMap((c) => c.items).some((i) => i.premiumOnly)).toBe(false);
});

test('Clear All Seats removes every order, claim and saved detail', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  const claim = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  const dish = await firstDish(seat, claim.body.token);
  await api('POST', '/api/orders', { token: claim.body.token, body: { seatId: seat, conditions: [], selections: { [dish.category]: [dish.id] } } });
  const denied = await api('POST', '/api/seats/reset-all');
  expect(denied.status).toBe(401);

  const reset = await api('POST', '/api/seats/reset-all', { crew: true });
  expect(reset.status).toBe(200);
  expect(reset.body.clearedOrders).toBe(1);
  expect(db.countOrders(server.dbPath)).toBe(0);
  const newcomer = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  expect(newcomer.status).toBe(200);
});

test('the health override switch warns instead of blocking, and the crew is told', async () => {
  await page.goto(`${server.baseUrl}/index.html`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${server.baseUrl}/order.html`);
  const seat = db.firstSeat(server.dbPath, 'First');
  await page.fill('#seatInput', seat);
  await page.click('#seatContinue');
  await page.click('[data-condition="egg_allergy"]');
  const blockedEgg = page.locator('.op-meal.is-blocked', { hasText: /contains eggs/i });
  await expect(blockedEgg.first()).toBeVisible();

  // Switch on: nothing is blocked for eggs, the same dishes carry a warning.
  await page.click('.op-switch');
  await expect(blockedEgg).toHaveCount(0);
  const warned = page.locator('.op-meal:not(.is-blocked)', { has: page.locator('.op-note-warning', { hasText: /contains eggs/i }) }).first();
  await expect(warned).toBeVisible();

  // Switch off: blocked again.
  await page.click('.op-switch');
  await expect(blockedEgg.first()).toBeVisible();

  await page.click('.op-switch');
  await expect(blockedEgg).toHaveCount(0);
  await warned.click();
  await page.click('#placeOrderBtn');
  await expect(page.locator('#statusCard')).toBeVisible();

  const orders = await api('GET', '/api/orders', { crew: true });
  expect(orders.body.orders[0].healthOverride).toBe(true);
});

test('without the override the server still refuses a conflicting dish; alcohol stays opt-in with it', async () => {
  const seat = db.firstSeat(server.dbPath, 'First');
  const claim = await api('POST', `/api/seats/${seat}/claim`, { body: {} });
  const menu = (await api('GET', `/api/portal/menu?seat=${seat}&conditions=egg_allergy`, { token: claim.body.token })).body;
  const items = menu.categories.flatMap((c) => c.items);
  const egg = items.find((i) => i.course === 'main' && !i.soldOut && i.conflicts.length && i.conflicts.every((c) => c.conditionId === 'egg_allergy'));
  const wine = items.find((i) => i.conflicts.some((c) => c.conditionId === 'wine'));
  const send = (dish, healthOverride) =>
    api('POST', '/api/orders', {
      token: claim.body.token,
      body: { seatId: seat, conditions: ['egg_allergy'], healthOverride, selections: { [dish.category]: [dish.id] } },
    });
  expect((await send(egg, false)).status).toBe(422);
  expect((await send(wine, true)).status).toBe(422);
  expect((await send(egg, true)).status).toBe(201);
});
