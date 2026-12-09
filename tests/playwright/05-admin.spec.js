// Covers docs/TEST_PLAN.md "Admin" (rows 25-29).
const { test, expect } = require('@playwright/test');
const path = require('path');
const { startTestServer } = require('../shared/testServer');
const { newPage, closePage, crewLogin, adminRequest, placeOrder } = require('./support/helpers');
const db = require('../shared/db');
const ports = require('./support/ports');

test.describe.configure({ mode: 'serial' });

let server;
let page;

test.beforeAll(async ({ browser }) => {
  server = await startTestServer({ name: 'pw-admin', port: ports.admin });
  page = await newPage(browser, 'desktop');
  await crewLogin(page, server.baseUrl);
  await page.goto(`${server.baseUrl}/admin.html`);
  await expect(page.locator('.ad-meal').first()).toBeVisible();
});

test.afterAll(async () => {
  // Uploaded photos land in the real WEB/images/menu/ folder whichever database
  // is used, so the meal this file creates is deleted through the real endpoint
  // (which also removes its photo files) rather than left behind.
  const list = await adminRequest(page, server.baseUrl, 'GET', '/api/admin/meals');
  const mine = list.body.meals.find((m) => m.name.startsWith('Automated Test Pie'));
  if (mine) await adminRequest(page, server.baseUrl, 'DELETE', `/api/admin/meals/${mine.id}`);
  await closePage(page);
  await server.stop();
});

test('row 25: a new meal can be added with a photo', async () => {
  await page.click('#addMealBtn');
  await expect(page.locator('#mealForm')).toBeVisible();
  await page.fill('input[name="name"]', 'Automated Test Pie');
  await page.selectOption('select[name="classType"]', { label: 'Economy' });
  await page.selectOption('select[name="haulLength"]', { label: 'Long haul' });
  await page.selectOption('select[name="category"]', { label: 'Dinner' });
  await page.setInputFiles('#photoInput', path.join(__dirname, '..', 'fixtures', 'sample-dish.png'));
  await expect(page.locator('#photoPreview img')).toBeVisible();

  await page.click('#saveMealBtn');
  await expect(page.locator('#mealForm')).toHaveCount(0);

  await page.fill('#mealSearch', 'Automated Test Pie');
  await expect(page.locator('.ad-meal')).toHaveCount(1);
  await expect(page.locator('.ad-meal img')).toBeVisible();
  await page.fill('#mealSearch', '');
});

// The meal's text fields still save (they were valid); only the photo upload
// fails, and the app reports that as a toast after the form closes.
test('row 26: uploading a non-image file as a photo is reported, not silently accepted', async () => {
  await page.fill('#mealSearch', 'Automated Test Pie');
  await expect(page.locator('.ad-meal')).toHaveCount(1);
  await page.click('[data-action="edit"]');
  await expect(page.locator('#mealForm')).toBeVisible();

  await page.setInputFiles('#photoInput', path.join(__dirname, '..', 'fixtures', 'not-an-image.txt'));
  await page.click('#saveMealBtn');
  await expect(page.locator('#mealForm')).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText(/not a valid image|JPG, PNG|photo was not uploaded/i);
  await page.fill('#mealSearch', '');
});

test('row 27: a meal can be marked unavailable and given a stock limit', async () => {
  await page.fill('#mealSearch', 'Automated Test Pie');
  await expect(page.locator('.ad-meal')).toHaveCount(1);
  const id = await page.locator('.ad-meal').getAttribute('data-id');

  await page.click('.ad-meal .ad-switch');
  // Scoped to .ad-meal: the admin Flight tab added its own, unrelated
  // .ad-switch (the menu lock toggle) elsewhere on this same page.
  await expect(page.locator('.ad-meal .ad-switch em').first()).toContainText(/Unavailable/);

  await page.fill(`#stock-${id}`, '3');
  await page.press(`#stock-${id}`, 'Tab'); // blur to save

  await expect
    .poll(async () => {
      const list = await adminRequest(page, server.baseUrl, 'GET', '/api/admin/meals');
      const meal = list.body.meals.find((m) => m.id === Number(id));
      return { isAvailable: meal.isAvailable, stockQty: meal.stockQty };
    })
    .toEqual({ isAvailable: false, stockQty: 3 });

  await page.click('.ad-meal .ad-switch'); // restore available for the next test
  await page.fill('#mealSearch', '');
});

test('row 28: deleting a meal that is on an active order is blocked', async () => {
  db.setFlightHaul(server.dbPath, 'longHaul'); // the test meal was added to the long-haul menu
  const seat = db.firstSeat(server.dbPath, 'Economy');
  await page.fill('#mealSearch', 'Automated Test Pie');
  await expect(page.locator('.ad-meal')).toHaveCount(1);
  const id = await page.locator('.ad-meal').getAttribute('data-id');

  await page.evaluate(
    async ({ url, seatId, itemId }) => {
      await fetch(`${url}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seatId, haulLength: 'longHaul', conditions: [], selections: { dinner: Number(itemId) } }),
      });
    },
    { url: server.baseUrl, seatId: seat, itemId: id }
  );

  await page.click('[data-action="edit"]');
  await page.click('#deleteMealBtn'); // the confirm() dialog is accepted by newPage()
  await expect(page.locator('#formError')).toContainText(/unavailable/i);
  await page.click('[data-close]');
  db.resetOrders(server.dbPath);
  await page.fill('#mealSearch', '');
});

test('row 29: a custom health condition and tag can be added', async () => {
  await page.click('.ad-tab[data-tab="rules"]');
  await expect(page.locator('.ad-cond').first()).toBeVisible();

  await page.fill('#tagLabel', 'Shellfish');
  await page.selectOption('#tagKind', { label: 'Ingredient' });
  await page.click('#tagForm button[type="submit"]');
  await expect(page.locator('.ad-tagchip', { hasText: 'Shellfish' })).toBeVisible();

  await page.click('#addConditionBtn');
  await expect(page.locator('#conditionForm')).toBeVisible();
  await page.fill('input[name="label"]', 'Shellfish allergy');
  await page.click('#saveConditionBtn');
  await expect(page.locator('#conditionForm')).toHaveCount(0);
  await expect(page.locator('#conditionList')).toContainText(/Shellfish allergy/);
});
