const crypto = require('crypto');
const db = require('../db/connection');
const HttpError = require('../utils/HttpError');
const { thumbFor } = require('../utils/images');
const { getSeat } = require('./seatModel');
const { listConditions } = require('./healthConditionModel');
const { getConflicts } = require('./compatibilityModel');
const { listDishes } = require('./menuDishes');
const { checkConditionChoice } = require('./healthConditionModel');
const { getServedCategories } = require('./servedMeals');
const { upsertPreferences } = require('./preferenceModel');
const { getRules, checkOrderRules } = require('./orderRules');

const CATEGORIES = ['snack', 'breakfast', 'lunch', 'dinner', 'beverage'];
const STATUSES = ['pending', 'preparing', 'prepared', 'delivered', 'completed'];
const HAUL_LENGTHS = ['shortHaul', 'mediumHaul', 'longHaul'];
const CLASS_TYPES = ['First', 'Business', 'Economy'];
const MAX_NAME_LENGTH = 60;

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

// ---------------------------------------------------------------------------
// Reading orders
// ---------------------------------------------------------------------------

const ORDER_SELECT = `
  SELECT o.id, o.seat_id AS seatId, s.row_number AS row, s.seat_letter AS letter,
         o.passenger_name AS passengerName, o.class_type AS classType,
         o.haul_length AS haulLength, o.status, o.placed_at AS placedAt, o.updated_at AS updatedAt
  FROM orders o
  JOIN seats s ON s.seat_id = o.seat_id`;

// Attaches each order's meals (one slot per category, null when not ordered)
// and the conditions snapshotted at order time. Never exposes edit_token.
function buildOrders(rows) {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const placeholders = ids.map(() => '?').join(', ');

  const items = db
    .prepare(
      `SELECT oi.order_id AS orderId, oi.category, mi.id, mi.name, mi.course, mi.image_url AS imageUrl
       FROM order_items oi JOIN menu_items mi ON mi.id = oi.menu_item_id
       WHERE oi.order_id IN (${placeholders})
       ORDER BY mi.sort_order, mi.id`
    )
    .all(...ids);
  const conditions = db
    .prepare(
      `SELECT order_id AS orderId, condition_id AS id, label
       FROM order_conditions WHERE order_id IN (${placeholders}) ORDER BY label`
    )
    .all(...ids);

  const byOrder = new Map(
    rows.map((row) => [
      row.id,
      { ...row, items: Object.fromEntries(CATEGORIES.map((category) => [category, []])), conditions: [] },
    ])
  );
  for (const item of items) {
    byOrder.get(item.orderId).items[item.category].push({
      id: item.id,
      name: item.name,
      course: item.course || 'main',
      imageUrl: item.imageUrl,
      thumbUrl: thumbFor(item.imageUrl),
    });
  }
  for (const condition of conditions) {
    byOrder.get(condition.orderId).conditions.push({ id: condition.id, label: condition.label });
  }
  return rows.map((row) => byOrder.get(row.id));
}

function getOrderById(orderId) {
  const row = db.prepare(`${ORDER_SELECT} WHERE o.id = ?`).get(orderId);
  return row ? buildOrders([row])[0] : null;
}

function getOrderBySeat(seatId) {
  const row = db.prepare(`${ORDER_SELECT} WHERE o.seat_id = ?`).get(seatId);
  return row ? buildOrders([row])[0] : null;
}

function escapeLike(text) {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function listOrders({ search, classType, conditionId, status } = {}) {
  const where = [];
  const params = [];
  if (search) {
    where.push("o.seat_id LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(search)}%`);
  }
  if (classType) {
    where.push('o.class_type = ?');
    params.push(classType);
  }
  if (status) {
    where.push('o.status = ?');
    params.push(status);
  }
  if (conditionId) {
    where.push('EXISTS (SELECT 1 FROM order_conditions oc WHERE oc.order_id = o.id AND oc.condition_id = ?)');
    params.push(conditionId);
  }
  const rows = db
    .prepare(
      `${ORDER_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY s.row_number, s.seat_letter`
    )
    .all(...params);
  return buildOrders(rows);
}

function verifyOrderToken(seatId, token) {
  const row = db.prepare('SELECT edit_token FROM orders WHERE seat_id = ?').get(seatId);
  return !!row && safeEqual(row.edit_token, token);
}

// ---------------------------------------------------------------------------
// The passenger's menu: five categories for their class + haul, with each dish
// flagged sold-out / conflicting so the UI can grey it out and say why.
// ---------------------------------------------------------------------------

function isSoldOut(item, used) {
  return !item.isAvailable || (item.stockQty !== null && used >= item.stockQty);
}

// Conflicts from every stored copy of a dish, so a tag on any copy still counts.
function dishConflicts(dish, conditionIds) {
  const unique = new Map();
  for (const id of dish.ids) {
    for (const conflict of getConflicts(id, conditionIds)) {
      unique.set(`${conflict.conditionId}|${conflict.tag}`, conflict);
    }
  }
  return [...unique.values()];
}

// How many other orders already hold this dish (any copy of it).
function usedCount(dish, excludeOrderId) {
  return db
    .prepare(
      `SELECT COUNT(*) AS used FROM order_items
       WHERE menu_item_id IN (${dish.ids.map(() => '?').join(', ')}) AND order_id IS NOT ?`
    )
    .get(...dish.ids, excludeOrderId).used;
}

function getPortalMenu(seatId, haulLength, conditionIds = [], excludeOrderId = null) {
  const seat = getSeat(seatId);
  if (!seat) throw new HttpError(404, `Unknown seat: ${seatId}`);
  if (!HAUL_LENGTHS.includes(haulLength)) {
    throw new HttpError(400, `"haul" must be one of ${HAUL_LENGTHS.join(', ')}`);
  }

  const dishes = listDishes(seat.classType, haulLength);
  const categories = getServedCategories().map((category) => ({
    category,
    items: dishes
      .filter((dish) => dish.category === category)
      .map((dish) => {
        const used = usedCount(dish, excludeOrderId);
        return {
          id: dish.id,
          category: dish.category,
          name: dish.name,
          course: dish.course || 'main',
          description: dish.description,
          dietaryTag: dish.dietaryTag,
          imageUrl: dish.imageUrl,
          thumbUrl: thumbFor(dish.imageUrl),
          soldOut: isSoldOut(dish, used),
          remaining: dish.stockQty === null ? null : Math.max(0, dish.stockQty - used),
          conflicts: dishConflicts(dish, conditionIds),
        };
      }),
  }));

  // Economy passengers also see the First and Business dishes, marked as not
  // available to them, so they know what the premium cabins are served.
  if (seat.classType === 'Economy') {
    const own = new Set(dishes.map((dish) => `${dish.category}|${dish.name.trim().toLowerCase()}`));
    const premium = listDishes('First', haulLength).filter(
      (dish) => !own.has(`${dish.category}|${dish.name.trim().toLowerCase()}`)
    );
    for (const group of categories) {
      for (const dish of premium.filter((candidate) => candidate.category === group.category)) {
        group.items.push({
          id: dish.id,
          category: dish.category,
          name: dish.name,
          course: dish.course || 'main',
          description: dish.description,
          dietaryTag: dish.dietaryTag,
          imageUrl: dish.imageUrl,
          thumbUrl: thumbFor(dish.imageUrl),
          soldOut: false,
          remaining: null,
          conflicts: [],
          premiumOnly: true,
        });
      }
    }
  }

  return { seat, haulLength, categories, rules: getRules(seat.classType, haulLength) };
}

// ---------------------------------------------------------------------------
// Placing / editing an order. Everything runs in one transaction; better-sqlite3
// is synchronous, so the stock check and the write cannot interleave with
// another request.
// ---------------------------------------------------------------------------

function validateInput(input, seat) {
  const { passengerName, haulLength, conditionIds, selections } = input;

  if (!HAUL_LENGTHS.includes(haulLength)) {
    throw new HttpError(400, `"haulLength" must be one of ${HAUL_LENGTHS.join(', ')}`);
  }

  let name = null;
  if (passengerName !== undefined && passengerName !== null) {
    if (typeof passengerName !== 'string') throw new HttpError(400, '"passengerName" must be text');
    name = passengerName.trim().slice(0, MAX_NAME_LENGTH) || null;
  }

  if (!Array.isArray(conditionIds) || !conditionIds.every((id) => typeof id === 'string')) {
    throw new HttpError(400, '"conditions" must be an array of condition ids');
  }
  const uniqueConditionIds = [...new Set(conditionIds)];
  const activeConditions = new Map(listConditions().map((condition) => [condition.id, condition]));
  const unknown = uniqueConditionIds.find((id) => !activeConditions.has(id));
  if (unknown) throw new HttpError(400, `Unknown health condition: ${unknown}`);
  checkConditionChoice(uniqueConditionIds);

  if (typeof selections !== 'object' || selections === null || Array.isArray(selections)) {
    throw new HttpError(400, '"selections" must be an object of category -> meal ids');
  }
  const picks = [];
  const seen = new Set();
  for (const [category, value] of Object.entries(selections)) {
    if (!CATEGORIES.includes(category)) throw new HttpError(400, `Unknown category: ${category}`);
    // One id or a list of ids per category.
    for (const itemId of Array.isArray(value) ? value : [value]) {
      if (itemId === null || itemId === undefined) continue;
      if (!Number.isInteger(itemId) || itemId <= 0) {
        throw new HttpError(400, `Invalid meal id for ${category}`);
      }
      if (seen.has(itemId)) continue;
      seen.add(itemId);
      picks.push({ category, itemId });
    }
  }
  if (!picks.length) throw new HttpError(400, 'Select at least one meal before placing your order');

  return { name, haulLength, conditions: uniqueConditionIds.map((id) => activeConditions.get(id)), picks, seat };
}

const placeTransaction = db.transaction((input) => {
  const seat = getSeat(input.seatId);
  if (!seat) throw new HttpError(404, `Unknown seat: ${input.seatId}`);
  const { name, haulLength, conditions, picks } = validateInput(input, seat);

  const existing = db.prepare('SELECT * FROM orders WHERE seat_id = ?').get(seat.seatId);
  // A completed order is finished business: the seat is free again for a new
  // order (the same passenger reordering, or a new one), no crew action
  // needed. Ownership of the old, finished order no longer matters.
  const reusingCompletedSeat = !!existing && existing.status === 'completed';
  if (existing && !reusingCompletedSeat) {
    if (!safeEqual(existing.edit_token, input.token)) {
      throw new HttpError(
        403,
        'This seat already has an order. Use the device that placed it, or ask the cabin crew for help.'
      );
    }
    if (existing.status !== 'pending') {
      throw new HttpError(409, 'Your order is already being prepared and can no longer be changed.');
    }
  }

  const problems = [];
  const resolved = [];
  const conditionIds = conditions.map((condition) => condition.id);
  const dishes = listDishes(seat.classType, haulLength);
  const served = new Set(getServedCategories());

  for (const { category, itemId } of picks) {
    const dish = dishes.find((candidate) => candidate.ids.includes(itemId));
    if (!dish) {
      throw new HttpError(400, `Meal ${itemId} is not on the ${seat.classType} menu`);
    }
    if (dish.category !== category) {
      throw new HttpError(400, `${dish.name} is not a ${category} item`);
    }
    if (!served.has(category)) {
      throw new HttpError(400, `${category} is not being served on this flight`);
    }

    if (isSoldOut(dish, usedCount(dish, existing ? existing.id : null))) {
      problems.push({ category, itemId, itemName: dish.name, reason: 'sold_out', message: `${dish.name} is no longer available.` });
      continue;
    }

    const conflicts = dishConflicts(dish, conditionIds);
    if (conflicts.length) {
      problems.push({
        category,
        itemId,
        itemName: dish.name,
        reason: 'health_conflict',
        message: conflicts.map((conflict) => conflict.message).join(' '),
        conflicts,
      });
      continue;
    }
    resolved.push({ category, itemId: dish.id, course: dish.course });
  }

  if (problems.length) {
    throw new HttpError(422, 'Some selected meals cannot be ordered', { problems });
  }

  const ruleProblems = checkOrderRules(seat.classType, haulLength, resolved);
  if (ruleProblems.length) throw new HttpError(400, ruleProblems.join(' '), { code: 'order_limit' });

  let orderId;
  let token;
  if (existing && !reusingCompletedSeat) {
    orderId = existing.id;
    token = existing.edit_token;
    db.prepare(
      `UPDATE orders SET passenger_name = ?, class_type = ?, haul_length = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
    ).run(name, seat.classType, haulLength, orderId);
    db.prepare('DELETE FROM order_items WHERE order_id = ?').run(orderId);
    db.prepare('DELETE FROM order_conditions WHERE order_id = ?').run(orderId);
  } else {
    // A finished order on this seat is cleared out of the way first (its items
    // and conditions cascade away with it) so the new one starts clean —
    // same effect as the crew manually releasing the seat, just automatic.
    if (reusingCompletedSeat) db.prepare('DELETE FROM orders WHERE id = ?').run(existing.id);
    token = crypto.randomBytes(16).toString('hex');
    orderId = db
      .prepare('INSERT INTO orders (seat_id, passenger_name, class_type, haul_length, edit_token) VALUES (?, ?, ?, ?, ?)')
      .run(seat.seatId, name, seat.classType, haulLength, token).lastInsertRowid;
  }

  const insertItem = db.prepare('INSERT INTO order_items (order_id, category, menu_item_id) VALUES (?, ?, ?)');
  for (const { category, itemId } of resolved) insertItem.run(orderId, category, itemId);

  const insertCondition = db.prepare('INSERT INTO order_conditions (order_id, condition_id, label) VALUES (?, ?, ?)');
  for (const condition of conditions) insertCondition.run(orderId, condition.id, condition.label);

  // Keep the seat map / AI recommendation view of this seat in step with what
  // the passenger just declared.
  const checks = {};
  for (const condition of conditions) {
    (checks[condition.groupName] ||= []).push(condition.label);
  }
  upsertPreferences(seat.seatId, { checks, haulLength });

  return { orderId, token, created: !existing || reusingCompletedSeat };
});

function placeOrUpdateOrder(input) {
  const { orderId, token, created } = placeTransaction(input);
  return { order: getOrderById(orderId), token, created };
}

// ---------------------------------------------------------------------------
// Crew actions
// ---------------------------------------------------------------------------

function setStatus(orderId, status) {
  if (!STATUSES.includes(status)) {
    throw new HttpError(400, `"status" must be one of ${STATUSES.join(', ')}`);
  }
  const { changes } = db
    .prepare('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(status, orderId);
  if (!changes) throw new HttpError(404, `Unknown order: ${orderId}`);
  return getOrderById(orderId);
}

// Releases a seat (order items/conditions cascade away) so it can order afresh.
function deleteOrder(orderId) {
  const order = getOrderById(orderId);
  if (!order) throw new HttpError(404, `Unknown order: ${orderId}`);
  db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
  return order;
}

module.exports = {
  CATEGORIES,
  STATUSES,
  CLASS_TYPES,
  HAUL_LENGTHS,
  getPortalMenu,
  placeOrUpdateOrder,
  getOrderById,
  getOrderBySeat,
  listOrders,
  verifyOrderToken,
  setStatus,
  deleteOrder,
};
