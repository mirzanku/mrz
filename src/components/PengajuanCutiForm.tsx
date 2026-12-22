import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { JenisAksiPembatalan, JenisCuti, PermohonanCuti } from '../types';
import { generateNomorSurat } from '../utils/numbering';
import { formatDDMMYYYY, formatIndonesianDate } from '../utils/dateUtils';
import { isValidWhatsAppNumber, normalizeWhatsAppNumber } from '../utils/phoneUtils';
import {
  isPendingStatus,
  isAwaitingKadilmilti,
  isAtasanProposedSuspension,
  isOfficiallySuspended,
  hasActiveCancellationRequest,
  canApplicantCancelDirectly,
  canApplicantRequestCancellation,
  getSuspensionMetadata
} from '../utils/approvalUtils';
import {
  buildCancellationSummary,
  isInactivePermohonan
} from '../utils/cancellationStateMachine';
import {
  computeAnnualLeaveBalance,
  previewFifoSplit,
  formatFifoDeductionText
} from '../utils/leaveBalanceUtils';
import { 
  FilePlus, 
  Calendar, 
  Send, 
  ShieldAlert, 
  CheckCircle2, 
  User, 
  MapPin, 
  AlertTriangle, 
  UserCheck, 
  Hash, 
  ListFilter, 
  Ban, 
  Printer, 
  X,
  Info,
  Clock,
  Plane,
  Stethoscope,
  HeartPulse,
  Loader2,
  AlertCircle
} from 'lucide-react';

interface FormProps {
  setActiveTab: (tab: string) => void;
  setSelectedPermohonanId?: (id: string) => void;
}

export const PengajuanCutiForm: React.FC<FormProps> = ({ setActiveTab, setSelectedPermohonanId }) => {
  const { currentUser, pegawaiList, permohonanList, submitPermohonan, updatePegawai, cancelPermohonan, requestCancellationOrSuspension, numberingConfig } = useApp();

  const nextNumberPreview = generateNomorSurat(numberingConfig, numberingConfig.counterTerakhir + 1);

  // Navigation mode: 'FORM' or 'MY_LIST'
  const [viewMode, setViewMode] = useState<'FORM' | 'MY_LIST'>('FORM');

  // Form states
  const [jenisCuti, setJenisCuti] = useState<JenisCuti>('CUTI_TAHUNAN');
  const [lokasiCuti, setLokasiCuti] = useState<'DALAM_NEGERI' | 'LUAR_NEGERI'>('DALAM_NEGERI');
  const [kategoriCutiSakit, setKategoriCutiSakit] = useState<'SAKIT_1_HARI' | 'SAKIT_LEBIH_1_HARI' | 'KEGUGURAN' | 'KECELAKAAN_TUGAS'>('SAKIT_1_HARI');
  const [suratDokterNomor, setSuratDokterNomor] = useState('');
  const [suratDokterPenerbit, setSuratDokterPenerbit] = useState('');
  const [izinSementaraLuarNegeri, setIzinSementaraLuarNegeri] = useState(false);
  const [alasanCuti, setAlasanCuti] = useState('');
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalSelesai, setTanggalSelesai] = useState('');
  const [alamatSelamaCuti, setAlamatSelamaCuti] = useState('');
  const [noHpSelamaCuti, setNoHpSelamaCuti] = useState(currentUser.noHp || '');
  const [saveAsPrimaryPhone, setSaveAsPrimaryPhone] = useState(false);
  const [plhPegawaiId, setPlhPegawaiId] = useState<string>('');

  // Auto-fill WhatsApp phone number from current user master profile
  useEffect(() => {
    setNoHpSelamaCuti(currentUser.noHp || '');
    setSaveAsPrimaryPhone(false);
  }, [currentUser.id, currentUser.noHp]);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedBackendInfo, setSavedBackendInfo] = useState<string | null>(null);
  const [savedNomorSurat, setSavedNomorSurat] = useState<string | null>(null);

  // Cancellation Modal State
  const [cancelModalItem, setCancelModalItem] = useState<PermohonanCuti | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [cancelError, setCancelError] = useState('');

  // Post-approval Cancellation/Suspension Request Modal State
  const [reqCancelItem, setReqCancelItem] = useState<PermohonanCuti | null>(null);
  const [reqCancelJenis, setReqCancelJenis] = useState<JenisAksiPembatalan>('PEMBATALAN');
  const [reqCancelReason, setReqCancelReason] = useState('');
  const [reqCancelError, setReqCancelError] = useState('');

  // My Leave Requests list
  const myLeaves = permohonanList.filter(p => p.pegawaiId === currentUser.id);

  // Calculate working days between two dates (excluding Saturdays & Sundays)
  const calculateDays = () => {
    if (!tanggalMulai || !tanggalSelesai) return 0;
    const start = new Date(tanggalMulai);
    const end = new Date(tanggalSelesai);
    if (end < start) return 0;

    let count = 0;
    const cur = new Date(start);
    while (cur <= end) {
      const day = cur.getDay();
      if (day !== 0 && day !== 6) { // Not Sunday (0) or Saturday (6)
        count++;
      }
      cur.setDate(cur.getDate() + 1);
    }
    return count;
  };

  const jumlahHari = calculateDays();

  // Pending annual leave days in approval pipeline (menunggu verifikasi HR / pertimbangan atasan / kadilmilti)
  const pendingAnnualLeaveDays = permohonanList
    .filter(p => p.pegawaiId === currentUser.id && 
                 p.jenisCuti === 'CUTI_TAHUNAN' && 
                 isPendingStatus(p))
    .reduce((sum, p) => sum + (p.jumlahHari || 0), 0);

  // Conditional N-1 carry-over / SK Penangguhan + FIFO bucket balance
  const myBalance = computeAnnualLeaveBalance(currentUser.kuotaCuti);
  const validTahunLalu = myBalance.diakuiN1;
  const totalHakCuti = myBalance.totalHak;
  const sisaQuota = Math.max(0, myBalance.sisaTotal - pendingAnnualLeaveDays);
  const isOverQuota = jenisCuti === 'CUTI_TAHUNAN' && jumlahHari > sisaQuota;
  const overlappingActiveLeave = (tanggalMulai && tanggalSelesai && tanggalSelesai >= tanggalMulai)
    ? permohonanList.find(p =>
        p.pegawaiId === currentUser.id &&
        !isInactivePermohonan(p) &&
        p.status !== 'DITOLAK' &&
        p.tanggalMulai <= tanggalSelesai &&
        p.tanggalSelesai >= tanggalMulai
      )
    : undefined;
  const fifoPreview = jenisCuti === 'CUTI_TAHUNAN' && jumlahHari > 0
    ? previewFifoSplit(currentUser.kuotaCuti, jumlahHari)
    : null;

  // Identify supervisor
  const atasanLangsung = pegawaiList.find(p => p.id === currentUser.atasanLangsungId);
  const kadilmilti = pegawaiList.find(p => p.role === 'KADILMILTI');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);

    if (!alasanCuti.trim() || !tanggalMulai || !tanggalSelesai || !alamatSelamaCuti.trim()) {
      setSubmitError('Mohon lengkapi seluruh isian formulir permohonan yang wajib diisi.');
      return;
    }

    if (jumlahHari <= 0) {
      setSubmitError('Tanggal selesai harus sama dengan atau setelah tanggal mulai pada hari kerja.');
      return;
    }

    if (overlappingActiveLeave) {
      setSubmitError(`Rentang tanggal cuti bertumpuk dengan pengajuan aktif ${overlappingActiveLeave.nomorSurat || overlappingActiveLeave.id} (${formatDDMMYYYY(overlappingActiveLeave.tanggalMulai)} s/d ${formatDDMMYYYY(overlappingActiveLeave.tanggalSelesai)}).`);
      return;
    }

    if (isOverQuota) {
      if (pendingAnnualLeaveDays > 0) {
        setSubmitError(`Jumlah hari cuti yang diajukan (${jumlahHari} hari) melebihi sisa kuota cuti tahunan efektif Anda (${sisaQuota} hari) karena terdapat ${pendingAnnualLeaveDays} hari cuti tahunan yang sedang menunggu verifikasi/persetujuan.`);
      } else {
        setSubmitError(`Jumlah hari cuti yang diajukan (${jumlahHari} hari) melebihi sisa kuota cuti tahunan Anda (${sisaQuota} hari).`);
      }
      return;
    }

    const rawPhone = noHpSelamaCuti.trim();
    if (!rawPhone || !isValidWhatsAppNumber(rawPhone)) {
      setSubmitError('Nomor HP / WhatsApp aktif selama cuti tidak valid. Gunakan format Indonesia (contoh: 081234567890 atau 6281234567890).');
      return;
    }
    const normalizedPhone = normalizeWhatsAppNumber(rawPhone);

    const selectedPlh = pegawaiList.find(p => p.id === plhPegawaiId);

    setIsSubmitting(true);
    try {
      const result = await submitPermohonan({
        pegawaiId: currentUser.id,
        namaPegawai: currentUser.nama,
        nipNrp: currentUser.nipNrp,
        pangkatGolongan: currentUser.pangkatGolongan,
        jabatan: currentUser.jabatan,
        unitBagian: currentUser.unitBagian,
        jenisCuti,
        alasanCuti: alasanCuti.trim(),
        tanggalMulai,
        tanggalSelesai,
        jumlahHari,
        alamatSelamaCuti: alamatSelamaCuti.trim(),
        noHpSelamaCuti: normalizedPhone,
        lokasiCuti,
        kategoriCutiSakit: jenisCuti === 'CUTI_SAKIT' ? kategoriCutiSakit : undefined,
        suratDokterNomor: jenisCuti === 'CUTI_SAKIT' ? suratDokterNomor : undefined,
        suratDokterPenerbit: jenisCuti === 'CUTI_SAKIT' ? suratDokterPenerbit : undefined,
        izinSementaraLuarNegeri: lokasiCuti === 'LUAR_NEGERI' ? izinSementaraLuarNegeri : undefined,
        plhPegawaiId: selectedPlh?.id,
        plhNama: selectedPlh?.nama,
        plhNipNrp: selectedPlh?.nipNrp,
        plhJabatan: selectedPlh?.jabatan
      });

      if (!result.success) {
        setSubmitError(result.message || 'Gagal menyimpan permohonan ke server. Silakan periksa koneksi internet dan coba lagi.');
        return;
      }

      // Only overwrite master pegawai.noHp if user explicitly checked the checkbox
      if (saveAsPrimaryPhone && normalizedPhone !== normalizeWhatsAppNumber(currentUser.noHp || '')) {
        updatePegawai(currentUser.id, { noHp: normalizedPhone });
      }

      setSavedBackendInfo(
        result.backend === 'MYSQL+SERVER_STORE'
          ? 'Database MySQL & Server Persisten'
          : result.backend === 'DIRECT_PHP'
          ? 'Database Server PHP/MySQL'
          : 'Penyimpanan Persisten Server'
      );
      setSavedNomorSurat(result.permohonan?.nomorSurat || nextNumberPreview);
      setSubmittedSuccess(true);
    } catch (err: any) {
      setSubmitError('Terjadi kesalahan saat mengirim permohonan ke server: ' + (err?.message || 'Koneksi terputus.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmCancel = () => {
    if (!cancelModalItem) return;
    if (!cancelReasonInput.trim()) {
      setCancelError('Alasan pembatalan wajib diisi.');
      return;
    }
    const res = cancelPermohonan(cancelModalItem.id, cancelReasonInput);
    if (res.success) {
      setCancelModalItem(null);
      setCancelReasonInput('');
      setCancelError('');
    } else {
      setCancelError(res.message);
    }
  };

  const getStatusBadge = (item: PermohonanCuti) => {
    if (isInactivePermohonan(item)) {
      const summary = buildCancellationSummary(item);
      return (
        <div className="inline-flex flex-col items-start">
          <span className="px-2.5 py-1 bg-slate-200 text-slate-700 text-xs font-bold rounded-full border border-slate-300">
            {summary?.badgeText || 'CANCELLED'} ({item.status === 'DIBATALKAN' ? 'Dibatalkan' : item.status})
          </span>
          <span className="text-[10px] text-emerald-700 font-semibold mt-0.5">✓ Kuota Cuti Utuh</span>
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
        return <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full border border-emerald-300">Disetujui Kadilmilti</span>;
      case 'DISETUJUI_DENGAN_PERUBAHAN':
        return <span className="px-2.5 py-1 bg-teal-100 text-teal-800 text-xs font-bold rounded-full border border-teal-300">Disetujui Dg Perubahan</span>;
      case 'MENUNGGU_VERIFIKASI_HR':
        return <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full border border-amber-300">Tahap 1: Verifikasi HR</span>;
      case 'MENUNGGU_ATASAN_LANGSUNG':
        return <span className="px-2.5 py-1 bg-sky-100 text-sky-800 text-xs font-bold rounded-full border border-sky-300">Tahap 2: Pertimbangan Atasan</span>;
      case 'DITANGGUHKAN':
        return (
          <div className="inline-flex flex-col items-start gap-0.5">
            <span className="px-2.5 py-1 bg-orange-100 text-orange-900 text-xs font-bold rounded-full border border-orange-300">
              {item.keputusanKadilmilti ? 'Ditangguhkan Kadilmilti' : 'Ditangguhkan'}
            </span>
            {item.keputusanKadilmilti && (
              <span className="text-[10px] text-orange-700 font-semibold">✓ Selesai Diputuskan & TTD</span>
            )}
          </div>
        );
      default:
        return (
          <div className="inline-flex flex-col items-start">
            <span className="px-2.5 py-1 bg-rose-100 text-rose-800 text-xs font-bold rounded-full border border-rose-300">Ditolak</span>
            <span className="text-[10px] text-emerald-700 font-semibold mt-0.5">✓ Kuota Cuti Utuh</span>
          </div>
        );
    }
  };

  if (submittedSuccess) {
    return (
      <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm max-w-2xl mx-auto text-center space-y-4 my-8">
        <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Permohonan Cuti Tersimpan di Server!</h2>
        {savedNomorSurat && (
          <div className="inline-flex items-center gap-1.5 bg-slate-100 text-slate-800 font-mono text-xs font-bold px-3 py-1 rounded-lg border border-slate-200">
            <Hash className="w-3.5 h-3.5 text-[#023e8a]" />
            <span>{savedNomorSurat}</span>
          </div>
        )}
        <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
          Formulir permohonan cuti Anda telah berhasil disimpan ke <strong>{savedBackendInfo || 'server'}</strong> sehingga langsung tersinkron saat dibuka dari perangkat lain (HP/PC) dan diteruskan ke Petugas Kepegawaian (HR Satker).
        </p>
        <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={() => {
              setSubmittedSuccess(false);
              setSubmitError(null);
              setSavedBackendInfo(null);
              setSavedNomorSurat(null);
              setAlasanCuti('');
              setTanggalMulai('');
              setTanggalSelesai('');
              setViewMode('FORM');
            }}
            className="w-full sm:w-auto px-4 py-2.5 border border-slate-300 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            + Buat Pengajuan Lain
          </button>
          <button
            onClick={() => {
              setSubmittedSuccess(false);
              setSubmitError(null);
              setViewMode('MY_LIST');
            }}
            className="w-full sm:w-auto px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs cursor-pointer"
          >
            Lihat Daftar Pengajuan Saya ({myLeaves.length})
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      
      {/* Top Banner & Mode Toggle */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FilePlus className="w-6 h-6 text-[#023e8a]" />
            Pengajuan & Riwayat Cuti Pegawai
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Pengadilan Militer Tinggi V • Berpedoman pada Peraturan BKN No. 7 Tahun 2021 jo. Peraturan BKN No. 24 Tahun 2017
          </p>
          {viewMode === 'FORM' && (
            <div className="mt-2 inline-flex items-center gap-1.5 bg-[#023e8a] text-white font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg border border-[#012f6c] shadow-xs">
              <Hash className="w-3.5 h-3.5 text-amber-300" />
              <span>No. Surat Estimasi: {nextNumberPreview}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-end">
          <div className="text-right bg-amber-50 px-3 py-2 rounded-xl border border-amber-200 shrink-0">
            <span className="text-[10px] text-amber-800 uppercase font-semibold block">Sisa Cuti Tahunan</span>
            <span className="text-base font-black text-amber-900">{sisaQuota} Hari Kerja</span>
            <span className="text-[9px] text-amber-700 font-semibold block">{myBalance.sumberN1ShortLabel}</span>
          </div>

          <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 border border-slate-200">
            <button
              onClick={() => setViewMode('FORM')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === 'FORM'
                  ? 'bg-[#023e8a] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FilePlus className="w-3.5 h-3.5" />
              Formulir Baru
            </button>
            <button
              onClick={() => setViewMode('MY_LIST')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === 'MY_LIST'
                  ? 'bg-[#023e8a] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              Daftar Cuti Saya ({myLeaves.length})
            </button>
          </div>
        </div>
      </div>

      {/* Info Banner: Sisa Cuti Rules */}
      <div className="bg-[#023e8a]/10 border border-[#023e8a]/30 p-3.5 rounded-xl flex items-start sm:items-center gap-3 text-xs text-[#023e8a]">
        <Info className="w-5 h-5 text-[#023e8a] shrink-0 mt-0.5 sm:mt-0" />
        <div className="space-y-1">
          <div>
            <span className="font-bold">Ketentuan Kuota Cuti (FIFO N-1 → N):</span> Hak Tahun Berjalan (N: {myBalance.hakN} hr) + Hak Tahun Lalu (N-1: {validTahunLalu} hr dari sisa riil {myBalance.rawSisaN1} hr) = <span className="font-semibold text-slate-900">{totalHakCuti} hari kerja</span>.
            <span className={`ml-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              myBalance.hasActiveSk
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-700 border-slate-300'
            }`}>
              {myBalance.sumberN1Label}
            </span>
          </div>
          {myBalance.isClampedByRealBalance && (
            <div className="text-[11px] text-amber-800">
              * Jumlah hari pada SK Penangguhan ({myBalance.skHariDiminta} hr) dibatasi ke sisa riil N-1 ({myBalance.rawSisaN1} hr).
            </div>
          )}
          <div className="text-[11px] text-slate-700 flex flex-wrap gap-x-3 gap-y-0.5">
            <span>Sisa N-1: <strong className="text-slate-900">{myBalance.sisaN1} hr</strong></span>
            <span>Sisa N: <strong className="text-slate-900">{myBalance.sisaN} hr</strong></span>
            <span>Terpakai: <strong className="text-slate-900">{myBalance.terpakaiTotal} hr</strong> (N-1: {myBalance.terpakaiN1}, N: {myBalance.terpakaiN})</span>
            {pendingAnnualLeaveDays > 0 && (
              <span className="text-amber-800 font-semibold bg-amber-100/80 px-2 py-0.2 rounded border border-amber-300">
                Sedang Diproses: {pendingAnnualLeaveDays} hari
              </span>
            )}
            <span>Sisa Efektif: <strong className="text-[#023e8a] font-bold text-xs">{sisaQuota} hari</strong></span>
            <span className="text-emerald-700">✓ Jika dibatalkan/dicabut, kuota kembali ke bucket asal.</span>
          </div>
        </div>
      </div>

      {/* VIEW MODE 1: FORMULIR PENGAJUAN CUTI */}
      {viewMode === 'FORM' && (
        <form onSubmit={handleSubmit} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          
          {/* Step 1: Identitas Pemohon (Readonly) */}
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <h3 className="font-bold text-xs text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <User className="w-4 h-4 text-amber-600" />
              I. Data Diri Pemohon Cuti
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block">Nama Lengkap</span>
                <strong className="text-slate-900">{currentUser.nama}</strong>
              </div>
              <div>
                <span className="text-slate-400 block">NIP / NRP</span>
                <strong className="text-slate-900 font-mono">{currentUser.nipNrp}</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Pangkat / Golongan</span>
                <strong className="text-slate-900">{currentUser.pangkatGolongan} ({currentUser.kategori})</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Jabatan</span>
                <strong className="text-slate-900">{currentUser.jabatan}</strong>
              </div>
              <div className="md:col-span-2">
                <span className="text-slate-400 block">Unit Kerja</span>
                <strong className="text-slate-900">{currentUser.unitBagian}</strong>
              </div>
            </div>
          </div>

          {/* Step 2: Detail Cuti */}
          <div className="space-y-4">
            <h3 className="font-bold text-xs text-slate-700 uppercase tracking-wider flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#023e8a]" />
                II. Jenis & Rencana Pelaksanaan Cuti
              </span>
              <span className="text-[10px] bg-[#023e8a]/10 text-[#023e8a] font-bold px-2 py-0.5 rounded border border-[#023e8a]/20">
                Pedoman Peraturan BKN No. 7/2021
              </span>
            </h3>

            {/* Lokasi Pelaksanaan Cuti (Angka IV BKN No. 7/2021) */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Plane className="w-3.5 h-3.5 text-[#023e8a]" />
                Lokasi Pelaksanaan Cuti (Ketentuan Angka IV Regulasi BKN 7/2021):
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className={`p-2.5 rounded-xl border flex items-center gap-2.5 cursor-pointer transition ${
                  lokasiCuti === 'DALAM_NEGERI'
                    ? 'bg-white border-[#023e8a] text-[#023e8a] font-bold shadow-xs'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}>
                  <input
                    type="radio"
                    name="lokasiCuti"
                    checked={lokasiCuti === 'DALAM_NEGERI'}
                    onChange={() => setLokasiCuti('DALAM_NEGERI')}
                    className="accent-[#023e8a]"
                  />
                  <span>🇮🇩 Di Dalam Wilayah Republik Indonesia</span>
                </label>

                <label className={`p-2.5 rounded-xl border flex items-center gap-2.5 cursor-pointer transition ${
                  lokasiCuti === 'LUAR_NEGERI'
                    ? 'bg-amber-50 border-amber-500 text-amber-950 font-bold shadow-xs'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}>
                  <input
                    type="radio"
                    name="lokasiCuti"
                    checked={lokasiCuti === 'LUAR_NEGERI'}
                    onChange={() => setLokasiCuti('LUAR_NEGERI')}
                    className="accent-amber-600"
                  />
                  <span>✈️ Di Luar Negeri (Wajib Keputusan PPK)</span>
                </label>
              </div>

              {lokasiCuti === 'LUAR_NEGERI' && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block font-bold">Ketentuan Angka IV Peraturan BKN No. 7 Tahun 2021:</strong>
                      Cuti yang dijalankan di luar negeri hanya dapat diberikan oleh <strong>Pejabat Pembina Kepegawaian (PPK)</strong> atau pejabat lain yang dikuasakan.
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-amber-950 pt-1 border-t border-amber-200">
                    <input
                      type="checkbox"
                      checked={izinSementaraLuarNegeri}
                      onChange={e => setIzinSementaraLuarNegeri(e.target.checked)}
                      className="accent-amber-600 rounded"
                    />
                    <span>Dalam keadaan mendesak: memohon izin sementara tertulis dari Kepala Pengadilan Militer Tinggi (Angka IV.4).</span>
                  </label>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Jenis Cuti Yang Diajukan *</label>
                <select
                  value={jenisCuti}
                  onChange={e => setJenisCuti(e.target.value as JenisCuti)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                >
                  <option value="CUTI_TAHUNAN">1. Cuti Tahunan</option>
                  <option value="CUTI_BESAR">2. Cuti Besar</option>
                  <option value="CUTI_SAKIT">3. Cuti Sakit (Peraturan BKN No. 7/2021)</option>
                  <option value="CUTI_MELAHIRKAN">4. Cuti Melahirkan</option>
                  <option value="CUTI_ALASAN_PENTING">5. Cuti Karena Alasan Penting</option>
                  <option value="CUTI_DILUAR_TANGGUNGAN_NEGARA">6. Cuti Di Luar Tanggungan Negara</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Alasan Mengambil Cuti *</label>
                <textarea
                  required
                  rows={2}
                  placeholder="Jelaskan alasan permohonan cuti secara rinci..."
                  value={alasanCuti}
                  onChange={e => setAlasanCuti(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal Mulai Cuti *</label>
                <input
                  type="date"
                  required
                  value={tanggalMulai}
                  onChange={e => setTanggalMulai(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal Selesai Cuti *</label>
                <input
                  type="date"
                  required
                  value={tanggalSelesai}
                  onChange={e => setTanggalSelesai(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                />
              </div>
            </div>

            {/* Khusus Cuti Sakit Berdasarkan Regulasi BKN No. 7 Tahun 2021 */}
            {jenisCuti === 'CUTI_SAKIT' && (
              <div className="p-4 bg-sky-50 border border-sky-200 rounded-xl space-y-3 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#023e8a]">
                  <Stethoscope className="w-4 h-4 text-[#023e8a]" />
                  <span>Ketentuan Cuti Sakit Sesuai Angka III.C Peraturan BKN No. 7 Tahun 2021</span>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Kategori / Kondisi Medis Cuti Sakit:
                  </label>
                  <select
                    value={kategoriCutiSakit}
                    onChange={e => setKategoriCutiSakit(e.target.value as any)}
                    className="w-full px-3 py-2 bg-white border border-sky-300 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-[#023e8a]"
                  >
                    <option value="SAKIT_1_HARI">Sakit 1 Hari (Cukup diajukan tertulis ke Atasan Langsung)</option>
                    <option value="SAKIT_LEBIH_1_HARI">Sakit Lebih Dari 1 Hari (Wewenang PPK, max 1 tahun + tim penguji kes)</option>
                    <option value="KEGUGURAN">Gugur Kandungan (Paling lama 1 ½ bulan - Angka III.C.9)</option>
                    <option value="KECELAKAAN_TUGAS">Kecelakaan dalam tugas kedinasan (Sampai sembuh penuh - Angka III.C.13)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      No. Surat Keterangan Dokter Berizin Praktik:
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: SKD/102/X/2026"
                      value={suratDokterNomor}
                      onChange={e => setSuratDokterNomor(e.target.value)}
                      className="w-full px-3 py-1.5 bg-white border border-sky-300 rounded-lg text-xs focus:ring-2 focus:ring-[#023e8a]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nama Dokter / RS / Klinik Penerbit:
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: dr. Sulaiman, Sp.PD (RS TK II Pelamonia)"
                      value={suratDokterPenerbit}
                      onChange={e => setSuratDokterPenerbit(e.target.value)}
                      className="w-full px-3 py-1.5 bg-white border border-sky-300 rounded-lg text-xs focus:ring-2 focus:ring-[#023e8a]"
                    />
                  </div>
                </div>

                <div className="p-2.5 bg-white/80 rounded-lg border border-sky-200 text-[11px] text-sky-900 flex items-start gap-2">
                  <HeartPulse className="w-4 h-4 text-[#023e8a] shrink-0 mt-0.5" />
                  <span>
                    <strong>Penghasilan PNS Terjamin (Angka III.C.14-15):</strong> Selama menjalani cuti sakit, PNS tetap berhak menerima gaji pokok, tunjangan keluarga, tunjangan pangan, dan tunjangan jabatan.
                  </span>
                </div>
              </div>
            )}


            {/* Day count calculation callout */}
            {tanggalMulai && tanggalSelesai && (
              <div className={`p-4 rounded-xl border flex items-center justify-between text-xs ${
                isOverQuota || overlappingActiveLeave ? 'bg-rose-50 border-rose-300 text-rose-900' : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}>
                <div className="flex items-start sm:items-center gap-2.5 font-semibold">
                  {isOverQuota || overlappingActiveLeave ? <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5 sm:mt-0" /> : <Calendar className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />}
                  <div>
                    <div>
                      <span className="font-bold">Lama Cuti: {jumlahHari} Hari Kerja</span> (tidak menghitung Sabtu & Minggu)
                    </div>
                    {overlappingActiveLeave ? (
                      <div className="text-rose-700 font-normal mt-1">
                        <strong className="font-semibold text-rose-900">Jadwal Bertumpuk:</strong> Terdapat pengajuan aktif <strong>{overlappingActiveLeave.nomorSurat || overlappingActiveLeave.id}</strong> pada {formatDDMMYYYY(overlappingActiveLeave.tanggalMulai)} s/d {formatDDMMYYYY(overlappingActiveLeave.tanggalSelesai)}.
                      </div>
                    ) : isOverQuota ? (
                      <div className="text-rose-700 font-normal mt-1">
                        <strong className="font-semibold text-rose-900">Peringatan:</strong> Jumlah hari cuti yang diajukan ({jumlahHari} hari) melebihi sisa kuota efektif Anda ({sisaQuota} hari)!
                        {pendingAnnualLeaveDays > 0 && (
                          <div className="text-[11px] text-rose-800 mt-0.5">
                            * Terdapat {pendingAnnualLeaveDays} hari cuti tahunan yang sedang dalam proses verifikasi/persetujuan pimpinan.
                          </div>
                        )}
                      </div>
                    ) : (
                      jenisCuti === 'CUTI_TAHUNAN' && (
                        <div className="text-[11px] text-emerald-800 font-normal mt-0.5 space-y-0.5">
                          <div>
                            ✓ Sisa kuota cuti tahunan setelah pengajuan ini disetujui: <strong className="font-bold text-emerald-900">{Math.max(0, sisaQuota - jumlahHari)} hari kerja</strong>.
                          </div>
                          {fifoPreview && (
                            <div className="text-[10px] text-slate-700">
                              Estimasi pemotongan FIFO (N-1 → N): <strong className="text-slate-900">{formatFifoDeductionText(fifoPreview)}</strong> • Sumber N-1: {myBalance.sumberN1Label}
                            </div>
                          )}
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Step 3: Penunjukan Pelaksana Harian (Plh) */}
          <div className="space-y-4">
            <h3 className="font-bold text-xs text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-amber-600" />
              III. Penunjukan Pelaksana Harian (Plh) / Pj. Tugas
            </h3>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Pilih Personel Pelaksana Harian (Plh) *
                </label>
                <select
                  value={plhPegawaiId}
                  onChange={e => setPlhPegawaiId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                >
                  <option value="">-- Pilih Pegawai Pelimpahan Tugas (Plh) --</option>
                  {pegawaiList
                    .filter(p => p.id !== currentUser.id)
                    .map(p => (
                      <option key={p.id} value={p.id}>
                        {p.nama} ({p.pangkatGolongan}) — {p.jabatan} [{p.unitBagian}]
                      </option>
                    ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  Selama Anda menjalankan cuti, tugas kedinasan harian Anda akan dilimpahkan sementara kepada pegawai Plh yang dipilih.
                </p>
              </div>

              {plhPegawaiId && (
                <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg flex items-center gap-3 text-xs">
                  <div className="w-8 h-8 rounded-full bg-amber-500 text-slate-950 font-bold flex items-center justify-center shrink-0">
                    PLH
                  </div>
                  <div>
                    <div className="font-bold text-slate-900">
                      {pegawaiList.find(p => p.id === plhPegawaiId)?.nama}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      NIP/NRP: {pegawaiList.find(p => p.id === plhPegawaiId)?.nipNrp} • {pegawaiList.find(p => p.id === plhPegawaiId)?.jabatan}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Step 4: Alamat & Kontak Emergency */}
          <div className="space-y-4">
            <h3 className="font-bold text-xs text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-amber-600" />
              IV. Alamat & Kontak Selama Menjalankan Cuti
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Alamat Lengkap Selama Cuti *</label>
                <input
                  type="text"
                  required
                  placeholder="Jl. Pemuda No. 45, Magelang, Jawa Tengah"
                  value={alamatSelamaCuti}
                  onChange={e => setAlamatSelamaCuti(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">No. HP / WhatsApp Aktif *</label>
                <input
                  type="tel"
                  required
                  placeholder="081234567890"
                  value={noHpSelamaCuti}
                  onChange={e => setNoHpSelamaCuti(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                />
                <div className="mt-1.5 flex flex-col gap-1">
                  {noHpSelamaCuti ? (
                    <span className={`text-[10px] font-mono ${isValidWhatsAppNumber(noHpSelamaCuti) ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {isValidWhatsAppNumber(noHpSelamaCuti)
                        ? `✓ Tervalidasi (WA): ${normalizeWhatsAppNumber(noHpSelamaCuti)}`
                        : 'Gunakan nomor Indonesia yang valid (08... atau 628...)'}
                    </span>
                  ) : (
                    <span className="text-[10px] text-amber-700">
                      Isi nomor HP / WhatsApp aktif selama cuti.
                    </span>
                  )}
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={saveAsPrimaryPhone}
                      onChange={e => setSaveAsPrimaryPhone(e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-[#023e8a]"
                    />
                    <span>Simpan juga sebagai No. HP utama saya</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Preview Alur Persetujuan */}
          <div className="p-4 bg-[#023e8a] text-white rounded-xl space-y-3 border border-[#012f6c] shadow-sm">
            <h3 className="font-bold text-xs uppercase tracking-wider text-amber-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-300" />
              Alur Persetujuan Berjenjang Pelayanan Cuti Pegawai
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-[#012f6c] rounded-lg border border-[#023e8a]">
                <span className="text-[10px] text-slate-300 uppercase font-bold block">1. Verifikasi Kepegawaian</span>
                <strong className="text-white block mt-1">Petugas HR / Kepegawaian</strong>
                <span className="text-[11px] text-slate-300">Pemeriksaan kuota & berkas dokter</span>
              </div>
              <div className="p-3 bg-[#012f6c] rounded-lg border border-[#023e8a]">
                <span className="text-[10px] text-slate-300 uppercase font-bold block">2. Pertimbangan Atasan</span>
                <strong className="text-amber-300 block mt-1">{atasanLangsung ? atasanLangsung.nama : 'Pimpinan Satker'}</strong>
                <span className="text-[11px] text-slate-300">{atasanLangsung ? atasanLangsung.jabatan : 'Atasan Langsung'}</span>
              </div>
              <div className="p-3 bg-[#012f6c] rounded-lg border border-[#023e8a]">
                <span className="text-[10px] text-slate-300 uppercase font-bold block">3. Keputusan Final</span>
                <strong className="text-amber-300 block mt-1">{kadilmilti?.nama || 'Kepala Satker'}</strong>
                <span className="text-[11px] text-slate-300">Pejabat Pembina Kepegawaian (PPK)</span>
              </div>
            </div>
          </div>

          {submitError && (
            <div className="p-4 bg-rose-50 border border-rose-300 rounded-xl flex items-start gap-3 text-xs text-rose-900" role="alert">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1 space-y-1">
                <p className="font-bold text-rose-900">Pengajuan Belum Tersimpan ke Server</p>
                <p className="leading-relaxed text-rose-800">{submitError}</p>
                <p className="text-[11px] text-rose-700 font-medium">
                  Isian formulir Anda tetap aman dan tidak terhapus. Silakan perbaiki atau tekan tombol kirim kembali setelah koneksi stabil.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitError(null)}
                className="p-1 text-rose-500 hover:text-rose-800 rounded-lg hover:bg-rose-100 shrink-0 cursor-pointer"
                aria-label="Tutup pesan error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="pt-4 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setActiveTab('dashboard')}
              className="min-h-[42px] px-4 py-2.5 border border-slate-300 text-slate-700 font-semibold rounded-xl text-xs hover:bg-slate-50 transition disabled:opacity-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isOverQuota || isSubmitting}
              className={`min-h-[42px] px-6 py-2.5 font-bold rounded-xl text-xs transition shadow-lg flex items-center justify-center gap-2 ${
                isOverQuota || isSubmitting
                  ? 'bg-slate-300 text-slate-600 cursor-not-allowed'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menyimpan ke Server...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Kirim Permohonan Cuti</span>
                </>
              )}
            </button>
          </div>

        </form>
      )}

      {/* VIEW MODE 2: DAFTAR & RIWAYAT PENGAJUAN SAYA */}
      {viewMode === 'MY_LIST' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <div>
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <ListFilter className="w-4 h-4 text-amber-600" />
                Daftar Permohonan Cuti Akun Saya ({myLeaves.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Kelola, pantau status, cetak, atau batalkan pengajuan cuti Anda.
              </p>
            </div>
            <button
              onClick={() => setViewMode('FORM')}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center gap-1.5"
            >
              <FilePlus className="w-4 h-4" />
              + Buat Cuti Baru
            </button>
          </div>

          {/* Mobile Card View (< md) - Zero Horizontal Scroll */}
          <div className="md:hidden divide-y divide-slate-100">
            {myLeaves.length > 0 ? (
              myLeaves.map((item) => {
                const isCancellable = canApplicantCancelDirectly(item, currentUser.id);
                const canReqCancel = canApplicantRequestCancellation(item, currentUser.id);
                const isSuspended = isOfficiallySuspended(item);
                return (
                  <div key={item.id} className="p-4 space-y-3 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-bold text-slate-500 block">{item.nomorSurat}</span>
                        <h4 className="font-bold text-sm text-slate-900 mt-0.5">{(item.jenisCuti || '').replace('CUTI_', '')}</h4>
                        <p className="text-[11px] text-slate-500">Diajukan: {formatDDMMYYYY(item.tanggalPengajuan)}</p>
                      </div>
                      <span className="shrink-0 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        {item.jumlahHari} Hari
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 line-clamp-2">{item.alasanCuti}</p>

                    <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1.5 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-slate-700 font-medium">
                          {formatDDMMYYYY(item.tanggalMulai)} s/d {formatDDMMYYYY(item.tanggalSelesai)}
                        </span>
                        {getStatusBadge(item)}
                      </div>
                      {item.plhNama && (
                        <div className="text-slate-600">Plh: <strong className="text-slate-800">{item.plhNama}</strong></div>
                      )}
                      {isSuspended && (
                        <div className="text-emerald-700 font-semibold">
                          ✓ Hak cuti utuh (Thn {getSuspensionMetadata(item).tahunHakCuti})
                        </div>
                      )}
                      {hasActiveCancellationRequest(item) && item.pengajuanPembatalan && (
                        <div className="text-orange-700 font-semibold">
                          ⏳ Usulan {item.pengajuanPembatalan.jenis} ({item.pengajuanPembatalan.tahap.replace(/_/g, ' ')})
                        </div>
                      )}
                      {item.alasanBatal && (
                        <div className="text-slate-500 italic">Catatan Batal: {item.alasanBatal}</div>
                      )}
                    </div>

                    <div className="flex flex-col gap-2">
                      {isCancellable && (
                        <button
                          onClick={() => {
                            setCancelError('');
                            setCancelReasonInput('');
                            setCancelModalItem(item);
                          }}
                          className="w-full min-h-[42px] px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5 text-rose-600" />
                          Batalkan Pengajuan
                        </button>
                      )}
                      {canReqCancel && (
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
                      {setSelectedPermohonanId && (
                        <button
                          onClick={() => {
                            setSelectedPermohonanId(item.id);
                            setActiveTab('rekap');
                          }}
                          className={`w-full min-h-[42px] px-3 py-2 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer ${
                            isSuspended ? 'bg-amber-600 hover:bg-amber-700' : 'bg-[#023e8a] hover:bg-[#012f6c]'
                          }`}
                        >
                          <Printer className="w-3.5 h-3.5" />
                          {isSuspended ? 'Cetak Penangguhan' : 'Detail Form'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="p-10 text-center text-slate-500">
                <Clock className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                <p className="font-bold text-sm text-slate-700">Belum ada riwayat permohonan cuti.</p>
                <button
                  onClick={() => setViewMode('FORM')}
                  className="mt-3 min-h-[42px] px-4 py-2 bg-amber-500 text-slate-950 font-bold text-xs rounded-xl hover:bg-amber-400 transition cursor-pointer"
                >
                  + Buat Permohonan Cuti Baru
                </button>
              </div>
            )}
          </div>

          {/* Desktop Table View (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                  <th className="p-3.5">No. Surat</th>
                  <th className="p-3.5">Jenis Cuti & Alasan</th>
                  <th className="p-3.5">Tanggal Pelaksanaan</th>
                  <th className="p-3.5">Plh / Pelimpahan</th>
                  <th className="p-3.5">Status & Catatan</th>
                  <th className="p-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {myLeaves.length > 0 ? (
                  myLeaves.map((item) => {
                    const isCancellable = canApplicantCancelDirectly(item, currentUser.id);
                    const canReqCancel = canApplicantRequestCancellation(item, currentUser.id);
                    const isSuspended = isOfficiallySuspended(item);

                    return (
                      <tr key={item.id} className="hover:bg-slate-50 transition">
                        <td className="p-3.5 font-mono text-slate-800 font-semibold">
                          {item.nomorSurat}
                          <span className="block text-[10px] text-slate-400 font-normal">Tgl: {formatDDMMYYYY(item.tanggalPengajuan)}</span>
                        </td>
                        <td className="p-3.5 max-w-xs">
                          <span className="font-bold text-slate-900 block">
                            {(item.jenisCuti || '').replace('CUTI_', '')}
                          </span>
                          <span className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{item.alasanCuti}</span>
                        </td>
                        <td className="p-3.5 text-slate-700 font-medium">
                          {formatDDMMYYYY(item.tanggalMulai)} s/d {formatDDMMYYYY(item.tanggalSelesai)}
                          <span className="block text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded w-fit mt-1">
                            {item.jumlahHari} Hari Kerja
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-600">
                          {item.plhNama ? (
                            <div>
                              <span className="font-semibold text-slate-800 block">{item.plhNama}</span>
                              <span className="text-[10px] text-slate-400">{item.plhJabatan}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400 font-italic">-</span>
                          )}
                        </td>
                        <td className="p-3.5">
                          {getStatusBadge(item)}
                          {isSuspended && (
                            <span className="block text-[10px] text-emerald-700 font-semibold mt-1">
                              ✓ Hak cuti utuh (Thn {getSuspensionMetadata(item).tahunHakCuti})
                            </span>
                          )}
                          {hasActiveCancellationRequest(item) && item.pengajuanPembatalan && (
                            <span className="block text-[10px] text-orange-700 font-semibold mt-1">
                              ⏳ Usulan {item.pengajuanPembatalan.jenis} ({item.pengajuanPembatalan.tahap.replace(/_/g, ' ')})
                            </span>
                          )}
                          {item.alasanBatal && (
                            <span className="block text-[10px] text-slate-500 mt-1 italic">
                              Catatan Batal: {item.alasanBatal}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {isCancellable && (
                              <button
                                onClick={() => {
                                  setCancelError('');
                                  setCancelReasonInput('');
                                  setCancelModalItem(item);
                                }}
                                className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                                title="Batalkan Pengajuan Cuti ini sebelum keputusan final"
                              >
                                <Ban className="w-3.5 h-3.5 text-rose-600" />
                                Batalkan Pengajuan
                              </button>
                            )}

                            {canReqCancel && (
                              <button
                                onClick={() => {
                                  setReqCancelError('');
                                  setReqCancelReason('');
                                  setReqCancelJenis('PEMBATALAN');
                                  setReqCancelItem(item);
                                }}
                                className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg text-[11px] font-bold transition cursor-pointer"
                                title="Ajukan pembatalan atau penangguhan cuti yang sudah disetujui"
                              >
                                Ajukan Batal/Tangguh
                              </button>
                            )}

                            {setSelectedPermohonanId && (
                              <button
                                onClick={() => {
                                  setSelectedPermohonanId(item.id);
                                  setActiveTab('rekap');
                                }}
                                className={`px-3 py-1.5 text-white rounded-lg text-[11px] font-semibold transition flex items-center gap-1 shadow-xs cursor-pointer ${
                                  isSuspended
                                    ? 'bg-amber-600 hover:bg-amber-700'
                                    : 'bg-[#023e8a] hover:bg-[#012f6c]'
                                }`}
                              >
                                <Printer className="w-3.5 h-3.5" />
                                {isSuspended ? 'Cetak Penangguhan' : 'Detail Form'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="p-12 text-center text-slate-500">
                      <Clock className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                      <p className="font-bold text-slate-700">Belum ada riwayat permohonan cuti.</p>
                      <button
                        onClick={() => setViewMode('FORM')}
                        className="mt-3 px-4 py-2 bg-amber-500 text-slate-950 font-bold text-xs rounded-xl hover:bg-amber-400 transition"
                      >
                        + Buat Permohonan Cuti Baru
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
                onClick={handleConfirmCancel}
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
              Usulan atas cuti yang telah disetujui (<strong>{reqCancelItem.nomorSurat}</strong>) akan masuk ke alur persetujuan: <strong>HR → Atasan Langsung → Kadilmilti</strong>.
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
