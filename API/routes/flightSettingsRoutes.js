const express = require('express');
const { requireCrew } = require('../middleware/crewAuth');
const { getFlightSettingsHandler, updateFlightSettingsHandler } = require('../controllers/flightSettingsController');

const router = express.Router();

// Public: passengers need to read the current flight's haul length and lock
// state to know what to show. Only changing it is crew-only — same
// mixed-auth-on-one-path pattern already used by /api/orders.
router.get('/flight-settings', getFlightSettingsHandler);
router.put('/flight-settings', requireCrew, updateFlightSettingsHandler);

module.exports = router;
