const { fail } = require('../utils/response');

function notFound(req, res) {
  return fail(res, 404, 'Endpoint tidak ditemukan');
}

// Pesan untuk pelanggaran UNIQUE yang lolos pengecekan awal (dua request bersamaan).
const PESAN_UNIK = {
  users: ['email', 'Email sudah terdaftar'],
  label: ['nama', 'Nama label sudah dipakai'],
  template_catatan: ['nama_template', 'Nama template sudah dipakai'],
};

// 22xxx = data tidak cocok dengan tipe kolom, 23502/23514 = melanggar NOT NULL/CHECK
const KODE_DATA_SALAH = new Set(['22001', '22003', '22007', '22008', '22021', '22P02', '22P05', '23502', '23514']);

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') return fail(res, 400, 'Format JSON tidak valid');
  if (err.type === 'entity.too.large') return fail(res, 400, 'Data yang dikirim terlalu besar');
  if (err.status >= 400 && err.status < 500) return fail(res, 400, 'Permintaan tidak valid');

  if (err.code === '23505') {
    const [field, pesan] = PESAN_UNIK[err.table] || [null, 'Data sudah ada'];
    return fail(res, 409, pesan, field ? { [field]: pesan } : null);
  }
  if (err.code === '23503') return fail(res, 404, 'Data terkait tidak ditemukan');
  if (KODE_DATA_SALAH.has(err.code)) return fail(res, 400, 'Data tidak valid');

  // Detail error hanya dicatat di server, tidak dikirim ke klien. Isi request tidak dicatat
  // karena dapat berisi password atau PIN (SRS Bab 5.3).
  console.error(`[${req.method} ${req.path}]`, err.code || '', err.message);
  return fail(res, 500, 'Terjadi kesalahan pada server');
}

module.exports = { notFound, errorHandler };
