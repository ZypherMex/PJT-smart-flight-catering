// Covers docs/TEST_PLAN.md "Platform" (rows 39-40).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('../shared/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, visible } = require('./support/elements');
const ports = require('./support/ports');

let server;
let driver;

before(async () => {
  server = await startTestServer({ name: 'platform', port: ports.platform });
  driver = await buildDriver('desktop');
});

after(async () => {
  await driver.quit();
  await server.stop();
});

// Row 39: dark mode toggles and persists across reload and other pages
test('row 39: dark mode persists across a reload and across pages', async () => {
  await driver.get(`${server.baseUrl}/index.html`);
  await visible(driver, '#themeToggle');
  const initial = await driver.executeScript("return document.documentElement.getAttribute('data-theme')");

  await click(driver, '#themeToggle');
  const toggled = await driver.executeScript("return document.documentElement.getAttribute('data-theme')");
  assert.notEqual(toggled, initial);

  await driver.navigate().refresh();
  await driver.wait(async () => (await driver.executeScript("return document.documentElement.getAttribute('data-theme')")) === toggled, 4000);

  await driver.get(`${server.baseUrl}/order.html`);
  const onOtherPage = await driver.executeScript("return document.documentElement.getAttribute('data-theme')");
  assert.equal(onOtherPage, toggled, 'the theme choice should follow the visitor to another page');

  await click(driver, '#themeToggle'); // restore
});

// Row 40: no horizontal scrolling at a narrow phone width
test('row 40: the order page has no horizontal scrolling at a narrow phone width', async () => {
  const narrow = await buildDriver('phone');
  try {
    await narrow.manage().window().setRect({ width: 340, height: 740 });
    await narrow.get(`${server.baseUrl}/order.html`);
    await visible(narrow, '#seatInput');
    const overflow = await narrow.executeScript('return document.documentElement.scrollWidth <= window.innerWidth');
    assert.equal(overflow, true, 'the page should not scroll horizontally at 340px wide');

    await type(narrow, '#seatInput', 'bogus-seat-value-long-enough-to-wrap');
    const stillOk = await narrow.executeScript('return document.documentElement.scrollWidth <= window.innerWidth');
    assert.equal(stillOk, true, 'typing a long value must not push the page wider than the viewport');
  } finally {
    await narrow.quit();
  }
});
