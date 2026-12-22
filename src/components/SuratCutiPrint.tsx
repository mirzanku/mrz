import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { PermohonanCuti, Pegawai, JenisAksiPembatalan } from '../types';
import { Printer, Search, ShieldCheck, ShieldAlert, Ban, X, CheckCircle2, AlertTriangle, RotateCcw } from 'lucide-react';
import { getLokasiTanggalFormatted, formatIndonesianDate, formatDDMMYYYY } from '../utils/dateUtils';
import {
  isHrRole,
  isKadilmiltiRole,
  isOfficiallySuspended,
  hasActiveCancellationRequest,
  canApplicantCancelDirectly,
  canApplicantRequestCancellation,
  isQuotaCurrentlyDeducted,
  getSuspensionMetadata,
  getReadableStatusLabel,
  canUserViewOrPrintPermohonan,
  getSubordinateHierarchy
} from '../utils/approvalUtils';
import {
  buildCancellationSummary,
  isInactivePermohonan
} from '../utils/cancellationStateMachine';
import {
  computeAnnualLeaveBalance,
  rollbackFifoDeduction,
  formatFifoDeductionText
} from '../utils/leaveBalanceUtils';

interface PrintProps {
  selectedId?: string;
  setActiveTab?: (tab: string) => void;
}

export const SuratCutiPrint: React.FC<PrintProps> = ({ selectedId, setActiveTab }) => {
  const {
    currentUser,
    permohonanList,
    pegawaiList,
    plhDelegations,
    isCurrentUserPlhKadilmilti,
    isCurrentUserPlhWakadilmilti,
    isCurrentUserPlhAtasanLangsung,
    instansiConfig,
    cancelPermohonan,
    requestCancellationOrSuspension
  } = useApp();

  const [cancelModalItem, setCancelModalItem] = useState<PermohonanCuti | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [cancelError, setCancelError] = useState('');

  const [requestCancelModalItem, setRequestCancelModalItem] = useState<PermohonanCuti | null>(null);
  const [requestCancelJenis, setRequestCancelJenis] = useState<JenisAksiPembatalan>('PEMBATALAN');
  const [requestCancelReason, setRequestCancelReason] = useState('');
  const [requestCancelError, setRequestCancelError] = useState('');
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const plhFlags = {
    isCurrentUserPlhKadilmilti,
    isCurrentUserPlhWakadilmilti,
    isCurrentUserPlhAtasanLangsung
  };

  const isAdminOrHR =
    currentUser.role === 'ADMIN' ||
    isHrRole(currentUser.role) ||
    isKadilmiltiRole(currentUser.role) ||
    isCurrentUserPlhKadilmilti ||
    isCurrentUserPlhWakadilmilti;
  const hierarchy = getSubordinateHierarchy(currentUser.id, pegawaiList);
  const isAtasan = currentUser.role === 'ATASAN_LANGSUNG' || hierarchy.ids.length > 0;

  // Filter requests strictly using Ownership + Role + Recursive Hierarchy + Plh delegation (anti-IDOR)
  const availablePermohonan = permohonanList.filter(p =>
    canUserViewOrPrintPermohonan(p, currentUser, pegawaiList, plhFlags, plhDelegations)
  );

  const requestedRecord = selectedId ? permohonanList.find(p => p.id === selectedId) : undefined;
  const isUnauthorizedSelected = Boolean(
    selectedId &&
    requestedRecord &&
    !canUserViewOrPrintPermohonan(requestedRecord, currentUser, pegawaiList, plhFlags, plhDelegations)
  );

  const [activePermohonanId, setActivePermohonanId] = useState<string>(selectedId || availablePermohonan[0]?.id || '');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeDocView, setActiveDocView] = useState<'ALL' | 'FORMULIR' | 'SURAT_RESMI'>('ALL');

  useEffect(() => {
    if (selectedId && availablePermohonan.some(p => p.id === selectedId)) {
      setActivePermohonanId(selectedId);
    } else if (!selectedId && !availablePermohonan.some(p => p.id === activePermohonanId)) {
      setActivePermohonanId(availablePermohonan[0]?.id || '');
    }
  }, [selectedId, availablePermohonan, activePermohonanId]);

  const activePermohonan = isUnauthorizedSelected
    ? undefined
    : (availablePermohonan.find(p => p.id === activePermohonanId) || availablePermohonan[0]);

  const kadilmiltiDefinitif = pegawaiList.find(p => p.role === 'KADILMILTI') || pegawaiList.find(p => p.id === 'P001');

  // Active Plh Delegation for Kadilmilti
  const activePlhKadilmilti = plhDelegations?.find(d => d.jabatanTarget === 'KADILMILTI' && d.aktif);

  const handlePrint = () => {
    window.print();
  };

  const filteredRequests = availablePermohonan.filter(p => 
    p.namaPegawai.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.nomorSurat.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getWordForNumber = (n: number): string => {
    const words = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas', 'dua belas', 'tiga belas', 'empat belas', 'lima belas', 'enam belas', 'tujuh belas', 'delapan belas', 'sembilan belas', 'dua puluh', 'dua puluh satu', 'dua puluh dua', 'dua puluh tiga', 'dua puluh empat', 'dua puluh lima', 'dua puluh enam', 'dua puluh tujuh', 'dua puluh delapan', 'dua puluh sembilan', 'tiga puluh'];
    return words[n] || String(n);
  };

  const numberToWords = (n: number): string => {
    return `${n} (${getWordForNumber(n)})`;
  };

  if (isUnauthorizedSelected) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-rose-200 shadow-sm max-w-lg mx-auto text-center space-y-4 my-12">
        <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-bold text-slate-900">Akses Dokumen Ditolak (403)</h3>
        <p className="text-xs text-slate-600 leading-relaxed">
          Anda tidak memiliki kewenangan untuk melihat, mempratinjau, atau mencetak dokumen cuti milik pegawai lain di luar kepemilikan, hierarki atasan-bawahan, atau peran <strong className="font-mono text-slate-900">[{currentUser.role}]</strong> Anda.
        </p>
        {setActiveTab && (
          <button
            onClick={() => setActiveTab('dashboard')}
            className="bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold px-5 py-2.5 rounded-xl text-xs transition shadow-md cursor-pointer"
          >
            Kembali ke Dashboard
          </button>
        )}
      </div>
    );
  }

  if (!activePermohonan) {
    return (
      <div className="bg-white p-12 text-center text-slate-400 text-xs rounded-2xl border">
        Pilih permohonan cuti untuk mencetak dokumen resmi.
      </div>
    );
  }

  // 1. Applicant details
  const applicantObj = pegawaiList.find(p => p.id === activePermohonan.pegawaiId);
  const isHakimTinggi = (activePermohonan.jabatan || applicantObj?.jabatan || '').toLowerCase().includes('hakim') || 
                        (applicantObj?.unitBagian && applicantObj.unitBagian.toLowerCase().includes('hakim')) ||
                        (activePermohonan.unitBagian && activePermohonan.unitBagian.toLowerCase().includes('hakim'));

  const isKepalaPengadilanMiliter = 
    applicantObj?.role === 'KADILMILTOR' ||
    applicantObj?.role === 'KADILMILTI' ||
    (activePermohonan.jabatan || applicantObj?.jabatan || '').toLowerCase().includes('kepala pengadilan militer') ||
    (activePermohonan.jabatan || applicantObj?.jabatan || '').toLowerCase().startsWith('kadilmil') ||
    (applicantObj?.jabatan && (
      applicantObj.jabatan.toLowerCase().includes('kepala pengadilan militer') ||
      applicantObj.jabatan.toLowerCase().startsWith('kadilmil')
    ));

  // 2. Section VII: Pertimbangan Atasan Langsung
  let atasanLangsungTitle = '';
  let atasanLangsungNama = '';
  let atasanLangsungNipNrp = '';

  if (activePermohonan.persetujuanAtasanLangsung) {
    const pAL = activePermohonan.persetujuanAtasanLangsung;
    const approverObj = pegawaiList.find(p => p.id === pAL.olehPegawaiId);
    atasanLangsungNama = pAL.namaPegawai;
    atasanLangsungNipNrp = approverObj?.nipNrp || pAL.olehPegawaiId;
    
    if (pAL.isPlh) {
      atasanLangsungTitle = pAL.plhJabatanText || `Plh. ${pAL.jabatan || 'Atasan Langsung'}`;
    } else {
      atasanLangsungTitle = pAL.jabatan || approverObj?.jabatan || 'Atasan Langsung';
    }
  } else {
    // Unprocessed fallback
    if (isHakimTinggi) {
      // Hakim Militer Tinggi's direct supervisor is Kadilmilti or Plh Kadilmilti
      if (activePlhKadilmilti) {
        atasanLangsungTitle = 'Plh. KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
        atasanLangsungNama = activePlhKadilmilti.plhNama;
        atasanLangsungNipNrp = activePlhKadilmilti.plhNipNrp;
      } else {
        atasanLangsungTitle = 'KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
        atasanLangsungNama = kadilmiltiDefinitif?.nama || 'Kolonel Chk Dr. Hendra Wijaya, S.H., M.H.';
        atasanLangsungNipNrp = kadilmiltiDefinitif?.nipNrp || '11960012340372';
      }
    } else {
      // General employee: resolve applicant's atasanLangsungId
      const directSupervisor = pegawaiList.find(p => p.id === applicantObj?.atasanLangsungId);
      if (directSupervisor) {
        const directSupervisorPlh = plhDelegations?.find(d => d.pejabatDefinitifId === directSupervisor.id && d.aktif);
        if (directSupervisorPlh) {
          atasanLangsungTitle = `Plh. ${directSupervisor.jabatan}`;
          atasanLangsungNama = directSupervisorPlh.plhNama;
          atasanLangsungNipNrp = directSupervisorPlh.plhNipNrp;
        } else {
          atasanLangsungTitle = directSupervisor.jabatan;
          atasanLangsungNama = directSupervisor.nama;
          atasanLangsungNipNrp = directSupervisor.nipNrp;
        }
      } else {
        // Pimpinan / No Supervisor assigned
        atasanLangsungTitle = 'Kepala Pengadilan Militer Tinggi V Makassar';
        atasanLangsungNama = kadilmiltiDefinitif?.nama || 'Kolonel Chk Dr. Hendra Wijaya, S.H., M.H.';
        atasanLangsungNipNrp = kadilmiltiDefinitif?.nipNrp || '11960012340372';
      }
    }
  }

  // 3. Section VIII & Page 2: Keputusan Pejabat Yang Berwenang Memberikan Cuti (Kadilmilti / Plh Kadilmilti)
  let kadilmiltiTitle = '';
  let kadilmiltiNama = '';
  let kadilmiltiPangkatNrp = '';

  if (activePermohonan.keputusanKadilmilti) {
    const kK = activePermohonan.keputusanKadilmilti;
    const deciderObj = pegawaiList.find(p => p.id === kK.olehPegawaiId);
    kadilmiltiNama = kK.namaPegawai;
    if (kK.isPlh) {
      kadilmiltiTitle = 'Plt. / Plh. KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
    } else {
      kadilmiltiTitle = 'KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
    }
    
    if (deciderObj) {
      kadilmiltiPangkatNrp = `${deciderObj.pangkatGolongan} ${deciderObj.kategori === 'TNI' ? 'NRP' : 'NIP'} ${deciderObj.nipNrp}`;
    } else {
      kadilmiltiPangkatNrp = kadilmiltiDefinitif 
        ? `${kadilmiltiDefinitif.pangkatGolongan} NRP ${kadilmiltiDefinitif.nipNrp}`
        : 'Kolonel Chk NRP 11960012340372';
    }
  } else {
    if (activePlhKadilmilti) {
      kadilmiltiTitle = 'Plt. / Plh. KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
      kadilmiltiNama = activePlhKadilmilti.plhNama;
      const plhOfficer = pegawaiList.find(p => p.id === activePlhKadilmilti.plhPegawaiId);
      if (plhOfficer) {
        kadilmiltiPangkatNrp = `${plhOfficer.pangkatGolongan} ${plhOfficer.kategori === 'TNI' ? 'NRP' : 'NIP'} ${plhOfficer.nipNrp}`;
      } else {
        kadilmiltiPangkatNrp = `Letkol Chk NRP ${activePlhKadilmilti.plhNipNrp}`;
      }
    } else {
      kadilmiltiTitle = 'KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
      kadilmiltiNama = kadilmiltiDefinitif?.nama || 'Kolonel Chk Dr. Hendra Wijaya, S.H., M.H.';
      kadilmiltiPangkatNrp = kadilmiltiDefinitif 
        ? `${kadilmiltiDefinitif.pangkatGolongan} ${kadilmiltiDefinitif.kategori === 'TNI' ? 'NRP' : 'NIP'} ${kadilmiltiDefinitif.nipNrp}`
        : 'Kolonel Chk NRP 11960012340372';
    }
  }

  // Resolve Atasan Langsung Pegawai Object for TTD Digital / Uploaded File
  let atasanLangsungObj: Pegawai | undefined = undefined;
  if (activePermohonan.persetujuanAtasanLangsung) {
    atasanLangsungObj = pegawaiList.find(p => p.id === activePermohonan.persetujuanAtasanLangsung?.olehPegawaiId);
  }
  if (!atasanLangsungObj) {
    if (isHakimTinggi) {
      if (activePlhKadilmilti) {
        atasanLangsungObj = pegawaiList.find(p => p.id === activePlhKadilmilti.plhPegawaiId);
      } else {
        atasanLangsungObj = kadilmiltiDefinitif;
      }
    } else {
      const directSupervisor = pegawaiList.find(p => p.id === applicantObj?.atasanLangsungId);
      if (directSupervisor) {
        const directSupervisorPlh = plhDelegations?.find(d => d.pejabatDefinitifId === directSupervisor.id && d.aktif);
        if (directSupervisorPlh) {
          atasanLangsungObj = pegawaiList.find(p => p.id === directSupervisorPlh.plhPegawaiId);
        } else {
          atasanLangsungObj = directSupervisor;
        }
      } else {
        atasanLangsungObj = kadilmiltiDefinitif;
      }
    }
  }

  // Resolve Kadilmilti Pegawai Object for TTD Digital / Uploaded File
  let kadilmiltiObj: Pegawai | undefined = undefined;
  if (activePermohonan.keputusanKadilmilti) {
    kadilmiltiObj = pegawaiList.find(p => p.id === activePermohonan.keputusanKadilmilti?.olehPegawaiId);
  }
  if (!kadilmiltiObj) {
    if (activePlhKadilmilti) {
      kadilmiltiObj = pegawaiList.find(p => p.id === activePlhKadilmilti.plhPegawaiId);
    } else {
      kadilmiltiObj = kadilmiltiDefinitif;
    }
  }

  // Dynamic Leave Quota Calculations for Catatan Cuti (N-2, N-1, N)
  const currentYear = activePermohonan?.tanggalMulai 
    ? new Date(activePermohonan.tanggalMulai).getFullYear() 
    : new Date().getFullYear();
  const yearN = currentYear;
  const yearN1 = currentYear - 1;
  const yearN2 = currentYear - 2;

  // Helper to resolve dynamic text & formatting based on leave type
  const getJenisCutiDetails = (jenis: string, dateStr: string) => {
    const year = dateStr ? new Date(dateStr).getFullYear() : new Date().getFullYear();
    switch (jenis) {
      case 'CUTI_BESAR':
        return {
          title: 'SURAT CUTI BESAR',
          label: 'Cuti Besar',
          firstSentence: 'Diberikan cuti besar kepada :',
          isTahunan: false,
        };
      case 'CUTI_SAKIT':
        return {
          title: 'SURAT CUTI SAKIT',
          label: 'Cuti Sakit',
          firstSentence: 'Diberikan cuti sakit kepada :',
          isTahunan: false,
        };
      case 'CUTI_MELAHIRKAN':
        return {
          title: 'SURAT CUTI MELAHIRKAN',
          label: 'Cuti Melahirkan',
          firstSentence: 'Diberikan cuti melahirkan kepada :',
          isTahunan: false,
        };
      case 'CUTI_ALASAN_PENTING':
        return {
          title: 'SURAT CUTI KARENA ALASAN PENTING',
          label: 'Cuti Karena Alasan Penting',
          firstSentence: 'Diberikan cuti karena alasan penting kepada :',
          isTahunan: false,
        };
      case 'CUTI_DILUAR_TANGGUNGAN_NEGARA':
        return {
          title: 'SURAT CUTI DI LUAR TANGGUNGAN NEGARA',
          label: 'Cuti di Luar Tanggungan Negara',
          firstSentence: 'Diberikan cuti di luar tanggungan negara kepada :',
          isTahunan: false,
        };
      case 'CUTI_TAHUNAN':
      default:
        return {
          title: 'SURAT CUTI TAHUNAN',
          label: 'Cuti Tahunan',
          firstSentence: `Diberikan cuti tahunan untuk tahun ${year} kepada :`,
          isTahunan: true,
        };
    }
  };

  const cutiDetails = getJenisCutiDetails(activePermohonan.jenisCuti, activePermohonan.tanggalMulai);

  const kuotaCuti = applicantObj?.kuotaCuti || { tahunIni: 12, tahunLalu: 6, tahunSebelumnya: 0, terpakai: 0 };
  const currentBalance = computeAnnualLeaveBalance(kuotaCuti);

  // Restore this request's FIFO deduction when already deducted so Section V shows accurate pre-request balances
  const preRequestBalance = isQuotaCurrentlyDeducted(activePermohonan)
    ? computeAnnualLeaveBalance(
        rollbackFifoDeduction(kuotaCuti, activePermohonan.jumlahHari, activePermohonan.rincianPotongKuota).nextKuota
      )
    : currentBalance;

  const initialN2 = preRequestBalance.hakN2;
  const sisaN1 = preRequestBalance.sisaN1;
  const sisaN = preRequestBalance.sisaN;

  const sisaN1Text = sisaN1 > 0 ? `${numberToWords(sisaN1)} hari` : '-';
  const sisaNText = sisaN > 0 ? `${numberToWords(sisaN)} hari` : '-';
  const sisaN2Text = initialN2 > 0 ? `${numberToWords(initialN2)} hari` : '-';

  const n1Keterangan = preRequestBalance.hasActiveSk
    ? `${preRequestBalance.sumberN1Label}${preRequestBalance.isClampedByRealBalance ? ` (dibatasi sisa riil ${preRequestBalance.rawSisaN1} hr)` : ''}`
    : `${sisaN1 > 0 ? 'Sisa Cuti Tahun Lalu' : 'Habis'} (${preRequestBalance.sumberN1Label})`;

  const nKeterangan = activePermohonan.rincianPotongKuota && isQuotaCurrentlyDeducted(activePermohonan)
    ? `Hak Cuti Berjalan (Potong FIFO: ${formatFifoDeductionText(activePermohonan.rincianPotongKuota)})`
    : 'Hak Cuti Berjalan';

  const isCutiTahunan = (activePermohonan.jenisCuti || '').toLowerCase().includes('tahunan');
  const isCutiSakit = (activePermohonan.jenisCuti || '').toLowerCase().includes('sakit');
  const isCutiBesar = (activePermohonan.jenisCuti || '').toLowerCase().includes('besar');
  const isCutiMelahirkan = (activePermohonan.jenisCuti || '').toLowerCase().includes('melahirkan');
  const isCutiPenting = (activePermohonan.jenisCuti || '').toLowerCase().includes('penting');
  const isCutiOutside = (activePermohonan.jenisCuti || '').toLowerCase().includes('tanggungan');

  // Approvals shorthand
  const alApproval = activePermohonan.persetujuanAtasanLangsung || (activePermohonan as any).atasanLangsungApproval;
  const kadilmiltiApproval = activePermohonan.keputusanKadilmilti || (activePermohonan as any).kadilmiltiApproval;

  // Check approval/decision states for signature rendering
  const isAlDecided = 
    Boolean(alApproval?.keputusan) ||
    activePermohonan.status === 'MENUNGGU_KADILMILTI' ||
    activePermohonan.status === 'DISETUJUI' ||
    activePermohonan.status === 'DISETUJUI_DENGAN_PERUBAHAN';

  const isKadilmiltiDecided =
    Boolean(kadilmiltiApproval?.keputusan) ||
    activePermohonan.status === 'DISETUJUI' ||
    activePermohonan.status === 'DISETUJUI_DENGAN_PERUBAHAN';

  const isKadilmiltiApproved = 
    (kadilmiltiApproval?.keputusan === 'SETUJU' || kadilmiltiApproval?.keputusan === 'SETUJU_PERUBAHAN') ||
    (!kadilmiltiApproval?.keputusan && (activePermohonan.status === 'DISETUJUI' || activePermohonan.status === 'DISETUJUI_DENGAN_PERUBAHAN'));

  const isOwnCancellablePermohonan = canApplicantCancelDirectly(activePermohonan, currentUser.id);
  const isOwnRequestCancelAllowed = canApplicantRequestCancellation(activePermohonan, currentUser.id);
  const isSuspendedDoc = isOfficiallySuspended(activePermohonan);
  const suspensionMeta = isSuspendedDoc ? getSuspensionMetadata(activePermohonan) : null;

  return (
    <div className="space-y-6">
      {actionFeedback && (
        <div
          className={`print:hidden px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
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
            onClick={() => setActionFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Controls Bar (Hidden when printing) */}
      <div className="print:hidden bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            Format Standar BKN No. 24 Th. 2017 & MA-RI Dilmilti V Makassar
          </div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Printer className="w-6 h-6 text-amber-600" />
            {isSuspendedDoc
              ? 'Cetak Formulir & Berita Acara Penangguhan Cuti'
              : 'Cetak Dokumen Resmi Permohonan & Surat Izin Cuti'}
          </h2>
          <p className="text-xs text-slate-500">
            Status dokumen resmi: {getReadableStatusLabel(activePermohonan)}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold text-slate-700">
            <button
              onClick={() => setActiveDocView('ALL')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${activeDocView === 'ALL' ? 'bg-white text-slate-900 shadow' : 'hover:text-slate-900'}`}
            >
              Semua (2 Halaman)
            </button>
            <button
              onClick={() => setActiveDocView('FORMULIR')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${activeDocView === 'FORMULIR' ? 'bg-white text-slate-900 shadow' : 'hover:text-slate-900'}`}
            >
              Page 1: Formulir BKN
            </button>
            <button
              onClick={() => setActiveDocView('SURAT_RESMI')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${activeDocView === 'SURAT_RESMI' ? 'bg-white text-slate-900 shadow' : 'hover:text-slate-900'}`}
            >
              {isSuspendedDoc ? 'Page 2: Berita Acara Penangguhan' : 'Page 2: Surat Cuti'}
            </button>
          </div>

          {isOwnCancellablePermohonan && (
            <button
              onClick={() => {
                setCancelError('');
                setCancelReasonInput('');
                setCancelModalItem(activePermohonan);
              }}
              className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold px-4 py-2.5 rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition shrink-0 cursor-pointer"
              title="Batalkan permohonan cuti ini sebelum keputusan final"
            >
              <Ban className="w-4 h-4 text-rose-600" />
              Batalkan Pengajuan
            </button>
          )}

          {isOwnRequestCancelAllowed && (
            <button
              onClick={() => {
                setRequestCancelError('');
                setRequestCancelReason('');
                setRequestCancelJenis('PEMBATALAN');
                setRequestCancelModalItem(activePermohonan);
              }}
              className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold px-4 py-2.5 rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition shrink-0 cursor-pointer"
              title="Ajukan pembatalan atau penangguhan cuti yang sudah disetujui"
            >
              <RotateCcw className="w-4 h-4 text-amber-700" />
              Ajukan Pembatalan / Penangguhan
            </button>
          )}

          <button
            onClick={handlePrint}
            className="bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold px-5 py-2.5 rounded-xl text-xs shadow-lg shadow-[#023e8a]/20 flex items-center gap-2 transition shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-amber-400" />
            Cetak / Export PDF
          </button>
        </div>
      </div>

      {hasActiveCancellationRequest(activePermohonan) && activePermohonan.pengajuanPembatalan && (
        <div className="print:hidden bg-orange-50 border border-orange-200 rounded-xl p-3.5 text-xs text-orange-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              Pengajuan {activePermohonan.pengajuanPembatalan.jenis} Pasca-Persetujuan Sedang Berjalan
            </p>
            <p className="text-[11px] text-orange-800 mt-0.5">
              Tahap saat ini: <strong>{activePermohonan.pengajuanPembatalan.tahap.replace(/_/g, ' ')}</strong> • Alasan: "{activePermohonan.pengajuanPembatalan.alasan}"
            </p>
          </div>
        </div>
      )}

      {/* Filter Selector Bar for Screen */}
      <div className="print:hidden bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 shrink-0">
          <span className="inline-block w-2 h-2 rounded-full bg-amber-500"></span>
          <span>Scope:</span>
          <span className="bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap">
            {isAdminOrHR ? 'Seluruh Instansi' : isAtasan ? 'Bawahan/Turunan & Cuti Saya' : 'Cuti Saya'}
          </span>
        </div>

        <div className="flex items-center gap-2 w-full">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder="Cari nama pemohon atau nomor permohonan..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
          />
          <select
            value={activePermohonanId}
            onChange={e => setActivePermohonanId(e.target.value)}
            className="bg-[#023e8a] text-white font-semibold text-xs rounded-xl px-3 py-2 max-w-md truncate shrink-0 border border-[#012f6c] focus:outline-none cursor-pointer"
          >
            {filteredRequests.map(p => (
              <option key={p.id} value={p.id} className="bg-white text-slate-900">
                {p.nomorSurat} — {p.namaPegawai} ({getReadableStatusLabel(p)})
              </option>
            ))}
          </select>
        </div>
      </div>

      {isInactivePermohonan(activePermohonan) && (() => {
        const inactiveSummary = buildCancellationSummary(activePermohonan);
        if (!inactiveSummary) return null;
        return (
          <div className="print:hidden bg-rose-50 border-2 border-rose-300 rounded-xl p-4 text-xs text-rose-950 flex items-start gap-3">
            <Ban className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-rose-900">{inactiveSummary.title}</p>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-700 text-white">
                  {inactiveSummary.badgeText}
                </span>
              </div>
              <p className="text-[11px] text-rose-900">
                Oleh: <strong>{inactiveSummary.olehNama}</strong> ({inactiveSummary.olehRole}) • Waktu: <strong className="font-mono">{inactiveSummary.waktuWita}</strong>
              </p>
              <p className="text-[11px] text-rose-800">
                Alasan: "{inactiveSummary.alasan}" — <span className="text-emerald-800 font-semibold">{inactiveSummary.dampakKuota}</span>
              </p>
            </div>
          </div>
        );
      })()}

      {/* PRINT PAPER CONTAINER */}
      <div className="space-y-12 print:space-y-0 text-slate-900 font-serif leading-tight">
        {/* ========================================================================= */}
        {/* PAGE 1: FORMULIR PERMINTAAN DAN PEMBERIAN CUTI (BKN NO 24/2017)           */}
        {/* ========================================================================= */}
        {(activeDocView === 'ALL' || activeDocView === 'FORMULIR') && (
          <div className="print-page-1 relative overflow-hidden bg-white p-4 md:p-6 rounded-2xl border border-slate-300 shadow-xl max-w-4xl mx-auto print:p-0 print:border-none print:shadow-none print:m-0 print:max-w-none print:rounded-none">

            {/* Kop Surat Resmi Dilmilti V Makassar */}
            <div className="flex items-center gap-4 border-b-2 border-double border-slate-900 pb-2 mb-2">
              <div 
                className="flex-shrink-0 flex items-center justify-center p-0.5 text-center font-bold text-[10.5px] text-slate-900 overflow-hidden"
                style={{
                  width: `${instansiConfig?.logo1Size ?? 72}px`,
                  height: `${instansiConfig?.logo1Size ?? 72}px`,
                  transform: `translate(${instansiConfig?.logo1Left ?? 0}px, ${instansiConfig?.logo1Top ?? 0}px)`
                }}
              >
                {instansiConfig?.logoUrl ? (
                  <img src={instansiConfig.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                ) : (
                  <div className="w-full h-full border border-slate-900 rounded-full flex items-center justify-center bg-slate-50 leading-tight text-[9.5px]">
                    {instansiConfig?.namaInstansi || 'PENGADILAN MILITER V'}
                  </div>
                )}
              </div>
              <div className="text-center flex-grow leading-tight">
                <h3 className="font-bold text-[13px] uppercase tracking-wider">{instansiConfig?.kementerian || 'MAHKAMAH AGUNG REPUBLIK INDONESIA'}</h3>
                <h3 className="font-bold text-[11px] uppercase tracking-wide">DIREKTORAT JENDERAL BADAN PERADILAN MILITER</h3>
                <h3 className="font-bold text-[11px] uppercase tracking-wide">DAN PERADILAN TATA USAHA NEGARA</h3>
                <h3 className="font-bold text-[11.5px] uppercase tracking-wider text-slate-900">PENGADILAN MILITER UTAMA</h3>
                <h2 className="font-black text-[14px] uppercase tracking-wider text-slate-900 mt-0.5">{instansiConfig?.namaInstansi || 'PENGADILAN MILITER TINGGI V MAKASSAR'}</h2>
                <p className="text-[10.5px] font-sans font-medium text-slate-700 mt-0.5">{instansiConfig?.alamat || 'Jalan Metro Tanjung Bunga Kompleks Mall Phinisi Point Makassar Sulawesi Selatan 90121'}</p>
                <p className="text-[10px] font-sans text-slate-700">Email : {instansiConfig?.email || 'dilmiti5makassar@gmail.com'}</p>
              </div>
            </div>

            {/* Sub Header & Lampiran Text */}
            <div className="flex justify-between items-start text-[11.5px] font-sans mb-2 leading-tight">
              <div></div>
              <div className="text-right max-w-lg">
                <p className="font-bold">ANAK LAMPIRAN 1.b : PERATURAN BADAN KEPEGAWAIAN NEGARA R.I.</p>
                <p>NOMOR 24 TAHUN 2017 TENTANG TATA CARA PEMBERIAN CUTI PNS</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {getLokasiTanggalFormatted(activePermohonan.tanggalPengajuan, activePermohonan.unitBagian || applicantObj?.unitBagian, activePermohonan.jabatan || applicantObj?.jabatan)}
                </p>
                <div className="text-left mt-0.5 pl-6 font-bold">
                  <p>Kepada Yth. :</p>
                  <p>{activePermohonan.keputusanKadilmilti?.isPlh ? 'Plt. / Plh. KEPALA PENGADILAN MILITER TINGGI V MAKASSAR' : 'KEPALA PENGADILAN MILITER TINGGI V MAKASSAR'}</p>
                  <p>Di – <span className="tracking-widest font-black ml-1">M A K A S S A R</span></p>
                </div>
              </div>
            </div>

            {/* Title */}
            <div className="text-center my-2 font-sans">
              <h1 className="font-bold text-[14px] tracking-wide uppercase border-b border-slate-900 inline-block pb-0.5">
                FORMULIR PERMINTAAN DAN PEMBERIAN CUTI
              </h1>
              <p className="text-[10px] text-slate-600 mt-0.5 font-sans">
                Berdasarkan Lampiran II Peraturan BKN RI No. 7 Tahun 2021 jo. Peraturan BKN No. 24 Tahun 2017
              </p>
              <p className="text-[12px] font-bold font-mono mt-0.5">
                NOMOR : {activePermohonan.nomorSurat}
              </p>
            </div>

            {/* SECTION I. DATA PEGAWAI */}
            <div className="mb-2 font-sans">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[11.5px]">
                I. DATA PEGAWAI
              </div>
              <table className="w-full border-collapse border border-slate-900 text-[11.5px]">
                <tbody>
                  <tr className="border-b border-slate-900">
                    <td className="w-28 p-1 font-semibold bg-slate-50 border-r border-slate-900">Nama</td>
                    <td className="p-1 font-bold border-r border-slate-900">{activePermohonan.namaPegawai}</td>
                    <td className="w-24 p-1 font-semibold bg-slate-50 border-r border-slate-900">NIP / NRP</td>
                    <td className="p-1 font-mono font-bold">{activePermohonan.nipNrp}</td>
                  </tr>
                  <tr className="border-b border-slate-900">
                    <td className="p-1 font-semibold bg-slate-50 border-r border-slate-900">Jabatan</td>
                    <td colSpan={3} className="p-1">{activePermohonan.jabatan}</td>
                  </tr>
                  <tr>
                    <td className="p-1 font-semibold bg-slate-50 border-r border-slate-900">Unit Kerja</td>
                    <td colSpan={3} className="p-1 font-bold uppercase">{activePermohonan.unitBagian || 'PENGADILAN MILITER TINGGI V MAKASSAR'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* SECTION II. JENIS CUTI YANG DIAMBIL */}
            <div className="mb-2 font-sans">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[11.5px]">
                II. JENIS CUTI YANG DIAMBIL**
              </div>
              <table className="w-full border-collapse border border-slate-900 text-[11.5px]">
                <tbody>
                  <tr className="border-b border-slate-900">
                    <td className="p-1 w-1/2 border-r border-slate-900">
                      1. Cuti Tahunan <span className="ml-3 font-bold">{isCutiTahunan ? '✓' : '-'}</span>
                    </td>
                    <td className="p-1 w-1/2">
                      2. Cuti Besar <span className="ml-3 font-bold">{isCutiBesar ? '✓' : '-'}</span>
                    </td>
                  </tr>
                  <tr className="border-b border-slate-900">
                    <td className="p-1 border-r border-slate-900">
                      3. Cuti Sakit <span className="ml-3 font-bold">{isCutiSakit ? '✓' : '-'}</span>
                    </td>
                    <td className="p-1">
                      4. Cuti Melahirkan <span className="ml-3 font-bold">{isCutiMelahirkan ? '✓' : '-'}</span>
                    </td>
                  </tr>
                  <tr>
                    <td className="p-1 border-r border-slate-900">
                      5. Cuti Karena Alasan Penting <span className="ml-3 font-bold">{isCutiPenting ? '✓' : '-'}</span>
                    </td>
                    <td className="p-1">
                      6. Cuti di Luar Tanggungan Negara <span className="ml-3 font-bold">{isCutiOutside ? '✓' : '-'}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* SECTION III. ALASAN CUTI */}
            <div className="mb-2 font-sans">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[11.5px]">
                III. ALASAN CUTI
              </div>
              <div className="border border-slate-900 p-1.5 text-[11.5px] min-h-[28px]">
                {activePermohonan.alasanCuti}
              </div>
            </div>

            {/* SECTION IV. LAMANYA CUTI */}
            <div className="mb-2 font-sans">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[11.5px]">
                IV. LAMANYA CUTI
              </div>
              <table className="w-full border-collapse border border-slate-900 text-[11.5px]">
                <tbody>
                  <tr>
                    <td className="w-28 p-1 font-semibold bg-slate-50 border-r border-slate-900">Selama</td>
                    <td className="p-1 font-bold border-r border-slate-900 w-52">{numberToWords(activePermohonan.jumlahHari)} hari</td>
                    <td className="w-32 p-1 font-semibold bg-slate-50 border-r border-slate-900">Mulai tanggal</td>
                    <td className="p-1 font-bold">({formatIndonesianDate(activePermohonan.tanggalMulai)} s/d {formatIndonesianDate(activePermohonan.tanggalSelesai)})</td>
                  </tr>
                  {activePermohonan.lokasiCuti === 'LUAR_NEGERI' && (
                    <tr className="border-t border-slate-900 bg-amber-50/50">
                      <td className="p-1 font-semibold bg-slate-50 border-r border-slate-900">Lokasi</td>
                      <td colSpan={3} className="p-1 font-bold text-amber-950">
                        Dijalankan di Luar Negeri (Ketentuan Angka IV Peraturan BKN No. 7/2021 wewenang PPK)
                        {activePermohonan.izinSementaraLuarNegeri && ' • Izin Sementara Tertulis Pimpinan Satker'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* SECTION V. CATATAN CUTI */}
            <div className="mb-2 font-sans">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[11.5px]">
                V. CATATAN CUTI***
              </div>
              <table className="w-full border-collapse border border-slate-900 text-[11px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-900 text-center font-bold text-[11px]">
                    <th className="p-1 border-r border-slate-900" colSpan={3}>1. CUTI TAHUNAN</th>
                    <th className="p-1 border-r border-slate-900">2. CUTI BESAR</th>
                    <th className="p-1 border-r border-slate-900">3. CUTI SAKIT</th>
                    <th className="p-1 border-r border-slate-900">4. MELAHIRKAN</th>
                    <th className="p-1 border-r border-slate-900">5. ALASAN PENTING</th>
                    <th className="p-1 border-r border-slate-900">6. CLTN</th>
                  </tr>
                  <tr className="border-b border-slate-900 text-center text-[10.5px] font-semibold">
                    <th className="p-0.5 border-r border-slate-900 w-18">Tahun</th>
                    <th className="p-0.5 border-r border-slate-900 w-20">Sisa</th>
                    <th className="p-0.5 border-r border-slate-900">Keterangan</th>
                    <th className="p-0.5 border-r border-slate-900 text-center" rowSpan={4}>{isCutiBesar ? `${activePermohonan.jumlahHari} hari` : '-'}</th>
                    <th className="p-0.5 border-r border-slate-900 text-center" rowSpan={4}>{isCutiSakit ? `${activePermohonan.jumlahHari} hari` : '-'}</th>
                    <th className="p-0.5 border-r border-slate-900 text-center" rowSpan={4}>{isCutiMelahirkan ? `${activePermohonan.jumlahHari} hari` : '-'}</th>
                    <th className="p-0.5 border-r border-slate-900 text-center" rowSpan={4}>{isCutiPenting ? `${activePermohonan.jumlahHari} hari` : '-'}</th>
                    <th className="p-0.5 border-r border-slate-900 text-center" rowSpan={4}>{isCutiOutside ? `${activePermohonan.jumlahHari} hari` : '-'}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-900">
                    <td className="p-0.5 border-r border-slate-900 text-center font-mono">N-2 ({yearN2})</td>
                    <td className="p-0.5 border-r border-slate-900 text-center font-medium">{sisaN2Text}</td>
                    <td className="p-0.5 border-r border-slate-900 text-slate-600">{initialN2 > 0 ? 'Sisa N-2' : '-'}</td>
                  </tr>
                  <tr className="border-b border-slate-900">
                    <td className="p-0.5 border-r border-slate-900 text-center font-mono">N-1 ({yearN1})</td>
                    <td className="p-0.5 border-r border-slate-900 text-center font-medium">{sisaN1Text}</td>
                    <td className="p-0.5 border-r border-slate-900 text-slate-700 text-[10px] leading-tight">{n1Keterangan}</td>
                  </tr>
                  <tr className="border-b border-slate-900 font-bold">
                    <td className="p-0.5 border-r border-slate-900 text-center font-mono">N ({yearN})</td>
                    <td className="p-0.5 border-r border-slate-900 text-center">{sisaNText}</td>
                    <td className="p-0.5 border-r border-slate-900 text-[10px] leading-tight">{nKeterangan}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* SECTION VI. ALAMAT SELAMA MENJALANKAN CUTI */}
            <div className="mb-2 font-sans">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[11.5px] flex justify-between">
                <span>VI. ALAMAT SELAMA MENJALANKAN CUTI</span>
                <span>TELP. {activePermohonan.noHpSelamaCuti || '................'}</span>
              </div>
              <div className="border border-slate-900 grid grid-cols-2 text-[11.5px]">
                <div className="p-1.5 border-r border-slate-900 min-h-[50px]">
                  <p className="font-semibold">{activePermohonan.alamatSelamaCuti}</p>
                </div>
                <div className="p-1.5 text-center flex flex-col justify-between items-center min-h-[75px] relative">
                  <div>
                    <p className="font-medium text-[11.5px]">Hormat Saya,</p>
                    <p className="text-[11px] text-slate-700 font-medium">{activePermohonan.jabatan}</p>
                  </div>

                  <div 
                    className="relative w-full text-center"
                    style={{ marginTop: `${instansiConfig?.applicantSigGap ?? 32}px` }}
                  >
                    {applicantObj?.ttdDigitalUrl && (
                      <img 
                        src={applicantObj.ttdDigitalUrl} 
                        alt={`TTD ${activePermohonan.namaPegawai}`} 
                        className="absolute left-1/2 -translate-x-1/2 w-auto max-w-[150px] object-contain pointer-events-none mix-blend-multiply z-10" 
                        style={{
                          top: `${instansiConfig.applicantSigTop ?? -24}px`,
                          height: `${instansiConfig.applicantSigScale ?? 56}px`
                        }}
                      />
                    )}
                    <p className="font-bold underline text-[11.5px] relative z-0">{activePermohonan.namaPegawai}</p>
                    <p className="font-mono text-[10.5px] relative z-0">NIP/NRP {activePermohonan.nipNrp}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION VII. PERTIMBANGAN ATASAN LANGSUNG */}
            <div className="mb-2 font-sans">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[11.5px]">
                VII. PERTIMBANGAN ATASAN LANGSUNG**
              </div>
              <div className="border border-slate-900 p-1.5">
                {/* 4-Column Decision Grid */}
                <div className="grid grid-cols-4 gap-1 text-center border-b border-slate-300 pb-0.5 mb-1 font-bold text-[11px]">
                  <div className="border border-slate-400 py-0.5 bg-slate-50 flex items-center justify-center gap-1">
                    <span>DISETUJUI</span>
                    <span className="inline-block w-4 h-4 border border-slate-600 rounded-xs bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[11px]">
                      {(alApproval?.keputusan === 'SETUJU' || (!alApproval?.keputusan && (activePermohonan.status === 'MENUNGGU_KADILMILTI' || activePermohonan.status === 'DISETUJUI' || activePermohonan.status === 'DISETUJUI_DENGAN_PERUBAHAN'))) ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-0.5 bg-slate-50 flex items-center justify-center gap-1">
                    <span>PERUBAHAN</span>
                    <span className="inline-block w-4 h-4 border border-slate-600 rounded-xs bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[11px]">
                      {alApproval?.keputusan === 'SETUJU_PERUBAHAN' ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-0.5 bg-slate-50 flex items-center justify-center gap-1">
                    <span>DITANGGUHKAN</span>
                    <span className="inline-block w-4 h-4 border border-slate-600 rounded-xs bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[11px]">
                      {(alApproval?.keputusan === 'TANGGUHKAN' || (!alApproval?.keputusan && activePermohonan.status === 'DITANGGUHKAN')) ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-0.5 bg-slate-50 flex items-center justify-center gap-1">
                    <span>TIDAK DISETUJUI</span>
                    <span className="inline-block w-4 h-4 border border-slate-600 rounded-xs bg-white text-rose-700 font-black leading-none flex items-center justify-center text-[11px]">
                      {(alApproval?.keputusan === 'TOLAK' || (!alApproval?.keputusan && activePermohonan.status === 'DITOLAK' && !kadilmiltiApproval)) ? '✓' : ''}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-12 gap-2 text-[11px] items-center">
                  {/* Catatan Atasan Langsung */}
                  <div className="col-span-6 border border-slate-300 bg-slate-50/80 p-1 rounded min-h-[48px]">
                    <p className="font-bold text-slate-900 underline mb-0.5">Catatan Atasan Langsung :</p>
                    <p className="italic text-slate-800 font-medium leading-tight text-[11.5px]">
                      "{alApproval?.catatan || (isAlDecided ? 'Disetujui sesuai dengan ketentuan dinas yang berlaku.' : 'Menunggu pertimbangan Atasan Langsung.')}"
                    </p>
                  </div>

                  {/* Tanda Tangan Elektronik Atasan Langsung */}
                  <div className="col-span-6 text-center flex flex-col items-center justify-between relative min-h-[75px]">
                    <p className="font-bold text-slate-900 text-[11.5px]">
                      {atasanLangsungTitle}
                    </p>

                    <div className="w-full text-center relative my-0.5">
                      {isAlDecided ? (
                        atasanLangsungObj?.ttdDigitalUrl ? (
                          <img 
                            src={atasanLangsungObj.ttdDigitalUrl} 
                            alt={`TTD ${atasanLangsungNama}`} 
                            className="absolute left-1/2 -translate-x-1/2 w-auto max-w-[180px] object-contain pointer-events-none mix-blend-multiply opacity-90 z-10" 
                            style={{
                              top: `${instansiConfig.atasanSigTop ?? -32}px`,
                              height: `${instansiConfig.atasanSigScale ?? 64}px`
                            }}
                          />
                        ) : null
                      ) : (
                        <div className="my-0.5 border border-dashed border-slate-300 rounded px-2 py-0.5 text-center bg-slate-50/50 w-full max-w-[170px] mx-auto">
                          <span className="text-[9.5px] font-bold text-slate-400 italic uppercase block">
                            ( Belum Diproses Atasan )
                          </span>
                        </div>
                      )}

                      <p className="font-bold underline text-slate-900 text-[11.5px] relative z-0">
                        {atasanLangsungNama}
                      </p>
                      <p className="font-mono text-[10.5px] text-slate-800 font-bold relative z-0">
                        NIP / NRP {atasanLangsungNipNrp}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION VIII. KEPUTUSAN PEJABAT YANG BERWENANG */}
            <div className="mb-0 font-sans">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[11.5px]">
                VIII. KEPUTUSAN PEJABAT YANG BERWENANG MEMBERIKAN CUTI**
              </div>
              <div className="border border-slate-900 p-1.5">
                {/* 4-Column Decision Grid */}
                <div className="grid grid-cols-4 gap-1 text-center border-b border-slate-300 pb-0.5 mb-1 font-bold text-[11px]">
                  <div className="border border-slate-400 py-0.5 bg-slate-50 flex items-center justify-center gap-1">
                    <span>DISETUJUI</span>
                    <span className="inline-block w-4 h-4 border border-slate-600 rounded-xs bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[11px]">
                      {(kadilmiltiApproval?.keputusan === 'SETUJU' || (!kadilmiltiApproval?.keputusan && activePermohonan.status === 'DISETUJUI')) ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-0.5 bg-slate-50 flex items-center justify-center gap-1">
                    <span>PERUBAHAN</span>
                    <span className="inline-block w-4 h-4 border border-slate-600 rounded-xs bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[11px]">
                      {(kadilmiltiApproval?.keputusan === 'SETUJU_PERUBAHAN' || (!kadilmiltiApproval?.keputusan && activePermohonan.status === 'DISETUJUI_DENGAN_PERUBAHAN')) ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-0.5 bg-slate-50 flex items-center justify-center gap-1">
                    <span>DITANGGUHKAN</span>
                    <span className="inline-block w-4 h-4 border border-slate-600 rounded-xs bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[11px]">
                      {(kadilmiltiApproval?.keputusan === 'TANGGUHKAN' || (!kadilmiltiApproval?.keputusan && activePermohonan.status === 'DITANGGUHKAN' && alApproval?.keputusan === 'SETUJU')) ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-0.5 bg-slate-50 flex items-center justify-center gap-1">
                    <span>TIDAK DISETUJUI</span>
                    <span className="inline-block w-4 h-4 border border-slate-600 rounded-xs bg-white text-rose-700 font-black leading-none flex items-center justify-center text-[11px]">
                      {(kadilmiltiApproval?.keputusan === 'TOLAK' || (!kadilmiltiApproval?.keputusan && activePermohonan.status === 'DITOLAK' && alApproval?.keputusan === 'SETUJU')) ? '✓' : ''}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-12 text-[10.5px] leading-tight gap-2">
                  <div className="col-span-6 space-y-0.5">
                    {/* Catatan Pejabat Yang Berwenang (Kadilmilti) */}
                    <div className="border border-slate-300 bg-slate-50/80 p-1 rounded mb-0.5">
                      <p className="font-bold text-slate-900 underline mb-0.5">Catatan Kadilmilti :</p>
                      <p className="italic text-slate-800 font-medium text-[11px]">
                        "{kadilmiltiApproval?.catatan || (isKadilmiltiDecided ? 'Disetujui untuk dilaksanakan sebagaimana mestinya.' : 'Menunggu keputusan final Kepala Pengadilan Militer Tinggi.')}"
                      </p>
                    </div>

                    <div className="italic text-slate-700 text-[9px] space-y-0.5">
                      <p className="font-bold not-italic">* Coret yang tidak perlu | ** Centang (√) | *** Diisi Kepegawaian</p>
                    </div>

                    <div className="not-italic font-bold text-slate-900 mt-0.5 text-[10px]">
                      <p>Tembusan : 1. Dirjen Badilmiltun MA RI | 2. Kadilmiltama | 3. Ybs</p>
                    </div>
                  </div>

                  {/* Tanda Tangan Elektronik Kadilmilti */}
                  <div className="col-span-6 text-center flex flex-col items-center justify-between relative min-h-[75px]">
                    <p className="font-bold text-[11.5px] text-slate-900">
                      {kadilmiltiTitle}
                    </p>

                    <div className="w-full text-center relative my-0.5">
                      {isKadilmiltiDecided ? (
                        <>
                           {/* Cap Stempel Dinas Resmi Satker (Posisi Kiri TTD Kadilmilti) */}
                          {(instansiConfig.stempelUrl || kadilmiltiObj?.stempelDigitalUrl) && (
                            <img 
                              src={instansiConfig.stempelUrl || kadilmiltiObj?.stempelDigitalUrl} 
                              alt="Cap Stempel Dinas" 
                              className="absolute object-contain pointer-events-none mix-blend-multiply opacity-85 z-20" 
                              style={{
                                top: `${instansiConfig.stempelTop ?? -32}px`,
                                left: `${instansiConfig.stempelLeft ?? 4}px`,
                                height: `${instansiConfig.stempelScale ?? 80}px`,
                                width: `${instansiConfig.stempelScale ?? 80}px`
                              }}
                            />
                          )}

                          {/* Tanda Tangan Digital Kadilmilti */}
                          {kadilmiltiObj?.ttdDigitalUrl && (
                            <img 
                              src={kadilmiltiObj.ttdDigitalUrl} 
                              alt={`TTD ${kadilmiltiNama}`} 
                              className="absolute left-1/2 -translate-x-1/2 w-auto max-w-[200px] object-contain pointer-events-none mix-blend-multiply opacity-95 z-10" 
                              style={{
                                top: `${instansiConfig.kadilmiltiSigTop ?? -32}px`,
                                height: `${instansiConfig.kadilmiltiSigScale ?? 72}px`
                              }}
                            />
                          )}
                        </>
                      ) : (
                        <div className="my-0.5 border border-dashed border-slate-300 rounded px-2 py-0.5 text-center bg-slate-50/50 w-full max-w-[170px] mx-auto">
                          <span className="text-[9.5px] font-bold text-slate-400 italic uppercase block">
                            ( Belum Diputuskan Kadilmilti )
                          </span>
                        </div>
                      )}

                      <p className="font-bold underline text-[11.5px] text-slate-900 relative z-0">
                        {kadilmiltiNama}
                      </p>
                      <p className="font-mono text-[10.5px] font-bold text-slate-800 relative z-0">
                        {kadilmiltiPangkatNrp}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* ========================================================================= */}
        {/* PAGE 2: SURAT IZIN CUTI / BERITA ACARA PENANGGUHAN RESMI                  */}
        {/* ========================================================================= */}
        {(activeDocView === 'ALL' || activeDocView === 'SURAT_RESMI') && (
          <div className="print-page-2 relative overflow-hidden bg-white p-6 md:p-10 rounded-2xl border border-slate-300 shadow-xl max-w-4xl mx-auto print:p-0 print:border-none print:shadow-none print:m-0 print:max-w-none print:rounded-none">

            {/* Kop Surat Resmi Dilmilti V Makassar */}
            <div className="flex items-center gap-4 border-b-2 border-double border-slate-900 pb-2.5 mb-5">
              <div 
                className="flex-shrink-0 flex items-center justify-center p-0.5 text-center font-bold text-[11px] text-slate-900 overflow-hidden"
                style={{
                  width: `${instansiConfig?.logoSize ?? 80}px`,
                  height: `${instansiConfig?.logoSize ?? 80}px`,
                  transform: `translate(${instansiConfig?.logoLeft ?? 0}px, ${instansiConfig?.logoTop ?? 0}px)`
                }}
              >
                {instansiConfig?.logoUrl ? (
                  <img src={instansiConfig.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                ) : (
                  <div className="w-full h-full border border-slate-900 rounded-full flex items-center justify-center bg-slate-50 leading-tight text-[10px]">
                    {instansiConfig?.namaInstansi || 'PENGADILAN MILITER V'}
                  </div>
                )}
              </div>
              <div className="text-center flex-grow leading-tight">
                <h3 className="font-bold text-[14px] uppercase tracking-wider">{instansiConfig?.kementerian || 'MAHKAMAH AGUNG REPUBLIK INDONESIA'}</h3>
                <h3 className="font-bold text-[12px] uppercase tracking-wide">DIREKTORAT JENDERAL BADAN PERADILAN MILITER</h3>
                <h3 className="font-bold text-[12px] uppercase tracking-wide">DAN PERADILAN TATA USAHA NEGARA</h3>
                <h3 className="font-bold text-[12.5px] uppercase tracking-wider text-slate-900">PENGADILAN MILITER UTAMA</h3>
                <h2 className="font-black text-[15px] uppercase tracking-wider text-slate-900 mt-0.5">{instansiConfig?.namaInstansi || 'PENGADILAN MILITER TINGGI V MAKASSAR'}</h2>
                <p className="text-[11.5px] font-sans font-medium text-slate-700 mt-0.5">{instansiConfig?.alamat || 'Jalan Metro Tanjung Bunga Kompleks Mall Phinisi Point Makassar Sulawesi Selatan 90121'}</p>
                <p className="text-[11px] font-sans text-slate-700">Email : {instansiConfig?.email || 'dilmiti5makassar@gmail.com'}</p>
              </div>
            </div>

            {isSuspendedDoc && suspensionMeta ? (
              <>
                {/* Title Surat / Berita Acara Penangguhan */}
                <div className="text-center my-5 font-sans">
                  <h1 className="font-bold text-[16px] tracking-wide uppercase border-b border-slate-900 inline-block pb-0.5">
                    SURAT / BERITA ACARA PENANGGUHAN {cutiDetails.label.toUpperCase()}
                  </h1>
                  <p className="text-[13px] font-bold font-mono mt-0.5">
                    Nomor : {activePermohonan.nomorSurat}
                  </p>
                </div>

                {/* Body Berita Acara Penangguhan */}
                <div className="space-y-4 font-sans text-[13px] leading-relaxed">
                  <p>
                    1. Berdasarkan pertimbangan kepentingan dinas serta ketentuan Peraturan BKN Nomor 7 Tahun 2021 jo. Peraturan BKN Nomor 24 Tahun 2017, dengan ini ditetapkan <strong>PENANGGUHAN</strong> atas permohonan {cutiDetails.label.toLowerCase()} dari:
                  </p>

                  <table className="w-full text-[13px] ml-4">
                    <tbody>
                      <tr>
                        <td className="w-56 py-0.5 font-semibold">Nama</td>
                        <td className="w-4">:</td>
                        <td className="font-bold text-slate-900">{activePermohonan.namaPegawai}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 font-semibold">Pangkat / NRP / NIP</td>
                        <td>:</td>
                        <td className="font-mono">{activePermohonan.pangkatGolongan} / {activePermohonan.nipNrp}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 font-semibold">Jabatan</td>
                        <td>:</td>
                        <td>{activePermohonan.jabatan}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 font-semibold">Satuan Organisasi</td>
                        <td>:</td>
                        <td className="font-bold">{activePermohonan.unitBagian || 'Pengadilan Militer Tinggi V Makassar'}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 font-semibold">Jenis Cuti Ditangguhkan</td>
                        <td>:</td>
                        <td>{cutiDetails.label} ({numberToWords(activePermohonan.jumlahHari)} hari kerja)</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 font-semibold">Jadwal Semula</td>
                        <td>:</td>
                        <td>{formatIndonesianDate(activePermohonan.tanggalMulai)} s/d {formatIndonesianDate(activePermohonan.tanggalSelesai)}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 font-semibold">Tahun Hak Cuti</td>
                        <td>:</td>
                        <td className="font-bold">Tahun N ({suspensionMeta.tahunHakCuti}) / N-1 ({suspensionMeta.tahunN1 ?? suspensionMeta.tahunHakCuti - 1})</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 font-semibold">Status Hak Cuti</td>
                        <td>:</td>
                        <td className="font-bold text-emerald-800">UTUH / TIDAK TERPOTONG SEBAGAI CUTI TERPAKAI</td>
                      </tr>
                    </tbody>
                  </table>

                  <div className="border border-slate-900 rounded-lg p-3 bg-amber-50/40 space-y-1.5">
                    <p className="font-bold uppercase text-[11.5px] tracking-wide">2. Dasar & Catatan Penangguhan :</p>
                    <p className="italic text-slate-900">"{suspensionMeta.catatanPenangguhan}"</p>
                    {suspensionMeta.diusulkanOlehNama && (
                      <p className="text-[11.5px] text-slate-700">
                        Diusulkan oleh Atasan Langsung: <strong>{suspensionMeta.diusulkanOlehNama}</strong>
                      </p>
                    )}
                    {suspensionMeta.disahkanOlehNama && (
                      <p className="text-[11.5px] text-slate-700">
                        Disahkan oleh Pejabat Berwenang: <strong>{suspensionMeta.disahkanOlehNama}</strong>
                        {suspensionMeta.tanggalPengesahan ? ` (${suspensionMeta.tanggalPengesahan})` : ''}
                      </p>
                    )}
                  </div>

                  <p>
                    3. Sesuai ketentuan kepegawaian, hak {cutiDetails.label.toLowerCase()} Tahun <strong>{suspensionMeta.tahunHakCuti}</strong> sebanyak <strong>{numberToWords(activePermohonan.jumlahHari)} hari kerja</strong> tetap tersimpan utuh dan dapat diajukan kembali atau diakumulasikan sesuai regulasi yang berlaku setelah kepentingan dinas selesai.
                  </p>
                  <p>
                    4. Demikian Surat / Berita Acara Penangguhan Cuti ini dibuat untuk dapat digunakan sebagaimana mestinya.
                  </p>
                </div>

                {/* Signature & Tembusan Berita Acara Penangguhan */}
                <div className="mt-10 grid grid-cols-2 text-[13px] font-sans">
                  <div className="space-y-1 font-semibold">
                    <p className="font-bold text-slate-900">Tembusan :</p>
                    <p>1. Dirjen Badilmiltun MA RI</p>
                    <p>2. Kadilmiltama</p>
                    <p>3. Kasubbag Kepegawaian &amp; Ortala</p>
                    <p>4. Pegawai yang bersangkutan</p>
                  </div>

                  <div className="text-center relative min-h-[120px] flex flex-col justify-between items-center">
                    <div>
                      <p>Ditetapkan di Makassar</p>
                      <p>Pada tanggal {formatIndonesianDate(activePermohonan.keputusanKadilmilti?.tanggalAction || activePermohonan.tanggalPengajuan)}</p>
                      <p className="font-bold mt-0.5 text-[13px]">{kadilmiltiTitle}</p>
                    </div>

                    <div className="relative my-1 text-center w-full">
                      {(instansiConfig.stempelUrl || kadilmiltiObj?.stempelDigitalUrl) && (
                        <img
                          src={instansiConfig.stempelUrl || kadilmiltiObj?.stempelDigitalUrl}
                          alt="Cap Stempel Dinas"
                          className="absolute object-contain pointer-events-none mix-blend-multiply opacity-85 z-20"
                          style={{
                            top: `${instansiConfig.stempel2Top ?? -40}px`,
                            left: `${instansiConfig.stempel2Left ?? 8}px`,
                            height: `${instansiConfig.stempel2Scale ?? 104}px`,
                            width: `${instansiConfig.stempel2Scale ?? 104}px`
                          }}
                        />
                      )}
                      {kadilmiltiObj?.ttdDigitalUrl && (
                        <img
                          src={kadilmiltiObj.ttdDigitalUrl}
                          alt={`TTD ${kadilmiltiNama}`}
                          className="absolute left-1/2 -translate-x-1/2 w-auto max-w-[240px] object-contain pointer-events-none mix-blend-multiply opacity-95 z-10"
                          style={{
                            top: `${instansiConfig.kadilmiltiSig2Top ?? -40}px`,
                            height: `${instansiConfig.kadilmiltiSig2Scale ?? 96}px`
                          }}
                        />
                      )}
                      <p className="font-bold underline text-[12.5px] relative z-0">{kadilmiltiNama}</p>
                      <p className="font-mono text-[11px] font-bold text-slate-800 relative z-0">{kadilmiltiPangkatNrp}</p>
                    </div>
                  </div>
                </div>
              </>
            ) : (
            <>
            {/* Title Surat */}
            <div className="text-center my-5 font-sans">
              <h1 className="font-bold text-[16px] tracking-wide uppercase border-b border-slate-900 inline-block pb-0.5">
                {cutiDetails.title}
              </h1>
              <p className="text-[13px] font-bold font-mono mt-0.5">
                Nomor : {activePermohonan.nomorSurat}
              </p>
            </div>

            {/* Body Text */}
            <div className="space-y-4 font-sans text-[13.5px] leading-relaxed">
              <p>1. {cutiDetails.firstSentence}</p>

              <table className="w-full text-[13.5px] ml-4 space-y-1">
                <tbody>
                  <tr>
                    <td className="w-52 py-0.5 font-semibold">N a m a</td>
                    <td className="w-4">:</td>
                    <td className="font-bold text-slate-900">{activePermohonan.namaPegawai}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 font-semibold">Pangkat/NRP/NIP</td>
                    <td>:</td>
                    <td className="font-mono">{activePermohonan.pangkatGolongan} / {activePermohonan.nipNrp}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 font-semibold">Jabatan</td>
                    <td>:</td>
                    <td>{activePermohonan.jabatan}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 font-semibold">Satuan Organisasi</td>
                    <td>:</td>
                    <td className="font-bold">{activePermohonan.unitBagian || 'Pengadilan Militer Tinggi V Makassar'}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 font-semibold">Diberi cuti oleh</td>
                    <td>:</td>
                    <td>{kadilmiltiTitle}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 font-semibold">Tujuan</td>
                    <td>:</td>
                    <td>{activePermohonan.alamatSelamaCuti}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5 font-semibold">Keperluan</td>
                    <td>:</td>
                    <td className="italic">"{activePermohonan.alasanCuti}"</td>
                  </tr>
                  {cutiDetails.isTahunan && (
                    <>
                      <tr>
                        <td className="py-0.5 font-semibold">Sisa Cuti tahun {yearN1}</td>
                        <td>:</td>
                        <td className="font-semibold">{sisaN1Text}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 font-semibold">Sisa Cuti Tahun {yearN}</td>
                        <td>:</td>
                        <td className="font-bold">{sisaNText}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>

              <p className="mt-4 leading-relaxed">
                Selama <strong>{numberToWords(activePermohonan.jumlahHari)} hari kerja</strong> pada tanggal <strong>{formatIndonesianDate(activePermohonan.tanggalMulai)} ({formatDDMMYYYY(activePermohonan.tanggalMulai)})</strong> s/d <strong>{formatIndonesianDate(activePermohonan.tanggalSelesai)} ({formatDDMMYYYY(activePermohonan.tanggalSelesai)})</strong>, dengan ketentuan sebagai berikut:
              </p>

              <div className="ml-4 space-y-2 text-[13.5px]">
                <p>
                  a. Sebelum menjalani {cutiDetails.label.toLowerCase()} wajib menyerahkan pekerjaan kepada atasan langsungnya atau pejabat lain yang ditunjuk (Plh: <strong>{activePermohonan.plhNama || '—'}</strong>).
                </p>
                <p>
                  b. Setelah selesai menjalankan {cutiDetails.label.toLowerCase()} wajib melaporkan diri kepada atasan langsungnya dan bekerja kembali sebagaimana biasa.
                </p>
              </div>

              <p className="pt-2">
                2. Demikian surat ijin {cutiDetails.label.toLowerCase()} ini dibuat untuk dapat digunakan sebagaimana mestinya.
              </p>
            </div>

            {/* Signature & Tembusan */}
            <div className="mt-10 grid grid-cols-2 text-[13.5px] font-sans">
              <div className="space-y-1 font-semibold">
                <p className="font-bold text-slate-900">Tembusan :</p>
                <p>1. Dirjen Badilmiltun MA RI</p>
                <p>2. Kadilmiltama</p>
              </div>

              <div className="text-center relative min-h-[120px] flex flex-col justify-between items-center">
                <div>
                  <p>Dikeluarkan di Makassar</p>
                  <p>Pada tanggal {formatIndonesianDate(activePermohonan.keputusanKadilmilti?.tanggalAction || activePermohonan.tanggalPengajuan)}</p>
                  <p className="font-bold mt-0.5 text-[13.5px]">
                    {kadilmiltiTitle}
                  </p>
                </div>

                <div className="relative my-1 text-center w-full">
                  {isKadilmiltiApproved ? (
                    <>
                       {/* Cap Stempel Dinas Resmi Satker (Posisi Kiri TTD) */}
                      {(instansiConfig.stempelUrl || kadilmiltiObj?.stempelDigitalUrl) && (
                        <img 
                          src={instansiConfig.stempelUrl || kadilmiltiObj?.stempelDigitalUrl} 
                          alt="Cap Stempel Dinas" 
                          className="absolute object-contain pointer-events-none mix-blend-multiply opacity-85 z-20" 
                          style={{
                            top: `${instansiConfig.stempel2Top ?? -40}px`,
                            left: `${instansiConfig.stempel2Left ?? 8}px`,
                            height: `${instansiConfig.stempel2Scale ?? 104}px`,
                            width: `${instansiConfig.stempel2Scale ?? 104}px`
                          }}
                        />
                      )}

                      {/* Tanda Tangan Digital Kadilmilti */}
                      {kadilmiltiObj?.ttdDigitalUrl && (
                        <img 
                          src={kadilmiltiObj.ttdDigitalUrl} 
                          alt={`TTD ${kadilmiltiNama}`} 
                          className="absolute left-1/2 -translate-x-1/2 w-auto max-w-[240px] object-contain pointer-events-none mix-blend-multiply opacity-95 z-10" 
                          style={{
                            top: `${instansiConfig.kadilmiltiSig2Top ?? -40}px`,
                            height: `${instansiConfig.kadilmiltiSig2Scale ?? 96}px`
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <div className="my-1 border border-dashed border-slate-300 rounded-xl px-3 py-1 text-center bg-slate-50/50 max-w-[220px] mx-auto">
                      <span className="text-[10px] font-bold text-slate-400 italic uppercase block">
                        {kadilmiltiApproval?.keputusan === 'TANGGUHKAN'
                          ? '( Permohonan Ditangguhkan Kadilmilti )'
                          : kadilmiltiApproval?.keputusan === 'TOLAK'
                          ? '( Permohonan Ditolak Kadilmilti )'
                          : '( Belum Disetujui / Belum Ditandatangani )'}
                      </span>
                    </div>
                  )}

                  <p className="font-bold underline text-[12.5px] relative z-0">
                    {kadilmiltiNama}
                  </p>
                  <p className="font-mono text-[11px] font-bold text-slate-800 relative z-0">
                    {kadilmiltiPangkatNrp}
                  </p>
                </div>
              </div>
            </div>
            </>
            )}

          </div>
        )}

      </div>

      {/* Modal Konfirmasi Pembatalan Cuti (Sebelum Keputusan Final) */}
      {cancelModalItem && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200 print:hidden">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5 text-rose-600">
                <div className="w-9 h-9 rounded-xl bg-rose-100 flex items-center justify-center font-bold">
                  <Ban className="w-5 h-5 text-rose-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Batalkan Pengajuan Cuti</h3>
                  <p className="text-xs text-slate-500">Nomor: {cancelModalItem.nomorSurat}</p>
                </div>
              </div>
              <button
                onClick={() => setCancelModalItem(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                Ketentuan Pembatalan Cuti:
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-800">
                <li>Hanya dapat dilakukan sebelum keputusan final Kadilmilti.</li>
                <li>Alasan pembatalan wajib diisi dan tercatat pada audit trail.</li>
                <li><strong>Sisa kuota cuti Anda tetap utuh / tidak berkurang.</strong></li>
              </ul>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Alasan Pembatalan <span className="text-rose-600">*</span>
              </label>
              <textarea
                value={cancelReasonInput}
                onChange={(e) => {
                  setCancelReasonInput(e.target.value);
                  if (cancelError) setCancelError('');
                }}
                placeholder="Masukkan alasan Anda membatalkan pengajuan cuti ini..."
                rows={3}
                className="w-full text-xs p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-rose-500 focus:outline-none"
              />
              {cancelError && <p className="text-[11px] text-rose-600 font-semibold">{cancelError}</p>}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCancelModalItem(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!cancelReasonInput.trim()) {
                    setCancelError('Alasan pembatalan wajib diisi.');
                    return;
                  }
                  const res = cancelPermohonan(cancelModalItem.id, cancelReasonInput);
                  setActionFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                  if (res.success) {
                    setCancelModalItem(null);
                    setCancelReasonInput('');
                  } else {
                    setCancelError(res.message);
                  }
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                Ya, Batalkan Cuti Ini
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ajukan Pembatalan / Penangguhan (Setelah Disetujui) */}
      {requestCancelModalItem && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200 print:hidden">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5 text-amber-700">
                <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center font-bold">
                  <RotateCcw className="w-5 h-5 text-amber-700" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Ajukan Pembatalan / Penangguhan</h3>
                  <p className="text-xs text-slate-500">Nomor: {requestCancelModalItem.nomorSurat}</p>
                </div>
              </div>
              <button
                onClick={() => setRequestCancelModalItem(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-[11px] text-blue-900 leading-relaxed">
              Karena izin cuti sudah disetujui, usulan ini akan masuk ke alur persetujuan berjenjang (<strong>HR → Atasan Langsung → Kadilmilti</strong>). Hak cuti dikembalikan secara atomik setelah disahkan.
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Jenis Pengajuan</label>
              <select
                value={requestCancelJenis}
                onChange={(e) => setRequestCancelJenis(e.target.value as JenisAksiPembatalan)}
                className="w-full text-xs p-2.5 border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
              >
                <option value="PEMBATALAN">Pembatalan Cuti</option>
                <option value="PENANGGUHAN">Penangguhan Cuti (Hak Cuti Tetap Utuh)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Alasan Pengajuan <span className="text-rose-600">*</span>
              </label>
              <textarea
                value={requestCancelReason}
                onChange={(e) => {
                  setRequestCancelReason(e.target.value);
                  if (requestCancelError) setRequestCancelError('');
                }}
                placeholder="Jelaskan alasan pembatalan atau penangguhan cuti..."
                rows={3}
                className="w-full text-xs p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
              {requestCancelError && <p className="text-[11px] text-rose-600 font-semibold">{requestCancelError}</p>}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setRequestCancelModalItem(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!requestCancelReason.trim()) {
                    setRequestCancelError('Alasan pengajuan wajib diisi.');
                    return;
                  }
                  const res = requestCancellationOrSuspension(requestCancelModalItem.id, requestCancelJenis, requestCancelReason);
                  setActionFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                  if (res.success) {
                    setRequestCancelModalItem(null);
                    setRequestCancelReason('');
                  } else {
                    setRequestCancelError(res.message);
                  }
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Kirim Usulan
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
