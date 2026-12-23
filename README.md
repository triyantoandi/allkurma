# All Kurma Official Shop (Vercel)

Toko online + dashboard admin di `/admin`. Data (produk, pesanan, pengguna, dll.) dan foto/video disimpan di **Vercel Blob**.

## Susunan folder (harus sama persis di GitHub)
```
package.json  vercel.json  dev-server.js  README.md
api/      admin.js auth.js crud.js data.js orders.js upload.js
lib/      auth.js data.js db.js orders.js seed.js
admin/    app.html login.html
public/   index.html  img/ (30 gambar)
scripts/  build-check.js
```

## Memasang di Vercel
1. Unggah semua isi folder ini ke GitHub (susunan folder jangan berubah), lalu impor repositorinya di Vercel. Tidak perlu mengubah pengaturan build.
2. **Storage > Create > Blob**, buat store, lalu **Connect Project**. Variabel `BLOB_READ_WRITE_TOKEN` terisi otomatis.
3. **Settings > Environment Variables** (Production):
   - `ADMIN_PASSWORD` : kata sandi untuk login pertama
   - `SESSION_SECRET` : teks acak minimal 32 karakter. **Jangan diubah setelah dipakai** (nama file data di Blob diturunkan darinya).
   Variabel lain (Firebase, ADMIN_EMAIL, dll.) tidak dipakai dan boleh dihapus.
4. **Deployments > Redeploy**.

## Login pertama
Buka `https://domain-anda/admin`, username `admin`, kata sandi = nilai `ADMIN_PASSWORD`. Akun pemilik dibuat otomatis saat belum ada pengguna. Segera ganti kata sandi lewat tombol **Ganti kata sandi**, lalu tambah pengguna lain di menu **Pengguna & Hak Akses**.

Lupa kata sandi? Pemilik lain bisa mengaturnya ulang di menu **Pengguna & Hak Akses**. Jika satu-satunya pemilik lupa, file data pengguna di Blob harus dihapus oleh pengembang; setelah daftar pengguna kosong, login `admin` + `ADMIN_PASSWORD` berlaku lagi. Karena itu sebaiknya buat minimal dua akun pemilik.

## Keamanan
- Sesi: cookie `HttpOnly`, `SameSite=Strict`, `Secure`, berlaku 8 jam, ditandatangani HMAC. Setiap permintaan API dicek ulang ke daftar pengguna di server (akun dinonaktifkan atau kata sandi diganti = sesi langsung tidak sah).
- `/admin` dirender server: tanpa sesi hanya halaman login yang dikirim. Semua API admin menolak (401/403) tanpa sesi dan hak akses yang sesuai peran.
- Peran: Pemilik (semua), Admin (semua kecuali pengguna), Staf (produk, stok, pesanan), Pelihat (hanya melihat).
- Perlindungan CSRF (cek Origin + header khusus), pembatasan percobaan login, kata sandi di-hash (scrypt).
- Data di Blob disimpan dengan nama acak yang diturunkan dari `SESSION_SECRET`, tetapi Blob bersifat publik bagi yang tahu alamat persisnya. Jangan membocorkan `SESSION_SECRET`.

## Batasan yang perlu diketahui
- Pembatasan login dan jumlah pesanan per alamat IP disimpan di memori fungsi (bukan terpusat), jadi hanya perlindungan dasar.
- Menyimpan data memakai pola baca-ubah-tulis per file. Dua admin yang menyimpan data yang sama pada detik yang sama bisa saling menimpa. Pesanan baru memakai tulis-lalu-verifikasi agar tidak hilang.
- Pesanan dicatat saat pelanggan menekan tombol kirim ke WhatsApp. Pelanggan yang menyalin invoice tanpa menekan tombol tidak tercatat.
- Foto/video yang dihapus dari produk tetap ada di Blob.

## Menjalankan lokal
```
npm install
ADMIN_PASSWORD=sandi-anda SESSION_SECRET=teks-acak-panjang npm run dev
```
http://localhost:3000 dan http://localhost:3000/admin. Data lokal ada di `.data/`. `npm run check` memeriksa sintaks, berkas, rute `/admin`, dan semua modul API.
