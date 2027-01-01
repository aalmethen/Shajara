const { Pool } = require('pg');
require('dotenv').config({ path: __dirname + '/../.env' });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// A hosted database closes idle connections; the pool opens a new one when needed.
pool.on('error', (err) => {
  console.error('Idle database connection closed:', err.message);
});

module.exports = pool;
