import { formatSatkerDisplayName as formatSatkerName } from './satkerMaster';

const WITA_TIME_ZONE = 'Asia/Makassar';

export const LOSARI_HEADER = '[LOSARI DILMILTI V MAKASSAR]';
export const DEFAULT_APP_BASE_URL = 'https://cuti.dilmilti-makassar.go.id';

const getEnvAppBaseUrl = (): string | undefined => {
  if (typeof process !== 'undefined' && process?.env) {
    return process.env.APP_BASE_URL;
  }
  return undefined;
};

const parseCleanBaseUrl = (candidate?: unknown): string | null => {
  const raw = String(candidate ?? '').trim().replace(/\/+$/, '');
  if (!raw || raw === '-' || raw === '{-}' || raw === 'null' || raw === 'undefined') {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const cleanPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : '';
    return `${parsed.protocol}//${parsed.host}${cleanPath}`;
  } catch {
    return null;
  }
};

export function resolveValidBaseUrl(candidate?: unknown): string {
  const direct = parseCleanBaseUrl(candidate);
  if (direct && !/^(https?:\/\/)(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i.test(direct)) {
    return direct;
  }
  const fromEnv = parseCleanBaseUrl(getEnvAppBaseUrl());
  if (fromEnv) return fromEnv;
  if (direct) return direct;
  return DEFAULT_APP_BASE_URL;
}

export function formatSatkerDisplayName(
  satkerId?: string | null,
  unitBagian?: string | null
): string {
  return formatSatkerName(satkerId, unitBagian);
}

function extractWitaParts(date: Date): {
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
} {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: WITA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  return {
    day: (map.day || '01').padStart(2, '0'),
    month: (map.month || '01').padStart(2, '0'),
    year: map.year || '1970',
    hour: (map.hour === '24' ? '00' : map.hour || '00').padStart(2, '0'),
    minute: (map.minute || '00').padStart(2, '0')
  };
}

/**
 * Memformat tanggal ke DD-MM-YYYY pada zona waktu Asia/Makassar (WITA).
 * Aman untuk input 'YYYY-MM-DD', 'DD-MM-YYYY', 'DD/MM/YYYY', ISO timestamp, Date, maupun epoch ms.
 */
export function formatDateWita(value: unknown): string {
  if (value === null || value === undefined) return '-';

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '-';
    const { day, month, year } = extractWitaParts(value);
    return `${day}-${month}-${year}`;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '-';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '-';
    const { day, month, year } = extractWitaParts(d);
    return `${day}-${month}-${year}`;
  }

  const raw = String(value).trim();
  if (!raw || raw === '-' || raw.toLowerCase() === 'invalid date') return '-';

  // Calendar date YYYY-MM-DD (no time component) -> DD-MM-YYYY
  const isoDateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    return `${isoDateOnly[3]}-${isoDateOnly[2]}-${isoDateOnly[1]}`;
  }

  // Already DD-MM-YYYY
  const dmyDashOnly = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmyDashOnly) {
    return raw;
  }

  // Slash format DD/MM/YYYY (optional trailing time, e.g. toLocaleString('id-ID')) -> DD-MM-YYYY
  const dmySlash = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s].*)?$/);
  if (dmySlash) {
    const dd = dmySlash[1].padStart(2, '0');
    const mm = dmySlash[2].padStart(2, '0');
    return `${dd}-${mm}-${dmySlash[3]}`;
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const { day, month, year } = extractWitaParts(parsed);
    return `${day}-${month}-${year}`;
  }

  return raw;
}

/**
 * Memformat jam HH:mm pada zona waktu Asia/Makassar (WITA).
 */
export function formatTimeWita(value: unknown = new Date()): string {
  const d =
    value instanceof Date
      ? value
      : typeof value === 'number'
      ? new Date(value)
      : new Date(String(value || '').trim());
  if (Number.isNaN(d.getTime())) {
    const nowParts = extractWitaParts(new Date());
    return `${nowParts.hour}:${nowParts.minute}`;
  }
  const { hour, minute } = extractWitaParts(d);
  return `${hour}:${minute}`;
}

/**
 * Memformat tanggal & waktu menjadi DD-MM-YYYY HH:mm WITA (Asia/Makassar).
 */
export function formatDateTimeWita(value: unknown): string {
  if (value === null || value === undefined) return '-';
  const d =
    value instanceof Date
      ? value
      : typeof value === 'number'
      ? new Date(value)
      : new Date(String(value).trim());

  if (Number.isNaN(d.getTime())) {
    return formatDateWita(value);
  }
  const { day, month, year, hour, minute } = extractWitaParts(d);
  return `${day}-${month}-${year} ${hour}:${minute} WITA`;
}

/**
 * Memformat rentang tanggal cuti dalam DD-MM-YYYY.
 */
export function formatDateRangeWita(startValue: unknown, endValue: unknown): string {
  const start = formatDateWita(startValue);
  const end = formatDateWita(endValue);
  if (start === '-' && end === '-') return '-';
  if (end === '-' || start === end) return start;
  if (start === '-') return end;
  return `${start} s.d. ${end}`;
}

/**
 * Mengonversi tanggal ISO YYYY-MM-DD yang tertanam di dalam kalimat (misalnya catatan) ke DD-MM-YYYY
 * tanpa mengganggu nomor surat atau ID berkas (seperti CUTI-2026-001).
 */
export function normalizeEmbeddedDatesWita(text?: string | null): string {
  if (!text) return '-';
  const str = String(text).trim();
  if (!str) return '-';
  return str
    .replace(
      /(^|[\s(:])(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?=$|[\s).,;])/g,
      (_m, prefix: string, yyyy: string, mm: string, dd: string) => `${prefix}${dd}-${mm}-${yyyy}`
    )
    .replace(
      /(^|[\s(:])(\d{1,2})\/(\d{1,2})\/(\d{4})(?=$|[\s).,;])/g,
      (_m, prefix: string, dd: string, mm: string, yyyy: string) =>
        `${prefix}${dd.padStart(2, '0')}-${mm.padStart(2, '0')}-${yyyy}`
    );
}

/**
 * Menentukan apakah peran penerima pada tahap ini perlu memproses permohonan di panel persetujuan.
 * PEMOHON tidak pernah menerima tautan panel persetujuan internal.
 */
export function isActionableProcessorRecipient(
  stage: string,
  recipientRole: string
): boolean {
  const normalizedStage = String(stage || '').trim().toUpperCase();
  const normalizedRole = String(recipientRole || '').trim().toUpperCase();

  if (!normalizedRole || normalizedRole === 'PEMOHON' || normalizedRole === 'ADMIN') {
    return false;
  }

  switch (normalizedStage) {
    case 'SUBMITTED':
      return normalizedRole === 'HR';
    case 'PLH_ASSIGNED':
      return normalizedRole === 'PLH';
    case 'HR_APPROVED':
    case 'VERIFIED':
      return (
        normalizedRole === 'ATASAN_LANGSUNG' ||
        normalizedRole === 'PEJABAT_BERWENANG' ||
        normalizedRole === 'PLH'
      );
    case 'SUPERVISOR_APPROVED':
    case 'SUPERVISOR_DEFERRED':
    case 'REJECTED':
      return normalizedRole === 'PEJABAT_BERWENANG' || normalizedRole === 'PLH';
    default:
      return false;
  }
}

export function resolveApprovalRouteSegment(
  stage?: string,
  recipientRole?: string
): 'verifikasi' | 'pertimbangan' | 'keputusan' {
  const normalizedStage = String(stage || '').trim().toUpperCase();
  const normalizedRole = String(recipientRole || '').trim().toUpperCase();

  if (normalizedStage === 'SUBMITTED' || normalizedRole === 'HR') {
    return 'verifikasi';
  }
  if (normalizedRole === 'PEJABAT_BERWENANG' || normalizedRole === 'PLH') {
    return 'keputusan';
  }
  if (normalizedStage === 'HR_APPROVED' || normalizedStage === 'VERIFIED') {
    return 'pertimbangan';
  }
  if (
    normalizedStage === 'SUPERVISOR_APPROVED' ||
    normalizedStage === 'SUPERVISOR_DEFERRED' ||
    normalizedStage === 'REJECTED' ||
    normalizedStage === 'PLH_ASSIGNED'
  ) {
    return 'keputusan';
  }
  return 'pertimbangan';
}

/**
 * Membangun URL deep-link ke panel persetujuan / tahapan spesifik permohonan:
 * - HR: {baseUrl}/verifikasi/{id_pengajuan}
 * - Atasan Langsung: {baseUrl}/pertimbangan/{id_pengajuan}
 * - Pejabat Berwenang/Plh: {baseUrl}/keputusan/{id_pengajuan}
 */
export function buildProcessorDeepLink(
  baseUrl: string,
  permohonanId?: string,
  stage?: string,
  recipientRole?: string
): string {
  const cleanBase = resolveValidBaseUrl(baseUrl);
  const sanitizedId = permohonanId
    ? String(permohonanId).replace(/[{}]/g, '').trim()
    : '';
  const cleanId = sanitizedId && sanitizedId !== '-' ? sanitizedId : '';
  const segment = resolveApprovalRouteSegment(stage, recipientRole);
  if (cleanId) {
    return `${cleanBase}/${segment}/${encodeURIComponent(cleanId)}`;
  }
  return `${cleanBase}/${segment}`;
}

export const DEFAULT_FONNTE_EVENT_TEMPLATES: Record<string, string> = {
  PENGAJUAN_BARU:
    '[LOSARI DILMILTI V MAKASSAR]\nAda permohonan cuti baru yang perlu diverifikasi.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Tindak  : Periksa kelengkapan berkas, saldo FIFO, & SK penangguhan\n• Proses  : {{app_base_url}}/verifikasi/{{id_pengajuan}}',
  VERIFIKASI_HR:
    '[LOSARI DILMILTI V MAKASSAR]\nPermohonan cuti telah terverifikasi HR dan menunggu pertimbangan Atasan Langsung.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Proses  : {{app_base_url}}/pertimbangan/{{id_pengajuan}}',
  PERTIMBANGAN_ATASAN:
    '[LOSARI DILMILTI V MAKASSAR]\nPermohonan cuti telah mendapat pertimbangan Atasan Langsung dan menunggu keputusan akhir.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Proses  : {{app_base_url}}/keputusan/{{id_pengajuan}}',
  KEPUTUSAN_KADILMILTI:
    '[LOSARI DILMILTI V MAKASSAR]\nKeputusan akhir permohonan cuti telah ditetapkan.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Status  : {{status_terbaru}}\n• Catatan : {{catatan_singkat}}',
  PEMBATALAN_PENCABUTAN:
    '[LOSARI DILMILTI V MAKASSAR]\nPemberitahuan pembatalan/pencabutan permohonan cuti.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Status  : {{status_terbaru}}\n• Catatan : {{catatan_singkat}}',
  KONFIRMASI_PLH:
    '[LOSARI DILMILTI V MAKASSAR]\nInformasi penunjukan Pelaksana Harian (Plh).\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Status  : {{status_terbaru}}\n• Catatan : {{catatan_singkat}}\n• Proses  : {{tautan_aplikasi}}'
};

export const ROLE_TEMPLATES = {
  SUBMITTED_PEMOHON:
    '[LOSARI DILMILTI V MAKASSAR]\nPengajuan cuti Anda telah diterima dan sedang menunggu verifikasi HR.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Status  : Menunggu Verifikasi HR',
  SUBMITTED_HR:
    '[LOSARI DILMILTI V MAKASSAR]\nAda permohonan cuti baru yang perlu diverifikasi.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Tindak  : Periksa kelengkapan berkas, saldo FIFO, & SK penangguhan\n• Proses  : {{app_base_url}}/verifikasi/{{id_pengajuan}}',
  HR_APPROVED_ATASAN:
    '[LOSARI DILMILTI V MAKASSAR]\nPermohonan cuti telah terverifikasi HR dan menunggu pertimbangan Atasan Langsung.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Proses  : {{app_base_url}}/pertimbangan/{{id_pengajuan}}',
  HR_APPROVED_PEJABAT:
    '[LOSARI DILMILTI V MAKASSAR]\nPermohonan cuti telah terverifikasi HR dan menunggu keputusan akhir.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Proses  : {{app_base_url}}/keputusan/{{id_pengajuan}}',
  SUPERVISOR_APPROVED_PEJABAT:
    '[LOSARI DILMILTI V MAKASSAR]\nPermohonan cuti telah mendapat pertimbangan Atasan Langsung dan menunggu keputusan akhir.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Proses  : {{app_base_url}}/keputusan/{{id_pengajuan}}',
  SUPERVISOR_DEFERRED_HR_ARCHIVE:
    '[LOSARI DILMILTI V MAKASSAR]\nTembusan arsip pertimbangan Atasan Langsung.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Status  : {{status_terbaru}}\n• Catatan : {{catatan_singkat}}',
  SUPERVISOR_DEFERRED_PEJABAT:
    '[LOSARI DILMILTI V MAKASSAR]\nRujukan usulan penangguhan/penolakan Atasan Langsung untuk keputusan akhir.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Status  : {{status_terbaru}}\n• Catatan : {{catatan_singkat}}\n• Proses  : {{app_base_url}}/keputusan/{{id_pengajuan}}',
  UPDATE_STATUS_PEMOHON:
    '[LOSARI DILMILTI V MAKASSAR]\nPembaruan status permohonan cuti Anda.\n\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Status  : {{status_terbaru}}\n• Catatan : {{catatan_singkat}}',
  FINAL_DECISION_TEMBUSAN:
    '[LOSARI DILMILTI V MAKASSAR]\nTembusan keputusan akhir permohonan cuti.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Status  : {{status_terbaru}}\n• Catatan : {{catatan_singkat}}',
  CANCELLED_TEMBUSAN:
    '[LOSARI DILMILTI V MAKASSAR]\nPemberitahuan pembatalan/pencabutan permohonan cuti.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Status  : {{status_terbaru}}\n• Catatan : {{catatan_singkat}}',
  PLH_ASSIGNED:
    '[LOSARI DILMILTI V MAKASSAR]\nAnda ditunjuk sebagai Pelaksana Harian (Plh) selama pegawai berikut melaksanakan cuti.\n\n• Pemohon : {{nama_pemohon}}\n• Satker  : {{nama_satker}}\n• Jenis   : {{jenis_cuti}} ({{jumlah_hari}} hari)\n• Periode : {{tgl_mulai}} s.d. {{tgl_selesai}}\n• Proses  : {{app_base_url}}/keputusan/{{id_pengajuan}}',
  TEST_ADMIN:
    '[LOSARI DILMILTI V MAKASSAR]\nPesan uji koneksi WhatsApp (Fonnte) berhasil diterima.\n\n• Waktu   : {{tanggal_wita}} {{jam_wita}} WITA\n• Tujuan  : {{role_tujuan}} ({{satker_tujuan}})'
} as const;

export function resolveStatusTerbaruLabel(stage: string, rawStatus?: unknown): string {
  const s = String(stage || '').trim().toUpperCase();
  const raw = String(rawStatus || '').trim();
  const rawUpper = raw.toUpperCase();

  if (s === 'SUBMITTED') {
    if (rawUpper.includes('USULAN')) return raw;
    return 'Menunggu Verifikasi HR';
  }
  if (s === 'HR_APPROVED' || s === 'VERIFIED') {
    return 'Terverifikasi HR';
  }
  if (s === 'SUPERVISOR_APPROVED') {
    return 'Disetujui Atasan Langsung';
  }
  if (s === 'SUPERVISOR_DEFERRED') {
    if (rawUpper.includes('BATAL')) return 'Rekomendasi Pembatalan Atasan';
    return 'Ditangguhkan';
  }
  if (s === 'HR_REJECTED' || s === 'RETURNED' || s === 'REJECTED') {
    if (rawUpper.includes('TANGGUH')) return 'Ditangguhkan';
    return 'Ditolak';
  }
  if (s === 'FINAL_DECISION') {
    if (rawUpper.includes('DISETUJUI_DENGAN_PERUBAHAN') || rawUpper.includes('DISETUJUI DENGAN PERUBAHAN')) {
      return 'Disetujui (dengan Perubahan)';
    }
    if (rawUpper.includes('DISETUJUI') || rawUpper.includes('SETUJU')) return 'Disetujui';
    if (rawUpper.includes('TANGGUH')) return 'Ditangguhkan';
    if (rawUpper.includes('TOLAK')) return 'Ditolak';
    return raw || 'Selesai Diputuskan';
  }
  if (s === 'CANCELLED' || s === 'REVOKED') {
    return 'Dibatalkan';
  }
  if (s === 'PLH_RESPONDED') {
    return raw || 'Konfirmasi Plh';
  }
  return raw || s;
}

export function isLegacyOrDefaultTemplate(template?: string | null): boolean {
  const trimmed = String(template || '').trim();
  if (!trimmed) return true;
  if (
    trimmed.startsWith('*E-Cuti Dilmilti V Makassar*') ||
    trimmed.startsWith('*[LOSARI Dilmilti V Makassar]*') ||
    trimmed.includes('{-}')
  ) {
    return true;
  }
  // Upgrade old single-brace default templates automatically
  if (/\{(nama|nomor_surat|rentang_cuti|tanggal_proses|tautan_aplikasi)\}/.test(trimmed) && !trimmed.includes('{{')) {
    return true;
  }
  for (const val of Object.values(DEFAULT_FONNTE_EVENT_TEMPLATES)) {
    if (trimmed === val.trim()) return true;
  }
  return false;
}

export function selectRoleStageTemplate(
  stage: string,
  recipientRole: string,
  customTemplate?: string | null
): string {
  const trimmed = String(customTemplate || '').trim();
  if (trimmed && !isLegacyOrDefaultTemplate(trimmed)) {
    return trimmed;
  }

  const normalizedStage = String(stage || '').trim().toUpperCase();
  const normalizedRole = String(recipientRole || '').trim().toUpperCase();

  if (normalizedStage === 'TEST_ADMIN') {
    return ROLE_TEMPLATES.TEST_ADMIN;
  }

  if (normalizedStage === 'SUBMITTED') {
    if (normalizedRole === 'PEMOHON') return ROLE_TEMPLATES.SUBMITTED_PEMOHON;
    return ROLE_TEMPLATES.SUBMITTED_HR;
  }

  if (normalizedStage === 'PLH_ASSIGNED') {
    return ROLE_TEMPLATES.PLH_ASSIGNED;
  }

  if (normalizedRole === 'PEMOHON') {
    return ROLE_TEMPLATES.UPDATE_STATUS_PEMOHON;
  }

  if (normalizedStage === 'HR_APPROVED' || normalizedStage === 'VERIFIED') {
    if (normalizedRole === 'PEJABAT_BERWENANG' || normalizedRole === 'PLH') {
      return ROLE_TEMPLATES.HR_APPROVED_PEJABAT;
    }
    return ROLE_TEMPLATES.HR_APPROVED_ATASAN;
  }

  if (normalizedStage === 'SUPERVISOR_APPROVED') {
    return ROLE_TEMPLATES.SUPERVISOR_APPROVED_PEJABAT;
  }

  if (normalizedStage === 'SUPERVISOR_DEFERRED' || normalizedStage === 'REJECTED') {
    if (normalizedRole === 'PEJABAT_BERWENANG' || normalizedRole === 'PLH') {
      return ROLE_TEMPLATES.SUPERVISOR_DEFERRED_PEJABAT;
    }
    return ROLE_TEMPLATES.SUPERVISOR_DEFERRED_HR_ARCHIVE;
  }

  if (normalizedStage === 'FINAL_DECISION') {
    return ROLE_TEMPLATES.FINAL_DECISION_TEMBUSAN;
  }

  if (normalizedStage === 'CANCELLED' || normalizedStage === 'REVOKED') {
    return ROLE_TEMPLATES.CANCELLED_TEMBUSAN;
  }

  return trimmed || ROLE_TEMPLATES.UPDATE_STATUS_PEMOHON;
}

export function sanitizeInterpolatedValue(value: unknown, fallback = '-'): string {
  if (value === null || value === undefined) return fallback;
  const raw = String(value).replace(/[{}]/g, '').trim();
  if (!raw) return fallback;
  return raw;
}

export function stripResidualCurlyPlaceholders(
  text: string,
  fallbackBaseUrl?: string
): string {
  const cleanBase = fallbackBaseUrl ? resolveValidBaseUrl(fallbackBaseUrl) : '';
  return String(text || '')
    .replace(/\{\{\s*-\s*\}\}|\{\s*-\s*\}/g, () => (cleanBase ? cleanBase : '-'))
    .replace(
      /\{\{\{\s*([^{}\n]*?)\s*\}\}\}|\{\{\s*([^{}\n]*?)\s*\}\}|\{\s*([^{}\n]*?)\s*\}/g,
      (_m, tKey, dKey, sKey) => {
        const inner = String(tKey || dKey || sKey || '').trim();
        if (!inner || inner === '-') return '-';
        return inner;
      }
    )
    .replace(/[{}]/g, '');
}

export function renderTemplateVariables(
  template: string,
  vars: Record<string, string | number | undefined>
): string {
  const effectiveBaseUrl =
    typeof vars.app_base_url === 'string' && vars.app_base_url.trim()
      ? resolveValidBaseUrl(vars.app_base_url)
      : '';

  const substituted = String(template || '').replace(
    /\{\{\{\s*([a-zA-Z0-9_]+)\s*\}\}\}|\{\{\s*([a-zA-Z0-9_]+)\s*\}\}|\{\s*([a-zA-Z0-9_]+)\s*\}/g,
    (_match, tripleKey, doubleKey, singleKey) => {
      const key = String(tripleKey || doubleKey || singleKey || '');
      const val = vars[key];
      if (
        key === 'tautan_aplikasi' ||
        key === 'link_proses' ||
        key === 'tautan_proses' ||
        key === 'app_base_url'
      ) {
        return sanitizeInterpolatedValue(val, '');
      }
      return sanitizeInterpolatedValue(val, '-');
    }
  );
  return stripResidualCurlyPlaceholders(
    substituted,
    effectiveBaseUrl || undefined
  );
}

export function formatTestAdminMessage(params: {
  timestamp?: unknown;
  roleTujuan?: string;
  satkerTujuan?: string;
}): string {
  const ts = params.timestamp ?? new Date();
  const rendered = renderTemplateVariables(ROLE_TEMPLATES.TEST_ADMIN, {
    tanggal_wita: formatDateWita(ts),
    jam_wita: formatTimeWita(ts),
    role_tujuan: String(params.roleTujuan || 'ADMIN').toUpperCase(),
    satker_tujuan: params.satkerTujuan || 'Dilmilti V Makassar'
  });
  return normalizeEmbeddedDatesWita(rendered).trim();
}

/**
 * Memformat pesan WhatsApp final per penerima:
 * - Semua tanggal dalam DD-MM-YYYY (WITA)
 * - Awalan [LOSARI DILMILTI V MAKASSAR]
 * - Lampiran deep-link aplikasi KHUSUS untuk pemroses aktif (HR / Atasan Langsung / Pejabat Berwenang / Plh)
 * - Pemohon tidak pernah menerima tautan panel persetujuan internal
 */
export function formatFonnteMessageForRecipient(params: {
  template: string;
  stage: string;
  recipientRole: string;
  recipientName: string;
  baseUrl: string;
  permohonanId?: string;
  variables: Record<string, unknown>;
}): { message: string; appLinkAttached: boolean; approvalLink?: string } {
  const vars = params.variables || {};
  const includeLink = isActionableProcessorRecipient(params.stage, params.recipientRole);
  const cleanBaseUrl = resolveValidBaseUrl(params.baseUrl);
  const permId = sanitizeInterpolatedValue(params.permohonanId ?? vars.id_pengajuan, '');
  const cleanPermId = permId && permId !== '-' ? permId : '';
  const approvalLink = includeLink
    ? buildProcessorDeepLink(cleanBaseUrl, cleanPermId, params.stage, params.recipientRole)
    : '';

  const tglMulai = formatDateWita(vars.tanggal_mulai ?? vars.tgl_mulai);
  const tglSelesai = formatDateWita(vars.tanggal_selesai ?? vars.tgl_selesai);
  const rentangCuti = formatDateRangeWita(
    vars.tanggal_mulai ?? vars.tgl_mulai,
    vars.tanggal_selesai ?? vars.tgl_selesai
  );
  const tglSk = formatDateWita(vars.tanggal_sk);
  const prosesRef = vars.tanggal_proses ?? new Date();
  const tglProses = formatDateWita(prosesRef);
  const jamWita = formatTimeWita(prosesRef);
  const tglPengajuan = formatDateWita(vars.tanggal_pengajuan);

  const namaPemohon = sanitizeInterpolatedValue(vars.nama_pemohon ?? vars.nama, '-');
  const namaSatker = sanitizeInterpolatedValue(
    formatSatkerDisplayName(
      vars.satker_id ? String(vars.satker_id) : undefined,
      vars.nama_satker ? String(vars.nama_satker) : undefined
    ),
    'Dilmilti V Makassar'
  );
  const statusTerbaru = sanitizeInterpolatedValue(
    resolveStatusTerbaruLabel(
      params.stage,
      vars.status_terbaru ?? vars.status
    ),
    '-'
  );
  const rawCatatan = sanitizeInterpolatedValue(vars.catatan_singkat ?? vars.catatan, '-');
  const catatanSingkat = normalizeEmbeddedDatesWita(rawCatatan);

  const renderedVars: Record<string, string | number | undefined> = {
    // Double-brace LOSARI standard placeholders
    nama_pemohon: namaPemohon,
    nama_satker: namaSatker,
    jenis_cuti: sanitizeInterpolatedValue(vars.jenis_cuti, '-'),
    jumlah_hari: sanitizeInterpolatedValue(vars.jumlah_hari, '-'),
    tgl_mulai: tglMulai,
    tgl_selesai: tglSelesai,
    id_pengajuan: cleanPermId || '-',
    app_base_url: includeLink ? cleanBaseUrl : '',
    status_terbaru: statusTerbaru,
    catatan_singkat: catatanSingkat,
    tanggal_wita: tglProses,
    jam_wita: jamWita,
    role_tujuan: sanitizeInterpolatedValue(params.recipientRole, '-'),
    satker_tujuan: namaSatker,

    // Legacy single-brace compatible aliases
    nama: namaPemohon,
    nomor_surat: sanitizeInterpolatedValue(vars.nomor_surat, '-'),
    tanggal_mulai: tglMulai,
    tanggal_selesai: tglSelesai,
    rentang_cuti: rentangCuti,
    tanggal_sk: tglSk,
    tanggal_proses: tglProses,
    tanggal_pengajuan: tglPengajuan,
    status: statusTerbaru,
    tahap: sanitizeInterpolatedValue(params.stage, '-'),
    peran_penerima: sanitizeInterpolatedValue(params.recipientRole, '-'),
    pejabat: sanitizeInterpolatedValue(vars.pejabat, '-'),
    catatan: catatanSingkat,
    penerima: sanitizeInterpolatedValue(params.recipientName, '-'),
    tautan_aplikasi: approvalLink,
    tautan_proses: approvalLink,
    link_proses: approvalLink
  };

  const selectedTemplate = selectRoleStageTemplate(
    params.stage,
    params.recipientRole,
    params.template
  );

  let message = renderTemplateVariables(selectedTemplate, renderedVars);

  // Repair any legacy "{-}/..." link artifacts when recipient is an actionable processor
  if (includeLink) {
    message = message.replace(/(\{\s*-\s*\}|\{\{\s*-\s*\}\}|(?<=\s)-)(?=\/(?:verifikasi|pertimbangan|keputusan|persetujuan)\/)/gi, cleanBaseUrl);
  }

  // Strip any residual raw {placeholder} braces and normalize embedded YYYY-MM-DD / DD/MM/YYYY dates to DD-MM-YYYY
  message = stripResidualCurlyPlaceholders(message, includeLink ? cleanBaseUrl : undefined);
  message = normalizeEmbeddedDatesWita(message);

  // Clean empty link lines or internal processing URLs for non-actionable recipients (e.g. Pemohon)
  if (!includeLink) {
    message = message
      .split('\n')
      .filter((line) => {
        const trimmed = line.trim();
        if (!trimmed) return true;
        if (
          /^[•\-*]?\s*(tautan|link|proses)(\s+(aplikasi|proses|persetujuan))?\s*:\s*[-/\s]*$/i.test(
            trimmed
          )
        ) {
          return false;
        }
        // Safeguard: never expose internal approval links to Pemohon
        if (/(\/verifikasi\/|\/pertimbangan\/|\/keputusan\/|\/persetujuan\/|tab=persetujuan)/i.test(trimmed)) {
          return false;
        }
        return true;
      })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } else if (approvalLink && !message.includes(approvalLink)) {
    message = `${message.trim()}\n• Proses  : ${approvalLink}`;
  }

  return {
    message: message.trim(),
    appLinkAttached: Boolean(includeLink && approvalLink),
    approvalLink: includeLink ? approvalLink : undefined
  };
}
