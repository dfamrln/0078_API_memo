const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { ok, fail } = require('../utils/response');
const { isBlank, isEmail } = require('../utils/validate');
const {
  signAccessToken,
  signRefreshToken,
  hashToken,
  refreshExpiryDate,
} = require('../utils/token');

const SALT_ROUNDS = 10;
const MAX_PASSWORD_BYTES = 72; // batas bcrypt; sisa teks setelahnya diabaikan oleh bcrypt
// Dibandingkan saat email tidak terdaftar, supaya lama respons tidak membocorkan email mana yang ada
const HASH_PENGGANTI = bcrypt.hashSync('password-pengganti', SALT_ROUNDS);

// POST /api/auth/register  (REQ-AUTH-1, REQ-AUTH-2, REQ-AUTH-3, REQ-OTO-1)
async function register(req, res) {
  const { nama, email, password } = req.body || {};
  const errors = {};
  if (isBlank(nama)) errors.nama = 'Nama tidak boleh kosong';
  else if (nama.trim().length > 100) errors.nama = 'Nama maksimal 100 karakter';
  if (!isEmail(email)) errors.email = 'Format email tidak valid';
  else if (email.trim().length > 150) errors.email = 'Email maksimal 150 karakter';
  if (typeof password !== 'string' || password.length < 8) {
    errors.password = 'Password minimal 8 karakter';
  } else if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    errors.password = 'Password maksimal 72 karakter';
  }
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);

  const emailNorm = email.trim().toLowerCase();
  const exists = await pool.query('SELECT 1 FROM users WHERE email = $1', [emailNorm]);
  if (exists.rowCount) {
    return fail(res, 409, 'Email sudah terdaftar', { email: 'Email sudah terdaftar' });
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  // role tidak diterima dari klien: selalu memakai nilai bawaan 'user'
  const { rows } = await pool.query(
    `INSERT INTO users (nama, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, nama, email, role, created_at`,
    [nama.trim(), emailNorm, passwordHash]
  );
  return ok(res, 'Registrasi berhasil, silakan login', rows[0], 201);
}

// POST /api/auth/login  (REQ-AUTH-4, REQ-AUTH-5)
async function login(req, res) {
  const { email, password } = req.body || {};
  if (isBlank(email) || typeof password !== 'string' || password === '') {
    return fail(res, 400, 'Email dan password wajib diisi');
  }
  const { rows } = await pool.query(
    'SELECT id, nama, email, role, password_hash, pin_hash FROM users WHERE email = $1',
    [email.trim().toLowerCase()]
  );
  const user = rows[0];
  const cocok = await bcrypt.compare(password, user ? user.password_hash : HASH_PENGGANTI);
  if (!user || !cocok) return fail(res, 401, 'Email atau password salah');

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  await pool.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [user.id, hashToken(refreshToken), refreshExpiryDate()]
  );

  return ok(res, 'Login berhasil', {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
      hasPin: user.pin_hash !== null,
    },
  });
}

// POST /api/auth/refresh  (REQ-AUTH-7)
async function refresh(req, res) {
  const { refreshToken } = req.body || {};
  if (isBlank(refreshToken)) return fail(res, 400, 'Refresh token wajib diisi');

  let payload;
  try {
    payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    return fail(res, 401, 'Refresh token tidak valid atau sudah kedaluwarsa');
  }

  const { rows } = await pool.query(
    `SELECT u.id, u.role
       FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
      WHERE rt.token_hash = $1 AND rt.user_id = $2 AND rt.expires_at > NOW()`,
    [hashToken(refreshToken), Number(payload.sub)]
  );
  if (!rows.length) return fail(res, 401, 'Refresh token tidak valid atau sudah dicabut');

  return ok(res, 'Token diperbarui', { accessToken: signAccessToken(rows[0]) });
}

// POST /api/auth/logout  (REQ-AUTH-8)
async function logout(req, res) {
  const { refreshToken } = req.body || {};
  if (!isBlank(refreshToken)) {
    await pool.query('DELETE FROM refresh_tokens WHERE token_hash = $1 AND user_id = $2', [
      hashToken(refreshToken),
      req.user.id,
    ]);
  }
  // sekalian bersihkan token kedaluwarsa milik user ini
  await pool.query('DELETE FROM refresh_tokens WHERE user_id = $1 AND expires_at <= NOW()', [
    req.user.id,
  ]);
  return ok(res, 'Logout berhasil');
}

// GET /api/auth/me
async function me(req, res) {
  const { rows } = await pool.query(
    'SELECT id, nama, email, role, pin_hash, created_at FROM users WHERE id = $1',
    [req.user.id]
  );
  if (!rows.length) return fail(res, 401, 'Akun tidak ditemukan');
  const { pin_hash: pinHash, ...user } = rows[0];
  return ok(res, 'Data akun', { ...user, hasPin: pinHash !== null });
}

module.exports = { register, login, refresh, logout, me };
