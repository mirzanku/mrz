import { KuotaCuti, RincianPotongKuota, SkPenangguhanConfig } from '../types';

export const MAX_AUTO_CARRYOVER_N1 = 6;

export const DEFAULT_KUOTA_CUTI: KuotaCuti = {
  tahunIni: 12,
  tahunLalu: 6,
  tahunSebelumnya: 0,
  terpakai: 0
};

export interface AnnualLeaveBalance {
  hakN: number;
  rawSisaN1: number;
  diakuiN1: number;
  hakN2: number;
  terpakaiN1: number;
  terpakaiN: number;
  terpakaiTotal: number;
  sisaN1: number;
  sisaN: number;
  totalHak: number;
  sisaTotal: number;
  hasActiveSk: boolean;
  sumberN1: 'OTOMATIS' | 'SK_PENANGGUHAN';
  sumberN1Label: string;
  sumberN1ShortLabel: string;
  isClampedByRealBalance: boolean;
  isAutoCappedAt6: boolean;
  clampKeSisaRiil: boolean;
  skPenangguhan?: SkPenangguhanConfig;
  skHariDiminta: number;
  skTanggalFormatted: string;
}

const toNonNegInt = (val: unknown, fallback = 0): number => {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.floor(num);
};

export const formatTanggalSk = (tanggal?: string): string => {
  if (!tanggal || !tanggal.trim()) return '';
  const clean = tanggal.trim();
  const parsed = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return clean;
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

export const hasActiveSkPenangguhan = (sk?: SkPenangguhanConfig): boolean => {
  if (!sk || !sk.aktif) return false;
  const nomor = (sk.nomorSk || '').trim();
  const hari = toNonNegInt(sk.jumlahHari, 0);
  return nomor.length > 0 && hari > 0;
};

/**
 * Single source of truth for conditional N-1 carry-over + FIFO bucket balance calculation.
 *
 * Rules:
 * 1. Without active SK Penangguhan: diakuiN1 = min(sisa_tahun_lalu, 6).
 * 2. With active SK Penangguhan: diakuiN1 = jumlahHari SK (clamped to sisa_tahun_lalu when clampKeSisaRiil !== false).
 * 3. Deduction order is FIFO: N-1 bucket is consumed first, then N bucket.
 * 4. If explicit terpakaiN1/terpakaiN are absent (legacy data), split legacy `terpakai` using FIFO against diakuiN1.
 */
export const computeAnnualLeaveBalance = (kuotaInput?: KuotaCuti | null): AnnualLeaveBalance => {
  const kuota = kuotaInput || DEFAULT_KUOTA_CUTI;
  const hakN = toNonNegInt(kuota.tahunIni, 12);
  const rawSisaN1 = toNonNegInt(kuota.tahunLalu, 0);
  const hakN2 = toNonNegInt(kuota.tahunSebelumnya, 0);
  const sk = kuota.skPenangguhan;
  const activeSk = hasActiveSkPenangguhan(sk);
  const clampKeSisaRiil = sk?.clampKeSisaRiil !== false;
  const skHariDiminta = activeSk ? toNonNegInt(sk?.jumlahHari, 0) : 0;
  const skTanggalFormatted = activeSk ? formatTanggalSk(sk?.tanggalSk) : '';

  let diakuiN1: number;
  let isClampedByRealBalance = false;
  let isAutoCappedAt6 = false;
  let sumberN1: 'OTOMATIS' | 'SK_PENANGGUHAN';
  let sumberN1Label: string;
  let sumberN1ShortLabel: string;

  if (activeSk && sk) {
    sumberN1 = 'SK_PENANGGUHAN';
    if (clampKeSisaRiil && skHariDiminta > rawSisaN1) {
      diakuiN1 = rawSisaN1;
      isClampedByRealBalance = true;
    } else {
      diakuiN1 = skHariDiminta;
    }
    const cleanNomor = sk.nomorSk.trim();
    sumberN1Label = `SK Penangguhan No. ${cleanNomor}${skTanggalFormatted ? ` (${skTanggalFormatted})` : ''}`;
    sumberN1ShortLabel = `SK No. ${cleanNomor}`;
  } else {
    sumberN1 = 'OTOMATIS';
    diakuiN1 = Math.min(rawSisaN1, MAX_AUTO_CARRYOVER_N1);
    isAutoCappedAt6 = rawSisaN1 > MAX_AUTO_CARRYOVER_N1;
    sumberN1Label = 'Otomatis maks. 6 hari';
    sumberN1ShortLabel = 'Otomatis maks. 6 hr';
  }

  let terpakaiN1: number;
  let terpakaiN: number;

  if (
    typeof kuota.terpakaiN1 === 'number' &&
    typeof kuota.terpakaiN === 'number' &&
    Number.isFinite(kuota.terpakaiN1) &&
    Number.isFinite(kuota.terpakaiN)
  ) {
    terpakaiN1 = toNonNegInt(kuota.terpakaiN1, 0);
    terpakaiN = toNonNegInt(kuota.terpakaiN, 0);
  } else {
    const legacyTerpakai = toNonNegInt(kuota.terpakai, 0);
    terpakaiN1 = Math.min(diakuiN1, legacyTerpakai);
    terpakaiN = Math.max(0, legacyTerpakai - terpakaiN1);
  }

  const terpakaiTotal = terpakaiN1 + terpakaiN;
  const sisaN1 = Math.max(0, diakuiN1 - terpakaiN1);
  const sisaN = Math.max(0, hakN - terpakaiN);
  const totalHak = hakN + diakuiN1;
  const sisaTotal = sisaN1 + sisaN;

  return {
    hakN,
    rawSisaN1,
    diakuiN1,
    hakN2,
    terpakaiN1,
    terpakaiN,
    terpakaiTotal,
    sisaN1,
    sisaN,
    totalHak,
    sisaTotal,
    hasActiveSk: activeSk,
    sumberN1,
    sumberN1Label,
    sumberN1ShortLabel,
    isClampedByRealBalance,
    isAutoCappedAt6,
    clampKeSisaRiil,
    skPenangguhan: activeSk ? sk : kuota.skPenangguhan,
    skHariDiminta,
    skTanggalFormatted
  };
};

/**
 * Preview FIFO deduction split without mutating quota.
 */
export const previewFifoSplit = (
  kuotaInput: KuotaCuti | null | undefined,
  jumlahHari: number
): RincianPotongKuota => {
  const days = toNonNegInt(jumlahHari, 0);
  const balance = computeAnnualLeaveBalance(kuotaInput);
  const dariN1 = Math.min(balance.sisaN1, days);
  const dariN = Math.max(0, days - dariN1);

  return {
    dariN1,
    dariN,
    sumberN1: balance.sumberN1,
    ...(balance.hasActiveSk && balance.skPenangguhan?.nomorSk
      ? {
          nomorSkPenangguhan: balance.skPenangguhan.nomorSk.trim(),
          tanggalSkPenangguhan: balance.skPenangguhan.tanggalSk || undefined
        }
      : {})
  };
};

/**
 * Atomically deduct annual leave days using FIFO (N-1 first, then N).
 * Keeps legacy `terpakai` synchronized with `terpakaiN1 + terpakaiN`.
 */
export const allocateFifoDeduction = (
  kuotaInput: KuotaCuti | null | undefined,
  jumlahHari: number
): { nextKuota: KuotaCuti; rincian: RincianPotongKuota } => {
  const base = kuotaInput || DEFAULT_KUOTA_CUTI;
  const balance = computeAnnualLeaveBalance(base);
  const rincian = previewFifoSplit(base, jumlahHari);

  const nextTerpakaiN1 = balance.terpakaiN1 + rincian.dariN1;
  const nextTerpakaiN = balance.terpakaiN + rincian.dariN;
  const nextTerpakaiTotal = nextTerpakaiN1 + nextTerpakaiN;

  return {
    nextKuota: {
      ...base,
      terpakaiN1: nextTerpakaiN1,
      terpakaiN: nextTerpakaiN,
      terpakai: nextTerpakaiTotal
    },
    rincian
  };
};

/**
 * Rollback annual leave days back to their original buckets (`dariN1` and `dariN`).
 * When a legacy record has no `rincianPotongKuota` snapshot, return reverse-FIFO (N first, then N-1)
 * so bucket usage stays non-negative and consistent.
 */
export const rollbackFifoDeduction = (
  kuotaInput: KuotaCuti | null | undefined,
  jumlahHari: number,
  snapshot?: RincianPotongKuota
): { nextKuota: KuotaCuti; returned: { dariN1: number; dariN: number } } => {
  const base = kuotaInput || DEFAULT_KUOTA_CUTI;
  const balance = computeAnnualLeaveBalance(base);
  const days = toNonNegInt(jumlahHari, 0);

  let rawReturnN1: number;
  let rawReturnN: number;

  if (snapshot && (typeof snapshot.dariN1 === 'number' || typeof snapshot.dariN === 'number')) {
    rawReturnN1 = toNonNegInt(snapshot.dariN1, 0);
    rawReturnN = toNonNegInt(snapshot.dariN, 0);
  } else {
    rawReturnN = Math.min(balance.terpakaiN, days);
    rawReturnN1 = Math.max(0, days - rawReturnN);
  }

  let dariN1 = Math.min(balance.terpakaiN1, rawReturnN1);
  let dariN = Math.min(balance.terpakaiN, rawReturnN);

  // If snapshot total exceeds one clamped bucket due to prior manual edits, safely recover remaining from the other bucket
  const targetTotal = Math.min(balance.terpakaiTotal, rawReturnN1 + rawReturnN);
  const deficit = targetTotal - (dariN1 + dariN);
  if (deficit > 0) {
    const extraFromN = Math.min(Math.max(0, balance.terpakaiN - dariN), deficit);
    dariN += extraFromN;
    const extraFromN1 = Math.min(Math.max(0, balance.terpakaiN1 - dariN1), deficit - extraFromN);
    dariN1 += extraFromN1;
  }

  const nextTerpakaiN1 = Math.max(0, balance.terpakaiN1 - dariN1);
  const nextTerpakaiN = Math.max(0, balance.terpakaiN - dariN);
  const nextTerpakaiTotal = nextTerpakaiN1 + nextTerpakaiN;

  return {
    nextKuota: {
      ...base,
      terpakaiN1: nextTerpakaiN1,
      terpakaiN: nextTerpakaiN,
      terpakai: nextTerpakaiTotal
    },
    returned: { dariN1, dariN }
  };
};

export const formatFifoDeductionText = (rincian: { dariN1: number; dariN: number }): string => {
  const parts: string[] = [];
  if (rincian.dariN1 > 0) parts.push(`N-1: ${rincian.dariN1} hr`);
  if (rincian.dariN > 0) parts.push(`N: ${rincian.dariN} hr`);
  return parts.length > 0 ? parts.join(', ') : '0 hr';
};

/**
 * Normalizes KuotaCuti when saving from HR/Admin form, keeping `terpakai` consistent with FIFO buckets.
 * When `skPenangguhan` is disabled or emptied, keeps bucket counts valid without wiping existing history.
 */
export const normalizeKuotaCutiForSave = (kuota: KuotaCuti): KuotaCuti => {
  const hakN = toNonNegInt(kuota.tahunIni, 12);
  const tahunLalu = toNonNegInt(kuota.tahunLalu, 0);
  const tahunSebelumnya = toNonNegInt(kuota.tahunSebelumnya, 0);
  const skRaw = kuota.skPenangguhan;
  const skClean: SkPenangguhanConfig | undefined = skRaw
    ? {
        aktif: Boolean(skRaw.aktif),
        nomorSk: (skRaw.nomorSk || '').trim(),
        tanggalSk: (skRaw.tanggalSk || '').trim(),
        jumlahHari: toNonNegInt(skRaw.jumlahHari, 0),
        clampKeSisaRiil: skRaw.clampKeSisaRiil !== false,
        ...(skRaw.catatan?.trim() ? { catatan: skRaw.catatan.trim() } : {})
      }
    : undefined;

  const hasExplicitBuckets =
    typeof kuota.terpakaiN1 === 'number' &&
    typeof kuota.terpakaiN === 'number' &&
    Number.isFinite(kuota.terpakaiN1) &&
    Number.isFinite(kuota.terpakaiN);

  const terpakaiTotalInput = toNonNegInt(kuota.terpakai, 0);
  const nextBase: KuotaCuti = {
    tahunIni: hakN,
    tahunLalu,
    tahunSebelumnya,
    terpakai: hasExplicitBuckets
      ? toNonNegInt(kuota.terpakaiN1, 0) + toNonNegInt(kuota.terpakaiN, 0)
      : terpakaiTotalInput,
    ...(hasExplicitBuckets
      ? {
          terpakaiN1: toNonNegInt(kuota.terpakaiN1, 0),
          terpakaiN: toNonNegInt(kuota.terpakaiN, 0)
        }
      : {}),
    ...(skClean ? { skPenangguhan: skClean } : {})
  };

  // Re-sync explicit buckets if total terpakai was edited directly in legacy numeric input
  if (hasExplicitBuckets) {
    const bucketSum = toNonNegInt(kuota.terpakaiN1, 0) + toNonNegInt(kuota.terpakaiN, 0);
    if (bucketSum !== terpakaiTotalInput) {
      const bal = computeAnnualLeaveBalance({ ...nextBase, terpakaiN1: undefined, terpakaiN: undefined, terpakai: terpakaiTotalInput });
      nextBase.terpakaiN1 = bal.terpakaiN1;
      nextBase.terpakaiN = bal.terpakaiN;
      nextBase.terpakai = terpakaiTotalInput;
    }
  }

  return nextBase;
};
