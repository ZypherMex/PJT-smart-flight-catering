// Covers docs/TEST_PLAN.md "Reports & Export" (rows 30-33).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./support/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, visible, textOf, waitText, selectByValue, By } = require('./support/elements');
const db = require('./support/db');
const ports = require('./support/ports');

let server;
let driver;

before(async () => {
  server = await startTestServer({ name: 'reports-export', port: ports.reportsExport });
  driver = await buildDriver('desktop');

  // One real order gives the report something non-zero to show.
  const seat = db.firstSeat(server.dbPath, 'Business');
  await driver.get(`${server.baseUrl}/order.html`);
  await type(driver, '#seatInput', seat);
  await click(driver, '#seatContinue');
  await driver.wait(async () => (await driver.findElements(By.css('.op-meal'))).length > 0, 8000);
  await click(driver, '.op-meal:not(.is-blocked)');
  await click(driver, '#placeOrderBtn');
  await visible(driver, '#statusCard:not([hidden])');

  await driver.get(`${server.baseUrl}/index.html`);
  await click(driver, '#crewCard');
  await type(driver, '#passkeyInput', '123490');
  await click(driver, '#passkeySubmit');
  await driver.wait(async () => (await driver.getCurrentUrl()).includes('fleet.html'), 5000);
});

after(async () => {
  await driver.quit();
  await server.stop();
});

// Row 30: reports load with live KPIs and charts
test('row 30: the Reports tab loads KPIs and at least one chart', async () => {
  await driver.get(`${server.baseUrl}/admin.html#reports`);
  await visible(driver, '.rp-hero-value');
  const total = await textOf(driver, '.rp-hero-value');
  assert.equal(total, '1', `expected the one seeded order, got ${total}`);
  assert.ok((await driver.findElements(By.css('.rp-card'))).length >= 5, 'expected several report cards');
});

// Row 31: filter reports by cabin class
test('row 31: the cabin filter rescopes the report', async () => {
  await selectByValue(driver, '#rpClass', 'Economy');
  await waitText(driver, '.rp-hero-value', /^0$/, 5000);
  await selectByValue(driver, '#rpClass', '');
  await waitText(driver, '.rp-hero-value', /^1$/, 5000);
});

// Row 32: Excel export downloads a real file
test('row 32: the Excel export downloads a readable workbook', async () => {
  const result = await driver.executeAsyncScript(
    (url, done) => {
      fetch(`${url}/api/admin/export/orders.xlsx`, { headers: { Authorization: `Bearer ${localStorage.getItem('crewToken')}` } })
        .then((r) => r.arrayBuffer())
        .then((buf) => done({ status: 200, header: String.fromCharCode(...new Uint8Array(buf).slice(0, 2)) }))
        .catch((err) => done({ error: String(err) }));
    },
    server.baseUrl
  );
  assert.equal(result.header, 'PK', 'an .xlsx file is a zip archive and must start with "PK"');
});

// Row 33: PDF export downloads a real file
test('row 33: the PDF export downloads a readable PDF', async () => {
  const result = await driver.executeAsyncScript(
    (url, done) => {
      fetch(`${url}/api/admin/export/orders.pdf`, { headers: { Authorization: `Bearer ${localStorage.getItem('crewToken')}` } })
        .then((r) => r.arrayBuffer())
        .then((buf) => done({ header: String.fromCharCode(...new Uint8Array(buf).slice(0, 5)) }))
        .catch((err) => done({ error: String(err) }));
    },
    server.baseUrl
  );
  assert.equal(result.header, '%PDF-');
});
