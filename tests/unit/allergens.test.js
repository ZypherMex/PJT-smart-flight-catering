// Unit tests: dish allergen and health tags (API/data). No database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { inferItemTags, ALLERGEN_TAGS, BUILTIN_CONDITIONS } = require('../../API/data/healthConditions');
const { DISH_ALLERGENS } = require('../../API/data/dishAllergens');
const { EMIRATES_MENU } = require('../../API/data/emiratesMenu');

const tagsOf = (name, description = '', icon) => inferItemTags({ name, description, icon });

test('stir-fried vegetable noodles contain gluten, soy and sesame (reported bug)', () => {
  const tags = tagsOf('Stir-fried Vegetable Noodles', 'A light stir-fry of fresh vegetables and noodles');
  for (const tag of ['gluten', 'soy', 'sesame']) assert.ok(tags.includes(tag), `missing ${tag}`);
});

test('prawns and lobster are tagged as fish (shellfish tag was reverted)', () => {
  assert.ok(tagsOf('Cumin Prawns').includes('fish'));
  assert.ok(tagsOf('Poached Lobster Tail').includes('fish'));
  assert.ok(!tagsOf('Cumin Prawns').includes('shellfish'));
  assert.ok(!BUILTIN_CONDITIONS.some((c) => c.id === 'shellfish_allergy'));
});

test('masala dosa is no longer wrongly listed with dairy, eggs and gluten', () => {
  const tags = tagsOf('Masala Dosa', 'Served with steamed rice cakes, sambar and assorted coconut chutney');
  for (const tag of ['dairy', 'egg', 'gluten']) assert.ok(!tags.includes(tag), `unexpected ${tag}`);
});

test('wine and champagne are only ever tagged as alcohol', () => {
  assert.deepEqual(tagsOf('Dom Pérignon 2008', 'hint of toast and almond', 'champagne'), ['alcohol']);
});

test('keyword fallback still covers dishes that are not on the curated list', () => {
  assert.ok(tagsOf('Almond Cake', 'with whipped cream').includes('tree_nut'));
  assert.ok(tagsOf('Peanut Brittle').includes('peanut'));
});

test('curated allergens only use known allergen tags', () => {
  for (const [name, tags] of DISH_ALLERGENS) {
    for (const tag of tags) assert.ok(ALLERGEN_TAGS.includes(tag), `${name}: unknown tag ${tag}`);
  }
});

test('every food and soft-drink dish on the Emirates menu has a hand-checked allergen entry', () => {
  const missing = new Set();
  for (const cabins of Object.values(EMIRATES_MENU)) {
    for (const sections of Object.values(cabins)) {
      for (const section of sections) {
        for (const item of section.items) {
          if (item.icon === 'champagne' || item.icon === 'wine') continue;
          if (!DISH_ALLERGENS.has(item.name.toLowerCase())) missing.add(item.name);
        }
      }
    }
  }
  assert.deepEqual([...missing], []);
});

test('vegetarian and halal conditions forbid the right tags', () => {
  const byId = Object.fromEntries(BUILTIN_CONDITIONS.map((c) => [c.id, c]));
  assert.deepEqual(byId.vegetarian_vegan.forbids, ['meat', 'fish', 'egg']);
  assert.deepEqual(byId.halal.forbids, ['pork', 'alcohol']);
  assert.deepEqual(byId.wine.forbids, []);
});
