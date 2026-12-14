const jwt = require('jsonwebtoken');
const { fail } = require('../utils/response');

// REQ-OTO-3: semua endpoint kecuali register, login, dan refresh wajib access token
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [type, token] = header.split(' ');
  if (type !== 'Bearer' || !token) {
    return fail(res, 401, 'Silakan login terlebih dahulu');
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    req.user = { id: Number(payload.sub), role: payload.role };
    return next();
  } catch (err) {
    return fail(res, 401, 'Token tidak valid atau sudah kedaluwarsa');
  }
}

module.exports = { requireAuth };
