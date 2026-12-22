import {
  FonnteConfigPublic,
  FonnteConfigUpdatePayload,
  FonnteDispatchLog,
  FonnteEventKey,
  FonnteRecipientRole,
  FonnteWorkflowStage,
  HrScope,
  Pegawai,
  PermohonanCuti
} from '../types';
import { normalizeWhatsAppNumber } from '../utils/phoneUtils';

export interface FonnteRecipient {
  id: string;
  nama: string;
  role?: string;
  recipientRole?: FonnteRecipientRole | string;
  noHp?: string;
  hrScope?: HrScope | string;
  satkerId?: string;
}

export interface SafeParsedResponse {
  ok: boolean;
  data: any | null;
  errorMessage?: string;
}

/**
 * Safely inspect res.ok and Content-Type before parsing JSON.
 * Prevents raw "Unexpected token '<', '<!doctype '... is not valid JSON" errors
 * when Nginx or a static host returns an HTML/text page for /api/* routes.
 */
export async function parseJsonSafe(
  res: Response,
  endpointUrl?: string
): Promise<SafeParsedResponse> {
  const targetUrl = endpointUrl || res.url || 'endpoint API';
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJsonHeader = contentType.includes('application/json') || contentType.includes('+json');

  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      data: null,
      errorMessage: `Gagal membaca respons server pada ${targetUrl} (HTTP ${res.status}).`
    };
  }

  const trimmed = rawText.trim();
  const snippet = trimmed
    .replace(/\s+/g, ' ')
    .slice(0, 160);
  const looksLikeHtml =
    /^<!doctype\s+html/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed) ||
    trimmed.startsWith('<');

  if (!isJsonHeader || looksLikeHtml) {
    const labelType = looksLikeHtml
      ? 'HTML/non-JSON'
      : (contentType ? contentType.split(';')[0] : 'non-JSON');
    return {
      ok: false,
      data: null,
      errorMessage:
        `Server mengembalikan respons ${labelType} (HTTP ${res.status}) pada ${targetUrl}. ` +
        `Pastikan backend ecuti-dilmilti (port 3002) berjalan dan Nginx meneruskan /api/* ke 127.0.0.1:3002.` +
        (snippet ? ` Cuplikan: "${snippet}${trimmed.length > 160 ? '...' : ''}"` : '')
    };
  }

  if (!trimmed) {
    return {
      ok: false,
      data: null,
      errorMessage: `Server mengembalikan respons kosong (HTTP ${res.status}) pada ${targetUrl}.`
    };
  }

  try {
    const data = JSON.parse(trimmed);
    if (!res.ok) {
      return {
        ok: false,
        data,
        errorMessage: data?.message || `Permintaan gagal (HTTP ${res.status}) pada ${targetUrl}.`
      };
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      data: null,
      errorMessage:
        `Format JSON dari server tidak valid (HTTP ${res.status}) pada ${targetUrl}.` +
        (snippet ? ` Cuplikan: "${snippet}${trimmed.length > 160 ? '...' : ''}"` : '')
    };
  }
}

export async function fetchFonnteConfig(role: string): Promise<{
  success: boolean;
  config?: FonnteConfigPublic;
  logs?: FonnteDispatchLog[];
  message?: string;
}> {
  const endpointUrl = '/api/fonnte/config';
  try {
    const res = await fetch(endpointUrl, {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-User-Role': role
      },
      cache: 'no-store'
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    if (!parsed.ok) {
      return {
        success: false,
        message: parsed.errorMessage
      };
    }
    const data = parsed.data;
    if (!data?.success) {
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
  const endpointUrl = '/api/fonnte/config';
  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-User-Role': role
      },
      body: JSON.stringify(payload)
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    if (!parsed.ok) {
      return {
        success: false,
        message: parsed.errorMessage || `Respons tidak valid pada ${endpointUrl} (HTTP ${res.status}).`
      };
    }
    const data = parsed.data;
    if (!data?.success) {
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
  const endpointUrl = `/api/fonnte/logs?limit=${encodeURIComponent(String(limit))}`;
  try {
    const res = await fetch(endpointUrl, {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-User-Role': role
      },
      cache: 'no-store'
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    if (!parsed.ok) {
      return {
        success: false,
        logs: [],
        message: parsed.errorMessage
      };
    }
    const data = parsed.data;
    if (!data?.success) {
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
  message?: string,
  satkerTujuan?: string
): Promise<{
  success: boolean;
  message: string;
  httpStatus?: number;
  rawResponse?: string;
  log?: FonnteDispatchLog;
}> {
  const endpointUrl = '/api/fonnte/test';
  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-User-Role': role
      },
      body: JSON.stringify({
        targetPhone: normalizeWhatsAppNumber(targetPhone) || targetPhone,
        message,
        satkerTujuan
      })
    });
    const parsed = await parseJsonSafe(res, endpointUrl);
    const data = parsed.data;
    if (!parsed.ok && !data) {
      return {
        success: false,
        httpStatus: res.status,
        message: parsed.errorMessage || `Respons tidak valid pada ${endpointUrl} (HTTP ${res.status}).`
      };
    }
    return {
      success: Boolean(res.ok && data?.success),
      message: data?.message || parsed.errorMessage || `Respons server tidak dikenal (HTTP ${res.status}).`,
      httpStatus: typeof data?.httpStatus === 'number' ? data.httpStatus : res.status,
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
 * Enforces step-by-step, per-request scoped recipients and (request_id, stage, role, phone) deduplication.
 */
export function triggerFonnteDispatch(params: {
  event: FonnteEventKey;
  stage: FonnteWorkflowStage;
  permohonan: PermohonanCuti;
  recipients: Array<Pegawai | FonnteRecipient | undefined | null>;
  idempotencyKey?: string;
  requestScopeId?: string;
  directToPejabatBerwenang?: boolean;
  explicitPlhAction?: boolean;
  applicantScope?: HrScope;
  applicantSatkerId?: string;
  escalatedToDilmilti?: boolean;
  statusLabel?: string;
  pejabatNama?: string;
  catatan?: string;
}): void {
  const validRecipients = params.recipients
    .filter((r): r is Pegawai | FonnteRecipient => Boolean(r && r.id))
    .map((r) => {
      const recipientRole =
        'recipientRole' in r && r.recipientRole ? r.recipientRole : r.role;
      const normalizedPhone = normalizeWhatsAppNumber(r.noHp || '');
      return {
        id: r.id,
        nama: r.nama,
        role: r.role,
        recipientRole,
        noHp: normalizedPhone || r.noHp || '',
        hrScope: r.hrScope,
        satkerId: r.satkerId
      };
    });

  // Deduplicate recipients within batch strictly by normalized 62... phone (or role:id if phone empty)
  const seenPhones = new Set<string>();
  const seenIds = new Set<string>();
  const recipientsPayload: Array<{
    id: string;
    nama: string;
    role?: string;
    recipientRole?: string;
    noHp: string;
    hrScope?: HrScope | string;
    satkerId?: string;
  }> = [];

  for (const r of validRecipients) {
    const normPhone = normalizeWhatsAppNumber(r.noHp || '');
    if (normPhone) {
      if (seenPhones.has(normPhone)) continue;
      seenPhones.add(normPhone);
    } else {
      const fallbackKey = `${r.recipientRole || 'PENERIMA'}:${r.id}`;
      if (seenIds.has(fallbackKey)) continue;
      seenIds.add(fallbackKey);
    }
    recipientsPayload.push({
      ...r,
      noHp: normPhone || r.noHp
    });
  }
  if (recipientsPayload.length === 0 && params.stage !== 'SUBMITTED') return;

  const p = params.permohonan;
  const effectiveSatkerId = params.applicantSatkerId || p.satkerId || '';
  const jenisCutiLabel = (p.jenisCuti || '').replace(/_/g, ' ');
  const body = {
    event: params.event,
    stage: params.stage,
    idempotencyKey: params.idempotencyKey || `${p.id}:${params.stage}`,
    requestScopeId: params.requestScopeId,
    directToPejabatBerwenang: params.directToPejabatBerwenang,
    explicitPlhAction: params.explicitPlhAction,
    applicantScope: params.applicantScope || p.scope,
    applicantSatkerId: effectiveSatkerId || undefined,
    escalatedToDilmilti:
      typeof params.escalatedToDilmilti === 'boolean'
        ? params.escalatedToDilmilti
        : Boolean(p.escalatedToDilmilti),
    permohonanPegawaiId: p.pegawaiId,
    plhPegawaiId: p.plhPegawaiId,
    permohonanId: p.id,
    nomorSurat: p.nomorSurat,
    recipients: recipientsPayload,
    variables: {
      id_pengajuan: p.id,
      nama_pemohon: p.namaPegawai,
      nama: p.namaPegawai,
      satker_id: effectiveSatkerId,
      nama_satker: p.unitBagian || effectiveSatkerId || 'Dilmilti V Makassar',
      nomor_surat: p.nomorSurat,
      jenis_cuti: jenisCutiLabel,
      tgl_mulai: p.tanggalMulai,
      tgl_selesai: p.tanggalSelesai,
      tanggal_mulai: p.tanggalMulai,
      tanggal_selesai: p.tanggalSelesai,
      tanggal_pengajuan: p.tanggalPengajuan,
      tanggal_sk:
        p.rincianPotongKuota?.tanggalSkPenangguhan ||
        p.metadataPenangguhan?.tanggalPengesahan ||
        '',
      tanggal_proses: new Date().toISOString(),
      jumlah_hari: p.jumlahHari,
      status: params.statusLabel || (p.status || '').replace(/_/g, ' '),
      status_terbaru: params.statusLabel || (p.status || '').replace(/_/g, ' '),
      tahap: params.stage,
      pejabat: params.pejabatNama || '-',
      catatan: params.catatan || '-',
      catatan_singkat: params.catatan || '-'
    }
  };

  fetch('/api/fonnte/dispatch', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(body)
  }).catch(() => {
    // Non-blocking: never fail leave submission/approval if WA gateway is offline
  });
}
