const pool = require('../config/db');
const { ok, fail } = require('../utils/response');
const { isBlank, isHexColor, isNamaLampiran, toId, bacaSearch } = require('../utils/validate');
const { isUnlocked } = require('../utils/unlock');

const TIPE = ['teks', 'checklist'];
const STATUS = ['aktif', 'arsip', 'sampah'];
const MAX_ITEM = 200; // item checklist per permintaan
const MAX_LABEL = 50;

// Kolom daftar. Isi dan lampiran catatan terkunci tidak dikirim (REQ-LOCK-4).
const LIST_SELECT = `
  SELECT c.id, c.judul,
         CASE WHEN c.is_locked THEN NULL ELSE LEFT(c.isi, 200) END AS cuplikan,
         c.tipe, c.warna, c.is_pinned, c.is_archived, c.is_locked,
         (NOT c.is_locked AND c.lampiran IS NOT NULL) AS ada_lampiran,
         EXISTS (SELECT 1 FROM pengingat p WHERE p.catatan_id = c.id AND p.is_active
                    AND p.waktu_pengingat > NOW()) AS ada_pengingat,
         -- REQ-CHK-3: ringkasan "2 dari 5 selesai" (disembunyikan untuk catatan terkunci)
         CASE WHEN c.is_locked THEN NULL ELSE
           (SELECT COUNT(*)::int FROM checklist_item ci WHERE ci.catatan_id = c.id) END AS jumlah_item,
         CASE WHEN c.is_locked THEN NULL ELSE
           (SELECT COUNT(*)::int FROM checklist_item ci WHERE ci.catatan_id = c.id AND ci.is_checked) END AS item_selesai,
         c.deleted_at, c.created_at, c.updated_at,
         COALESCE((SELECT json_agg(json_build_object('id', l.id, 'nama', l.nama, 'warna', l.warna) ORDER BY l.nama)
                     FROM catatan_label cl JOIN label l ON l.id = cl.label_id
                    WHERE cl.catatan_id = c.id), '[]') AS label
    FROM catatan c`;

function validateCatatan(body) {
  const errors = {};
  const { judul, isi, tipe, warna, lampiran, label_ids: labelIds, checklist } = body;
  if (isBlank(judul)) errors.judul = 'Judul wajib diisi';
  else if (judul.trim().length > 100) errors.judul = 'Judul maksimal 100 karakter';
  if (isi !== undefined && isi !== null) {
    if (typeof isi !== 'string') errors.isi = 'Isi harus berupa teks';
    else if (isi.length > 5000) errors.isi = 'Isi maksimal 5.000 karakter';
  }
  if (tipe !== undefined && !TIPE.includes(tipe)) errors.tipe = "Tipe harus 'teks' atau 'checklist'";
  if (warna !== undefined && !isHexColor(warna)) errors.warna = 'Warna harus kode HEX, contoh #FFFFFF';
  // '' atau null berarti lampiran dihapus
  if (lampiran !== undefined && lampiran !== null && lampiran !== '' && !isNamaLampiran(lampiran)) {
    errors.lampiran = 'Nama file lampiran tidak valid';
  }
  for (const f of ['is_pinned', 'is_locked']) {
    if (body[f] !== undefined && typeof body[f] !== 'boolean') errors[f] = `${f} harus true atau false`;
  }
  if (labelIds !== undefined && (!Array.isArray(labelIds) || labelIds.length > MAX_LABEL || labelIds.some((x) => !toId(x)))) {
    errors.label_ids = 'label_ids harus berupa daftar id label';
  }
  if (checklist !== undefined) {
    if (Array.isArray(checklist) && checklist.length > MAX_ITEM) {
      errors.checklist = `Item checklist maksimal ${MAX_ITEM}`;
    } else if (!Array.isArray(checklist) || checklist.some((it) => !it || isBlank(it.teks) || it.teks.trim().length > 200)) {
      errors.checklist = 'Setiap item checklist wajib berisi teks maksimal 200 karakter';
    }
  }
  return errors;
}

// Pastikan semua label milik user yang sedang login (REQ-OTO-4)
async function checkLabels(client, userId, labelIds) {
  if (!labelIds || !labelIds.length) return true;
  const ids = [...new Set(labelIds.map(Number))];
  const { rows } = await client.query(
    'SELECT COUNT(*)::int AS n FROM label WHERE user_id = $1 AND id = ANY($2::int[])',
    [userId, ids]
  );
  return rows[0].n === ids.length;
}

async function setLabels(client, catatanId, labelIds) {
  await client.query('DELETE FROM catatan_label WHERE catatan_id = $1', [catatanId]);
  const ids = [...new Set((labelIds || []).map(Number))];
  if (ids.length) {
    await client.query(
      'INSERT INTO catatan_label (catatan_id, label_id) SELECT $1, UNNEST($2::int[])',
      [catatanId, ids]
    );
  }
}

async function hasPin(client, userId) {
  const { rows } = await client.query('SELECT pin_hash FROM users WHERE id = $1', [userId]);
  return rows.length > 0 && rows[0].pin_hash !== null;
}

async function findOwned(client, userId, id) {
  const { rows } = await client.query('SELECT * FROM catatan WHERE id = $1 AND user_id = $2', [id, userId]);
  return rows[0] || null;
}

// GET /api/catatan?search=&label=&status=aktif|arsip|sampah  (REQ-CAT-3, REQ-CAT-6, REQ-CAT-8, REQ-LBL-7)
async function list(req, res) {
  const status = req.query.status || 'aktif';
  if (!STATUS.includes(status)) return fail(res, 400, "Status harus 'aktif', 'arsip', atau 'sampah'");

  const where = ['c.user_id = $1'];
  const params = [req.user.id];
  if (status === 'aktif') where.push('c.deleted_at IS NULL AND c.is_archived = FALSE');
  if (status === 'arsip') where.push('c.deleted_at IS NULL AND c.is_archived = TRUE');
  if (status === 'sampah') where.push('c.deleted_at IS NOT NULL');

  if (req.query.label !== undefined) {
    const labelId = toId(req.query.label);
    if (!labelId) return fail(res, 400, 'Parameter label harus berupa id label');
    params.push(labelId);
    where.push(`EXISTS (SELECT 1 FROM catatan_label cl WHERE cl.catatan_id = c.id AND cl.label_id = $${params.length})`);
  }

  const { error, pola } = bacaSearch(req.query);
  if (error) return fail(res, 400, error);
  if (pola) {
    params.push(pola);
    const p = `$${params.length}`;
    // Catatan terkunci hanya dicocokkan pada judul (REQ-CAT-8)
    where.push(`(c.judul ILIKE ${p} OR (NOT c.is_locked AND (c.isi ILIKE ${p}
      OR EXISTS (SELECT 1 FROM checklist_item ci WHERE c.tipe = 'checklist' AND ci.catatan_id = c.id AND ci.teks ILIKE ${p}))))`);
  }

  const order = status === 'sampah' ? 'c.deleted_at DESC' : 'c.is_pinned DESC, c.updated_at DESC';
  const { rows } = await pool.query(`${LIST_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order}`, params);
  return ok(res, 'Daftar catatan', rows);
}

// GET /api/catatan/:id  (REQ-CAT-4, REQ-LOCK-4)
async function detail(req, res) {
  const id = toId(req.params.id);
  if (!id) return fail(res, 404, 'Catatan tidak ditemukan');
  const c = await findOwned(pool, req.user.id, id);
  if (!c) return fail(res, 404, 'Catatan tidak ditemukan');

  const label = await pool.query(
    `SELECT l.id, l.nama, l.warna FROM catatan_label cl JOIN label l ON l.id = cl.label_id
      WHERE cl.catatan_id = $1 ORDER BY l.nama`,
    [id]
  );
  const base = {
    id: c.id, judul: c.judul, tipe: c.tipe, warna: c.warna,
    is_pinned: c.is_pinned, is_archived: c.is_archived, is_locked: c.is_locked,
    deleted_at: c.deleted_at, created_at: c.created_at, updated_at: c.updated_at,
    label: label.rows,
  };

  // Catatan terkunci: isi hanya dikirim jika PIN sudah diverifikasi server
  if (c.is_locked && !isUnlocked(req, id)) {
    return ok(res, 'Catatan terkunci, verifikasi PIN untuk membuka', {
      ...base, terkunci: true, isi: null, lampiran: null, checklist: [], pengingat: [],
    });
  }

  const [checklist, pengingat] = await Promise.all([
    pool.query('SELECT id, teks, is_checked, urutan FROM checklist_item WHERE catatan_id = $1 ORDER BY urutan, id', [id]),
    pool.query(
      `SELECT id, catatan_id, waktu_pengingat, keterangan, is_active,
              (NOT is_active OR waktu_pengingat <= NOW()) AS selesai
         FROM pengingat WHERE catatan_id = $1 ORDER BY waktu_pengingat, id`,
      [id]
    ),
  ]);
  return ok(res, 'Detail catatan', {
    ...base, terkunci: false, isi: c.isi, lampiran: c.lampiran,
    checklist: checklist.rows, pengingat: pengingat.rows,
  });
}

// POST /api/catatan  (REQ-CAT-1, REQ-CAT-2)
async function create(req, res) {
  const body = req.body || {};
  const errors = validateCatatan(body);
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (!(await checkLabels(client, req.user.id, body.label_ids))) {
      await client.query('ROLLBACK');
      return fail(res, 400, 'Data tidak valid', { label_ids: 'Label tidak ditemukan' });
    }
    if (body.is_locked === true && !(await hasPin(client, req.user.id))) {
      await client.query('ROLLBACK');
      return fail(res, 400, 'Buat PIN terlebih dahulu sebelum mengunci catatan');
    }
    const { rows } = await client.query(
      `INSERT INTO catatan (user_id, judul, isi, tipe, warna, is_pinned, is_locked, lampiran)
       VALUES ($1, $2, $3, COALESCE($4, 'teks'), COALESCE($5, '#FFFFFF'), $6, $7, $8)
       RETURNING id`,
      [
        req.user.id, body.judul.trim(), body.isi ?? null, body.tipe, body.warna,
        body.is_pinned === true, body.is_locked === true, body.lampiran || null,
      ]
    );
    const id = rows[0].id;
    await setLabels(client, id, body.label_ids);
    if (Array.isArray(body.checklist)) {
      // Satu query untuk semua item agar tetap cepat (SRS Bab 5.1)
      await client.query(
        `INSERT INTO checklist_item (catatan_id, teks, is_checked, urutan)
         SELECT $1, t.teks, t.is_checked, t.nomor - 1
           FROM UNNEST($2::text[], $3::boolean[]) WITH ORDINALITY AS t(teks, is_checked, nomor)`,
        [id, body.checklist.map((it) => it.teks.trim()), body.checklist.map((it) => it.is_checked === true)]
      );
    }
    await client.query('COMMIT');
    return ok(res, 'Catatan berhasil dibuat', { id }, 201);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// PUT /api/catatan/:id  (REQ-CAT-5)
async function update(req, res) {
  const id = toId(req.params.id);
  const body = req.body || {};
  if (!id) return fail(res, 404, 'Catatan tidak ditemukan');
  const errors = validateCatatan(body);
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const c = await findOwned(client, req.user.id, id);
    if (!c || c.deleted_at) {
      await client.query('ROLLBACK');
      return fail(res, 404, 'Catatan tidak ditemukan');
    }
    if (c.is_locked && !isUnlocked(req, id)) {
      await client.query('ROLLBACK');
      return fail(res, 400, 'Catatan terkunci, verifikasi PIN terlebih dahulu');
    }
    if (!(await checkLabels(client, req.user.id, body.label_ids))) {
      await client.query('ROLLBACK');
      return fail(res, 400, 'Data tidak valid', { label_ids: 'Label tidak ditemukan' });
    }
    await client.query(
      `UPDATE catatan SET judul = $1, isi = $2, tipe = COALESCE($3, tipe), warna = COALESCE($4, warna),
              lampiran = CASE WHEN $7 THEN $5 ELSE lampiran END, updated_at = CURRENT_TIMESTAMP
        WHERE id = $6`,
      // lampiran hanya diubah jika dikirim (null = hapus lampiran), agar tidak terhapus tanpa sengaja
      [body.judul.trim(), body.isi ?? null, body.tipe, body.warna, body.lampiran || null, id,
        Object.prototype.hasOwnProperty.call(body, 'lampiran')]
    );
    if (body.label_ids !== undefined) await setLabels(client, id, body.label_ids);
    await client.query('COMMIT');
    return ok(res, 'Catatan berhasil diperbarui', { id });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// PATCH /api/catatan/:id/status  (REQ-CAT-6, REQ-CAT-7, REQ-LOCK-3)
const AKSI = {
  sematkan: 'is_pinned = TRUE',
  lepas_sematan: 'is_pinned = FALSE',
  arsipkan: 'is_archived = TRUE, is_pinned = FALSE',
  keluarkan_arsip: 'is_archived = FALSE',
  kunci: 'is_locked = TRUE',
  buka_kunci: 'is_locked = FALSE',
  sampah: 'deleted_at = CURRENT_TIMESTAMP, is_pinned = FALSE',
  pulihkan: 'deleted_at = NULL',
};

async function updateStatus(req, res) {
  const id = toId(req.params.id);
  const { aksi } = req.body || {};
  if (!id) return fail(res, 404, 'Catatan tidak ditemukan');
  if (typeof aksi !== 'string' || !Object.prototype.hasOwnProperty.call(AKSI, aksi)) {
    return fail(res, 400, `Aksi harus salah satu dari: ${Object.keys(AKSI).join(', ')}`);
  }
  const c = await findOwned(pool, req.user.id, id);
  if (!c) return fail(res, 404, 'Catatan tidak ditemukan');

  const diSampah = c.deleted_at !== null;
  if (aksi === 'pulihkan' && !diSampah) return fail(res, 400, 'Catatan tidak berada di Sampah');
  if (aksi !== 'pulihkan' && diSampah) return fail(res, 400, 'Pulihkan catatan dari Sampah terlebih dahulu');
  if (aksi === 'kunci' && !(await hasPin(pool, req.user.id))) {
    return fail(res, 400, 'Buat PIN terlebih dahulu sebelum mengunci catatan');
  }
  if (aksi === 'buka_kunci' && !isUnlocked(req, id)) {
    return fail(res, 400, 'Verifikasi PIN diperlukan untuk membuka kunci permanen');
  }

  await pool.query(`UPDATE catatan SET ${AKSI[aksi]}, updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [id]);
  return ok(res, 'Status catatan diperbarui', { id, aksi });
}

// DELETE /api/catatan/:id  hapus permanen dari Sampah (REQ-CAT-7)
async function remove(req, res) {
  const id = toId(req.params.id);
  if (!id) return fail(res, 404, 'Catatan tidak ditemukan');
  const c = await findOwned(pool, req.user.id, id);
  if (!c) return fail(res, 404, 'Catatan tidak ditemukan');
  if (!c.deleted_at) return fail(res, 400, 'Pindahkan catatan ke Sampah terlebih dahulu');
  // checklist_item, pengingat, dan catatan_label ikut terhapus (ON DELETE CASCADE)
  await pool.query('DELETE FROM catatan WHERE id = $1', [id]);
  // lampiran dikembalikan agar aplikasi menghapus file lokalnya
  return ok(res, 'Catatan dihapus permanen', { id, lampiran: c.lampiran });
}

module.exports = { list, detail, create, update, updateStatus, remove };
