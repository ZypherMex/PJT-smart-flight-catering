// Covers docs/TEST_PLAN.md "Reports & Export" (rows 30-33).
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('./support/testServer');
const { newPage, closePage, crewLogin, enterSeat } = require('./support/helpers');
const db = require('./support/db');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let page;

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-reports-export', port: ports.reportsExport });
  page = await newPage(browser, 'desktop');

  // One real order gives the report something non-zero to show.
  await page.goto(`${server.baseUrl}/order.html`);
  await enterSeat(page, db.firstSeat(server.dbPath, 'Business'));
  await page.locator('.op-meal:not(.is-blocked)').first().click();
  await page.click('#placeOrderBtn');
  await expect(page.locator('#statusCard')).toBeVisible();

  await crewLogin(page, server.baseUrl);
});

test.afterAll(async () => {
  await closePage(page);
  await server.stop();
});

test('row 30: the Reports tab loads KPIs and at least one chart', async () => {
  await page.goto(`${server.baseUrl}/admin.html#reports`);
  await expect(page.locator('.rp-hero-value').first()).toHaveText('1');
  expect(await page.locator('.rp-card').count()).toBeGreaterThanOrEqual(5);
});

test('row 31: the cabin filter rescopes the report', async () => {
  await page.selectOption('#rpClass', 'Economy');
  await expect(page.locator('.rp-hero-value').first()).toHaveText('0');
  await page.selectOption('#rpClass', '');
  await expect(page.locator('.rp-hero-value').first()).toHaveText('1');
});

async function download(apiPath) {
  return page.evaluate(
    async ({ url, token }) => {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const bytes = new Uint8Array(await res.arrayBuffer());
      return { status: res.status, header: String.fromCharCode(...bytes.slice(0, 5)), size: bytes.length };
    },
    { url: `${server.baseUrl}${apiPath}`, token: await page.evaluate(() => localStorage.getItem('crewToken')) }
  );
}

test('row 32: the Excel export downloads a readable workbook', async () => {
  const file = await download('/api/admin/export/orders.xlsx');
  expect(file.status).toBe(200);
  expect(file.header.slice(0, 2), 'an .xlsx file is a zip archive and must start with "PK"').toBe('PK');
});

test('row 33: the PDF export downloads a readable PDF', async () => {
  const file = await download('/api/admin/export/orders.pdf');
  expect(file.status).toBe(200);
  expect(file.header).toBe('%PDF-');
});
