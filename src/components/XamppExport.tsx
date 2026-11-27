import React, { useState } from 'react';
import JSZip from 'jszip';
import { PHP_XAMPP_BUNDLE } from '../data/phpCodeTemplates';
import { Code2, Download, Copy, Check, Database, Server, Terminal, FileCode, Archive, FolderArchive, Sparkles } from 'lucide-react';

export const XamppExport: React.FC = () => {
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  const activeFile = PHP_XAMPP_BUNDLE[selectedFileIndex];

  const handleCopy = () => {
    navigator.clipboard.writeText(activeFile.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSingleFile = (filename: string, code: string) => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadXamppZip = async () => {
    setIsZipping(true);
    try {
      const zip = new JSZip();

      // 1. Add all PHP & SQL bundle files
      PHP_XAMPP_BUNDLE.forEach(f => {
        zip.file(f.filename, f.code);
      });

      // 2. Add README Petunjuk Pasang
      const readmeContent = `========================================================================
PETUNJUK PEMASANGAN LANGSUNG KE cPANEL HOSTING & XAMPP
SISTEM E-CUTI PEGAWAI - PENGADILAN MILITER TINGGI V MAKASSAR
========================================================================

A. PEMASANGAN DI cPANEL HOSTING (ONLINE / WEB SERVER - TANPA COMPILING)
------------------------------------------------------------------------
Aplikasi PHP ini 100% Native dan langsung dapat dijalankan di cPanel tanpa
perlu install Node.js, tanpa npm run build, dan tanpa compile apapun!

1. Buat Database MySQL di cPanel:
   - Buka cPanel -> menu "MySQL® Database Wizard" atau "MySQL Databases".
   - Buat database baru (contoh: username_cuti_dilmilti).
   - Buat user MySQL baru dan beri hak akses "ALL PRIVILEGES" ke database tersebut.
   
2. Impor Database SQL (phpMyAdmin cPanel):
   - Buka cPanel -> menu "phpMyAdmin".
   - Pilih database yang baru dibuat, lalu klik tab "Import".
   - Pilih file 'db_cuti_dilmilti.sql' yang ada di dalam ZIP ini.
   - Klik tombol 'Go' / 'Kirim' di bagian bawah.

3. Upload File ke File Manager:
   - Buka cPanel -> menu "File Manager" -> masuk ke folder 'public_html' (atau folder subdomain Anda).
   - Upload file ZIP ini ('cuti_dilmilti_php_cpanel_xampp.zip') ke dalam folder tersebut, lalu klik kanan -> 'Extract'.
   - Pastikan file 'index.php', 'config.php', dll ada di folder tersebut.

4. Sesuaikan Pengaturan Koneksi Database (config.php):
   - Edit file 'config.php' di File Manager cPanel Anda.
   - Sesuaikan bagian berikut dengan data database cPanel Anda:
     $host   = 'localhost';
     $dbname = 'username_cuti_dilmilti'; // nama database cPanel
     $user   = 'username_userdb';       // user MySQL cPanel
     $pass   = 'password_userdb';       // password MySQL cPanel

5. Selesai! Aplikasi langsung dapat diakses melalui domain/subdomain Anda!


B. PEMASANGAN DI XAMPP / PC LOKAL & SERVER JARINGAN (192.168.100.167)
------------------------------------------------------------------------
1. Salin / Ekstrak seluruh file di dalam file ZIP ini ke folder XAMPP htdocs Anda:
   C:\\xampp\\htdocs\\cuti-dilmilti\\
2. Buka XAMPP Control Panel lalu klik 'Start' pada Apache dan MySQL.
3. Buka browser dan ketik alamat: http://192.168.100.167/phpmyadmin (atau http://localhost/phpmyadmin)
4. Buat database baru bernama: db_cuti_dilmilti
5. Pilih database 'db_cuti_dilmilti', lalu klik tab "Import" dan pilih 'db_cuti_dilmilti.sql'.
6. Buka browser dan akses: http://192.168.100.167/cuti-dilmilti/index.php


========================================================================
AKUN LOGIN DEFAULT SISTEM (14 PERSONEL DILMILTI V MAKASSAR)
========================================================================
- Kadilmilti (Kolonel Chk Sultan, S.H.):
  * Username: sultan  (atau NRP: 11980017760771) | Password: password123
- Wakadilmilti (Kolonel Chk Bambang, S.H.):
  * Username: bambang (atau NRP: 11111111111)    | Password: password123
- Kabag Perencanaan & Kepegawaian / HR:
  * Username: arfah.afendi                     | Password: password123
- Kasubbag Kepegawaian & TI / HR:
  * Username: afni.syafaatun                   | Password: password123

========================================================================
Sistem E-Cuti Hirarki Pengadilan Militer Tinggi V Makassar siap digunakan!
========================================================================
`;
      zip.file('README_PETUNJUK_PEMASANGAN.txt', readmeContent);

      // Generate & Download ZIP
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'cuti_dilmilti_php_cpanel_xampp.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error zipping files:', err);
      alert('Gagal membuat paket ZIP. Mengunduh file satu per satu.');
      PHP_XAMPP_BUNDLE.forEach(f => handleDownloadSingleFile(f.filename, f.code));
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Banner Header */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] p-6 rounded-2xl text-white shadow-xl border border-[#023e8a]/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-indigo-400 font-semibold text-xs uppercase tracking-wider">
            <Server className="w-4 h-4" />
            Paket Project PHP Native (cPanel Hosting & XAMPP Direct)
          </div>
          <h2 className="text-xl font-black text-slate-100 mt-1">
            Download Project E-Cuti DILMILTI untuk cPanel / XAMPP
          </h2>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Klik tombol di sebelah kanan untuk mengunduh paket ZIP aplikasi PHP Native yang <strong>100% siap langsung dipakai di cPanel hosting atau XAMPP</strong> tanpa perlu install Node.js dan tanpa proses build/compile lagi!
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-2 shrink-0">
          <button
            id="btn-download-all-xampp-zip"
            onClick={handleDownloadXamppZip}
            disabled={isZipping}
            className="w-full sm:w-auto bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-6 py-3 rounded-xl text-xs transition shadow-lg flex items-center justify-center gap-2 shrink-0 border border-amber-300 active:scale-95 disabled:opacity-50"
          >
            {isZipping ? (
              <>
                <Sparkles className="w-4 h-4 animate-spin" />
                Mengompres File ZIP...
              </>
            ) : (
              <>
                <FolderArchive className="w-5 h-5 text-slate-950" />
                Download ZIP (cPanel & XAMPP)
              </>
            )}
          </button>
        </div>
      </div>

      {/* Instructions Guide */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Server className="w-4 h-4 text-emerald-600" />
            A. Panduan Pasang di cPanel Hosting (Tanpa Build):
          </h3>
          <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-5">
            <li>
              <strong>Buat Database MySQL di cPanel:</strong> Buka <strong>MySQL Databases</strong> di cPanel, buat database baru & hubungkan dengan user MySQL.
            </li>
            <li>
              <strong>Impor Database SQL:</strong> Buka <strong>phpMyAdmin</strong> di cPanel, pilih database baru, lalu impor file <code className="font-mono text-amber-700 font-bold">db_cuti_dilmilti.sql</code> dari ZIP ini.
            </li>
            <li>
              <strong>Upload & Extract ZIP:</strong> Upload <code className="font-mono font-bold">cuti_dilmilti_php_cpanel_xampp.zip</code> ke folder <code className="font-mono bg-slate-100 px-1 py-0.5 rounded font-bold">public_html</code> lalu klik kanan <strong>Extract</strong>.
            </li>
            <li>
              <strong>Sesuaikan config.php:</strong> Edit <code className="font-mono font-bold">config.php</code> di cPanel untuk menyesuaikan nama database, user, dan password cPanel Anda.
            </li>
          </ol>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-amber-600" />
            B. Panduan Pasang di XAMPP / PC Lokal:
          </h3>
          <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-5">
            <li>
              <strong>Ekstrak ZIP Ke Folder htdocs:</strong> Ekstrak file ZIP ke dalam folder:
              <code className="ml-1 bg-amber-50 text-amber-900 font-mono font-bold px-2 py-0.5 rounded border border-amber-200">
                C:\xampp\htdocs\cuti_dilmilti\
              </code>
            </li>
            <li>
              <strong>Jalankan XAMPP:</strong> Klik <strong>Start</strong> pada modul <strong>Apache</strong> & <strong>MySQL</strong>.
            </li>
            <li>
              <strong>Impor Database SQL:</strong> Buka <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">http://localhost/phpmyadmin</code>, buat DB <code className="font-mono font-bold text-slate-900">db_cuti_dilmilti</code>, lalu impor <code className="font-mono text-amber-700 font-bold">db_cuti_dilmilti.sql</code>.
            </li>
            <li>
              <strong>Buka Aplikasi:</strong> Akses melalui browser:
              <code className="ml-1 font-mono font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                http://localhost/cuti_dilmilti/index.php
              </code>
            </li>
          </ol>
        </div>
      </div>

      {/* Code Viewer & Individual Copy / Download Tabs */}
      <div className="bg-[#023e8a] rounded-2xl border border-[#012f6c] shadow-xl overflow-hidden flex flex-col md:flex-row min-h-[500px]">
        
        {/* Left Sidebar File List */}
        <div className="w-full md:w-64 bg-[#012f6c] border-r border-[#023e8a] p-3 space-y-1 shrink-0">
          <p className="text-[10px] font-bold text-slate-300 uppercase tracking-wider px-2 mb-2">
            Isi Berkas Project PHP & SQL
          </p>
          {PHP_XAMPP_BUNDLE.map((item, idx) => {
            const isSelected = selectedFileIndex === idx;
            return (
              <button
                key={item.filename}
                onClick={() => setSelectedFileIndex(idx)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-mono transition flex items-center justify-between ${
                  isSelected ? 'bg-amber-400 text-slate-950 font-bold shadow-xs' : 'text-slate-200 hover:bg-[#023e8a]'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  {item.filename.endsWith('.sql') ? (
                    <Database className="w-4 h-4 shrink-0 text-sky-300" />
                  ) : (
                    <FileCode className="w-4 h-4 shrink-0 text-amber-300" />
                  )}
                  <span className="truncate">{item.filename}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Code Display Area */}
        <div className="flex-1 flex flex-col">
          <div className="p-4 bg-[#012f6c] border-b border-[#023e8a] flex items-center justify-between text-white gap-2">
            <div>
              <span className="text-xs font-bold font-mono text-amber-300">{activeFile.filename}</span>
              <p className="text-[11px] text-slate-300">{activeFile.description}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleCopy}
                className="px-3 py-1.5 bg-[#023e8a] hover:bg-[#023575] text-white border border-[#012f6c] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5 text-amber-300" />}
                <span>{copied ? 'Tercopy!' : 'Salin Kode'}</span>
              </button>

              <button
                onClick={() => handleDownloadSingleFile(activeFile.filename, activeFile.code)}
                className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh File ini</span>
              </button>
            </div>
          </div>

          <div className="p-4 bg-[#012456] overflow-auto flex-1 max-h-[550px]">
            <pre className="text-xs font-mono text-slate-100 leading-relaxed whitespace-pre font-normal">
              <code>{activeFile.code}</code>
            </pre>
          </div>
        </div>

      </div>

    </div>
  );
};
