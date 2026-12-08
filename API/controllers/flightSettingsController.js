const { getFlightSettings, updateFlightSettings } = require('../models/flightSettingsModel');
const { emitMenuChanged } = require('../realtime/socket');
const HttpError = require('../utils/HttpError');

function getFlightSettingsHandler(req, res) {
  res.json(getFlightSettings());
}

function updateFlightSettingsHandler(req, res) {
  const body = req.body || {};
  if (body.haulLength !== undefined && typeof body.haulLength !== 'string') {
    throw new HttpError(400, '"haulLength" must be text');
  }
  if (body.menuLocked !== undefined && typeof body.menuLocked !== 'boolean') {
    throw new HttpError(400, '"menuLocked" must be true or false');
  }

  const settings = updateFlightSettings({ haulLength: body.haulLength, menuLocked: body.menuLocked, mealServices: body.mealServices });
  emitMenuChanged(); // every open passenger page re-checks the flight (haul + lock) and the menu
  res.json(settings);
}

module.exports = { getFlightSettingsHandler, updateFlightSettingsHandler };
