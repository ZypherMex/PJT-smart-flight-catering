const path = require('path');
const express = require('express');
const compression = require('compression');

const seatRoutes = require('./routes/seatRoutes');
const preferenceRoutes = require('./routes/preferenceRoutes');
const aircraftRoutes = require('./routes/aircraftRoutes');
const menuRoutes = require('./routes/menuRoutes');
const recommendationRoutes = require('./routes/recommendationRoutes');
const crewRoutes = require('./routes/crewRoutes');
const orderRoutes = require('./routes/orderRoutes');
const healthConditionRoutes = require('./routes/healthConditionRoutes');
const adminRoutes = require('./routes/adminRoutes');
const qrRoutes = require('./routes/qrRoutes');
const featureRoutes = require('./routes/featureRoutes');
const flightSettingsRoutes = require('./routes/flightSettingsRoutes');
const errorHandler = require('./middleware/errorHandler');
const HttpError = require('./utils/HttpError');

const app = express();

app.use(compression());
app.use(express.json({ limit: '100kb' }));

// Dish photos rarely change and are the heaviest thing on the page: let phones
// keep them for a day. Pages, scripts and styles are re-checked on each visit
// (cheap 304s) so edits show up straight away.
const WEB_DIR = path.join(__dirname, '..', 'WEB');
app.use('/images', express.static(path.join(WEB_DIR, 'images'), { maxAge: '1d' }));
app.use(express.static(WEB_DIR));

app.use('/api', crewRoutes);
app.use('/api', healthConditionRoutes);
app.use('/api', orderRoutes);
app.use('/api', adminRoutes);
app.use('/api', qrRoutes);
app.use('/api', featureRoutes);
app.use('/api', flightSettingsRoutes);
app.use('/api', seatRoutes);
app.use('/api', preferenceRoutes);
app.use('/api', aircraftRoutes);
app.use('/api', menuRoutes);
app.use('/api', recommendationRoutes);

// Unknown API addresses get a JSON error like every other API failure, not Express's HTML page.
app.use('/api', (req, res, next) => next(new HttpError(404, 'Unknown API address')));

app.use(errorHandler);

module.exports = app;
//This is is a NGL I REALLY WANNA PUSH ITcomment i hope nothing breaks while it is at it.