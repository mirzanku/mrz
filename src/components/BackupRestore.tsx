import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Database,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  RefreshCw,
  FileJson,
  Users,
  FileText,
  Award,
  Globe,
  FolderArchive,
  Lock,
  History,
  AlertTriangle,
  FileCheck2
} from 'lucide-react';
import { DirectDbApiConnector } from './DirectDbApiConnector';
import { XamppExport } from './XamppExport';
import {
  BackupDryRunResult,
  BackupSnapshotInfo,
  LogAktivitas,
  VerifiedBackupPackage
} from '../types';
import {
  downloadServerSnapshotFile,
  dryRunValidateBackupJson,
  executeVerifiedBackupRestore,
  exportVerifiedBackupJson,
  fetchBackupSnapshotsAndAudit,
  syncStateBeforeBackup
} from '../services/backupService';

const BackupRestoreAdminContent: React.FC = () => {
  const {
    backupDatabase,
    restoreDatabase,
    applyServerBackupRestore,
    pegawaiList,
    permohonanList,
    plhDelegations,
    numberingConfig,
    instansiConfig,
    activityLogs,
    currentUser
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState<'verified_json' | 'backup_sql' | 'direct_db' | 'xampp_zip'>('verified_json');

  // SQL Backup/Restore local state
  const [restoreMessage, setRestoreMessage] = useState<{ success: boolean; text: string } | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  // Verified JSON Backup & Safe Dry-Run Restore state
  const [isExportingJson, setIsExportingJson] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<{
    success: boolean;
    text: string;
    checksum?: string;
    exportedAtWita?: string;
    filename?: string;
    counts?: VerifiedBackupPackage['metadata']['counts'];
  } | null>(null);

  const [selectedJsonFileName, setSelectedJsonFileName] = useState('');
  const [selectedJsonText, setSelectedJsonText] = useState('');
  const [isValidatingDryRun, setIsValidatingDryRun] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<BackupDryRunResult | null>(null);
  const [confirmOverwriteChecked, setConfirmOverwriteChecked] = useState(false);
  const [isExecutingJsonRestore, setIsExecutingJsonRestore] = useState(false);
  const [jsonRestoreFeedback, setJsonRestoreFeedback] = useState<{
    success: boolean;
    text: string;
    preRestoreBackupFile?: string;
  } | null>(null);

  const [snapshots, setSnapshots] = useState<BackupSnapshotInfo[]>([]);
  const [serverAuditLogs, setServerAuditLogs] = useState<LogAktivitas[]>([]);
  const [isLoadingSnapshots, setIsLoadingSnapshots] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const loadSnapshotsAndAudit = useCallback(async () => {
    setIsLoadingSnapshots(true);
    setSnapshotError(null);
    const res = await fetchBackupSnapshotsAndAudit(currentUser.role, currentUser.id);
    if (res.success) {
      setSnapshots(res.snapshots);
      setServerAuditLogs(res.auditLogs);
    } else {
      setSnapshotError(res.message || 'Gagal memuat riwayat snapshot pra-restore.');
    }
    setIsLoadingSnapshots(false);
  }, [currentUser.role, currentUser.id]);

  useEffect(() => {
    loadSnapshotsAndAudit();
  }, [loadSnapshotsAndAudit]);

  const handleExportVerifiedJson = async () => {
    setIsExportingJson(true);
    setExportFeedback(null);
    try {
      await syncStateBeforeBackup({
        role: currentUser.role,
        userId: currentUser.id,
        pegawai: pegawaiList,
        permohonan: permohonanList,
        instansiConfig,
        numberingConfig,
        plhDelegations,
        activityLogs
      });

      const res = await exportVerifiedBackupJson(currentUser.role, currentUser.id);
      if (!res.success || !res.backup) {
        setExportFeedback({
          success: false,
          text: res.message || 'Gagal menghasilkan paket backup JSON terverifikasi.'
        });
        return;
      }

      const filename = res.filename || `losari-backup-${res.backup.metadata.exportedAtWita}.json`;
      const jsonOutput = JSON.stringify(res.backup, null, 2);
      const blob = new Blob([jsonOutput], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setExportFeedback({
        success: true,
        text: `Paket backup JSON terverifikasi (${filename}) berhasil diunduh tanpa token mentah.`,
        checksum: res.backup.metadata.checksum,
        exportedAtWita: res.backup.metadata.exportedAtWita,
        filename,
        counts: res.backup.metadata.counts
      });
      await loadSnapshotsAndAudit();
    } finally {
      setIsExportingJson(false);
    }
  };

  const handleSelectVerifiedJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedJsonFileName(file.name);
    setSelectedJsonText('');
    setDryRunResult(null);
    setConfirmOverwriteChecked(false);
    setJsonRestoreFeedback(null);
    setIsValidatingDryRun(true);

    try {
      const text = await file.text();
      setSelectedJsonText(text);
      const dryRun = await dryRunValidateBackupJson(currentUser.role, text, currentUser.id);
      setDryRunResult(dryRun);
    } finally {
      setIsValidatingDryRun(false);
      e.target.value = '';
    }
  };

  const handleExecuteSafeJsonRestore = async () => {
    if (!selectedJsonText || !dryRunResult?.valid || !dryRunResult?.checksumValid || !confirmOverwriteChecked) {
      return;
    }

    setIsExecutingJsonRestore(true);
    setJsonRestoreFeedback(null);
    try {
      const res = await executeVerifiedBackupRestore({
        role: currentUser.role,
        userId: currentUser.id,
        rawJsonText: selectedJsonText
      });

      if (!res.success) {
        setJsonRestoreFeedback({
          success: false,
          text: res.message
        });
        return;
      }

      if (res.restoredData) {
        applyServerBackupRestore(res.restoredData, res.auditEntry);
      }

      setJsonRestoreFeedback({
        success: true,
        text: res.message,
        preRestoreBackupFile: res.preRestoreBackupFile
      });
      setConfirmOverwriteChecked(false);
      await loadSnapshotsAndAudit();
    } finally {
      setIsExecutingJsonRestore(false);
    }
  };

  const handleDownloadSnapshot = async (filename: string) => {
    const res = await downloadServerSnapshotFile(currentUser.role, filename, currentUser.id);
    if (!res.success) {
      setSnapshotError(res.message || 'Gagal mengunduh file snapshot.');
    }
  };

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

  const formatBytes = (bytes: number) => {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] text-white p-6 rounded-2xl shadow-lg border border-[#023e8a]/50 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-300 font-semibold text-xs uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" />
            Modul Backup & Restore Khusus Administrator • LOSARI DILMILTI V MAKASSAR
          </div>
          <h1 className="text-2xl font-black mt-1">
            Backup & Restore Database Terverifikasi
          </h1>
          <p className="text-xs text-slate-200 mt-1 max-w-2xl">
            Ekspor paket JSON bertanggal WITA (DD-MM-YYYY) dengan checksum SHA-256 tanpa mengekspos token rahasia, validasi skema dry-run sebelum menimpa data, dan pencadangan otomatis pra-restore di server.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportVerifiedJson}
            disabled={isExportingJson}
            className="flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 disabled:opacity-60 text-white font-bold px-4 py-2.5 rounded-xl text-xs shadow-lg transition cursor-pointer"
          >
            {isExportingJson ? <RefreshCw className="w-4 h-4 animate-spin" /> : <FileCheck2 className="w-4 h-4" />}
            <span>{isExportingJson ? 'Membuat Paket...' : 'Export Backup JSON (.JSON)'}</span>
          </button>
          <button
            type="button"
            onClick={backupDatabase}
            className="flex items-center gap-2 bg-white/10 hover:bg-white/20 border border-white/25 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor .SQL</span>
          </button>
        </div>
      </div>

      {/* Sub-Tab Switcher Navigation */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-200/80 p-1.5 rounded-2xl border border-slate-300/80">
        <button
          type="button"
          onClick={() => setActiveSubTab('verified_json')}
          className={`flex-1 min-w-[190px] py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
            activeSubTab === 'verified_json'
              ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <FileJson className="w-4 h-4 text-[#023e8a]" />
          <span>1. Backup & Restore JSON Terverifikasi</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('backup_sql')}
          className={`flex-1 min-w-[180px] py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
            activeSubTab === 'backup_sql'
              ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Database className="w-4 h-4 text-emerald-600" />
          <span>2. Backup & Restore File SQL</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('direct_db')}
          className={`flex-1 min-w-[180px] py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
            activeSubTab === 'direct_db'
              ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Globe className="w-4 h-4 text-indigo-600" />
          <span>3. Koneksi Direct phpMyAdmin API</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('xampp_zip')}
          className={`flex-1 min-w-[180px] py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
            activeSubTab === 'xampp_zip'
              ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <FolderArchive className="w-4 h-4 text-amber-600" />
          <span>4. Paket PHP Native (cPanel/XAMPP)</span>
        </button>
      </div>

      {/* TAB 1: Verified JSON Backup & Safe Dry-Run Restore */}
      {activeSubTab === 'verified_json' && (
        <div className="space-y-6">
          {/* Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-sky-500/10 text-sky-600 flex items-center justify-center font-bold">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold">Permohonan Cuti</p>
                <p className="text-xl font-black text-slate-900">{permohonanList.length} Berkas</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold">Saldo Cuti & Personel</p>
                <p className="text-xl font-black text-slate-900">{pegawaiList.length} Personel</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
                <Lock className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold">Snapshot Pra-Restore</p>
                <p className="text-xl font-black text-slate-900">{snapshots.length} File Server</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center font-bold">
                <History className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-semibold">Audit Trail Server</p>
                <p className="text-xl font-black text-slate-900">{serverAuditLogs.length} Entri</p>
              </div>
            </div>
          </div>

          {/* Export & Safe Restore Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Export JSON Terverifikasi */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-xl bg-[#023e8a]/10 text-[#023e8a] flex items-center justify-center">
                    <FileCheck2 className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                    ADMIN ONLY • SHA-256
                  </span>
                </div>

                <h2 className="text-lg font-bold text-slate-900">
                  1. Export Backup JSON Terverifikasi
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Menghasilkan paket JSON resmi dari server berisi metadata versi skema <code>2.0</code>, tanggal zona waktu WITA (<code>DD-MM-YYYY</code>), checksum integritas <code>SHA-256</code>, data permohonan, saldo cuti FIFO &amp; SK Penangguhan, konfigurasi non-rahasia, log Fonnte, dan audit trail.
                </p>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-700">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Jaminan Keamanan Paket Backup</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-[11px] text-slate-600">
                    <li>Token API Fonnte &amp; password akun TIDAK pernah diekspor dalam bentuk mentah.</li>
                    <li>Konfigurasi Fonnte hanya menyertakan status aktif, endpoint, template, dan token termasking.</li>
                    <li>Aturan FIFO N-1/N serta metadata SK Penangguhan ikut tersimpan utuh pada bucket <code>saldoCuti</code>.</li>
                  </ul>
                </div>

                {exportFeedback && (
                  <div
                    className={`p-3.5 rounded-xl text-xs space-y-1.5 border ${
                      exportFeedback.success
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    <div className="flex items-start gap-2 font-bold">
                      {exportFeedback.success ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <span>{exportFeedback.text}</span>
                    </div>
                    {exportFeedback.checksum && (
                      <div className="text-[11px] font-mono bg-white/80 px-2.5 py-1.5 rounded-lg border border-emerald-200 break-all">
                        <div>Tanggal WITA: <strong>{exportFeedback.exportedAtWita}</strong></div>
                        <div>SHA-256: {exportFeedback.checksum}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleExportVerifiedJson}
                  disabled={isExportingJson}
                  className="w-full flex items-center justify-center gap-2 bg-[#023e8a] hover:bg-[#012f6c] disabled:opacity-60 text-white font-bold py-3 rounded-xl text-xs shadow-md transition cursor-pointer"
                >
                  {isExportingJson ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Menyusun &amp; Menghitung Checksum SHA-256...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 text-emerald-300" />
                      <span>Ekspor &amp; Unduh Paket Backup JSON Terverifikasi</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* 2. Restore Aman dengan Validasi & Dry-Run */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                    <Upload className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
                    DRY-RUN + AUTO SNAPSHOT
                  </span>
                </div>

                <h2 className="text-lg font-bold text-slate-900">
                  2. Restore Aman dengan Validasi (Dry-Run)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Unggah file backup <code>.json</code> untuk diperiksa terlebih dahulu oleh server (validasi skema, verifikasi checksum SHA-256, dan pratinjau jumlah record). Data aktif tidak akan ditimpa sebelum Anda menyetujui hasil pratinjau.
                </p>

                <label className="flex flex-col items-center justify-center gap-2 w-full p-5 border-2 border-dashed border-slate-300 hover:border-[#023e8a] rounded-2xl cursor-pointer bg-slate-50/70 hover:bg-sky-50/40 transition group">
                  {isValidatingDryRun ? (
                    <RefreshCw className="w-7 h-7 text-[#023e8a] animate-spin" />
                  ) : (
                    <Upload className="w-7 h-7 text-slate-400 group-hover:text-[#023e8a]" />
                  )}
                  <span className="text-xs font-bold text-slate-700 group-hover:text-[#023e8a] text-center">
                    {isValidatingDryRun
                      ? 'Menjalankan Validasi Skema & Checksum (Dry-Run)...'
                      : selectedJsonFileName
                        ? `File terpilih: ${selectedJsonFileName} (Klik untuk ganti)`
                        : 'Pilih File Backup JSON Terverifikasi (.json)'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Hanya file format LOSARI_VERIFIED_BACKUP v2.0
                  </span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleSelectVerifiedJsonFile}
                    disabled={isValidatingDryRun || isExecutingJsonRestore}
                    className="hidden"
                  />
                </label>

                {/* Dry-Run Preview Result */}
                {dryRunResult && (
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                        Hasil Pratinjau Dry-Run
                      </span>
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            dryRunResult.schemaValid
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          Skema: {dryRunResult.schemaValid ? 'VALID' : 'GAGAL'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            dryRunResult.checksumValid
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          Checksum SHA-256: {dryRunResult.checksumValid ? 'COCOK' : 'TIDAK COCOK'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            dryRunResult.secretHygieneValid
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {dryRunResult.secretHygieneValid ? 'Tanpa Token Mentah' : 'Kredensial Diabaikan'}
                        </span>
                      </div>
                    </div>

                    {dryRunResult.metadataSummary?.exportedAtWita && (
                      <div className="text-[11px] text-slate-600 bg-white p-2.5 rounded-xl border border-slate-200 space-y-0.5">
                        <div>
                          Tanggal Ekspor (WITA): <strong>{dryRunResult.metadataSummary.exportedAtWita}</strong>
                          {dryRunResult.metadataSummary.exportedAtDisplayWita
                            ? ` (${dryRunResult.metadataSummary.exportedAtDisplayWita})`
                            : ''}
                        </div>
                        {dryRunResult.metadataSummary.exportedBy?.nama && (
                          <div>
                            Diekspor oleh: <strong>{dryRunResult.metadataSummary.exportedBy.nama}</strong>
                          </div>
                        )}
                      </div>
                    )}

                    {dryRunResult.incomingCounts && dryRunResult.currentCounts && (
                      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                        <table className="w-full text-[11px] text-left">
                          <thead className="bg-slate-100 text-slate-600 font-bold">
                            <tr>
                              <th className="px-3 py-2">Kategori Record</th>
                              <th className="px-3 py-2 text-right">File Backup</th>
                              <th className="px-3 py-2 text-right">Aktif di Server</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-slate-700">
                            <tr>
                              <td className="px-3 py-1.5 font-medium">Permohonan Cuti</td>
                              <td className="px-3 py-1.5 text-right font-bold">{dryRunResult.incomingCounts.permohonan}</td>
                              <td className="px-3 py-1.5 text-right">{dryRunResult.currentCounts.permohonan}</td>
                            </tr>
                            <tr>
                              <td className="px-3 py-1.5 font-medium">Saldo Cuti (FIFO &amp; SK)</td>
                              <td className="px-3 py-1.5 text-right font-bold">{dryRunResult.incomingCounts.saldoCuti}</td>
                              <td className="px-3 py-1.5 text-right">{dryRunResult.currentCounts.saldoCuti}</td>
                            </tr>
                            <tr>
                              <td className="px-3 py-1.5 font-medium">Data Personel</td>
                              <td className="px-3 py-1.5 text-right font-bold">{dryRunResult.incomingCounts.pegawai}</td>
                              <td className="px-3 py-1.5 text-right">{dryRunResult.currentCounts.pegawai}</td>
                            </tr>
                            <tr>
                              <td className="px-3 py-1.5 font-medium">Delegasi Plh</td>
                              <td className="px-3 py-1.5 text-right font-bold">{dryRunResult.incomingCounts.plhDelegations}</td>
                              <td className="px-3 py-1.5 text-right">{dryRunResult.currentCounts.plhDelegations}</td>
                            </tr>
                            <tr>
                              <td className="px-3 py-1.5 font-medium">Log WhatsApp Fonnte</td>
                              <td className="px-3 py-1.5 text-right font-bold">{dryRunResult.incomingCounts.fonnteLogs}</td>
                              <td className="px-3 py-1.5 text-right">{dryRunResult.currentCounts.fonnteLogs}</td>
                            </tr>
                            <tr>
                              <td className="px-3 py-1.5 font-medium">Audit Trail</td>
                              <td className="px-3 py-1.5 text-right font-bold">{dryRunResult.incomingCounts.auditTrail}</td>
                              <td className="px-3 py-1.5 text-right">{dryRunResult.currentCounts.auditTrail}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}

                    {dryRunResult.errors && dryRunResult.errors.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] space-y-1">
                        {dryRunResult.errors.map((err, idx) => (
                          <div key={idx} className="flex items-start gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
                            <span>{err}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {dryRunResult.warnings && dryRunResult.warnings.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-1">
                        {dryRunResult.warnings.map((warn, idx) => (
                          <div key={idx} className="flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <span>{warn}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {dryRunResult.valid && dryRunResult.checksumValid && (
                      <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmOverwriteChecked}
                          onChange={(e) => setConfirmOverwriteChecked(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-[#023e8a] focus:ring-[#023e8a]"
                        />
                        <span>
                          Saya telah memeriksa pratinjau jumlah record di atas dan menyetujui pembuatan <strong>backup otomatis pra-restore di server</strong> sebelum data dipulihkan.
                        </span>
                      </label>
                    )}
                  </div>
                )}

                {jsonRestoreFeedback && (
                  <div
                    className={`p-3.5 rounded-xl text-xs space-y-1 border ${
                      jsonRestoreFeedback.success
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    <div className="flex items-start gap-2 font-bold">
                      {jsonRestoreFeedback.success ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <span>{jsonRestoreFeedback.text}</span>
                    </div>
                    {jsonRestoreFeedback.preRestoreBackupFile && (
                      <div className="text-[11px] font-mono bg-white/80 px-2.5 py-1 rounded border border-emerald-200">
                        Snapshot pra-restore: {jsonRestoreFeedback.preRestoreBackupFile}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleExecuteSafeJsonRestore}
                  disabled={
                    isExecutingJsonRestore ||
                    !dryRunResult?.valid ||
                    !dryRunResult?.checksumValid ||
                    !confirmOverwriteChecked
                  }
                  className="w-full flex items-center justify-center gap-2 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold py-3 rounded-xl text-xs shadow-md transition cursor-pointer disabled:cursor-not-allowed"
                >
                  {isExecutingJsonRestore ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Membuat Snapshot Pra-Restore &amp; Memulihkan Data...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Jalankan Restore Aman Terverifikasi</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Pre-Restore Server Snapshots & Server Audit Trail */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Automatic Pre-Restore Snapshots */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Database className="w-4 h-4 text-[#023e8a]" />
                    <span>Backup Otomatis Pra-Restore (Server)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Dibuat otomatis oleh server sebelum setiap eksekusi restore agar rollback selalu tersedia.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadSnapshotsAndAudit}
                  disabled={isLoadingSnapshots}
                  className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                  title="Muat ulang daftar snapshot"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingSnapshots ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {snapshotError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {snapshotError}
                </div>
              )}

              {snapshots.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Belum ada snapshot pra-restore di server. Snapshot otomatis akan tersimpan di sini setiap kali restore dijalankan.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
                  {snapshots.map((snap) => (
                    <div key={snap.filename} className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50">
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-bold text-slate-800 truncate">{snap.filename}</p>
                        <p className="text-[11px] text-slate-500">
                          {snap.createdAtDisplayWita} • {formatBytes(snap.sizeBytes)}
                          {snap.counts ? ` • ${snap.counts.permohonan} permohonan` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadSnapshot(snap.filename)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#023e8a]/10 hover:bg-[#023e8a]/20 text-[#023e8a] text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Server Audit Trail Backup & Restore */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <History className="w-4 h-4 text-[#023e8a]" />
                  <span>Audit Trail Backup &amp; Restore Server</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Catatan permanen aktivitas ekspor terverifikasi dan restore sistem (zona waktu WITA).
                </p>
              </div>

              {serverAuditLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Belum ada catatan audit ekspor/restore pada server.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
                  {serverAuditLogs.slice(0, 25).map((log) => (
                    <div key={log.id} className="p-3 space-y-1 hover:bg-slate-50">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-[#023e8a]">{log.aksi}</span>
                        <span className="text-slate-400 font-mono">{log.waktu}</span>
                      </div>
                      <p className="text-xs text-slate-700 leading-snug">{log.detail}</p>
                      <p className="text-[10px] text-slate-500">Aktor: {log.user}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Backup & Restore Local SQL File */}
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
                  Klik tombol <strong>"Download SQL Terbaru"</strong>, lalu buka phpMyAdmin &rarr; Pilih DB <code>db_cuti_dilmilti5</code> &rarr; Klik <strong>Import</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={backupDatabase}
              className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-4 py-2 rounded-xl shrink-0 text-xs shadow flex items-center gap-1.5 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download SQL Terbaru</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Export Backup SQL Card */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Download className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Ekspor Database (.SQL)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tekan tombol di bawah untuk mengunduh dump <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono font-bold text-slate-800">.sql</code> berisi pernyataan SQL INSERT standar MySQL serta metadata LOSARI DILMILTI V MAKASSAR.
                </p>
                <ul className="text-xs text-slate-700 space-y-1.5 list-disc pl-5">
                  <li>Data {pegawaiList.length} Personel beserta kuota cuti &amp; TTD Digital</li>
                  <li>Daftar {permohonanList.length} pengajuan dan riwayat persetujuan cuti</li>
                  <li>Profil instansi, kop surat, dan konfigurasi penomoran surat</li>
                  <li>Daftar delegasi Pelaksana Harian (Plh) Pimpinan</li>
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={backupDatabase}
                  className="w-full flex items-center justify-center gap-2 bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold py-3 rounded-xl text-xs shadow-md transition cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-300" />
                  <span>Download File Backup (.SQL) Sekarang</span>
                </button>
              </div>
            </div>

            {/* Import Restore SQL Card */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Impor Database (Restore dari Backup SQL)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Pilih file backup <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono font-bold text-slate-800">.sql</code> untuk memulihkan status lokal aplikasi. Untuk restore penuh tingkat server dengan dry-run &amp; snapshot otomatis, gunakan tab <strong>1. Backup &amp; Restore JSON Terverifikasi</strong>.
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
                  <div
                    className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                      restoreMessage.success
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}
                  >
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
                <Award className="w-4 h-4 text-[#023e8a] shrink-0" />
                <span>Satuan Kerja: {instansiConfig.namaInstansi}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Direct Database & REST API Connector */}
      {activeSubTab === 'direct_db' && <DirectDbApiConnector />}

      {/* TAB 4: XAMPP PHP Bundle Export */}
      {activeSubTab === 'xampp_zip' && <XamppExport />}
    </div>
  );
};

export const BackupRestore: React.FC = () => {
  const { currentUser } = useApp();

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-800">Akses Dibatasi</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Menu Backup &amp; Restore Database hanya dapat diakses oleh user dengan role <strong>Administrator</strong>.
        </p>
      </div>
    );
  }

  return <BackupRestoreAdminContent />;
};
