// Small readability wrappers over raw Selenium calls, used by every test file.
const { By, until } = require('selenium-webdriver');

// SLOWMO=<ms> adds a pause after every click/type, purely so a developer can
// actually watch a test happen with HEADLESS=false — unset, this is a no-op,
// so normal (fast, CI-speed) runs are completely unaffected.
const SLOWMO_MS = Number(process.env.SLOWMO) || 0;
async function slowmoPause(driver) {
  if (SLOWMO_MS > 0) await driver.sleep(SLOWMO_MS);
}

function locate(driver, selector, timeoutMs = 8000) {
  return driver.wait(until.elementLocated(By.css(selector)), timeoutMs, `never appeared: ${selector}`);
}

async function visible(driver, selector, timeoutMs = 8000) {
  const el = await locate(driver, selector, timeoutMs);
  await driver.wait(until.elementIsVisible(el), timeoutMs, `never became visible: ${selector}`);
  return el;
}

async function click(driver, selector, timeoutMs = 8000) {
  const el = await visible(driver, selector, timeoutMs);
  // Center the element first — "center" clears both a sticky header and a
  // sticky bottom action bar more reliably than the default "nearest edge".
  await driver.executeScript('arguments[0].scrollIntoView({block: "center", inline: "center"});', el);
  try {
    await el.click();
  } catch (err) {
    if (err.name !== 'ElementClickInterceptedError') throw err;
    // Still covered by a fixed-position element at this scroll position (e.g.
    // the order page's sticky action bar) — dispatch the click directly on the
    // element instead of simulating a pointer click at its screen coordinates.
    await driver.executeScript('arguments[0].click();', el);
  }
  await slowmoPause(driver);
  return el;
}

async function type(driver, selector, text, timeoutMs = 8000) {
  const el = await visible(driver, selector, timeoutMs);
  await el.clear();
  await el.sendKeys(text);
  await slowmoPause(driver);
  return el;
}

async function textOf(driver, selector, timeoutMs = 8000) {
  const el = await locate(driver, selector, timeoutMs);
  return (await el.getText()).trim();
}

async function all(driver, selector) {
  return driver.findElements(By.css(selector));
}

async function count(driver, selector) {
  return (await all(driver, selector)).length;
}

async function isPresent(driver, selector) {
  return (await count(driver, selector)) > 0;
}

// Polls a selector's own text until it matches, instead of asserting once —
// most of this app's state changes (menu reload, live socket push) are async.
// Pages in this app re-render live (sockets, admin edits). "Find an element,
// then read it" is two round trips, and the app can replace that DOM node in
// between — Selenium then reports the first reference as stale. That's not a
// real failure, just a missed poll, so it's swallowed and retried here rather
// than left to fail the whole wait.
function isStale(err) {
  return err && err.name === 'StaleElementReferenceError';
}

async function waitText(driver, selector, pattern, timeoutMs = 8000) {
  return driver.wait(async () => {
    try {
      const found = await all(driver, selector);
      if (!found.length) return false;
      const text = await found[0].getText();
      return pattern instanceof RegExp ? pattern.test(text) : text.includes(pattern);
    } catch (err) {
      if (isStale(err)) return false;
      throw err;
    }
  }, timeoutMs, `text of ${selector} never matched ${pattern}`);
}

// waitText checks only the first match — right for a single container element,
// wrong whenever the selector matches a repeated list item (one chip among many).
async function waitAnyText(driver, selector, pattern, timeoutMs = 8000) {
  return driver.wait(async () => {
    try {
      const found = await all(driver, selector);
      for (const el of found) {
        const text = await el.getText();
        if (pattern instanceof RegExp ? pattern.test(text) : text.includes(pattern)) return true;
      }
      return false;
    } catch (err) {
      if (isStale(err)) return false;
      throw err;
    }
  }, timeoutMs, `no ${selector} ever matched ${pattern}`);
}

async function waitCount(driver, selector, predicate, timeoutMs = 8000) {
  return driver.wait(async () => {
    try {
      return predicate(await count(driver, selector));
    } catch (err) {
      if (isStale(err)) return false;
      throw err;
    }
  }, timeoutMs, `count of ${selector} never satisfied the condition`);
}

async function selectByValue(driver, selector, value, timeoutMs = 8000) {
  const el = await visible(driver, selector, timeoutMs);
  await driver.executeScript(
    (node, v) => {
      node.value = v;
      node.dispatchEvent(new Event('change', { bubbles: true }));
    },
    el,
    value
  );
}

// The order page remembers the last seat/token in localStorage and starts
// restoring it the instant it loads — before a script running after .get()
// resolves gets a chance to clear it, which loses the race and can even write
// the old value straight back. Land on a different page (index.html never
// reads meal.* keys) to clear storage safely, then navigate to the real URL.
async function freshVisit(driver, url) {
  const origin = new URL(url).origin;
  await driver.get(`${origin}/index.html`);
  await driver.executeScript('localStorage.clear();');
  await driver.get(url);
}

module.exports = { By, until, locate, visible, click, type, textOf, all, count, isPresent, waitText, waitAnyText, waitCount, selectByValue, freshVisit, isStale };
