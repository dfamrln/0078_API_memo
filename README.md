# 0078_API_memo — REST API Aplikasi Memo

Backend REST API untuk aplikasi Android **Memo** (aplikasi catatan pribadi dengan kunci PIN).
Dibangun dengan **Node.js + Express.js** dan basis data **PostgreSQL di Supabase**.
Seluruh spesifikasi mengacu pada **SRS Memo v1.2**.

* Repositori aplikasi Android: [`0078_memo`](https://github.com/dfamrln/0078_memo)
* Repositori backend (ini): `0078_API_memo`

## Cara Menjalankan

1. Jalankan `database/schema.sql` (ada di repo `0078_memo`) di Supabase: **SQL Editor → New query → Run**.
2. Salin `.env.example` menjadi `.env`, lalu isi `DATABASE_URL` dan dua secret JWT. File `.env` tidak boleh di-commit.
3. Install dan jalankan:
   ```bash
   npm install
   npm run dev     # atau: npm start
   ```
4. Cek koneksi: `GET http://localhost:3000/api/health`.
   Dari emulator Android, alamat laptop adalah `http://10.0.2.2:3000/`.

## Format Respons (SRS Bab 4.4)

```json
{ "success": true, "message": "…", "data": … }
```
Kode status: 200, 201, 400 (validasi gagal), 401 (belum login / token tidak valid), 404 (data tidak ada atau milik pengguna lain), 409 (data sudah ada), 500.
Endpoint selain register, login, dan refresh wajib header `Authorization: Bearer <accessToken>`.

## Daftar Endpoint

| Metode | Endpoint | Fungsi | Status |
| :--- | :--- | :--- | :--- |
| GET | `/api/health` | Cek koneksi database | Selesai |
| POST | `/api/auth/register` | Daftar akun (`nama`, `email`, `password`) | Selesai |
| POST | `/api/auth/login` | Login → `accessToken` (15 menit) + `refreshToken` (7 hari) | Selesai |
| POST | `/api/auth/refresh` | Tukar `refreshToken` dengan access token baru | Selesai |
| POST | `/api/auth/logout` | Cabut `refreshToken` | Selesai |
| GET | `/api/auth/me` | Data akun yang login | Selesai |
| GET | `/api/catatan?search=&label=&status=aktif\|arsip\|sampah` | Daftar + cari + filter label (+ `jumlah_item`, `item_selesai`) | Selesai |
| GET | `/api/catatan/:id` | Detail catatan (isi terkunci disembunyikan) | Selesai |
| POST | `/api/catatan` | Buat catatan (+ `label_ids`, `checklist`) | Selesai |
| PUT | `/api/catatan/:id` | Ubah catatan | Selesai |
| PATCH | `/api/catatan/:id/status` | `aksi`: sematkan, lepas_sematan, arsipkan, keluarkan_arsip, kunci, buka_kunci, sampah, pulihkan | Selesai |
| DELETE | `/api/catatan/:id` | Hapus permanen (hanya dari Sampah) | Selesai |
| GET / POST | `/api/label` | Daftar (`?search=`, beserta `jumlah_catatan`) dan buat label | Selesai |
| PUT / DELETE | `/api/label/:id` | Ubah dan hapus label | Selesai |
| GET / POST | `/api/catatan/:id/checklist` | Item checklist | Selesai |
| PUT / DELETE | `/api/checklist/:id` | Item checklist | Selesai |
| GET / POST | `/api/pengingat` | Daftar (`?search=` judul catatan atau keterangan) dan buat pengingat (`catatan_id`, `waktu_pengingat`, `keterangan`) | Selesai |
| PUT / DELETE | `/api/pengingat/:id` | Ubah waktu/keterangan/`is_active` dan hapus pengingat | Selesai |
| POST | `/api/pin`, `/api/pin/verify` (`pin`, `catatan_id`), `/api/pin/reset` | PIN kunci catatan; token buka hanya berlaku untuk satu catatan | Selesai |
| GET / POST | `/api/template` | Daftar (`?search=` nama atau isi bawaan) dan buat template (`nama_template`, `judul_default`, `isi_default`, `warna`) | Selesai |
| GET / PUT / DELETE | `/api/template/:id` | Detail, ubah, dan hapus template | Selesai |

`waktu_pengingat` memakai format ISO 8601 dengan zona waktu, contoh `2026-12-27T09:00:00+07:00`.

## Keamanan dan Validasi

* Semua query memakai parameter (`$1`, `$2`, …); nilai dari pengguna tidak pernah digabung ke teks SQL.
* Semua input diperiksa tipe, panjang, dan formatnya. Data salah dijawab 400 beserta pesan per isian, data ganda 409.
* Karakter `%`, `_`, dan `\` pada `?search=` dicari apa adanya, tidak menjadi wildcard.
* Setiap data dicocokkan dengan `user_id` pemilik token; data milik pengguna lain dijawab 404.
* Token buka kunci (`X-Unlock-Token`) tidak bisa dipakai sebagai access token, dan sebaliknya.
* Password, PIN, dan detail error basis data tidak dicatat ke log atau dikirim ke klien.

## Struktur Folder

```
src/
├── app.js                  # konfigurasi Express dan daftar route
├── server.js               # menjalankan server
├── config/db.js            # koneksi PostgreSQL (Supabase)
├── middleware/             # auth (JWT), sanitasi input, dan error handler
├── controllers/            # logika tiap fitur
├── routes/                 # definisi endpoint
└── utils/                  # format respons, validasi, token
```

## Progress Mingguan

### Minggu 3 (26 November – 2 Desember 2026)
* Inisialisasi project Express.js, `.gitignore`, koneksi Supabase PostgreSQL, endpoint `/api/health`.

### Minggu 4 – 5 (3 – 16 Desember 2026) *(Gabungan Minggu 4 & 5)*
* Struktur folder (routes, controllers, middleware, utils) dan format respons seragam.
* Autentikasi: register, login, refresh token, logout, me, middleware JWT (REQ-AUTH, REQ-OTO).
* CRUDS catatan: daftar, detail, buat, ubah, status (pin, arsip, kunci, sampah, pulihkan), hapus permanen, pencarian (REQ-CAT).
* Perbaikan ubah catatan: lampiran tidak ikut terhapus jika tidak dikirim.
* CRUDS label: daftar dengan jumlah catatan, buat, ubah, hapus, pencarian, filter catatan per label (REQ-LBL).

### Minggu 6 (17 – 23 Desember 2026)
* Basis data dipindah ke project Supabase region Singapore (`ap-southeast-1`) agar respons lebih cepat.
* Koneksi database lebih tahan gangguan jaringan: keep-alive, koneksi menganggur ditutup lebih awal, dan satu kali coba ulang saat koneksi gagal dibuka.
* CRUDS item checklist: daftar dan cari item per catatan, tambah item di urutan terakhir, ubah teks/centang/urutan, hapus item, serta ringkasan `jumlah_item` dan `item_selesai` pada daftar catatan (REQ-CHK-1 s.d. 6).
* PIN kunci catatan: buat dan ubah PIN (hash bcrypt), verifikasi PIN yang menghasilkan `unlockToken` 5 menit untuk header `X-Unlock-Token`, dan reset PIN dengan password akun (REQ-LOCK-1, 2, 3, 7, 10).
* Perbaikan kunci catatan: token buka dari verifikasi PIN hanya berlaku untuk catatan yang dibuka (`catatan_id`), sehingga PIN untuk satu catatan tidak membuka catatan terkunci lain.

### Minggu 7 (24 – 30 Desember 2026)
* CRUDS template catatan: daftar, cari nama atau isi bawaan, detail, buat, ubah, hapus, dengan nama unik per pengguna (REQ-TPL-1 s.d. 6).
* CRUDS pengingat: daftar urut waktu terdekat, cari judul catatan atau keterangan, buat, ubah waktu/keterangan/status aktif, hapus; keterangan catatan terkunci disembunyikan (REQ-REM-1 s.d. 6).
* Validasi diperketat di semua endpoint: id di luar rentang, tipe data salah, karakter kontrol, body bukan objek, nama file lampiran, dan batas jumlah item; diuji dengan berbagai pola SQL injection.
* Perbaikan zona waktu kolom `TIMESTAMP` agar jam dibuat/diubah tidak meleset 7 jam.
