// Covers docs/TEST_PLAN.md "AI Suggestions" (rows 34-35).
// Row 34 mocks the AI network call (Playwright's route interception, so the
// result is deterministic whether or not this machine has a key). Row 35 runs
// against a second server with the AI settings genuinely blanked out.
const { test, expect } = require('@playwright/test');
const { startTestServer } = require('./support/testServer');
const { newPage, closePage, enterSeat } = require('./support/helpers');
const db = require('./support/db');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let serverNoAi;
let page;

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-ai-suggestions', port: ports.aiSuggestions });
  serverNoAi = await startTestServer({
    name: 'pw-ai-suggestions-off',
    port: ports.aiSuggestionsOff,
    env: { ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' },
  });
  page = await newPage(browser, 'phone');
});

test.afterAll(async () => {
  await closePage(page);
  await server.stop();
  await serverNoAi.stop();
});

test('row 34: "Suggest meals for me" shows suggestions drawn from the real menu', async () => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  await page.goto(`${server.baseUrl}/order.html`);
  await enterSeat(page, seat);
  await expect(page.locator('.op-meal').first()).toBeVisible();

  const features = await page.evaluate(() => fetch('/api/features').then((r) => r.json()));
  test.skip(!features.aiSuggestions, 'this machine has no AI key configured; row 35 covers that path');

  const snack = await page.evaluate(
    async ({ seat }) => {
      const menu = await fetch(`/api/portal/menu?seat=${seat}&haul=shortHaul`).then((r) => r.json());
      return menu.categories.find((c) => c.category === 'snack').items.find((i) => !i.soldOut);
    },
    { seat }
  );

  await page.route('**/api/meal/recommend', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        recommendedMeals: [{ mealId: snack.id, mealName: snack.name, score: 91, reason: 'Light and easy to digest.' }],
        summary: 'One good option for you.',
        confidence: 85,
      }),
    })
  );

  await page.click('#aiBtn');
  await expect(page.locator('#aiResult')).toContainText('One good option for you');
  await expect(page.locator('#aiResult')).toContainText('91% match');
  await expect(page.locator('#aiResult')).toContainText(snack.name);
});

test('row 35: without an AI key the order page shows a plain note instead of a button', async () => {
  const seat = db.firstSeat(serverNoAi.dbPath, 'Economy');
  await page.goto(`${serverNoAi.baseUrl}/order.html`); // a different origin: nothing remembered
  await enterSeat(page, seat);
  await expect(page.locator('.op-meal').first()).toBeVisible();

  await expect(page.locator('#aiResult')).toContainText(/not available on this flight/i);
  await expect(page.locator('#aiBtn:not([hidden])')).toHaveCount(0);
});
