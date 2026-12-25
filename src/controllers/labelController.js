const pool = require('../config/db');
const { ok, fail } = require('../utils/response');
const { isBlank, isHexColor, toId, bacaSearch } = require('../utils/validate');

function validateLabel(body) {
  const errors = {};
  if (isBlank(body.nama)) errors.nama = 'Nama label wajib diisi';
  else if (body.nama.trim().length > 30) errors.nama = 'Nama label maksimal 30 karakter';
  if (body.warna !== undefined && !isHexColor(body.warna)) errors.warna = 'Warna harus kode HEX, contoh #9E9E9E';
  return errors;
}

async function namaDipakai(userId, nama, exceptId = 0) {
  const { rowCount } = await pool.query(
    'SELECT 1 FROM label WHERE user_id = $1 AND LOWER(nama) = LOWER($2) AND id <> $3',
    [userId, nama.trim(), exceptId]
  );
  return rowCount > 0;
}

// GET /api/label?search=  (REQ-LBL-3, REQ-LBL-6)
async function list(req, res) {
  const params = [req.user.id];
  let filter = '';
  const { error, pola } = bacaSearch(req.query);
  if (error) return fail(res, 400, error);
  if (pola) {
    params.push(pola);
    filter = 'AND l.nama ILIKE $2';
  }
  const { rows } = await pool.query(
    `SELECT l.id, l.nama, l.warna,
            (SELECT COUNT(*)::int FROM catatan_label cl JOIN catatan c ON c.id = cl.catatan_id
              WHERE cl.label_id = l.id AND c.deleted_at IS NULL) AS jumlah_catatan
       FROM label l
      WHERE l.user_id = $1 ${filter}
      ORDER BY l.nama`,
    params
  );
  return ok(res, 'Daftar label', rows);
}

// POST /api/label  (REQ-LBL-1, REQ-LBL-2)
async function create(req, res) {
  const body = req.body || {};
  const errors = validateLabel(body);
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);
  if (await namaDipakai(req.user.id, body.nama)) {
    return fail(res, 409, 'Nama label sudah dipakai', { nama: 'Nama label sudah dipakai' });
  }
  const { rows } = await pool.query(
    `INSERT INTO label (user_id, nama, warna) VALUES ($1, $2, COALESCE($3, '#9E9E9E'))
     RETURNING id, nama, warna`,
    [req.user.id, body.nama.trim(), body.warna]
  );
  return ok(res, 'Label berhasil dibuat', rows[0], 201);
}

// PUT /api/label/:id  (REQ-LBL-4)
async function update(req, res) {
  const id = toId(req.params.id);
  const body = req.body || {};
  if (!id) return fail(res, 404, 'Label tidak ditemukan');
  const errors = validateLabel(body);
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);
  const own = await pool.query('SELECT 1 FROM label WHERE id = $1 AND user_id = $2', [id, req.user.id]);
  if (!own.rowCount) return fail(res, 404, 'Label tidak ditemukan');
  if (await namaDipakai(req.user.id, body.nama, id)) {
    return fail(res, 409, 'Nama label sudah dipakai', { nama: 'Nama label sudah dipakai' });
  }
  const { rows } = await pool.query(
    'UPDATE label SET nama = $1, warna = COALESCE($2, warna) WHERE id = $3 RETURNING id, nama, warna',
    [body.nama.trim(), body.warna, id]
  );
  return ok(res, 'Label berhasil diperbarui', rows[0]);
}

// DELETE /api/label/:id  (REQ-LBL-5) hanya melepas label dari catatan
async function remove(req, res) {
  const id = toId(req.params.id);
  if (!id) return fail(res, 404, 'Label tidak ditemukan');
  const { rowCount } = await pool.query('DELETE FROM label WHERE id = $1 AND user_id = $2', [id, req.user.id]);
  if (!rowCount) return fail(res, 404, 'Label tidak ditemukan');
  return ok(res, 'Label dihapus', { id });
}

module.exports = { list, create, update, remove };
