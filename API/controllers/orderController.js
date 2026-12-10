const HttpError = require('../utils/HttpError');
const { seatExists } = require('../models/seatModel');
const { listConditions, checkConditionChoice } = require('../models/healthConditionModel');
const {
  CLASS_TYPES,
  STATUSES,
  getPortalMenu,
  placeOrUpdateOrder,
  getOrderBySeat,
  listOrders,
  verifyOrderToken,
  claimSeat,
  releaseClaim,
  setStatus,
  deleteOrder,
} = require('../models/orderModel');
const { emitOrderUpserted, emitOrderDeleted } = require('../realtime/socket');
const { getFlightSettings } = require('../models/flightSettingsModel');

function parseOrderId(raw) {
  if (!/^\d+$/.test(raw)) throw new HttpError(400, 'Invalid order id');
  return Number(raw);
}

function parseConditionIds(raw = '') {
  // The query string can arrive as a list or object (?conditions[a]=1).
  if (typeof raw !== 'string') throw new HttpError(400, '"conditions" must be a comma-separated list of condition ids');
  const ids = raw.split(',').map((id) => id.trim()).filter(Boolean);
  const active = new Set(listConditions().map((condition) => condition.id));
  const unknown = ids.find((id) => !active.has(id));
  if (unknown) throw new HttpError(400, `Unknown health condition: ${unknown}`);
  const unique = [...new Set(ids)];
  checkConditionChoice(unique);
  return unique;
}

// ----- Passenger-facing -----

function getPortalMenuHandler(req, res) {
  const { seat } = req.query;
  if (typeof seat !== 'string' || !seat) throw new HttpError(400, '"seat" is required');
  if (!seatExists(seat)) throw new HttpError(404, `Unknown seat: ${seat}`);

  const conditionIds = parseConditionIds(req.query.conditions);
  // The flight's haul length is an admin setting now, not a passenger choice
  // (there is only ever one flight live at a time) — never read from the
  // request, same principle as cabin class being derived from the seat.
  const { haulLength } = getFlightSettings();

  // A passenger editing their own order must not have their current picks
  // counted against the stock they are about to re-select.
  const own = getOrderBySeat(seat);
  const excludeOrderId = own && verifyOrderToken(seat, req.get('x-order-token')) ? own.id : null;

  res.json(getPortalMenu(seat, haulLength, conditionIds, excludeOrderId));
}

function placeOrderHandler(req, res) {
  const body = req.body;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }
  if (typeof body.seatId !== 'string' || !body.seatId) throw new HttpError(400, '"seatId" is required');

  const { haulLength, menuLocked } = getFlightSettings();
  if (menuLocked) {
    throw new HttpError(403, 'The menu is not open yet. Please check back shortly.', { code: 'menu_locked' });
  }

  const result = placeOrUpdateOrder({
    seatId: body.seatId,
    passengerName: body.passengerName,
    haulLength,
    conditionIds: body.conditions === undefined ? [] : body.conditions,
    selections: body.selections,
    healthOverride: body.healthOverride,
    token: req.get('x-order-token'),
  });

  emitOrderUpserted(result.order);
  // The edit token is only ever returned once, to the device that created the order.
  res.status(result.created ? 201 : 200).json(result.created ? { order: result.order, token: result.token } : { order: result.order });
}

// Picking a seat claims it for this device; another device is refused (409).
function claimSeatHandler(req, res) {
  const { seatId } = req.params;
  if (!seatExists(seatId)) throw new HttpError(404, `Unknown seat: ${seatId}`);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  res.json(claimSeat(seatId, req.get('x-order-token'), body.passengerName));
}

function releaseClaimHandler(req, res) {
  const { seatId } = req.params;
  if (!seatExists(seatId)) throw new HttpError(404, `Unknown seat: ${seatId}`);
  res.json({ released: releaseClaim(seatId, req.get('x-order-token')) });
}

function getMyOrderHandler(req, res) {
  const { seatId } = req.params;
  if (!seatExists(seatId)) throw new HttpError(404, `Unknown seat: ${seatId}`);
  const order = getOrderBySeat(seatId);
  if (!order) throw new HttpError(404, 'No order for this seat yet');
  if (!verifyOrderToken(seatId, req.get('x-order-token'))) {
    throw new HttpError(403, 'This order belongs to another device');
  }
  res.json({ order });
}

// ----- Crew-facing (behind requireCrew) -----

function listOrdersHandler(req, res) {
  const { search, classType, condition, status } = req.query;
  if (search !== undefined && (typeof search !== 'string' || search.length > 10)) {
    throw new HttpError(400, 'Invalid search');
  }
  if (classType && !CLASS_TYPES.includes(classType)) {
    throw new HttpError(400, `"classType" must be one of ${CLASS_TYPES.join(', ')}`);
  }
  if (status && !STATUSES.includes(status)) {
    throw new HttpError(400, `"status" must be one of ${STATUSES.join(', ')}`);
  }
  if (condition !== undefined && typeof condition !== 'string') {
    throw new HttpError(400, 'Invalid condition filter');
  }
  res.json({ orders: listOrders({ search, classType, conditionId: condition, status }) });
}

function updateStatusHandler(req, res) {
  const order = setStatus(parseOrderId(req.params.id), (req.body || {}).status);
  emitOrderUpserted(order);
  res.json({ order });
}

function deleteOrderHandler(req, res) {
  const order = deleteOrder(parseOrderId(req.params.id));
  emitOrderDeleted(order);
  res.json({ ok: true });
}

module.exports = {
  getPortalMenuHandler,
  placeOrderHandler,
  getMyOrderHandler,
  claimSeatHandler,
  releaseClaimHandler,
  listOrdersHandler,
  updateStatusHandler,
  deleteOrderHandler,
};
