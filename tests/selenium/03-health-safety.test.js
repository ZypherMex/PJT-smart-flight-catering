// Covers docs/TEST_PLAN.md "Health & Safety" (rows 16-17).
// Row 9 (the UI blocking a dish with a reason) is covered in 02-passenger-ordering;
// this file is about the server refusing to be bypassed, and the no-conditions path.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('../shared/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, visible, waitCount, textOf } = require('./support/elements');
const db = require('../shared/db');
const ports = require('./support/ports');
const { setFlightHaul } = require('./support/flightSettings');

let server;
let driver;

before(async () => {
  server = await startTestServer({ name: 'health-safety', port: ports.healthSafety });
  driver = await buildDriver('phone');
  // A relative fetch('/api/...') run via executeAsyncScript needs a loaded page
  // of the right origin to resolve against — the browser otherwise starts on
  // about:blank, where a relative URL has nothing to resolve relative to.
  await driver.get(`${server.baseUrl}/index.html`);
  // Row 16 needs a specific long-haul dish; haul length is a flight-wide admin
  // setting now, not something this request can choose for itself.
  await setFlightHaul(driver, server.baseUrl, 'longHaul');
});

after(async () => {
  await driver.quit();
  await server.stop();
});

beforeEach(async () => {
  db.resetOrders(server.dbPath);
});

// Row 16: even if a conflicting dish is forced through (simulating a devtools
// bypass of the UI's own disabling), the server itself must still reject it.
test('row 16: the server rejects a conflicting dish even if the UI is bypassed', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  const eggDish = db.menuItem(server.dbPath, 'Kale and Spinach Frittata', 'Business', 'longHaul');

  const result = await driver.executeAsyncScript(
    (seatId, condition, itemId, dishName, done) => {
      // No haulLength here — it's a flight-wide admin setting now (set to
      // longHaul in before(), above), not something a request can choose.
      fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seatId,
          conditions: [condition],
          selections: { [dishName]: itemId },
        }),
      })
        .then((res) => res.json().then((body) => done({ status: res.status, body })))
        .catch((err) => done({ status: 0, error: String(err) }));
    },
    seat,
    'egg_allergy',
    eggDish.id,
    'breakfast'
  );

  assert.equal(result.status, 422, JSON.stringify(result));
  assert.equal(result.body.problems[0].reason, 'health_conflict');
  assert.match(result.body.problems[0].message, /eggs/i);
  assert.equal(db.countOrders(server.dbPath), 0, 'a rejected order must not be saved');
});

// Row 17: ordering with zero declared conditions is allowed, nothing blocked
test('row 17: ordering with no health conditions declared blocks nothing', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  await driver.get(`${server.baseUrl}/order.html`);
  await type(driver, '#seatInput', seat);
  await click(driver, '#seatContinue');
  await waitCount(driver, '.op-meal', (n) => n > 0);
  // Alcohol stays off until the passenger opts in with "Wine", so that one card is expected.
  const blocked = [];
  for (const card of await driver.findElements({ css: '.op-meal.is-blocked' })) {
    const text = await card.getText();
    if (!/Wines, Beers/.test(text)) blocked.push(text);
  }
  assert.equal(blocked.length, 0, 'nothing should be blocked with no declared conditions');

  await click(driver, '.op-meal:not(.is-blocked)');
  await click(driver, '#placeOrderBtn');
  await visible(driver, '#statusCard:not([hidden])');
  assert.match(await textOf(driver, '#statusCard'), /ordered/i);
});
