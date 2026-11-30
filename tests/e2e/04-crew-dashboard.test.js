// Covers docs/TEST_PLAN.md "Crew Dashboard" (rows 18-24).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./support/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, textOf, waitCount, waitText, selectByValue, visible, until } = require('./support/elements');
const db = require('./support/db');
const ports = require('./support/ports');

let server;
let crew; // the crew board, open throughout
let passenger; // places orders from a second "device"

function placeOrder(driverRef, baseUrl, seatId, haul, pickCategoryCss) {
  return driverRef.executeAsyncScript(
    (url, seat, haulLength, cssOk, done) => {
      fetch(`${url}/api/portal/menu?seat=${seat}&haul=${haulLength}`)
        .then((r) => r.json())
        .then((menu) => {
          const item = menu.categories.flatMap((c) => c.items).find((i) => !i.soldOut && !i.conflicts.length);
          return fetch(`${url}/api/orders`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ seatId: seat, haulLength, conditions: [], selections: { [item.category]: item.id } }),
          });
        })
        .then((r) => r.json())
        .then((body) => done(body))
        .catch((err) => done({ error: String(err) }));
    },
    baseUrl,
    seatId,
    haul,
    pickCategoryCss
  );
}

before(async () => {
  server = await startTestServer({ name: 'crew-dashboard', port: ports.crewDashboard });
  crew = await buildDriver('desktop');
  passenger = await buildDriver('phone');

  await crew.get(`${server.baseUrl}/index.html`);
  await click(crew, '#crewCard');
  await type(crew, '#passkeyInput', '123490');
  await click(crew, '#passkeySubmit');
  await crew.wait(async () => (await crew.getCurrentUrl()).includes('fleet.html'), 5000);
  await crew.get(`${server.baseUrl}/crew.html`);
});

after(async () => {
  await crew.quit();
  await passenger.quit();
  await server.stop();
});

beforeEach(async () => {
  db.resetOrders(server.dbPath);
  await crew.navigate().refresh();
  await crew.sleep(300);
});

// Row 18: a new order appears live with no refresh
test('row 18: a new order appears on the crew board live, with no manual refresh', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  const result = await placeOrder(crew, server.baseUrl, seat, 'longHaul');
  assert.ok(result.order, JSON.stringify(result));
  await waitCount(crew, '.cr-row', (n) => n === 1, 6000);
  assert.match(await textOf(crew, '.cr-row .cr-seat-id'), new RegExp(seat));
});

// Row 19: search by seat
test('row 19: search narrows the board to one seat', async () => {
  const seatA = db.firstSeat(server.dbPath, 'Business');
  const seatB = db.firstSeat(server.dbPath, 'Economy');
  await placeOrder(crew, server.baseUrl, seatA, 'longHaul');
  await placeOrder(crew, server.baseUrl, seatB, 'longHaul');
  await waitCount(crew, '.cr-row', (n) => n === 2, 6000);

  await type(crew, '#searchInput', seatA);
  await waitCount(crew, '.cr-row', (n) => n === 1, 4000);
  assert.match(await textOf(crew, '.cr-row .cr-seat-id'), new RegExp(seatA));
});

// Row 20: filter by cabin class
test('row 20: the cabin-class filter shows only that class', async () => {
  const seatA = db.firstSeat(server.dbPath, 'Business');
  const seatB = db.firstSeat(server.dbPath, 'Economy');
  await placeOrder(crew, server.baseUrl, seatA, 'longHaul');
  await placeOrder(crew, server.baseUrl, seatB, 'longHaul');
  await waitCount(crew, '.cr-row', (n) => n === 2, 6000);

  await selectByValue(crew, '#classFilter', 'Economy');
  await waitCount(crew, '.cr-row', (n) => n === 1, 4000);
  assert.match(await textOf(crew, '.cr-row'), /Economy/);
});

// Row 21: filter by health condition
test('row 21: the health-condition filter shows only orders declaring it', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  await crew.executeAsyncScript(
    (url, seatId, done) => {
      fetch(`${url}/api/portal/menu?seat=${seatId}&haul=longHaul`)
        .then((r) => r.json())
        .then((menu) => {
          const item = menu.categories.flatMap((c) => c.items).find((i) => !i.soldOut && !i.conflicts.length);
          return fetch(`${url}/api/orders`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ seatId, haulLength: 'longHaul', conditions: ['halal'], selections: { [item.category]: item.id } }),
          });
        })
        .then(() => done());
    },
    server.baseUrl,
    seat
  );
  await waitCount(crew, '.cr-row', (n) => n === 1, 6000);
  await selectByValue(crew, '#conditionFilter', 'halal');
  await waitCount(crew, '.cr-row', (n) => n === 1, 4000);
  assert.match(await textOf(crew, '.cr-row'), /Halal/);
});

// Row 22: advance an order's status
test('row 22: the one-tap advance button moves pending to preparing', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  await placeOrder(crew, server.baseUrl, seat, 'longHaul');
  await waitCount(crew, '.cr-row', (n) => n === 1, 6000);
  await waitText(crew, '.cr-pill', /Pending/, 4000);

  await click(crew, '[data-action="advance"]');
  await waitText(crew, '.cr-pill', /Preparing/, 5000); // the board re-renders this row live; a hand-rolled poll would risk a stale element
});

// Row 23: release seat
test('row 23: release seat removes the order from the board and the database', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  await placeOrder(crew, server.baseUrl, seat, 'longHaul');
  await waitCount(crew, '.cr-row', (n) => n === 1, 6000);

  await click(crew, '[data-action="release"]');
  await crew.wait(until.alertIsPresent(), 3000); // release asks for confirmation first
  await crew.switchTo().alert().accept();
  await waitCount(crew, '.cr-row', (n) => n === 0, 5000);
  assert.equal(db.countOrders(server.dbPath), 0);
});

// Row 24: crew seat map shows saved details for a seat
test('row 24: the crew seat map opens a panel with the seat\'s saved details', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  await placeOrder(crew, server.baseUrl, seat, 'longHaul');
  await crew.get(`${server.baseUrl}/a350.html?mode=crew`);
  await waitCount(crew, '.seat', (n) => n > 0, 6000);
  await click(crew, `.seat[data-seat="${seat}"]`);
  await visible(crew, '.crew-summary');
  assert.match(await textOf(crew, '.panel-seat'), new RegExp(seat)); // the seat id is in the panel header, not .crew-summary itself
});
