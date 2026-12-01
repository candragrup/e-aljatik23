# E-Aljatik v2.1 — Upgrade Kecepatan Antarmuka

Upgrade ini hanya menyangkut kecepatan. Fitur, tampilan, database, dan cara login tidak berubah.

## Hasil pengukuran

Pengukuran dilakukan di Chrome dengan CPU diperlambat 6× (setara HP kelas menengah), jeda server 1,5 detik per panggilan (setara Apps Script), dan data seukuran sekolah (±600 murid, ±13.000 baris absensi).

| Aktivitas | v2.0 | v2.1 |
| --- | --- | --- |
| Login sampai dashboard tampil | 5,1 detik | 3,3 detik |
| Membuka menu pertama kali (terlama) | 0,63 detik (Absensi) | 0,065 detik |
| Membuka menu pertama kali (rata-rata) | ±0,2 detik + kerangka loading | ±0,04 detik, tanpa kerangka |
| Membuka ulang aplikasi (data besar) | macet di kerangka loading | 0,24 detik |
| Ukuran data awal dari server | 8,9 MB | 5,5 MB |

## Apa yang diubah

**Di browser (frontend)**
1. **Pra-render menu.** Setelah dashboard tampil, menu lain digambar diam-diam saat browser sedang senggang. Jadi saat menu diklik, halamannya sudah siap dan tidak ada kerangka loading.
2. **Sinkron tanpa kedip.** Dulu, setiap kali data disegarkan (setelah menyimpan, atau beberapa detik setelah aplikasi dibuka), halaman yang sedang dilihat dihapus lalu digambar ulang dan posisi gulir kembali ke atas. Sekarang aplikasi hanya menggambar ulang bila data di server benar-benar berubah. Posisi gulir tetap di tempatnya, dan halaman tidak akan digambar ulang selama Anda sedang mengetik, ada jendela (modal) yang terbuka, atau draf nilai belum disimpan.
3. **Permintaan digabung.** Beberapa penyegaran yang terjadi berdekatan, misalnya saat menyimpan berkali-kali, digabung menjadi satu panggilan ke server.
4. **Login dalam satu panggilan.** Verifikasi PIN dan pengambilan data awal sekarang dilakukan dalam satu panggilan, bukan dua.
5. **Cache lokal di IndexedDB.** Sebelumnya cache disimpan di localStorage yang dibatasi ±5 MB. Kalau data sekolah sudah besar, cache gagal tersimpan sehingga aplikasi harus menunggu server setiap kali dibuka. IndexedDB tidak punya batas itu, dan proses menyimpannya tidak membuat layar tersendat.
6. **Animasi pindah menu** dipersingkat dari 200 ms menjadi 120 ms. Kartu yang berada di luar layar tidak dihitung tata letaknya, sehingga terasa lebih ringan di HP.
7. **Koneksi ke server Apps Script disiapkan lebih awal** (preconnect), jadi panggilan pertama lebih cepat.

**Di server (Kode.gs)**
1. **Baca cache massal.** Seluruh tabel diambil dari CacheService hanya dengan 2 panggilan, bukan ±50.
2. **Format data ringkas.** Nama kolom dikirim sekali per tabel, bukan diulang di setiap baris, sehingga ukurannya sekitar 40% lebih kecil. Setiap tabel juga diberi "sidik" (hash) agar browser tahu tabel mana yang berubah.
3. **Pemanasan cache (opsional, sangat disarankan).** Pemicu waktu setiap 5 menit menjaga semua tabel tetap ada di cache. Dengan begitu, login dan sinkronisasi hampir tidak perlu membaca Google Sheets, yang merupakan bagian paling lambat.

## Perbaikan yang ikut terbawa
- **Bug macet di kerangka loading.** Bila cache lokal kosong (misalnya setelah membersihkan data browser), kerangka loading dulu menimpa seluruh halaman sehingga aplikasi tidak bisa dipakai sampai login ulang. Bug ini sudah diperbaiki.
- **Keamanan `apiRefresh`.** Fungsi ini sebelumnya mengirim tabel mentah tanpa saringan peran, sehingga murid secara teknis bisa mengambil nilai seluruh siswa. Sekarang hanya admin dan pimpinan yang dapat memakainya. Aplikasi sendiri tidak memakai fungsi ini.
