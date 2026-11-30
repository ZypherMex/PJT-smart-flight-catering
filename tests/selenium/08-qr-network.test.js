// Covers docs/TEST_PLAN.md "QR & Network" (rows 36-38). Row 37 (scanning with a
// real phone camera) cannot be automated — it is called out as a manual-only
// step, same as the AVD plan called out things like real-device Wi-Fi access.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('../shared/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, textOf, visible, By } = require('./support/elements');
const ports = require('./support/ports');

let server;
let driver;

before(async () => {
  server = await startTestServer({ name: 'qr-network', port: ports.qrNetwork });
  driver = await buildDriver('desktop');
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

// Row 36: the QR page shows a code matching the printed address
test('row 36: the QR page shows a code and the address it encodes', async () => {
  await driver.get(`${server.baseUrl}/qr.html`);
  await visible(driver, '#qrBox img');
  const link = await textOf(driver, '#qrLink');
  assert.match(link, /\/order\.html$/);
  const src = await driver.findElement(By.css('#qrBox img')).getAttribute('src');
  assert.match(src, /\/api\/qr\.svg\?url=/);
  assert.ok(decodeURIComponent(src.split('url=')[1]).endsWith('/order.html'));
});

// Row 37: real-device scan — not automatable, recorded as a manual step.
test('row 37: scanning with a real phone camera — manual step, not automated', { skip: 'requires a physical phone on the same Wi-Fi; see README.md real-phone checklist' }, () => {});

// Row 38: print preview shows only the code sheet
test('row 38: the print layout hides everything except the QR sheet', async () => {
  await driver.get(`${server.baseUrl}/qr.html`);
  await visible(driver, '#qrBox img');
  const visibility = await driver.executeScript(() => {
    const mq = window.matchMedia('print');
    // jsdom-free check: read the stylesheet rule directly instead of relying on
    // emulated print media, which chromedriver does not reliably trigger via JS.
    const sheet = [...document.styleSheets].find((s) => [...s.cssRules].some((r) => r.media && [...r.media].includes('print')));
    const printRule = sheet && [...sheet.cssRules].find((r) => r.media && [...r.media].includes('print'));
    if (!printRule) return null;
    const hidesSelector = (sel) => [...printRule.cssRules].some((r) => r.selectorText && r.selectorText.includes(sel) && /display:\s*none/.test(r.style.cssText));
    return {
      hidesTopbar: hidesSelector('.topbar'),
      hidesControls: hidesSelector('.qr-controls'),
      hidesActions: hidesSelector('.qr-actions'),
      keepsSheet: ![...printRule.cssRules].some((r) => r.selectorText && r.selectorText.includes('#printSheet') && /display:\s*none/.test(r.style.cssText)),
    };
  });
  assert.ok(visibility, 'expected a @media print rule in qr.css');
  assert.ok(visibility.hidesTopbar && visibility.hidesControls && visibility.hidesActions, JSON.stringify(visibility));
  assert.ok(visibility.keepsSheet, 'the QR sheet itself must not be hidden by the print rule');
});
