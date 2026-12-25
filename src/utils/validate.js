// Kumpulan aturan validasi yang dipakai semua controller.
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const ID_RE = /^[1-9]\d{0,9}$/;
const MAX_INT = 2147483647; // batas tipe INT/SERIAL PostgreSQL
const MAX_SEARCH = 100;

// Nama file lampiran dibuat aplikasi, contoh foto_1a2b.jpg. Tanpa "/", "\" atau ".."
// sehingga tidak bisa dipakai menunjuk file lain di perangkat (path traversal).
const LAMPIRAN_RE = /^[A-Za-z0-9_-]{1,200}\.(jpg|jpeg|png|webp|heic)$/;

// ISO 8601 lengkap dengan zona waktu, contoh 2026-12-20T09:00:00+07:00
const WAKTU_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(:(\d{2})(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

const isBlank = (v) => typeof v !== 'string' || v.trim() === '';
const isEmail = (v) => typeof v === 'string' && EMAIL_RE.test(v.trim());
const isHexColor = (v) => typeof v === 'string' && HEX_RE.test(v);
const isNamaLampiran = (v) => typeof v === 'string' && LAMPIRAN_RE.test(v);

// Hanya menerima bilangan bulat positif dalam rentang INT, selain itu null.
function toId(v) {
  if (typeof v !== 'number' && typeof v !== 'string') return null;
  if (!ID_RE.test(String(v))) return null;
  const n = Number(v);
  return n <= MAX_INT ? n : null;
}

// Mengembalikan Date jika valid, selain itu null. Tanggal mustahil (31 Februari) ditolak.
function toWaktu(v) {
  if (typeof v !== 'string') return null;
  const m = WAKTU_RE.exec(v);
  if (!m) return null;
  const [tahun, bulan, hari, jam, menit] = m.slice(1, 6).map(Number);
  const detik = Number(m[7] || 0);
  if (bulan < 1 || bulan > 12 || jam > 23 || menit > 59 || detik > 59) return null;
  if (hari < 1 || hari > new Date(Date.UTC(tahun, bulan, 0)).getUTCDate()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Membaca parameter ?search=. Hasil: { error } atau { pola } (null jika kosong).
// Karakter khusus LIKE (% _ \) di-escape agar dicari apa adanya, bukan sebagai wildcard.
function bacaSearch(query) {
  const v = query.search;
  if (v === undefined) return { pola: null };
  if (typeof v !== 'string') return { error: 'Parameter search harus berupa satu teks' };
  const s = v.trim();
  if (s.length > MAX_SEARCH) return { error: `Kata kunci maksimal ${MAX_SEARCH} karakter` };
  return { pola: s ? `%${s.replace(/[\\%_]/g, '\\$&')}%` : null };
}

module.exports = {
  isBlank, isEmail, isHexColor, isNamaLampiran, toId, toWaktu, bacaSearch, MAX_INT,
};
