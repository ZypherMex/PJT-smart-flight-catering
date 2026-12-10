const fs = require('fs');
const path = require('path');
const db = require('./connection');
const { WEB_DIR } = require('../utils/images');
const { RESTRICTION_TAGS, BUILTIN_CONDITIONS, inferItemTags } = require('../data/healthConditions');
const { MAX_CONDITIONS } = require('../config');
const { EMIRATES_MENU } = require('../data/emiratesMenu');

function columnNames(table) {
  return db.prepare(`PRAGMA table_info(${table})`).all().map((col) => col.name);
}

function addColumnIfMissing(table, column, definition) {
  if (!columnNames(table).includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

// CREATE TABLE IF NOT EXISTS never adds columns to a table that already exists,
// so databases created before ordering existed need these added by hand.
function migrateMenuColumns() {
  addColumnIfMissing('menu_items', 'category', 'TEXT');
  addColumnIfMissing('menu_items', 'is_available', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('menu_items', 'stock_qty', 'INTEGER');
  addColumnIfMissing('menu_items', 'tags_reviewed', 'INTEGER NOT NULL DEFAULT 0');
}

// The orders table shipped without edit_token; it carries no data yet, so a
// plain nullable column is enough.
function migrateOrderColumns() {
  addColumnIfMissing('orders', 'edit_token', 'TEXT');
  addColumnIfMissing('orders', 'health_override', 'INTEGER NOT NULL DEFAULT 0');
}

function migrateFlightColumns() {
  addColumnIfMissing('flight_settings', 'meal_services', "TEXT NOT NULL DEFAULT 'breakfast,lunch,dinner'");
}

// Databases created before the "Wine" choice existed get it added.
function addWineCondition() {
  db.prepare(
    `INSERT OR IGNORE INTO health_conditions (id, label, group_name, sort_order, active, builtin)
     VALUES ('wine', 'Wine', 'other', (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM health_conditions), 1, 1)`
  ).run();
}

// The first sodium rules missed obviously salty dishes (a kebab was allowed with
// high blood pressure). Adds the tag once, only to dishes staff have not reviewed.
function retagSodiumOnce() {
  if (db.prepare("SELECT 1 FROM meta WHERE name = 'sodium_retagged'").get()) return 0;
  const items = db.prepare('SELECT id, name, description, icon FROM menu_items WHERE tags_reviewed = 0').all();
  const insert = db.prepare("INSERT OR IGNORE INTO menu_item_tags (item_id, tag) VALUES (?, 'high_sodium')");
  let added = 0;
  db.transaction(() => {
    for (const item of items) {
      if (inferItemTags(item).includes('high_sodium')) added += insert.run(item.id).changes;
    }
    db.prepare("INSERT INTO meta (name, value) VALUES ('sodium_retagged', '1')").run();
  })();
  return added;
}

// Re-reads every dish no one has reviewed yet with the fuller allergen rules
// (gluten, dairy, eggs, nuts, soy, sesame, fish). Dishes staff have
// reviewed in Admin are never touched.
function retagAllergensOnce() {
  if (db.prepare("SELECT 1 FROM meta WHERE name = 'allergens_retagged_v2'").get()) return 0;
  const known = new Set(db.prepare('SELECT tag FROM restriction_tags').all().map((row) => row.tag));
  const items = db.prepare('SELECT id, name, description, icon FROM menu_items WHERE tags_reviewed = 0').all();
  const clear = db.prepare('DELETE FROM menu_item_tags WHERE item_id = ?');
  const insert = db.prepare('INSERT OR IGNORE INTO menu_item_tags (item_id, tag) VALUES (?, ?)');
  db.transaction(() => {
    for (const item of items) {
      clear.run(item.id);
      for (const tag of inferItemTags(item)) if (known.has(tag)) insert.run(item.id, tag);
    }
    db.prepare("INSERT INTO meta (name, value) VALUES ('allergens_retagged_v2', '1')").run();
  })();
  return items.length;
}

// Maps the menu's existing section names onto the five ordering categories.
// Only fills rows with no category yet, so admin edits are never overwritten.
function backfillMenuCategories() {
  const { changes } = db
    .prepare(
      `UPDATE menu_items SET category = (
         SELECT CASE ms.section_name
                  WHEN 'Light Bites' THEN 'snack'
                  WHEN 'Breakfast' THEN 'breakfast'
                  WHEN 'Lunch' THEN 'lunch'
                  WHEN 'Champagne & Wine' THEN 'beverage'
                  ELSE 'dinner'
                END
         FROM menu_sections ms WHERE ms.id = menu_items.section_id
       )
       WHERE category IS NULL`
    )
    .run();
  return changes;
}

function seedHealthConditionsIfEmpty() {
  const insertTag = db.prepare('INSERT OR IGNORE INTO restriction_tags (tag, label, kind) VALUES (?, ?, ?)');
  for (const t of RESTRICTION_TAGS) insertTag.run(t.tag, t.label, t.kind);

  const { count } = db.prepare('SELECT COUNT(*) AS count FROM health_conditions').get();
  if (count > 0) return 0;

  const insertCondition = db.prepare(
    'INSERT INTO health_conditions (id, label, group_name, sort_order, active, builtin) VALUES (?, ?, ?, ?, 1, 1)'
  );
  const insertRestriction = db.prepare('INSERT INTO condition_restrictions (condition_id, tag) VALUES (?, ?)');

  db.transaction(() => {
    BUILTIN_CONDITIONS.forEach((c, index) => {
      insertCondition.run(c.id, c.label, c.group, index);
      for (const tag of c.forbids) insertRestriction.run(c.id, tag);
    });
  })();
  return BUILTIN_CONDITIONS.length;
}

// One-time copy of the old one-column-per-condition layout into seat_conditions.
// Guarded by a meta flag: without it, a seat whose conditions were later all
// cleared would have its old column values resurrected on the next startup.
function migrateSeatConditionsFromColumns() {
  const done = db.prepare("SELECT 1 FROM meta WHERE name = 'seat_conditions_migrated'").get();
  if (done) return 0;

  const existingColumns = columnNames('seat_preferences');
  let copied = 0;

  db.transaction(() => {
    for (const condition of BUILTIN_CONDITIONS) {
      if (!existingColumns.includes(condition.id)) continue;
      const { changes } = db
        .prepare(
          `INSERT OR IGNORE INTO seat_conditions (seat_id, condition_id)
           SELECT seat_id, ? FROM seat_preferences WHERE ${condition.id} = 1`
        )
        .run(condition.id);
      copied += changes;
    }
    db.prepare("INSERT INTO meta (name, value) VALUES ('seat_conditions_migrated', '1')").run();
  })();

  return copied;
}

// The old randomizer could tick every condition on a seat. Trim those down to
// the cap once, keeping the earliest conditions in display order (allergies
// first, as they are the most safety-critical). Flagged so it never runs again.
function capSeatConditionsOnce() {
  const done = db.prepare("SELECT 1 FROM meta WHERE name = ?").get(`seat_conditions_capped_${MAX_CONDITIONS}`);
  if (done) return 0;

  let removed = 0;
  db.transaction(() => {
    ({ changes: removed } = db
      .prepare(
        `DELETE FROM seat_conditions WHERE rowid IN (
           SELECT rid FROM (
             SELECT sc.rowid AS rid,
                    ROW_NUMBER() OVER (PARTITION BY sc.seat_id ORDER BY hc.sort_order) AS rn
             FROM seat_conditions sc
             JOIN health_conditions hc ON hc.id = sc.condition_id
           ) WHERE rn > ?
         )`
      )
      .run(MAX_CONDITIONS));
    db.prepare("INSERT INTO meta (name, value) VALUES (?, '1')").run(`seat_conditions_capped_${MAX_CONDITIONS}`);
  })();
  return removed;
}

// Dishes whose photo is still the original full-size PNG are pointed at its
// optimised WebP twin (see npm run optimize-images). Only rows whose WebP file
// really exists are touched, so this is safe to run on every start.
function migrateMenuImagesToWebp() {
  const rows = db.prepare("SELECT id, image_url AS imageUrl FROM menu_items WHERE image_url LIKE '/images/menu/%.png'").all();
  const update = db.prepare('UPDATE menu_items SET image_url = ? WHERE id = ?');
  let moved = 0;
  for (const row of rows) {
    const webp = row.imageUrl.replace(/.png$/i, '.webp');
    if (fs.existsSync(path.join(WEB_DIR, webp))) {
      update.run(webp, row.id);
      moved += 1;
    }
  }
  return moved;
}

// Dish photos are saved as WEB/images/menu/<dish-name-as-slug>.webp (see
// npm run optimize-images). Any dish without a photo whose slug file exists
// gets it. Photos already set (e.g. uploaded in Admin) are never replaced.
function dishSlug(name) {
  return name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function syncPhotosByDishName() {
  const rows = db.prepare('SELECT id, name FROM menu_items WHERE image_url IS NULL').all();
  const update = db.prepare('UPDATE menu_items SET image_url = ? WHERE id = ?');
  let linked = 0;
  for (const row of rows) {
    const url = `/images/menu/${dishSlug(row.name)}.webp`;
    if (fs.existsSync(path.join(WEB_DIR, url))) {
      update.run(url, row.id);
      linked += 1;
    }
  }
  return linked;
}

// Gives every not-yet-reviewed, not-yet-tagged dish its inferred tags. Dishes
// staff have reviewed (tags_reviewed = 1) or already tagged are left alone.
function tagUnreviewedMenuItems() {
  const items = db
    .prepare(
      `SELECT id, name, description, icon FROM menu_items
       WHERE tags_reviewed = 0 AND id NOT IN (SELECT item_id FROM menu_item_tags)`
    )
    .all();
  const insert = db.prepare('INSERT OR IGNORE INTO menu_item_tags (item_id, tag) VALUES (?, ?)');

  let tagged = 0;
  db.transaction(() => {
    for (const item of items) {
      for (const tag of inferItemTags(item)) {
        insert.run(item.id, tag);
        tagged += 1;
      }
    }
  })();
  return tagged;
}


// ---------------------------------------------------------------------------
// Courses and multi-dish orders
// ---------------------------------------------------------------------------

const APPETISER_ICONS = ['dip', 'soup', 'antipasti', 'caviar', 'salad'];
const DESSERT_ICONS = ['dessert', 'tart', 'fruit', 'yoghurt'];

// Guesses what kind of dish an older menu row is (the original menu did not say).
function inferCourse({ icon, sectionName, category }) {
  if (category === 'beverage') return 'drink';
  if (category === 'snack') return 'snack';
  if (APPETISER_ICONS.includes(icon)) return 'appetiser';
  if (DESSERT_ICONS.includes(icon)) return 'dessert';
  if (icon === 'cheese') return 'cheese';
  if (icon === 'chocolate') return 'chocolate';
  if (icon === 'bread') return 'bread';
  if (sectionName === 'Appetisers') return 'appetiser';
  if (sectionName === 'Dessert') return 'dessert';
  return 'main';
}

function migrateCourseColumn() {
  addColumnIfMissing('menu_items', 'course', 'TEXT');
  const rows = db
    .prepare(
      `SELECT mi.id, mi.icon, mi.category, ms.section_name AS sectionName
       FROM menu_items mi JOIN menu_sections ms ON ms.id = mi.section_id WHERE mi.course IS NULL`
    )
    .all();
  const update = db.prepare('UPDATE menu_items SET course = ? WHERE id = ?');
  db.transaction(() => rows.forEach((row) => update.run(inferCourse(row), row.id)))();
  return rows.length;
}

// order_items used to allow one dish per category (PRIMARY KEY order_id, category).
// A passenger can now order several, so the key becomes (order_id, menu_item_id).
// SQLite cannot change a key in place, so the table is rebuilt once with its data.
function allowManyDishesPerCategory() {
  const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'order_items'").get();
  if (!/PRIMARY KEY \(order_id, category\)/i.test(sql)) return false;
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`CREATE TABLE order_items_new (
        order_id     INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        category     TEXT NOT NULL CHECK(category IN ('snack','breakfast','lunch','dinner','beverage')),
        menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
        PRIMARY KEY (order_id, menu_item_id)
      );
      INSERT INTO order_items_new SELECT order_id, category, menu_item_id FROM order_items;
      DROP TABLE order_items;
      ALTER TABLE order_items_new RENAME TO order_items;`);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
  return true;
}

const SECTION_CATEGORY = {
  Breakfast: 'breakfast',
  Lunch: 'lunch',
  Dinner: 'dinner',
  Appetisers: 'snack',
  'Gourmet Cinema Snacks': 'snack',
  'Afternoon Tea': 'snack',
  'Juices & Drinks': 'beverage',
};

// Adds the Emirates menu (data/emiratesMenu.js) on top of the existing menu,
// once. Nothing existing is changed or removed, and a dish already on the menu
// for the same cabin, flight length and meal is skipped, never added twice.
// Flagged in meta so a dish an admin later deletes does not come back.
function addEmiratesMenuOnce() {
  if (db.prepare("SELECT 1 FROM meta WHERE name = 'emirates_menu_added'").get()) return { added: 0, skipped: 0 };

  const findSection = db.prepare('SELECT id FROM menu_sections WHERE class_type = ? AND haul_length = ? AND section_name = ?');
  const nextSection = db.prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM menu_sections WHERE class_type = ? AND haul_length = ?');
  const insertSection = db.prepare('INSERT INTO menu_sections (class_type, haul_length, section_name, sort_order) VALUES (?, ?, ?, ?)');
  const exists = db.prepare(
    `SELECT 1 FROM menu_items mi JOIN menu_sections ms ON ms.id = mi.section_id
     WHERE ms.class_type = ? AND ms.haul_length = ? AND mi.category = ? AND LOWER(mi.name) = LOWER(?)`
  );
  const nextItem = db.prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM menu_items WHERE section_id = ?');
  const insertItem = db.prepare(
    `INSERT INTO menu_items (section_id, name, description, dietary_tag, icon, image_url, sort_order, category, course)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const photo = db.prepare("SELECT image_url FROM menu_items WHERE LOWER(name) = LOWER(?) AND image_url IS NOT NULL LIMIT 1");

  let added = 0;
  let skipped = 0;
  db.transaction(() => {
    for (const [classType, hauls] of Object.entries(EMIRATES_MENU)) {
      for (const [haul, sections] of Object.entries(hauls)) {
        for (const section of sections) {
          let sectionRow = findSection.get(classType, haul, section.section);
          if (!sectionRow) {
            const { next } = nextSection.get(classType, haul);
            sectionRow = { id: insertSection.run(classType, haul, section.section, next).lastInsertRowid };
          }
          for (const dish of section.items) {
            const category = dish.course === 'drink' ? 'beverage' : SECTION_CATEGORY[section.section];
            if (exists.get(classType, haul, category, dish.name)) {
              skipped += 1;
              continue;
            }
            const { next } = nextItem.get(sectionRow.id);
            const image = photo.get(dish.name);
            insertItem.run(
              sectionRow.id, dish.name, dish.description || null, dish.dietaryTag || null, dish.icon,
              image ? image.image_url : null, next, category, dish.course
            );
            added += 1;
          }
        }
      }
    }
    db.prepare("INSERT INTO meta (name, value) VALUES ('emirates_menu_added', '1')").run();
  })();
  return { added, skipped };
}

// Dishes moved to another part of the menu. Each move happens once, so an admin
// can move a dish again later without this undoing it.
const DISH_MOVES = [
  {
    flag: 'snacks_moved_to_breakfast',
    names: ['Tofu Poke Bowl', 'Stir-fried Vegetable Noodles', 'Lamb and Rosemary Pie'],
    from: 'snack', to: 'breakfast', course: 'main', section: 'Breakfast',
  },
  {
    flag: 'chia_pudding_moved_to_snacks',
    names: ['Coconut Oat and Chia Pudding'],
    from: 'breakfast', to: 'snack', course: 'snack', section: 'Light Bites',
  },
  {
    flag: 'cheese_board_moved_to_snacks',
    names: ['Cheese Board'],
    from: ['lunch', 'dinner'], to: 'snack', course: 'snack', section: 'Light Bites',
  },
];

function moveDishesOnce() {
  const findSection = db.prepare('SELECT id FROM menu_sections WHERE class_type = ? AND haul_length = ? AND section_name = ?');
  const nextSection = db.prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM menu_sections WHERE class_type = ? AND haul_length = ?');
  const insertSection = db.prepare('INSERT INTO menu_sections (class_type, haul_length, section_name, sort_order) VALUES (?, ?, ?, ?)');
  const nextItem = db.prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM menu_items WHERE section_id = ?');
  const move = db.prepare('UPDATE menu_items SET section_id = ?, sort_order = ?, category = ?, course = ? WHERE id = ?');
  let moved = 0;

  for (const { flag, names, from, to, course, section } of DISH_MOVES) {
    if (db.prepare('SELECT 1 FROM meta WHERE name = ?').get(flag)) continue;
    const rows = db
      .prepare(
        `SELECT mi.id, ms.class_type AS classType, ms.haul_length AS haul
         FROM menu_items mi JOIN menu_sections ms ON ms.id = mi.section_id
         WHERE mi.category IN (${[from].flat().map(() => '?').join(', ')}) AND mi.name IN (${names.map(() => '?').join(', ')})`
      )
      .all(...[from].flat(), ...names);
    db.transaction(() => {
      for (const { id, classType, haul } of rows) {
        const target = findSection.get(classType, haul, section) || {
          id: insertSection.run(classType, haul, section, nextSection.get(classType, haul).next).lastInsertRowid,
        };
        move.run(target.id, nextItem.get(target.id).next, to, course, id);
      }
      db.prepare("INSERT INTO meta (name, value) VALUES (?, '1')").run(flag);
    })();
    moved += rows.length;
  }
  return moved;
}

// "Soft Drinks and Water" becomes two dishes. The old row is renamed, so orders
// that already hold it stay valid, and Water is added next to it.
function splitSoftDrinksOnce() {
  if (db.prepare("SELECT 1 FROM meta WHERE name = 'soft_drinks_split'").get()) return 0;
  const rows = db.prepare("SELECT id FROM menu_items WHERE name = 'Soft Drinks and Water'").all();
  const addWater = db.prepare(
    `INSERT INTO menu_items (section_id, name, description, dietary_tag, icon, sort_order, category, course, is_available)
     SELECT section_id, 'Water', 'Still or sparkling water', dietary_tag, icon, sort_order, category, course, is_available
     FROM menu_items WHERE id = ?`
  );
  const rename = db.prepare("UPDATE menu_items SET name = 'Soft Drinks', description = 'Cola, diet cola or lemonade' WHERE id = ?");
  db.transaction(() => {
    for (const { id } of rows) {
      addWater.run(id);
      rename.run(id);
    }
    db.prepare("INSERT INTO meta (name, value) VALUES ('soft_drinks_split', '1')").run();
  })();
  return rows.length;
}

// Vegans do not eat eggs. Added once to databases seeded before that rule, so
// an admin can still change it afterwards.
function addEggToVegetarianOnce() {
  if (db.prepare("SELECT 1 FROM meta WHERE name = 'vegetarian_forbids_egg'").get()) return 0;
  let changes = 0;
  db.transaction(() => {
    changes = db
      .prepare("INSERT OR IGNORE INTO condition_restrictions (condition_id, tag) SELECT id, 'egg' FROM health_conditions WHERE id = 'vegetarian_vegan'")
      .run().changes;
    db.prepare("INSERT INTO meta (name, value) VALUES ('vegetarian_forbids_egg', '1')").run();
  })();
  return changes;
}

// Economy's single "Fruit Juices and Soft Drinks" entry becomes four drinks.
// The old row turns into Water, so orders that already hold it stay valid.
function splitEconomyJuicesOnce() {
  if (db.prepare("SELECT 1 FROM meta WHERE name = 'economy_juices_split'").get()) return 0;
  const rows = db.prepare("SELECT id FROM menu_items WHERE name = 'Fruit Juices and Soft Drinks'").all();
  const addDrink = db.prepare(
    `INSERT INTO menu_items (section_id, name, description, icon, sort_order, category, course, is_available)
     SELECT section_id, ?, ?, ?, sort_order, category, course, is_available FROM menu_items WHERE id = ?`
  );
  const toWater = db.prepare("UPDATE menu_items SET name = 'Water', description = 'Still or sparkling water', image_url = NULL WHERE id = ?");
  const clearTags = db.prepare('DELETE FROM menu_item_tags WHERE item_id = ?');
  db.transaction(() => {
    for (const { id } of rows) {
      toWater.run(id);
      clearTags.run(id);
      addDrink.run('Mango Juice', 'Mango juice', 'juice', id);
      addDrink.run('Tomato Juice', 'Tomato juice', 'juice', id);
      addDrink.run('Mint Lemonade', 'Freshly squeezed lemon juice, garnished with mint leaves', 'cocktail', id);
    }
    db.prepare("INSERT INTO meta (name, value) VALUES ('economy_juices_split', '1')").run();
  })();
  return rows.length;
}

module.exports = {
  splitEconomyJuicesOnce,
  addEggToVegetarianOnce,
  moveDishesOnce,
  splitSoftDrinksOnce,
  migrateCourseColumn,
  allowManyDishesPerCategory,
  addEmiratesMenuOnce,
  inferCourse,
  migrateMenuColumns,
  migrateOrderColumns,
  backfillMenuCategories,
  seedHealthConditionsIfEmpty,
  migrateSeatConditionsFromColumns,
  capSeatConditionsOnce,
  migrateMenuImagesToWebp,
  syncPhotosByDishName,
  dishSlug,
  tagUnreviewedMenuItems,
  migrateFlightColumns,
  addWineCondition,
  retagSodiumOnce,
  retagAllergensOnce,
};
