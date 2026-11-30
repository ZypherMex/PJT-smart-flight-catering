// Covers docs/TEST_PLAN.md "AI Suggestions" (rows 34-35).
// Row 34 runs against a server with whatever AI settings this machine already
// has (real key or none — see API/services/aiConfig.js); the actual AI *call*
// is mocked at the network layer so the result is deterministic either way.
// Row 35 runs against a second server with the AI env vars genuinely blanked
// out, so it exercises the real server-side "no key" code path — not a
// client-side illusion. (A page refresh gets a brand-new JS context, so
// monkey-patching window.fetch and then refreshing can never survive the
// refresh; a separate server is the only faithful way to test this.)
// The real end-to-end AI call through a live gateway is verified separately
// and recorded in docs/HANDOVER.md, not re-proven on every run.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./support/testServer');
const { buildDriver } = require('./support/driver');
const { click, type, textOf, visible, waitText, By } = require('./support/elements');
const db = require('./support/db');
const ports = require('./support/ports');

let server;
let serverNoAi;
let driver;

before(async () => {
  server = await startTestServer({ name: 'ai-suggestions', port: ports.aiSuggestions });
  serverNoAi = await startTestServer({
    name: 'ai-suggestions-off',
    port: ports.aiSuggestionsOff,
    env: { ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' },
  });
  driver = await buildDriver('phone');
});

after(async () => {
  await driver.quit();
  await server.stop();
  await serverNoAi.stop();
});

// Row 34: with a key configured, suggestions are offered and are dishes the
// passenger could actually order. Skipped outright if this machine's own AI
// settings report OFF — that scenario is exactly what row 35 covers instead.
test('row 34: "Suggest meals for me" shows suggestions drawn from the real menu', async (t) => {
  const seat = db.firstSeat(server.dbPath, 'Business');
  await driver.get(`${server.baseUrl}/order.html`);
  await type(driver, '#seatInput', seat);
  await click(driver, '#seatContinue');
  await driver.wait(async () => (await driver.findElements(By.css('.op-meal'))).length > 0, 8000);

  if (!(await driver.findElements(By.css('#aiBtn:not([hidden])'))).length) {
    t.skip('this machine has no AI key configured — see row 35 for that path');
    return;
  }

  const snack = await driver.executeAsyncScript(
    (url, seatId, done) => {
      fetch(`${url}/api/portal/menu?seat=${seatId}&haul=shortHaul`)
        .then((r) => r.json())
        .then((menu) => done(menu.categories.find((c) => c.category === 'snack').items.find((i) => !i.soldOut)));
    },
    server.baseUrl,
    seat
  );

  // Intercept the AI call so this test doesn't depend on a real key or network access.
  await driver.executeScript(
    (mealId, mealName) => {
      const real = window.fetch;
      window.fetch = (url, opts) => {
        if (String(url).includes('/api/meal/recommend')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                recommendedMeals: [{ mealId, mealName, score: 91, reason: 'Light and easy to digest.' }],
                summary: 'One good option for you.',
                confidence: 85,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            )
          );
        }
        return real(url, opts);
      };
    },
    snack.id,
    snack.name
  );

  await click(driver, '#aiBtn');
  await waitText(driver, '#aiResult', /One good option for you/, 6000);
  await waitText(driver, '#aiResult', /91% match/, 6000);
  assert.match(await textOf(driver, '#aiResult'), new RegExp(snack.name));
});

// Row 35: without a key, the order page degrades to a plain note, no broken
// button. Uses serverNoAi, a real server started with the AI env vars blanked
// out — not a client-side simulation.
test('row 35: without an AI key the order page shows a plain note instead of a button', async () => {
  const seat = db.firstSeat(serverNoAi.dbPath, 'Economy');
  await driver.get(`${serverNoAi.baseUrl}/order.html`); // a fresh origin: no stale seat/token to race against
  await type(driver, '#seatInput', seat);
  await click(driver, '#seatContinue');
  await driver.wait(async () => (await driver.findElements(By.css('.op-meal'))).length > 0, 8000);

  await waitText(driver, '#aiResult', /not available on this flight/i, 5000);
  const buttons = await driver.findElements(By.css('#aiBtn:not([hidden])'));
  assert.equal(buttons.length, 0, 'the Suggest button must be hidden, not shown-but-broken');
});
