const { Pool, defaults, types } = require('pg');
require('dotenv').config();

// Kolom TIMESTAMP (tanpa zona) di Supabase berisi waktu UTC. Tanpa pengaturan ini driver pg
// menganggapnya waktu lokal laptop, sehingga jam yang tampil di aplikasi meleset 7 jam di WIB.
types.setTypeParser(types.builtins.TIMESTAMP, (v) => new Date(`${v.replace(' ', 'T')}Z`));
defaults.parseInputDatesAsUTC = true;

// Supabase mewajibkan SSL. Set DB_SSL=false hanya untuk PostgreSQL lokal.
const useSsl = process.env.DB_SSL !== 'false';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
  max: 5,
  // Koneksi yang menganggur ditutup lebih dulu sebelum diputus diam-diam oleh jaringan
  // (sering terjadi di hotspot/data seluler) atau oleh pooler Supabase.
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 15000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
});

// Koneksi menganggur yang terputus tidak boleh membuat server berhenti.
pool.on('error', (err) => {
  console.error('Koneksi database menganggur terputus:', err.message);
});

// Error jaringan saat membuka koneksi: aman untuk dicoba ulang karena query belum dijalankan.
const RETRY_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ECONNREFUSED', 'EAI_AGAIN']);
function bisaDicobaUlang(err) {
  return RETRY_CODES.has(err.code) ||
    /Connection terminated unexpectedly|secure TLS connection|timeout exceeded when trying to connect/i.test(err.message);
}

const connectAsli = pool.connect.bind(pool);
async function connectDenganUlang() {
  try {
    return await connectAsli();
  } catch (err) {
    if (!bisaDicobaUlang(err)) throw err;
    console.warn('Koneksi database gagal, mencoba ulang sekali:', err.message);
    await new Promise((r) => setTimeout(r, 500));
    return connectAsli();
  }
}

// Dipakai controller untuk transaksi (BEGIN ... COMMIT).
pool.connect = function connect(callback) {
  if (typeof callback === 'function') return connectAsli(callback);
  return connectDenganUlang();
};

// Dipakai controller untuk query tunggal.
pool.query = async function query(text, params) {
  const client = await connectDenganUlang();
  try {
    return await client.query(text, params);
  } finally {
    client.release();
  }
};

module.exports = pool;
