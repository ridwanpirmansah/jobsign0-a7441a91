# Roadmap

- [x] Tambahkan unggah PDF resi Shopee manual (nomor resi opsional) pada order dari toko yang belum terintegrasi; unggahan nyata dan preview/download/cetak sebagai karyawan terverifikasi.

- [x] Buat ikon layar utama mengikuti logo melalui manifest dinamis dan gambar berversi; ikon 192/512, ikon sentuh iPhone, dan reset bawaan terverifikasi. iPhone tetap dapat memerlukan pemasangan ulang karena cache iOS.

- [x] Perbaiki hanya empat temuan akses terpilih pada absensi, catatan belanja, pesanan, dan tarif; pemindaian ulang bersih untuk keempatnya dan lima halaman terkait berhasil dibuka tanpa error.

- [x] Tambahkan pengaturan logo aplikasi dan favicon untuk admin/owner; unggahan nyata, pratinjau sidebar, favicon dinamis, respons gambar, dan pemulihan bawaan terverifikasi tanpa error.

- [x] Perbaiki scan resi ganda agar siap kirim dan pickup selalu menyasar pesanan aktif, bukan Ready Stock/Draft; pencarian resi 737 terverifikasi mengarah ke 737, bukan RS-85.
- [x] Tambahkan persetujuan semua job log berdasarkan karyawan; 12 tes lulus dan dialog terverifikasi hanya menghitung karyawan terpilih tanpa menyetujui data nyata.

- [x] Perbaiki penanda dan tujuan impor Shopee agar memakai pesanan aktif, bukan Ready Stock/Draft; RS-85 terkonfirmasi sumber stok untuk pembeli berbeda, bukan tujuan impor ulang.
- [x] Tambahkan pencarian pesanan berdasarkan nomor resi; 16 tes lulus, aturan terverifikasi di browser, build OK.
- [ ] Verifikasi impor ulang Shopee dan pencarian melalui akun aktif; sesi pengujian belum tersedia, pengguna perlu masuk di preview.

- [x] Tambahkan akses preview, download, dan cetak resi pada riwayat Status Orderan tanpa batas tiga hari; build berhasil dan tes pencetakan lulus.
- [ ] Verifikasi cetak resi pesanan lama melalui akun aktif; menunggu pengguna masuk di preview karena sesi pengujian tidak tersedia.

- [x] Perbaiki Restore Semua agar data operasional dapat dipindahkan tanpa akun login lama.
- [x] Normalisasi data backup lama dan pulihkan relasi Order–Project bertahap.
- [x] Perjelas petunjuk restore dan dokumentasi deployment.
- [x] Verifikasi hasil restore dan kondisi build.
- [x] Backup/restore full: sertakan akun login, kirim data bertahap (anti "Request Entity Too Large"),
      nonaktifkan relasi & aturan otomatis selama restore lalu pasang kembali.
- [x] Rapikan raster resi Shopee dan resi bawaan untuk printer 58/80 mm.
- [x] Jadikan pengaturan printer berlaku bersama untuk seluruh pengguna.
- [x] Tambahkan nama dan ukuran pesanan setelah resi tanpa mengubah format aslinya.
- [x] Tambahkan tinggi stiker bersama dan verifikasi panjang satu cetakan melalui pengujian serta kanvas browser; kalibrasi fisik tetap perlu dicoba pada printer.

- [x] Perketat fungsi peran, akses project, upah sendiri, ekspor CSV, dan endpoint sinkronisasi untuk temuan keamanan yang dipilih.
- [x] Jadwal Shopee diganti ke autentikasi terkelola, setiap jam seperti sebelumnya.
- [ ] Pembatasan semua angka keuangan admin (Analitik/Laporan) menunggu keputusan owner karena memengaruhi pekerjaan harian admin.
- [ ] Pembatasan impor admin hanya pesanan Shopee tertentu menunggu aturan cakupan dari owner; saat ini admin memang mengelola seluruh toko terhubung.
