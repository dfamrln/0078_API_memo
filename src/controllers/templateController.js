const pool = require('../config/db');
const { ok, fail } = require('../utils/response');
const { isBlank, isHexColor, toId, bacaSearch } = require('../utils/validate');

const KOLOM = 'id, nama_template, judul_default, isi_default, warna';
const kosongKeNull = (v) => (isBlank(v) ? null : v);

// REQ-TPL-2
function validateTemplate(body) {
  const errors = {};
  const { nama_template: nama, judul_default: judul, isi_default: isi, warna } = body;
  if (isBlank(nama)) errors.nama_template = 'Nama template wajib diisi';
  else if (nama.trim().length > 50) errors.nama_template = 'Nama template maksimal 50 karakter';
  if (judul !== undefined && judul !== null) {
    if (typeof judul !== 'string') errors.judul_default = 'Judul bawaan harus berupa teks';
    else if (judul.trim().length > 100) errors.judul_default = 'Judul bawaan maksimal 100 karakter';
  }
  if (isi !== undefined && isi !== null) {
    if (typeof isi !== 'string') errors.isi_default = 'Isi bawaan harus berupa teks';
    else if (isi.length > 5000) errors.isi_default = 'Isi bawaan maksimal 5.000 karakter';
  }
  if (warna !== undefined && !isHexColor(warna)) errors.warna = 'Warna harus kode HEX, contoh #FFFFFF';
  return errors;
}

async function namaDipakai(userId, nama, exceptId = 0) {
  const { rowCount } = await pool.query(
    'SELECT 1 FROM template_catatan WHERE user_id = $1 AND LOWER(nama_template) = LOWER($2) AND id <> $3',
    [userId, nama.trim(), exceptId]
  );
  return rowCount > 0;
}

const gagalNama = (res) => fail(res, 409, 'Nama template sudah dipakai', { nama_template: 'Nama template sudah dipakai' });

// GET /api/template?search=  (REQ-TPL-3, REQ-TPL-6)
async function list(req, res) {
  const { error, pola } = bacaSearch(req.query);
  if (error) return fail(res, 400, error);
  const params = [req.user.id];
  let filter = '';
  if (pola) {
    params.push(pola);
    filter = 'AND (nama_template ILIKE $2 OR isi_default ILIKE $2)';
  }
  const { rows } = await pool.query(
    `SELECT ${KOLOM} FROM template_catatan WHERE user_id = $1 ${filter} ORDER BY LOWER(nama_template), id`,
    params
  );
  return ok(res, 'Daftar template', rows);
}

// GET /api/template/:id  (REQ-TPL-3)
async function detail(req, res) {
  const id = toId(req.params.id);
  if (!id) return fail(res, 404, 'Template tidak ditemukan');
  const { rows } = await pool.query(
    `SELECT ${KOLOM} FROM template_catatan WHERE id = $1 AND user_id = $2`,
    [id, req.user.id]
  );
  if (!rows.length) return fail(res, 404, 'Template tidak ditemukan');
  return ok(res, 'Detail template', rows[0]);
}

// POST /api/template  (REQ-TPL-1, REQ-TPL-2)
async function create(req, res) {
  const body = req.body || {};
  const errors = validateTemplate(body);
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);
  if (await namaDipakai(req.user.id, body.nama_template)) return gagalNama(res);
  const { rows } = await pool.query(
    `INSERT INTO template_catatan (user_id, nama_template, judul_default, isi_default, warna)
     VALUES ($1, $2, $3, $4, COALESCE($5, '#FFFFFF')) RETURNING ${KOLOM}`,
    [req.user.id, body.nama_template.trim(), kosongKeNull(body.judul_default)?.trim() ?? null,
      kosongKeNull(body.isi_default), body.warna]
  );
  return ok(res, 'Template berhasil dibuat', rows[0], 201);
}

// PUT /api/template/:id  (REQ-TPL-4): semua isian diganti
async function update(req, res) {
  const id = toId(req.params.id);
  const body = req.body || {};
  if (!id) return fail(res, 404, 'Template tidak ditemukan');
  const errors = validateTemplate(body);
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);
  const milik = await pool.query('SELECT 1 FROM template_catatan WHERE id = $1 AND user_id = $2', [id, req.user.id]);
  if (!milik.rowCount) return fail(res, 404, 'Template tidak ditemukan');
  if (await namaDipakai(req.user.id, body.nama_template, id)) return gagalNama(res);
  const { rows } = await pool.query(
    `UPDATE template_catatan
        SET nama_template = $1, judul_default = $2, isi_default = $3, warna = COALESCE($4, warna)
      WHERE id = $5 AND user_id = $6 RETURNING ${KOLOM}`,
    [body.nama_template.trim(), kosongKeNull(body.judul_default)?.trim() ?? null,
      kosongKeNull(body.isi_default), body.warna, id, req.user.id]
  );
  if (!rows.length) return fail(res, 404, 'Template tidak ditemukan');
  return ok(res, 'Template berhasil diperbarui', rows[0]);
}

// DELETE /api/template/:id  (REQ-TPL-5): catatan yang dibuat dari template tidak terpengaruh
async function remove(req, res) {
  const id = toId(req.params.id);
  if (!id) return fail(res, 404, 'Template tidak ditemukan');
  const { rowCount } = await pool.query('DELETE FROM template_catatan WHERE id = $1 AND user_id = $2', [id, req.user.id]);
  if (!rowCount) return fail(res, 404, 'Template tidak ditemukan');
  return ok(res, 'Template dihapus', { id });
}

module.exports = { list, detail, create, update, remove };
