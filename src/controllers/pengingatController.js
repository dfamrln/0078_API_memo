const pool = require('../config/db');
const { ok, fail } = require('../utils/response');
const { isBlank, toId, toWaktu, bacaSearch } = require('../utils/validate');
const { isUnlocked } = require('../utils/unlock');

const MAKS_TAHUN = 10;
// selesai = dinonaktifkan pengguna atau waktunya sudah lewat (REQ-REM-3)
const KOLOM = `id, catatan_id, waktu_pengingat, keterangan, is_active,
  (NOT is_active OR waktu_pengingat <= NOW()) AS selesai`;
const PESAN_TERKUNCI = 'Catatan terkunci, verifikasi PIN terlebih dahulu';

// REQ-REM-2. Mengembalikan pesan kesalahan atau null.
function cekWaktu(waktu) {
  if (!waktu) return 'Waktu pengingat harus tanggal dan jam yang valid';
  if (waktu.getTime() <= Date.now()) return 'Waktu pengingat tidak boleh di masa lalu';
  if (waktu.getTime() > Date.now() + MAKS_TAHUN * 366 * 24 * 60 * 60 * 1000) {
    return `Waktu pengingat maksimal ${MAKS_TAHUN} tahun dari sekarang`;
  }
  return null;
}

function cekKeterangan(v) {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return 'Keterangan harus berupa teks';
  return v.trim().length > 100 ? 'Keterangan maksimal 100 karakter' : null;
}

// Pengingat beserta catatannya, hanya jika catatan milik user dan tidak di Sampah (REQ-OTO-4)
async function pengingatMilik(userId, id) {
  const { rows } = await pool.query(
    `SELECT p.id, p.catatan_id, p.waktu_pengingat, p.is_active, c.is_locked
       FROM pengingat p JOIN catatan c ON c.id = p.catatan_id
      WHERE p.id = $1 AND c.user_id = $2 AND c.deleted_at IS NULL`,
    [id, userId]
  );
  return rows[0] || null;
}

// GET /api/pengingat?search=  (REQ-REM-3, REQ-REM-6)
// Catatan terkunci: keterangan tidak dikirim dan tidak ikut dicari, hanya judulnya.
async function list(req, res) {
  const { error, pola } = bacaSearch(req.query);
  if (error) return fail(res, 400, error);
  const params = [req.user.id];
  let filter = '';
  if (pola) {
    params.push(pola);
    filter = 'AND (c.judul ILIKE $2 OR (NOT c.is_locked AND p.keterangan ILIKE $2))';
  }
  const { rows } = await pool.query(
    `SELECT p.id, p.catatan_id, c.judul AS judul_catatan, c.is_locked, p.waktu_pengingat,
            CASE WHEN c.is_locked THEN NULL ELSE p.keterangan END AS keterangan, p.is_active,
            (NOT p.is_active OR p.waktu_pengingat <= NOW()) AS selesai
       FROM pengingat p JOIN catatan c ON c.id = p.catatan_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL ${filter}
      ORDER BY p.waktu_pengingat, p.id`,
    params
  );
  return ok(res, 'Daftar pengingat', rows);
}

// POST /api/pengingat  (REQ-REM-1, REQ-REM-2)
async function create(req, res) {
  const { catatan_id: idKirim, waktu_pengingat: waktuKirim, keterangan } = req.body || {};
  const catatanId = toId(idKirim);
  const waktu = toWaktu(waktuKirim);
  const errors = {};
  if (!catatanId) errors.catatan_id = 'catatan_id wajib diisi';
  const eWaktu = cekWaktu(waktu);
  if (eWaktu) errors.waktu_pengingat = eWaktu;
  const eKet = cekKeterangan(keterangan);
  if (eKet) errors.keterangan = eKet;
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);

  const { rows: milik } = await pool.query(
    'SELECT is_locked FROM catatan WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL',
    [catatanId, req.user.id]
  );
  if (!milik.length) return fail(res, 404, 'Catatan tidak ditemukan');
  if (milik[0].is_locked && !isUnlocked(req, catatanId)) return fail(res, 400, PESAN_TERKUNCI);

  const { rows } = await pool.query(
    `INSERT INTO pengingat (catatan_id, waktu_pengingat, keterangan) VALUES ($1, $2, $3) RETURNING ${KOLOM}`,
    [catatanId, waktu, isBlank(keterangan) ? null : keterangan.trim()]
  );
  return ok(res, 'Pengingat berhasil dibuat', rows[0], 201);
}

// PUT /api/pengingat/:id  (REQ-REM-4): waktu, keterangan, dan/atau status aktif.
// Catatan terkunci: waktu dan status boleh diubah dari menu Pengingat, tetapi keterangan
// (yang disembunyikan) hanya boleh diubah setelah verifikasi PIN.
async function update(req, res) {
  const id = toId(req.params.id);
  const body = req.body || {};
  const p = id && (await pengingatMilik(req.user.id, id));
  if (!p) return fail(res, 404, 'Pengingat tidak ditemukan');
  const tertutup = p.is_locked && !isUnlocked(req, p.catatan_id);
  if (tertutup && body.keterangan !== undefined) return fail(res, 400, PESAN_TERKUNCI);

  const { waktu_pengingat: waktuKirim, keterangan, is_active: aktif } = body;
  const errors = {};
  if (waktuKirim === undefined && keterangan === undefined && aktif === undefined) {
    errors.waktu_pengingat = 'Kirim minimal salah satu: waktu_pengingat, keterangan, atau is_active';
  }
  if (aktif !== undefined && typeof aktif !== 'boolean') errors.is_active = 'is_active harus true atau false';
  const eKet = cekKeterangan(keterangan);
  if (eKet) errors.keterangan = eKet;
  // Waktu diperiksa jika diganti, dan juga saat pengingat lama diaktifkan kembali
  const waktu = waktuKirim !== undefined ? toWaktu(waktuKirim) : p.waktu_pengingat;
  if (waktuKirim !== undefined || aktif === true) {
    const eWaktu = cekWaktu(waktu);
    if (eWaktu) errors.waktu_pengingat = eWaktu;
  }
  if (Object.keys(errors).length) return fail(res, 400, 'Data tidak valid', errors);

  const { rows } = await pool.query(
    `UPDATE pengingat
        SET waktu_pengingat = $1, is_active = COALESCE($2, is_active),
            keterangan = CASE WHEN $3 THEN $4 ELSE keterangan END
      WHERE id = $5 RETURNING ${KOLOM}`,
    [waktu, aktif ?? null, keterangan !== undefined, isBlank(keterangan) ? null : keterangan.trim(), id]
  );
  if (!rows.length) return fail(res, 404, 'Pengingat tidak ditemukan');
  return ok(res, 'Pengingat berhasil diperbarui', tertutup ? { ...rows[0], keterangan: null } : rows[0]);
}

// DELETE /api/pengingat/:id  (REQ-REM-5)
async function remove(req, res) {
  const id = toId(req.params.id);
  const p = id && (await pengingatMilik(req.user.id, id));
  if (!p) return fail(res, 404, 'Pengingat tidak ditemukan');
  await pool.query('DELETE FROM pengingat WHERE id = $1', [id]);
  return ok(res, 'Pengingat dihapus', { id });
}

module.exports = { list, create, update, remove };
