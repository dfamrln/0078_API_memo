const express = require('express');
const cors = require('cors');
const pool = require('./config/db');
const { ok, fail } = require('./utils/response');
const { sanitasi } = require('./middleware/sanitasi');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store'); // respons berisi data pribadi
  next();
});
app.use(express.json({ limit: '200kb' }));
app.use(sanitasi);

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
app.use('/api/pengingat', require('./routes/pengingatRoutes'));
app.use('/api/template', require('./routes/templateRoutes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
