// Which dishes a cabin can order on this flight. First and Business sit together
// and share one menu; Economy has its own. The flight's length picks the menu;
// the admin decides which meals are served, and snacks and drinks are always offered.
const db = require('../db/connection');

const MENU_CLASSES = {
  First: ['First', 'Business'],
  Business: ['First', 'Business'],
  Economy: ['Economy'],
};

// The same dish is stored once per cabin and flight length it came from, so the
// copies are folded into one. The copy shown is the most restrictive one (switched
// off, then stock-limited), so a change staff make to any copy takes effect.
function listDishes(classType, haulLength) {
  const classes = MENU_CLASSES[classType];
  const rows = db
    .prepare(
      `SELECT mi.id, mi.name, mi.description, mi.dietary_tag AS dietaryTag, mi.image_url AS imageUrl,
              mi.category, mi.course, mi.is_available AS isAvailable, mi.stock_qty AS stockQty
       FROM menu_items mi
       JOIN menu_sections ms ON ms.id = mi.section_id
       WHERE ms.class_type IN (${classes.map(() => '?').join(', ')}) AND ms.haul_length = ? AND mi.category IS NOT NULL
       ORDER BY ms.sort_order, mi.sort_order, mi.id`
    )
    .all(...classes, haulLength);

  const groups = new Map();
  for (const row of rows) {
    const key = `${row.category}|${row.name.trim().toLowerCase()}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const strictness = (row) => (row.isAvailable ? (row.stockQty === null ? 2 : 1) : 0);
  return [...groups.values()].map((copies) => {
    const [shown] = [...copies].sort((a, b) => strictness(a) - strictness(b) || a.id - b.id);
    return {
      ...shown,
      imageUrl: shown.imageUrl || copies.find((copy) => copy.imageUrl)?.imageUrl || null,
      ids: copies.map((copy) => copy.id),
    };
  });
}

module.exports = { MENU_CLASSES, listDishes };
