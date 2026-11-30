# End-to-end tests (Selenium)

Automated version of `docs/TEST_PLAN.md`. Each file drives a real Chrome browser
through one section of that plan, same row numbers, against a real copy of the
server running on its own port and its own throwaway database — never the real
one in `DATABASE/`.

## Run it

```
npm run test:selenium
```

Or a single file while working on it:

```
node --test tests/selenium/02-passenger-ordering.test.js
```

### Prerequisites

- **Google Chrome installed.** The suite uses Selenium's built-in Selenium
  Manager to find it and download a matching chromedriver automatically — there
  is nothing to install or configure for this, but the very first run needs
  internet access to fetch that driver (cached after that).
- Everything else (`selenium-webdriver`, the test runner) comes from `npm install`.

### Watching it run

By default Chrome runs headless (no visible window), which is faster and what
CI would use. To watch it while debugging a test:

```
HEADLESS=false node --test tests/selenium/02-passenger-ordering.test.js
```

## Layout

| File | `docs/TEST_PLAN.md` rows |
|---|---|
| `01-entry-access.test.js` | 1-5 |
| `02-passenger-ordering.test.js` | 6-15 |
| `03-health-safety.test.js` | 16-17 |
| `04-crew-dashboard.test.js` | 18-24 |
| `05-admin.test.js` | 25-29 |
| `06-reports-export.test.js` | 30-33 |
| `07-ai-suggestions.test.js` | 34-35 |
| `08-qr-network.test.js` | 36-38 |
| `09-platform.test.js` | 39-40 |

Row 37 (scanning the QR code with a real phone camera) is marked `skip` — it
needs a physical phone on the same Wi-Fi and can't be automated. See the
real-phone checklist in the project's `README.md`.

`support/` holds the shared plumbing every file uses:

| File | What it does |
|---|---|
| `testServer.js` | Starts/stops a real server as a child process, on its own port and its own `.tmp/<name>.sqlite` file |
| `ports.js` | One fixed port per test file, so nothing collides |
| `driver.js` | Builds the Chrome WebDriver (desktop/phone/tablet viewports) |
| `db.js` | Tiny direct-SQLite helpers for seeding/resetting a test's database |
| `elements.js` | Click/type/wait helpers used by every test file (see notes below) |

`fixtures/` holds a small real photo and a non-image file, used by the admin
upload tests.

## Things that bit us building this, worth knowing before you add more tests

- **A native `window.confirm()`/`alert()` blocks every further WebDriver
  command** until it's handled. After an action that triggers one (e.g.
  deleting a meal), do:
  ```js
  await driver.wait(until.alertIsPresent(), 3000);
  await driver.switchTo().alert().accept(); // or .dismiss()
  ```
- **`localStorage.clear()` right after `driver.get(url)` can lose a race.** The
  order page starts restoring a remembered seat the instant it loads — before
  your next line even runs — and a late write from that restore can land after
  your clear. Use the `freshVisit(driver, url)` helper from `elements.js`
  instead: it lands on a different page first (where nothing auto-restores),
  clears there, then navigates to the real URL.
- **A monkey-patched `window.fetch` does not survive a page refresh or
  navigation.** Each load gets a brand-new JS context. If a test needs the
  server to genuinely behave as if a setting were different (see
  `07-ai-suggestions.test.js`'s "no AI key" test), start a second server with
  that setting actually changed, rather than trying to fake it client-side.
- **`waitText(driver, selector, pattern)` only ever checks the *first* matching
  element.** That's correct for a single container (`#aiResult`, `.rp-hero-value`)
  and wrong for a repeated list item (one chip among many tags, one row among
  many orders). Use `waitAnyText` for the latter.
- **`StaleElementReferenceError`** shows up on any page that re-renders live
  (sockets, admin edits) when an element is found, then replaced, before its
  text is read. `waitText`/`waitAnyText`/`waitCount` already retry on this —
  don't re-wrap it elsewhere, just reuse those helpers.
- **A relative `fetch('/api/...')` run via `executeAsyncScript` needs a loaded
  page of the right origin first.** The browser starts on `about:blank`, where
  a relative URL has nothing to resolve against. Navigate to any page on the
  server first if a test's first move is an API call rather than a UI action.
- **Elements near a sticky header/footer can report "click intercepted".** The
  shared `click()` helper already scrolls to center and falls back to a direct
  DOM click if something fixed-position is still covering it — no need to work
  around this per-test.

## What this suite does not cover

- Load/performance testing — a one-off script already covered a 300-passenger
  simultaneous-order scenario; see `docs/HANDOVER.md` §13. Worth a `tests/load/`
  directory of its own if that needs to be repeatable.
- The live AI gateway call itself is mocked here for determinism; a real
  end-to-end call was verified separately (`docs/HANDOVER.md` §11) and isn't
  re-run automatically.
- Browsers other than Chrome, and real phones over real Wi-Fi.
