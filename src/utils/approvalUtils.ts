import { Pegawai, PermohonanCuti } from '../types';

export interface PlhAuthorityFlags {
  isCurrentUserPlhKadilmilti?: boolean;
  isCurrentUserPlhWakadilmilti?: boolean;
  isCurrentUserPlhAtasanLangsung?: boolean;
}

const HR_ROLES = ['HR', 'HR_DILMIL', 'HR_DILMILTOR'] as const;
const KADILMILTI_ROLES = ['KADILMILTI', 'KADILMIL', 'KADILMILTOR'] as const;

export function isHrRole(role: string): boolean {
  return (HR_ROLES as readonly string[]).includes(role);
}

export function isKadilmiltiRole(role: string): boolean {
  return (KADILMILTI_ROLES as readonly string[]).includes(role);
}

/**
 * Menentukan apakah berkas berstatus usulan penangguhan (TANGGUHKAN) dari Atasan Langsung (Tahap 2)
 * yang belum mendapatkan keputusan final / tanda tangan dari Kadilmilti (Tahap 3).
 * Mendukung baik status modern (MENUNGGU_KADILMILTI) maupun data lama (DITANGGUHKAN tanpa keputusanKadilmilti).
 */
export function isAtasanProposedSuspension(p: PermohonanCuti): boolean {
  return (
    !p.keputusanKadilmilti &&
    p.persetujuanAtasanLangsung?.keputusan === 'TANGGUHKAN' &&
    (p.status === 'MENUNGGU_KADILMILTI' || p.status === 'DITANGGUHKAN')
  );
}

/**
 * Menentukan apakah berkas berada pada Tahap 3 (Menunggu Keputusan & TTD Final Kadilmilti),
 * termasuk berkas lama yang berstatus DITANGGUHKAN dari Atasan Langsung tetapi belum diputuskan Kadilmilti.
 */
export function isAwaitingKadilmilti(p: PermohonanCuti): boolean {
  if (p.status === 'MENUNGGU_KADILMILTI') return true;
  if (p.status === 'DITANGGUHKAN' && !p.keputusanKadilmilti && p.persetujuanAtasanLangsung?.keputusan === 'TANGGUHKAN') {
    return true;
  }
  return false;
}

/**
 * Menentukan apakah permohonan masih aktif berjalan dalam alur persetujuan (belum final).
 */
export function isPendingStatus(p: PermohonanCuti): boolean {
  return (p.status || '').startsWith('MENUNGGU') || isAwaitingKadilmilti(p);
}

/**
 * Label status yang mudah dibaca dan membedakan usulan penangguhan atasan vs keputusan final Kadilmilti.
 */
export function getReadableStatusLabel(p: PermohonanCuti): string {
  if (isAtasanProposedSuspension(p)) {
    return 'USULAN TANGGUHKAN ATASAN (MENUNGGU KADILMILTI)';
  }
  if (p.status === 'DITANGGUHKAN') {
    if (p.keputusanKadilmilti) return 'DITANGGUHKAN RESMI KADILMILTI';
    if (p.verifikasiHr?.keputusan === 'TANGGUHKAN') return 'DITANGGUHKAN VERIFIKASI HR';
    return 'DITANGGUHKAN';
  }
  return (p.status || '').replace(/_/g, ' ');
}

/**
 * Mengecek apakah user dapat memproses (approve/reject/suspend) permohonan pada tahap saat ini.
 * Catatan: Konfirmasi Plh yang belum diisi ("Menunggu Konfirmasi Plh") TIDAK memblokir keputusan Kadilmilti.
 */
export function canUserApproveAtCurrentStage(
  request: PermohonanCuti | null,
  currentUser: Pegawai,
  pegawaiList: Pegawai[],
  plhFlags: PlhAuthorityFlags = {}
): boolean {
  if (!request) return false;

  // Stage 1: Waiting for HR Verification
  if (request.status === 'MENUNGGU_VERIFIKASI_HR') {
    return isHrRole(currentUser.role) || currentUser.role === 'ADMIN';
  }

  // Stage 2: Waiting for Atasan Langsung Recommendation
  if (request.status === 'MENUNGGU_ATASAN_LANGSUNG') {
    if (currentUser.role === 'ADMIN') return true;
    const applicant = pegawaiList.find(peg => peg.id === request.pegawaiId);
    const isSubordinate = applicant ? applicant.atasanLangsungId === currentUser.id : false;
    return Boolean(
      isSubordinate ||
      plhFlags.isCurrentUserPlhAtasanLangsung ||
      plhFlags.isCurrentUserPlhWakadilmilti
    );
  }

  // Stage 3: Waiting for Kadilmilti / Kadilmil Final Decision (including Atasan TANGGUHKAN proposals)
  if (isAwaitingKadilmilti(request)) {
    if (currentUser.role === 'ADMIN') return true;
    return Boolean(isKadilmiltiRole(currentUser.role) || plhFlags.isCurrentUserPlhKadilmilti);
  }

  return false;
}

/**
 * Filter tunggal yang disinkronkan untuk:
 * - Badge "Panel Persetujuan Cuti" di Sidebar
 * - Banner & daftar "Perlu Persetujuan Anda" di Dashboard
 * - Tab "Perlu Persetujuan Saya" & counter "Pending Tindakan Anda" di PersetujuanCuti
 */
export function isPendingUserAction(
  request: PermohonanCuti,
  currentUser: Pegawai,
  pegawaiList: Pegawai[],
  plhFlags: PlhAuthorityFlags = {}
): boolean {
  // Pengajuan milik sendiri tidak masuk antrean persetujuan bawahan/tindakan penyetuju
  if (request.pegawaiId === currentUser.id) return false;

  // Designated Plh request awaiting confirmation (only while request is still active in workflow)
  const plhNeedsConfirmation =
    request.plhPegawaiId === currentUser.id &&
    (!request.plhPersetujuan || request.plhPersetujuan.disetujui === undefined) &&
    isPendingStatus(request);

  if (plhNeedsConfirmation) return true;

  return canUserApproveAtCurrentStage(request, currentUser, pegawaiList, plhFlags);
}
