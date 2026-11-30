// Covers docs/TEST_PLAN.md "Entry & Access" (rows 1-5).
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('../shared/testServer');
const { newPage, closePage } = require('./support/helpers');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let page;

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-entry-access', port: ports.entryAccess });
  page = await newPage(browser);
});

test.afterAll(async () => {
  await closePage(page);
  await server.stop();
});

test('row 1: role selector -> Customer opens the ordering portal', async () => {
  await page.goto(`${server.baseUrl}/index.html`);
  await page.click('#customerCard');
  await expect(page).toHaveURL(/order\.html/);
});

test('row 2: role selector -> Cabin Crew with the wrong passkey is refused', async () => {
  await page.goto(`${server.baseUrl}/index.html`);
  await page.click('#crewCard');
  await expect(page.locator('#passkeyModal')).toBeVisible();
  await page.fill('#passkeyInput', '000000');
  await page.click('#passkeySubmit');
  await expect(page.locator('#passkeyError')).toBeVisible();
  await expect(page.locator('#passkeyError')).toContainText(/incorrect/i);
  await expect(page).not.toHaveURL(/fleet\.html/);
});

test('row 3: role selector -> Cabin Crew with the correct passkey reaches the fleet page', async () => {
  await page.goto(`${server.baseUrl}/index.html`);
  await page.click('#crewCard');
  await page.fill('#passkeyInput', '123490');
  await page.click('#passkeySubmit');
  await expect(page).toHaveURL(/fleet\.html/);
});

test('row 4: a signed-in crew session survives a page reload', async () => {
  await page.reload();
  await expect(page).toHaveURL(/fleet\.html/);
});

test('row 5: a crew-only URL opened with no session redirects to the role selector', async ({ browser }) => {
  const fresh = await newPage(browser); // its own profile: no crew token
  try {
    await fresh.goto(`${server.baseUrl}/crew.html`);
    await expect(fresh).toHaveURL(/index\.html/);
  } finally {
    await closePage(fresh);
  }
});
