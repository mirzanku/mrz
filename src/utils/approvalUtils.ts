import { MetadataPenangguhan, Pegawai, PermohonanCuti, PlhDelegation } from '../types';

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

export function isApprovedFinal(p: PermohonanCuti): boolean {
  return p.status === 'DISETUJUI' || p.status === 'DISETUJUI_DENGAN_PERUBAHAN';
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
 * Menentukan apakah permohonan telah resmi ditangguhkan oleh pejabat berwenang (Kadilmilti/PPK)
 * sehingga Surat/Berita Acara Penangguhan dapat dicetak.
 */
export function isOfficiallySuspended(p: PermohonanCuti): boolean {
  if (p.status !== 'DITANGGUHKAN') return false;
  if (isAtasanProposedSuspension(p)) return false;
  return Boolean(p.keputusanKadilmilti || p.metadataPenangguhan?.disahkanOlehNama);
}

/**
 * Menentukan apakah ada pengajuan pembatalan/penangguhan dari pemohon (pasca-persetujuan)
 * yang masih berjalan dalam alur persetujuan.
 */
export function hasActiveCancellationRequest(p: PermohonanCuti): boolean {
  const tahap = p.pengajuanPembatalan?.tahap;
  return tahap === 'MENUNGGU_VERIFIKASI_HR' || tahap === 'MENUNGGU_ATASAN_LANGSUNG' || tahap === 'MENUNGGU_KADILMILTI';
}

/**
 * Menentukan apakah permohonan masih aktif berjalan dalam alur persetujuan (belum final).
 */
export function isPendingStatus(p: PermohonanCuti): boolean {
  return (p.status || '').startsWith('MENUNGGU') || isAwaitingKadilmilti(p);
}

/**
 * Menentukan apakah pemohon boleh membatalkan langsung (hanya sebelum keputusan final).
 */
export function canApplicantCancelDirectly(p: PermohonanCuti, userId: string): boolean {
  return p.pegawaiId === userId && isPendingStatus(p) && !p.keputusanKadilmilti;
}

/**
 * Menentukan apakah pemohon dapat mengajukan permohonan pembatalan/penangguhan (setelah disetujui).
 */
export function canApplicantRequestCancellation(p: PermohonanCuti, userId: string): boolean {
  return p.pegawaiId === userId && isApprovedFinal(p) && !hasActiveCancellationRequest(p);
}

/**
 * Menentukan apakah kuota cuti tahunan untuk permohonan ini saat ini tercatat sudah terpotong.
 * Aman untuk data lama yang belum memiliki flag kuotaSudahDipotong.
 */
export function isQuotaCurrentlyDeducted(p: PermohonanCuti): boolean {
  if (p.jenisCuti !== 'CUTI_TAHUNAN') return false;
  if (typeof p.kuotaSudahDipotong === 'boolean') return p.kuotaSudahDipotong;
  return isApprovedFinal(p);
}

/**
 * Menghasilkan metadata penangguhan yang konsisten untuk data baru maupun data lama.
 */
export function getSuspensionMetadata(p: PermohonanCuti): MetadataPenangguhan {
  const yearN = p.tanggalMulai ? new Date(p.tanggalMulai).getFullYear() : new Date().getFullYear();
  if (p.metadataPenangguhan) {
    return {
      ...p.metadataPenangguhan,
      tahunHakCuti: p.metadataPenangguhan.tahunHakCuti || yearN,
      tahunN1: p.metadataPenangguhan.tahunN1 ?? yearN - 1,
      kuotaTerpotong: false
    };
  }
  const catatan =
    p.keputusanKadilmilti?.catatan ||
    p.persetujuanAtasanLangsung?.catatan ||
    p.verifikasiHr?.catatan ||
    'Ditangguhkan demi kepentingan dinas sesuai ketentuan yang berlaku.';
  return {
    tahunHakCuti: yearN,
    tahunN1: yearN - 1,
    catatanPenangguhan: catatan,
    diusulkanOlehNama: p.persetujuanAtasanLangsung?.keputusan === 'TANGGUHKAN' ? p.persetujuanAtasanLangsung.namaPegawai : undefined,
    disahkanOlehNama: p.keputusanKadilmilti?.keputusan === 'TANGGUHKAN' ? p.keputusanKadilmilti.namaPegawai : undefined,
    tanggalPengesahan: p.keputusanKadilmilti?.tanggalAction,
    kuotaTerpotong: false,
    sumber: p.keputusanKadilmilti?.keputusan === 'TANGGUHKAN'
      ? 'KADILMILTI'
      : p.persetujuanAtasanLangsung?.keputusan === 'TANGGUHKAN'
      ? 'ATASAN_LANGSUNG'
      : 'HR'
  };
}

/**
 * Label status yang mudah dibaca dan membedakan usulan penangguhan atasan, keputusan final Kadilmilti,
 * serta pengajuan pembatalan/penangguhan pasca-persetujuan.
 */
export function getReadableStatusLabel(p: PermohonanCuti): string {
  if (hasActiveCancellationRequest(p) && p.pengajuanPembatalan) {
    const jenisLabel = p.pengajuanPembatalan.jenis === 'PENANGGUHAN' ? 'PENANGGUHAN' : 'PEMBATALAN';
    return `${isApprovedFinal(p) ? 'DISETUJUI' : p.status} • USULAN ${jenisLabel}`;
  }
  if (p.rekomendasiBatalAtasan && isPendingStatus(p)) {
    return `${isAtasanProposedSuspension(p) ? 'USULAN TANGGUHKAN ATASAN' : (p.status || '').replace(/_/g, ' ')} • REKOM. BATAL`;
  }
  if (isAtasanProposedSuspension(p)) {
    return 'USULAN TANGGUHKAN ATASAN (MENUNGGU KADILMILTI)';
  }
  if (p.status === 'DITANGGUHKAN') {
    if (p.keputusanKadilmilti || p.metadataPenangguhan?.disahkanOlehNama) return 'DITANGGUHKAN RESMI KADILMILTI';
    if (p.verifikasiHr?.keputusan === 'TANGGUHKAN') return 'DITANGGUHKAN VERIFIKASI HR';
    return 'DITANGGUHKAN';
  }
  return (p.status || '').replace(/_/g, ' ');
}

/**
 * Watermark dokumen cetak sesuai status permohonan.
 */
export function getDocumentWatermarkInfo(p: PermohonanCuti): {
  text: string;
  subtext: string;
  colorClass: string;
  borderClass: string;
} {
  if (p.status === 'DIBATALKAN') {
    return {
      text: 'DIBATALKAN',
      subtext: 'DOKUMEN TIDAK BERLAKU • HAK CUTI UTUH',
      colorClass: 'text-rose-700/20',
      borderClass: 'border-rose-700/25'
    };
  }
  if (p.status === 'DITOLAK') {
    return {
      text: 'TIDAK DISETUJUI',
      subtext: 'PERMOHONAN DITOLAK • HAK CUTI UTUH',
      colorClass: 'text-rose-700/20',
      borderClass: 'border-rose-700/25'
    };
  }
  if (isOfficiallySuspended(p)) {
    return {
      text: 'DITANGGUHKAN RESMI',
      subtext: 'DISAHKAN PEJABAT BERWENANG • HAK CUTI TIDAK TERPOTONG',
      colorClass: 'text-amber-700/22',
      borderClass: 'border-amber-700/30'
    };
  }
  if (hasActiveCancellationRequest(p)) {
    return {
      text: 'USULAN PEMBATALAN',
      subtext: 'DALAM PROSES PERSETUJUAN PEMBATALAN / PENANGGUHAN',
      colorClass: 'text-orange-700/22',
      borderClass: 'border-orange-700/30'
    };
  }
  if (isApprovedFinal(p)) {
    return {
      text: p.status === 'DISETUJUI_DENGAN_PERUBAHAN' ? 'DISETUJUI (PERUBAHAN)' : 'DISAHKAN — DISETUJUI',
      subtext: 'E-CUTI DILMILTI V MAKASSAR',
      colorClass: 'text-emerald-700/14',
      borderClass: 'border-emerald-700/20'
    };
  }
  if (isAtasanProposedSuspension(p)) {
    return {
      text: 'USULAN DITANGGUHKAN',
      subtext: 'DRAFT — MENUNGGU KEPUTUSAN & TTD KADILMILTI',
      colorClass: 'text-amber-700/20',
      borderClass: 'border-amber-700/25'
    };
  }
  return {
    text: 'DRAFT — BELUM DISAHKAN',
    subtext: 'MENUNGGU PERSETUJUAN BERJENJANG',
    colorClass: 'text-slate-600/18',
    borderClass: 'border-slate-600/25'
  };
}

/**
 * Mengecek apakah user dapat memproses pengajuan pembatalan/penangguhan pasca-persetujuan pada tahapnya saat ini.
 */
export function canUserProcessCancellationRequest(
  request: PermohonanCuti | null,
  currentUser: Pegawai,
  pegawaiList: Pegawai[],
  plhFlags: PlhAuthorityFlags = {}
): boolean {
  if (!request || !hasActiveCancellationRequest(request) || !request.pengajuanPembatalan) return false;
  const tahap = request.pengajuanPembatalan.tahap;
  if (tahap === 'MENUNGGU_VERIFIKASI_HR') {
    return isHrRole(currentUser.role) || currentUser.role === 'ADMIN';
  }
  if (tahap === 'MENUNGGU_ATASAN_LANGSUNG') {
    if (currentUser.role === 'ADMIN') return true;
    const applicant = pegawaiList.find(peg => peg.id === request.pegawaiId);
    const isSubordinate = applicant ? applicant.atasanLangsungId === currentUser.id : false;
    return Boolean(
      isSubordinate ||
      plhFlags.isCurrentUserPlhAtasanLangsung ||
      plhFlags.isCurrentUserPlhWakadilmilti
    );
  }
  if (tahap === 'MENUNGGU_KADILMILTI') {
    if (currentUser.role === 'ADMIN') return true;
    return Boolean(isKadilmiltiRole(currentUser.role) || plhFlags.isCurrentUserPlhKadilmilti);
  }
  return false;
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

  // Usulan pembatalan/penangguhan pasca-persetujuan yang menunggu tindakan user
  if (canUserProcessCancellationRequest(request, currentUser, pegawaiList, plhFlags)) {
    return true;
  }

  // Designated Plh request awaiting confirmation (only while request is still active in workflow)
  const plhNeedsConfirmation =
    request.plhPegawaiId === currentUser.id &&
    (!request.plhPersetujuan || request.plhPersetujuan.disetujui === undefined) &&
    isPendingStatus(request);

  if (plhNeedsConfirmation) return true;

  return canUserApproveAtCurrentStage(request, currentUser, pegawaiList, plhFlags);
}

export interface SubordinateHierarchy {
  /** Seluruh ID bawahan langsung maupun turunan (tidak termasuk supervisorId sendiri). */
  ids: string[];
  /** Hanya ID bawahan langsung (tingkat 1). */
  directIds: string[];
  /** Kedalaman tingkat struktur untuk setiap ID bawahan (1 = langsung, 2 = bawahan dari bawahan langsung, dst). */
  depthById: Record<string, number>;
}

/**
 * Menghitung seluruh pohon bawahan (langsung + bawahan dari bawahan langsung secara rekursif)
 * berdasarkan relasi `atasanLangsungId`, aman dari referensi melingkar (cycle).
 * Tidak pernah memasukkan `supervisorId` itu sendiri.
 */
export function getSubordinateHierarchy(
  supervisorId: string,
  pegawaiList: Pegawai[]
): SubordinateHierarchy {
  if (!supervisorId || !Array.isArray(pegawaiList)) {
    return { ids: [], directIds: [], depthById: {} };
  }

  const childrenMap = new Map<string, string[]>();
  for (const p of pegawaiList) {
    if (!p?.id || !p.atasanLangsungId || p.atasanLangsungId === p.id) continue;
    const list = childrenMap.get(p.atasanLangsungId) || [];
    list.push(p.id);
    childrenMap.set(p.atasanLangsungId, list);
  }

  const visited = new Set<string>([supervisorId]);
  const depthById: Record<string, number> = {};
  const ids: string[] = [];
  const directIds: string[] = [];

  const queue: Array<{ id: string; depth: number }> = [{ id: supervisorId, depth: 0 }];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = childrenMap.get(current.id) || [];
    for (const childId of children) {
      if (visited.has(childId)) continue;
      visited.add(childId);
      const nextDepth = current.depth + 1;
      depthById[childId] = nextDepth;
      ids.push(childId);
      if (nextDepth === 1) directIds.push(childId);
      queue.push({ id: childId, depth: nextDepth });
    }
  }

  return { ids, directIds, depthById };
}

export function getRecursiveSubordinateIds(
  supervisorId: string,
  pegawaiList: Pegawai[]
): string[] {
  return getSubordinateHierarchy(supervisorId, pegawaiList).ids;
}

/**
 * Otorisasi berbasis kepemilikan + peran + hierarki + delegasi Plh untuk
 * lihat, pratinjau, dan cetak dokumen cuti (anti-IDOR).
 *
 * Mengizinkan:
 * (a) Pemohon / pemilik berkas itu sendiri (termasuk role ATASAN_LANGSUNG),
 * (b) Administrator sistem (ADMIN),
 * (c) HR / Verifikator yang berwenang,
 * (d) Pejabat pimpinan (KADILMILTI / KADILMIL / KADILMILTOR),
 * (e) Plh tugas pemohon (plhPegawaiId) atau Plh delegasi aktif yang membawahi pemohon,
 * (f) Atasan langsung maupun atasan tingkat di atasnya (rekursif).
 */
export function canUserViewOrPrintPermohonan(
  request: PermohonanCuti | null | undefined,
  currentUser: Pegawai | null | undefined,
  pegawaiList: Pegawai[],
  plhFlags: PlhAuthorityFlags = {},
  plhDelegations: PlhDelegation[] = []
): boolean {
  if (!request || !currentUser) return false;

  // (a) Pemilik / pemohon berkas itu sendiri (semua role termasuk ATASAN_LANGSUNG)
  if (request.pegawaiId === currentUser.id) return true;

  // (b) Admin sistem, (c) HR / verifikator, (d) Kadilmilti / Pimpinan
  if (
    currentUser.role === 'ADMIN' ||
    isHrRole(currentUser.role) ||
    isKadilmiltiRole(currentUser.role)
  ) {
    return true;
  }

  // (e) Plh tugas harian yang ditunjuk langsung pada permohonan
  if (request.plhPegawaiId && request.plhPegawaiId === currentUser.id) return true;

  // (e) Plh delegasi pimpinan aktif (Plh Kadilmilti / Plh Wakadilmilti)
  if (plhFlags.isCurrentUserPlhKadilmilti || plhFlags.isCurrentUserPlhWakadilmilti) {
    return true;
  }

  // (f) Atasan langsung maupun hierarki di atasnya secara rekursif
  const hierarchy = getSubordinateHierarchy(currentUser.id, pegawaiList);
  if (hierarchy.ids.includes(request.pegawaiId)) return true;

  // (e) Plh aktif atas atasan langsung pemohon
  const activeSupervisorDelegations = (plhDelegations || []).filter(
    d => d.aktif && d.plhPegawaiId === currentUser.id
  );
  for (const d of activeSupervisorDelegations) {
    if (d.jabatanTarget === 'KADILMILTI' || d.jabatanTarget === 'WAKADILMILTI') {
      return true;
    }
    const defHierarchy = getSubordinateHierarchy(d.pejabatDefinitifId, pegawaiList);
    if (defHierarchy.ids.includes(request.pegawaiId)) return true;
  }

  // Fallback jika sudah tercatat pernah memproses berkas ini
  if (
    request.verifikasiHr?.olehPegawaiId === currentUser.id ||
    request.persetujuanAtasanLangsung?.olehPegawaiId === currentUser.id ||
    request.keputusanKadilmilti?.olehPegawaiId === currentUser.id
  ) {
    return true;
  }

  return false;
}

