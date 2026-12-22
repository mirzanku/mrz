import {
  BackupDryRunResult,
  BackupSnapshotInfo,
  InstansiConfig,
  LogAktivitas,
  NumberingFormatConfig,
  Pegawai,
  PermohonanCuti,
  PlhDelegation,
  VerifiedBackupPackage
} from '../types';
import { parseJsonSafe } from './fonnteService';

function buildAdminHeaders(role: string, userId?: string): Record<string, string> {
  return {
    Accept: 'application/json',
    'X-User-Role': role,
    ...(userId ? { 'X-User-Id': userId } : {})
  };
}

export async function syncStateBeforeBackup(params: {
  role: string;
  userId?: string;
  pegawai: Pegawai[];
  permohonan: PermohonanCuti[];
  instansiConfig: InstansiConfig;
  numberingConfig: NumberingFormatConfig;
  plhDelegations: PlhDelegation[];
  activityLogs: LogAktivitas[];
}): Promise<{ success: boolean; message?: string }> {
  const endpointUrl = '/api/backup/sync-state';
  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...buildAdminHeaders(params.role, params.userId)
      },
      body: JSON.stringify({
        pegawai: params.pegawai,
        permohonan: params.permohonan,
        instansiConfig: params.instansiConfig,
        numberingConfig: params.numberingConfig,
        plhDelegations: params.plhDelegations,
        activityLogs: params.activityLogs
      })
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    if (!parsed.ok || !parsed.data?.success) {
      return {
        success: false,
        message: parsed.errorMessage || parsed.data?.message || `Gagal sinkronisasi data server (HTTP ${res.status}).`
      };
    }
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      message: 'Gagal menyinkronkan data ke server: ' + (err?.message || 'Koneksi terputus.')
    };
  }
}

export async function exportVerifiedBackupJson(
  role: string,
  userId?: string
): Promise<{
  success: boolean;
  filename?: string;
  backup?: VerifiedBackupPackage;
  message?: string;
}> {
  const endpointUrl = '/api/backup/export';
  try {
    const res = await fetch(endpointUrl, {
      method: 'GET',
      credentials: 'include',
      headers: buildAdminHeaders(role, userId),
      cache: 'no-store'
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    if (!parsed.ok || !parsed.data?.success || !parsed.data?.backup) {
      return {
        success: false,
        message: parsed.errorMessage || parsed.data?.message || `Gagal mengekspor backup JSON (HTTP ${res.status}).`
      };
    }
    return {
      success: true,
      filename: parsed.data.filename || `losari-backup-${parsed.data.backup?.metadata?.exportedAtWita || 'export'}.json`,
      backup: parsed.data.backup as VerifiedBackupPackage
    };
  } catch (err: any) {
    return {
      success: false,
      message: 'Gagal menghubungi server backup: ' + (err?.message || 'Koneksi terputus.')
    };
  }
}

export async function dryRunValidateBackupJson(
  role: string,
  rawJsonText: string,
  userId?: string
): Promise<BackupDryRunResult> {
  let payload: unknown;
  try {
    payload = JSON.parse(rawJsonText);
  } catch {
    return {
      success: false,
      valid: false,
      schemaValid: false,
      checksumValid: false,
      secretHygieneValid: true,
      errors: ['File yang dipilih bukan JSON yang valid (gagal parsing syntax JSON).'],
      warnings: [],
      message: 'File backup tidak valid: gagal membaca JSON.'
    };
  }

  const endpointUrl = '/api/backup/validate';
  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...buildAdminHeaders(role, userId)
      },
      body: JSON.stringify(payload)
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    if (parsed.data && typeof parsed.data === 'object' && 'schemaValid' in parsed.data) {
      return parsed.data as BackupDryRunResult;
    }
    return {
      success: false,
      valid: false,
      schemaValid: false,
      checksumValid: false,
      secretHygieneValid: false,
      errors: [parsed.errorMessage || `Validasi dry-run gagal (HTTP ${res.status}).`],
      warnings: [],
      message: parsed.errorMessage || `Validasi dry-run gagal (HTTP ${res.status}).`
    };
  } catch (err: any) {
    return {
      success: false,
      valid: false,
      schemaValid: false,
      checksumValid: false,
      secretHygieneValid: false,
      errors: ['Gagal menghubungi endpoint validasi server: ' + (err?.message || 'Koneksi terputus.')],
      warnings: [],
      message: 'Gagal menghubungi server validasi backup.'
    };
  }
}

export async function executeVerifiedBackupRestore(params: {
  role: string;
  userId?: string;
  rawJsonText: string;
}): Promise<{
  success: boolean;
  message: string;
  preRestoreBackupFile?: string;
  restoredCounts?: {
    permohonan: number;
    saldoCuti: number;
    pegawai: number;
    plhDelegations: number;
    fonnteLogs: number;
  };
  restoredData?: {
    permohonan?: PermohonanCuti[];
    pegawai?: Pegawai[];
    instansiConfig?: Partial<InstansiConfig>;
    numberingConfig?: Partial<NumberingFormatConfig>;
    plhDelegations?: PlhDelegation[];
  };
  auditEntry?: LogAktivitas;
}> {
  let parsedFile: unknown;
  try {
    parsedFile = JSON.parse(params.rawJsonText);
  } catch {
    return {
      success: false,
      message: 'File backup bukan JSON yang valid.'
    };
  }

  const endpointUrl = '/api/backup/restore';
  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...buildAdminHeaders(params.role, params.userId)
      },
      body: JSON.stringify({
        confirmOverwrite: true,
        backup: parsedFile
      })
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    if (!parsed.ok || !parsed.data?.success) {
      return {
        success: false,
        message: parsed.data?.message || parsed.errorMessage || `Restore gagal (HTTP ${res.status}).`
      };
    }
    return {
      success: true,
      message: parsed.data.message || 'Restore backup JSON terverifikasi berhasil.',
      preRestoreBackupFile: parsed.data.preRestoreBackupFile,
      restoredCounts: parsed.data.restoredCounts,
      restoredData: parsed.data.restoredData,
      auditEntry: parsed.data.auditEntry
    };
  } catch (err: any) {
    return {
      success: false,
      message: 'Gagal menjalankan restore pada server: ' + (err?.message || 'Koneksi terputus.')
    };
  }
}

export async function fetchBackupSnapshotsAndAudit(
  role: string,
  userId?: string
): Promise<{
  success: boolean;
  snapshots: BackupSnapshotInfo[];
  auditLogs: LogAktivitas[];
  message?: string;
}> {
  const endpointUrl = '/api/backup/snapshots';
  try {
    const res = await fetch(endpointUrl, {
      method: 'GET',
      credentials: 'include',
      headers: buildAdminHeaders(role, userId),
      cache: 'no-store'
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    if (!parsed.ok || !parsed.data?.success) {
      return {
        success: false,
        snapshots: [],
        auditLogs: [],
        message: parsed.errorMessage || parsed.data?.message || `Gagal memuat snapshot server (HTTP ${res.status}).`
      };
    }
    return {
      success: true,
      snapshots: Array.isArray(parsed.data.snapshots) ? (parsed.data.snapshots as BackupSnapshotInfo[]) : [],
      auditLogs: Array.isArray(parsed.data.auditLogs) ? (parsed.data.auditLogs as LogAktivitas[]) : []
    };
  } catch (err: any) {
    return {
      success: false,
      snapshots: [],
      auditLogs: [],
      message: 'Gagal memuat riwayat snapshot server: ' + (err?.message || 'Koneksi terputus.')
    };
  }
}

export async function downloadServerSnapshotFile(
  role: string,
  filename: string,
  userId?: string
): Promise<{ success: boolean; message?: string }> {
  const endpointUrl = `/api/backup/snapshots/${encodeURIComponent(filename)}`;
  try {
    const res = await fetch(endpointUrl, {
      method: 'GET',
      credentials: 'include',
      headers: buildAdminHeaders(role, userId),
      cache: 'no-store'
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    if (!parsed.ok || !parsed.data) {
      return {
        success: false,
        message: parsed.errorMessage || `Gagal mengunduh snapshot (HTTP ${res.status}).`
      };
    }
    const blob = new Blob([JSON.stringify(parsed.data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      message: 'Gagal mengunduh snapshot: ' + (err?.message || 'Koneksi terputus.')
    };
  }
}
