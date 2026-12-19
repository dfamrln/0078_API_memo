const express = require('express');
const cors = require('cors');
const pool = require('./config/db');
const { ok, fail } = require('./utils/response');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return ok(res, 'API Memo & Supabase PostgreSQL terhubung');
  } catch (err) {
    return fail(res, 500, 'Gagal terhubung ke database');
  }
});

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api', require('./routes/checklistRoutes'));
app.use('/api/catatan', require('./routes/catatanRoutes'));
app.use('/api/label', require('./routes/labelRoutes'));
app.use('/api/pin', require('./routes/pinRoutes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
