const jwt = require('jsonwebtoken');

// Token buka kunci berumur pendek yang diterbitkan setelah PIN diverifikasi server
// (POST /api/pin/verify, REQ-LOCK-7). Dikirim aplikasi lewat header X-Unlock-Token.
// Token hanya berlaku untuk catatan yang dibuka (cid), sehingga PIN untuk catatan A
// tidak bisa dipakai membuka catatan B.
function isUnlocked(req, catatanId) {
  const token = req.headers['x-unlock-token'];
  if (!token) return false;
  try {
    const p = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
    return p.scope === 'unlock' && Number(p.sub) === req.user.id && Number(p.cid) === Number(catatanId);
  } catch (err) {
    return false;
  }
}

module.exports = { isUnlocked };
