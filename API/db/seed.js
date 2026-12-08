const db = require('./connection');
const { generateAllSeats } = require('../data/seatGrid');
const { MENU_CATALOG } = require('../data/menuCatalog');

// CREATE TABLE IF NOT EXISTS (in schema.sql) never adds columns to a table
// that already exists, so a DB created before haul_length/meal_time existed
// needs them added by hand, once, on startup.
function migrateSeatPreferencesColumns() {
  const columns = db.prepare('PRAGMA table_info(seat_preferences)').all().map((col) => col.name);
  if (!columns.includes('haul_length')) {
    db.exec('ALTER TABLE seat_preferences ADD COLUMN haul_length TEXT');
  }
  if (!columns.includes('meal_time')) {
    db.exec('ALTER TABLE seat_preferences ADD COLUMN meal_time TEXT');
  }
}

// Keeps the seats table matching the cabin layout in data/seatGrid.js, so a
// layout change also reaches a database that already exists. A seat that left
// the layout is removed only if nothing was ever saved against it.
function syncSeats() {
  const seats = generateAllSeats();
  const wanted = new Set(seats.map((seat) => seat.seatId));
  const insert = db.prepare(
    'INSERT OR IGNORE INTO seats (seat_id, row_number, seat_letter, class_type) VALUES (?, ?, ?, ?)'
  );
  const removeIfUnused = db.prepare(
    `DELETE FROM seats WHERE seat_id = ?
       AND seat_id NOT IN (SELECT seat_id FROM orders)
       AND seat_id NOT IN (SELECT seat_id FROM seat_preferences)
       AND seat_id NOT IN (SELECT seat_id FROM seat_conditions)`
  );

  db.transaction(() => {
    for (const seat of seats) {
      insert.run(seat.seatId, seat.row, seat.letter, seat.classType);
    }
    for (const { seat_id: seatId } of db.prepare('SELECT seat_id FROM seats').all()) {
      if (!wanted.has(seatId) && !removeIfUnused.run(seatId).changes) {
        console.warn(`Seat ${seatId} is no longer in the cabin layout but has saved data, so it was kept.`);
      }
    }
  })();

  return db.prepare('SELECT COUNT(*) AS count FROM seats').get().count;
}

function seedMenuIfEmpty() {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM menu_items').get();
  if (count > 0) return count;

  const insertSection = db.prepare(
    'INSERT INTO menu_sections (class_type, haul_length, section_name, sort_order) VALUES (?, ?, ?, ?)'
  );
  const insertItem = db.prepare(
    'INSERT INTO menu_items (section_id, name, description, dietary_tag, icon, image_url, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );

  let itemCount = 0;

  const insertAll = db.transaction(() => {
    for (const [classType, haulMap] of Object.entries(MENU_CATALOG)) {
      for (const [haulLength, sections] of Object.entries(haulMap)) {
        sections.forEach((section, sectionIndex) => {
          const { lastInsertRowid: sectionId } = insertSection.run(
            classType,
            haulLength,
            section.section,
            sectionIndex
          );
          section.items.forEach((dish, itemIndex) => {
            insertItem.run(
              sectionId,
              dish.name,
              dish.description || null,
              dish.dietaryTag || null,
              dish.icon,
              dish.imageUrl || null,
              itemIndex
            );
            itemCount += 1;
          });
        });
      }
    }
  });

  insertAll();
  return itemCount;
}

// Runs every startup (not just on first seed) so a photo added to
// menuCatalog.js later shows up immediately, without wiping the menu table.
// Only fills dishes that have no photo yet, so images uploaded or changed
// through the admin area are never overwritten.
function syncMenuImages() {
  const update = db.prepare('UPDATE menu_items SET image_url = ? WHERE name = ? AND image_url IS NULL');
  let updated = 0;

  const updateAll = db.transaction(() => {
    for (const haulMap of Object.values(MENU_CATALOG)) {
      for (const sections of Object.values(haulMap)) {
        for (const section of sections) {
          for (const dish of section.items) {
            if (!dish.imageUrl) continue;
            const { changes } = update.run(dish.imageUrl, dish.name);
            updated += changes;
          }
        }
      }
    }
  });

  updateAll();
  return updated;
}

// The one flight this system represents — a single settings row, created
// once. Never overwritten on later startups, so an admin's choice survives a
// restart (same idempotent-insert pattern as every other seed here).
function seedFlightSettingsIfMissing() {
  db.prepare('INSERT OR IGNORE INTO flight_settings (id) VALUES (1)').run();
}

module.exports = {
  migrateSeatPreferencesColumns,
  syncSeats,
  seedMenuIfEmpty,
  syncMenuImages,
  seedFlightSettingsIfMissing,
};
