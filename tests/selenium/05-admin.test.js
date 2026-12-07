// Covers docs/TEST_PLAN.md "Admin" (rows 25-29).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { startTestServer } = require('../shared/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, textOf, visible, waitCount, waitText, waitAnyText, By, until } = require('./support/elements');
const db = require('../shared/db');
const ports = require('./support/ports');
const { setFlightHaul } = require('./support/flightSettings');

let server;
let driver;

before(async () => {
  server = await startTestServer({ name: 'admin', port: ports.admin });
  driver = await buildDriver('desktop');
  await driver.get(`${server.baseUrl}/index.html`);
  await click(driver, '#crewCard');
  await type(driver, '#passkeyInput', '123490');
  await click(driver, '#passkeySubmit');
  await driver.wait(async () => (await driver.getCurrentUrl()).includes('fleet.html'), 5000);
  await driver.get(`${server.baseUrl}/admin.html`);
  await waitCount(driver, '.ad-meal', (n) => n > 0, 8000);
});

after(async () => {
  // Uploaded test photos land in the real WEB/images/menu/ folder (images are
  // served from there regardless of which throwaway database is in use), so
  // the meal this file creates is deleted via the real endpoint — the same
  // code path that cleans up its photo files on disk — rather than left behind.
  await driver.executeAsyncScript(
    (url, done) => {
      fetch(`${url}/api/crew/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passkey: '123490' }) })
        .then((r) => r.json())
        .then(({ token }) =>
          fetch(`${url}/api/admin/meals`, { headers: { Authorization: `Bearer ${token}` } })
            .then((r) => r.json())
            .then(({ meals }) => {
              const mine = meals.find((m) => m.name.startsWith('Automated Test Pie'));
              if (!mine) return null;
              return fetch(`${url}/api/admin/meals/${mine.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
            })
        )
        .then(() => done())
        .catch((err) => done(String(err)));
    },
    server.baseUrl
  );
  await driver.quit();
  await server.stop();
});

// Row 25: add a new meal with a photo upload
test('row 25: a new meal can be added with a photo', async () => {
  await click(driver, '#addMealBtn');
  await visible(driver, '#mealForm');
  await type(driver, 'input[name="name"]', 'Automated Test Pie');
  await driver.findElement(By.css('select[name="classType"]')).sendKeys('Economy');
  await driver.findElement(By.css('select[name="haulLength"]')).sendKeys('Long haul');
  await driver.findElement(By.css('select[name="category"]')).sendKeys('Dinner');

  const photoPath = path.join(__dirname, '..', 'fixtures', 'sample-dish.png');
  await driver.findElement(By.css('#photoInput')).sendKeys(photoPath);
  await visible(driver, '#photoPreview img');

  await click(driver, '#saveMealBtn');
  await driver.wait(async () => !(await driver.findElements(By.css('#mealForm'))).length, 6000);

  await type(driver, '#mealSearch', 'Automated Test Pie');
  await waitCount(driver, '.ad-meal', (n) => n === 1, 6000);
  assert.ok(await driver.findElement(By.css('.ad-meal img')).isDisplayed());
  await type(driver, '#mealSearch', '');
});

// Row 26: reject a non-image upload. The meal's text fields still save (they
// were valid); only the photo upload fails — the app reports that as a toast
// after the form closes, not as an in-form error (see adminMeals.js).
test('row 26: uploading a non-image file as a photo is reported, not silently accepted', async () => {
  await type(driver, '#mealSearch', 'Automated Test Pie');
  await waitCount(driver, '.ad-meal', (n) => n === 1, 6000);
  await click(driver, '[data-action="edit"]');
  await visible(driver, '#mealForm');

  const textFile = path.join(__dirname, '..', 'fixtures', 'not-an-image.txt');
  await driver.findElement(By.css('#photoInput')).sendKeys(textFile);
  await click(driver, '#saveMealBtn');
  await driver.wait(async () => !(await driver.findElements(By.css('#mealForm'))).length, 6000);
  await waitText(driver, '#toast', /not a valid image|JPG, PNG|photo was not uploaded/i, 6000);
  await type(driver, '#mealSearch', '');
});

// Row 27: availability / stock
test('row 27: a meal can be marked unavailable and given a stock limit', async () => {
  await type(driver, '#mealSearch', 'Automated Test Pie');
  await waitCount(driver, '.ad-meal', (n) => n === 1, 6000);
  const id = await driver.findElement(By.css('.ad-meal')).getAttribute('data-id');

  await click(driver, '.ad-meal .ad-switch');
  // Scoped to .ad-meal: the admin Flight tab added its own, unrelated
  // .ad-switch (the menu lock toggle) elsewhere on this same page.
  await waitText(driver, '.ad-meal .ad-switch em', /Unavailable/, 5000);

  await type(driver, `#stock-${id}`, '3');
  await driver.findElement(By.css(`#stock-${id}`)).sendKeys('\t'); // blur to trigger save
  await driver.sleep(600);

  const menu = await driver.executeAsyncScript(
    (url, itemId, done) => {
      fetch(`${url}/api/admin/meals`, { headers: { Authorization: `Bearer ${localStorage.getItem('crewToken')}` } })
        .then((r) => r.json())
        .then((body) => done(body.meals.find((m) => m.id === Number(itemId))));
    },
    server.baseUrl,
    id
  );
  assert.equal(menu.isAvailable, false);
  assert.equal(menu.stockQty, 3);

  await click(driver, '.ad-meal .ad-switch'); // restore available for the next test
  await type(driver, '#mealSearch', '');
});

// Row 28: cannot delete a meal that is on an active order
test('row 28: deleting a meal that is on an active order is blocked', async () => {
  const seat = db.firstSeat(server.dbPath, 'Economy');
  await type(driver, '#mealSearch', 'Automated Test Pie');
  await waitCount(driver, '.ad-meal', (n) => n === 1, 6000);
  const id = await driver.findElement(By.css('.ad-meal')).getAttribute('data-id');

  // "Automated Test Pie" only exists on the long-haul menu (row 25 created it
  // that way); haul length is a flight-wide admin setting now, so the flight
  // itself has to be on long-haul for this order to be acceptable at all.
  await setFlightHaul(driver, server.baseUrl, 'longHaul');
  const placed = await driver.executeAsyncScript(
    (url, seatId, itemId, done) => {
      fetch(`${url}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seatId, conditions: [], selections: { dinner: Number(itemId) } }),
      })
        .then((res) => res.json().then((body) => done({ status: res.status, body })))
        .catch((err) => done({ status: 0, error: String(err) }));
    },
    server.baseUrl,
    seat,
    id
  );
  assert.equal(placed.status, 201, `expected the order to be created: ${JSON.stringify(placed)}`);

  await click(driver, '[data-action="edit"]');
  await visible(driver, '#deleteMealBtn');
  await click(driver, '#deleteMealBtn');
  await driver.wait(until.alertIsPresent(), 3000); // deletion asks for confirmation first
  await driver.switchTo().alert().accept();
  await waitText(driver, '#formError', /unavailable/i, 5000);
  await driver.findElement(By.css('[data-close]')).click();
  db.resetOrders(server.dbPath);
  await type(driver, '#mealSearch', '');
});

// Row 29: a custom health condition and tag
test('row 29: a custom health condition and tag can be added', async () => {
  await click(driver, '.ad-tab[data-tab="rules"]');
  await visible(driver, '.ad-cond');

  await type(driver, '#tagLabel', 'Shellfish');
  await driver.findElement(By.css('#tagKind')).sendKeys('Ingredient');
  await click(driver, '#tagForm button[type="submit"]');
  await waitAnyText(driver, '.ad-tagchip', /Shellfish/, 5000); // one chip among many existing tags

  await click(driver, '#addConditionBtn');
  await visible(driver, '#conditionForm');
  await type(driver, 'input[name="label"]', 'Shellfish allergy');
  await click(driver, '#saveConditionBtn');
  await driver.wait(async () => !(await driver.findElements(By.css('#conditionForm'))).length, 6000);
  await waitText(driver, '#conditionList', /Shellfish allergy/, 5000);
});
