import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { PermohonanCuti } from '../types';
import { downloadXamppZip } from '../utils/downloadXamppZip';
import { formatDDMMYYYY } from '../utils/dateUtils';
import {
  isAwaitingKadilmilti,
  isAtasanProposedSuspension,
  isPendingStatus,
  isPendingUserAction,
  isOfficiallySuspended,
  hasActiveCancellationRequest,
  isApprovedFinal,
  canApplicantCancelDirectly,
  canApplicantRequestCancellation,
  getSuspensionMetadata,
  getSubordinateHierarchy
} from '../utils/approvalUtils';
import {
  buildCancellationSummary,
  isInactivePermohonan,
  resolveLifecycleStatus
} from '../utils/cancellationStateMachine';
import { computeAnnualLeaveBalance } from '../utils/leaveBalanceUtils';
import { JenisAksiPembatalan } from '../types';
import { 
  CalendarCheck2, 
  Hourglass, 
  CheckCircle2, 
  XCircle, 
  FileText, 
  Users, 
  Clock, 
  ShieldAlert,
  ArrowRight,
  TrendingUp,
  Building2,
  UserCheck,
  Filter,
  ShieldCheck,
  Search,
  Download,
  FolderArchive,
  Ban,
  X,
  Info,
  BookOpen,
  PlusCircle,
  ChevronDown,
  Database,
  Sparkles
} from 'lucide-react';

interface DashboardProps {
  setActiveTab: (tab: string) => void;
  setSelectedPermohonanId: (id: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ setActiveTab, setSelectedPermohonanId }) => {
  const { 
    currentUser, 
    permohonanList, 
    pegawaiList, 
    plhDelegations, 
    cancelPermohonan,
    requestCancellationOrSuspension,
    dbStatus, 
    isDbSyncing,
    isCurrentUserPlhKadilmilti,
    isCurrentUserPlhWakadilmilti,
    isCurrentUserPlhAtasanLangsung
  } = useApp();

  const [cancelModalItem, setCancelModalItem] = useState<any>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [cancelError, setCancelError] = useState('');

  const [reqCancelItem, setReqCancelItem] = useState<PermohonanCuti | null>(null);
  const [reqCancelJenis, setReqCancelJenis] = useState<JenisAksiPembatalan>('PEMBATALAN');
  const [reqCancelReason, setReqCancelReason] = useState('');
  const [reqCancelError, setReqCancelError] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showQuotaTooltip, setShowQuotaTooltip] = useState(false);
  const [showBackendInfo, setShowBackendInfo] = useState(false);

  // Role privilege check: Admin, HR, or Kadilmilti (Pimpinan) have full viewing access
  const isHighLevelRole = currentUser.role === 'ADMIN' || currentUser.role === 'HR' || currentUser.role === 'KADILMILTI';
  const isHR = currentUser.role === 'HR' || currentUser.role === 'ADMIN';

  // Recursive subordinates hierarchy (direct + subordinates of direct subordinates, excluding self)
  const subordinateHierarchy = getSubordinateHierarchy(currentUser.id, pegawaiList);
  const directSubordinateIds = subordinateHierarchy.directIds;
  const subordinateIds = subordinateHierarchy.ids;
  const subordinateDepthById = subordinateHierarchy.depthById;

  // All subordinate records (recursive tree)
  const mySubordinates = pegawaiList.filter(p => subordinateIds.includes(p.id));
  const isAtasan = currentUser.role === 'ATASAN_LANGSUNG' || currentUser.role === 'KADILMIL' || currentUser.role === 'KADILMILTOR' || currentUser.role === 'KADILMILTI' || mySubordinates.length > 0;

  // Filter state for "Daftar Permohonan Cuti Terbaru"
  const [recentFilter, setRecentFilter] = useState<'SUBORDINATES' | 'SUBORDINATES_AND_ME' | 'ALL' | 'MY_OWN'>(
    isHighLevelRole && !isHR ? 'ALL' : isAtasan || isHR ? 'SUBORDINATES' : 'MY_OWN'
  );
  const [searchTerm, setSearchTerm] = useState('');

  // My leave requests
  const myLeaves = permohonanList.filter(p => p.pegawaiId === currentUser.id || p.plhPegawaiId === currentUser.id);

  // Pending annual leave days in approval pipeline for currentUser
  const pendingMyAnnualLeaves = permohonanList
    .filter(p => p.pegawaiId === currentUser.id && p.jenisCuti === 'CUTI_TAHUNAN' && isPendingStatus(p))
    .reduce((sum, p) => sum + (p.jumlahHari || 0), 0);

  // Conditional N-1 carry-over / SK Penangguhan + FIFO bucket balance
  const myBalance = computeAnnualLeaveBalance(currentUser.kuotaCuti);
  const totalHakCutiTahunan = myBalance.totalHak;
  const sisaCutiTahunanSistem = myBalance.sisaTotal;
  const sisaCutiTahunanEfektif = Math.max(0, sisaCutiTahunanSistem - pendingMyAnnualLeaves);

  // Filtered requests list according to account authority
  const recentPermohonanList = permohonanList.filter(p => {
    // Search match
    const matchesSearch = 
      (p.namaPegawai || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.nomorSurat || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.jabatan || '').toLowerCase().includes(searchTerm.toLowerCase());

    if (!matchesSearch) return false;

    // Status filter match
    if (statusFilter !== 'ALL') {
      if (statusFilter === 'MENUNGGU') {
        if (!isPendingStatus(p)) return false;
      } else if (statusFilter === 'MENUNGGU_KADILMILTI') {
        if (!isAwaitingKadilmilti(p)) return false;
      } else if (statusFilter === 'DISETUJUI') {
        if (!isApprovedFinal(p)) return false;
      } else if (statusFilter === 'DITANGGUHKAN') {
        if (isInactivePermohonan(p) || p.status !== 'DITANGGUHKAN' || isAwaitingKadilmilti(p)) return false;
      } else if (statusFilter === 'DITOLAK') {
        if (isInactivePermohonan(p) || isAwaitingKadilmilti(p) || (p.status !== 'DITOLAK' && p.status !== 'DITANGGUHKAN')) return false;
      } else if (statusFilter === 'NON_AKTIF') {
        if (!isInactivePermohonan(p)) return false;
      } else if (statusFilter === 'DIBATALKAN') {
        if (resolveLifecycleStatus(p) !== 'CANCELLED') return false;
      } else if (statusFilter === 'VOID' || statusFilter === 'ARCHIVED') {
        if (resolveLifecycleStatus(p) !== statusFilter) return false;
      } else {
        if (isInactivePermohonan(p) || p.status !== statusFilter) return false;
      }
    }

    // Regular pegawai (not Atasan and not HR): STRICTLY ONLY see their own requests
    if (!isAtasan && !isHR) {
      return p.pegawaiId === currentUser.id || p.plhPegawaiId === currentUser.id;
    }

    if (recentFilter === 'MY_OWN') {
      return p.pegawaiId === currentUser.id;
    }

    if (isHighLevelRole && recentFilter === 'ALL' && !isHR) {
      return true; // Full view for Admin, Kadilmilti (non-HR)
    }

    if (recentFilter === 'SUBORDINATES_AND_ME') {
      if (isHR) {
        return (
          subordinateIds.includes(p.pegawaiId) ||
          p.pegawaiId === currentUser.id ||
          p.plhPegawaiId === currentUser.id ||
          p.status === 'MENUNGGU_VERIFIKASI_HR'
        );
      }
      return (
        subordinateIds.includes(p.pegawaiId) ||
        p.pegawaiId === currentUser.id ||
        p.plhPegawaiId === currentUser.id
      );
    }

    // Strict subordinate-only monitoring ('SUBORDINATES'): recursive subordinates only, EXCLUDING own requests
    if (isHR && recentFilter === 'SUBORDINATES') {
      return p.pegawaiId !== currentUser.id && (p.status === 'MENUNGGU_VERIFIKASI_HR' || subordinateIds.includes(p.pegawaiId));
    }

    return p.pegawaiId !== currentUser.id && subordinateIds.includes(p.pegawaiId);
  });

  // Metrics calculation according to user role scope
  const baseMetricsList = (!isAtasan && !isHR) 
    ? myLeaves 
    : (recentFilter === 'ALL' && isHighLevelRole && !isHR) 
      ? permohonanList 
      : recentFilter === 'MY_OWN'
      ? permohonanList.filter(p => p.pegawaiId === currentUser.id)
      : recentFilter === 'SUBORDINATES'
      ? permohonanList.filter(p => p.pegawaiId !== currentUser.id && (subordinateIds.includes(p.pegawaiId) || (isHR && p.status === 'MENUNGGU_VERIFIKASI_HR')))
      : permohonanList.filter(p => subordinateIds.includes(p.pegawaiId) || p.pegawaiId === currentUser.id || p.plhPegawaiId === currentUser.id || (isHR && p.status === 'MENUNGGU_VERIFIKASI_HR'));

  // Subordinate leave requests waiting for currentUser's action/approval
  const pendingSubordinateApprovals = permohonanList.filter(p =>
    isPendingUserAction(p, currentUser, pegawaiList, {
      isCurrentUserPlhKadilmilti,
      isCurrentUserPlhWakadilmilti,
      isCurrentUserPlhAtasanLangsung
    })
  );

  // Active leave progress for currentUser's own requests
  const activeMyLeaves = myLeaves.filter(p => p.pegawaiId === currentUser.id);

  const totalPermohonanCount = baseMetricsList.length;
  const totalApproved = baseMetricsList.filter(p => p.status === 'DISETUJUI' || p.status === 'DISETUJUI_DENGAN_PERUBAHAN').length;
  const totalPending = baseMetricsList.filter(p => isPendingStatus(p)).length;
  const totalRejected = baseMetricsList.filter(p => !isAwaitingKadilmilti(p) && (p.status === 'DITOLAK' || p.status === 'DITANGGUHKAN')).length;

  const getStatusBadge = (item: PermohonanCuti) => {
    if (isInactivePermohonan(item)) {
      const summary = buildCancellationSummary(item);
      return (
        <div className="inline-flex flex-col items-start">
          <span className="px-2.5 py-1 bg-slate-200 text-slate-700 text-xs font-bold rounded-full border border-slate-300">
            {summary?.badgeText || 'CANCELLED'}
          </span>
          <span className="text-[10px] text-emerald-700 font-semibold mt-0.5">✓ Kuota cuti utuh</span>
        </div>
      );
    }

    if (isAwaitingKadilmilti(item)) {
      if (isAtasanProposedSuspension(item)) {
        return (
          <div className="inline-flex flex-col items-start gap-0.5">
            <span className="px-2.5 py-1 bg-orange-100 text-orange-900 text-xs font-bold rounded-full border border-orange-300">
              Tahap 3: Menunggu Kadilmilti
            </span>
            <span className="text-[10px] text-orange-700 font-semibold">⚠️ Usulan Ditangguhkan Atasan</span>
          </div>
        );
      }
      return <span className="px-2.5 py-1 bg-indigo-100 text-indigo-800 text-xs font-bold rounded-full border border-indigo-300">Tahap 3: Keputusan Kadilmilti</span>;
    }

    switch (item.status) {
      case 'DISETUJUI':
        return (
          <div className="inline-flex flex-col items-start gap-0.5">
            <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full border border-emerald-300">Disetujui Kadilmilti</span>
            {hasActiveCancellationRequest(item) && item.pengajuanPembatalan && (
              <span className="text-[10px] text-orange-700 font-semibold">
                ⏳ Usulan {item.pengajuanPembatalan.jenis} ({item.pengajuanPembatalan.tahap.replace(/_/g, ' ')})
              </span>
            )}
          </div>
        );
      case 'DISETUJUI_DENGAN_PERUBAHAN':
        return (
          <div className="inline-flex flex-col items-start gap-0.5">
            <span className="px-2.5 py-1 bg-teal-100 text-teal-800 text-xs font-bold rounded-full border border-teal-300">Disetujui Dg Perubahan</span>
            {hasActiveCancellationRequest(item) && item.pengajuanPembatalan && (
              <span className="text-[10px] text-orange-700 font-semibold">
                ⏳ Usulan {item.pengajuanPembatalan.jenis} ({item.pengajuanPembatalan.tahap.replace(/_/g, ' ')})
              </span>
            )}
          </div>
        );
      case 'MENUNGGU_VERIFIKASI_HR':
        return <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full border border-amber-300">Tahap 1: Verifikasi HR</span>;
      case 'MENUNGGU_ATASAN_LANGSUNG':
        return <span className="px-2.5 py-1 bg-sky-100 text-sky-800 text-xs font-bold rounded-full border border-sky-300">Tahap 2: Pertimbangan Atasan</span>;
      case 'DITANGGUHKAN': {
        const meta = getSuspensionMetadata(item);
        return (
          <div className="inline-flex flex-col items-start gap-0.5">
            <span className="px-2.5 py-1 bg-orange-100 text-orange-900 text-xs font-bold rounded-full border border-orange-300">
              {item.keputusanKadilmilti ? 'Ditangguhkan Kadilmilti' : 'Ditangguhkan'}
            </span>
            <span className="text-[10px] text-emerald-700 font-semibold">
              ✓ Hak cuti utuh (Thn {meta.tahunHakCuti})
            </span>
          </div>
        );
      }
      case 'DIBATALKAN':
        return (
          <div className="inline-flex flex-col items-start">
            <span className="px-2.5 py-1 bg-slate-200 text-slate-700 text-xs font-bold rounded-full border border-slate-300">Dibatalkan</span>
            <span className="text-[10px] text-emerald-700 font-semibold mt-0.5">✓ Kuota cuti utuh</span>
          </div>
        );
      default:
        return (
          <div className="inline-flex flex-col items-start">
            <span className="px-2.5 py-1 bg-rose-100 text-rose-800 text-xs font-bold rounded-full border border-rose-300">Ditolak</span>
            <span className="text-[10px] text-emerald-700 font-semibold mt-0.5">✓ Kuota cuti utuh</span>
          </div>
        );
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] p-6 rounded-2xl text-white shadow-xl border border-[#023e8a]/50 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <div className="flex items-center gap-2 text-amber-400 font-semibold text-xs uppercase tracking-wider">
            <Building2 className="w-4 h-4" />
            LOSARI DILMILTI V MAKASSAR • Pengadilan Militer Tinggi V &amp; Jajaran
          </div>
          <h2 className="text-2xl font-black mt-1 text-slate-100">
            Selamat Datang, {currentUser.nama}
          </h2>
          <p className="text-sm text-slate-200 mt-1 max-w-2xl">
            {currentUser.jabatan} — Unit: <span className="text-amber-300 font-semibold">{currentUser.unitBagian}</span>
          </p>

          {/* Dynamic Backend Status Indicator */}
          <div className="flex flex-wrap items-center gap-2.5 mt-3">
            <div className="relative inline-block">
              <button
                type="button"
                onClick={() => setShowBackendInfo(!showBackendInfo)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition shadow-xs cursor-pointer ${
                  dbStatus?.isConnected
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40 hover:bg-emerald-500/30'
                    : 'bg-sky-500/20 text-sky-200 border-sky-400/40 hover:bg-sky-500/30'
                }`}
                title="Status backend dan penyimpanan data (Klik untuk info)"
              >
                <span className={`w-2 h-2 rounded-full ${dbStatus?.isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-sky-400 animate-pulse'}`} />
                <span className="font-mono text-[11px]">
                  {isDbSyncing ? 'Sinkronisasi Database...' : (dbStatus?.isConnected ? 'MySQL Terhubung' : 'Mode Lokal (Dev Aktif)')}
                </span>
                <Info className="w-3 h-3 text-sky-300 ml-0.5" />
              </button>

              {/* Backend Details Popover */}
              {showBackendInfo && (
                <div className="absolute left-0 top-full mt-2 w-80 p-3.5 bg-slate-900/95 backdrop-blur-md border border-slate-700 text-white rounded-xl shadow-2xl z-50 text-left animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
                    <span className="font-bold text-xs text-sky-300 flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-emerald-400" />
                      Status Sistem & Penyimpanan Data
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowBackendInfo(false)}
                      className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {dbStatus?.isConnected
                      ? `Terkoneksi langsung ke database MySQL phpMyAdmin (${dbStatus.database || 'e_cuti_dilmilti'}). Transaksi pengajuan dan persetujuan tersimpan secara real-time.`
                      : 'Sistem beroperasi dalam Mode Lokal (Development Ready) dengan penyimpanan persisten browser. Seluruh data permohonan, kuota, dan riwayat tersimpan aman serta dapat disinkronkan ke server MySQL kapan saja.'}
                  </p>
                </div>
              )}
            </div>

            <span className="text-[11px] text-slate-300 bg-white/10 border border-white/15 px-2.5 py-0.5 rounded-full font-medium">
              LOSARI Dilmilti V • BKN 7/2021
            </span>
          </div>
        </div>

        {/* Sisa Cuti Box with Interactive Tooltip */}
        <div className="relative flex items-center gap-3 bg-[#012f6c] p-3.5 rounded-2xl border border-amber-500/40 shadow-inner">
          <div className="text-right">
            <div className="text-xs text-slate-300 font-medium">Sisa Cuti Tahunan Anda</div>
            <div className="text-2xl font-black text-amber-400">
              {sisaCutiTahunanSistem} Hari
            </div>
            
            {/* Interactive Tooltip Trigger on Quota */}
            <div className="relative inline-block text-right mt-0.5">
              <button
                type="button"
                onClick={() => setShowQuotaTooltip(!showQuotaTooltip)}
                className="text-[11px] text-amber-200/90 hover:text-white font-medium inline-flex items-center gap-1 underline decoration-dotted decoration-amber-400/80 cursor-pointer transition"
                title="Klik untuk melihat penjelasan regulasi BKN & sumber saldo N-1"
              >
                <span>N: {myBalance.sisaN}/{myBalance.hakN} | N-1: {myBalance.sisaN1}/{myBalance.diakuiN1} | Terpakai: {myBalance.terpakaiTotal}</span>
                <Info className="w-3 h-3 text-amber-300 shrink-0" />
              </button>
              <div className="mt-1 flex justify-end">
                <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  myBalance.hasActiveSk
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                    : 'bg-slate-800/70 text-amber-200 border-amber-400/30'
                }`}>
                  {myBalance.sumberN1Label}
                </span>
              </div>

              {/* Interactive Tooltip Card */}
              {showQuotaTooltip && (
                <div 
                  className="absolute right-0 top-full mt-2 w-80 sm:w-96 p-4 bg-slate-950/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-amber-500/50 z-50 text-left animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-amber-400" />
                      <span className="font-bold text-xs text-amber-400">
                        Regulasi Cuti Tahunan (BKN 7/2021 &amp; FIFO)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowQuotaTooltip(false)}
                      className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="text-xs space-y-2 text-slate-300 leading-relaxed">
                    <div className="p-2.5 bg-slate-900/90 rounded-xl border border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-amber-300 text-[11px]">N-1 (Sisa Tahun Lalu — Dipotong Pertama):</strong>
                        <span className="text-amber-400 font-bold font-mono text-[11px] whitespace-nowrap">
                          {myBalance.sisaN1} / {myBalance.diakuiN1} Hr
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-300 mt-1">
                        Sumber: <strong className={myBalance.hasActiveSk ? 'text-emerald-300' : 'text-amber-200'}>{myBalance.sumberN1Label}</strong>. Sisa riil tahun lalu: {myBalance.rawSisaN1} hari.
                        {myBalance.isClampedByRealBalance && (
                          <span className="block text-amber-300 mt-0.5">
                            * Hari SK ({myBalance.skHariDiminta} hr) dibatasi ke sisa riil tahun lalu ({myBalance.rawSisaN1} hr).
                          </span>
                        )}
                        {myBalance.isAutoCappedAt6 && (
                          <span className="block text-slate-400 mt-0.5">
                            * Tanpa SK penangguhan aktif, saldo pindahan otomatis dibatasi maks. 6 hari kerja.
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="p-2.5 bg-slate-900/90 rounded-xl border border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-amber-300 text-[11px]">N (Hak Tahun Berjalan):</strong>
                        <span className="text-amber-400 font-bold font-mono text-[11px] whitespace-nowrap">
                          {myBalance.sisaN} / {myBalance.hakN} Hr
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-300 mt-1">
                        Total hak aktif N + N-1 = {totalHakCutiTahunan} hari kerja. Pemotongan memakai metode <strong>FIFO</strong> (bucket N-1 habis terlebih dahulu sebelum bucket N).
                      </p>
                    </div>

                    <div className="p-2.5 bg-slate-900/90 rounded-xl border border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-amber-300 text-[11px]">Terpakai (Telah Disetujui Pimpinan):</strong>
                        <span className="text-rose-400 font-bold font-mono text-[11px] whitespace-nowrap">
                          {myBalance.terpakaiTotal} Hari
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-300 mt-1">
                        Rincian FIFO: N-1 terpakai <strong className="text-white">{myBalance.terpakaiN1} hr</strong> • N terpakai <strong className="text-white">{myBalance.terpakaiN} hr</strong>. Jika cuti dibatalkan/dicabut, hari dikembalikan ke bucket asal.
                      </p>
                    </div>

                    {pendingMyAnnualLeaves > 0 && (
                      <div className="p-2.5 bg-amber-950/60 rounded-xl border border-amber-600/60">
                        <div className="flex items-center justify-between">
                          <strong className="text-amber-300 text-[11px]">Sedang Dalam Proses Verifikasi:</strong>
                          <span className="text-amber-300 font-bold font-mono text-[11px]">{pendingMyAnnualLeaves} Hari</span>
                        </div>
                        <p className="text-[10px] text-amber-200/90 mt-1">
                          Sisa kuota efektif Anda yang dapat diajukan saat ini adalah <strong className="text-white underline">{sisaCutiTahunanEfektif} Hari</strong> agar tidak terjadi pengajuan melebihi kuota.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 mt-2 border-t border-slate-800/80 text-[10px] text-emerald-400 font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Perhitungan otomatis oleh sistem kepegawaian Dilmilti V.</span>
                  </div>
                </div>
              )}
            </div>

          </div>
          <button
            onClick={() => setActiveTab('pengajuan')}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs transition shadow-lg flex items-center gap-1.5 shrink-0 cursor-pointer transform active:scale-95"
          >
            + Ajukan Cuti
          </button>
        </div>
      </div>

      {/* NOTIFIKASI PENGAJUAN CUTI BAWAHAN YANG HARUS DIAPPROVE */}
      {pendingSubordinateApprovals.length > 0 && (
        <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/15 to-orange-500/10 border-2 border-amber-500/60 rounded-2xl p-5 shadow-lg space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start md:items-center gap-3 text-amber-950">
              <div className="p-2.5 bg-amber-500 text-slate-950 rounded-xl shadow-md shrink-0">
                <ShieldAlert className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <h3 className="text-base font-black text-amber-950">
                  Notifikasi: Terdapat {pendingSubordinateApprovals.length} Permohonan Cuti Bawahan / Personel Perlu Persetujuan Anda
                </h3>
                <p className="text-xs text-amber-900 font-medium mt-0.5">
                  Segera lakukan verifikasi & persetujuan agar proses alur hirarki persetujuan berjalan lancar.
                </p>
              </div>
            </div>
            <button
              onClick={() => setActiveTab('persetujuan')}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs shadow-md transition shrink-0 flex items-center gap-1.5 self-start md:self-auto"
            >
              Proses Persetujuan Sekarang <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
            {pendingSubordinateApprovals.slice(0, 3).map(item => (
              <div key={item.id} className="p-3 bg-white/90 border border-amber-300/80 rounded-xl text-xs space-y-1 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 truncate max-w-[170px]">{item.namaPegawai}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200">
                    {item.status === 'MENUNGGU_VERIFIKASI_HR'
                      ? 'Verifikasi HR'
                      : item.status === 'MENUNGGU_ATASAN_LANGSUNG'
                      ? 'Atasan Langsung'
                      : isAtasanProposedSuspension(item)
                      ? 'Kadilmilti (Usulan Tangguhkan)'
                      : 'Kadilmilti'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-700">{item.jabatan}</div>
                <div className="text-[10px] text-slate-600 font-medium">
                  {(item.jenisCuti || '').replace('CUTI_', '')} ({item.jumlahHari} Hari) • {formatDDMMYYYY(item.tanggalMulai)} s/d {formatDDMMYYYY(item.tanggalSelesai)}
                </div>
              </div>
            ))}
            {pendingSubordinateApprovals.length > 3 && (
              <div className="p-3 bg-amber-100/60 border border-amber-300/80 rounded-xl text-xs flex items-center justify-center font-bold text-amber-900">
                + {pendingSubordinateApprovals.length - 3} Permohonan Lainnya
              </div>
            )}
          </div>
        </div>
      )}

      {/* NOTIFIKASI STATUS PROGRES CUTI SAYA */}
      {activeMyLeaves.length > 0 && (
        <div className="bg-white border border-indigo-200 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-indigo-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-indigo-100 text-indigo-800 rounded-xl">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  Status Progres Pengajuan Cuti Anda
                </h3>
                <p className="text-xs text-slate-600">
                  Pantau posisi berkas pengajuan cuti Anda dalam alur hirarki persetujuan.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold px-3 py-1 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-200">
              {activeMyLeaves.filter(p => isPendingStatus(p)).length} Berkas Aktif
            </span>
          </div>

          <div className="space-y-3">
            {activeMyLeaves.map(item => {
              const isKepala = (item.jabatan || '').toLowerCase().includes('kepala pengadilan militer') || (item.jabatan || '').toLowerCase().startsWith('kadilmil') || currentUser.role === 'KADILMIL' || currentUser.role === 'KADILMILTOR' || currentUser.role === 'KADILMILTI';
              return (
                <div key={item.id} className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-bold text-amber-900">{item.nomorSurat}</span>
                      <h4 className="font-bold text-sm text-slate-900">
                        {(item.jenisCuti || '').replace('CUTI_', '')} — {item.jumlahHari} Hari ({formatDDMMYYYY(item.tanggalMulai)} s/d {formatDDMMYYYY(item.tanggalSelesai)})
                      </h4>
                    </div>
                    <div>
                      {getStatusBadge(item)}
                    </div>
                  </div>

                  {/* Step Progress Tracker Bar */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 text-[11px]">
                    {/* Step 1: HR */}
                    <div className={`p-2 rounded-lg border text-center ${item.verifikasiHr ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-amber-50 border-amber-300 text-amber-900 font-bold animate-pulse'}`}>
                      <div className="font-bold">1. Verifikasi HR</div>
                      <div className="text-[10px] mt-0.5">
                        {item.verifikasiHr ? '✓ Verifikasi Selesai' : '⏳ Dalam Verifikasi'}
                      </div>
                    </div>

                    {/* Step 2: Atasan Langsung */}
                    <div className={`p-2 rounded-lg border text-center ${
                      isKepala
                        ? 'bg-sky-50 border-sky-200 text-sky-800'
                        : item.persetujuanAtasanLangsung?.keputusan === 'TANGGUHKAN'
                        ? 'bg-orange-50 border-orange-300 text-orange-900 font-semibold'
                        : item.persetujuanAtasanLangsung?.keputusan === 'TOLAK'
                        ? 'bg-rose-50 border-rose-300 text-rose-900 font-semibold'
                        : item.persetujuanAtasanLangsung
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                        : item.verifikasiHr
                        ? 'bg-amber-50 border-amber-300 text-amber-900 font-bold animate-pulse'
                        : 'bg-slate-100 border-slate-200 text-slate-400'
                    }`}>
                      <div className="font-bold">2. Pertimbangan Atasan</div>
                      <div className="text-[10px] mt-0.5">
                        {isKepala
                          ? '⚡ Bypass (Kepala Pengadilan)'
                          : item.persetujuanAtasanLangsung?.keputusan === 'TANGGUHKAN'
                          ? '⚠️ Usulan Ditangguhkan'
                          : item.persetujuanAtasanLangsung?.keputusan === 'TOLAK'
                          ? '✕ Ditolak Atasan'
                          : item.persetujuanAtasanLangsung
                          ? '✓ Disetujui Atasan'
                          : '⏳ Menunggu Atasan'}
                      </div>
                    </div>

                    {/* Step 3: Kadilmilti */}
                    <div className={`p-2 rounded-lg border text-center ${
                      item.keputusanKadilmilti
                        ? item.keputusanKadilmilti.keputusan === 'TANGGUHKAN'
                          ? 'bg-orange-50 border-orange-300 text-orange-900 font-semibold'
                          : item.keputusanKadilmilti.keputusan === 'TOLAK'
                          ? 'bg-rose-50 border-rose-300 text-rose-900 font-semibold'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                        : (isAwaitingKadilmilti(item) || (isKepala && item.verifikasiHr))
                        ? 'bg-amber-50 border-amber-300 text-amber-900 font-bold animate-pulse'
                        : 'bg-slate-100 border-slate-200 text-slate-400'
                    }`}>
                      <div className="font-bold">3. Keputusan Kadilmilti</div>
                      <div className="text-[10px] mt-0.5">
                        {item.keputusanKadilmilti
                          ? item.keputusanKadilmilti.keputusan === 'TANGGUHKAN'
                            ? '⚠️ Ditangguhkan Resmi'
                            : item.keputusanKadilmilti.keputusan === 'TOLAK'
                            ? '✕ Ditolak Kadilmilti'
                            : '✓ Surat Izin Terbit'
                          : isAtasanProposedSuspension(item)
                          ? '⏳ Menunggu Pengesahan'
                          : '⏳ Menunggu Keputusan'}
                      </div>
                    </div>
                  </div>

                  {(item.status === 'DISETUJUI' || item.status === 'DISETUJUI_DENGAN_PERUBAHAN') && (
                    <div className="pt-2 flex justify-end gap-2">
                      {canApplicantRequestCancellation(item, currentUser.id) && (
                        <button
                          onClick={() => {
                            setReqCancelError('');
                            setReqCancelReason('');
                            setReqCancelJenis('PEMBATALAN');
                            setReqCancelItem(item);
                          }}
                          className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold rounded-lg text-xs transition cursor-pointer"
                        >
                          Ajukan Pembatalan/Penangguhan
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setSelectedPermohonanId(item.id);
                          setActiveTab('rekap');
                        }}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Cetak Surat Cuti Resmi
                      </button>
                    </div>
                  )}

                  {isOfficiallySuspended(item) && (
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-700">
                        ✓ Hak cuti utuh (Tahun {getSuspensionMetadata(item).tahunHakCuti})
                      </span>
                      <button
                        onClick={() => {
                          setSelectedPermohonanId(item.id);
                          setActiveTab('rekap');
                        }}
                        className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-xs transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Cetak Berita Acara Penangguhan
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Permohonan */}
        <div className="bg-white p-5 rounded-2xl border border-slate-300/80 shadow-sm hover:border-[#023e8a]/40 transition flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Total Permohonan</p>
            <h3 className="text-2xl font-black text-[#023e8a] mt-1">{totalPermohonanCount}</h3>
            <span className="text-[11px] text-slate-600 font-medium">
              {!isAtasan && !isHR ? 'Dokumen akun Anda' : 'Dokumen terdaftar'}
            </span>
          </div>
          <div className="w-12 h-12 bg-[#023e8a]/10 text-[#023e8a] rounded-xl flex items-center justify-center font-bold border border-[#023e8a]/20">
            <FileText className="w-6 h-6" />
          </div>
        </div>

        {/* Perlu Persetujuan */}
        <div className="bg-amber-50/70 p-5 rounded-2xl border border-amber-300 shadow-sm hover:border-amber-400 transition flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-amber-950 uppercase tracking-wider">Perlu Persetujuan</p>
            <h3 className="text-2xl font-black text-amber-950 mt-1">{totalPending}</h3>
            <span className="text-[11px] text-amber-900 font-semibold">Dalam proses alur hirarki</span>
          </div>
          <div className="w-12 h-12 bg-amber-500 text-slate-950 rounded-xl flex items-center justify-center font-bold shadow-xs">
            <Hourglass className="w-6 h-6 animate-spin" style={{ animationDuration: '8s' }} />
          </div>
        </div>

        {/* Telah Disetujui */}
        <div className="bg-emerald-50/70 p-5 rounded-2xl border border-emerald-300 shadow-sm hover:border-emerald-400 transition flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-emerald-950 uppercase tracking-wider">Telah Disetujui</p>
            <h3 className="text-2xl font-black text-emerald-950 mt-1">{totalApproved}</h3>
            <span className="text-[11px] text-emerald-900 font-semibold">Surat izin terbit resmi</span>
          </div>
          <div className="w-12 h-12 bg-emerald-600 text-white rounded-xl flex items-center justify-center font-bold shadow-xs">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        {/* Ditangguhkan / Ditolak */}
        <div className="bg-rose-50/70 p-5 rounded-2xl border border-rose-300 shadow-sm hover:border-rose-400 transition flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-rose-950 uppercase tracking-wider">Ditangguhkan / Ditolak</p>
            <h3 className="text-2xl font-black text-rose-950 mt-1">{totalRejected}</h3>
            <span className="text-[11px] text-rose-900 font-semibold">Perlu penyesuaian/revisi</span>
          </div>
          <div className="w-12 h-12 bg-rose-600 text-white rounded-xl flex items-center justify-center font-bold shadow-xs">
            <XCircle className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Main Grid: Approvals & Leave Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        
        {/* Left Column (2 cols): Permohonan Terbaru */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            
            {/* Table Header & Controls */}
            <div className="p-4 bg-[#023e8a] text-white space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-amber-400" />
                  <h3 className="font-bold text-sm">
                    {isAtasan || isHR ? 'Daftar Permohonan Cuti' : 'Daftar Permohonan Cuti Saya'}
                  </h3>
                </div>
                
                <button 
                  onClick={() => setActiveTab('persetujuan')}
                  className="text-xs text-amber-300 hover:underline flex items-center gap-1 font-semibold shrink-0 cursor-pointer"
                >
                  Lihat Panel Persetujuan <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Subordinate Filter Controls & Search */}
              <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 pt-2 border-t border-[#012f6c] text-xs">
                
                {/* Filter Scope Toggle Buttons (wrap cleanly so 'Pengajuan Saya' never clips) */}
                <div className="flex flex-wrap items-center bg-[#012f6c] p-1.5 rounded-xl border border-[#023e8a]/50 gap-1.5">
                  {(isAtasan || isHR) ? (
                    <>
                      <button
                        onClick={() => setRecentFilter('SUBORDINATES')}
                        className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition text-[11px] whitespace-nowrap cursor-pointer ${
                          recentFilter === 'SUBORDINATES'
                            ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                            : 'text-slate-200 hover:text-white hover:bg-[#022c5c]'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        Bawahan
                      </button>

                      <button
                        onClick={() => setRecentFilter('SUBORDINATES_AND_ME')}
                        className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition text-[11px] whitespace-nowrap cursor-pointer ${
                          recentFilter === 'SUBORDINATES_AND_ME'
                            ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                            : 'text-slate-200 hover:text-white hover:bg-[#022c5c]'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        Bawahan &amp; Saya
                      </button>

                      <button
                        onClick={() => setRecentFilter('MY_OWN')}
                        className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition text-[11px] whitespace-nowrap cursor-pointer ${
                          recentFilter === 'MY_OWN'
                            ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                            : 'text-slate-200 hover:text-white hover:bg-[#022c5c]'
                        }`}
                      >
                        <UserCheck className="w-3.5 h-3.5 shrink-0" />
                        Pengajuan Saya
                      </button>

                      {isHighLevelRole && (
                        <button
                          onClick={() => setRecentFilter('ALL')}
                          className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition text-[11px] whitespace-nowrap cursor-pointer ${
                            recentFilter === 'ALL'
                              ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                              : 'text-slate-200 hover:text-white hover:bg-[#022c5c]'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          Semua Pegawai
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="px-3 py-1.5 text-amber-300 font-bold flex items-center gap-1.5 text-[11px]">
                      <UserCheck className="w-3.5 h-3.5 shrink-0" />
                      Pengajuan Cuti Akun Saya ({recentPermohonanList.length})
                    </span>
                  )}
                </div>

                {/* Filter Status Dropdown & Quick Search Input */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  {/* Status Dropdown */}
                  <div className="relative">
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="w-full sm:w-auto pl-3 pr-8 py-1.5 bg-[#012f6c] border border-[#023e8a]/50 rounded-xl text-xs text-slate-100 font-medium focus:ring-1 focus:ring-amber-400 focus:outline-none appearance-none cursor-pointer"
                      title="Filter status permohonan cuti"
                    >
                      <option value="ALL">Semua Status</option>
                      <option value="MENUNGGU">Semua Menunggu</option>
                      <option value="MENUNGGU_VERIFIKASI_HR">Menunggu HR</option>
                      <option value="MENUNGGU_ATASAN_LANGSUNG">Menunggu Atasan</option>
                      <option value="MENUNGGU_KADILMILTI">Menunggu Kadilmilti</option>
                      <option value="DISETUJUI">Telah Disetujui</option>
                      <option value="DITANGGUHKAN">Ditangguhkan</option>
                      <option value="DITOLAK">Ditolak</option>
                      <option value="NON_AKTIF">Semua Non-Aktif (Batal/Void/Arsip)</option>
                      <option value="DIBATALKAN">Dibatalkan (CANCELLED)</option>
                      <option value="VOID">Dibatalkan Sistem (VOID)</option>
                      <option value="ARCHIVED">Diarsipkan (ARCHIVED)</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-300 absolute right-2.5 top-2.5 pointer-events-none" />
                  </div>

                  {/* Search Input */}
                  <div className="relative w-full sm:w-44">
                    <Search className="w-3.5 h-3.5 text-slate-300 absolute left-2.5 top-2.5 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Cari permohonan..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 bg-[#012f6c] border border-[#023e8a]/50 rounded-xl text-xs text-slate-100 placeholder-slate-300 focus:ring-1 focus:ring-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

              </div>
            </div>

            {/* Scope Information Bar */}
            <div className="bg-amber-50/80 px-4 py-2 border-b border-amber-200/70 flex items-center justify-between text-xs text-amber-900 font-medium">
              <div className="flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  {!isAtasan && !isHR ? (
                    <>Mode Tampilan: <strong>Hanya Permohonan Cuti Akun Saya</strong> ({currentUser.nama})</>
                  ) : recentFilter === 'MY_OWN' ? (
                    <>Mode Tampilan: <strong>Permohonan Cuti Saya</strong></>
                  ) : recentFilter === 'SUBORDINATES' ? (
                    <>Mode Tampilan: <strong>Hanya Bawahan & Turunan ({directSubordinateIds.length} Langsung, {Math.max(0, subordinateIds.length - directSubordinateIds.length)} Turunan)</strong> — Pengajuan sendiri dipisahkan ke tab Pengajuan Saya</>
                  ) : recentFilter === 'SUBORDINATES_AND_ME' ? (
                    <>Mode Tampilan: <strong>Bawahan & Turunan ({mySubordinates.length} Personel) &amp; Pengajuan Saya</strong></>
                  ) : (
                    <>Mode Tampilan: <strong>Seluruh Permohonan Pegawai</strong> (Otoritas Khusus {currentUser.role})</>
                  )}
                  {statusFilter !== 'ALL' && (
                    <span className="ml-1.5 px-2 py-0.5 rounded bg-amber-200/90 text-amber-950 font-bold text-[10px]">
                      Filter: {statusFilter.replace(/_/g, ' ')}
                    </span>
                  )}
                </span>
              </div>
              <span className="font-bold text-[11px] bg-amber-200/80 text-amber-950 px-2 py-0.5 rounded-full">
                {recentPermohonanList.length} Permohonan
              </span>
            </div>

            {/* Mobile Card View (< md) - Zero Horizontal Scroll */}
            <div className="md:hidden divide-y divide-slate-100">
              {recentPermohonanList.length > 0 ? (
                recentPermohonanList.slice(0, 8).map((item) => (
                  <div key={item.id} className="p-4 space-y-3 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-bold text-slate-500 block">{item.nomorSurat}</span>
                        <h4 className="font-bold text-sm text-slate-900 leading-snug mt-0.5">{item.namaPegawai}</h4>
                        <p className="text-[11px] text-slate-500 leading-tight">{item.pangkatGolongan} — {item.jabatan}</p>
                      </div>
                      <span className="shrink-0 font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[10px]">
                        {(item.jenisCuti || '').replace('CUTI_', '')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-[11px]">
                      <span className="text-slate-700 font-medium">
                        {item.tanggalMulai} s/d {item.tanggalSelesai} ({item.jumlahHari} hari)
                      </span>
                      {getStatusBadge(item)}
                    </div>

                    <div className="flex flex-col gap-2">
                      {canApplicantCancelDirectly(item, currentUser.id) && (
                        <button
                          onClick={() => {
                            setCancelError('');
                            setCancelReasonInput('');
                            setCancelModalItem(item);
                          }}
                          className="w-full min-h-[42px] px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5 text-rose-600" />
                          Batalkan Pengajuan
                        </button>
                      )}
                      {canApplicantRequestCancellation(item, currentUser.id) && (
                        <button
                          onClick={() => {
                            setReqCancelError('');
                            setReqCancelReason('');
                            setReqCancelJenis('PEMBATALAN');
                            setReqCancelItem(item);
                          }}
                          className="w-full min-h-[42px] px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-xl text-xs font-bold transition cursor-pointer"
                        >
                          Ajukan Batal/Tangguh
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setSelectedPermohonanId(item.id);
                          setActiveTab('rekap');
                        }}
                        className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shadow-xs text-white ${
                          isOfficiallySuspended(item)
                            ? 'bg-amber-600 hover:bg-amber-700'
                            : 'bg-[#023e8a] hover:bg-[#012f6c]'
                        }`}
                      >
                        {isOfficiallySuspended(item) ? 'Cetak Penangguhan' : 'Cetak / Detail Form'}
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center space-y-3">
                  <div className="w-12 h-12 mx-auto bg-[#023e8a]/10 text-[#023e8a] rounded-2xl flex items-center justify-center border border-[#023e8a]/20">
                    <CalendarCheck2 className="w-6 h-6" />
                  </div>
                  <p className="font-bold text-sm text-slate-900">
                    {searchTerm || statusFilter !== 'ALL' ? 'Tidak Ada Permohonan Sesuai Filter' : 'Belum Ada Permohonan Cuti'}
                  </p>
                  <div className="flex flex-col gap-2 pt-1">
                    {(searchTerm || statusFilter !== 'ALL') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setStatusFilter('ALL');
                        }}
                        className="w-full min-h-[40px] px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-xl text-xs transition cursor-pointer"
                      >
                        Reset Filter
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('pengajuan')}
                      className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold rounded-xl text-xs shadow-md cursor-pointer"
                    >
                      <PlusCircle className="w-4 h-4 text-amber-400" />
                      + Buat Permohonan Baru
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Desktop Table View (>= md) */}
            <div className="hidden md:block divide-y divide-slate-100 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                    <th className="p-3">No. Surat</th>
                    <th className="p-3">Pemohon</th>
                    <th className="p-3">Jenis Cuti</th>
                    <th className="p-3">Tanggal</th>
                    <th className="p-3">Status Hirarki</th>
                    <th className="p-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentPermohonanList.length > 0 ? (
                    recentPermohonanList.slice(0, 8).map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50 transition">
                        <td className="p-3 font-mono text-slate-700 font-semibold">{item.nomorSurat}</td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{item.namaPegawai}</div>
                          <div className="text-[10px] text-slate-500">{item.pangkatGolongan} — {item.jabatan}</div>
                        </td>
                        <td className="p-3">
                          <span className="font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                            {(item.jenisCuti || '').replace('CUTI_', '')}
                          </span>
                        </td>
                        <td className="p-3 text-slate-600 font-medium">
                          {item.tanggalMulai} s/d {item.tanggalSelesai}
                          <span className="block text-[10px] text-slate-400">({item.jumlahHari} hari)</span>
                        </td>
                        <td className="p-3">{getStatusBadge(item)}</td>
                        <td className="p-3 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {/* Pemohon: Batalkan Pengajuan hanya sebelum keputusan final */}
                            {canApplicantCancelDirectly(item, currentUser.id) && (
                              <button
                                onClick={() => {
                                  setCancelError('');
                                  setCancelReasonInput('');
                                  setCancelModalItem(item);
                                }}
                                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                                title="Batalkan Pengajuan Cuti (sebelum keputusan final)"
                              >
                                <Ban className="w-3 h-3 text-rose-600" />
                                Batalkan Pengajuan
                              </button>
                            )}

                            {/* Pemohon: Ajukan Pembatalan / Penangguhan setelah disetujui */}
                            {canApplicantRequestCancellation(item, currentUser.id) && (
                              <button
                                onClick={() => {
                                  setReqCancelError('');
                                  setReqCancelReason('');
                                  setReqCancelJenis('PEMBATALAN');
                                  setReqCancelItem(item);
                                }}
                                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg text-[11px] font-bold transition cursor-pointer"
                                title="Ajukan pembatalan atau penangguhan cuti yang sudah disetujui"
                              >
                                Ajukan Batal/Tangguh
                              </button>
                            )}

                            <button
                              onClick={() => {
                                setSelectedPermohonanId(item.id);
                                setActiveTab('rekap');
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer shadow-xs text-white ${
                                isOfficiallySuspended(item)
                                  ? 'bg-amber-600 hover:bg-amber-700'
                                  : 'bg-[#023e8a] hover:bg-[#012f6c]'
                              }`}
                            >
                              {isOfficiallySuspended(item) ? 'Cetak Penangguhan' : 'Cetak / Detail Form'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="p-8 sm:p-12 text-center">
                        <div className="max-w-md mx-auto space-y-3">
                          <div className="w-14 h-14 mx-auto bg-[#023e8a]/10 text-[#023e8a] rounded-2xl flex items-center justify-center border border-[#023e8a]/20">
                            <CalendarCheck2 className="w-7 h-7" />
                          </div>
                          <div>
                            <h4 className="font-bold text-sm text-slate-900">
                              {searchTerm || statusFilter !== 'ALL'
                                ? 'Tidak Ada Permohonan Sesuai Filter'
                                : 'Belum Ada Permohonan Cuti'}
                            </h4>
                            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                              {searchTerm || statusFilter !== 'ALL'
                                ? 'Silakan sesuaikan kata kunci pencarian atau ubah filter status untuk melihat data lainnya.'
                                : recentFilter === 'SUBORDINATES'
                                ? 'Belum ada permohonan cuti dari personel bawahan langsung Anda pada periode ini.'
                                : 'Anda belum memiliki permohonan cuti yang aktif saat ini. Mulai ajukan permohonan cuti baru sekarang.'}
                            </p>
                          </div>
                          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                            {(searchTerm || statusFilter !== 'ALL') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchTerm('');
                                  setStatusFilter('ALL');
                                }}
                                className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-xl text-xs transition cursor-pointer"
                              >
                                Reset Filter
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setActiveTab('pengajuan')}
                              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold rounded-xl text-xs shadow-md transition transform active:scale-95 cursor-pointer"
                            >
                              <PlusCircle className="w-4 h-4 text-amber-400" />
                              + Buat Permohonan Baru
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column (1 col): Subordinates Monitoring & Quick Info */}
        <div className="space-y-6 flex flex-col min-w-0">
          
          {/* Subordinates Quick Widget */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3.5">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-600" />
                Bawahan &amp; Turunan ({mySubordinates.length})
              </h3>
              <button 
                onClick={() => setActiveTab('bawahan')}
                className="text-xs text-amber-600 hover:underline font-bold cursor-pointer"
              >
                Pantau
              </button>
            </div>

            {mySubordinates.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">
                Anda tidak memiliki bawahan dalam peta struktur saat ini.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {mySubordinates.map(sub => {
                  const subLeaves = permohonanList.filter(p => p.pegawaiId === sub.id && isApprovedFinal(p));
                  const subBalance = computeAnnualLeaveBalance(sub.kuotaCuti);
                  const sisa = subBalance.sisaTotal;
                  const depth = subordinateDepthById[sub.id] || 1;
                  return (
                    <div key={sub.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3 hover:bg-slate-100/70 transition">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5 min-w-0">
                          <span className="truncate">{sub.nama}</span>
                          <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                            depth === 1 ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          }`}>
                            {depth === 1 ? 'Langsung' : `Tk. ${depth}`}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">{sub.jabatan}</div>
                        <div className="text-[9px] text-slate-500 truncate">
                          N-1: {subBalance.sisaN1}/{subBalance.diakuiN1} • {subBalance.sumberN1ShortLabel}
                        </div>
                      </div>
                      <div className="text-right shrink-0 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200/80 shadow-2xs space-y-0.5">
                        <span className="text-[11px] font-extrabold text-amber-700 leading-tight block whitespace-nowrap">Sisa: {sisa} hr</span>
                        <span className="text-[10px] text-emerald-600 font-semibold leading-tight block whitespace-nowrap">{subLeaves.length} Cuti</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Plh Pimpinan Delegations */}
          {['KADILMILTI', 'HR', 'HR_DILMIL', 'HR_DILMILTOR'].includes(currentUser.role) && (
            <div className="bg-gradient-to-br from-[#023e8a] to-[#012f6c] text-white p-5 rounded-2xl border border-[#023e8a]/50 shadow-md space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[#012f6c]">
                <h3 className="font-bold text-xs uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-amber-400" />
                  Delegasi Plh Pimpinan
                </h3>
                <button
                  onClick={() => setActiveTab('plh_pimpinan')}
                  className="text-[10px] bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-2 py-0.5 rounded transition cursor-pointer"
                >
                  Kelola Plh →
                </button>
              </div>

              {plhDelegations.filter(d => d.aktif).length === 0 ? (
                <p className="text-xs text-slate-400 italic py-1">
                  Tidak ada penunjukan Plh pimpinan yang aktif saat ini.
                </p>
              ) : (
                <div className="space-y-2 text-xs max-h-48 overflow-y-auto pr-1">
                  {plhDelegations.filter(d => d.aktif).map(item => (
                    <div key={item.id} className="p-2.5 bg-indigo-900/60 rounded-xl border border-indigo-700/80 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-amber-300">
                          {item.jabatanTarget === 'KADILMILTI' ? 'Plh. Kadilmilti' : item.jabatanTarget === 'WAKADILMILTI' ? 'Plh. Wakadilmilti' : 'Plh. Atasan Langsung'}
                        </span>
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-500/30 font-mono">
                          AKTIF
                        </span>
                      </div>
                      <div className="font-bold text-white text-xs">{item.plhNama}</div>
                      <div className="text-[10px] text-slate-300">Definitif: {item.pejabatDefinitifNama}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Active Plh (Pelaksana Harian) Pemohon Cuti Widget */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3.5">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-amber-600" />
                Plh Tugas Pemohon Cuti
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                {permohonanList.filter(p => p.plhNama && !isInactivePermohonan(p)).length} Terdaftar
              </span>
            </div>

            {permohonanList.filter(p => p.plhNama && !isInactivePermohonan(p)).length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">
                Belum ada pelimpahan tugas Plh aktif yang terdaftar.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {permohonanList
                  .filter(p => p.plhNama && !isInactivePermohonan(p))
                  .slice(0, 3)
                  .map(item => (
                    <div key={item.id} className="p-3 rounded-xl bg-amber-50/50 border border-amber-200/60 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{item.namaPegawai}</span>
                        <span className="text-[10px] text-slate-500">{item.tanggalMulai} s/d {item.tanggalSelesai}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 flex items-center gap-1">
                        <span>Plh:</span> <strong className="text-amber-900">{item.plhNama}</strong>
                      </div>
                      <div className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                        <span>Status Plh:</span>
                        <span>{item.plhPersetujuan?.disetujui ? '✓ Bersedia' : item.plhPersetujuan?.disetujui === false ? '✕ Menolak' : '⏳ Menunggu Respon'}</span>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Institutional Info & Hierarchy Explanation */}
          <div className="bg-[#023e8a] p-5 rounded-2xl text-white border border-[#023e8a]/50 shadow-md space-y-3.5">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
              <ShieldAlert className="w-4 h-4" />
              Alur Persetujuan Cuti Dilmilti
            </div>
            <ol className="text-xs space-y-2.5 text-slate-200 pl-4 list-decimal marker:text-amber-400">
              <li><strong className="text-white">Pengajuan Pegawai:</strong> Pemohon mengisi formulir permohonan.</li>
              <li><strong className="text-white">Verifikasi HR:</strong> Kasubbag Kepegawaian memverifikasi sisa kuota & kelengkapan berkas.</li>
              <li><strong className="text-white">Pertimbangan Atasan:</strong> Atasan langsung memberikan rekomendasi pertimbangan.</li>
              <li><strong className="text-white">Keputusan Kadilmilti:</strong> Kepala Pengadilan Militer Tinggi menerbitkan keputusan & Surat Izin Cuti.</li>
            </ol>
          </div>

        </div>

      </div>

      {/* CANCELLATION CONFIRMATION MODAL */}
      {cancelModalItem && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150 space-y-4">
            
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-rose-600 font-bold text-base">
                <Ban className="w-5 h-5" />
                Konfirmasi Pembatalan Cuti
              </div>
              <button 
                onClick={() => setCancelModalItem(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Apakah Anda yakin ingin membatalkan pengajuan cuti ini?
            </p>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">No. Surat:</span>
                <span className="font-bold font-mono text-slate-800">{cancelModalItem.nomorSurat}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Jenis Cuti:</span>
                <span className="font-semibold text-slate-800">{(cancelModalItem?.jenisCuti || '').replace('CUTI_', '')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tanggal:</span>
                <span className="font-semibold text-slate-800">{cancelModalItem.tanggalMulai} s/d {cancelModalItem.tanggalSelesai} ({cancelModalItem.jumlahHari} Hari)</span>
              </div>
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2 text-xs text-emerald-900 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <strong>Kuota Cuti Tidak Berkurang:</strong> Dengan membatalkan permohonan ini, sisa kuota cuti tahunan Anda tetap utuh.
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Alasan Pembatalan <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={2}
                placeholder="Misal: Rencana kegiatan dibatalkan / Perubahan jadwal kedinasan..."
                value={cancelReasonInput}
                onChange={e => {
                  setCancelReasonInput(e.target.value);
                  if (cancelError) setCancelError('');
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-rose-500 focus:outline-none"
              />
              {cancelError && <p className="text-[11px] text-rose-600 font-semibold mt-1">{cancelError}</p>}
            </div>

            <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setCancelModalItem(null)}
                className="min-h-[42px] px-4 py-2 border border-slate-300 text-slate-700 font-semibold rounded-xl text-xs hover:bg-slate-50 cursor-pointer"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!cancelReasonInput.trim()) {
                    setCancelError('Alasan pembatalan wajib diisi.');
                    return;
                  }
                  const res = cancelPermohonan(cancelModalItem.id, cancelReasonInput);
                  if (res.success) {
                    setCancelModalItem(null);
                    setCancelReasonInput('');
                  } else {
                    setCancelError(res.message);
                  }
                }}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs transition shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Ban className="w-4 h-4" />
                Ya, Batalkan Pengajuan Cuti
              </button>
            </div>

          </div>
        </div>
      )}

      {/* POST-APPROVAL CANCELLATION / SUSPENSION REQUEST MODAL */}
      {reqCancelItem && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-amber-700 font-bold text-base">
                <ShieldAlert className="w-5 h-5" />
                Ajukan Pembatalan / Penangguhan
              </div>
              <button
                onClick={() => setReqCancelItem(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Usulan atas cuti yang telah disetujui (<strong>{reqCancelItem.nomorSurat}</strong>) akan diteruskan ke alur persetujuan: <strong>HR → Atasan Langsung → Kadilmilti</strong>.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jenis Usulan</label>
              <select
                value={reqCancelJenis}
                onChange={e => setReqCancelJenis(e.target.value as JenisAksiPembatalan)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none"
              >
                <option value="PEMBATALAN">Pembatalan Cuti</option>
                <option value="PENANGGUHAN">Penangguhan Cuti (Hak Cuti Utuh)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Alasan Pengajuan <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={2}
                placeholder="Jelaskan alasan pembatalan atau penangguhan..."
                value={reqCancelReason}
                onChange={e => {
                  setReqCancelReason(e.target.value);
                  if (reqCancelError) setReqCancelError('');
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
              {reqCancelError && <p className="text-[11px] text-rose-600 font-semibold mt-1">{reqCancelError}</p>}
            </div>
            <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setReqCancelItem(null)}
                className="min-h-[42px] px-4 py-2 border border-slate-300 text-slate-700 font-semibold rounded-xl text-xs hover:bg-slate-50 cursor-pointer"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!reqCancelReason.trim()) {
                    setReqCancelError('Alasan pengajuan wajib diisi.');
                    return;
                  }
                  const res = requestCancellationOrSuspension(reqCancelItem.id, reqCancelJenis, reqCancelReason);
                  if (res.success) {
                    setReqCancelItem(null);
                    setReqCancelReason('');
                  } else {
                    setReqCancelError(res.message);
                  }
                }}
                className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs transition shadow-md cursor-pointer"
              >
                Kirim Usulan
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
