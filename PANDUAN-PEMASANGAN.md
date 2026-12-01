# E-Aljatik v2.0 — Panduan Pemasangan (Backend GAS + Frontend GitHub Pages)

Versi ini memisahkan aplikasi menjadi dua bagian:

| Bagian | Isi | Tempat |
| --- | --- | --- |
| **Backend** | `backend/Kode.gs` (REST API JSON) | Proyek Google Apps Script yang sudah ada |
| **Frontend** | folder `frontend/` (`index.html`, `css/`, `js/`) | Repositori GitHub → GitHub Pages |

Database (Google Sheets), folder Drive, akun, PIN, dan seluruh data **tidak berubah**. Anda cukup mengganti kode, tidak perlu memindahkan data.

---

## Bagian A — Backend (Google Apps Script), ±10 menit

1. Buka proyek Apps Script E-Aljatik yang lama.
2. Ganti **seluruh isi** `Kode.gs` dengan isi `backend/Kode.gs`.
3. **Hapus** berkas HTML lama dari proyek Apps Script: `Index`, `Stylesheet`, `Aset`, `JavaScript`, `JavaScript2`. Backend baru tidak memakainya lagi. (Simpan cadangannya bila ingin.)
4. Pilih fungsi **`setupAppEnvironment`** → **Jalankan**. Aman diulang; data lama tidak tersentuh. Izinkan akses bila diminta (termasuk "terhubung ke layanan eksternal", dipakai untuk verifikasi login Google).
5. Klik **Terapkan → Deployment baru**:
   - Jenis: **Aplikasi web**
   - Jalankan sebagai: **Saya (pemilik skrip)**
   - Yang memiliki akses: **Siapa saja (Anyone)** ← wajib. Kalau dipilih "Siapa saja yang memiliki Akun Google", browser akan diarahkan ke halaman login Google dan aplikasi gagal terhubung.
6. Salin **URL aplikasi web** yang berakhiran `/exec`.
7. Uji: buka URL itu di browser. Harus tampil teks JSON seperti
   `{"success":true,...,"message":"API E-Aljatik aktif..."}`.

> **Penting saat memperbarui kode backend nanti:** gunakan **Terapkan → Kelola deployment → ✏️ Edit → Versi: Versi baru → Terapkan**. Cara ini menjaga URL `/exec` tetap sama, jadi frontend tidak perlu diubah. "Deployment baru" akan menghasilkan URL baru.

## Bagian B — Frontend (GitHub Pages), ±15 menit

1. Buka `frontend/js/config.js` dengan Notepad/VS Code, lalu ganti:
   ```js
   API_URL: 'https://script.google.com/macros/s/GANTI_DENGAN_ID_DEPLOYMENT_ANDA/exec'
   ```
   dengan URL `/exec` dari langkah A6. **Hanya berkas ini yang perlu diubah.**
2. Buat repositori baru di GitHub (**+ → New repository**), misalnya `e-aljatik`. Pilih **Public**, dan **jangan** centang README / .gitignore / license.
3. Buka terminal (Windows: Git Bash atau PowerShell), masuk ke folder `frontend`:
   ```bash
   cd "C:\lokasi\E-Aljatik-v2.0-API\frontend"
   git init
   git add .
   git commit -m "E-Aljatik v2.0"
   git branch -M main
   git remote add origin https://github.com/USERNAME/e-aljatik.git
   git push -u origin main
   ```
   Saat diminta *Password*, tempelkan **Personal Access Token** (bukan sandi GitHub). Buat di https://github.com/settings/tokens → *Generate new token (classic)* → centang **repo**. Tulisan token memang tidak tampil saat ditempel; itu normal.
4. Di GitHub: **Settings → Pages → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
5. Tunggu 1–2 menit. Aplikasi bisa dibuka di `https://USERNAME.github.io/e-aljatik/`.

> Jangan memakai tombol "Upload files" di web GitHub: folder `css/` dan `js/` bisa hilang sehingga tampilan polos. Kalau tetap ingin lewat web, seret **folder** `css` dan `js` utuh, bukan isinya.
> Folder `frontend` juga berisi berkas tersembunyi `.nojekyll`; biarkan ikut terunggah.

**Memperbarui frontend:** ubah berkas, lalu `git add .` → `git commit -m "keterangan"` → `git push`. Bila tampilan belum berubah, tekan **Ctrl+Shift+R**.

## Bagian C — Login Google (opsional)

Login dengan PIN langsung jalan. Tombol **"Masuk dengan Google Workspace"** hanya muncul setelah Anda mengaktifkannya:

1. Buka https://console.cloud.google.com/ → buat/pilih proyek → **APIs & Services → OAuth consent screen**: isi nama aplikasi, pilih *Internal* (bila sekolah memakai Google Workspace) atau *External*.
2. **Credentials → Create credentials → OAuth client ID → Web application**.
   - *Authorized JavaScript origins*: `https://USERNAME.github.io` (tanpa garis miring dan tanpa nama repo di belakang).
   - Simpan, lalu salin **Client ID** (berakhiran `.apps.googleusercontent.com`).
3. Di Apps Script: **⚙️ Setelan Proyek → Properti skrip → Tambah properti**: kunci `GOOGLE_CLIENT_ID`, nilai = Client ID tadi.
4. Muat ulang aplikasi. Tombol Google akan tampil di layar masuk staf.

Email Google yang dipakai harus sudah terdaftar di **Kelola Akun** dengan status aktif.

---

## Cara kerjanya (ringkas)

- **Komunikasi.** Setiap panggilan dikirim sebagai `POST` ke `/exec` dengan isi `{ fn: 'apiNama', args: [...] }`. Backend hanya menjalankan fungsi yang ada di daftar putih (`apiPeta_`), sehingga fungsi admin seperti `setupAppEnvironment` atau `bersihkanDataContoh` tidak bisa dipanggil dari internet.
- **CORS.** Frontend mengirim `Content-Type: text/plain`, sehingga browser tidak melakukan *preflight* `OPTIONS` (yang tidak didukung Apps Script). Balasan Apps Script sudah mengizinkan semua origin, jadi tidak perlu pengaturan tambahan.
- **Sesi & keamanan.** Sama seperti v1.1: PIN di-hash dengan salt, token sesi ditandatangani HMAC dan berlaku 8 jam, disimpan di `localStorage` browser, dan dikirim di setiap panggilan. Pengecekan peran (RBAC), pembatasan percobaan login, dan log aktivitas tetap dijalankan di server.
- **Login Google.** Karena aplikasi tidak lagi dibuka di domain Google, email pengguna tidak bisa dibaca otomatis. Sebagai gantinya, browser meminta izin lewat popup Google, lalu server memeriksa token itu langsung ke Google (harus diterbitkan untuk Client ID sekolah dan emailnya terverifikasi) sebelum mencocokkan dengan sheet Pengguna.
- **Unggah berkas.** Berkas dibaca di browser, dikirim sebagai Base64 di dalam POST, lalu disimpan ke Drive oleh backend. Batas ukuran tetap mengikuti `MAX_UPLOAD_MB` di Pengaturan (bawaan 10 MB).
- **Unduh Word/Excel.** Tetap dibuat di browser. Karena kode JavaScript sekarang berupa berkas `.js` biasa (bukan templat HtmlService), teks seperti `<?xml ...?>` tidak lagi bisa memicu layar putih.

## Pemecahan masalah

| Gejala | Penyebab & solusi |
| --- | --- |
| "Alamat API belum diatur" | `js/config.js` belum diisi URL `/exec`. |
| "Balasan server bukan JSON" | Deployment belum diatur **Siapa saja (Anyone)**, atau URL yang dipakai berakhiran `/dev`. |
| "Tidak dapat terhubung ke server" | Koneksi internet, atau URL `/exec` salah ketik. |
| Kotak merah "Berkas skrip tidak termuat: js/…" | Berkas itu tidak ikut terunggah ke GitHub. Periksa folder `js/` di repositori. |
| Tampilan polos tanpa warna | Folder `css/` tidak ada di repositori (biasanya karena unggah lewat web). |
| Tombol Google tidak muncul | `GOOGLE_CLIENT_ID` belum diisi di Properti skrip. |
| Popup Google: "origin not allowed" | Tambahkan `https://USERNAME.github.io` di *Authorized JavaScript origins*. |
| Perubahan backend tidak terasa | Deployment perlu **Versi baru** (lihat catatan di Bagian A). |

## Daftar berkas

```
backend/Kode.gs                         → tempel ke Apps Script
frontend/index.html                     → halaman utama
frontend/.nojekyll                      → mencegah GitHub memproses ulang berkas
frontend/css/style.css                  → gaya tampilan
frontend/css/aset.css                   → logo yayasan & foto sekolah (base64)
frontend/js/config.js                   → ISI URL API DI SINI
frontend/js/app.js                      → mesin aplikasi inti
frontend/js/app-js2a-profil-bk.js       → Profil sekolah, BK
frontend/js/app-js2b-uks.js             → Modul UKS
frontend/js/app-js2c-evaluasi-pengaturan.js
frontend/js/app-js2d-unduhan-logo-media.js
frontend/js/app-js2e-impor.js
```
