import JSZip from 'jszip';
import { PHP_XAMPP_BUNDLE } from '../data/phpCodeTemplates';

export const downloadXamppZip = async (onStart?: () => void, onFinish?: () => void) => {
  try {
    if (onStart) onStart();

    const zip = new JSZip();

    // 1. Tambahkan semua file PHP dan SQL dari bundle XAMPP
    PHP_XAMPP_BUNDLE.forEach((fileItem) => {
      zip.file(fileItem.filename, fileItem.code);
    });

    // 2. Tambahkan README Petunjuk Pasang
    const readmeContent = `========================================================================
PETUNJUK PEMASANGAN LANGSUNG KE FOLDER HTDOCS XAMPP
SISTEM E-CUTI PEGAWAI - PENGADILAN MILITER TINGGI V MAKASSAR
========================================================================

Langkah 1: Ekstrak File ZIP ini ke Folder htdocs
------------------------------------------------------------------------
1. Salin / Ekstrak seluruh file di dalam file ZIP ini ke folder XAMPP htdocs Anda:
   C:\\xampp\\htdocs\\cuti_dilmilti\\
   
   (Pastikan struktur file ada langsung di dalam C:\\xampp\\htdocs\\cuti_dilmilti\\
    seperti index.php, config.php, db_cuti_dilmilti.sql, persetujuan.php, dll)

Langkah 2: Impor Database MySQL di phpMyAdmin
------------------------------------------------------------------------
1. Buka XAMPP Control Panel lalu klik 'Start' pada Apache dan MySQL.
2. Buka browser dan ketik alamat: http://localhost/phpmyadmin
3. Buat database baru bernama: db_cuti_dilmilti
4. Pilih database 'db_cuti_dilmilti', lalu klik tab "Import".
5. Pilih file 'db_cuti_dilmilti.sql' yang ada di dalam folder ini lalu klik "Go" / "Import".

Langkah 3: Buka Aplikasi di Browser
------------------------------------------------------------------------
1. Buka browser dan ketik alamat:
   http://localhost/cuti_dilmilti/login.php

2. Anda dapat login dengan akun default:
   - Kadilmilti: 11960012340372 (Password: password123)
   - Kadilmiltor III-16: 11980056780490 (Password: password123)
   - HR Dilmilti: 198204182006042003 (Password: password123)
   - Dan akun-akun lainnya di menu Pilih Akun Cepat pada halaman login.
========================================================================`;

    zip.file('README_PETUNJUK_PASANG.txt', readmeContent);

    // Generate dan download file zip
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'E_Cuti_Dilmilti_XAMPP_FullProject.zip';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Gagal mengunduh ZIP XAMPP:', error);
    alert('Terjadi kesalahan saat mengunduh file ZIP XAMPP.');
  } finally {
    if (onFinish) onFinish();
  }
};
