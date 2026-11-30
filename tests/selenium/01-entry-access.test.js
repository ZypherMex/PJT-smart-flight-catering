// Covers docs/TEST_PLAN.md "Entry & Access" (rows 1-5).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('../shared/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, visible, textOf, isPresent } = require('./support/elements');
const ports = require('./support/ports');

let server;
let driver;

before(async () => {
  server = await startTestServer({ name: 'entry-access', port: ports.entryAccess });
  driver = await buildDriver('desktop');
});

after(async () => {
  await driver.quit();
  await server.stop();
});

// Row 1: choose Customer
test('row 1: role selector -> Customer opens the ordering portal', async () => {
  await driver.get(`${server.baseUrl}/index.html`);
  await click(driver, '#customerCard');
  await driver.wait(async () => (await driver.getCurrentUrl()).includes('order.html'), 5000);
  assert.match(await driver.getCurrentUrl(), /order\.html/);
});

// Row 2: wrong passkey
test('row 2: role selector -> Cabin Crew with the wrong passkey is refused', async () => {
  await driver.get(`${server.baseUrl}/index.html`);
  await click(driver, '#crewCard');
  await visible(driver, '#passkeyModal:not([hidden])');
  await type(driver, '#passkeyInput', '000000');
  await click(driver, '#passkeySubmit');
  await visible(driver, '#passkeyError:not([hidden])');
  const error = await textOf(driver, '#passkeyError');
  assert.match(error, /incorrect/i);
  assert.ok(!(await driver.getCurrentUrl()).includes('fleet.html'), 'should not have been let in');
});

// Row 3: correct passkey
test('row 3: role selector -> Cabin Crew with the correct passkey reaches the fleet page', async () => {
  await driver.get(`${server.baseUrl}/index.html`);
  await click(driver, '#crewCard');
  await type(driver, '#passkeyInput', '123490');
  await click(driver, '#passkeySubmit');
  await driver.wait(async () => (await driver.getCurrentUrl()).includes('fleet.html'), 5000);
  assert.match(await driver.getCurrentUrl(), /fleet\.html/);
});

// Row 4: session persists across a reload
test('row 4: a signed-in crew session survives a page reload', async () => {
  await driver.navigate().refresh();
  await driver.wait(async () => (await driver.getCurrentUrl()).includes('fleet.html'), 5000);
  assert.match(await driver.getCurrentUrl(), /fleet\.html/);
});

// Row 5: a crew-only page with no session redirects away
test('row 5: a crew-only URL opened with no session redirects to the role selector', async () => {
  const fresh = await buildDriver('desktop'); // its own browser profile: no crewToken in localStorage
  try {
    await fresh.get(`${server.baseUrl}/crew.html`);
    await fresh.wait(async () => (await fresh.getCurrentUrl()).includes('index.html'), 5000);
    assert.match(await fresh.getCurrentUrl(), /index\.html/);
  } finally {
    await fresh.quit();
  }
});
