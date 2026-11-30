// Covers docs/TEST_PLAN.md "Health & Safety" (rows 16-17).
// Row 9 (the UI blocking a dish with a reason) is covered in 02-passenger-ordering;
// this file is about the server refusing to be bypassed, and the no-conditions path.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./support/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, visible, waitCount, textOf } = require('./support/elements');
const db = require('./support/db');
const ports = require('./support/ports');

let server;
let driver;

before(async () => {
  server = await startTestServer({ name: 'health-safety', port: ports.healthSafety });
  driver = await buildDriver('phone');
  // A relative fetch('/api/...') run via executeAsyncScript needs a loaded page
  // of the right origin to resolve against — the browser otherwise starts on
  // about:blank, where a relative URL has nothing to resolve relative to.
  await driver.get(`${server.baseUrl}/index.html`);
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
    (seatId, haul, condition, itemId, dishName, done) => {
      fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seatId,
          haulLength: haul,
          conditions: [condition],
          selections: { [dishName]: itemId },
        }),
      })
        .then((res) => res.json().then((body) => done({ status: res.status, body })))
        .catch((err) => done({ status: 0, error: String(err) }));
    },
    seat,
    'longHaul',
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
  assert.equal(await (await driver.findElements({ css: '.op-meal.is-blocked' })).length, 0, 'nothing should be blocked with no declared conditions');

  await click(driver, '.op-meal:not(.is-blocked)');
  await click(driver, '#placeOrderBtn');
  await visible(driver, '#statusCard:not([hidden])');
  assert.match(await textOf(driver, '#statusCard'), /ordered/i);
});
