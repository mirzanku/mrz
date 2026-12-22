import {
  AuditTrailEntry,
  CancellationActorMetadata,
  JenisAksiPembatalan,
  LifecycleStatus,
  Pegawai,
  PermohonanCuti,
  Role
} from '../types';
import {
  PlhAuthorityFlags,
  hasActiveCancellationRequest,
  isApprovedFinal,
  isAwaitingKadilmilti,
  isHrAuthorizedForPermohonan,
  isHrRole,
  isKadilmiltiRole,
  isPendingStatus
} from './approvalUtils';
import { formatDateTimeWita } from './fonnteFormatting';

export type CancellationActionType =
  | 'PEMOHON_CANCEL_DIRECT'
  | 'PEMOHON_REQUEST_POST_APPROVAL'
  | 'WORKFLOW_STEP_DECISION'
  | 'HR_ADMIN_CANCEL'
  | 'HR_ADMIN_CORRECT'
  | 'ATASAN_RECOMMEND_CANCEL'
  | 'PEJABAT_REVOKE'
  | 'ADMIN_VOID'
  | 'ADMIN_ARCHIVE';

export interface CancellationCapabilities {
  lifecycleStatus: LifecycleStatus;
  isInactive: boolean;
  canPemohonCancelDirect: boolean;
  canPemohonRequestPostApproval: boolean;
  canProcessPostApprovalStep: boolean;
  canHrAdminCancel: boolean;
  canHrAdminCorrect: boolean;
  canAtasanRecommendCancel: boolean;
  canPejabatRevoke: boolean;
  canAdminVoid: boolean;
  canAdminArchive: boolean;
}

export interface CancellationValidationResult {
  valid: boolean;
  message?: string;
  nextLifecycleStatus?: LifecycleStatus;
  normalizedReason?: string;
}

export interface ForwardWorkflowValidationResult {
  allowed: boolean;
  message?: string;
  lifecycleStatus: LifecycleStatus;
}

export interface CancellationSummaryInfo {
  lifecycleStatus: LifecycleStatus;
  isInactive: boolean;
  badgeText: string;
  title: string;
  alasan: string;
  olehNama: string;
  olehRole: string;
  waktuWita: string;
  dampakKuota: string;
}

/**
 * Mengklasifikasikan status siklus hidup permohonan secara seragam:
 * ACTIVE | CANCELLED | VOID | ARCHIVED.
 * Mempertahankan kompatibilitas penuh terhadap status eksisting (DIBATALKAN -> CANCELLED).
 */
export function resolveLifecycleStatus(
  p?: Partial<PermohonanCuti> | { status?: unknown; lifecycleStatus?: unknown } | null
): LifecycleStatus {
  if (!p) return 'ACTIVE';
  const rawLifecycle = String((p as any).lifecycleStatus || '').trim().toUpperCase();
  const rawStatus = String((p as any).status || '').trim().toUpperCase();

  if (rawLifecycle === 'VOID' || rawStatus === 'VOID') return 'VOID';
  if (rawLifecycle === 'ARCHIVED' || rawStatus === 'ARCHIVED') return 'ARCHIVED';
  if (
    rawLifecycle === 'CANCELLED' ||
    rawStatus === 'DIBATALKAN' ||
    rawStatus === 'CANCELLED'
  ) {
    return 'CANCELLED';
  }
  return 'ACTIVE';
}

export function isInactivePermohonan(
  p?: Partial<PermohonanCuti> | { status?: unknown; lifecycleStatus?: unknown } | null
): boolean {
  return resolveLifecycleStatus(p) !== 'ACTIVE';
}

export function isVoidPermohonan(
  p?: Partial<PermohonanCuti> | { status?: unknown; lifecycleStatus?: unknown } | null
): boolean {
  return resolveLifecycleStatus(p) === 'VOID';
}

export function isArchivedPermohonan(
  p?: Partial<PermohonanCuti> | { status?: unknown; lifecycleStatus?: unknown } | null
): boolean {
  return resolveLifecycleStatus(p) === 'ARCHIVED';
}

export function getInactiveLifecycleLabel(
  p?: Partial<PermohonanCuti> | { status?: unknown; lifecycleStatus?: unknown } | null
): string {
  const lifecycle = resolveLifecycleStatus(p);
  if (lifecycle === 'VOID') return 'VOID (DIBATALKAN SISTEM)';
  if (lifecycle === 'ARCHIVED') return 'ARCHIVED (DIARSIPKAN)';
  if (lifecycle === 'CANCELLED') return 'CANCELLED (DIBATALKAN)';
  return 'AKTIF';
}

export function formatWitaAuditTimestamp(value: Date | number | string = new Date()): string {
  return formatDateTimeWita(value);
}

export function buildStructuredAuditEntry(params: {
  actor: Pick<Pegawai, 'id' | 'nama' | 'jabatan' | 'role'>;
  aksi: string;
  alasan: string;
  statusSebelum?: string;
  statusSesudah?: string;
  dampakKuota?: string;
  timestamp?: Date | number | string;
}): AuditTrailEntry {
  return {
    id: 'AUD-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    waktu: formatWitaAuditTimestamp(params.timestamp ?? new Date()),
    olehPegawaiId: params.actor.id,
    namaPegawai: params.actor.nama,
    jabatan: params.actor.jabatan,
    role: params.actor.role,
    aksi: params.aksi,
    alasan: params.alasan.trim(),
    statusSebelum: params.statusSebelum,
    statusSesudah: params.statusSesudah,
    dampakKuota: params.dampakKuota
  };
}

export function buildCancelledByMetadata(params: {
  actor: Pick<Pegawai, 'id' | 'nama' | 'jabatan' | 'role'>;
  alasan: string;
  waktuWita?: string;
}): CancellationActorMetadata {
  return {
    id: params.actor.id,
    nama: params.actor.nama,
    role: params.actor.role,
    jabatan: params.actor.jabatan,
    alasan: params.alasan.trim(),
    waktuWita: params.waktuWita || formatWitaAuditTimestamp()
  };
}

/**
 * Menjaga agar ID cuti non-aktif (CANCELLED / VOID / ARCHIVED) atau ditolak final
 * tidak pernah dapat diproses ulang pada tahap verifikasi, pertimbangan, keputusan, maupun konfirmasi Plh.
 */
export function validateForwardWorkflowTransition(params: {
  stage: 'PLH_CONFIRM' | 'VERIFIKASI_HR' | 'PERTIMBANGAN_ATASAN' | 'KEPUTUSAN_KADILMILTI';
  permohonan: PermohonanCuti | null | undefined;
}): ForwardWorkflowValidationResult {
  const { stage, permohonan } = params;
  if (!permohonan) {
    return {
      allowed: false,
      lifecycleStatus: 'VOID',
      message: 'Permohonan cuti tidak ditemukan atau ID tidak valid.'
    };
  }

  const lifecycleStatus = resolveLifecycleStatus(permohonan);
  if (lifecycleStatus !== 'ACTIVE') {
    return {
      allowed: false,
      lifecycleStatus,
      message: `Aksi ditolak: ID cuti ${permohonan.id} berstatus ${getInactiveLifecycleLabel(permohonan)} dan tidak dapat diproses lebih lanjut.`
    };
  }

  if (permohonan.status === 'DITOLAK') {
    return {
      allowed: false,
      lifecycleStatus,
      message: `Aksi ditolak: Permohonan cuti ${permohonan.id} sudah berstatus DITOLAK final.`
    };
  }

  if (stage === 'VERIFIKASI_HR' && permohonan.status !== 'MENUNGGU_VERIFIKASI_HR') {
    return {
      allowed: false,
      lifecycleStatus,
      message: `Tahap verifikasi HR tidak valid pada status ${permohonan.status}.`
    };
  }

  if (stage === 'PERTIMBANGAN_ATASAN' && permohonan.status !== 'MENUNGGU_ATASAN_LANGSUNG') {
    return {
      allowed: false,
      lifecycleStatus,
      message: `Tahap pertimbangan Atasan Langsung tidak valid pada status ${permohonan.status}.`
    };
  }

  if (stage === 'KEPUTUSAN_KADILMILTI' && !isAwaitingKadilmilti(permohonan)) {
    return {
      allowed: false,
      lifecycleStatus,
      message: `Tahap keputusan Pejabat Berwenang tidak valid pada status ${permohonan.status}.`
    };
  }

  if (stage === 'PLH_CONFIRM' && !isPendingStatus(permohonan)) {
    return {
      allowed: false,
      lifecycleStatus,
      message: `Konfirmasi Plh hanya dapat dilakukan saat permohonan masih dalam proses (${permohonan.status}).`
    };
  }

  return { allowed: true, lifecycleStatus };
}

/**
 * Menginventarisasi & menentukan kemampuan pembatalan yang sah per peran pada suatu permohonan.
 */
export function resolveCancellationCapabilities(
  permohonan: PermohonanCuti | null | undefined,
  actor: Pegawai | null | undefined,
  pegawaiList: Pegawai[],
  plhFlags: PlhAuthorityFlags = {}
): CancellationCapabilities {
  const lifecycleStatus = resolveLifecycleStatus(permohonan);
  const isInactive = lifecycleStatus !== 'ACTIVE';

  if (!permohonan || !actor) {
    return {
      lifecycleStatus,
      isInactive,
      canPemohonCancelDirect: false,
      canPemohonRequestPostApproval: false,
      canProcessPostApprovalStep: false,
      canHrAdminCancel: false,
      canHrAdminCorrect: false,
      canAtasanRecommendCancel: false,
      canPejabatRevoke: false,
      canAdminVoid: false,
      canAdminArchive: false
    };
  }

  const applicant = pegawaiList.find(p => p.id === permohonan.pegawaiId);
  const isAdmin = actor.role === 'ADMIN';
  const isOwner = permohonan.pegawaiId === actor.id;
  const isHrScoped = isAdmin || (isHrRole(actor.role) && isHrAuthorizedForPermohonan(actor, permohonan, applicant));
  const isDirectAtasan = Boolean(applicant && applicant.atasanLangsungId === actor.id);
  const isAtasanActor =
    isAdmin ||
    isDirectAtasan ||
    Boolean(plhFlags.isCurrentUserPlhAtasanLangsung) ||
    Boolean(plhFlags.isCurrentUserPlhWakadilmilti);
  const isPejabatActor =
    isAdmin ||
    isKadilmiltiRole(actor.role) ||
    Boolean(plhFlags.isCurrentUserPlhKadilmilti);

  const canPemohonCancelDirect =
    !isInactive && isOwner && isPendingStatus(permohonan) && !permohonan.keputusanKadilmilti;

  const canPemohonRequestPostApproval =
    !isInactive &&
    (isOwner || isAdmin) &&
    isApprovedFinal(permohonan) &&
    !hasActiveCancellationRequest(permohonan);

  let canProcessPostApprovalStep = false;
  if (!isInactive && hasActiveCancellationRequest(permohonan) && permohonan.pengajuanPembatalan) {
    const tahap = permohonan.pengajuanPembatalan.tahap;
    if (tahap === 'MENUNGGU_VERIFIKASI_HR') canProcessPostApprovalStep = isHrScoped;
    else if (tahap === 'MENUNGGU_ATASAN_LANGSUNG') canProcessPostApprovalStep = isAtasanActor;
    else if (tahap === 'MENUNGGU_KADILMILTI') canProcessPostApprovalStep = isPejabatActor;
  }

  const canHrAdminCancel = !isInactive && isHrScoped && !isApprovedFinal(permohonan);
  const canHrAdminCorrect = !isInactive && isHrScoped;
  const canAtasanRecommendCancel =
    !isInactive && permohonan.status === 'MENUNGGU_ATASAN_LANGSUNG' && isAtasanActor;
  const canPejabatRevoke =
    !isInactive &&
    isPejabatActor &&
    (isApprovedFinal(permohonan) ||
      hasActiveCancellationRequest(permohonan) ||
      isAwaitingKadilmilti(permohonan) ||
      isPendingStatus(permohonan));

  const canAdminVoid = !isInactive && isAdmin;
  const canAdminArchive = isAdmin && lifecycleStatus !== 'ARCHIVED';

  return {
    lifecycleStatus,
    isInactive,
    canPemohonCancelDirect,
    canPemohonRequestPostApproval,
    canProcessPostApprovalStep,
    canHrAdminCancel,
    canHrAdminCorrect,
    canAtasanRecommendCancel,
    canPejabatRevoke,
    canAdminVoid,
    canAdminArchive
  };
}

/**
 * Validator tunggal state machine pembatalan untuk frontend dan backend.
 */
export function validateCancellationTransition(params: {
  actionType: CancellationActionType;
  actor: Pegawai | null | undefined;
  permohonan: PermohonanCuti | null | undefined;
  pegawaiList: Pegawai[];
  plhFlags?: PlhAuthorityFlags;
  reason?: string;
  targetStatus?: 'DIBATALKAN' | 'DITANGGUHKAN';
  jenisUsulan?: JenisAksiPembatalan;
}): CancellationValidationResult {
  const { actionType, actor, permohonan, pegawaiList, plhFlags = {}, reason } = params;

  if (!permohonan) {
    return { valid: false, message: 'Permohonan cuti tidak ditemukan.' };
  }
  if (!actor) {
    return { valid: false, message: 'Identitas aktor tidak valid atau sesi belum aktif.' };
  }

  const normalizedReason = String(reason || '').trim();
  if (!normalizedReason) {
    return {
      valid: false,
      message: 'Alasan pembatalan / penonaktifan wajib diisi dan tidak boleh kosong.'
    };
  }

  const caps = resolveCancellationCapabilities(permohonan, actor, pegawaiList, plhFlags);

  if (caps.isInactive && actionType !== 'ADMIN_ARCHIVE') {
    return {
      valid: false,
      message: `Permohonan ${permohonan.id} sudah berstatus non-aktif (${getInactiveLifecycleLabel(permohonan)}) dan tidak dapat diubah atau dibatalkan ulang.`
    };
  }

  switch (actionType) {
    case 'PEMOHON_CANCEL_DIRECT':
      if (permohonan.pegawaiId !== actor.id) {
        return { valid: false, message: 'Hanya pemohon pemilik pengajuan yang dapat membatalkan langsung.' };
      }
      if (isApprovedFinal(permohonan) || permohonan.keputusanKadilmilti) {
        return {
          valid: false,
          message: 'Permohonan yang sudah mendapat keputusan final tidak dapat dibatalkan langsung. Gunakan fitur Ajukan Pembatalan / Penangguhan.'
        };
      }
      if (!caps.canPemohonCancelDirect) {
        return { valid: false, message: 'Permohonan ini sudah berstatus final dan tidak dapat dibatalkan langsung.' };
      }
      return { valid: true, nextLifecycleStatus: 'CANCELLED', normalizedReason };

    case 'PEMOHON_REQUEST_POST_APPROVAL':
      if (permohonan.pegawaiId !== actor.id && actor.role !== 'ADMIN') {
        return { valid: false, message: 'Hanya pemohon yang dapat mengajukan pembatalan/penangguhan atas berkas ini.' };
      }
      if (!isApprovedFinal(permohonan)) {
        return { valid: false, message: 'Pengajuan pembatalan/penangguhan pasca-persetujuan hanya untuk cuti yang sudah disetujui.' };
      }
      if (hasActiveCancellationRequest(permohonan)) {
        return { valid: false, message: 'Masih ada usulan pembatalan/penangguhan yang sedang diproses.' };
      }
      return { valid: true, nextLifecycleStatus: 'ACTIVE', normalizedReason };

    case 'WORKFLOW_STEP_DECISION':
      if (!hasActiveCancellationRequest(permohonan) || !permohonan.pengajuanPembatalan) {
        return { valid: false, message: 'Tidak ada usulan pembatalan/penangguhan aktif pada permohonan ini.' };
      }
      if (!caps.canProcessPostApprovalStep) {
        return { valid: false, message: 'Anda tidak memiliki kewenangan memproses tahap usulan pembatalan saat ini.' };
      }
      return { valid: true, normalizedReason };

    case 'HR_ADMIN_CANCEL':
      if (!isHrRole(actor.role) && actor.role !== 'ADMIN') {
        return { valid: false, message: 'Hanya Petugas HR berwenang atau Admin yang dapat melakukan pembatalan administratif.' };
      }
      if (!caps.canHrAdminCancel) {
        if (isApprovedFinal(permohonan)) {
          return {
            valid: false,
            message: 'Cuti yang sudah disetujui Kadilmilti hanya dapat dicabut secara resmi oleh Pejabat Berwenang (Kadilmilti/Admin).'
          };
        }
        return {
          valid: false,
          message: 'Anda tidak berwenang membatalkan berkas dari satker di luar cakupan HR Anda.'
        };
      }
      return { valid: true, nextLifecycleStatus: 'CANCELLED', normalizedReason };

    case 'HR_ADMIN_CORRECT':
      if (!caps.canHrAdminCorrect) {
        return {
          valid: false,
          message: 'Hanya Petugas HR berwenang atas satker terkait atau Admin yang dapat mencatat koreksi administratif.'
        };
      }
      return { valid: true, nextLifecycleStatus: 'ACTIVE', normalizedReason };

    case 'ATASAN_RECOMMEND_CANCEL':
      if (permohonan.status !== 'MENUNGGU_ATASAN_LANGSUNG') {
        return { valid: false, message: 'Rekomendasi pembatalan hanya tersedia pada tahap pertimbangan Atasan Langsung.' };
      }
      if (!caps.canAtasanRecommendCancel) {
        return { valid: false, message: 'Hanya Atasan Langsung pemohon atau Plh. Atasan Langsung yang berwenang merekomendasikan pembatalan.' };
      }
      return { valid: true, nextLifecycleStatus: 'ACTIVE', normalizedReason };

    case 'PEJABAT_REVOKE':
      if (!caps.canPejabatRevoke) {
        return { valid: false, message: 'Hanya Pejabat Berwenang (Kadilmilti / Plh. Kadilmilti / Admin) yang berwenang mencabut izin cuti.' };
      }
      return {
        valid: true,
        nextLifecycleStatus: params.targetStatus === 'DITANGGUHKAN' ? 'ACTIVE' : 'CANCELLED',
        normalizedReason
      };

    case 'ADMIN_VOID':
      if (actor.role !== 'ADMIN') {
        return { valid: false, message: 'Hanya Administrator yang dapat menetapkan status VOID.' };
      }
      return { valid: true, nextLifecycleStatus: 'VOID', normalizedReason };

    case 'ADMIN_ARCHIVE':
      if (actor.role !== 'ADMIN') {
        return { valid: false, message: 'Hanya Administrator yang dapat mengarsipkan (ARCHIVED) permohonan.' };
      }
      if (caps.lifecycleStatus === 'ARCHIVED') {
        return { valid: false, message: 'Permohonan ini sudah berstatus ARCHIVED.' };
      }
      return { valid: true, nextLifecycleStatus: 'ARCHIVED', normalizedReason };

    default:
      return { valid: false, message: 'Aksi pembatalan tidak dikenali.' };
  }
}

export function buildCancellationSummary(
  p: PermohonanCuti | null | undefined
): CancellationSummaryInfo | null {
  if (!p) return null;
  const lifecycleStatus = resolveLifecycleStatus(p);
  const isInactive = lifecycleStatus !== 'ACTIVE';
  if (!isInactive) return null;

  const trail = Array.isArray(p.auditTrail) ? p.auditTrail : [];
  const lastAudit = [...trail]
    .reverse()
    .find(entry =>
      /batal|cabut|void|arsip|archive|cancel/i.test(
        `${entry.aksi || ''} ${entry.statusSesudah || ''}`
      )
    ) || trail[trail.length - 1];

  const alasan =
    p.cancelledBy?.alasan ||
    p.alasanBatal ||
    lastAudit?.alasan ||
    p.keputusanKadilmilti?.catatan ||
    'Permohonan telah dinonaktifkan/dibatalkan.';

  const olehNama =
    p.cancelledBy?.nama ||
    lastAudit?.namaPegawai ||
    p.keputusanKadilmilti?.namaPegawai ||
    p.namaPegawai ||
    'Pejabat / Sistem';

  const olehRole =
    p.cancelledBy?.role ||
    lastAudit?.role ||
    (p.keputusanKadilmilti ? 'KADILMILTI' : 'PEMOHON');

  const waktuRaw =
    (lifecycleStatus === 'VOID' ? p.voidedAtWita : undefined) ||
    (lifecycleStatus === 'ARCHIVED' ? p.archivedAtWita : undefined) ||
    p.cancelledAtWita ||
    p.cancelledBy?.waktuWita ||
    lastAudit?.waktu ||
    p.keputusanKadilmilti?.tanggalAction ||
    '-';

  const waktuWita = waktuRaw && waktuRaw !== '-' && !String(waktuRaw).includes('WITA')
    ? formatDateTimeWita(waktuRaw)
    : waktuRaw;

  const badgeText =
    lifecycleStatus === 'VOID'
      ? 'VOID'
      : lifecycleStatus === 'ARCHIVED'
      ? 'ARCHIVED'
      : 'CANCELLED';

  const title =
    lifecycleStatus === 'VOID'
      ? 'Permohonan Cuti Berstatus VOID (Dibatalkan Sistem)'
      : lifecycleStatus === 'ARCHIVED'
      ? 'Permohonan Cuti Berstatus ARCHIVED (Diarsipkan)'
      : 'Permohonan Cuti Dibatalkan (CANCELLED)';

  const dampakKuota =
    lastAudit?.dampakKuota ||
    (p.jenisCuti === 'CUTI_TAHUNAN'
      ? 'Hak cuti tahunan tetap utuh / telah direkonsiliasi (tidak terpotong).'
      : 'Tidak memotong kuota cuti tahunan.');

  return {
    lifecycleStatus,
    isInactive,
    badgeText,
    title,
    alasan,
    olehNama,
    olehRole: String(olehRole),
    waktuWita,
    dampakKuota
  };
}
