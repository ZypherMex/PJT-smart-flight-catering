// Builds a throw-away database the same way API/server.js does at start-up, so
// unit tests can call the models directly without starting a web server.
// Require this FIRST in a test file: it points the app at a temp database before
// anything else opens a connection.
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catering-unit-'));
process.env.DATABASE_PATH = path.join(dir, 'unit.sqlite');

const seed = require('../../../API/db/seed');
const migrate = require('../../../API/db/migrate');

seed.migrateSeatPreferencesColumns();
seed.syncSeats();
seed.seedMenuIfEmpty();
seed.seedFlightSettingsIfMissing();
migrate.migrateFlightColumns();
migrate.migrateMenuColumns();
migrate.migrateOrderColumns();
migrate.backfillMenuCategories();
migrate.allowManyDishesPerCategory();
migrate.migrateCourseColumn();
migrate.addEmiratesMenuOnce();
seed.syncMenuImages();
migrate.syncPhotosByDishName();
migrate.seedHealthConditionsIfEmpty();
migrate.addWineCondition();
migrate.migrateSeatConditionsFromColumns();
migrate.capSeatConditionsOnce();
migrate.tagUnreviewedMenuItems();
migrate.retagSodiumOnce();
migrate.retagAllergensOnce();

module.exports = { dbPath: process.env.DATABASE_PATH };
