const pool = require('../config/db');
const { ok, fail } = require('../utils/response');
const { isBlank, toId, bacaSearch, MAX_INT } = require('../utils/validate');
const { isUnlocked } = require('../utils/unlock');

const KOLOM = 'id, catatan_id, teks, is_checked, urutan';

// Catatan milik user (REQ-OTO-4). Mengembalikan null jika tidak ada / milik user lain.
async function catatanMilik(userId, catatanId) {
  const { rows } = await pool.query(
    'SELECT id, tipe, is_locked, deleted_at FROM catatan WHERE id = $1 AND user_id = $2',
    [catatanId, userId]
  );
  return rows[0] || null;
}

// Item beserta catatannya, hanya jika catatan milik user.
async function itemMilik(userId, itemId) {
  const { rows } = await pool.query(
    `SELECT ci.id, ci.catatan_id, c.is_locked, c.deleted_at
       FROM checklist_item ci JOIN catatan c ON c.id = ci.catatan_id
      WHERE ci.id = $1 AND c.user_id = $2`,
    [itemId, userId]
  );
  return rows[0] || null;
}

function validasiTeks(teks) {
  if (isBlank(teks)) return 'Teks item wajib diisi';
  if (teks.trim().length > 200) return 'Teks item maksimal 200 karakter';
  return null;
}

async function sentuhCatatan(catatanId) {
  await pool.query('UPDATE catatan SET updated_at = CURRENT_TIMESTAMP WHERE id = $1', [catatanId]);
}

// GET /api/catatan/:id/checklist?search=  (REQ-CHK-3, REQ-CHK-6)
async function list(req, res) {
  const catatanId = toId(req.params.id);
  const c = catatanId && (await catatanMilik(req.user.id, catatanId));
  if (!c) return fail(res, 404, 'Catatan tidak ditemukan');
  if (c.is_locked && !isUnlocked(req, catatanId)) return fail(res, 400, 'Catatan terkunci, verifikasi PIN terlebih dahulu');

  const params = [catatanId];
  let filter = '';
  const { error, pola } = bacaSearch(req.query);
  if (error) return fail(res, 400, error);
  if (pola) {
    params.push(pola);
    filter = 'AND teks ILIKE $2';
  }
  const { rows } = await pool.query(
    `SELECT ${KOLOM} FROM checklist_item WHERE catatan_id = $1 ${filter} ORDER BY urutan, id`,
    params
  );
  return ok(res, 'Daftar item checklist', rows);
}

// POST /api/catatan/:id/checklist  (REQ-CHK-1, REQ-CHK-2)
async function create(req, res) {
  const catatanId = toId(req.params.id);
  const c = catatanId && (await catatanMilik(req.user.id, catatanId));
  if (!c || c.deleted_at) return fail(res, 404, 'Catatan tidak ditemukan');
  if (c.tipe !== 'checklist') return fail(res, 400, 'Item hanya bisa ditambahkan pada catatan bertipe checklist');
  if (c.is_locked && !isUnlocked(req, catatanId)) return fail(res, 400, 'Catatan terkunci, verifikasi PIN terlebih dahulu');

  const { teks } = req.body || {};
  const error = validasiTeks(teks);
  if (error) return fail(res, 400, 'Data tidak valid', { teks: error });

  // Item baru muncul di bagian bawah daftar
  const { rows } = await pool.query(
    `INSERT INTO checklist_item (catatan_id, teks, urutan)
     VALUES ($1, $2, (SELECT COALESCE(MAX(urutan), -1) + 1 FROM checklist_item WHERE catatan_id = $1))
     RETURNING ${KOLOM}`,
    [catatanId, teks.trim()]
  );
  await sentuhCatatan(catatanId);
  return ok(res, 'Item ditambahkan', rows[0], 201);
}

// PUT /api/checklist/:id  (REQ-CHK-4): ubah teks, centang, atau urutan
async function update(req, res) {
  const id = toId(req.params.id);
  const item = id && (await itemMilik(req.user.id, id));
  if (!item || item.deleted_at) return fail(res, 404, 'Item tidak ditemukan');
  if (item.is_locked && !isUnlocked(req, item.catatan_id)) return fail(res, 400, 'Catatan terkunci, verifikasi PIN terlebih dahulu');

  const { teks, is_checked: isChecked, urutan } = req.body || {};
  const errors = {};
  if (teks !== undefined) {
    const e = validasiTeks(teks);
    if (e) errors.teks = e;
  }
  if (isChecked !== undefined && typeof isChecked !== 'boolean') errors.is_checked = 'is_checked harus true atau false';
  if (urutan !== undefined && !(Number.isInteger(urutan) && urutan >= 0 && urutan <= MAX_INT)) errors.urutan = 'Urutan harus bilangan bulat 0 atau lebih';
  if (teks === undefined && isChecked === undefined && urutan === undefined) {
    errors.teks = 'Kirim minimal salah satu: teks, is_checked, atau urutan';
  }
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);

  const { rows } = await pool.query(
    `UPDATE checklist_item
        SET teks = COALESCE($1, teks), is_checked = COALESCE($2, is_checked), urutan = COALESCE($3, urutan)
      WHERE id = $4
      RETURNING ${KOLOM}`,
    [teks === undefined ? null : teks.trim(), isChecked ?? null, urutan ?? null, id]
  );
  await sentuhCatatan(item.catatan_id);
  return ok(res, 'Item diperbarui', rows[0]);
}

// DELETE /api/checklist/:id  (REQ-CHK-5)
async function remove(req, res) {
  const id = toId(req.params.id);
  const item = id && (await itemMilik(req.user.id, id));
  if (!item || item.deleted_at) return fail(res, 404, 'Item tidak ditemukan');
  if (item.is_locked && !isUnlocked(req, item.catatan_id)) return fail(res, 400, 'Catatan terkunci, verifikasi PIN terlebih dahulu');
  await pool.query('DELETE FROM checklist_item WHERE id = $1', [id]);
  await sentuhCatatan(item.catatan_id);
  return ok(res, 'Item dihapus', { id });
}

module.exports = { list, create, update, remove };
