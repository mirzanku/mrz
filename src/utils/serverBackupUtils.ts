import crypto from 'crypto';
import {
  BackupDryRunResult,
  BackupRecordCounts,
  FonnteConfigPublic,
  FonnteDispatchLog,
  InstansiConfig,
  LogAktivitas,
  NumberingFormatConfig,
  PlhDelegation,
  VerifiedBackupDataPayload,
  VerifiedBackupMetadata,
  VerifiedBackupPackage
} from '../types';
import { formatDateTimeWita, formatDateWita } from './fonnteFormatting';
import { computeAnnualLeaveBalance } from './leaveBalanceUtils';

const SECRET_KEYS = new Set([
  'password',
  'pin',
  'secret',
  'apiToken',
  'token',
  'accessToken',
  'refreshToken',
  'dbPass',
  'dbPassword',
  'mysqlPassword',
  'FONNTE_API_TOKEN'
]);

/**
 * Deterministic canonical JSON stringify so SHA-256 checksums are stable across runtimes.
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(item => (item === undefined ? 'null' : stableStringify(item))).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter(k => obj[k] !== undefined)
    .sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(obj[k])).join(',') + '}';
}

export function computeBackupChecksum(data: unknown): string {
  return crypto.createHash('sha256').update(stableStringify(data), 'utf8').digest('hex');
}

export function verifyBackupChecksum(expectedHex: unknown, data: unknown): boolean {
  if (typeof expectedHex !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedHex.trim())) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex.trim().toLowerCase(), 'hex');
  const actualBuf = Buffer.from(computeBackupChecksum(data), 'hex');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function scrubSecretsFromText(input: unknown, rawSecrets: string[] = []): string {
  let str = typeof input === 'string' ? input : '';
  if (!str) return str;
  for (const s of rawSecrets) {
    const clean = (s || '').trim();
    if (clean.length >= 4) {
      str = str.split(clean).join('[REDACTED]');
    }
  }
  // Redact Authorization headers if accidentally logged
  str = str.replace(/(Authorization\s*[:=]\s*["']?)[^\s"',}]+(["']?)/gi, '$1[REDACTED]$2');
  return str;
}

export function sanitizePegawaiForBackup(p: any): any {
  if (!p || typeof p !== 'object') return p;
  const clone: Record<string, any> = {};
  for (const [k, v] of Object.entries(p)) {
    if (SECRET_KEYS.has(k)) continue;
    clone[k] = v;
  }
  return clone;
}

export function extractSaldoCutiRecords(pegawaiList: any[]): VerifiedBackupDataPayload['saldoCuti'] {
  return (Array.isArray(pegawaiList) ? pegawaiList : [])
    .filter(p => p && typeof p === 'object' && p.id)
    .map(p => {
      const kuota = p.kuotaCuti && typeof p.kuotaCuti === 'object'
        ? { ...p.kuotaCuti }
        : { tahunIni: 12, tahunLalu: 0, tahunSebelumnya: 0, terpakai: 0 };

      if (kuota.skPenangguhan && typeof kuota.skPenangguhan === 'object') {
        kuota.skPenangguhan = {
          ...kuota.skPenangguhan,
          ...(kuota.skPenangguhan.tanggalSk
            ? { tanggalSkWita: formatDateWita(kuota.skPenangguhan.tanggalSk) }
            : {})
        };
      }

      const summary = computeAnnualLeaveBalance(kuota);
      return {
        pegawaiId: String(p.id),
        nipNrp: String(p.nipNrp || ''),
        nama: String(p.nama || ''),
        jabatan: String(p.jabatan || ''),
        role: String(p.role || ''),
        kuotaCuti: kuota,
        ringkasanFifo: {
          sumberN1: summary.sumberN1,
          hakN1Diakui: summary.diakuiN1,
          terpakaiN1: summary.terpakaiN1,
          terpakaiN: summary.terpakaiN,
          sisaN1: summary.sisaN1,
          sisaN: summary.sisaN,
          sisaTotal: summary.sisaTotal
        }
      };
    });
}

export function sanitizeFonnteLogsForBackup(
  logs: any[],
  rawSecrets: string[] = []
): FonnteDispatchLog[] {
  return (Array.isArray(logs) ? logs : [])
    .filter(entry => entry && typeof entry === 'object')
    .map(entry => {
      const ts = entry.timestamp || new Date().toISOString();
      const copy: Record<string, any> = {
        ...entry,
        timestamp: ts,
        timestampWita: entry.timestampWita || formatDateWita(ts),
        timestampDisplayWita: entry.timestampDisplayWita || formatDateTimeWita(ts)
      };
      // Do not export raw phone if masked phone exists; redact secrets from log text fields
      delete copy.targetPhoneNormalized;
      if (copy.rawResponse) {
        copy.rawResponse = scrubSecretsFromText(copy.rawResponse, rawSecrets);
      }
      if (copy.errorMessage) {
        copy.errorMessage = scrubSecretsFromText(copy.errorMessage, rawSecrets);
      }
      if (copy.messagePreview) {
        copy.messagePreview = scrubSecretsFromText(copy.messagePreview, rawSecrets);
      }
      return copy as FonnteDispatchLog;
    });
}

export function sanitizeNonSecretConfig(input: {
  instansiConfig?: Partial<InstansiConfig> | null;
  numberingConfig?: Partial<NumberingFormatConfig> | null;
  plhDelegations?: PlhDelegation[] | null;
  fonnteConfig: FonnteConfigPublic | {
    enabled: boolean;
    hasToken: boolean;
    maskedToken: string;
    tokenSource: 'env' | 'store' | 'none';
    endpoint: string;
    countryCode: string;
    delay: string;
    events: Record<string, boolean>;
    templates: Record<string, string>;
    updatedAt?: string;
  };
}): VerifiedBackupDataPayload['konfigurasi'] {
  const cleanObj = (obj: any): Record<string, any> => {
    if (!obj || typeof obj !== 'object') return {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SECRET_KEYS.has(k)) continue;
      out[k] = v;
    }
    return out;
  };

  const fc = input.fonnteConfig;
  const safeFonnte: FonnteConfigPublic = {
    enabled: Boolean(fc.enabled),
    hasToken: Boolean(fc.hasToken),
    maskedToken: typeof fc.maskedToken === 'string' ? fc.maskedToken : '',
    tokenSource: fc.tokenSource || 'none',
    endpoint: String(fc.endpoint || 'https://api.fonnte.com/send'),
    countryCode: String(fc.countryCode || '62'),
    delay: String(fc.delay || '2'),
    events: fc.events as FonnteConfigPublic['events'],
    templates: fc.templates as FonnteConfigPublic['templates'],
    updatedAt: fc.updatedAt
  };

  return {
    instansiConfig: cleanObj(input.instansiConfig) as Partial<InstansiConfig>,
    numberingConfig: cleanObj(input.numberingConfig) as Partial<NumberingFormatConfig>,
    plhDelegations: Array.isArray(input.plhDelegations) ? input.plhDelegations : [],
    fonnteConfig: safeFonnte
  };
}

export function buildVerifiedBackupPackage(params: {
  permohonan: any[];
  pegawai: any[];
  instansiConfig?: Partial<InstansiConfig> | null;
  numberingConfig?: Partial<NumberingFormatConfig> | null;
  plhDelegations?: PlhDelegation[] | null;
  fonntePublicConfig: FonnteConfigPublic | {
    enabled: boolean;
    hasToken: boolean;
    maskedToken: string;
    tokenSource: 'env' | 'store' | 'none';
    endpoint: string;
    countryCode: string;
    delay: string;
    events: Record<string, boolean>;
    templates: Record<string, string>;
    updatedAt?: string;
  };
  fonnteLogs: any[];
  auditTrail: LogAktivitas[];
  exportedBy: { id: string; nama: string; role: string };
  rawSecretsToScrub?: string[];
  now?: Date;
}): VerifiedBackupPackage {
  const now = params.now || new Date();
  const safePegawai = (Array.isArray(params.pegawai) ? params.pegawai : []).map(sanitizePegawaiForBackup);
  const saldoCuti = extractSaldoCutiRecords(safePegawai);
  const permohonan = Array.isArray(params.permohonan) ? params.permohonan : [];
  const plhDelegations = Array.isArray(params.plhDelegations) ? params.plhDelegations : [];
  const fonnteLogs = sanitizeFonnteLogsForBackup(params.fonnteLogs, params.rawSecretsToScrub);
  const auditTrail = Array.isArray(params.auditTrail) ? params.auditTrail : [];

  const data: VerifiedBackupDataPayload = {
    permohonan,
    saldoCuti,
    pegawai: safePegawai,
    konfigurasi: sanitizeNonSecretConfig({
      instansiConfig: params.instansiConfig,
      numberingConfig: params.numberingConfig,
      plhDelegations,
      fonnteConfig: params.fonntePublicConfig
    }),
    fonnteLogs,
    auditTrail
  };

  const counts: BackupRecordCounts = {
    permohonan: permohonan.length,
    saldoCuti: saldoCuti.length,
    pegawai: safePegawai.length,
    plhDelegations: plhDelegations.length,
    fonnteLogs: fonnteLogs.length,
    auditTrail: auditTrail.length
  };

  const metadata: VerifiedBackupMetadata = {
    format: 'LOSARI_VERIFIED_BACKUP',
    schemaVersion: '2.0',
    app: 'LOSARI DILMILTI V MAKASSAR',
    domain: 'cuti.dilmilti-makassar.go.id',
    timezone: 'Asia/Makassar',
    exportedAtIso: now.toISOString(),
    exportedAtWita: formatDateWita(now),
    exportedAtDisplayWita: formatDateTimeWita(now),
    exportedBy: params.exportedBy,
    checksumAlgorithm: 'SHA-256',
    checksum: computeBackupChecksum(data),
    counts
  };

  return { metadata, data };
}

function inspectForRawSecrets(obj: unknown, pathPrefix = ''): string[] {
  const hits: string[] = [];
  if (!obj || typeof obj !== 'object') return hits;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => {
      if (idx < 100) hits.push(...inspectForRawSecrets(item, `${pathPrefix}[${idx}]`));
    });
    return hits;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const fullPath = pathPrefix ? `${pathPrefix}.${k}` : k;
    if (SECRET_KEYS.has(k) && typeof v === 'string' && v.trim() !== '' && !v.includes('••')) {
      hits.push(fullPath);
    } else if (v && typeof v === 'object') {
      hits.push(...inspectForRawSecrets(v, fullPath));
    }
  }
  return hits;
}

export function extractBackupObject(rawInput: any): any {
  if (!rawInput || typeof rawInput !== 'object') return null;
  if (rawInput.backup && typeof rawInput.backup === 'object') {
    return rawInput.backup;
  }
  return rawInput;
}

export function validateBackupPackage(
  rawInput: any,
  currentCounts: BackupRecordCounts
): BackupDryRunResult {
  const pkg = extractBackupObject(rawInput);
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!pkg || typeof pkg !== 'object') {
    return {
      success: false,
      valid: false,
      schemaValid: false,
      checksumValid: false,
      secretHygieneValid: true,
      currentCounts,
      errors: ['File atau payload JSON bukan objek paket backup yang valid.'],
      warnings: [],
      message: 'Validasi gagal: format JSON tidak valid.'
    };
  }

  const metadata = pkg.metadata;
  const data = pkg.data;

  if (!metadata || typeof metadata !== 'object') {
    errors.push('Objek "metadata" tidak ditemukan pada paket backup.');
  } else {
    if (metadata.format !== 'LOSARI_VERIFIED_BACKUP') {
      errors.push('Format paket tidak dikenali (metadata.format harus "LOSARI_VERIFIED_BACKUP").');
    }
    if (metadata.schemaVersion !== '2.0') {
      errors.push(`Versi skema "${String(metadata.schemaVersion || '-')}" tidak didukung (harus "2.0").`);
    }
    if (typeof metadata.exportedAtWita !== 'string' || !/^\d{2}-\d{2}-\d{4}$/.test(metadata.exportedAtWita)) {
      errors.push('Metadata tanggal WITA (metadata.exportedAtWita) harus berformat DD-MM-YYYY.');
    }
    if (metadata.checksumAlgorithm !== 'SHA-256') {
      errors.push('Algoritma checksum wajib "SHA-256".');
    }
    if (typeof metadata.checksum !== 'string' || !/^[a-f0-9]{64}$/i.test(metadata.checksum)) {
      errors.push('Metadata checksum SHA-256 tidak ditemukan atau formatnya tidak valid.');
    }
  }

  if (!data || typeof data !== 'object') {
    errors.push('Objek "data" tidak ditemukan pada paket backup.');
  } else {
    if (!Array.isArray(data.permohonan)) {
      errors.push('Field "data.permohonan" harus berupa array.');
    } else {
      data.permohonan.forEach((p: any, i: number) => {
        if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id.trim()) {
          errors.push(`data.permohonan[${i}] tidak memiliki ID yang valid.`);
        } else if (typeof p.pegawaiId !== 'string' || !p.pegawaiId.trim()) {
          errors.push(`data.permohonan[${i}] (${p.id}) tidak memiliki pegawaiId.`);
        } else if (typeof p.status !== 'string' || !p.status.trim()) {
          errors.push(`data.permohonan[${i}] (${p.id}) tidak memiliki status.`);
        }
      });
    }

    if (!Array.isArray(data.saldoCuti)) {
      errors.push('Field "data.saldoCuti" harus berupa array.');
    } else {
      data.saldoCuti.forEach((s: any, i: number) => {
        if (!s || typeof s !== 'object' || typeof s.pegawaiId !== 'string' || !s.pegawaiId.trim()) {
          errors.push(`data.saldoCuti[${i}] tidak memiliki pegawaiId.`);
        } else if (!s.kuotaCuti || typeof s.kuotaCuti !== 'object') {
          errors.push(`data.saldoCuti[${i}] (${s.pegawaiId}) tidak memiliki objek kuotaCuti.`);
        } else {
          const { tahunIni, tahunLalu, terpakai } = s.kuotaCuti;
          if (typeof tahunIni !== 'number' || tahunIni < 0 || typeof tahunLalu !== 'number' || tahunLalu < 0 || typeof terpakai !== 'number' || terpakai < 0) {
            errors.push(`data.saldoCuti[${i}] (${s.pegawaiId}) memiliki nilai kuota negatif atau bukan angka.`);
          }
        }
      });
    }

    if (data.pegawai !== undefined && !Array.isArray(data.pegawai)) {
      errors.push('Field "data.pegawai" harus berupa array.');
    }
    if (!data.konfigurasi || typeof data.konfigurasi !== 'object') {
      errors.push('Field "data.konfigurasi" harus berupa objek konfigurasi non-rahasia.');
    }
    if (!Array.isArray(data.fonnteLogs)) {
      errors.push('Field "data.fonnteLogs" harus berupa array.');
    }
    if (data.auditTrail !== undefined && !Array.isArray(data.auditTrail)) {
      errors.push('Field "data.auditTrail" harus berupa array.');
    }
  }

  const schemaValid = errors.length === 0;
  const checksumValid = Boolean(data && metadata?.checksum && verifyBackupChecksum(metadata.checksum, data));
  if (!checksumValid && metadata?.checksum && data) {
    errors.push('Verifikasi checksum SHA-256 GAGAL: isi data backup tidak cocok dengan checksum (file mungkin rusak atau telah dimodifikasi).');
  }

  const rawSecretPaths = data ? inspectForRawSecrets(data) : [];
  const secretHygieneValid = rawSecretPaths.length === 0;
  if (!secretHygieneValid) {
    warnings.push(
      `Terdeteksi field kredensial mentah pada payload (${rawSecretPaths.slice(0, 3).join(', ')}). Nilai kredensial mentah tidak akan diimpor demi keamanan.`
    );
  }

  const incomingCounts: BackupRecordCounts | undefined = data && typeof data === 'object'
    ? {
        permohonan: Array.isArray(data.permohonan) ? data.permohonan.length : 0,
        saldoCuti: Array.isArray(data.saldoCuti) ? data.saldoCuti.length : 0,
        pegawai: Array.isArray(data.pegawai) ? data.pegawai.length : 0,
        plhDelegations: Array.isArray(data.konfigurasi?.plhDelegations) ? data.konfigurasi.plhDelegations.length : 0,
        fonnteLogs: Array.isArray(data.fonnteLogs) ? data.fonnteLogs.length : 0,
        auditTrail: Array.isArray(data.auditTrail) ? data.auditTrail.length : 0
      }
    : undefined;

  if (incomingCounts && currentCounts.permohonan > incomingCounts.permohonan) {
    warnings.push(
      `Jumlah permohonan pada file backup (${incomingCounts.permohonan}) lebih sedikit daripada data aktif di server (${currentCounts.permohonan}). Server akan mencadangkan data aktif secara otomatis sebelum restore.`
    );
  }
  if (incomingCounts && incomingCounts.permohonan === 0 && incomingCounts.saldoCuti === 0) {
    warnings.push('Paket backup ini berisi 0 permohonan dan 0 saldo cuti.');
  }

  const valid = schemaValid && checksumValid && errors.length === 0;
  const message = valid
    ? `Validasi & verifikasi checksum SHA-256 BERHASIL (${incomingCounts?.permohonan || 0} permohonan, ${incomingCounts?.saldoCuti || 0} saldo cuti, ${incomingCounts?.fonnteLogs || 0} log Fonnte). Siap untuk restore aman.`
    : errors[0] || 'Validasi paket backup gagal.';

  return {
    success: valid,
    valid,
    schemaValid,
    checksumValid,
    secretHygieneValid,
    metadataSummary: metadata && typeof metadata === 'object'
      ? {
          format: metadata.format,
          schemaVersion: metadata.schemaVersion,
          app: metadata.app,
          domain: metadata.domain,
          exportedAtWita: metadata.exportedAtWita,
          exportedAtDisplayWita: metadata.exportedAtDisplayWita,
          exportedBy: metadata.exportedBy,
          checksumAlgorithm: metadata.checksumAlgorithm,
          checksum: metadata.checksum,
          counts: metadata.counts
        }
      : undefined,
    incomingCounts,
    currentCounts,
    errors,
    warnings,
    message
  };
}
