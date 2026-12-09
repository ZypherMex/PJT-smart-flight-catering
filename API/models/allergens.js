// "Contains: ..." labels for dishes, built from the allergen tags on each menu item.
const db = require('../db/connection');
const { ALLERGEN_TAGS } = require('../data/healthConditions');

// Map of menu item id -> ['Dairy', 'Gluten', ...] for the given ids.
function allergensForItems(itemIds) {
  const result = new Map();
  if (!itemIds.length) return result;
  const rows = db
    .prepare(
      `SELECT mit.item_id AS itemId, rt.tag, rt.label
       FROM menu_item_tags mit JOIN restriction_tags rt ON rt.tag = mit.tag
       WHERE mit.item_id IN (${itemIds.map(() => '?').join(', ')}) AND mit.tag IN (${ALLERGEN_TAGS.map(() => '?').join(', ')})`
    )
    .all(...itemIds, ...ALLERGEN_TAGS);
  for (const row of rows) {
    if (!result.has(row.itemId)) result.set(row.itemId, []);
    result.get(row.itemId).push(row);
  }
  for (const [id, list] of result) {
    result.set(id, list.sort((a, b) => ALLERGEN_TAGS.indexOf(a.tag) - ALLERGEN_TAGS.indexOf(b.tag)).map((row) => row.label));
  }
  return result;
}

// Union across several stored copies of the same dish.
function allergensForCopies(ids, map) {
  const labels = new Set();
  for (const id of ids) for (const label of map.get(id) || []) labels.add(label);
  return [...labels];
}

module.exports = { allergensForItems, allergensForCopies };
