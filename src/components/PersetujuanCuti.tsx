import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { PermohonanCuti } from '../types';
import { formatDDMMYYYY } from '../utils/dateUtils';
import {
  isAwaitingKadilmilti,
  isAtasanProposedSuspension,
  isPendingUserAction,
  canUserApproveAtCurrentStage,
  canUserProcessCancellationRequest,
  hasActiveCancellationRequest,
  isOfficiallySuspended,
  getSuspensionMetadata,
  isHrRole,
  isKadilmiltiRole,
  isApprovedFinal,
  isQuotaCurrentlyDeducted,
  getReadableStatusLabel,
  getSubordinateHierarchy
} from '../utils/approvalUtils';
import {
  buildCancellationSummary,
  isInactivePermohonan,
  resolveLifecycleStatus
} from '../utils/cancellationStateMachine';
import { DeepLinkStage } from '../utils/deepLink';
import { CheckSquare, ShieldCheck, Clock, UserCheck, Users, Send, CheckCircle2, Filter, AlertTriangle, Info, History, Ban, RotateCcw, Edit3, X, ArrowLeft, Link2, Archive } from 'lucide-react';

interface PersetujuanCutiProps {
  initialSelectedId?: string;
  deepLinkStage?: DeepLinkStage;
}

export const PersetujuanCuti: React.FC<PersetujuanCutiProps> = ({ initialSelectedId, deepLinkStage }) => {
  const { 
    currentUser, 
    permohonanList, 
    pegawaiList,
    syncPermohonanFromServer,
    processPlhApproval,
    processHrVerification, 
    processAtasanLangsungApproval, 
    processKadilmiltiDecision,
    processCancellationWorkflow,
    hrAdminCancelOrCorrect,
    atasanRecommendCancellation,
    kadilmiltiRevokePermohonan,
    voidOrArchivePermohonan,
    isCurrentUserPlhKadilmilti,
    isCurrentUserPlhWakadilmilti,
    isCurrentUserPlhAtasanLangsung
  } = useApp();

  const [selectedRequest, setSelectedRequest] = useState<PermohonanCuti | null>(null);
  const [mobileView, setMobileView] = useState<'LIST' | 'DETAIL'>(initialSelectedId ? 'DETAIL' : 'LIST');
  const [keputusan, setKeputusan] = useState<'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK'>('SETUJU');
  const [catatan, setCatatan] = useState('');
  const [plhCatatan, setPlhCatatan] = useState('');
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Cancellation workflow & role-based action states
  const [cancelFlowNote, setCancelFlowNote] = useState('');
  const [hrMode, setHrMode] = useState<'KOREKSI_CATATAN' | 'BATALKAN'>('KOREKSI_CATATAN');
  const [hrReason, setHrReason] = useState('');
  const [atasanCancelReason, setAtasanCancelReason] = useState('');
  const [revokeResult, setRevokeResult] = useState<'DIBATALKAN' | 'DITANGGUHKAN'>('DIBATALKAN');
  const [revokeReason, setRevokeReason] = useState('');
  const [adminLifecycleTarget, setAdminLifecycleTarget] = useState<'VOID' | 'ARCHIVED'>('VOID');
  const [adminLifecycleReason, setAdminLifecycleReason] = useState('');

  // Role authority check
  const isUserHr = isHrRole(currentUser.role);
  const isUserKadilmilti = isKadilmiltiRole(currentUser.role);
  const isHighLevelRole = currentUser.role === 'ADMIN' || isUserHr || isUserKadilmilti;

  // Filter scope state
  const [filterScope, setFilterScope] = useState<'PENDING_MY_LEVEL' | 'DIRECT_SUBORDINATES' | 'SUBORDINATES_AND_ME' | 'MY_OWN' | 'NON_AKTIF' | 'ALL'>('PENDING_MY_LEVEL');

  // Recursive subordinate hierarchy of current user (direct + subordinates of direct subordinates, excluding self)
  const subordinateHierarchy = getSubordinateHierarchy(currentUser.id, pegawaiList);
  const myDirectSubordinateIds = subordinateHierarchy.directIds;
  const myRecursiveSubordinateIds = subordinateHierarchy.ids;
  const subordinateDepthById = subordinateHierarchy.depthById;

  // Helper: Check if applicant is a direct subordinate of the logged-in user
  const isSubordinateOfCurrentUser = (pegawaiId: string) => myDirectSubordinateIds.includes(pegawaiId);

  const plhFlags = {
    isCurrentUserPlhKadilmilti,
    isCurrentUserPlhWakadilmilti,
    isCurrentUserPlhAtasanLangsung
  };

  // 1. Pending Action Items specifically waiting for current user's approval level
  const pendingMyLevelList = permohonanList.filter(p =>
    isPendingUserAction(p, currentUser, pegawaiList, plhFlags)
  );

  // 2. Recursive subordinates ONLY (STRICTLY excludes current user's own requests)
  const recursiveSubordinateRequests = permohonanList.filter(
    p => p.pegawaiId !== currentUser.id && myRecursiveSubordinateIds.includes(p.pegawaiId)
  );

  // 3. Explicit combined view: recursive subordinates + own requests
  const subordinatesAndMeRequests = permohonanList.filter(
    p => myRecursiveSubordinateIds.includes(p.pegawaiId) || p.pegawaiId === currentUser.id
  );

  // 4. Own requests only
  const myOwnRequests = permohonanList.filter(p => p.pegawaiId === currentUser.id);

  // 5. Inactive / Cancelled / Void / Archived requests
  const scopedBaseForInactive = isHighLevelRole
    ? permohonanList
    : myRecursiveSubordinateIds.length > 0
    ? subordinatesAndMeRequests
    : myOwnRequests;
  const inactiveRequests = scopedBaseForInactive.filter(p => isInactivePermohonan(p));

  // Active display list based on active filter scope
  let displayList: PermohonanCuti[] = [];
  if (filterScope === 'PENDING_MY_LEVEL') {
    displayList = pendingMyLevelList;
  } else if (filterScope === 'DIRECT_SUBORDINATES') {
    displayList = recursiveSubordinateRequests;
  } else if (filterScope === 'SUBORDINATES_AND_ME') {
    displayList = subordinatesAndMeRequests;
  } else if (filterScope === 'MY_OWN') {
    displayList = myOwnRequests;
  } else if (filterScope === 'NON_AKTIF') {
    displayList = inactiveRequests;
  } else {
    displayList = isHighLevelRole || myRecursiveSubordinateIds.length > 0
      ? permohonanList
      : permohonanList.filter(p => p.pegawaiId === currentUser.id || p.plhPegawaiId === currentUser.id);
  }

  // Currently active request
  const currentActive = selectedRequest
    ? permohonanList.find(p => p.id === selectedRequest.id) || selectedRequest
    : displayList[0] || null;
  const currentLifecycle = resolveLifecycleStatus(currentActive);
  const isCurrentInactive = isInactivePermohonan(currentActive);
  const currentCancellationSummary = isCurrentInactive ? buildCancellationSummary(currentActive) : null;

  // Sync default decision dropdown when switching active request
  useEffect(() => {
    if (!currentActive) return;
    if (isAwaitingKadilmilti(currentActive) && isAtasanProposedSuspension(currentActive)) {
      setKeputusan('TANGGUHKAN');
    } else {
      setKeputusan('SETUJU');
    }
    setCatatan('');
    setCancelFlowNote('');
    setHrReason('');
    setAtasanCancelReason('');
    setRevokeReason('');
    setAdminLifecycleReason('');
    setAdminLifecycleTarget(isInactivePermohonan(currentActive) ? 'ARCHIVED' : 'VOID');
    setHrMode(isApprovedFinal(currentActive) ? 'KOREKSI_CATATAN' : 'BATALKAN');
  }, [currentActive?.id]);

  const syncedDeepLinkIdRef = React.useRef<string>('');
  const [deepLinkNotFound, setDeepLinkNotFound] = useState(false);

  // Select request automatically when navigated from WA deep-link, notification center, bell, or toast
  useEffect(() => {
    if (!initialSelectedId) {
      setDeepLinkNotFound(false);
      return;
    }
    const matched = permohonanList.find(
      p => p.id === initialSelectedId || p.nomorSurat === initialSelectedId
    );
    if (matched) {
      setDeepLinkNotFound(false);
      setSelectedRequest(matched);
      setMobileView('DETAIL');
      const isInPending = pendingMyLevelList.some(p => p.id === matched.id);
      if (!isInPending) {
        setFilterScope('ALL');
      }
      return;
    }
    if (syncedDeepLinkIdRef.current !== initialSelectedId) {
      syncedDeepLinkIdRef.current = initialSelectedId;
      syncPermohonanFromServer(true)
        .then(() => {
          setDeepLinkNotFound(true);
        })
        .catch(() => {
          setDeepLinkNotFound(true);
        });
    }
  }, [initialSelectedId, permohonanList, pendingMyLevelList, syncPermohonanFromServer]);

  // Helper: Get supervisor name of applicant
  const getAtasanNama = (pegawaiId: string) => {
    const pemohon = pegawaiList.find(p => p.id === pegawaiId);
    if (!pemohon || !pemohon.atasanLangsungId) return 'Atasan Langsung Pemohon';
    const atasan = pegawaiList.find(p => p.id === pemohon.atasanLangsungId);
    return atasan ? `${atasan.nama} (${atasan.jabatan})` : 'Atasan Langsung Pemohon';
  };

  // Strict Turn Validator: Determines if the logged-in user can approve the selected request AT THIS EXACT STAGE
  const canUserApproveCurrentActive = (request: PermohonanCuti | null): boolean => {
    return canUserApproveAtCurrentStage(request, currentUser, pegawaiList, plhFlags);
  };

  const getDefaultCatatan = (stage: 'HR' | 'ATASAN' | 'KADILMILTI', dec: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK') => {
    if (stage === 'HR') {
      if (dec === 'TANGGUHKAN') return 'Berkas ditangguhkan pada verifikasi kepegawaian.';
      if (dec === 'TOLAK') return 'Berkas tidak memenuhi persyaratan administrasi cuti.';
      return 'Telah diverifikasi sesuai ketentuan.';
    }
    if (stage === 'ATASAN') {
      if (dec === 'TANGGUHKAN') return 'Diusulkan penangguhan oleh Atasan Langsung dan diteruskan untuk keputusan Kadilmilti.';
      if (dec === 'TOLAK') return 'Tidak disetujui oleh Atasan Langsung karena kepentingan dinas.';
      if (dec === 'SETUJU_PERUBAHAN') return 'Disetujui dengan perubahan jadwal/ketentuan dan diteruskan ke Kadilmilti.';
      return 'Disetujui untuk diteruskan ke pimpinan.';
    }
    if (dec === 'TANGGUHKAN') return 'Penangguhan disahkan oleh Kepala Pengadilan Militer Tinggi.';
    if (dec === 'TOLAK') return 'Permohonan cuti tidak disetujui oleh Kepala Pengadilan Militer Tinggi.';
    if (dec === 'SETUJU_PERUBAHAN') return 'Disetujui dengan perubahan oleh Kepala Pengadilan Militer Tinggi.';
    return 'Disetujui. Keputusan resmi diterbitkan.';
  };

  const handleProcessAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentActive) return;

    if (!canUserApproveCurrentActive(currentActive)) {
      alert('Anda tidak memiliki wewenang untuk memproses permohonan pada tahap ini. Alur persetujuan harus berjenjang (HR → Atasan Langsung → Kepala Pengadilan).');
      return;
    }

    if (currentActive.status === 'MENUNGGU_VERIFIKASI_HR') {
      processHrVerification(currentActive.id, keputusan, catatan || getDefaultCatatan('HR', keputusan));
    } else if (currentActive.status === 'MENUNGGU_ATASAN_LANGSUNG') {
      processAtasanLangsungApproval(currentActive.id, keputusan, catatan || getDefaultCatatan('ATASAN', keputusan));
    } else if (isAwaitingKadilmilti(currentActive)) {
      processKadilmiltiDecision(currentActive.id, keputusan, catatan || getDefaultCatatan('KADILMILTI', keputusan));
    }

    alert('Tindakan persetujuan berhasil diproses!');
    setSelectedRequest(null);
    setCatatan('');
  };

  const getRoleLabel = () => {
    if (currentUser.role === 'HR') return 'Verifikasi Petugas Kepegawaian (HR Dilmilti V Makassar)';
    if (currentUser.role === 'HR_DILMIL' || currentUser.role === 'HR_DILMILTOR') return 'Verifikasi Petugas Kepegawaian Satker (HR Dilmil)';
    if (currentUser.role === 'ATASAN_LANGSUNG') return 'Pertimbangan Atasan Langsung (Direct Supervisor)';
    if (currentUser.role === 'KADILMILTI') return 'Keputusan Kepala Pengadilan Militer Tinggi (Kadilmilti)';
    if (currentUser.role === 'KADILMIL' || currentUser.role === 'KADILMILTOR') return 'Keputusan Kepala Pengadilan Militer Satker (Kadilmil)';
    return 'Administrator Sistem';
  };

  return (
    <div className="space-y-6">
      {initialSelectedId && deepLinkNotFound && !permohonanList.some(p => p.id === initialSelectedId || p.nomorSurat === initialSelectedId) && (
        <div className="p-4 sm:p-5 rounded-2xl border bg-amber-50 border-amber-300 text-amber-950 text-xs space-y-2 shadow-xs">
          <div className="flex items-center gap-2 font-bold text-sm text-amber-900">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
            <span>ID Cuti Tidak Aktif atau Tidak Ditemukan</span>
          </div>
          <p className="text-xs text-amber-900 leading-relaxed">
            Permohonan dengan ID <code className="font-mono font-bold bg-white/80 px-1.5 py-0.5 rounded border border-amber-200">{initialSelectedId}</code> tidak ditemukan pada server, belum pernah diterbitkan secara sah, atau telah dinonaktifkan. Seluruh aksi persetujuan diblokir.
          </p>
        </div>
      )}

      {deepLinkStage && currentActive && (currentActive.id === initialSelectedId || currentActive.nomorSurat === initialSelectedId) && (
        <div className={`px-4 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
          isCurrentInactive
            ? 'bg-rose-50 border-rose-300 text-rose-900'
            : 'bg-sky-50 border-sky-200 text-sky-900'
        }`}>
          <Link2 className={`w-4 h-4 shrink-0 ${isCurrentInactive ? 'text-rose-700' : 'text-sky-700'}`} />
          <span>
            Dibuka melalui tautan langsung{' '}
            <strong className="uppercase">{deepLinkStage}</strong> untuk berkas{' '}
            <code className="font-mono font-bold text-[#023e8a]">{currentActive.id}</code>
            {isCurrentInactive && (
              <> — <strong className="text-rose-800 uppercase">Status Non-Aktif ({currentCancellationSummary?.badgeText}) — Aksi Persetujuan Terkunci</strong></>
            )}.
          </span>
        </div>
      )}

      {actionFeedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {actionFeedback.text}
          </span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      
      {/* Top Banner Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <CheckSquare className="w-6 h-6 text-amber-600" />
              Panel Persetujuan Cuti Berjenjang
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Level Kewenangan: <strong className="text-slate-900">{getRoleLabel()}</strong> — Logged in: <strong className="text-amber-600">{currentUser.nama}</strong> ({currentUser.jabatan})
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="bg-amber-50 px-4 py-2 rounded-xl border border-amber-200 text-amber-900 text-xs font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>Pending Tindakan Anda: <strong className="text-amber-700">{pendingMyLevelList.length} Permohonan</strong></span>
            </div>
          </div>
        </div>

        {/* Scope Informational Note */}
        <div className="bg-[#023e8a] text-slate-100 p-3.5 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-[#012f6c]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {currentUser.role === 'ATASAN_LANGSUNG' ? (
                <>Sistem membatasi persetujuan: Anda <strong>hanya dapat memproses & melihat permohonan dari {myDirectSubordinateIds.length} bawahan langsung</strong> Anda.</>
              ) : (
                <>Akses Pengawasan: Anda login sebagai <strong>{currentUser.role}</strong> dengan wewenang verifikasi/keputusan organisasi.</>
              )}
            </span>
          </div>

          <div className="text-[11px] font-mono font-bold text-amber-300 bg-[#012f6c] px-2.5 py-1 rounded border border-[#023e8a] shrink-0">
            Bawahan: {myDirectSubordinateIds.length} Langsung • {Math.max(0, myRecursiveSubordinateIds.length - myDirectSubordinateIds.length)} Turunan
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column (1 col): List of Applications & Filter Tabs */}
        <div className={`${mobileView === 'DETAIL' ? 'hidden lg:flex' : 'flex'} bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex-col max-h-[72vh] lg:max-h-none lg:h-[700px]`}>
          
          {/* Filter Scope Control Buttons */}
          <div className="p-3 bg-[#023e8a] text-white space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-amber-400 uppercase tracking-wider flex items-center gap-1.5 text-[11px]">
                <Filter className="w-3.5 h-3.5" /> Filter Tampilan
              </span>
              <span className="bg-amber-500 text-slate-950 px-2 py-0.5 rounded text-[10px] font-black">
                {displayList.length} Berkas
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1 text-xs">
              <button
                onClick={() => setFilterScope('PENDING_MY_LEVEL')}
                className={`w-full px-3 py-1.5 rounded-lg text-left font-bold flex items-center justify-between transition text-[11px] ${
                  filterScope === 'PENDING_MY_LEVEL'
                    ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span>⚡ Perlu Persetujuan Saya</span>
                <span className="font-mono text-[10px]">{pendingMyLevelList.length}</span>
              </button>

              <button
                onClick={() => setFilterScope('DIRECT_SUBORDINATES')}
                className={`w-full px-3 py-1.5 rounded-lg text-left font-bold flex items-center justify-between transition text-[11px] cursor-pointer ${
                  filterScope === 'DIRECT_SUBORDINATES'
                    ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span>👥 Bawahan &amp; Turunan Saya</span>
                <span className="font-mono text-[10px]">{recursiveSubordinateRequests.length}</span>
              </button>

              <button
                onClick={() => setFilterScope('SUBORDINATES_AND_ME')}
                className={`w-full px-3 py-1.5 rounded-lg text-left font-bold flex items-center justify-between transition text-[11px] cursor-pointer ${
                  filterScope === 'SUBORDINATES_AND_ME'
                    ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span>👥 Bawahan &amp; Saya</span>
                <span className="font-mono text-[10px]">{subordinatesAndMeRequests.length}</span>
              </button>

              <button
                onClick={() => setFilterScope('MY_OWN')}
                className={`w-full px-3 py-1.5 rounded-lg text-left font-bold flex items-center justify-between transition text-[11px] cursor-pointer ${
                  filterScope === 'MY_OWN'
                    ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span>👤 Pengajuan Saya</span>
                <span className="font-mono text-[10px]">{myOwnRequests.length}</span>
              </button>

              <button
                onClick={() => setFilterScope('NON_AKTIF')}
                className={`w-full px-3 py-1.5 rounded-lg text-left font-bold flex items-center justify-between transition text-[11px] cursor-pointer ${
                  filterScope === 'NON_AKTIF'
                    ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span>🚫 Dibatalkan / Non-Aktif</span>
                <span className="font-mono text-[10px]">{inactiveRequests.length}</span>
              </button>

              {isHighLevelRole && (
                <button
                  onClick={() => setFilterScope('ALL')}
                  className={`w-full px-3 py-1.5 rounded-lg text-left font-bold flex items-center justify-between transition text-[11px] ${
                    filterScope === 'ALL'
                      ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span>🌐 Semua Permohonan ({currentUser.role})</span>
                  <span className="font-mono text-[10px]">{permohonanList.length}</span>
                </button>
              )}
            </div>
          </div>

          {/* List of Applications */}
          <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
            {displayList.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs space-y-2">
                <Users className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="font-bold text-slate-600">Tidak Ada Permohonan Ditemukan</p>
                <p className="text-[11px] text-slate-400">
                  {filterScope === 'PENDING_MY_LEVEL' 
                    ? 'Tidak ada permohonan cuti dari bawahan langsung yang membutuhkan persetujuan Anda saat ini.' 
                    : 'Belum ada riwayat permohonan cuti dari bawahan langsung Anda.'}
                </p>
              </div>
            ) : (
              displayList.map(item => {
                const isSelected = currentActive?.id === item.id;
                const isDirectSub = isSubordinateOfCurrentUser(item.pegawaiId);

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSelectedRequest(item);
                      setMobileView('DETAIL');
                    }}
                    className={`p-4 transition cursor-pointer hover:bg-slate-50 ${isSelected ? 'bg-amber-50/80 border-l-4 border-amber-500' : ''}`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span>{item.nomorSurat}</span>
                      <span>{formatDDMMYYYY(item.tanggalPengajuan)}</span>
                    </div>
                    
                    <div className="flex items-center justify-between mt-1 gap-2">
                      <h4 className="font-bold text-xs text-slate-900 truncate">{item.namaPegawai}</h4>
                      {subordinateDepthById[item.pegawaiId] !== undefined && (
                        <span className={`shrink-0 text-[9px] border px-1.5 py-0.5 rounded font-bold ${
                          subordinateDepthById[item.pegawaiId] === 1
                            ? 'bg-sky-100 text-sky-800 border-sky-200'
                            : 'bg-indigo-100 text-indigo-800 border-indigo-200'
                        }`}>
                          {subordinateDepthById[item.pegawaiId] === 1
                            ? 'Bawahan Langsung'
                            : `Turunan Tk. ${subordinateDepthById[item.pegawaiId]}`}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500">{item.pangkatGolongan} • {item.jabatan}</p>
                    
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded shrink-0">
                        {(item.jenisCuti || '').replace('CUTI_', '')} ({item.jumlahHari} hr)
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded text-right ${
                        isInactivePermohonan(item)
                          ? 'text-slate-700 bg-slate-200 border border-slate-300'
                          : isAtasanProposedSuspension(item)
                          ? 'text-orange-800 bg-orange-100 border border-orange-300'
                          : item.status === 'DISETUJUI' || item.status === 'DISETUJUI_DENGAN_PERUBAHAN'
                          ? 'text-emerald-800 bg-emerald-100'
                          : item.status === 'DITOLAK'
                          ? 'text-rose-800 bg-rose-100'
                          : 'text-amber-700 bg-amber-100'
                      }`}>
                        {getReadableStatusLabel(item)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column (2 cols): Inspection & Approval Desk */}
        <div className={`${mobileView === 'LIST' ? 'hidden lg:block' : 'block'} lg:col-span-2 space-y-4 sm:space-y-6`}>
          <button
            type="button"
            onClick={() => setMobileView('LIST')}
            className="lg:hidden w-full min-h-[42px] px-4 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#023e8a]" />
            <span>Kembali ke Daftar Permohonan ({displayList.length})</span>
          </button>

          {!currentActive ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center text-slate-400 text-xs">
              Pilih permohonan di sebelah kiri untuk melihat rincian dan memproses persetujuan.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              
              {/* Request Header */}
              <div className="p-4 sm:p-5 bg-[#023e8a] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <span className="text-[10px] uppercase font-mono text-amber-400 font-bold block">{currentActive.nomorSurat}</span>
                  <h3 className="text-lg font-bold text-slate-100 mt-0.5">{currentActive.namaPegawai}</h3>
                  <p className="text-xs text-slate-300">{currentActive.pangkatGolongan} — {currentActive.jabatan}</p>
                  {isSubordinateOfCurrentUser(currentActive.pegawaiId) && (
                    <span className="mt-1 inline-block text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30 px-2 py-0.5 rounded">
                      ✓ Personel Bawahan Langsung Anda
                    </span>
                  )}
                </div>
                <div className="text-right">
                  <span className={`text-xs font-bold px-3 py-1 rounded-full inline-block border ${
                    isAtasanProposedSuspension(currentActive)
                      ? 'text-orange-200 bg-orange-500/20 border-orange-400/50'
                      : 'text-amber-400 bg-amber-500/20 border-amber-500/40'
                  }`}>
                    {getReadableStatusLabel(currentActive)}
                  </span>
                </div>
              </div>

              {/* Request Details */}
              <div className="p-6 space-y-6">

                {isCurrentInactive && currentCancellationSummary && (
                  <div className="p-4 sm:p-5 rounded-2xl border-2 border-rose-300 bg-rose-50 text-rose-950 space-y-2.5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-sm text-rose-900">
                        <Ban className="w-5 h-5 text-rose-700 shrink-0" />
                        <span>{currentCancellationSummary.title}</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black tracking-wide bg-rose-700 text-white">
                        {currentCancellationSummary.badgeText}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-white/80 p-3 rounded-xl border border-rose-200">
                      <div>
                        <span className="text-rose-700 font-semibold block text-[11px]">Diproses / Dibatalkan Oleh</span>
                        <strong className="text-slate-900">{currentCancellationSummary.olehNama}</strong> ({currentCancellationSummary.olehRole})
                      </div>
                      <div>
                        <span className="text-rose-700 font-semibold block text-[11px]">Waktu Penetapan (WITA)</span>
                        <strong className="font-mono text-slate-900">{currentCancellationSummary.waktuWita}</strong>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-rose-700 font-semibold block text-[11px]">Alasan Pembatalan / Penonaktifan</span>
                        <p className="text-slate-900 font-medium">"{currentCancellationSummary.alasan}"</p>
                      </div>
                      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-rose-100">
                        <span className="text-[11px] font-semibold text-emerald-800">
                          ✓ {currentCancellationSummary.dampakKuota}
                        </span>
                        <span className="text-[11px] font-bold text-rose-800">
                          🔒 Seluruh aksi verifikasi, pertimbangan, keputusan, &amp; Plh dinonaktifkan.
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <span className="text-slate-400 block font-medium">Jenis Cuti</span>
                    <strong className="text-slate-900 text-sm">{(currentActive.jenisCuti || '').replace(/_/g, ' ')}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Lama Cuti</span>
                    <strong className="text-amber-600 text-sm">{currentActive.jumlahHari} Hari Kerja ({formatDDMMYYYY(currentActive.tanggalMulai)} s/d {formatDDMMYYYY(currentActive.tanggalSelesai)})</strong>
                  </div>
                  <div className="md:col-span-2">
                    <span className="text-slate-400 block font-medium">Pelaksana Harian (Plh) Ditunjuk</span>
                    {currentActive.plhNama ? (
                      <div className="mt-1 p-2 bg-amber-50 rounded-lg border border-amber-200 flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-900">{currentActive.plhNama}</p>
                          <p className="text-[11px] text-slate-600">{currentActive.plhJabatan} (NIP/NRP: {currentActive.plhNipNrp})</p>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          currentActive.plhPersetujuan?.disetujui 
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                            : currentActive.plhPersetujuan?.disetujui === false 
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : 'bg-amber-100 text-amber-800 border border-amber-300'
                        }`}>
                          {currentActive.plhPersetujuan?.disetujui ? 'Plh Bersedia' : currentActive.plhPersetujuan?.disetujui === false ? 'Plh Menolak' : 'Menunggu Konfirmasi Plh'}
                        </span>
                      </div>
                    ) : (
                      <span className="text-slate-500 italic block mt-0.5">Tidak menunjuk Plh.</span>
                    )}
                  </div>
                  <div className="md:col-span-2">
                    <span className="text-slate-400 block font-medium">Alasan Cuti</span>
                    <p className="text-slate-800 font-normal italic mt-0.5 bg-white p-2.5 rounded-lg border border-slate-200">
                      "{currentActive.alasanCuti}"
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Alamat Selama Cuti</span>
                    <strong className="text-slate-900">{currentActive.alamatSelamaCuti}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">No. Telepon Emergency</span>
                    <strong className="text-slate-900 font-mono">{currentActive.noHpSelamaCuti}</strong>
                  </div>
                </div>

                {/* Audit Approval Timeline History */}
                <div className="space-y-3">
                  <h4 className="font-bold text-xs text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-600" />
                    Riwayat Persetujuan Berjenjang & Konfirmasi Plh (Audit Trail)
                  </h4>

                  <div className="space-y-2 text-xs">
                    {/* Plh Status */}
                    {currentActive.plhNama && (
                      <div className={`p-3 rounded-xl border ${currentActive.plhPersetujuan?.disetujui ? 'bg-indigo-50/50 border-indigo-200' : 'bg-slate-50 border-slate-200'}`}>
                        <div className="flex items-center justify-between font-bold">
                          <span className="text-slate-900">0. Konfirmasi Pelaksana Harian (Plh)</span>
                          <span className="text-[10px] text-slate-500">{currentActive.plhPersetujuan?.tanggalAction || 'Belum'}</span>
                        </div>
                        {currentActive.plhPersetujuan ? (
                          <p className="text-slate-700 mt-1">
                            Plh: {currentActive.plhNama} — Status: <strong className={currentActive.plhPersetujuan.disetujui ? "text-indigo-700" : "text-rose-700"}>
                              {currentActive.plhPersetujuan.disetujui ? 'BERSEDIA' : 'TIDAK BERSEDIA'}
                            </strong>. Catatan: "{currentActive.plhPersetujuan.catatan}"
                          </p>
                        ) : (
                          <p className="text-slate-400 italic mt-0.5">Menunggu respon konfirmasi kesediaan Plh ({currentActive.plhNama})...</p>
                        )}
                      </div>
                    )}

                    {/* HR Verification */}
                    <div className={`p-3 rounded-xl border ${currentActive.verifikasiHr ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-slate-900">1. Verifikasi Petugas HR</span>
                        <span className="text-[10px] text-slate-500">{currentActive.verifikasiHr?.tanggalAction || 'Belum'}</span>
                      </div>
                      {currentActive.verifikasiHr ? (
                        <p className="text-slate-700 mt-1">
                          Petugas: {currentActive.verifikasiHr.namaPegawai} — Status: <strong className="text-emerald-700">{currentActive.verifikasiHr.keputusan}</strong>. Catatan: "{currentActive.verifikasiHr.catatan}"
                        </p>
                      ) : (
                        <p className="text-slate-400 italic mt-0.5">Menunggu verifikasi kepegawaian...</p>
                      )}
                    </div>

                    {/* Atasan Langsung */}
                    <div className={`p-3 rounded-xl border ${
                      currentActive.persetujuanAtasanLangsung?.keputusan === 'TANGGUHKAN'
                        ? 'bg-orange-50/70 border-orange-300'
                        : currentActive.persetujuanAtasanLangsung?.keputusan === 'TOLAK'
                        ? 'bg-rose-50/70 border-rose-200'
                        : currentActive.persetujuanAtasanLangsung
                        ? 'bg-sky-50/50 border-sky-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-slate-900">2. Pertimbangan Atasan Langsung</span>
                        <span className="text-[10px] text-slate-500">{currentActive.persetujuanAtasanLangsung?.tanggalAction || 'Belum'}</span>
                      </div>
                      {currentActive.persetujuanAtasanLangsung ? (
                        <p className="text-slate-700 mt-1">
                          Atasan: {currentActive.persetujuanAtasanLangsung.namaPegawai} — Status:{' '}
                          <strong className={
                            currentActive.persetujuanAtasanLangsung.keputusan === 'TANGGUHKAN'
                              ? 'text-orange-700'
                              : currentActive.persetujuanAtasanLangsung.keputusan === 'TOLAK'
                              ? 'text-rose-700'
                              : 'text-sky-700'
                          }>
                            {currentActive.persetujuanAtasanLangsung.keputusan === 'TANGGUHKAN'
                              ? 'USULAN TANGGUHKAN (Menunggu Pengesahan Kadilmilti)'
                              : currentActive.persetujuanAtasanLangsung.keputusan}
                          </strong>. Catatan: "{currentActive.persetujuanAtasanLangsung.catatan}"
                        </p>
                      ) : (
                        <p className="text-slate-400 italic mt-0.5">Menunggu pertimbangan atasan langsung...</p>
                      )}
                    </div>

                    {/* Kadilmilti Decision */}
                    <div className={`p-3 rounded-xl border ${
                      currentActive.keputusanKadilmilti
                        ? currentActive.keputusanKadilmilti.keputusan === 'TANGGUHKAN'
                          ? 'bg-orange-50/70 border-orange-300'
                          : currentActive.keputusanKadilmilti.keputusan === 'TOLAK'
                          ? 'bg-rose-50/70 border-rose-300'
                          : 'bg-emerald-50/60 border-emerald-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-slate-900">3. Keputusan Kepala Pengadilan Militer Tinggi (Kadilmilti)</span>
                        <span className="text-[10px] text-slate-500">
                          {currentActive.keputusanKadilmilti
                            ? `✓ Selesai Diputuskan & Ditandatangani (${currentActive.keputusanKadilmilti.tanggalAction})`
                            : 'Belum Diputuskan'}
                        </span>
                      </div>
                      {currentActive.keputusanKadilmilti ? (
                        <p className="text-slate-700 mt-1">
                          Kadilmilti: {currentActive.keputusanKadilmilti.namaPegawai} — Keputusan Final:{' '}
                          <strong className={
                            currentActive.keputusanKadilmilti.keputusan === 'TANGGUHKAN'
                              ? 'text-orange-800'
                              : currentActive.keputusanKadilmilti.keputusan === 'TOLAK'
                              ? 'text-rose-800'
                              : 'text-emerald-800'
                          }>
                            {currentActive.keputusanKadilmilti.keputusan}
                          </strong>. Catatan: "{currentActive.keputusanKadilmilti.catatan}"
                        </p>
                      ) : (
                        <p className="text-amber-700 italic mt-0.5 font-medium">
                          {isAtasanProposedSuspension(currentActive)
                            ? 'Menunggu pengesahan / keputusan final dan tanda tangan Kadilmilti atas usulan penangguhan Atasan Langsung...'
                            : 'Menunggu keputusan final Kadilmilti...'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Special Plh Response Section if logged in as Plh (Strictly hidden for inactive IDs) */}
                {!isCurrentInactive && currentActive.plhPegawaiId === currentUser.id && (
                  <div className="p-4 bg-indigo-950 text-white rounded-xl space-y-3 border border-indigo-700 shadow-lg">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-indigo-400" />
                      Konfirmasi Penunjukan Anda Sebagai Pelaksana Harian (Plh)
                    </h4>
                    <p className="text-xs text-indigo-200">
                      Sdr. <strong>{currentActive.namaPegawai}</strong> mengajukan cuti dan menunjuk Anda sebagai Pelaksana Harian (Plh) untuk menangani tugas kedinasan selama periode <strong>{currentActive.tanggalMulai} s/d {currentActive.tanggalSelesai}</strong>.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Catatan respon Plh (opsional)..."
                        value={plhCatatan}
                        onChange={e => setPlhCatatan(e.target.value)}
                        className="flex-1 px-3 py-1.5 bg-indigo-900/80 border border-indigo-700 rounded-lg text-xs text-white placeholder-indigo-400 focus:outline-none"
                      />
                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            processPlhApproval(currentActive.id, true, plhCatatan);
                            setActionFeedback({ type: 'success', text: 'Konfirmasi bersedia menjadi Plh berhasil dikirim!' });
                          }}
                          className="w-full sm:w-auto min-h-[44px] px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs transition cursor-pointer"
                        >
                          ✓ Bersedia Menjadi Plh
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            processPlhApproval(currentActive.id, false, plhCatatan);
                            setActionFeedback({ type: 'success', text: 'Penolakan penunjukan Plh berhasil dikirim.' });
                          }}
                          className="w-full sm:w-auto min-h-[44px] px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs transition cursor-pointer"
                        >
                          ✕ Tidak Bersedia
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Form Action Decision OR Stage Status Notice */}
                {canUserApproveCurrentActive(currentActive) ? (
                  <form onSubmit={handleProcessAction} className="p-4 bg-[#023e8a] text-white rounded-xl space-y-4 shadow-md border border-[#012f6c]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#012f6c] pb-2">
                      <h4 className="font-bold text-xs uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                        <Send className="w-4 h-4" />
                        {isAwaitingKadilmilti(currentActive)
                          ? 'Form Keputusan & Tanda Tangan Kadilmilti (Tahap 3)'
                          : 'Form Keputusan Persetujuan Anda'}
                      </h4>
                      <span className="text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded">
                        Tahap: {isAwaitingKadilmilti(currentActive) ? 'KEPUTUSAN KADILMILTI' : (currentActive.status || '').replace(/_/g, ' ')}
                      </span>
                    </div>

                    {/* Notice when Atasan Langsung proposed TANGGUHKAN */}
                    {isAwaitingKadilmilti(currentActive) && isAtasanProposedSuspension(currentActive) && (
                      <div className="p-3 bg-orange-950/70 border border-orange-400/50 rounded-xl text-xs text-orange-100 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-orange-300 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <p className="font-bold text-orange-200">
                            Usulan Penangguhan dari Atasan Langsung ({currentActive.persetujuanAtasanLangsung?.namaPegawai})
                          </p>
                          <p className="text-[11px] text-orange-100/90 leading-relaxed">
                            Atasan Langsung mengusulkan status <strong>DITANGGUHKAN</strong> dengan catatan: "{currentActive.persetujuanAtasanLangsung?.catatan}". 
                            Kadilmilti berwenang mengesahkan penangguhan atau menetapkan keputusan final lain beserta tanda tangan resmi.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Non-blocking informational notice if Plh has not confirmed yet */}
                    {currentActive.plhNama && (!currentActive.plhPersetujuan || currentActive.plhPersetujuan.disetujui === undefined) && (
                      <div className="p-2.5 bg-indigo-950/60 border border-indigo-400/40 rounded-xl text-[11px] text-indigo-100 flex items-start gap-2">
                        <Info className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" />
                        <span>
                          <strong>Info Plh ({currentActive.plhNama}):</strong> Status saat ini <em>"Menunggu Konfirmasi Plh"</em>. Status ini bersifat informasional dan <strong>tidak memblokir</strong> kewenangan keputusan serta tanda tangan pada tahap ini.
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">Pilih Keputusan *</label>
                        <select
                          value={keputusan}
                          onChange={e => setKeputusan(e.target.value as any)}
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 text-amber-300 font-bold rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                        >
                          <option value="SETUJU">DISETUJUI (SETUJU)</option>
                          <option value="SETUJU_PERUBAHAN">DISETUJUI DENGAN PERUBAHAN</option>
                          <option value="TANGGUHKAN">DITANGGUHKAN</option>
                          <option value="TOLAK">DITOLAK</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">Catatan / Pertimbangan Pejabat *</label>
                        <input
                          type="text"
                          placeholder="Masukkan catatan pertimbangan..."
                          value={catatan}
                          onChange={e => setCatatan(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 text-white rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2">
                      <span className="text-[11px] text-slate-200">
                        {isAwaitingKadilmilti(currentActive)
                          ? currentUser.ttdDigitalUrl
                            ? '✓ Tanda tangan digital & cap dinas siap dibubuhkan pada Formulir BKN setelah keputusan diproses.'
                            : 'ℹ️ Keputusan final akan dicatat di Riwayat Persetujuan Berjenjang.'
                          : ''}
                      </span>
                      <button
                        type="submit"
                        className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition shadow-lg flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {isAwaitingKadilmilti(currentActive)
                          ? 'Sahkan Keputusan & Tanda Tangan'
                          : 'Proses Keputusan Sekarang'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="p-4 bg-[#023e8a] text-white rounded-xl border border-[#012f6c] space-y-2 shadow-xs">
                    <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-amber-300">
                      <Clock className="w-4 h-4 text-amber-300" />
                      <span>Status Wewenang Persetujuan Cuti</span>
                    </div>

                    {currentActive.status === 'MENUNGGU_VERIFIKASI_HR' && (
                      <p className="text-xs text-slate-100 leading-relaxed">
                        ⏳ <strong>Menunggu Verifikasi HR (Tahap 1)</strong>: Permohonan ini saat ini berada dalam tahap verifikasi berkas oleh <strong>Petugas Kepegawaian (HR Satker Pemohon)</strong>. 
                        Atasan Langsung dan Kepala Pengadilan belum dapat memproses permohonan sebelum HR menyelesaikan verifikasi.
                      </p>
                    )}

                    {currentActive.status === 'MENUNGGU_ATASAN_LANGSUNG' && (
                      <p className="text-xs text-slate-100 leading-relaxed">
                        ⏳ <strong>Menunggu Pertimbangan Atasan Langsung (Tahap 2)</strong>: Permohonan telah diverifikasi oleh HR Satker dan sedang menunggu pertimbangan/rekomendasi dinas dari <strong>Atasan Langsung Pemohon ({getAtasanNama(currentActive.pegawaiId)})</strong>. 
                        Kepala Pengadilan baru dapat memberikan keputusan final setelah Atasan Langsung memberikan pertimbangan.
                      </p>
                    )}

                    {isAwaitingKadilmilti(currentActive) && (
                      <p className="text-xs text-slate-100 leading-relaxed">
                        ⏳ <strong>Menunggu Keputusan Kepala Pengadilan Militer Tinggi V Makassar (Tahap 3)</strong>:{' '}
                        {isAtasanProposedSuspension(currentActive)
                          ? 'Atasan Langsung telah memberikan usulan PENANGGUHAN pada berkas ini. Saat ini berkas menunggu pengesahan / keputusan final serta tanda tangan dari Kepala Pengadilan Militer Tinggi V Makassar (Kadilmilti / Plh. Kadilmilti).'
                          : 'Permohonan telah diproses oleh HR Satker & Atasan Langsung dan saat ini sedang menunggu penetapan keputusan final dari Kepala Pengadilan Militer Tinggi V Makassar (Kadilmilti / PPK).'}
                      </p>
                    )}

                    {(currentActive.status === 'DISETUJUI' || currentActive.status === 'DISETUJUI_DENGAN_PERUBAHAN') && (
                      <p className="text-xs text-emerald-300 leading-relaxed font-bold">
                        ✅ <strong>Permohonan Telah Disetujui</strong>: Keputusan resmi telah diterbitkan & ditandatangani Kadilmilti dan kuota cuti telah dipotong.
                      </p>
                    )}

                    {currentActive.status === 'DITOLAK' && (
                      <p className="text-xs text-rose-300 leading-relaxed font-bold">
                        ✕ <strong>Permohonan Ditolak</strong>: Permohonan cuti ini telah ditolak.
                      </p>
                    )}

                    {currentActive.status === 'DITANGGUHKAN' && !isAwaitingKadilmilti(currentActive) && (
                      <p className="text-xs text-amber-300 leading-relaxed font-bold">
                        ⚠️ <strong>Permohonan Resmi Ditangguhkan</strong>:{' '}
                        {currentActive.keputusanKadilmilti
                          ? `Telah diputuskan & ditandatangani oleh ${currentActive.keputusanKadilmilti.namaPegawai} pada ${currentActive.keputusanKadilmilti.tanggalAction}.`
                          : 'Permohonan cuti ini ditangguhkan oleh pejabat berwenang.'}
                      </p>
                    )}

                    {isCurrentInactive && (
                      <p className="text-xs text-rose-300 leading-relaxed font-bold">
                        🚫 <strong>ID Cuti Non-Aktif ({currentCancellationSummary?.badgeText || 'CANCELLED'})</strong>: {currentCancellationSummary?.alasan || currentActive.alasanBatal || 'Permohonan telah dibatalkan.'} — Seluruh proses persetujuan dihentikan.
                      </p>
                    )}
                  </div>
                )}

                {/* Metadata Penangguhan (Menegaskan Hak Cuti Tetap Utuh) */}
                {(isOfficiallySuspended(currentActive) || isAtasanProposedSuspension(currentActive) || currentActive.metadataPenangguhan) && (() => {
                  const meta = getSuspensionMetadata(currentActive);
                  return (
                    <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-bold text-amber-900 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600" />
                          Metadata Penangguhan Cuti
                        </h4>
                        <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-bold px-2 py-0.5 rounded-full">
                          ✓ Hak Cuti Utuh (Tidak Terpotong)
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-900">
                        Tahun Hak Cuti: <strong>N ({meta.tahunHakCuti})</strong> / N-1 ({meta.tahunN1 ?? meta.tahunHakCuti - 1}) • Catatan: "{meta.catatanPenangguhan}"
                      </p>
                      {(meta.diusulkanOlehNama || meta.disahkanOlehNama) && (
                        <p className="text-[10.5px] text-amber-800">
                          {meta.diusulkanOlehNama ? `Diusulkan: ${meta.diusulkanOlehNama}` : ''}
                          {meta.diusulkanOlehNama && meta.disahkanOlehNama ? ' • ' : ''}
                          {meta.disahkanOlehNama ? `Disahkan: ${meta.disahkanOlehNama}${meta.tanggalPengesahan ? ` (${meta.tanggalPengesahan})` : ''}` : ''}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Banner Rekomendasi Pembatalan dari Atasan Langsung */}
                {currentActive.rekomendasiBatalAtasan && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 space-y-1">
                    <p className="font-bold flex items-center gap-1.5">
                      <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                      Rekomendasi Pembatalan dari Atasan Langsung ({currentActive.rekomendasiBatalAtasan.namaPegawai})
                    </p>
                    <p className="text-[11px]">
                      Alasan: "{currentActive.rekomendasiBatalAtasan.alasan}" ({currentActive.rekomendasiBatalAtasan.tanggalAction})
                    </p>
                  </div>
                )}

                {/* Panel Usulan Pembatalan / Penangguhan Pasca-Persetujuan */}
                {currentActive.pengajuanPembatalan && (
                  <div className="p-4 bg-orange-50 border border-orange-300 rounded-xl space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-orange-900 flex items-center gap-1.5">
                        <RotateCcw className="w-4 h-4 text-orange-700" />
                        Usulan {currentActive.pengajuanPembatalan.jenis} Pasca-Persetujuan
                      </h4>
                      <span className="bg-orange-200 text-orange-950 text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                        {currentActive.pengajuanPembatalan.tahap.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-orange-900">
                      Diajukan oleh <strong>{currentActive.pengajuanPembatalan.diajukanOlehNama}</strong> ({currentActive.pengajuanPembatalan.tanggalPengajuan}): "{currentActive.pengajuanPembatalan.alasan}"
                    </p>

                    {canUserProcessCancellationRequest(currentActive, currentUser, pegawaiList, plhFlags) && (
                      <div className="space-y-2 pt-2 border-t border-orange-200">
                        <label className="block text-[11px] font-bold text-orange-900">
                          Catatan / Alasan Keputusan <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={cancelFlowNote}
                          onChange={e => setCancelFlowNote(e.target.value)}
                          placeholder="Wajib isi alasan/catatan sebelum menyetujui atau menolak usulan..."
                          className="w-full px-3 py-2 bg-white border border-orange-300 rounded-xl text-xs focus:ring-2 focus:ring-orange-500 focus:outline-none"
                        />
                        <div className="flex flex-wrap gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              const res = processCancellationWorkflow(currentActive.id, false, cancelFlowNote);
                              setActionFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                              if (res.success) setCancelFlowNote('');
                            }}
                            className="px-3.5 py-1.5 bg-slate-700 hover:bg-slate-800 text-white font-bold rounded-xl text-[11px] transition cursor-pointer"
                          >
                            Tolak Usulan (Cuti Tetap Berlaku)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const res = processCancellationWorkflow(currentActive.id, true, cancelFlowNote);
                              setActionFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                              if (res.success) setCancelFlowNote('');
                            }}
                            className="px-3.5 py-1.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl text-[11px] transition cursor-pointer"
                          >
                            {currentActive.pengajuanPembatalan.tahap === 'MENUNGGU_KADILMILTI'
                              ? `Sahkan ${currentActive.pengajuanPembatalan.jenis} & Pulihkan Kuota`
                              : 'Setujui & Teruskan'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Atasan Langsung: Rekomendasi / Usulan Pembatalan saat Tahap Pertimbangan */}
                {currentActive.status === 'MENUNGGU_ATASAN_LANGSUNG' &&
                  canUserApproveCurrentActive(currentActive) &&
                  (currentUser.role === 'ATASAN_LANGSUNG' || isSubordinateOfCurrentUser(currentActive.pegawaiId) || isCurrentUserPlhAtasanLangsung || isCurrentUserPlhWakadilmilti) && (
                  <div className="p-4 bg-rose-50/70 border border-rose-200 rounded-xl space-y-2.5 text-xs">
                    <h4 className="font-bold text-rose-900 flex items-center gap-1.5">
                      <Ban className="w-4 h-4 text-rose-600" />
                      Rekomendasi / Usulan Pembatalan (Atasan Langsung)
                    </h4>
                    <p className="text-[11px] text-rose-800">
                      Jika ada kepentingan dinas mendesak, Atasan Langsung dapat mengusulkan pembatalan dengan alasan wajib untuk diputuskan Kadilmilti.
                    </p>
                    <input
                      type="text"
                      value={atasanCancelReason}
                      onChange={e => setAtasanCancelReason(e.target.value)}
                      placeholder="Alasan rekomendasi pembatalan (wajib)..."
                      className="w-full px-3 py-2 bg-white border border-rose-300 rounded-xl text-xs focus:ring-2 focus:ring-rose-500 focus:outline-none"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          const res = atasanRecommendCancellation(currentActive.id, atasanCancelReason);
                          setActionFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                          if (res.success) setAtasanCancelReason('');
                        }}
                        className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-[11px] transition cursor-pointer"
                      >
                        Kirim Rekomendasi Pembatalan ke Kadilmilti
                      </button>
                    </div>
                  </div>
                )}

                {/* HR / Admin: Koreksi atau Pembatalan Administratif */}
                {!isCurrentInactive && (isUserHr || currentUser.role === 'ADMIN') && (
                  <div className="p-4 bg-slate-50 border border-slate-300 rounded-xl space-y-2.5 text-xs">
                    <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Edit3 className="w-4 h-4 text-[#023e8a]" />
                      Aksi Koreksi / Pembatalan Administratif (HR)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={hrMode}
                        onChange={e => setHrMode(e.target.value as 'KOREKSI_CATATAN' | 'BATALKAN')}
                        className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none"
                      >
                        <option value="KOREKSI_CATATAN">Catat Koreksi Administratif</option>
                        {!isApprovedFinal(currentActive) && (
                          <option value="BATALKAN">Pembatalan Administratif Berkas</option>
                        )}
                      </select>
                      <input
                        type="text"
                        value={hrReason}
                        onChange={e => setHrReason(e.target.value)}
                        placeholder="Alasan koreksi/pembatalan administratif (wajib)..."
                        className="sm:col-span-2 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] text-slate-500">
                        Tindakan dicatat permanen di Audit Trail beserta identitas petugas &amp; alasan.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const res = hrAdminCancelOrCorrect(currentActive.id, hrReason, hrMode);
                          setActionFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                          if (res.success) setHrReason('');
                        }}
                        className="px-4 py-1.5 bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold rounded-xl text-[11px] transition shrink-0 cursor-pointer"
                      >
                        Simpan ke Audit Trail
                      </button>
                    </div>
                  </div>
                )}

                {/* Kadilmilti / Plh Kadilmilti / Admin: Pencabutan / Pembatalan / Penangguhan Resmi */}
                {!isCurrentInactive &&
                  (isUserKadilmilti || isCurrentUserPlhKadilmilti || currentUser.role === 'ADMIN') &&
                  (isApprovedFinal(currentActive) || hasActiveCancellationRequest(currentActive) || isAwaitingKadilmilti(currentActive)) && (
                  <div className="p-4 bg-rose-950/95 text-white border border-rose-700 rounded-xl space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-rose-200 flex items-center gap-1.5">
                        <Ban className="w-4 h-4 text-rose-300" />
                        Pencabutan / Pembatalan Resmi (Pejabat Berwenang)
                      </h4>
                      {isQuotaCurrentlyDeducted(currentActive) && (
                        <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 px-2 py-0.5 rounded-full">
                          Saldo +{currentActive.jumlahHari} hari akan dikembalikan atomik
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={revokeResult}
                        onChange={e => setRevokeResult(e.target.value as 'DIBATALKAN' | 'DITANGGUHKAN')}
                        className="px-3 py-2 bg-rose-900 border border-rose-700 rounded-xl text-xs font-bold text-white focus:outline-none"
                      >
                        <option value="DIBATALKAN">Tetapkan: DIBATALKAN</option>
                        <option value="DITANGGUHKAN">Tetapkan: DITANGGUHKAN RESMI</option>
                      </select>
                      <input
                        type="text"
                        value={revokeReason}
                        onChange={e => setRevokeReason(e.target.value)}
                        placeholder="Alasan pencabutan/pembatalan resmi (wajib)..."
                        className="sm:col-span-2 px-3 py-2 bg-rose-900/80 border border-rose-700 rounded-xl text-xs text-white placeholder-rose-300/70 focus:outline-none"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          const res = kadilmiltiRevokePermohonan(currentActive.id, revokeResult, revokeReason);
                          setActionFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                          if (res.success) setRevokeReason('');
                        }}
                        className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-[11px] transition cursor-pointer"
                      >
                        Terapkan Pencabutan Resmi
                      </button>
                    </div>
                  </div>
                )}

                {/* Administrator: Penetapan Status Non-Aktif Terstandar (VOID / ARCHIVED) */}
                {currentUser.role === 'ADMIN' && currentLifecycle !== 'ARCHIVED' && (
                  <div className="p-4 bg-slate-900 text-white border border-slate-700 rounded-xl space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-amber-300 flex items-center gap-1.5">
                        <Archive className="w-4 h-4 text-amber-300" />
                        Penetapan Status Non-Aktif Sistem (Administrator)
                      </h4>
                      <span className="text-[10px] font-mono bg-slate-800 text-slate-200 px-2 py-0.5 rounded border border-slate-700">
                        Saat ini: {currentLifecycle}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={isCurrentInactive ? 'ARCHIVED' : adminLifecycleTarget}
                        onChange={e => setAdminLifecycleTarget(e.target.value as 'VOID' | 'ARCHIVED')}
                        className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs font-bold text-amber-300 focus:outline-none"
                      >
                        {!isCurrentInactive && <option value="VOID">Tetapkan: VOID (Dibatalkan Sistem)</option>}
                        <option value="ARCHIVED">Tetapkan: ARCHIVED (Diarsipkan)</option>
                      </select>
                      <input
                        type="text"
                        value={adminLifecycleReason}
                        onChange={e => setAdminLifecycleReason(e.target.value)}
                        placeholder="Alasan penetapan VOID / ARCHIVED (wajib)..."
                        className="sm:col-span-2 px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-400 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] text-slate-300">
                        Menghentikan notifikasi WA lanjutan &amp; merekonsiliasi kuota FIFO jika terpotong.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const target = isCurrentInactive ? 'ARCHIVED' : adminLifecycleTarget;
                          const res = voidOrArchivePermohonan(currentActive.id, target, adminLifecycleReason);
                          setActionFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                          if (res.success) setAdminLifecycleReason('');
                        }}
                        className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-[11px] transition cursor-pointer shrink-0"
                      >
                        Simpan Status {isCurrentInactive ? 'ARCHIVED' : adminLifecycleTarget}
                      </button>
                    </div>
                  </div>
                )}

                {/* Audit Trail Terstruktur */}
                {currentActive.auditTrail && currentActive.auditTrail.length > 0 && (
                  <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5">
                    <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                      <History className="w-4 h-4 text-[#023e8a]" />
                      Audit Trail Perubahan &amp; Pembatalan ({currentActive.auditTrail.length})
                    </h4>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {[...currentActive.auditTrail].reverse().map(entry => (
                        <div key={entry.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-slate-900">
                            <span>{entry.aksi}</span>
                            <span className="text-[10px] font-mono text-slate-500">{entry.waktu}</span>
                          </div>
                          <p className="text-slate-600">
                            Oleh: <strong>{entry.namaPegawai}</strong> ({entry.role}) • Alasan: "{entry.alasan}"
                          </p>
                          {(entry.statusSebelum || entry.statusSesudah || entry.dampakKuota) && (
                            <p className="text-[10px] text-slate-500">
                              {entry.statusSebelum && entry.statusSesudah ? `Status: ${entry.statusSebelum} → ${entry.statusSesudah}` : ''}
                              {entry.dampakKuota ? ` • Kuota: ${entry.dampakKuota}` : ''}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              </div>
            </div>
          )}
        </div>

      </div>

    </div>
  );
};
