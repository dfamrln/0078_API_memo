const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { ok, fail } = require('../utils/response');
const { toId } = require('../utils/validate');

const SALT_ROUNDS = 10;
const POLA_PIN = /^\d{4,6}$/;
const UNLOCK_EXPIRES = '5m';

async function ambilUser(userId) {
  const { rows } = await pool.query('SELECT id, password_hash, pin_hash FROM users WHERE id = $1', [userId]);
  return rows[0] || null;
}

// POST /api/pin  (REQ-LOCK-1, REQ-LOCK-2)
// Membuat PIN: { pin }. Mengubah PIN: { pin_lama, pin }.
async function simpan(req, res) {
  const { pin, pin_lama: pinLama } = req.body || {};
  if (typeof pin !== 'string' || !POLA_PIN.test(pin)) {
    return fail(res, 400, 'Data tidak valid', { pin: 'PIN harus 4 sampai 6 digit angka' });
  }
  const user = await ambilUser(req.user.id);
  if (!user) return fail(res, 401, 'Akun tidak ditemukan');

  if (user.pin_hash) {
    if (typeof pinLama !== 'string' || pinLama === '') {
      return fail(res, 400, 'Data tidak valid', { pin_lama: 'Masukkan PIN lama' });
    }
    if (!(await bcrypt.compare(pinLama, user.pin_hash))) {
      return fail(res, 400, 'PIN salah', { pin_lama: 'PIN salah' });
    }
  }

  // PIN hanya disimpan sebagai hash bcrypt dan tidak pernah dikirim balik
  await pool.query('UPDATE users SET pin_hash = $1 WHERE id = $2', [await bcrypt.hash(pin, SALT_ROUNDS), req.user.id]);
  return ok(res, user.pin_hash ? 'PIN berhasil diubah' : 'PIN berhasil dibuat', { hasPin: true }, user.pin_hash ? 200 : 201);
}

// POST /api/pin/verify  { pin, catatan_id }  (REQ-LOCK-5, REQ-LOCK-7)
// PIN benar -> unlockToken berumur 5 menit, hanya untuk catatan_id tersebut, untuk header X-Unlock-Token.
// PIN salah -> 400 (bukan 401, agar aplikasi tidak mencoba refresh token).
async function verify(req, res) {
  const { pin } = req.body || {};
  const catatanId = toId(req.body && req.body.catatan_id);
  if (!catatanId) return fail(res, 400, 'Data tidak valid', { catatan_id: 'catatan_id wajib diisi' });
  const milik = await pool.query('SELECT 1 FROM catatan WHERE id = $1 AND user_id = $2', [catatanId, req.user.id]);
  if (!milik.rowCount) return fail(res, 404, 'Catatan tidak ditemukan');
  const user = await ambilUser(req.user.id);
  if (!user) return fail(res, 401, 'Akun tidak ditemukan');
  if (!user.pin_hash) return fail(res, 400, 'PIN belum dibuat');
  if (typeof pin !== 'string' || !(await bcrypt.compare(pin, user.pin_hash))) {
    return fail(res, 400, 'PIN salah', { pin: 'PIN salah' });
  }
  const unlockToken = jwt.sign({ sub: user.id, scope: 'unlock', cid: catatanId }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: UNLOCK_EXPIRES,
  });
  return ok(res, 'PIN benar', { unlockToken });
}

// POST /api/pin/reset  (REQ-LOCK-10): lupa PIN, verifikasi dengan password akun lalu hapus PIN lama.
async function reset(req, res) {
  const { password } = req.body || {};
  const user = await ambilUser(req.user.id);
  if (!user) return fail(res, 401, 'Akun tidak ditemukan');
  if (typeof password !== 'string' || !(await bcrypt.compare(password, user.password_hash))) {
    return fail(res, 400, 'Password salah', { password: 'Password salah' });
  }
  // Catatan tetap terkunci; pengguna membuat PIN baru untuk membukanya.
  await pool.query('UPDATE users SET pin_hash = NULL WHERE id = $1', [req.user.id]);
  return ok(res, 'PIN direset. Silakan buat PIN baru.', { hasPin: false });
}

module.exports = { simpan, verify, reset };
