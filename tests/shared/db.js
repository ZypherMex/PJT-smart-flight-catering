// Small, direct SQLite helpers for seeding/resetting a test server's database
// from the test process. Deliberately raw SQL (no app code) so a bug in the app
// can't also hide itself from its own test setup.
const Database = require('better-sqlite3');

function open(dbPath) {
  return new Database(dbPath);
}

function resetOrders(dbPath) {
  const db = open(dbPath);
  db.prepare('DELETE FROM orders').run();
  db.prepare('DELETE FROM seat_claims').run();
  db.close();
}

function firstSeat(dbPath, classType) {
  const db = open(dbPath);
  const row = db.prepare('SELECT seat_id FROM seats WHERE class_type = ? ORDER BY row_number, seat_letter LIMIT 1').get(classType);
  db.close();
  return row.seat_id;
}

function menuItem(dbPath, name, classType, haulLength) {
  const db = open(dbPath);
  const row = db
    .prepare(
      `SELECT mi.id, mi.name FROM menu_items mi JOIN menu_sections ms ON ms.id = mi.section_id
       WHERE mi.name = ? AND ms.class_type = ? AND ms.haul_length = ?`
    )
    .get(name, classType, haulLength);
  db.close();
  if (!row) throw new Error(`fixture dish not found: ${name} / ${classType} / ${haulLength}`);
  return row;
}

function setStock(dbPath, itemId, stockQty) {
  const db = open(dbPath);
  db.prepare('UPDATE menu_items SET stock_qty = ? WHERE id = ?').run(stockQty, itemId);
  db.close();
}

function setAvailable(dbPath, itemId, isAvailable) {
  const db = open(dbPath);
  db.prepare('UPDATE menu_items SET is_available = ? WHERE id = ?').run(isAvailable ? 1 : 0, itemId);
  db.close();
}

// The flight's length decides which menu passengers can order from.
function setFlightHaul(dbPath, haulLength) {
  const db = open(dbPath);
  db.prepare('UPDATE flight_settings SET haul_length = ? WHERE id = 1').run(haulLength);
  db.close();
}

function countOrders(dbPath) {
  const db = open(dbPath);
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM orders').get();
  db.close();
  return c;
}

module.exports = { open, resetOrders, firstSeat, menuItem, setStock, setAvailable, setFlightHaul, countOrders };
