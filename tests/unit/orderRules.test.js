// Unit tests: the cabin ordering limits (API/models/orderRules.js). Pure logic, no database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkOrderRules, getRules } = require('../../API/models/orderRules');

const dish = (course, n = 1) => Array.from({ length: n }, () => ({ course }));
const ok = (cls, haul, dishes) => assert.deepEqual(checkOrderRules(cls, haul, dishes), []);
const refused = (cls, haul, dishes) => assert.ok(checkOrderRules(cls, haul, dishes).length > 0);

test('First Class may order 5 main meals but not 6', () => {
  ok('First', 'longHaul', dish('main', 5));
  refused('First', 'longHaul', dish('main', 6));
});

test('First Class: every food item counts toward the 5, drinks do not', () => {
  ok('First', 'shortHaul', [...dish('main', 2), ...dish('appetiser', 1), ...dish('snack', 1), ...dish('bread', 1), ...dish('drink', 6)]);
  for (const course of ['appetiser', 'snack', 'side', 'bread', 'dessert']) {
    refused('First', 'shortHaul', [...dish('main', 5), ...dish(course, 1)]);
  }
});

test('Business: 1 meal on short haul, 2 on medium and long haul', () => {
  ok('Business', 'shortHaul', dish('main', 1));
  refused('Business', 'shortHaul', dish('main', 2));
  ok('Business', 'mediumHaul', dish('main', 2));
  ok('Business', 'longHaul', dish('main', 2));
  refused('Business', 'longHaul', dish('main', 3));
});

test('Business: two appetisers count as one meal', () => {
  ok('Business', 'shortHaul', dish('appetiser', 2));
  refused('Business', 'shortHaul', [...dish('main', 1), ...dish('appetiser', 2)]);
  ok('Business', 'longHaul', [...dish('main', 1), ...dish('appetiser', 2)]);
  ok('Business', 'shortHaul', dish('appetiser', 1)); // a single appetiser is not yet a meal
});

test('Economy: one main meal, up to two appetisers', () => {
  ok('Economy', 'longHaul', dish('main', 1));
  refused('Economy', 'longHaul', dish('main', 2));
  ok('Economy', 'longHaul', [...dish('main', 1), ...dish('appetiser', 2)]);
  refused('Economy', 'longHaul', dish('appetiser', 3));
});

test('snacks, drinks, sides and bread are never limited', () => {
  ok('Economy', 'shortHaul', [...dish('main', 1), ...dish('snack', 6), ...dish('drink', 6), ...dish('side', 4), ...dish('bread', 3)]);
});

test('sweets are limited by the number of meals ordered', () => {
  ok('Business', 'longHaul', [...dish('main', 2), ...dish('dessert', 2)]);
  refused('Business', 'longHaul', [...dish('main', 1), ...dish('dessert', 2)]);
});

test('a dish with no course counts as a main course', () => {
  refused('Economy', 'shortHaul', [{}, {}]);
});

test('rule text for the order page is produced per cabin', () => {
  assert.equal(getRules('First', 'shortHaul').maxMeals, 5);
  assert.equal(getRules('Business', 'mediumHaul').maxMeals, 2);
  assert.equal(getRules('Economy', 'longHaul').maxMeals, 1);
  assert.equal(getRules('Economy', 'longHaul').appetiserLimit, 2);
});
