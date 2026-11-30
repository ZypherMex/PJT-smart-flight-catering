// Shared helpers. Playwright already waits for elements and retries on stale
// DOM, so most of the Selenium helper layer is not needed here.
const VIEWPORTS = {
  desktop: { width: 1280, height: 900 },
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1100 },
};

// A fresh, isolated browser profile (its own localStorage) at a given size.
async function newPage(browser, viewport = 'desktop') {
  const context = await browser.newContext({ viewport: VIEWPORTS[viewport] });
  const page = await context.newPage();
  // A native confirm()/alert() would otherwise block the page: accept it.
  page.on('dialog', (dialog) => dialog.accept());
  return page;
}

async function closePage(page) {
  if (page) await page.context().close();
}

// Sign in as crew through the real landing page.
async function crewLogin(page, baseUrl) {
  await page.goto(`${baseUrl}/index.html`);
  await page.click('#crewCard');
  await page.fill('#passkeyInput', '123490');
  await page.click('#passkeySubmit');
  await page.waitForURL(/fleet\.html/);
}

// The order page restores a remembered seat the instant it loads. Clear storage
// on a different page first, then open the real URL, so nothing is restored.
async function freshVisit(page, url) {
  await page.goto(`${new URL(url).origin}/index.html`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(url);
}

async function enterSeat(page, seat) {
  await page.fill('#seatInput', seat);
  await page.click('#seatContinue');
}

// Calls the real admin endpoint (so the server's live-update broadcast fires).
async function adminRequest(page, baseUrl, method, apiPath, body) {
  return page.evaluate(
    async ({ baseUrl, method, apiPath, body }) => {
      const login = await fetch(`${baseUrl}/api/crew/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passkey: '123490' }),
      }).then((r) => r.json());
      const res = await fetch(`${baseUrl}${apiPath}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch (e) { json = null; }
      return { status: res.status, body: json };
    },
    { baseUrl, method, apiPath, body }
  );
}

// Places an order the way a second device would: first orderable dish found.
function placeOrder(page, baseUrl, seatId, haul = 'longHaul', conditions = []) {
  return page.evaluate(
    async ({ baseUrl, seatId, haul, conditions }) => {
      const menu = await fetch(`${baseUrl}/api/portal/menu?seat=${seatId}&haul=${haul}&conditions=${conditions.join(',')}`).then((r) => r.json());
      const item = menu.categories.flatMap((c) => c.items).find((i) => !i.soldOut && !i.conflicts.length);
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seatId, haulLength: haul, conditions, selections: { [item.category]: item.id } }),
      });
      return res.json();
    },
    { baseUrl, seatId, haul, conditions }
  );
}

module.exports = { VIEWPORTS, newPage, closePage, crewLogin, freshVisit, enterSeat, adminRequest, placeOrder };
