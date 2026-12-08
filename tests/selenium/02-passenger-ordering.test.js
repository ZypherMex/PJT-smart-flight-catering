// Covers docs/TEST_PLAN.md "Passenger Ordering" (rows 6-15).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('../shared/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, visible, textOf, waitText, waitCount, count, freshVisit, isStale } = require('./support/elements');
const db = require('../shared/db');
const ports = require('./support/ports');
const { setFlightHaul, setMealServices } = require('./support/flightSettings');

let server;
let driver;
let driverB; // a second, independent browser profile — simulates a second device

// Signs in as crew and flips a meal's availability through the real admin
// endpoint, so the server's own menu:changed broadcast actually fires.
function setMealAvailable(driverRef, baseUrl, itemId, isAvailable) {
  return driverRef.executeAsyncScript(
    (url, id, available, done) => {
      fetch(`${url}/api/crew/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passkey: '123490' }) })
        .then((r) => r.json())
        .then(({ token }) =>
          fetch(`${url}/api/admin/meals/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ isAvailable: available }),
          })
        )
        .then(() => done())
        .catch((err) => done(String(err)));
    },
    baseUrl,
    itemId,
    isAvailable
  );
}

before(async () => {
  server = await startTestServer({ name: 'passenger-ordering', port: ports.passengerOrdering });
  driver = await buildDriver('phone');
  driverB = await buildDriver('phone');
});

after(async () => {
  await driver.quit();
  await driverB.quit();
  await server.stop();
});

beforeEach(async () => {
  db.resetOrders(server.dbPath);
});

// Row 6: unknown seat
test('row 6: an unknown seat number shows a friendly error', async () => {
  await driver.get(`${server.baseUrl}/order.html`);
  await type(driver, '#seatInput', '999Z');
  await click(driver, '#seatContinue');
  await visible(driver, '#seatError:not([hidden])');
  assert.match(await textOf(driver, '#seatError'), /couldn't find seat 999Z/i);
});

// Row 7: a valid seat's class is shown, not chosen
test('row 7: a valid seat shows its cabin class, which is locked not chosen', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  await driver.get(`${server.baseUrl}/order.html`);
  await type(driver, '#seatInput', seat);
  await click(driver, '#seatContinue');
  await visible(driver, '#seatSummary:not([hidden])');
  const summary = await textOf(driver, '#seatSummary');
  assert.match(summary, new RegExp(seat));
  assert.match(summary, /Business Class/);
  assert.equal(await count(driver, '#seatSummary select'), 0, 'class must not be a dropdown');
});

// Row 8: the admin changing the flight type updates the open page's menu live
test('row 8: the admin choosing which meals are served changes what is offered', async () => {
  const lunch = '[data-category-section="lunch"]';
  await waitCount(driver, lunch, (n) => n === 1);
  await setMealServices(driver, server.baseUrl, ['breakfast']);
  await waitCount(driver, lunch, (n) => n === 0);
  await waitCount(driver, '[data-category-section="snack"]', (n) => n === 1); // snacks are always offered
  await setMealServices(driver, server.baseUrl, ['breakfast', 'lunch', 'dinner']); // restore
  await waitCount(driver, lunch, (n) => n === 1);
});

// Row 9: a declared condition blocks a matching dish with a reason
test('row 9: declaring egg allergy greys out an egg dish with its reason', async () => {
  await click(driver, '[data-condition="egg_allergy"]');
  await driver.sleep(400);
  await waitCount(driver, '.op-meal.is-blocked', (n) => n > 0);
  // Wine is also greyed out by default, so look for the egg reason specifically.
  const blocked = await driver.findElement({ xpath: "//*[contains(@class,'is-blocked')][contains(., 'Contains eggs')]" });
  assert.match(await blocked.getText(), /contains eggs/i);
  await click(driver, '[data-condition="egg_allergy"]'); // undo for later tests
  await driver.sleep(400);
});

// Row 10: the 5-condition cap
test('row 10: a 6th health condition cannot be selected', async () => {
  const ids = ['peanut_allergy', 'milk_allergy', 'sesame_allergy', 'soy_allergy', 'lactose_gluten_intolerance'];
  for (const id of ids) await click(driver, `[data-condition="${id}"]`);
  await waitText(driver, '#conditionCounter', /5 of 5/);
  const sixth = await driver.findElement({ css: '[data-condition="diabetes"]' });
  assert.equal(await sixth.isEnabled(), false, 'a 6th condition must be disabled once 5 are selected');
  for (const id of ids) await click(driver, `[data-condition="${id}"]`); // undo
});

// Rows 11-13: place an order, then reload and see it restored
test('rows 11-13: place an order, one dish per category, and it survives a reload', async () => {
  await click(driver, '.op-meal:not(.is-blocked)');
  await click(driver, '#placeOrderBtn');
  await visible(driver, '#statusCard:not([hidden])');
  assert.match(await textOf(driver, '#statusCard'), /ordered/i);

  await driver.navigate().refresh();
  await visible(driver, '#statusCard:not([hidden])');
  assert.match(await textOf(driver, '#statusCard'), /ordered/i);
});

// Row 14: a second device cannot take the same seat
test('row 14: a second device on the same seat is told it already has an order', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  await freshVisit(driver, `${server.baseUrl}/order.html`); // driver already has an earlier seat remembered
  await type(driver, '#seatInput', seat);
  await click(driver, '#seatContinue');
  await waitCount(driver, '.op-meal', (n) => n > 0);
  await click(driver, '.op-meal:not(.is-blocked)');
  await click(driver, '#placeOrderBtn');
  await visible(driver, '#statusCard:not([hidden])');

  await driverB.get(`${server.baseUrl}/order.html`);
  await type(driverB, '#seatInput', seat);
  await click(driverB, '#seatContinue');
  await waitCount(driverB, '.op-meal', (n) => n > 0);
  await click(driverB, '.op-meal:not(.is-blocked)');
  await click(driverB, '#placeOrderBtn');
  await waitText(driverB, '#notices', /already has an order/i);
});

// Row 15: a dish switched off in admin disappears/greys out live on the order page
test('row 15: a dish marked unavailable updates the open order page live', async () => {
  const seat = db.firstSeat(server.dbPath, 'First');
  await freshVisit(driver, `${server.baseUrl}/order.html`); // driver already has an earlier seat remembered
  await type(driver, '#seatInput', seat);
  await click(driver, '#seatContinue');
  await setFlightHaul(driver, server.baseUrl, 'longHaul'); // Caviar is a long-haul dish
  await driver.sleep(400);
  await waitCount(driver, '.op-meal', (n) => n > 0);

  const dish = db.menuItem(server.dbPath, 'Caviar', 'First', 'longHaul');
  // Go through the real admin endpoint, not a raw database write — only the
  // real endpoint fires the server's live-update broadcast (menu:changed),
  // the same as an actual admin action would.
  await setMealAvailable(driver, server.baseUrl, dish.id, false);
  await driver.wait(async () => {
    try {
      const els = await driver.findElements({ css: '.op-meal' });
      for (const el of els) {
        const text = await el.getText();
        if (text.includes('Caviar')) {
          const cls = await el.getAttribute('class');
          return cls.includes('is-blocked');
        }
      }
      return false;
    } catch (err) {
      // menu:changed re-renders the whole list live; a node found a moment
      // ago can be swapped out before its text/class is read. Same missed
      // poll the shared waitText/waitCount helpers already tolerate — not a
      // real failure, so retry instead of failing the whole wait.
      if (isStale(err)) return false;
      throw err;
    }
  }, 6000, 'Caviar never greyed out after being marked unavailable');
  await setMealAvailable(driver, server.baseUrl, dish.id, true); // restore
  await setFlightHaul(driver, server.baseUrl, 'shortHaul'); // restore
});
