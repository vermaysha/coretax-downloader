# Unduh PDF Massal untuk Coretax

Extension browser (Chrome, Edge, Brave) untuk mengunduh semua PDF dari daftar dokumen Coretax sekaligus, masing-masing sebagai file PDF tersendiri, ke folder yang Anda pilih.

> Extension ini tidak dibuat, tidak berafiliasi dengan, dan tidak didukung oleh Direktorat Jenderal Pajak.

## Yang dilakukan

- Di setiap daftar dokumen Coretax yang punya tombol PDF per baris (eBupot, e-Faktur Pajak Keluaran dan Pajak Masukan, dan daftar lain yang serupa) muncul tombol **⬇ Unduh semua PDF**.
- Pilih **Semua hasil filter** (semua halaman) atau **Halaman ini saja**, lalu **Mulai**.
- Extension mengklik tombol PDF setiap baris satu per satu, menangkap PDF-nya, dan menyimpannya ke satu subfolder per Batch, misalnya `Pajak Keluaran 2026-12-11 14.30`.
- Nama file: nama asli dari Coretax, atau disusun dari kolom tabel ("per kolom"), diatur di popup extension.
- Batch yang terputus (halaman dimuat ulang, sesi berakhir, "Hentikan") bisa dilanjutkan dari posisi terakhir.

Extension tidak mengekspor Excel, tidak membuat ZIP, dan tidak berjalan di Firefox.

## Status

Versi 0.x adalah versi uji coba. Extension belum ada di Chrome Web Store; pemasangan lewat file zip dari [GitHub Releases](https://github.com/vermaysha/coretax-downloader/releases) dengan "Load unpacked". Versi 1.0 direncanakan terbit di Chrome Web Store (berlaku untuk Chrome, Brave dan Edge).

Butuh Chrome, Edge atau Brave versi 122 atau lebih baru. Masalah yang diketahui: Chrome 157 di Windows menolak pemilih folder (diperbaiki di Chrome 158).

## Cara memasang (Load unpacked)

1. Unduh file `coretax-doc-downloader-<versi>-chrome.zip` dari [GitHub Releases](https://github.com/vermaysha/coretax-downloader/releases).
2. Ekstrak ke folder yang akan Anda simpan seterusnya, misalnya `Documents/Extension/unduh-pdf-coretax`. Jangan hapus atau pindahkan folder ini setelah dipasang.
3. Buka `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
4. Nyalakan **Developer mode** (sakelar di kanan atas; di Edge di panel kiri).
5. Klik **Load unpacked**, lalu pilih folder hasil ekstrak (folder yang berisi `manifest.json`).
6. Sematkan extension di toolbar agar popup-nya mudah dibuka.

**Developer mode harus tetap aktif.** Sejak Chrome 134, extension yang dipasang dengan "Load unpacked" dimatikan begitu Developer mode dimatikan. Browser mungkin juga menampilkan peringatan tentang extension mode developer saat dibuka; itu wajar untuk pemasangan cara ini.

Komputer kantor yang dikelola admin bisa saja melarang Developer mode. Bila begitu, tunggu versi Chrome Web Store.

## Pembaruan

Pembaruan dilakukan secara manual; extension yang dipasang dengan "Load unpacked" tidak diperbarui otomatis.

1. Pantau [GitHub Releases](https://github.com/vermaysha/coretax-downloader/releases) (tombol **Watch → Custom → Releases** di GitHub memberi tahu saat ada versi baru).
2. Unduh zip versi baru dan ekstrak **ke folder yang sama**, menimpa file lama.
3. Di `chrome://extensions`, klik ikon muat ulang (⟳) pada kartu extension.

Pakai folder yang sama: browser mengenali extension dari lokasi foldernya. Bila dipasang dari folder lain, browser menganggapnya extension baru, sehingga setelan, catatan Batch dan akses folder harus diatur ulang.

## Catatan untuk Brave

Brave secara bawaan mematikan pemilih folder (File System Access API). Di Brave, extension otomatis memakai jalur cadangan:

- Pada Batch pertama, extension meminta izin menyimpan lewat Downloads (izin `downloads` dan `offscreen`). Klik **Izinkan**.
- Matikan **"Tanyakan lokasi penyimpanan setiap file sebelum mendownload"** di `brave://settings/downloads`; bila menyala, Brave akan bertanya untuk setiap PDF. Extension tidak bisa membaca setelan ini, jadi ia menampilkan peringatan sekali.
- PDF disimpan di `Downloads/Coretax/<subfolder Batch>/`. Folder induk `Coretax` bisa diganti di popup.

Bila Anda ingin memilih folder seperti di Chrome, Anda bisa mencoba menyalakan `brave://flags/#file-system-access-api`. Ini fitur percobaan Brave dan belum diuji dengan extension ini.

## Cara memakai

1. Buka Coretax dan login seperti biasa.
2. Buka daftar dokumen (misalnya e-Faktur → Pajak Keluaran), atur filternya.
3. Klik **⬇ Unduh semua PDF** di toolbar tabel, pilih cakupan, lalu **Mulai**.
4. Pada Batch pertama, pilih folder tujuan di tab yang terbuka. Pilih subfolder, misalnya `Documents/Coretax`; browser tidak mengizinkan folder seperti Documents atau Downloads itu sendiri. Saat browser bertanya, pilih izin untuk setiap kunjungan (*Allow on every visit*) agar tidak ditanya lagi.
5. Selama Batch berjalan, jangan ubah filter atau halaman tabel. Kartu di kanan bawah menampilkan kemajuan, dan **Hentikan** menghentikan Batch.
6. Di akhir, kartu menampilkan laporan: jumlah tersimpan, baris tanpa dokumen, duplikat, dan daftar yang gagal (halaman, baris, dan nama file dari Coretax bila ada) dengan tombol **Coba lagi yang gagal**.

Bila Batch terputus, buka lagi daftar yang sama dengan filter yang sama: tombol menawarkan **Lanjutkan Batch sebelumnya** atau **Mulai baru**. Popup extension juga memberi tahu bila daftar di tab itu punya Batch yang bisa dilanjutkan. Catatan Batch yang lebih tua dari 7 hari dihapus.

## Privasi

Extension hanya bekerja di `https://coretaxdjp.pajak.go.id/*`, tidak punya server, tidak memakai analitik, dan tidak membuat permintaan jaringan sendiri. Setelan dan catatan Batch disimpan di perangkat Anda (setelan bisa ikut sinkronisasi browser). Daftar lengkap apa yang dibaca dan disimpan ada di [PRIVACY.md](PRIVACY.md).

## Melaporkan masalah

Laporkan di [GitHub Issues](https://github.com/vermaysha/coretax-downloader/issues). Bila Batch berhenti dengan "Coretax berubah", klik **Salin info untuk laporan** dan tempelkan ke laporan Anda; isinya tidak memuat data pajak Anda. Jangan lampirkan PDF, NPWP, atau tangkapan layar yang memuat data pajak.

## Pengembangan

Butuh Node.js 26.

```sh
npm ci            # memasang dependensi dan menjalankan `wxt prepare`
npm run dev       # Chrome dengan extension yang dimuat ulang otomatis
npm run typecheck
npm test          # unit test (Vitest)
npm run e2e       # membangun zip rilis + build e2e, lalu Playwright pada replika Coretax
npm run zip       # hanya membangun .output/coretax-doc-downloader-<versi>-chrome.zip
npm run icons     # menggambar ulang ikon di public/icon/
```

Build rilis tidak diminifikasi, agar kodenya bisa diperiksa. Pengujian tidak pernah menyentuh Coretax asli; semua permintaan diarahkan ke replika lokal di `tests/replica/`.

### Merilis

1. Naikkan `version` di `package.json` (`npm version 0.x.y --no-git-tag-version`), commit.
2. Buat dan push tag `v0.x.y`. Workflow `Release` menjalankan semua pemeriksaan, lalu membuat **draft** GitHub Release berisi zip dan [daftar periksa rilis](docs/release-checklist.md).
3. Jalankan daftar periksa itu di Coretax asli, isi hasilnya di catatan rilis, lalu terbitkan draft secara manual.

## Lisensi

[MIT](LICENSE)
