import {
  FonnteRecipientRole,
  FonnteWorkflowStage,
  HrScope,
  Pegawai,
  PermohonanCuti,
  PlhDelegation
} from '../types';
import {
  extractSatkerId,
  isHrAuthorizedForPermohonan,
  isHrRole,
  isKadilmiltiRole,
  normalizeSatkerId,
  resolveApplicantScope,
  resolvePegawaiHrScope
} from './approvalUtils';
import { isValidWhatsAppNumber, normalizeWhatsAppNumber } from './phoneUtils';

export {
  extractSatkerId,
  isHrAuthorizedForPermohonan,
  normalizeSatkerId,
  resolveApplicantScope,
  resolvePegawaiHrScope
};

export interface ScopedFonnteRecipient {
  id: string;
  nama: string;
  role?: string;
  recipientRole: FonnteRecipientRole;
  noHp?: string;
  hrScope?: HrScope;
  satkerId?: string;
}

export interface ScopedPermohonanRelations {
  pemohon: ScopedFonnteRecipient;
  hr: ScopedFonnteRecipient | null;
  atasanLangsung: ScopedFonnteRecipient | null;
  pejabatBerwenang: ScopedFonnteRecipient | null;
  cutiPlh: ScopedFonnteRecipient | null;
  isDirectToPejabatBerwenang: boolean;
  applicantScope: HrScope;
  applicantSatkerId: string;
  escalatedToDilmilti: boolean;
}

function toScopedRecipient(
  pegawai: Pegawai | undefined | null,
  recipientRole: FonnteRecipientRole,
  overridePhone?: string,
  meta?: { hrScope?: HrScope; satkerId?: string }
): ScopedFonnteRecipient | null {
  if (!pegawai || !pegawai.id) return null;
  return {
    id: pegawai.id,
    nama: pegawai.nama,
    role: pegawai.role,
    recipientRole,
    noHp: overridePhone !== undefined ? overridePhone : pegawai.noHp,
    hrScope: meta?.hrScope ?? resolvePegawaiHrScope(pegawai),
    satkerId: meta?.satkerId ?? extractSatkerId(pegawai)
  };
}

/**
 * Menentukan 1 petugas HR/verifikator yang berwenang atas permohonan ini:
 * - Pemohon Dilmilti V -> STRICT hanya HR Dilmilti (scope: DILMILTI_V).
 * - Pemohon Satker -> STRICT hanya HR Satker terkait (scope: SATKER, satker_id sama),
 *   JANGAN ke HR Dilmilti kecuali terdapat flag eskalasi / persetujuan tingkat banding.
 */
export function resolveScopedHrVerifier(
  permohonan: PermohonanCuti,
  pemohonPegawai: Pegawai | undefined,
  pegawaiList: Pegawai[],
  options?: {
    escalatedToDilmilti?: boolean;
    applicantScope?: HrScope;
    applicantSatkerId?: string;
  }
): ScopedFonnteRecipient | null {
  const hrCandidates = pegawaiList.filter(p => isHrRole(p.role));
  if (hrCandidates.length === 0) return null;

  const baseAppScope = resolveApplicantScope(permohonan, pemohonPegawai);
  const applicantScope: HrScope = options?.applicantScope || baseAppScope.scope;
  const applicantSatkerId =
    normalizeSatkerId(options?.applicantSatkerId) || baseAppScope.satkerId;
  const escalated = options?.escalatedToDilmilti ?? baseAppScope.escalatedToDilmilti;

  const targetHrScope: HrScope =
    applicantScope === 'DILMILTI_V' || escalated ? 'DILMILTI_V' : 'SATKER';

  if (targetHrScope === 'SATKER') {
    // STRICT Satker isolation by satkerId — never cross satker, never fallback to HR Dilmilti
    const satkerHrs = hrCandidates.filter(
      hr =>
        resolvePegawaiHrScope(hr) === 'SATKER' &&
        extractSatkerId(hr) === applicantSatkerId &&
        hr.id !== permohonan.pegawaiId
    );
    if (satkerHrs.length === 0) {
      return null;
    }

    if (permohonan.verifikasiHr?.olehPegawaiId) {
      const existingVerifier = satkerHrs.find(
        p => p.id === permohonan.verifikasiHr?.olehPegawaiId
      );
      if (existingVerifier) {
        return toScopedRecipient(existingVerifier, 'HR', undefined, {
          hrScope: 'SATKER',
          satkerId: applicantSatkerId
        });
      }
    }

    const withValidPhone = satkerHrs.find(p =>
      isValidWhatsAppNumber(normalizeWhatsAppNumber(p.noHp || ''))
    );
    return toScopedRecipient(withValidPhone || satkerHrs[0], 'HR', undefined, {
      hrScope: 'SATKER',
      satkerId: applicantSatkerId
    });
  }

  // targetHrScope === 'DILMILTI_V' (pemohon Dilmilti V, atau permohonan Satker dengan flag eskalasi/banding)
  const dilmiltiHrs = hrCandidates.filter(hr => resolvePegawaiHrScope(hr) === 'DILMILTI_V');
  if (dilmiltiHrs.length === 0) return null;

  const nonSelfDilmilti = dilmiltiHrs.filter(p => p.id !== permohonan.pegawaiId);
  const pool = nonSelfDilmilti.length > 0 ? nonSelfDilmilti : dilmiltiHrs;

  if (permohonan.verifikasiHr?.olehPegawaiId) {
    const existingVerifier = pool.find(p => p.id === permohonan.verifikasiHr?.olehPegawaiId);
    if (existingVerifier) {
      return toScopedRecipient(existingVerifier, 'HR', undefined, {
        hrScope: 'DILMILTI_V',
        satkerId: 'DILMILTI_V'
      });
    }
  }

  // Prioritaskan Kasubbag Kepegawaian dengan nomor WA valid, lalu Kabag/petugas HR Dilmilti bernomor WA valid, lalu kandidat pertama (untuk logging nomor kosong)
  const kasubbagWithPhone = pool.find(
    p =>
      /kepegawaian/i.test(`${p.jabatan} ${p.unitBagian}`) &&
      /kasubbag/i.test(p.jabatan) &&
      isValidWhatsAppNumber(normalizeWhatsAppNumber(p.noHp || ''))
  );
  if (kasubbagWithPhone) {
    return toScopedRecipient(kasubbagWithPhone, 'HR', undefined, {
      hrScope: 'DILMILTI_V',
      satkerId: 'DILMILTI_V'
    });
  }

  const kepegawaianWithPhone = pool.find(
    p =>
      /kepegawaian/i.test(`${p.jabatan} ${p.unitBagian}`) &&
      isValidWhatsAppNumber(normalizeWhatsAppNumber(p.noHp || ''))
  );
  if (kepegawaianWithPhone) {
    return toScopedRecipient(kepegawaianWithPhone, 'HR', undefined, {
      hrScope: 'DILMILTI_V',
      satkerId: 'DILMILTI_V'
    });
  }

  const anyWithPhone = pool.find(p =>
    isValidWhatsAppNumber(normalizeWhatsAppNumber(p.noHp || ''))
  );
  return toScopedRecipient(anyWithPhone || pool[0], 'HR', undefined, {
    hrScope: 'DILMILTI_V',
    satkerId: 'DILMILTI_V'
  });
}

/**
 * Menyelesaikan Atasan Langsung ter-scope untuk permohonan ini,
 * termasuk pengalihan ke Plh aktif bila pejabat definitif sedang didelegasikan.
 */
export function resolveScopedAtasanLangsung(
  permohonan: PermohonanCuti,
  pemohonPegawai: Pegawai | undefined,
  pegawaiList: Pegawai[],
  plhDelegations: PlhDelegation[] = []
): ScopedFonnteRecipient | null {
  const supervisorId = pemohonPegawai?.atasanLangsungId;
  if (!supervisorId || supervisorId === permohonan.pegawaiId) {
    return null;
  }

  if (permohonan.persetujuanAtasanLangsung?.olehPegawaiId) {
    const acting = pegawaiList.find(
      p => p.id === permohonan.persetujuanAtasanLangsung?.olehPegawaiId
    );
    if (acting && acting.id !== permohonan.pegawaiId) {
      return toScopedRecipient(
        acting,
        permohonan.persetujuanAtasanLangsung.isPlh ? 'PLH' : 'ATASAN_LANGSUNG'
      );
    }
  }

  const activePlh = (plhDelegations || []).find(
    d =>
      d.aktif &&
      d.pejabatDefinitifId === supervisorId &&
      (d.jabatanTarget === 'ATASAN_LANGSUNG' || d.jabatanTarget === 'WAKADILMILTI') &&
      d.plhPegawaiId !== permohonan.pegawaiId
  );
  if (activePlh) {
    const plhPegawai = pegawaiList.find(p => p.id === activePlh.plhPegawaiId);
    if (plhPegawai) {
      return toScopedRecipient(plhPegawai, 'ATASAN_LANGSUNG');
    }
  }

  const definitive = pegawaiList.find(p => p.id === supervisorId);
  return toScopedRecipient(definitive, 'ATASAN_LANGSUNG');
}

/**
 * Menyelesaikan Pejabat Berwenang (Kadilmilti) atau Plh Kadilmilti aktif
 * ter-scope untuk permohonan ini.
 */
export function resolveScopedPejabatBerwenang(
  permohonan: PermohonanCuti,
  pegawaiList: Pegawai[],
  plhDelegations: PlhDelegation[] = []
): ScopedFonnteRecipient | null {
  if (permohonan.keputusanKadilmilti?.olehPegawaiId) {
    const signer = pegawaiList.find(
      p => p.id === permohonan.keputusanKadilmilti?.olehPegawaiId
    );
    if (signer && signer.id !== permohonan.pegawaiId) {
      return toScopedRecipient(
        signer,
        permohonan.keputusanKadilmilti.isPlh ? 'PLH' : 'PEJABAT_BERWENANG'
      );
    }
  }

  const activePlhKadil = (plhDelegations || []).find(
    d =>
      d.aktif &&
      d.jabatanTarget === 'KADILMILTI' &&
      d.plhPegawaiId !== permohonan.pegawaiId
  );
  if (activePlhKadil) {
    const plhPegawai = pegawaiList.find(p => p.id === activePlhKadil.plhPegawaiId);
    if (plhPegawai) {
      return toScopedRecipient(plhPegawai, 'PLH');
    }
  }

  const kadilmilti =
    pegawaiList.find(p => isKadilmiltiRole(p.role) && p.role === 'KADILMILTI' && p.id !== permohonan.pegawaiId) ||
    pegawaiList.find(p => p.role === 'KADILMILTI') ||
    pegawaiList.find(p => isKadilmiltiRole(p.role) && p.id !== permohonan.pegawaiId);

  if (!kadilmilti || kadilmilti.id === permohonan.pegawaiId) {
    return null;
  }
  return toScopedRecipient(kadilmilti, 'PEJABAT_BERWENANG');
}

/**
 * Menyelesaikan seluruh relasi aktif untuk sebuah permohonan cuti.
 */
export function resolveScopedRelationsForPermohonan(
  permohonan: PermohonanCuti,
  pegawaiList: Pegawai[],
  plhDelegations: PlhDelegation[] = []
): ScopedPermohonanRelations {
  const pemohonPegawai = pegawaiList.find(p => p.id === permohonan.pegawaiId);
  const appScope = resolveApplicantScope(permohonan, pemohonPegawai);

  const pemohon: ScopedFonnteRecipient = {
    id: permohonan.pegawaiId,
    nama: permohonan.namaPegawai || pemohonPegawai?.nama || 'Pemohon',
    role: pemohonPegawai?.role,
    recipientRole: 'PEMOHON',
    noHp: pemohonPegawai?.noHp || permohonan.noHpSelamaCuti,
    hrScope: appScope.scope,
    satkerId: appScope.satkerId
  };

  const hr = resolveScopedHrVerifier(permohonan, pemohonPegawai, pegawaiList, {
    escalatedToDilmilti: appScope.escalatedToDilmilti,
    applicantScope: appScope.scope,
    applicantSatkerId: appScope.satkerId
  });
  const atasanLangsung = resolveScopedAtasanLangsung(
    permohonan,
    pemohonPegawai,
    pegawaiList,
    plhDelegations
  );
  const pejabatBerwenang = resolveScopedPejabatBerwenang(
    permohonan,
    pegawaiList,
    plhDelegations
  );

  const cutiPlhPegawai = permohonan.plhPegawaiId
    ? pegawaiList.find(p => p.id === permohonan.plhPegawaiId)
    : undefined;
  const cutiPlh =
    cutiPlhPegawai && cutiPlhPegawai.id !== permohonan.pegawaiId
      ? toScopedRecipient(cutiPlhPegawai, 'PLH')
      : null;

  const definitiveKadilmilti = pegawaiList.find(p => p.role === 'KADILMILTI');
  const isKadilmilOrDirectKadilmilti = Boolean(
    pemohonPegawai?.role === 'KADILMIL' ||
      pemohonPegawai?.role === 'KADILMILTOR' ||
      (pemohonPegawai?.jabatan &&
        pemohonPegawai.jabatan.toLowerCase().includes('kepala pengadilan militer iii')) ||
      !pemohonPegawai?.atasanLangsungId ||
      (definitiveKadilmilti && pemohonPegawai?.atasanLangsungId === definitiveKadilmilti.id) ||
      pemohonPegawai?.atasanLangsungId === 'P001'
  );

  return {
    pemohon,
    hr,
    atasanLangsung,
    pejabatBerwenang,
    cutiPlh,
    isDirectToPejabatBerwenang: isKadilmilOrDirectKadilmilti,
    applicantScope: appScope.scope,
    applicantSatkerId: appScope.satkerId,
    escalatedToDilmilti: appScope.escalatedToDilmilti
  };
}

/**
 * Deduplikasi penerima dalam satu batch pengiriman berdasarkan nomor WhatsApp ternormalisasi (62...)
 * sehingga satu nomor WA tidak pernah menerima lebih dari 1 pesan pada pengiriman yang sama.
 */
export function deduplicateStageRecipients(
  list: Array<ScopedFonnteRecipient | null | undefined>
): ScopedFonnteRecipient[] {
  const seenPhones = new Set<string>();
  const seenFallbackIds = new Set<string>();
  const result: ScopedFonnteRecipient[] = [];

  for (const item of list) {
    if (!item || !item.id) continue;
    const normalizedPhone = normalizeWhatsAppNumber(item.noHp || '');
    if (normalizedPhone) {
      if (seenPhones.has(normalizedPhone)) continue;
      seenPhones.add(normalizedPhone);
    } else {
      const fallbackKey = `${item.recipientRole}:${item.id}`;
      if (seenFallbackIds.has(fallbackKey)) continue;
      seenFallbackIds.add(fallbackKey);
    }
    result.push({
      ...item,
      noHp: normalizedPhone || item.noHp
    });
  }

  return result;
}

/**
 * Membangun daftar penerima bertahap (step-by-step) dan ter-scope sesuai aturan alur:
 * - SUBMITTED: HR (DILMILTI_V atau SATKER sesuai cakupan) + PEMOHON
 * - HR_APPROVED / VERIFIED: ATASAN_LANGSUNG (atau PEJABAT_BERWENANG jika direct satker/Kadilmil) + PEMOHON
 * - HR_REJECTED / RETURNED: PEMOHON saja
 * - SUPERVISOR_APPROVED: PEJABAT_BERWENANG (atau PLH aktif) + PEMOHON
 * - SUPERVISOR_DEFERRED / REJECTED: PEMOHON + HR + PEJABAT_BERWENANG (atau PLH aktif)
 * - FINAL_DECISION: PEMOHON + HR + ATASAN_LANGSUNG
 * - CANCELLED / REVOKED: PEMOHON + HR + ATASAN_LANGSUNG + PEJABAT_BERWENANG (atau PLH aktif)
 * - PLH_ASSIGNED: cutiPlh saja
 * - PLH_RESPONDED: PEMOHON saja
 */
export function buildStageRecipients(
  stage: FonnteWorkflowStage,
  relations: ScopedPermohonanRelations,
  options?: { directToPejabatBerwenang?: boolean }
): ScopedFonnteRecipient[] {
  const directToPejabat =
    options?.directToPejabatBerwenang ?? relations.isDirectToPejabatBerwenang;

  switch (stage) {
    case 'SUBMITTED':
      return deduplicateStageRecipients([relations.hr, relations.pemohon]);

    case 'PLH_ASSIGNED':
      return deduplicateStageRecipients([relations.cutiPlh]);

    case 'PLH_RESPONDED':
      return deduplicateStageRecipients([relations.pemohon]);

    case 'HR_APPROVED':
    case 'VERIFIED':
      return deduplicateStageRecipients([
        directToPejabat || !relations.atasanLangsung
          ? relations.pejabatBerwenang
          : relations.atasanLangsung,
        relations.pemohon
      ]);

    case 'HR_REJECTED':
    case 'RETURNED':
      return deduplicateStageRecipients([relations.pemohon]);

    case 'SUPERVISOR_APPROVED':
      return deduplicateStageRecipients([relations.pejabatBerwenang, relations.pemohon]);

    case 'SUPERVISOR_DEFERRED':
    case 'REJECTED':
      return deduplicateStageRecipients([
        relations.pemohon,
        relations.hr,
        relations.pejabatBerwenang
      ]);

    case 'FINAL_DECISION':
      return deduplicateStageRecipients([
        relations.pemohon,
        relations.hr,
        relations.atasanLangsung
      ]);

    case 'CANCELLED':
    case 'REVOKED':
      return deduplicateStageRecipients([
        relations.pemohon,
        relations.hr,
        relations.atasanLangsung,
        relations.pejabatBerwenang
      ]);

    default:
      return [];
  }
}

export interface StagePolicySpec {
  allowedRoles: FonnteRecipientRole[];
  maxTotal: number;
}

export const STAGE_POLICY_MATRIX: Record<string, StagePolicySpec> = {
  SUBMITTED: { allowedRoles: ['PEMOHON', 'HR'], maxTotal: 2 },
  PLH_ASSIGNED: { allowedRoles: ['PLH'], maxTotal: 1 },
  PLH_RESPONDED: { allowedRoles: ['PEMOHON'], maxTotal: 1 },
  HR_APPROVED: { allowedRoles: ['PEMOHON', 'ATASAN_LANGSUNG', 'PEJABAT_BERWENANG', 'PLH'], maxTotal: 2 },
  VERIFIED: { allowedRoles: ['PEMOHON', 'ATASAN_LANGSUNG', 'PEJABAT_BERWENANG', 'PLH'], maxTotal: 2 },
  HR_REJECTED: { allowedRoles: ['PEMOHON'], maxTotal: 1 },
  RETURNED: { allowedRoles: ['PEMOHON'], maxTotal: 1 },
  SUPERVISOR_APPROVED: { allowedRoles: ['PEMOHON', 'PEJABAT_BERWENANG', 'PLH'], maxTotal: 2 },
  SUPERVISOR_DEFERRED: { allowedRoles: ['PEMOHON', 'HR', 'PEJABAT_BERWENANG', 'PLH'], maxTotal: 3 },
  REJECTED: { allowedRoles: ['PEMOHON', 'HR', 'PEJABAT_BERWENANG', 'PLH'], maxTotal: 3 },
  FINAL_DECISION: { allowedRoles: ['PEMOHON', 'HR', 'ATASAN_LANGSUNG', 'PLH'], maxTotal: 3 },
  CANCELLED: { allowedRoles: ['PEMOHON', 'HR', 'ATASAN_LANGSUNG', 'PEJABAT_BERWENANG', 'PLH'], maxTotal: 4 },
  REVOKED: { allowedRoles: ['PEMOHON', 'HR', 'ATASAN_LANGSUNG', 'PEJABAT_BERWENANG', 'PLH'], maxTotal: 4 }
};

export interface BlockedFonnteRecipient {
  id?: string;
  nama: string;
  recipientRole: string;
  rawPhone?: string;
  hrScope?: HrScope;
  satkerId?: string;
  reason: string;
}

export interface UnresolvedScopeDiagnostic {
  recipientRole: FonnteRecipientRole;
  hrScope?: HrScope;
  satkerId?: string;
  reason: string;
}

/**
 * Authoritative backend anti-broadcast & HR scope enforcer:
 * 1. Jika permohonan + pegawai tersedia di server store, hitung penerima strictly per (request_id, stage)
 *    dengan pemisahan HR Dilmilti (DILMILTI_V) vs HR Satker (SATKER berdasarkan satker_id).
 * 2. Jika belum lengkap di store (mis. bootstrap), saring strictly sesuai STAGE_POLICY_MATRIX + scope HR.
 * 3. Normalisasi ke 62... dan deduplikasi per pengiriman berdasarkan nomor WA ternormalisasi.
 */
export function resolveAuthoritativeStageRecipientsForServer(params: {
  stage: string;
  permohonan?: PermohonanCuti | null;
  pegawaiList?: Pegawai[];
  plhDelegations?: PlhDelegation[];
  suppliedRecipients?: Array<{
    id?: string;
    nama?: string;
    role?: string;
    recipientRole?: string;
    noHp?: string;
    hrScope?: HrScope | string;
    satkerId?: string;
  }>;
  directToPejabatBerwenang?: boolean;
  applicantScope?: HrScope;
  applicantSatkerId?: string;
  escalatedToDilmilti?: boolean;
}): {
  policyValid: boolean;
  allowedRecipients: ScopedFonnteRecipient[];
  blockedRecipients: BlockedFonnteRecipient[];
  diagnostics: UnresolvedScopeDiagnostic[];
  applicantScope: HrScope;
  applicantSatkerId: string;
  escalatedToDilmilti: boolean;
  source: 'SERVER_RELATIONS' | 'STAGE_MATRIX_POLICY' | 'UNSUPPORTED_STAGE';
} {
  const stageUpper = String(params.stage || '').trim().toUpperCase();
  const policy = STAGE_POLICY_MATRIX[stageUpper];

  const baseAppScope = resolveApplicantScope(params.permohonan || null, undefined);
  const resolvedAppSatkerId =
    normalizeSatkerId(params.applicantSatkerId) || baseAppScope.satkerId;
  const resolvedAppScope: HrScope =
    params.applicantScope ||
    (resolvedAppSatkerId !== 'DILMILTI_V' ? 'SATKER' : baseAppScope.scope);
  const resolvedEscalated =
    params.escalatedToDilmilti ?? baseAppScope.escalatedToDilmilti;

  if (!policy) {
    return {
      policyValid: false,
      allowedRecipients: [],
      blockedRecipients: (params.suppliedRecipients || []).map(r => ({
        id: r?.id ? String(r.id) : undefined,
        nama: String(r?.nama || r?.id || 'Tidak dikenal'),
        recipientRole: String(r?.recipientRole || r?.role || 'UNKNOWN').toUpperCase(),
        rawPhone: r?.noHp,
        reason: `Stage '${stageUpper}' tidak terdaftar pada matriks routing bertahap.`
      })),
      diagnostics: [],
      applicantScope: resolvedAppScope,
      applicantSatkerId: resolvedAppSatkerId,
      escalatedToDilmilti: resolvedEscalated,
      source: 'UNSUPPORTED_STAGE'
    };
  }

  const supplied = Array.isArray(params.suppliedRecipients) ? params.suppliedRecipients : [];
  const pegawaiList = Array.isArray(params.pegawaiList) ? params.pegawaiList : [];
  const plhDelegations = Array.isArray(params.plhDelegations) ? params.plhDelegations : [];
  const blockedRecipients: BlockedFonnteRecipient[] = [];
  const diagnostics: UnresolvedScopeDiagnostic[] = [];

  // Map freshest valid single-target phone supplied per id in case store lacks latest edit
  const suppliedPhoneById = new Map<string, string>();
  for (const r of supplied) {
    if (!r || !r.id || !r.noHp) continue;
    const raw = String(r.noHp);
    if (/[,;\n]/.test(raw)) continue;
    const norm = normalizeWhatsAppNumber(raw);
    if (isValidWhatsAppNumber(norm)) {
      suppliedPhoneById.set(String(r.id), norm);
    }
  }

  // Case A: Full server-side relation resolution by (permohonan, stage)
  const hasAuthoritativeApplicant = Boolean(
    params.permohonan?.id &&
      params.permohonan?.pegawaiId &&
      pegawaiList.some(p => p?.id === params.permohonan?.pegawaiId)
  );

  if (hasAuthoritativeApplicant && params.permohonan) {
    const effectivePermohonan: PermohonanCuti = {
      ...params.permohonan,
      ...(params.applicantSatkerId ? { satkerId: params.applicantSatkerId } : {}),
      ...(params.applicantScope ? { scope: params.applicantScope } : {}),
      ...(typeof params.escalatedToDilmilti === 'boolean'
        ? { escalatedToDilmilti: params.escalatedToDilmilti }
        : {})
    };

    const relations = resolveScopedRelationsForPermohonan(
      effectivePermohonan,
      pegawaiList,
      plhDelegations
    );
    const resolvedStageList = buildStageRecipients(
      stageUpper as FonnteWorkflowStage,
      relations,
      { directToPejabatBerwenang: params.directToPejabatBerwenang }
    ).map(item => ({
      ...item,
      noHp: normalizeWhatsAppNumber(item.noHp || '') || suppliedPhoneById.get(item.id) || ''
    }));

    if (stageUpper === 'SUBMITTED' && !relations.hr) {
      diagnostics.push({
        recipientRole: 'HR',
        hrScope:
          relations.applicantScope === 'DILMILTI_V' || relations.escalatedToDilmilti
            ? 'DILMILTI_V'
            : 'SATKER',
        satkerId: relations.applicantSatkerId,
        reason:
          relations.applicantScope === 'SATKER' && !relations.escalatedToDilmilti
            ? `Tidak ada petugas HR Satker (satker_id: ${relations.applicantSatkerId}) yang terdaftar; HR Dilmilti tidak dikirimi karena bukan eskalasi/banding.`
            : 'Tidak ada petugas HR Dilmilti (scope DILMILTI_V) yang terdaftar untuk memverifikasi permohonan.'
      });
    }

    if ((stageUpper === 'HR_APPROVED' || stageUpper === 'VERIFIED') && !relations.atasanLangsung && !relations.pejabatBerwenang) {
      diagnostics.push({
        recipientRole: 'ATASAN_LANGSUNG',
        satkerId: relations.applicantSatkerId,
        reason: 'Atasan Langsung maupun Pejabat Berwenang untuk pemohon ini belum terkonfigurasi.'
      });
    }

    const deduped = deduplicateStageRecipients(resolvedStageList);
    const seenRoleSlots = new Set<string>();
    const roleScopedDeduped: ScopedFonnteRecipient[] = [];
    for (const item of deduped) {
      const roleSlot =
        stageUpper === 'HR_APPROVED' || stageUpper === 'VERIFIED' || stageUpper === 'SUPERVISOR_APPROVED'
          ? (item.recipientRole === 'PEMOHON' ? 'PEMOHON' : 'PROCESSOR_NEXT')
          : (item.recipientRole === 'PLH' ? 'PEJABAT_OR_PLH' : item.recipientRole);
      if (seenRoleSlots.has(roleSlot)) continue;
      seenRoleSlots.add(roleSlot);
      roleScopedDeduped.push(item);
    }

    const allowedIds = new Set(roleScopedDeduped.map(x => `${x.recipientRole}:${x.id}`));

    for (const s of supplied) {
      const sRole = String(s?.recipientRole || s?.role || 'PENERIMA').trim().toUpperCase();
      const sId = s?.id ? String(s.id) : '';
      if (!sId || !allowedIds.has(`${sRole}:${sId}`)) {
        blockedRecipients.push({
          id: sId || undefined,
          nama: String(s?.nama || sId || 'Penerima'),
          recipientRole: sRole,
          rawPhone: s?.noHp,
          reason: `Penerima berada di luar cakupan relasi aktif (${effectivePermohonan.id}, ${stageUpper}, scope ${relations.applicantScope}:${relations.applicantSatkerId}) dan diblokir.`
        });
      }
    }

    return {
      policyValid: true,
      allowedRecipients: roleScopedDeduped.slice(0, policy.maxTotal),
      blockedRecipients,
      diagnostics,
      applicantScope: relations.applicantScope,
      applicantSatkerId: relations.applicantSatkerId,
      escalatedToDilmilti: relations.escalatedToDilmilti,
      source: 'SERVER_RELATIONS'
    };
  }

  // Case B: Server store lacks full pegawai directory -> clamp strictly per STAGE_POLICY_MATRIX + HR scope separation
  const allowedSet = new Set<string>(policy.allowedRoles);
  const usedRoleSlots = new Set<string>();
  const acceptedCandidates: ScopedFonnteRecipient[] = [];
  const expectedHrScope: HrScope =
    resolvedAppScope === 'DILMILTI_V' || resolvedEscalated ? 'DILMILTI_V' : 'SATKER';

  for (const r of supplied) {
    if (!r || typeof r !== 'object') continue;
    const rawName = String(r.nama || r.id || 'Penerima');
    const recRole = String(r.recipientRole || r.role || 'PENERIMA').trim().toUpperCase();
    const rawPhone = String(r.noHp || '').trim();
    const storedPegawai = r.id ? pegawaiList.find(p => p?.id === String(r.id)) : undefined;

    if (/[,;\n]/.test(rawPhone)) {
      blockedRecipients.push({
        id: r.id ? String(r.id) : undefined,
        nama: rawName,
        recipientRole: recRole,
        rawPhone,
        reason: 'Multi-nomor/broadcast dipisahkan koma dilarang keras.'
      });
      continue;
    }

    if (!allowedSet.has(recRole)) {
      blockedRecipients.push({
        id: r.id ? String(r.id) : undefined,
        nama: rawName,
        recipientRole: recRole,
        rawPhone,
        reason: `Peran '${recRole}' tidak diizinkan pada tahap '${stageUpper}'.`
      });
      continue;
    }

    // Enforce HR Scope separation even in Case B
    const candidateScope = storedPegawai
      ? resolvePegawaiHrScope(storedPegawai)
      : r.hrScope === 'SATKER' || r.hrScope === 'DILMILTI_V'
      ? (r.hrScope as HrScope)
      : resolvePegawaiHrScope({ role: r.role, satkerId: r.satkerId });
    const candidateSatker = storedPegawai
      ? extractSatkerId(storedPegawai)
      : normalizeSatkerId(r.satkerId) || 'DILMILTI_V';

    if (recRole === 'HR') {
      if (candidateScope !== expectedHrScope) {
        blockedRecipients.push({
          id: r.id ? String(r.id) : undefined,
          nama: rawName,
          recipientRole: recRole,
          rawPhone,
          hrScope: candidateScope,
          satkerId: candidateSatker,
          reason:
            resolvedAppScope === 'SATKER' && !resolvedEscalated
              ? `Pemohon dari satker ${resolvedAppSatkerId} hanya dirutekan ke HR Satker terkait (bukan HR Dilmilti tanpa flag eskalasi).`
              : `Pemohon scope ${resolvedAppScope} tidak boleh dirutekan ke HR scope ${candidateScope}.`
        });
        continue;
      }
      if (
        expectedHrScope === 'SATKER' &&
        candidateSatker &&
        resolvedAppSatkerId &&
        candidateSatker !== resolvedAppSatkerId
      ) {
        blockedRecipients.push({
          id: r.id ? String(r.id) : undefined,
          nama: rawName,
          recipientRole: recRole,
          rawPhone,
          hrScope: candidateScope,
          satkerId: candidateSatker,
          reason: `Diblokir lintas satker: HR Satker ${candidateSatker} tidak berwenang atas pemohon satker ${resolvedAppSatkerId}.`
        });
        continue;
      }
    }

    const slotKey =
      stageUpper === 'HR_APPROVED' || stageUpper === 'VERIFIED' || stageUpper === 'SUPERVISOR_APPROVED'
        ? (recRole === 'PEMOHON' ? 'PEMOHON' : 'PROCESSOR_NEXT')
        : (recRole === 'PLH' ? 'PEJABAT_OR_PLH' : recRole);

    if (usedRoleSlots.has(slotKey)) {
      blockedRecipients.push({
        id: r.id ? String(r.id) : undefined,
        nama: rawName,
        recipientRole: recRole,
        rawPhone,
        reason: `Anti-broadcast: maksimal 1 penerima untuk peran ${recRole} pada tahap ${stageUpper}.`
      });
      continue;
    }

    if (acceptedCandidates.length >= policy.maxTotal) {
      blockedRecipients.push({
        id: r.id ? String(r.id) : undefined,
        nama: rawName,
        recipientRole: recRole,
        rawPhone,
        reason: `Batas maksimal penerima (${policy.maxTotal}) untuk tahap ${stageUpper} telah tercapai.`
      });
      continue;
    }

    const resolvedPhone = normalizeWhatsAppNumber(rawPhone || storedPegawai?.noHp || '');

    usedRoleSlots.add(slotKey);
    acceptedCandidates.push({
      id: r.id ? String(r.id) : `${recRole}-${acceptedCandidates.length + 1}`,
      nama: rawName,
      role: r.role || storedPegawai?.role,
      recipientRole: recRole as FonnteRecipientRole,
      noHp: resolvedPhone,
      hrScope: candidateScope,
      satkerId: candidateSatker
    });
  }

  const deduped = deduplicateStageRecipients(acceptedCandidates);
  return {
    policyValid: true,
    allowedRecipients: deduped,
    blockedRecipients,
    diagnostics,
    applicantScope: resolvedAppScope,
    applicantSatkerId: resolvedAppSatkerId,
    escalatedToDilmilti: resolvedEscalated,
    source: 'STAGE_MATRIX_POLICY'
  };
}
