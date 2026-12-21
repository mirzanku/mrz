import {
  FonnteConfigPublic,
  FonnteConfigUpdatePayload,
  FonnteDispatchLog,
  FonnteEventKey,
  Pegawai,
  PermohonanCuti
} from '../types';
import { normalizeWhatsAppNumber } from '../utils/phoneUtils';

export interface FonnteRecipient {
  id: string;
  nama: string;
  role?: string;
  noHp?: string;
}

export async function fetchFonnteConfig(role: string): Promise<{
  success: boolean;
  config?: FonnteConfigPublic;
  logs?: FonnteDispatchLog[];
  message?: string;
}> {
  try {
    const res = await fetch('/api/fonnte/config', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-User-Role': role
      },
      cache: 'no-store'
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
      return {
        success: false,
        message: data?.message || `Gagal memuat konfigurasi Fonnte (HTTP ${res.status}).`
      };
    }
    return {
      success: true,
      config: data.config as FonnteConfigPublic,
      logs: Array.isArray(data.logs) ? (data.logs as FonnteDispatchLog[]) : []
    };
  } catch (err: any) {
    return {
      success: false,
      message: 'Gagal menghubungi server Fonnte: ' + (err?.message || 'Koneksi terputus.')
    };
  }
}

export async function saveFonnteConfig(
  role: string,
  payload: FonnteConfigUpdatePayload
): Promise<{
  success: boolean;
  config?: FonnteConfigPublic;
  message: string;
}> {
  try {
    const res = await fetch('/api/fonnte/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-User-Role': role
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
      return {
        success: false,
        message: data?.message || `Gagal menyimpan konfigurasi Fonnte (HTTP ${res.status}).`
      };
    }
    return {
      success: true,
      config: data.config as FonnteConfigPublic,
      message: data.message || 'Konfigurasi Fonnte berhasil disimpan.'
    };
  } catch (err: any) {
    return {
      success: false,
      message: 'Gagal menyimpan konfigurasi Fonnte: ' + (err?.message || 'Koneksi terputus.')
    };
  }
}

export async function fetchFonnteLogs(role: string, limit = 50): Promise<{
  success: boolean;
  logs: FonnteDispatchLog[];
  message?: string;
}> {
  try {
    const res = await fetch(`/api/fonnte/logs?limit=${encodeURIComponent(String(limit))}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-User-Role': role
      },
      cache: 'no-store'
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
      return {
        success: false,
        logs: [],
        message: data?.message || `Gagal memuat log Fonnte (HTTP ${res.status}).`
      };
    }
    return {
      success: true,
      logs: Array.isArray(data.logs) ? (data.logs as FonnteDispatchLog[]) : []
    };
  } catch (err: any) {
    return {
      success: false,
      logs: [],
      message: 'Gagal memuat log Fonnte: ' + (err?.message || 'Koneksi terputus.')
    };
  }
}

export async function sendFonnteTestMessage(
  role: string,
  targetPhone: string,
  message?: string
): Promise<{
  success: boolean;
  message: string;
  httpStatus?: number;
  rawResponse?: string;
  log?: FonnteDispatchLog;
}> {
  try {
    const res = await fetch('/api/fonnte/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-User-Role': role
      },
      body: JSON.stringify({
        targetPhone: normalizeWhatsAppNumber(targetPhone) || targetPhone,
        message
      })
    });
    const data = await res.json();
    return {
      success: Boolean(data?.success),
      message: data?.message || `Respons server tidak dikenal (HTTP ${res.status}).`,
      httpStatus: typeof data?.httpStatus === 'number' ? data.httpStatus : undefined,
      rawResponse: typeof data?.rawResponse === 'string' ? data.rawResponse : undefined,
      log: data?.log as FonnteDispatchLog | undefined
    };
  } catch (err: any) {
    return {
      success: false,
      message: 'Gagal mengirim pesan uji Fonnte: ' + (err?.message || 'Koneksi terputus.')
    };
  }
}

/**
 * Non-blocking fire-and-forget trigger for WhatsApp notifications via backend Fonnte gateway.
 * Failures never interrupt or roll back leave submission/approval workflows.
 */
export function triggerFonnteDispatch(params: {
  event: FonnteEventKey;
  permohonan: PermohonanCuti;
  recipients: Array<Pegawai | FonnteRecipient | undefined | null>;
  idempotencyKey: string;
  statusLabel?: string;
  pejabatNama?: string;
  catatan?: string;
}): void {
  const validRecipients = params.recipients
    .filter((r): r is Pegawai | FonnteRecipient => Boolean(r && r.id))
    .map((r) => ({
      id: r.id,
      nama: r.nama,
      role: r.role,
      noHp: normalizeWhatsAppNumber(r.noHp || '')
    }));

  // Deduplicate recipients by ID
  const uniqueMap = new Map<string, { id: string; nama: string; role?: string; noHp: string }>();
  for (const r of validRecipients) {
    if (!uniqueMap.has(r.id)) uniqueMap.set(r.id, r);
  }
  const recipientsPayload = Array.from(uniqueMap.values());
  if (recipientsPayload.length === 0) return;

  const p = params.permohonan;
  const body = {
    event: params.event,
    idempotencyKey: params.idempotencyKey,
    permohonanId: p.id,
    nomorSurat: p.nomorSurat,
    recipients: recipientsPayload,
    variables: {
      nama: p.namaPegawai,
      nomor_surat: p.nomorSurat,
      jenis_cuti: (p.jenisCuti || '').replace(/_/g, ' '),
      tanggal_mulai: p.tanggalMulai,
      tanggal_selesai: p.tanggalSelesai,
      jumlah_hari: p.jumlahHari,
      status: params.statusLabel || (p.status || '').replace(/_/g, ' '),
      pejabat: params.pejabatNama || '-',
      catatan: params.catatan || '-'
    }
  };

  fetch('/api/fonnte/dispatch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(body)
  }).catch(() => {
    // Non-blocking: never fail leave submission/approval if WA gateway is offline
  });
}
