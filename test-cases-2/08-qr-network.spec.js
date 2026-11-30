// Covers docs/TEST_PLAN.md "QR & Network" (rows 36-38). Row 37 (scanning with a
// real phone camera) cannot be automated, so it is recorded as skipped.
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('./support/testServer');
const { newPage, closePage, crewLogin } = require('./support/helpers');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let page;

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-qr-network', port: ports.qrNetwork });
  page = await newPage(browser, 'desktop');
  await crewLogin(page, server.baseUrl);
});

test.afterAll(async () => {
  await closePage(page);
  await server.stop();
});

test('row 36: the QR page shows a code and the address it encodes', async () => {
  await page.goto(`${server.baseUrl}/qr.html`);
  await expect(page.locator('#qrBox img')).toBeVisible();
  await expect(page.locator('#qrLink')).toContainText(/\/order\.html$/);
  const src = await page.locator('#qrBox img').getAttribute('src');
  expect(src).toMatch(/\/api\/qr\.svg\?url=/);
  expect(decodeURIComponent(src.split('url=')[1]).endsWith('/order.html')).toBe(true);
});

test.skip('row 37: scanning with a real phone camera (manual: needs a physical phone on the same Wi-Fi)', async () => {});

test('row 38: the print layout hides everything except the QR sheet', async () => {
  await page.goto(`${server.baseUrl}/qr.html`);
  await expect(page.locator('#qrBox img')).toBeVisible();
  // Playwright can emulate print media for real, so this checks computed styles.
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.topbar')).toBeHidden();
  await expect(page.locator('.qr-controls')).toBeHidden();
  await expect(page.locator('.qr-actions')).toBeHidden();
  await expect(page.locator('#printSheet')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
});
