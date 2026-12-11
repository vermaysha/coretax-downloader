# Daftar periksa rilis

Dijalankan oleh maintainer sebelum menerbitkan draft GitHub Release (spec §13, §14). Salin hasilnya ke catatan rilis. Pakai akun sendiri di Coretax asli, dan hanya unduh dokumen (jangan ubah, batalkan, atau buat dokumen apa pun).

Versi: `vX.Y.Z` · Tanggal: · Browser dan versi:

## Sebelum rilis publik pertama (v0.x termasuk)

- [ ] Baca ketentuan penggunaan Coretax dan DJP tentang otomasi dan alat pihak ketiga. Bila dilarang, tunda penerbitan. Catatan:

## Paket

- [ ] File zip dari draft rilis, diekstrak, bisa dipasang dengan Load unpacked di Chrome dan di Brave tanpa galat di `chrome://extensions` / `brave://extensions`.
- [ ] Ikon dan nama "Unduh PDF Massal untuk Coretax" tampil; popup menampilkan kalimat bukan-afiliasi di bawah.

## Di Coretax asli (akun sendiri, hanya mengunduh)

- [ ] eBupot: Batch "Halaman ini saja" di satu halaman. Jumlah tersimpan:
- [ ] e-Faktur Pajak Keluaran: Batch "Semua hasil filter" atas filter yang hasilnya minimal 2 halaman. Jumlah tersimpan:
- [ ] e-Faktur Pajak Keluaran: Batch "Halaman ini saja". Jumlah tersimpan:
- [ ] e-Faktur Pajak Masukan: satu Batch. Jumlah tersimpan:
- [ ] Nama "per kolom" sekali: pilih kolom, cek pratinjau, cek nama file hasil.
- [ ] Hentikan Batch di tengah, buka lagi daftar yang sama, Lanjutkan Batch sebelumnya: tidak ada file yang hilang atau ganda.
- [ ] Sesi berakhir di tengah Batch (biarkan sesi habis atau logout di tab lain): catat apa yang dilakukan Coretax (status HTTP, halaman login, respons) dan apa yang ditampilkan extension. Catatan:
- [ ] Chrome: pilih folder, beri izin untuk setiap kunjungan (*Allow on every visit*), restart browser, jalankan Batch: akses folder masih ada tanpa ditanya lagi.
- [ ] Brave tanpa flag `file-system-access-api`: Batch memakai jalur Downloads, meminta izin `downloads`, menampilkan peringatan sekali, dan file masuk ke `Downloads/Coretax/<subfolder>`.
- [ ] Jumlah file di subfolder sama dengan `TotalRecords` (dikurangi baris tanpa dokumen dan duplikat yang dilaporkan) untuk Batch "Semua hasil filter".

## Setelah itu

- [ ] Hasil di atas disalin ke catatan rilis.
- [ ] Draft rilis diterbitkan secara manual.
