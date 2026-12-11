# Kebijakan Privasi: Unduh PDF Massal untuk Coretax

Extension ini tidak dibuat, tidak berafiliasi dengan, dan tidak didukung oleh Direktorat Jenderal Pajak.

Ringkasnya: extension ini bekerja hanya di halaman Coretax, di perangkat Anda sendiri. Extension ini tidak punya server, tidak memakai analitik, dan tidak membuat permintaan jaringan sendiri. Semua permintaan ke Coretax tetap dibuat oleh halaman Coretax itu sendiri, karena extension hanya mengklik tombol PDF yang sudah ada.

## Izin yang diminta

| Izin | Untuk apa |
|---|---|
| Akses situs `https://coretaxdjp.pajak.go.id/*` | Menjalankan extension di halaman Coretax saja. Tidak ada situs lain. |
| `storage` | Menyimpan setelan dan catatan Batch (lihat di bawah). |
| `downloads` (opsional) | Hanya di browser yang tidak bisa memilih folder (misalnya Brave secara bawaan). Diminta saat Batch pertama, untuk menyimpan PDF lewat folder Downloads. |
| `offscreen` (opsional) | Pasangan `downloads`: menyiapkan file PDF sebelum diserahkan ke Downloads. Diminta bersama `downloads`. |

Satu skrip kecil (`catcher.js`) disisipkan ke halaman Coretax dan hanya boleh dimuat oleh halaman Coretax. Tidak ada izin lain.

## Yang dibaca extension

**Di setiap halaman Coretax**
- Struktur tabel: tombol PDF di baris tabel dan judul kolom, untuk mengenali Daftar Dokumen dan memasang tombol "⬇ Unduh semua PDF".
- Setiap respons Coretax dibaca sekilas di halaman untuk mengenali respons daftar. Dari respons daftar, extension hanya menyimpan `TotalRecords` dan parameter permintaan daftar (filter, urutan, jumlah baris per halaman; di eBupot juga jenis pemotongan, masa dan tahun pajak) dari setiap daftar, **di memori halaman saja**. Ini tidak pernah disimpan ke perangkat dan hilang saat halaman ditutup atau dimuat ulang. Isi respons lainnya langsung dibuang.
- Saat Anda membuka popup extension: judul kolom dan isi baris pertama daftar, hanya untuk pratinjau nama file di popup. Ini tidak disimpan.

**Selama Batch berjalan**
- Respons dokumen dari Coretax: isi PDF, nama file dari server, dan pesan kesalahannya bila gagal.
- `TotalRecords` dan parameter permintaan daftar, untuk menghitung "X dari Y baris" dan menghentikan Batch bila daftar berubah.
- Kode status HTTP, untuk mengenali sesi yang berakhir.
- Pada mode nama "per kolom": isi kolom yang Anda pilih dari baris yang sedang diunduh.

Extension tidak pernah membaca token, cookie, atau header HTTP, dan tidak membaca isi baris di luar yang disebut di atas.

**"Salin info untuk laporan"** (hanya bila Anda mengkliknya, saat Coretax menjawab dengan bentuk yang tidak dikenali) menyalin ke clipboard: versi extension, alamat halaman tanpa query, nama-nama field respons (tanpa nilainya) dan jumlah kolom tabel. Tidak ada yang dikirim otomatis.

## Yang disimpan, di mana, dan berapa lama

Semua data tetap di perangkat Anda.

| Data | Tempat | Berapa lama |
|---|---|---|
| Setelan nama file per daftar (mode, nama kolom yang dipilih, pemisah), format nama subfolder, folder induk di Downloads | `storage.sync` | Sampai diubah, dikembalikan ke bawaan, atau extension dihapus. Bila sinkronisasi browser aktif, setelan ini ikut tersinkron ke akun browser Anda. |
| Catatan Batch per daftar, untuk melanjutkan Batch yang terputus: alamat halaman, parameter daftar (termasuk nilai filter yang Anda isi), `TotalRecords`, posisi terakhir, jumlah tersimpan/gagal, daftar kegagalan (halaman, baris, nomor tombol PDF, nama file dari server bila ada, alasan), nama file yang sudah tersimpan, nama folder dan subfolder | `storage.local` | Dihapus saat Batch selesai, saat Anda memilih "Mulai baru", saat setelan dikembalikan ke bawaan, atau setelah lebih dari 7 hari (diperiksa saat daftar itu dibuka lagi, saat browser dimulai, dan saat extension dipasang atau diperbarui). |
| Tanda bahwa Anda sudah membaca peringatan Downloads (rute Downloads saja) | `storage.local` | Sampai extension dihapus. |
| Nomor unduhan terakhir (rute Downloads saja), untuk tombol "Buka folder" | `storage.session` | Sampai browser ditutup. |
| Folder yang Anda pilih (izin akses ke folder itu, bukan isi folder) | IndexedDB milik extension | Sampai Anda mengganti folder atau extension dihapus. |

File PDF disimpan di folder yang Anda pilih atau di folder Downloads. File itu milik Anda dan tidak dibaca lagi oleh extension.

## Menghapus data

- Popup → "Kembalikan semua setelan ke bawaan" menghapus setelan dan catatan Batch (folder yang dipilih tetap; gunakan "Ganti folder" untuk menggantinya).
- Menghapus extension dari browser menghapus semua data extension di atas. PDF yang sudah tersimpan tetap ada.

## Kontak

Pertanyaan atau laporan: <https://github.com/vermaysha/coretax-downloader/issues>
