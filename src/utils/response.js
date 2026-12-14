// Format respons seragam sesuai SRS Bab 4.4: { success, message, data }
function ok(res, message, data = null, status = 200) {
  return res.status(status).json({ success: true, message, data });
}

function fail(res, status, message, data = null) {
  return res.status(status).json({ success: false, message, data });
}

module.exports = { ok, fail };
