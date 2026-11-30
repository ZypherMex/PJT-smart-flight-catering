# Test cases 2: Playwright suite

The same 40 test cases as `docs/TEST_PLAN.md` and the Selenium suite in `tests/selenium/`, written with [Playwright](https://playwright.dev). One spec file per section, same row numbers. Each file starts its own copy of the server on its own port (42xx) with its own throwaway database, so it never touches the real `DATABASE/` and can run next to the Selenium suite.

## Run it

```
npm run test:playwright
```

One file, or one test by name:

```
npx playwright test -c tests/playwright 05-admin
npx playwright test -c tests/playwright -g "row 22"
```

Watch the browser: `HEADLESS=false npm run test:playwright`.

Needs Google Chrome installed (it uses that Chrome, so there is no browser download). To use Playwright's own Chromium instead: `npx playwright install chromium`, then `PW_BROWSER=chromium npm run test:playwright`.

Last run: 37 passed, 1 skipped (row 37, a real phone scanning the QR code), 0 failed, about 23 seconds.

## Layout

| File | Test plan rows |
|---|---|
| `01-entry-access.spec.js` | 1-5 |
| `02-passenger-ordering.spec.js` | 6-15 |
| `03-health-safety.spec.js` | 16-17 |
| `04-crew-dashboard.spec.js` | 18-24 |
| `05-admin.spec.js` | 25-29 |
| `06-reports-export.spec.js` | 30-33 |
| `07-ai-suggestions.spec.js` | 34-35 |
| `08-qr-network.spec.js` | 36-38 |
| `09-platform.spec.js` | 39-40 |

`support/` has `testServer.js` (starts and stops the server), `db.js` (direct SQLite helpers), `ports.js` and `helpers.js`. `fixtures/` has the two upload files. `playwright.config.js` sets Chrome, 3 files at a time, and screenshots on failure (saved in `.results/`, git-ignored).

## How it differs from the Selenium suite

| | Selenium (`tests/selenium`) | Playwright (here) |
|---|---|---|
| Waiting | Hand-written wait helpers | Automatic; `expect(...)` retries until it passes |
| Stale elements | Helpers retry | Not an issue (locators re-find the element) |
| `confirm()` dialogs | `switchTo().alert().accept()` per test | One handler in `newPage()` accepts them |
| AI row 34 mock | Monkey-patched `window.fetch` | `page.route()` intercepts the network call |
| Print layout row 38 | Reads the CSS rule | Emulates print media and checks what is hidden |
| Test runner | Node's `node:test` | `@playwright/test` |

## Notes for adding tests

- Tests inside a file share state and run in order (`describe.configure({ mode: 'serial' })`); files run side by side.
- Before a test places an order on the crew board, wait for `#liveIndicator` to read "Live". Events are only pushed while connected, and an order placed just after a reload can otherwise be missed.
- Use `freshVisit()` on the order page when a test needs no remembered seat: it clears storage on another page first, because the order page restores a seat the moment it loads.
- The admin file deletes the meal it creates in `afterAll` through the real endpoint, so no stray photos are left in `WEB/images/menu/`.
