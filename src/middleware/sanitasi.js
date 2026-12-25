const { fail } = require('../utils/response');

// Karakter NUL tidak bisa disimpan PostgreSQL dan memotong teks pada bcrypt.
// Karakter kontrol lain (kecuali tab dan baris baru) tidak pernah sah pada isian pengguna.
// eslint-disable-next-line no-control-regex
const KONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const MAX_KEDALAMAN = 5;

function mengandungKontrol(v, kedalaman = 0) {
  if (typeof v === 'string') return KONTROL_RE.test(v);
  if (v === null || typeof v !== 'object') return false;
  if (kedalaman >= MAX_KEDALAMAN) return true;
  return Object.entries(v).some(([k, x]) => KONTROL_RE.test(k) || mengandungKontrol(x, kedalaman + 1));
}

// Pemeriksaan pertama untuk semua request sebelum masuk ke controller.
function sanitasi(req, res, next) {
  if (req.body !== undefined && (req.body === null || typeof req.body !== 'object' || Array.isArray(req.body))) {
    return fail(res, 400, 'Body harus berupa objek JSON');
  }
  if (mengandungKontrol(req.body) || mengandungKontrol(req.query)) {
    return fail(res, 400, 'Data mengandung karakter yang tidak diizinkan');
  }
  return next();
}

module.exports = { sanitasi };
