const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), override: true });

const { Pool } = require('pg');

const connectionString = (process.env.DATABASE_URL || '').trim();

const pool = connectionString
  ? new Pool({
      connectionString,
      ssl:
        connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
          ? false
          : { rejectUnauthorized: false },
    })
  : null;

async function initDatabase() {
  if (!pool) {
    console.warn('[DB] DATABASE_URL not set in backend/.env — using in-memory fallback.');
    return false;
  }

  try {
    await pool.query('SELECT 1');
    console.log('[DB] Connected to PostgreSQL successfully.');
    return true;
  } catch (err) {
    console.error('[DB] PostgreSQL connection failed — using in-memory fallback:', err.message);
    return false;
  }
}

module.exports = {
  pool,
  initDatabase,
};