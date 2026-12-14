const { Pool } = require('pg');
require('dotenv').config();

// Supabase mewajibkan SSL. Set DB_SSL=false hanya untuk PostgreSQL lokal.
const useSsl = process.env.DB_SSL !== 'false';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
});

module.exports = pool;
