const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

// DATABASE_PATH lets automated tests (tests/e2e) point the server at a throwaway
// database instead of the real one. Unset in normal/production use.
const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, '..', '..', 'DATABASE', 'catering.sqlite');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));

module.exports = db;
