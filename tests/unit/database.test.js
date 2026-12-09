// Unit tests: models against a throw-away database built like a real start-up.
const { dbPath } = require('./support/seededDb');
const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../../API/db/connection');
const { getConflicts } = require('../../API/models/compatibilityModel');
const { checkConditionChoice } = require('../../API/models/healthConditionModel');
const { listDishes } = require('../../API/models/menuDishes');
const { getPortalMenu, claimSeat, releaseClaim, ownsSeat, placeOrUpdateOrder, resetAllSeats, setStatus, getOrderBySeat } = require('../../API/models/orderModel');
const { getMenu } = require('../../API/models/menuModel');
const { getSeat } = require('../../API/models/seatModel');
const { MAX_CONDITIONS } = require('../../API/config');
const { dishSlug } = require('../../API/db/migrate');

const itemId = (name) => db.prepare('SELECT id FROM menu_items WHERE name = ? LIMIT 1').get(name).id;
const seatOf = (classType) => db.prepare('SELECT seat_id FROM seats WHERE class_type = ? ORDER BY row_number, seat_letter LIMIT 1').get(classType).seat_id;
const orderBody = (seat, token, picks) => ({
  seatId: seat, passengerName: null, haulLength: 'longHaul', conditionIds: [], selections: picks, token,
});

test('the test database starts empty of orders', () => {
  assert.ok(dbPath.endsWith('unit.sqlite'));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM orders').get().n, 0);
});

test('seat map: row 43 has seats C to G only', () => {
  for (const letter of ['C', 'D', 'E', 'F', 'G']) assert.ok(getSeat(`43${letter}`), `43${letter} missing`);
  for (const letter of ['A', 'B']) assert.equal(getSeat(`43${letter}`), undefined);
});

test('health limit: at most 3 conditions, wine does not count, wine and halal clash', () => {
  assert.equal(MAX_CONDITIONS, 3);
  checkConditionChoice(['peanut_allergy', 'milk_allergy', 'diabetes']);
  assert.throws(() => checkConditionChoice(['peanut_allergy', 'milk_allergy', 'diabetes', 'halal']), /at most 3/);
  checkConditionChoice(['peanut_allergy', 'milk_allergy', 'diabetes', 'wine']);
  assert.throws(() => checkConditionChoice(['wine', 'halal']), /cannot be selected together/);
});

test('chicken kebab is refused for high blood pressure (reported bug)', () => {
  const conflicts = getConflicts(itemId('Chicken Kebab'), ['high_blood_pressure']);
  assert.ok(conflicts.some((c) => c.tag === 'high_sodium'));
});

test('alcohol is blocked unless the passenger chooses Wine', () => {
  const champagne = db.prepare("SELECT id FROM menu_items WHERE icon = 'champagne' LIMIT 1").get().id;
  assert.ok(getConflicts(champagne, []).some((c) => c.tag === 'alcohol'));
  assert.equal(getConflicts(champagne, ['wine']).length, 0);
});

test('a peanut allergy blocks a dish containing peanuts or tree nuts', () => {
  const chocolatePecan = itemId('Chocolate Pecan Cake');
  assert.ok(getConflicts(chocolatePecan, ['peanut_allergy']).length > 0);
});

test('First and Business share one menu; Economy has its own', () => {
  const names = (cls) => new Set(listDishes(cls, 'longHaul').map((d) => d.name));
  assert.deepEqual([...names('First')].sort(), [...names('Business')].sort());
  const economyOnly = [...names('Economy')].filter((n) => !names('First').has(n));
  assert.ok(economyOnly.length > 0);
});

test('Economy passengers are not shown First or Business dishes', () => {
  const menu = getPortalMenu(seatOf('Economy'), 'longHaul');
  const items = menu.categories.flatMap((c) => c.items);
  assert.ok(items.length > 0);
  assert.ok(items.every((i) => !i.premiumOnly));
  const economyNames = new Set(listDishes('Economy', 'longHaul').map((d) => d.name));
  assert.ok(items.every((i) => economyNames.has(i.name)));
});

test('every dish in the portal menu lists its allergens as an array', () => {
  const menu = getPortalMenu(seatOf('First'), 'longHaul');
  const items = menu.categories.flatMap((c) => c.items);
  assert.ok(items.every((i) => Array.isArray(i.allergens)));
  const noodles = db.prepare("SELECT id FROM menu_items WHERE name = 'Stir-fried Vegetable Noodles' LIMIT 1").get();
  const labels = db.prepare("SELECT rt.label FROM menu_item_tags mit JOIN restriction_tags rt ON rt.tag = mit.tag WHERE mit.item_id = ?").all(noodles.id).map((r) => r.label);
  assert.ok(labels.includes('Soy'));
});

test('the public menu page data carries each dish\'s course so sweets are separated from mains', () => {
  const sections = getMenu('First', 'longHaul');
  const courses = new Set(sections.flatMap((s) => s.items.map((i) => i.course)));
  assert.ok(courses.has('main') && courses.has('dessert'));
  const dinner = sections.find((s) => s.sectionName === 'Dinner');
  assert.ok(dinner.items.some((i) => i.course === 'cheese' || i.course === 'dessert'));
});

test('dish photos are matched by the dish name slug', () => {
  assert.equal(dishSlug('Crêpes with Custard'), 'crepes-with-custard');
  assert.equal(dishSlug('Beetroot, Apple, Celery and Ginger Drink'), 'beetroot-apple-celery-and-ginger-drink');
});

test('one device per seat: claim, refuse a second device, release', () => {
  const seat = seatOf('Economy');
  const a = claimSeat(seat, undefined, 'Alex');
  assert.ok(a.token);
  assert.equal(claimSeat(seat, a.token).token, a.token); // same device keeps it
  assert.throws(() => claimSeat(seat, 'someone-else'), (err) => err.status === 409 && err.extra.code === 'seat_taken');
  assert.ok(ownsSeat(seat, a.token));
  assert.ok(!ownsSeat(seat, 'someone-else'));
  assert.equal(releaseClaim(seat, 'someone-else'), false);
  assert.equal(releaseClaim(seat, a.token), true);
  assert.ok(claimSeat(seat, undefined).token); // free again
  db.prepare('DELETE FROM seat_claims').run();
});

test('placing an order: only the owner may place or change it, even after completion', () => {
  const seat = seatOf('Economy');
  const owner = claimSeat(seat);
  const main = listDishes('Economy', 'longHaul').find((d) => d.category === 'lunch' && (d.course || 'main') === 'main');
  const picks = { lunch: [main.id] };

  assert.throws(() => placeOrUpdateOrder(orderBody(seat, 'intruder', picks)), (e) => e.status === 403);
  const placed = placeOrUpdateOrder(orderBody(seat, owner.token, picks));
  assert.equal(placed.order.status, 'pending');
  assert.equal(placed.order.items.lunch.length, 1);

  setStatus(placed.order.id, 'completed');
  assert.throws(() => claimSeat(seat, 'intruder'), (e) => e.status === 409);
  assert.throws(() => placeOrUpdateOrder(orderBody(seat, 'intruder', picks)), (e) => e.status === 403);
});

test('cabin limits are enforced by the order model (Economy cannot order two mains)', () => {
  const seat = seatOf('Economy');
  resetAllSeats();
  const owner = claimSeat(seat);
  const mains = listDishes('Economy', 'longHaul').filter((d) => d.category === 'lunch' && (d.course || 'main') === 'main').slice(0, 2);
  assert.throws(
    () => placeOrUpdateOrder(orderBody(seat, owner.token, { lunch: mains.map((d) => d.id) })),
    (e) => e.status === 400 && e.extra.code === 'order_limit'
  );
});

test('Clear All Seats removes orders, claims and saved preferences', () => {
  const seat = seatOf('Business');
  const owner = claimSeat(seat);
  const dishes = listDishes('Business', 'longHaul').filter((d) => d.category === 'lunch' && (d.course || 'main') === 'main');
  placeOrUpdateOrder(orderBody(seat, owner.token, { lunch: [dishes[0].id] }));
  assert.ok(getOrderBySeat(seat));

  const removed = resetAllSeats();
  assert.ok(removed.length >= 1);
  assert.equal(getOrderBySeat(seat), null);
  for (const table of ['orders', 'seat_claims', 'seat_conditions', 'seat_preferences']) {
    assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n, 0, table);
  }
});
