// Covers docs/TEST_PLAN.md "Platform" (rows 39-40).
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('../shared/testServer');
const { newPage, closePage } = require('./support/helpers');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;

test.beforeAll(async () => {
  server = await startTestServer({ name: 'pw-platform', port: ports.platform });
});

test.afterAll(async () => {
  await server.stop();
});

const theme = (page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'));

test('row 39: dark mode persists across a reload and across pages', async ({ browser }) => {
  const page = await newPage(browser, 'desktop');
  try {
    await page.goto(`${server.baseUrl}/index.html`);
    await expect(page.locator('#themeToggle')).toBeVisible();
    const initial = await theme(page);

    await page.click('#themeToggle');
    const toggled = await theme(page);
    expect(toggled).not.toBe(initial);

    await page.reload();
    await expect.poll(() => theme(page)).toBe(toggled);

    await page.goto(`${server.baseUrl}/order.html`);
    expect(await theme(page), 'the theme choice should follow the visitor to another page').toBe(toggled);
  } finally {
    await closePage(page);
  }
});

test('row 40: the order page has no horizontal scrolling at a narrow phone width', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 340, height: 740 } });
  const page = await context.newPage();
  try {
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    await page.goto(`${server.baseUrl}/order.html`);
    await expect(page.locator('#seatInput')).toBeVisible();
    expect(await fits(), 'the page should not scroll horizontally at 340px wide').toBe(true);

    await page.fill('#seatInput', 'bogus-seat-value-long-enough-to-wrap');
    expect(await fits(), 'typing a long value must not push the page wider than the viewport').toBe(true);
  } finally {
    await context.close();
  }
});
