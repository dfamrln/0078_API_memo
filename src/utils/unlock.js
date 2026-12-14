const jwt = require('jsonwebtoken');

// Token buka kunci berumur pendek yang diterbitkan setelah PIN diverifikasi server
// (POST /api/pin/verify, REQ-LOCK-7). Dikirim aplikasi lewat header X-Unlock-Token.
function isUnlocked(req) {
  const token = req.headers['x-unlock-token'];
  if (!token) return false;
  try {
    const p = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    return p.scope === 'unlock' && Number(p.sub) === req.user.id;
  } catch (err) {
    return false;
  }
}

module.exports = { isUnlocked };
