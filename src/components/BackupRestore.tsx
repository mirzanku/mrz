import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Database, Download, Upload, CheckCircle2, AlertCircle, ShieldCheck, RefreshCw, FileJson, Users, FileText, Award, Server, Globe, FolderArchive } from 'lucide-react';
import { DirectDbApiConnector } from './DirectDbApiConnector';
import { XamppExport } from './XamppExport';

export const BackupRestore: React.FC = () => {
  const { backupDatabase, restoreDatabase, pegawaiList, permohonanList, instansiConfig, activityLogs, currentUser } = useApp();

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-800">Akses Dibatasi</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Menu Backup & Restore Database hanya dapat diakses oleh user dengan role <strong>Administrator</strong>.
        </p>
      </div>
    );
  }

  const [activeSubTab, setActiveSubTab] = useState<'backup_sql' | 'direct_db' | 'xampp_zip'>('backup_sql');
  const [restoreMessage, setRestoreMessage] = useState<{ success: boolean; text: string } | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsRestoring(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      const jsonStr = event.target?.result as string;
      if (jsonStr) {
        const res = restoreDatabase(jsonStr);
        setRestoreMessage({ success: res.success, text: res.message });
      }
      setIsRestoring(false);
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] text-white p-6 rounded-2xl shadow-lg border border-[#023e8a]/50 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs uppercase tracking-wider">
            <Database className="w-4 h-4" />
            Manajemen Database & Integrasi phpMyAdmin Localhost
          </div>
          <h1 className="text-2xl font-black mt-1">
            Database & Koneksi API Localhost
          </h1>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Kelola backup/restore database SQL, uji koneksi direct MySQL phpMyAdmin, serta unduh paket lengkap PHP Native untuk XAMPP & cPanel.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={backupDatabase}
            className="flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs shadow-lg transition transform active:scale-95"
          >
            <Download className="w-4 h-4" />
            Download Backup (.SQL)
          </button>
        </div>
      </div>

      {/* Sub-Tab Switcher Navigation */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-200/80 p-1.5 rounded-2xl border border-slate-300/80">
        <button
          onClick={() => setActiveSubTab('backup_sql')}
          className={`flex-1 min-w-[180px] py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
            activeSubTab === 'backup_sql'
              ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Database className="w-4 h-4 text-emerald-600" />
          <span>1. Backup & Restore File SQL</span>
        </button>

        <button
          onClick={() => setActiveSubTab('direct_db')}
          className={`flex-1 min-w-[180px] py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
            activeSubTab === 'direct_db'
              ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Globe className="w-4 h-4 text-indigo-600" />
          <span>2. Koneksi Direct phpMyAdmin API</span>
        </button>

        <button
          onClick={() => setActiveSubTab('xampp_zip')}
          className={`flex-1 min-w-[180px] py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
            activeSubTab === 'xampp_zip'
              ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <FolderArchive className="w-4 h-4 text-amber-600" />
          <span>3. Paket PHP Native (cPanel/XAMPP)</span>
        </button>
      </div>

      {/* TAB 1: Backup & Restore Local File */}
      {activeSubTab === 'backup_sql' && (
        <div className="space-y-6">
          {/* phpMyAdmin Quick Notice Box */}
          <div className="bg-sky-50 border border-sky-200 p-4 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-sky-900 text-xs">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-sky-100 text-sky-700 rounded-xl font-bold shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <p className="font-extrabold text-slate-900 text-sm">
                  Ingin memperbarui data di phpMyAdmin Localhost XAMPP?
                </p>
                <p className="text-slate-600 text-[11px] mt-0.5">
                  Setiap perubahan data yang Anda simpan di web app ini tersimpan di memori browser. Klik tombol <strong>"Download File Backup (.SQL)"</strong>, lalu buka <strong>http://192.168.100.167/phpmyadmin</strong> &rarr; Pilih DB <code>db_cuti_dilmilti</code> &rarr; Klik <strong>Import</strong> untuk memperbarui data di phpMyAdmin secara instan!
                </p>
              </div>
            </div>
            <button
              onClick={backupDatabase}
              className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-4 py-2 rounded-xl shrink-0 text-xs shadow flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download SQL Terbaru</span>
            </button>
          </div>

          {/* Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold">Total Personel</p>
                <p className="text-xl font-black text-slate-900">{pegawaiList.length} Personel</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-sky-500/10 text-sky-600 flex items-center justify-center font-bold">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold">Total Pengajuan Cuti</p>
                <p className="text-xl font-black text-slate-900">{permohonanList.length} Pengajuan</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold">Satuan Kerja</p>
                <p className="text-sm font-bold text-slate-900 truncate max-w-[150px]">{instansiConfig.namaInstansi}</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center font-bold">
                <FileJson className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold">Riwayat Sistem</p>
                <p className="text-xl font-black text-slate-900">{activityLogs.length} Log</p>
              </div>
            </div>
          </div>

          {/* Main Grid: Backup Left, Restore Right */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Export Backup Card */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Download className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  1. Ekspor Database (Backup SQL)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tekan tombol di bawah untuk mendownload seluruh data E-Cuti Dilmilti ke komputer Anda. File dalam format <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono font-bold text-slate-800">.sql</code> ini memuat:
                </p>
                <ul className="text-xs text-slate-700 space-y-1.5 list-disc pl-5">
                  <li>Pernyataan SQL INSERT standar MySQL (dapat langsung diimpor ke phpMyAdmin/cPanel)</li>
                  <li>Data lengkap 14 Personel beserta kuota cuti & TTD Digital</li>
                  <li>Daftar seluruh pengajuan dan riwayat persetujuan cuti</li>
                  <li>Profil instansi, kop surat, dan konfigurasi penomoran surat</li>
                  <li>Daftar delegasi Pelaksana Harian (Plh) Pimpinan</li>
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={backupDatabase}
                  className="w-full flex items-center justify-center gap-2 bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold py-3 rounded-xl text-xs shadow-md transition transform active:scale-95 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-300" />
                  Download File Backup (.SQL) Sekarang
                </button>
              </div>
            </div>

            {/* Import Restore Card */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  2. Impor Database (Restore dari Backup SQL)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Pilih file backup <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono font-bold text-slate-800">.sql</code> yang pernah diunduh untuk memulihkan seluruh data aplikasi seperti sedia kala.
                </p>

                <label className="flex flex-col items-center justify-center gap-2 w-full p-6 border-2 border-dashed border-slate-300 hover:border-amber-500 rounded-2xl cursor-pointer bg-slate-50/50 hover:bg-amber-50/30 transition group">
                  <Upload className="w-8 h-8 text-slate-400 group-hover:text-amber-600" />
                  <span className="text-xs font-bold text-slate-700 group-hover:text-amber-800">
                    {isRestoring ? 'Memproses Restore...' : 'Klik untuk Pilih File Backup SQL'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Format yang didukung: .sql, .json
                  </span>
                  <input
                    type="file"
                    accept=".sql,.json"
                    onChange={handleRestoreFile}
                    disabled={isRestoring}
                    className="hidden"
                  />
                </label>

                {restoreMessage && (
                  <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                    restoreMessage.success 
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}>
                    {restoreMessage.success ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    )}
                    <span>{restoreMessage.text}</span>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-500 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Restore akan menggantikan status lokal saat ini dengan data dalam file backup.</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Direct Database & REST API Connector */}
      {activeSubTab === 'direct_db' && (
        <DirectDbApiConnector />
      )}

      {/* TAB 3: XAMPP PHP Bundle Export */}
      {activeSubTab === 'xampp_zip' && (
        <XamppExport />
      )}

    </div>
  );
};

