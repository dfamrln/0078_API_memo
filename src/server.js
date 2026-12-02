const express = require('express');
const cors = require('cors');
require('dotenv').config();
const pool = require('./config/db');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({
      success: true,
      message: 'API Memo & Supabase PostgreSQL terhubung',
      data: null,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Gagal terhubung ke database',
      data: null,
    });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server Memo API berjalan di port ${PORT}`);
});