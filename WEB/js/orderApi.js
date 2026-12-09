// Fetch wrappers for the passenger ordering portal. A passenger has no login;
// the device that placed an order holds a secret token (sent as x-order-token)
// that proves the order is theirs.

export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.error) || `Request failed (${status})`);
    this.status = status;
    this.body = body || {};
  }
}

async function request(method, url, { body, token } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers['x-order-token'] = token;

  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json);
  return json;
}

export function getHealthConditions() {
  return request('GET', '/api/health-conditions');
}

export function getSeatInfo(seatId) {
  return request('GET', `/api/seats/${encodeURIComponent(seatId)}`);
}

// Flight length is an admin-set property of the one flight this system
// represents, not a passenger choice — the server derives it itself and
// ignores any haul sent here, so it's not part of this request at all.
export function getPortalMenu({ seat, conditions, token }) {
  const query = new URLSearchParams({ seat, conditions: conditions.join(',') });
  return request('GET', `/api/portal/menu?${query}`, { token });
}

export function getFlightSettings() {
  return request('GET', '/api/flight-settings');
}

export function placeOrder(body, token) {
  return request('POST', '/api/orders', { body, token });
}

export function getMyOrder(seatId, token) {
  return request('GET', `/api/orders/seat/${encodeURIComponent(seatId)}`, { token });
}

// Picking a seat holds it for this device. Another device gets a 409.
export function claimSeat(seatId, token, passengerName) {
  return request('POST', `/api/seats/${encodeURIComponent(seatId)}/claim`, { body: { passengerName }, token });
}

export function releaseSeatClaim(seatId, token) {
  return request('DELETE', `/api/seats/${encodeURIComponent(seatId)}/claim`, { token }).catch(() => {});
}
