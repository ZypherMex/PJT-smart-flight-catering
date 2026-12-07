// The one flight this system represents right now. A single settings row —
// see schema.sql's flight_settings table and its own comment for why this
// isn't a multi-flight model.
const db = require('../db/connection');
const HttpError = require('../utils/HttpError');
const { HAUL_LENGTHS } = require('./orderModel');

function getFlightSettings() {
  const row = db.prepare('SELECT haul_length AS haulLength, menu_locked AS menuLocked FROM flight_settings WHERE id = 1').get();
  // seedFlightSettingsIfMissing() runs on every startup, so this should never
  // be missing — but default sensibly rather than crash if it somehow is.
  return row ? { haulLength: row.haulLength, menuLocked: !!row.menuLocked } : { haulLength: 'shortHaul', menuLocked: false };
}

function updateFlightSettings({ haulLength, menuLocked }) {
  const current = getFlightSettings();
  const nextHaul = haulLength === undefined ? current.haulLength : haulLength;
  const nextLocked = menuLocked === undefined ? current.menuLocked : !!menuLocked;

  if (!HAUL_LENGTHS.includes(nextHaul)) {
    throw new HttpError(400, `"haulLength" must be one of ${HAUL_LENGTHS.join(', ')}`);
  }

  db.prepare('UPDATE flight_settings SET haul_length = ?, menu_locked = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1')
    .run(nextHaul, nextLocked ? 1 : 0);

  return getFlightSettings();
}

module.exports = { getFlightSettings, updateFlightSettings };
