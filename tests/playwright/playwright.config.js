// Playwright version of the end-to-end suite. Same 40 rows as docs/TEST_PLAN.md
// (and the Selenium suite in tests/selenium), one spec file per section.
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: '*.spec.js',
  // Each file starts its own server and its tests share state, so tests inside
  // a file run in order; different files run side by side (capped at 3).
  fullyParallel: false,
  workers: 3,
  timeout: 60000,
  expect: { timeout: 8000 },
  reporter: [['list']],
  use: {
    // Uses the Google Chrome already installed on the machine, so there is no
    // separate browser download. Set PW_BROWSER=chromium to use Playwright's own,
    // or PW_BROWSER_PATH to another Chromium-based browser such as Brave.
    channel: process.env.PW_BROWSER === 'chromium' || process.env.PW_BROWSER_PATH ? undefined : 'chrome',
    headless: process.env.HEADLESS !== 'false',
    // SLOWMO=<ms> adds a pause after every action, purely so a developer can
    // watch a test with HEADLESS=false — unset, this is 0 (no effect).
    launchOptions: { slowMo: Number(process.env.SLOWMO) || 0, executablePath: process.env.PW_BROWSER_PATH || undefined },
    actionTimeout: 8000,
    screenshot: 'only-on-failure',
  },
  outputDir: require('path').join(__dirname, '.results'),
});
