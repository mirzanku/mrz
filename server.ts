import express from 'express';
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_FONNTE_EVENT_TEMPLATES,
  formatDateWita,
  formatDateTimeWita,
  formatDateRangeWita,
  formatFonnteMessageForRecipient,
  formatSatkerDisplayName,
  formatTestAdminMessage,
  isLegacyOrDefaultTemplate
} from './src/utils/fonnteFormatting';
import {
  buildVerifiedBackupPackage,
  extractBackupObject,
  sanitizePegawaiForBackup,
  validateBackupPackage
} from './src/utils/serverBackupUtils';
import {
  extractSatkerId,
  isHrAuthorizedForPermohonan,
  normalizeSatkerId,
  resolveApplicantScope,
  resolveAuthoritativeStageRecipientsForServer,
  resolvePegawaiHrScope,
  STAGE_POLICY_MATRIX
} from './src/utils/fonnteRouting';
import { INITIAL_PEGAWAI } from './src/data/initialData';
import {
  buildCancelledByMetadata,
  buildCancellationSummary,
  buildStructuredAuditEntry,
  CancellationActionType,
  formatWitaAuditTimestamp,
  getInactiveLifecycleLabel,
  isInactivePermohonan,
  resolveLifecycleStatus,
  validateCancellationTransition
} from './src/utils/cancellationStateMachine';
import {
  formatFifoDeductionText,
  normalizeKuotaCutiForSave,
  rollbackFifoDeduction
} from './src/utils/leaveBalanceUtils';
import { isQuotaCurrentlyDeducted } from './src/utils/approvalUtils';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3002;

  // Trust proxy for reverse proxy (nginx / Apache) headers (X-Forwarded-Host, X-Forwarded-Proto)
  app.set('trust proxy', true);

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // CORS Middleware with whitelist for production domains & local development
  const allowedOrigins = [
    'https://cuti.dilmilti-makassar.go.id',
    'https://dilmilti-makassar.go.id',
    'http://localhost:3000',
    'http://localhost:3002',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3002'
  ];

  const isAllowedOrigin = (origin?: string): boolean => {
    if (!origin) return false;
    if (allowedOrigins.includes(origin)) return true;
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      return (
        host.endsWith('.dilmilti-makassar.go.id') ||
        host.endsWith('.run.app') ||
        host === 'localhost' ||
        host === '127.0.0.1'
      );
    } catch {
      return false;
    }
  };

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin)) {
      res.header('Access-Control-Allow-Origin', origin);
      res.header('Access-Control-Allow-Credentials', 'true');
      res.header('Vary', 'Origin');
    }
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Db-Host, X-Db-Port, X-Db-User, X-Db-Pass, X-Db-Name, X-User-Id, X-User-Role');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  // Phone normalization & validation helpers (Fonnte 628... format)
  const normalizeWhatsAppNumber = (input?: string | null): string => {
    if (!input) return '';
    let digits = String(input).replace(/[^\d]/g, '');
    if (!digits) return '';
    if (digits.startsWith('0062')) digits = '62' + digits.slice(4);
    if (digits.startsWith('6208')) digits = '628' + digits.slice(4);
    else if (digits.startsWith('08')) digits = '62' + digits.slice(1);
    else if (digits.startsWith('8') && digits.length >= 8 && digits.length <= 13) digits = '62' + digits;
    else if (digits.startsWith('0') && digits.length >= 9) digits = '62' + digits.slice(1);
    return digits;
  };

  const isValidWhatsAppNumber = (input?: string | null): boolean => {
    return /^628\d{7,13}$/.test(normalizeWhatsAppNumber(input));
  };

  const maskPhoneForLog = (input?: string | null): string => {
    const normalized = normalizeWhatsAppNumber(input);
    if (!normalized) return '-';
    if (normalized.length <= 6) return '••••' + normalized.slice(-2);
    return normalized.slice(0, 5) + '••••' + normalized.slice(-3);
  };

  const HR_ROLES = new Set(['HR', 'HR_DILMIL', 'HR_DILMILTOR']);
  const KADILMILTI_ROLES = new Set(['KADILMILTI', 'KADILMIL', 'KADILMILTOR']);

  // Persistent Server JSON Store (atomic writes to prevent corruption across HP/PC requests)
  const STORE_DIR = path.resolve(process.cwd(), 'data');
  const STORE_FILE = path.resolve(STORE_DIR, 'ecuti-store.json');
  const SYSTEM_CONFIG_FILE = path.resolve(STORE_DIR, 'system-config.json');
  const AUDIT_LOGS_FILE = path.resolve(STORE_DIR, 'audit-logs.json');
  const BACKUP_DIR = path.resolve(STORE_DIR, 'backups');
  const FONNTE_CONFIG_FILE = path.resolve(STORE_DIR, 'fonnte-config.json');
  const FONNTE_LOGS_FILE = path.resolve(STORE_DIR, 'fonnte-logs.json');

  interface ServerStoreData {
    version: number;
    updatedAt: string;
    permohonan: any[];
    pegawai: any[];
  }

  const ensureStoreDir = () => {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
  };

  const writeAtomicJsonFile = (targetFile: string, payload: any) => {
    ensureStoreDir();
    const resolvedTarget = path.resolve(targetFile);
    if (!resolvedTarget.startsWith(STORE_DIR + path.sep)) {
      throw new Error('Invalid store file path.');
    }
    const base = path.basename(resolvedTarget);
    const tmpFile = path.resolve(STORE_DIR, `.${base}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
    if (!tmpFile.startsWith(STORE_DIR + path.sep)) {
      throw new Error('Invalid temp store file path.');
    }
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tmpFile, resolvedTarget);
  };

  const readServerStore = (): ServerStoreData => {
    try {
      ensureStoreDir();
      if (!fs.existsSync(STORE_FILE)) {
        return { version: 1, updatedAt: new Date().toISOString(), permohonan: [], pegawai: [] };
      }
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        version: 1,
        updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        permohonan: Array.isArray(parsed?.permohonan) ? parsed.permohonan : [],
        pegawai: Array.isArray(parsed?.pegawai) ? parsed.pegawai : []
      };
    } catch (err) {
      console.error('Failed reading server store:', err);
      return { version: 1, updatedAt: new Date().toISOString(), permohonan: [], pegawai: [] };
    }
  };

  const writeServerStore = (data: ServerStoreData) => {
    writeAtomicJsonFile(STORE_FILE, data);
  };

  // System config helpers moved near top of startServer() for shared endpoint access

  const enrichFonnteLogEntry = (entry: any) => {
    if (!entry || typeof entry !== 'object') return entry;
    const ts = entry.timestamp || new Date().toISOString();
    return {
      ...entry,
      timestamp: ts,
      timestampWita: entry.timestampWita || formatDateWita(ts),
      timestampDisplayWita: entry.timestampDisplayWita || formatDateTimeWita(ts)
    };
  };

  const readFonnteLogs = (): any[] => {
    try {
      ensureStoreDir();
      if (!fs.existsSync(FONNTE_LOGS_FILE)) return [];
      const parsed = JSON.parse(fs.readFileSync(FONNTE_LOGS_FILE, 'utf-8'));
      return Array.isArray(parsed) ? parsed.map(enrichFonnteLogEntry) : [];
    } catch {
      return [];
    }
  };

  const appendFonnteLog = (entry: any) => {
    try {
      const normalizedEntry = enrichFonnteLogEntry(entry);
      const current = readFonnteLogs();
      const updated = [normalizedEntry, ...current].slice(0, 200);
      writeAtomicJsonFile(FONNTE_LOGS_FILE, updated);
    } catch (err) {
      console.error('Failed writing Fonnte log:', err);
    }
  };

  const markFonnteLogsSupersededOnCancel = (
    permohonanId: string,
    reason: string,
    actorName: string,
    waktuWita: string
  ): number => {
    try {
      const targetId = String(permohonanId || '').trim();
      if (!targetId) return 0;
      const current = readFonnteLogs();
      let updatedCount = 0;
      const nextLogs = current.map((entry: any) => {
        if (!entry || typeof entry !== 'object') return entry;
        const entryReqId = String(entry.permohonanId || entry.requestId || '').trim();
        const entryStage = String(entry.stage || '').trim().toUpperCase();
        if (
          entryReqId === targetId &&
          entryStage !== 'CANCELLED' &&
          entryStage !== 'REVOKED' &&
          entryStage !== 'TEST_ADMIN' &&
          !entry.supersededByCancellation
        ) {
          updatedCount += 1;
          return {
            ...entry,
            supersededByCancellation: true,
            cancelledAtWita: waktuWita,
            cancelledByName: actorName,
            cancellationReason: reason,
            note: entry.note || `Dihentikan / ditandai non-aktif pada ${waktuWita} karena permohonan ${targetId} dibatalkan.`
          };
        }
        return entry;
      });
      if (updatedCount > 0) {
        writeAtomicJsonFile(FONNTE_LOGS_FILE, nextLogs);
      }
      return updatedCount;
    } catch (err) {
      console.error('Failed marking Fonnte logs superseded:', err);
      return 0;
    }
  };

  const normalizeLifecycleFieldsOnPermohonan = (item: any) => {
    if (!item || typeof item !== 'object') return item;
    const lifecycleStatus = resolveLifecycleStatus(item);
    const isInactive = lifecycleStatus !== 'ACTIVE';
    const enriched = {
      ...item,
      lifecycleStatus,
      isInactive
    };
    if (isInactive) {
      const summary = buildCancellationSummary(enriched);
      if (summary) {
        enriched.cancellationSummary = summary;
      }
    } else if ('cancellationSummary' in enriched) {
      delete enriched.cancellationSummary;
    }
    return enriched;
  };

  const mergePegawaiLists = (existing: any[], incoming: any[]): any[] => {
    const map = new Map<string, any>();
    for (const item of existing) {
      if (item?.id) map.set(String(item.id), item);
    }
    for (const item of incoming) {
      if (!item?.id) continue;
      const id = String(item.id);
      const prev = map.get(id) || {};
      const nextNoHp = item.noHp !== undefined && item.noHp !== null && String(item.noHp).trim() !== ''
        ? normalizeWhatsAppNumber(item.noHp)
        : (item.noHp === '' ? '' : (prev.noHp || ''));
      map.set(id, { ...prev, ...item, id, noHp: nextNoHp });
    }
    return Array.from(map.values());
  };

  const getRecursiveSubordinateIdsServer = (supervisorId: string, pegawaiList: any[]): Set<string> => {
    const childrenMap = new Map<string, string[]>();
    for (const p of pegawaiList) {
      if (!p?.id || !p?.atasanLangsungId || p.atasanLangsungId === p.id) continue;
      const sup = String(p.atasanLangsungId);
      const list = childrenMap.get(sup) || [];
      list.push(String(p.id));
      childrenMap.set(sup, list);
    }
    const visited = new Set<string>([supervisorId]);
    const subs = new Set<string>();
    const queue: string[] = [supervisorId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const childId of childrenMap.get(cur) || []) {
        if (visited.has(childId)) continue;
        visited.add(childId);
        subs.add(childId);
        queue.push(childId);
      }
    }
    return subs;
  };

  const mergeAuditTrails = (a: any[] = [], b: any[] = []): any[] => {
    const map = new Map<string, any>();
    for (const entry of [...a, ...b]) {
      if (!entry || typeof entry !== 'object') continue;
      const key = entry.id || `${entry.waktu || ''}|${entry.aksi || ''}|${entry.olehPegawaiId || ''}`;
      if (!map.has(key)) map.set(key, entry);
    }
    return Array.from(map.values());
  };

  const getStatusRank = (item: any): number => {
    const status = String(item?.status || '').toUpperCase();
    if (status === 'DRAFT') return 0;
    if (status === 'MENUNGGU_VERIFIKASI_HR') return 1;
    if (status === 'MENUNGGU_ATASAN_LANGSUNG') return 2;
    if (status === 'MENUNGGU_KADILMILTI') return 3;
    if (['DISETUJUI', 'DISETUJUI_DENGAN_PERUBAHAN', 'DITANGGUHKAN', 'DITOLAK', 'DIBATALKAN'].includes(status)) {
      return item?.keputusanKadilmilti ? 5 : 4;
    }
    return 1;
  };

  const mergePermohonanRecord = (existing: any, incoming: any): any => {
    if (!existing) return incoming;
    if (!incoming) return existing;
    const existingTime = Date.parse(existing.updatedAt || existing.serverSavedAt || existing.tanggalPengajuan || '') || 0;
    const incomingTime = Date.parse(incoming.updatedAt || incoming.serverSavedAt || incoming.tanggalPengajuan || '') || 0;
    const existingRank = getStatusRank(existing);
    const incomingRank = getStatusRank(incoming);
    const existingLifecycle = resolveLifecycleStatus(existing);
    const incomingLifecycle = resolveLifecycleStatus(incoming);

    const preferIncoming =
      (existingLifecycle === 'ACTIVE' || incomingLifecycle !== 'ACTIVE') &&
      (incomingTime > existingTime || (incomingTime === existingTime && incomingRank >= existingRank) || incomingRank > existingRank);
    const base = preferIncoming ? { ...existing, ...incoming } : { ...incoming, ...existing };

    // Always preserve richest nested approval/metadata fields
    base.verifikasiHr = incoming.verifikasiHr || existing.verifikasiHr;
    base.persetujuanAtasanLangsung = incoming.persetujuanAtasanLangsung || existing.persetujuanAtasanLangsung;
    base.keputusanKadilmilti = incoming.keputusanKadilmilti || existing.keputusanKadilmilti;
    base.plhPersetujuan = incoming.plhPersetujuan || existing.plhPersetujuan;
    base.metadataPenangguhan = incoming.metadataPenangguhan || existing.metadataPenangguhan;
    base.rekomendasiBatalAtasan = incoming.rekomendasiBatalAtasan || existing.rekomendasiBatalAtasan;
    base.pengajuanPembatalan = incoming.pengajuanPembatalan || existing.pengajuanPembatalan;
    base.alasanBatal = incoming.alasanBatal || existing.alasanBatal;
    base.cancelledBy = incoming.cancelledBy || existing.cancelledBy;
    base.cancelledAtWita = incoming.cancelledAtWita || existing.cancelledAtWita;
    base.voidedAtWita = incoming.voidedAtWita || existing.voidedAtWita;
    base.archivedAtWita = incoming.archivedAtWita || existing.archivedAtWita;

    // Never allow an already-inactive record to revert to ACTIVE during merges
    if (incomingLifecycle === 'ARCHIVED' || existingLifecycle === 'ARCHIVED') {
      base.lifecycleStatus = 'ARCHIVED';
    } else if (incomingLifecycle === 'VOID' || existingLifecycle === 'VOID') {
      base.lifecycleStatus = 'VOID';
    } else if (incomingLifecycle === 'CANCELLED' || existingLifecycle === 'CANCELLED') {
      base.lifecycleStatus = 'CANCELLED';
      if (existingLifecycle !== 'ACTIVE' && incomingLifecycle === 'ACTIVE') {
        base.status = existing.status;
      }
    } else {
      base.lifecycleStatus = 'ACTIVE';
    }

    base.auditTrail = mergeAuditTrails(
      Array.isArray(existing.auditTrail) ? existing.auditTrail : [],
      Array.isArray(incoming.auditTrail) ? incoming.auditTrail : []
    );
    return base;
  };

  const mergePermohonanCollections = (first: any[], second: any[]): any[] => {
    const map = new Map<string, any>();
    for (const item of [...first, ...second]) {
      if (!item || !item.id) continue;
      const id = String(item.id);
      if (map.has(id)) {
        map.set(id, mergePermohonanRecord(map.get(id), item));
      } else {
        map.set(id, item);
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const ta = Date.parse(a.tanggalPengajuan || a.serverSavedAt || '') || 0;
      const tb = Date.parse(b.tanggalPengajuan || b.serverSavedAt || '') || 0;
      if (tb !== ta) return tb - ta;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });
  };

  const getMysqlConfig = () => ({
    host: process.env.DB_HOST || process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || Number(process.env.MYSQL_PORT) || 3306,
    user: process.env.DB_USER || process.env.MYSQL_USER || 'root',
    password: process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '',
    database: process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_cuti_dilmilti5',
    connectTimeout: 2500
  });

  const tryReadMysqlPermohonan = async (): Promise<{ connected: boolean; rows: any[] }> => {
    let conn;
    try {
      conn = await mysql.createConnection(getMysqlConfig());
      const [permohonanRows]: any = await conn.query('SELECT * FROM permohonan_cuti ORDER BY tanggal_pengajuan DESC');
      await conn.end();
      const rows = (permohonanRows || []).map((c: any) => ({
        id: c.id,
        nomorSurat: c.nomor_surat,
        pegawaiId: c.pegawai_id,
        namaPegawai: c.nama_pegawai || '',
        jenisCuti: c.jenis_cuti,
        alasanCuti: c.alasan_cuti,
        tanggalMulai: String(c.tanggal_mulai).slice(0, 10),
        tanggalSelesai: String(c.tanggal_selesai).slice(0, 10),
        jumlahHari: c.jumlah_hari,
        alamatSelamaCuti: c.alamat_selama_cuti,
        noHpSelamaCuti: c.no_hp_selama_cuti,
        plhPegawaiId: c.plh_pegawai_id,
        status: c.status,
        tanggalPengajuan: String(c.tanggal_pengajuan).slice(0, 10),
        catatanVerifikasiHr: c.catatan_verifikasi_hr || undefined,
        tglVerifikasiHr: c.tgl_verifikasi_hr || undefined,
        catatanAtasanLangsung: c.catatan_atasan_langsung || undefined,
        tglApprovalAtasanLangsung: c.tgl_approval_atasan_langsung || undefined,
        catatanKadilmilti: c.catatan_kadilmilti || undefined,
        tglKeputusanKadilmilti: c.tgl_keputusan_kadilmilti || undefined
      }));
      return { connected: true, rows };
    } catch {
      if (conn) await conn.end().catch(() => {});
      return { connected: false, rows: [] };
    }
  };

  const tryUpsertMysqlPermohonan = async (c: any): Promise<boolean> => {
    let conn;
    try {
      conn = await mysql.createConnection(getMysqlConfig());
      await conn.query(`
        INSERT INTO permohonan_cuti
        (id, nomor_surat, pegawai_id, jenis_cuti, alasan_cuti, tanggal_mulai, tanggal_selesai, jumlah_hari, alamat_selama_cuti, no_hp_selama_cuti, plh_pegawai_id, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
        nomor_surat=VALUES(nomor_surat), pegawai_id=VALUES(pegawai_id), jenis_cuti=VALUES(jenis_cuti), alasan_cuti=VALUES(alasan_cuti),
        tanggal_mulai=VALUES(tanggal_mulai), tanggal_selesai=VALUES(tanggal_selesai), jumlah_hari=VALUES(jumlah_hari),
        alamat_selama_cuti=VALUES(alamat_selama_cuti), no_hp_selama_cuti=VALUES(no_hp_selama_cuti), plh_pegawai_id=VALUES(plh_pegawai_id), status=VALUES(status)
      `, [
        String(c.id),
        String(c.nomorSurat || ('CUTI/' + c.id)),
        String(c.pegawaiId),
        String(c.jenisCuti),
        String(c.alasanCuti || ''),
        String(c.tanggalMulai),
        String(c.tanggalSelesai),
        Number(c.jumlahHari) || 1,
        String(c.alamatSelamaCuti || ''),
        String(c.noHpSelamaCuti || ''),
        c.plhPegawaiId ? String(c.plhPegawaiId) : null,
        String(c.status || 'MENUNGGU_VERIFIKASI_HR')
      ]);
      await conn.end();
      return true;
    } catch {
      if (conn) await conn.end().catch(() => {});
      return false;
    }
  };

  const isValidIsoDateOnly = (raw: string): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
    const parsed = new Date(`${raw}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === raw;
  };

  const validatePermohonanPayload = (
    body: any,
    options: { isNew?: boolean } = {}
  ): { valid: boolean; message?: string } => {
    if (!body || typeof body !== 'object') {
      return { valid: false, message: 'Payload permohonan tidak valid.' };
    }
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const pegawaiId = typeof body.pegawaiId === 'string' ? body.pegawaiId.trim() : '';
    const jenisCuti = typeof body.jenisCuti === 'string' ? body.jenisCuti.trim() : '';
    const tanggalMulai = typeof body.tanggalMulai === 'string' ? body.tanggalMulai.trim().slice(0, 10) : '';
    const tanggalSelesai = typeof body.tanggalSelesai === 'string' ? body.tanggalSelesai.trim().slice(0, 10) : '';
    const alasanCuti = typeof body.alasanCuti === 'string' ? body.alasanCuti.trim() : '';
    const alamatSelamaCuti = typeof body.alamatSelamaCuti === 'string' ? body.alamatSelamaCuti.trim() : '';
    const noHpSelamaCuti = typeof body.noHpSelamaCuti === 'string' ? body.noHpSelamaCuti.trim() : '';
    const jumlahHari = Number(body.jumlahHari);

    if (!id || id.length > 80) return { valid: false, message: 'ID permohonan wajib diisi dan valid.' };
    if (!pegawaiId || pegawaiId.length > 80) return { valid: false, message: 'ID pegawai pemohon wajib diisi.' };
    if (!jenisCuti || jenisCuti.length > 80) return { valid: false, message: 'Jenis cuti wajib diisi.' };
    if (!isValidIsoDateOnly(tanggalMulai)) return { valid: false, message: 'Tanggal mulai cuti tidak valid (YYYY-MM-DD).' };
    if (!isValidIsoDateOnly(tanggalSelesai)) return { valid: false, message: 'Tanggal selesai cuti tidak valid (YYYY-MM-DD).' };
    if (tanggalSelesai < tanggalMulai) {
      return { valid: false, message: 'Tanggal selesai cuti tidak boleh lebih awal dari tanggal mulai.' };
    }
    if (!Number.isFinite(jumlahHari) || jumlahHari <= 0) {
      return { valid: false, message: 'Jumlah hari cuti wajib lebih dari 0.' };
    }
    if (!alasanCuti) {
      return { valid: false, message: 'Alasan permohonan cuti wajib diisi sebelum ID permohonan diterbitkan.' };
    }
    if (!alamatSelamaCuti) {
      return { valid: false, message: 'Alamat selama cuti wajib diisi sebelum ID permohonan diterbitkan.' };
    }
    if (noHpSelamaCuti && !isValidWhatsAppNumber(noHpSelamaCuti)) {
      return { valid: false, message: 'Nomor HP/WhatsApp selama cuti tidak valid (format 08... atau 628...).' };
    }
    if (options.isNew && resolveLifecycleStatus(body) !== 'ACTIVE') {
      return {
        valid: false,
        message: 'Tidak dapat menerbitkan ID cuti baru langsung dalam status non-aktif / dibatalkan.'
      };
    }
    return { valid: true };
  };

  // Persistent Storage Status Endpoint
  app.get('/api/storage/status', async (_req, res) => {
    try {
      const store = readServerStore();
      const mysqlState = await tryReadMysqlPermohonan();
      const merged = mysqlState.connected
        ? mergePermohonanCollections(store.permohonan, mysqlState.rows)
        : store.permohonan;
      const backend = mysqlState.connected ? 'MYSQL+SERVER_STORE' : 'SERVER_STORE';
      return res.json({
        success: true,
        backend,
        mysqlConnected: mysqlState.connected,
        totalPermohonan: merged.length,
        updatedAt: store.updatedAt
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal memeriksa penyimpanan persisten server: ' + (err?.message || 'Error internal')
      });
    }
  });

  // Persistent Storage Read Endpoint (merges MySQL when available + atomic server store + lifecycle filter support)
  app.get('/api/storage/permohonan', async (req, res) => {
    try {
      const store = readServerStore();
      const mysqlState = await tryReadMysqlPermohonan();
      const merged = mysqlState.connected
        ? mergePermohonanCollections(store.permohonan, mysqlState.rows)
        : store.permohonan;
      let permohonan = merged.map(normalizeLifecycleFieldsOnPermohonan);

      const includeInactiveRaw = String(req.query.includeInactive ?? '').trim().toLowerCase();
      const lifecycleFilter = String(req.query.lifecycle ?? '').trim().toUpperCase();
      if (includeInactiveRaw === 'false' || includeInactiveRaw === '0') {
        permohonan = permohonan.filter((item: any) => !item.isInactive);
      }
      if (lifecycleFilter && ['ACTIVE', 'CANCELLED', 'VOID', 'ARCHIVED'].includes(lifecycleFilter)) {
        permohonan = permohonan.filter((item: any) => item.lifecycleStatus === lifecycleFilter);
      }

      const backend = mysqlState.connected ? 'MYSQL+SERVER_STORE' : 'SERVER_STORE';
      return res.json({
        success: true,
        backend,
        mysqlConnected: mysqlState.connected,
        permohonan,
        updatedAt: store.updatedAt
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal memuat daftar permohonan dari server: ' + (err?.message || 'Error internal')
      });
    }
  });

  // Persistent Storage Save Endpoint (Create or Upsert - strict pre-ID validation)
  app.post('/api/storage/permohonan', async (req, res) => {
    const incoming = req.body?.permohonan || req.body;
    const store = readServerStore();
    const incomingId = typeof incoming?.id === 'string' ? incoming.id.trim() : '';
    const existing = incomingId
      ? store.permohonan.find((item: any) => String(item.id) === incomingId)
      : undefined;

    if (existing && isInactivePermohonan(existing)) {
      return res.status(409).json({
        success: false,
        blocked: true,
        lifecycleStatus: resolveLifecycleStatus(existing),
        message: `ID cuti ${existing.id} berstatus ${getInactiveLifecycleLabel(existing)} dan tidak dapat dimodifikasi.`
      });
    }

    const check = validatePermohonanPayload(incoming, { isNew: !existing });
    if (!check.valid) {
      return res.status(400).json({ success: false, message: check.message });
    }

    try {
      const savedAt = new Date().toISOString();
      const sanitizedRecord = {
        ...incoming,
        id: String(incoming.id).trim(),
        pegawaiId: String(incoming.pegawaiId).trim(),
        jenisCuti: String(incoming.jenisCuti).trim(),
        tanggalMulai: String(incoming.tanggalMulai).slice(0, 10),
        tanggalSelesai: String(incoming.tanggalSelesai).slice(0, 10),
        jumlahHari: Math.max(1, Number(incoming.jumlahHari) || 1),
        lifecycleStatus: resolveLifecycleStatus(incoming),
        serverSavedAt: savedAt,
        updatedAt: savedAt
      };

      const mergedRecord = existing ? mergePermohonanRecord(existing, sanitizedRecord) : sanitizedRecord;
      mergedRecord.serverSavedAt = savedAt;
      mergedRecord.updatedAt = savedAt;
      const normalizedRecord = normalizeLifecycleFieldsOnPermohonan(mergedRecord);

      const updatedList = existing
        ? store.permohonan.map((item: any) => (String(item.id) === normalizedRecord.id ? normalizedRecord : item))
        : [normalizedRecord, ...store.permohonan];

      writeServerStore({
        version: 1,
        updatedAt: savedAt,
        permohonan: updatedList,
        pegawai: store.pegawai
      });

      const mysqlSaved = await tryUpsertMysqlPermohonan(normalizedRecord);
      const backend = mysqlSaved ? 'MYSQL+SERVER_STORE' : 'SERVER_STORE';

      return res.json({
        success: true,
        backend,
        permohonan: normalizedRecord,
        savedAt,
        message: mysqlSaved
          ? 'Permohonan tersimpan permanen ke MySQL & penyimpanan server.'
          : 'Permohonan tersimpan permanen ke penyimpanan server (tersinkron lintas perangkat).'
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal menyimpan permohonan ke server: ' + (err?.message || 'Error internal')
      });
    }
  });

  // Persistent Storage Update Endpoint (Guards inactive IDs & logs cancellations)
  app.post('/api/storage/permohonan/update', async (req, res) => {
    const incoming = req.body?.permohonan || req.body;
    const id = typeof incoming?.id === 'string' ? incoming.id.trim() : '';
    if (!id || id.length > 80) {
      return res.status(400).json({ success: false, message: 'ID permohonan wajib diisi untuk pembaruan.' });
    }

    try {
      const savedAt = new Date().toISOString();
      const store = readServerStore();
      const existing = store.permohonan.find((item: any) => String(item.id) === id);

      if (!existing) {
        const check = validatePermohonanPayload(incoming, { isNew: true });
        if (!check.valid) {
          return res.status(404).json({ success: false, message: 'Permohonan tidak ditemukan di server dan payload tidak lengkap.' });
        }
      }

      const incomingLifecycle = resolveLifecycleStatus(incoming);
      const existingLifecycle = existing ? resolveLifecycleStatus(existing) : 'ACTIVE';
      const requesterRole = String(req.headers['x-user-role'] || '').trim().toUpperCase();

      if (existing && existingLifecycle !== 'ACTIVE') {
        const isAdminArchiving =
          requesterRole === 'ADMIN' &&
          incomingLifecycle === 'ARCHIVED' &&
          existingLifecycle !== 'ARCHIVED';
        if (!isAdminArchiving) {
          return res.status(409).json({
            success: false,
            blocked: true,
            lifecycleStatus: existingLifecycle,
            message: `Pembaruan ditolak: ID cuti ${id} sudah berstatus ${getInactiveLifecycleLabel(existing)} dan terkunci.`
          });
        }
      }

      if (existing && String(existing.status || '').toUpperCase() === 'DITOLAK' && incomingLifecycle === 'ACTIVE' && String(incoming.status || '').toUpperCase() !== 'DITOLAK') {
        return res.status(409).json({
          success: false,
          blocked: true,
          message: `Pembaruan ditolak: Permohonan ${id} sudah berstatus DITOLAK final.`
        });
      }

      if (existingLifecycle === 'ACTIVE' && incomingLifecycle !== 'ACTIVE') {
        const reasonCandidate = String(
          incoming?.cancelledBy?.alasan ||
          incoming?.alasanBatal ||
          incoming?.keputusanKadilmilti?.catatan ||
          ''
        ).trim();
        if (!reasonCandidate) {
          return res.status(400).json({
            success: false,
            message: 'Alasan pembatalan / penonaktifan wajib diisi dan tidak boleh kosong.'
          });
        }
        if ((incomingLifecycle === 'VOID' || incomingLifecycle === 'ARCHIVED') && requesterRole && requesterRole !== 'ADMIN') {
          return res.status(403).json({
            success: false,
            message: `Akses ditolak: Status ${incomingLifecycle} hanya dapat ditetapkan oleh Administrator.`
          });
        }
      }

      const mergedRecord = existing
        ? mergePermohonanRecord(existing, { ...incoming, id, updatedAt: savedAt, serverSavedAt: savedAt })
        : { ...incoming, id, updatedAt: savedAt, serverSavedAt: savedAt };

      mergedRecord.updatedAt = savedAt;
      mergedRecord.serverSavedAt = savedAt;
      const normalizedRecord = normalizeLifecycleFieldsOnPermohonan(mergedRecord);

      const updatedList = existing
        ? store.permohonan.map((item: any) => (String(item.id) === id ? normalizedRecord : item))
        : [normalizedRecord, ...store.permohonan];

      writeServerStore({
        version: 1,
        updatedAt: savedAt,
        permohonan: updatedList,
        pegawai: store.pegawai
      });

      if (normalizedRecord.isInactive) {
        const cancelReason = String(
          normalizedRecord.cancelledBy?.alasan ||
          normalizedRecord.alasanBatal ||
          'Permohonan dibatalkan / dinonaktifkan.'
        ).trim();
        const actorName = String(normalizedRecord.cancelledBy?.nama || 'Pejabat / Pemohon');
        const waktuWita = String(
          normalizedRecord.cancelledAtWita ||
          normalizedRecord.voidedAtWita ||
          normalizedRecord.archivedAtWita ||
          formatWitaAuditTimestamp()
        );
        markFonnteLogsSupersededOnCancel(id, cancelReason, actorName, waktuWita);
      }

      const mysqlSaved = await tryUpsertMysqlPermohonan(normalizedRecord);
      const backend = mysqlSaved ? 'MYSQL+SERVER_STORE' : 'SERVER_STORE';

      return res.json({
        success: true,
        backend,
        permohonan: normalizedRecord,
        savedAt,
        message: 'Perubahan permohonan tersimpan di server.'
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal memperbarui permohonan di server: ' + (err?.message || 'Error internal')
      });
    }
  });

  // Unified Cancellation / Void / Archive Endpoint (Enforces State Machine, Role/Scope, WITA Audit, FIFO Rollback & Fonnte Halt)
  app.post('/api/storage/permohonan/cancel', async (req, res) => {
    const requesterId = String(req.headers['x-user-id'] || '').trim();
    const requesterRole = String(req.headers['x-user-role'] || '').trim().toUpperCase();
    if (!requesterId || !requesterRole) {
      return res.status(401).json({
        success: false,
        message: 'Identitas pengguna (x-user-id dan x-user-role) wajib disertakan untuk pembatalan.'
      });
    }

    const body = req.body || {};
    const permohonanId = String(body.permohonanId || body.permohonan?.id || '').trim();
    const actionType = String(body.actionType || '').trim() as CancellationActionType;
    const reason = String(body.reason || body.alasan || '').trim();
    const targetStatus = body.targetStatus === 'DITANGGUHKAN' ? 'DITANGGUHKAN' : 'DIBATALKAN';

    if (!permohonanId || !actionType) {
      return res.status(400).json({
        success: false,
        message: 'permohonanId dan actionType pembatalan wajib diisi.'
      });
    }

    try {
      const store = readServerStore();
      const sysCfg = readSystemConfig();
      const effectivePegawaiList = mergePegawaiLists(INITIAL_PEGAWAI, store.pegawai || []);
      const existing = (store.permohonan || []).find((item: any) => String(item.id) === permohonanId);

      if (!existing) {
        return res.status(404).json({
          success: false,
          message: `Permohonan cuti ${permohonanId} tidak ditemukan di penyimpanan server.`
        });
      }

      const actor = effectivePegawaiList.find((p: any) => String(p?.id) === requesterId);
      if (!actor || String(actor.role || '').trim().toUpperCase() !== requesterRole) {
        return res.status(403).json({
          success: false,
          message: 'Akses ditolak: identitas atau peran aktor tidak cocok dengan data personel aktif.'
        });
      }

      const plhList = Array.isArray(sysCfg.plhDelegations) ? sysCfg.plhDelegations : [];
      const actorPlhFlags = {
        isCurrentUserPlhKadilmilti: plhList.some((d: any) => d?.aktif && d?.jabatanTarget === 'KADILMILTI' && String(d?.plhPegawaiId) === actor.id),
        isCurrentUserPlhWakadilmilti: plhList.some((d: any) => d?.aktif && d?.jabatanTarget === 'WAKADILMILTI' && String(d?.plhPegawaiId) === actor.id),
        isCurrentUserPlhAtasanLangsung: plhList.some((d: any) => d?.aktif && d?.jabatanTarget === 'ATASAN_LANGSUNG' && String(d?.plhPegawaiId) === actor.id)
      };

      const validation = validateCancellationTransition({
        actionType,
        actor,
        permohonan: existing,
        pegawaiList: effectivePegawaiList,
        plhFlags: actorPlhFlags,
        reason,
        targetStatus
      });

      if (!validation.valid || !validation.normalizedReason) {
        const statusCode = isInactivePermohonan(existing) && actionType !== 'ADMIN_ARCHIVE' ? 409 : 400;
        return res.status(statusCode).json({
          success: false,
          blocked: statusCode === 409,
          message: validation.message || 'Transisi pembatalan tidak diizinkan.'
        });
      }

      const cleanReason = validation.normalizedReason;
      const savedAt = new Date().toISOString();
      const waktuWita = formatWitaAuditTimestamp(savedAt);
      const nextLifecycleStatus = validation.nextLifecycleStatus || resolveLifecycleStatus(body.permohonan || existing);

      // Reconcile server-side pegawai FIFO quota if server store indicates quota was deducted
      let updatedPegawaiList = store.pegawai || [];
      let quotaRollbackNote = '';
      if (
        (nextLifecycleStatus !== 'ACTIVE' || targetStatus === 'DITANGGUHKAN') &&
        isQuotaCurrentlyDeducted(existing) &&
        !(body.permohonan && body.permohonan.kuotaSudahDipotong === false)
      ) {
        const applicantInStore = effectivePegawaiList.find((p: any) => String(p?.id) === String(existing.pegawaiId));
        if (applicantInStore) {
          const { nextKuota, returned } = rollbackFifoDeduction(
            applicantInStore.kuotaCuti,
            existing.jumlahHari,
            existing.rincianPotongKuota
          );
          const normalizedKuota = normalizeKuotaCutiForSave(nextKuota);
          const updatedApplicant = { ...applicantInStore, kuotaCuti: normalizedKuota };
          updatedPegawaiList = mergePegawaiLists(updatedPegawaiList, [updatedApplicant]);
          quotaRollbackNote = `Rekonsiliasi server FIFO +${existing.jumlahHari} hari (${formatFifoDeductionText(returned)}).`;
        }
      }

      const incomingSnapshot = body.permohonan && typeof body.permohonan === 'object' ? body.permohonan : {};
      const mergedRecord = mergePermohonanRecord(existing, {
        ...incomingSnapshot,
        id: permohonanId,
        alasanBatal: incomingSnapshot.alasanBatal || cleanReason,
        lifecycleStatus: nextLifecycleStatus,
        cancelledBy:
          incomingSnapshot.cancelledBy ||
          buildCancelledByMetadata({ actor, alasan: cleanReason, waktuWita }),
        ...(nextLifecycleStatus === 'CANCELLED' ? { status: incomingSnapshot.status || 'DIBATALKAN', cancelledAtWita: incomingSnapshot.cancelledAtWita || waktuWita, kuotaSudahDipotong: false } : {}),
        ...(nextLifecycleStatus === 'VOID' ? { status: 'DIBATALKAN', voidedAtWita: incomingSnapshot.voidedAtWita || waktuWita, cancelledAtWita: incomingSnapshot.cancelledAtWita || waktuWita, kuotaSudahDipotong: false } : {}),
        ...(nextLifecycleStatus === 'ARCHIVED' ? { status: existing.status === 'DIBATALKAN' ? 'DIBATALKAN' : 'DIBATALKAN', archivedAtWita: incomingSnapshot.archivedAtWita || waktuWita, kuotaSudahDipotong: false } : {})
      });

      const hasRecentServerAudit = Array.isArray(mergedRecord.auditTrail) && mergedRecord.auditTrail.some(
        (entry: any) =>
          String(entry?.olehPegawaiId || '') === actor.id &&
          String(entry?.alasan || '').trim() === cleanReason &&
          String(entry?.statusSesudah || '').toUpperCase().includes(nextLifecycleStatus)
      );
      if (!hasRecentServerAudit) {
        const auditEntry = buildStructuredAuditEntry({
          actor,
          aksi: `${actionType} (${nextLifecycleStatus})`,
          alasan: cleanReason,
          statusSebelum: String(existing.status || ''),
          statusSesudah: nextLifecycleStatus === 'ACTIVE' ? targetStatus : nextLifecycleStatus,
          dampakKuota: quotaRollbackNote || (incomingSnapshot.kuotaSudahDipotong === false ? 'Kuota telah direkonsiliasi / tetap utuh.' : 'Tidak ada pemotongan kuota.'),
          timestamp: savedAt
        });
        mergedRecord.auditTrail = [...(Array.isArray(mergedRecord.auditTrail) ? mergedRecord.auditTrail : []), auditEntry];
      }

      mergedRecord.updatedAt = savedAt;
      mergedRecord.serverSavedAt = savedAt;
      const normalizedRecord = normalizeLifecycleFieldsOnPermohonan(mergedRecord);

      const updatedPermohonanList = store.permohonan.map((item: any) =>
        String(item.id) === permohonanId ? normalizedRecord : item
      );

      writeServerStore({
        version: 1,
        updatedAt: savedAt,
        permohonan: updatedPermohonanList,
        pegawai: updatedPegawaiList
      });

      let haltedFonnteLogs = 0;
      if (normalizedRecord.isInactive) {
        haltedFonnteLogs = markFonnteLogsSupersededOnCancel(
          permohonanId,
          cleanReason,
          actor.nama,
          waktuWita
        );
      }

      const mysqlSaved = await tryUpsertMysqlPermohonan(normalizedRecord);
      const backend = mysqlSaved ? 'MYSQL+SERVER_STORE' : 'SERVER_STORE';

      return res.json({
        success: true,
        backend,
        permohonan: normalizedRecord,
        haltedFonnteLogs,
        savedAt,
        message: `Permohonan ${permohonanId} berhasil diproses (${nextLifecycleStatus}).`
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal memproses pembatalan permohonan di server: ' + (err?.message || 'Error internal')
      });
    }
  });

  // Anti-IDOR Single Leave Document Endpoint (Ownership + Role + Hierarchy + Lifecycle Metadata)
  app.get('/api/storage/permohonan/:id', async (req, res) => {
    const docId = String(req.params.id || '').trim();
    const requesterId = String(req.headers['x-user-id'] || '').trim();
    const requesterRole = String(req.headers['x-user-role'] || '').trim().toUpperCase();

    if (!docId || docId.length > 80) {
      return res.status(400).json({ success: false, message: 'ID dokumen cuti tidak valid.' });
    }
    if (!requesterId || !requesterRole) {
      return res.status(401).json({ success: false, message: 'Identitas pengguna diperlukan untuk mengakses dokumen cuti.' });
    }

    try {
      const store = readServerStore();
      const mysqlState = await tryReadMysqlPermohonan();
      const allPermohonan = mysqlState.connected
        ? mergePermohonanCollections(store.permohonan, mysqlState.rows)
        : store.permohonan;
      const doc = allPermohonan.find((item: any) => String(item.id) === docId);

      if (!doc) {
        return res.status(404).json({ success: false, message: 'Dokumen permohonan cuti tidak ditemukan.' });
      }

      const effectivePegawaiList = mergePegawaiLists(INITIAL_PEGAWAI, store.pegawai || []);
      const requesterPegawai = effectivePegawaiList.find((p: any) => String(p?.id) === requesterId);
      const applicantPegawai = effectivePegawaiList.find((p: any) => String(p?.id) === String(doc.pegawaiId));

      const isOwner = String(doc.pegawaiId) === requesterId;
      let isPrivileged = requesterRole === 'ADMIN' || requesterRole === 'KADILMILTI';
      if (!isPrivileged && HR_ROLES.has(requesterRole)) {
        const hrEntity = requesterPegawai || { id: requesterId, role: requesterRole };
        if (isHrAuthorizedForPermohonan(hrEntity, doc, applicantPegawai)) {
          isPrivileged = true;
        } else if (
          resolvePegawaiHrScope(hrEntity) === 'DILMILTI_V' &&
          (applicantPegawai?.role === 'KADILMIL' || applicantPegawai?.role === 'KADILMILTOR' || Boolean(doc.keputusanKadilmilti))
        ) {
          isPrivileged = true;
        }
      } else if (!isPrivileged && KADILMILTI_ROLES.has(requesterRole)) {
        const reqSatker = extractSatkerId(requesterPegawai || { role: requesterRole });
        const appScope = resolveApplicantScope(doc, applicantPegawai);
        if (reqSatker === appScope.satkerId) {
          isPrivileged = true;
        }
      }

      const isAssignedPlh = doc.plhPegawaiId && String(doc.plhPegawaiId) === requesterId;
      const isInApprovalTrail =
        String(doc.verifikasiHr?.olehPegawaiId || '') === requesterId ||
        String(doc.persetujuanAtasanLangsung?.olehPegawaiId || '') === requesterId ||
        String(doc.keputusanKadilmilti?.olehPegawaiId || '') === requesterId;
      const recursiveSubs = getRecursiveSubordinateIdsServer(requesterId, effectivePegawaiList);
      const isSupervisor = recursiveSubs.has(String(doc.pegawaiId));

      if (!isOwner && !isPrivileged && !isAssignedPlh && !isInApprovalTrail && !isSupervisor) {
        return res.status(403).json({
          success: false,
          message: 'Akses ditolak (403): Anda tidak memiliki kewenangan untuk melihat atau mencetak dokumen cuti milik pegawai lain.'
        });
      }

      const normalizedDoc = normalizeLifecycleFieldsOnPermohonan(doc);
      return res.json({
        success: true,
        permohonan: normalizedDoc,
        lifecycleStatus: normalizedDoc.lifecycleStatus,
        isInactive: normalizedDoc.isInactive,
        cancellationSummary: normalizedDoc.cancellationSummary ?? null
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal memuat dokumen permohonan cuti: ' + (err?.message || 'Error internal')
      });
    }
  });

  // Persistent Pegawai Storage (ensures noHp & employee updates persist across HP/PC and backend Fonnte)
  app.get('/api/storage/pegawai', (_req, res) => {
    try {
      const store = readServerStore();
      return res.json({
        success: true,
        pegawai: store.pegawai || [],
        updatedAt: store.updatedAt
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal memuat data pegawai dari server: ' + (err?.message || 'Error internal')
      });
    }
  });

  app.post('/api/storage/pegawai', (req, res) => {
    const incomingList = Array.isArray(req.body?.pegawai)
      ? req.body.pegawai
      : (req.body?.pegawai ? [req.body.pegawai] : (req.body?.id ? [req.body] : []));

    if (incomingList.length === 0) {
      return res.status(400).json({ success: false, message: 'Data pegawai tidak valid.' });
    }

    // Validate & normalize noHp if supplied
    const sanitizedIncoming: any[] = [];
    for (const raw of incomingList) {
      if (!raw || typeof raw !== 'object' || !raw.id) {
        return res.status(400).json({ success: false, message: 'ID pegawai wajib diisi.' });
      }
      const rawPhone = raw.noHp !== undefined ? String(raw.noHp || '').trim() : '';
      let normalizedPhone = '';
      if (rawPhone) {
        normalizedPhone = normalizeWhatsAppNumber(rawPhone);
        if (!/^628\d{7,13}$/.test(normalizedPhone)) {
          return res.status(400).json({
            success: false,
            message: `Nomor HP / WhatsApp untuk ${raw.nama || raw.id} tidak valid. Gunakan format Indonesia yang diawali 08... atau 628...`
          });
        }
      }
      sanitizedIncoming.push({
        ...raw,
        id: String(raw.id).trim(),
        noHp: raw.noHp !== undefined ? normalizedPhone : undefined
      });
    }

    try {
      const savedAt = new Date().toISOString();
      const store = readServerStore();
      const mergedPegawai = mergePegawaiLists(store.pegawai || [], sanitizedIncoming);
      writeServerStore({
        version: 1,
        updatedAt: savedAt,
        permohonan: store.permohonan || [],
        pegawai: mergedPegawai
      });
      return res.json({
        success: true,
        pegawai: mergedPegawai,
        savedAt,
        message: 'Data pegawai & nomor WhatsApp berhasil disimpan ke server.'
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal menyimpan data pegawai ke server: ' + (err?.message || 'Error internal')
      });
    }
  });

  // Health Check Endpoint
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'E-Cuti DILMILTI API Server',
      timestamp: new Date().toISOString()
    });
  });

  // Direct MySQL / phpMyAdmin Localhost Connection Tester Endpoint
  app.get('/api/mysql/status', async (req, res) => {
    const host = (req.query.host as string) || process.env.DB_HOST || process.env.MYSQL_HOST || '127.0.0.1';
    const port = Number(req.query.port) || Number(process.env.DB_PORT) || Number(process.env.MYSQL_PORT) || 3306;
    const user = (req.query.user as string) || process.env.DB_USER || process.env.MYSQL_USER || 'root';
    const password = (req.query.password as string) || process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '';
    const database = (req.query.database as string) || process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_cuti_dilmilti5';

    let connection;
    try {
      connection = await mysql.createConnection({
        host,
        port,
        user,
        password,
        database,
        connectTimeout: 4000
      });

      const [versionRows]: any = await connection.query('SELECT VERSION() as version');
      const [tablesRows]: any = await connection.query('SHOW TABLES');
      const tables = tablesRows.map((r: any) => Object.values(r)[0]);

      let stats = { totalPegawai: 0, totalPermohonan: 0 };
      if (tables.includes('pegawai')) {
        const [pRows]: any = await connection.query('SELECT COUNT(*) as cnt FROM pegawai');
        stats.totalPegawai = pRows[0]?.cnt || 0;
      }
      if (tables.includes('permohonan_cuti')) {
        const [cRows]: any = await connection.query('SELECT COUNT(*) as cnt FROM permohonan_cuti');
        stats.totalPermohonan = cRows[0]?.cnt || 0;
      }

      await connection.end();

      return res.json({
        success: true,
        message: 'Koneksi ke Database MySQL / phpMyAdmin (' + database + ') Berhasil!',
        config: { host, port, user, database },
        mysqlVersion: versionRows[0]?.version || 'Unknown',
        tables,
        stats,
        timestamp: new Date().toISOString()
      });
    } catch (err: any) {
      if (connection) await connection.end().catch(() => {});
      return res.json({
        success: false,
        message: 'Koneksi ke MySQL (' + host + ':' + port + ') gagal: ' + err.message,
        error: err.message,
        config: { host, port, user, database }
      });
    }
  });

  // Initialize all tables in MySQL
  app.post('/api/mysql/init-tables', async (req, res) => {
    const {
      host = req.body?.host || process.env.DB_HOST || process.env.MYSQL_HOST || '127.0.0.1',
      port = Number(req.body?.port) || Number(process.env.DB_PORT) || Number(process.env.MYSQL_PORT) || 3306,
      user = req.body?.user || process.env.DB_USER || process.env.MYSQL_USER || 'root',
      password = req.body?.password || process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '',
      database = req.body?.database || process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_cuti_dilmilti5'
    } = req.body || {};

    let rootConn;
    try {
      rootConn = await mysql.createConnection({ host, port, user, password, connectTimeout: 4000 });
      await rootConn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await rootConn.query(`USE \`${database}\``);

      // Create Tables
      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS pegawai (
          id VARCHAR(50) PRIMARY KEY,
          nip_nrp VARCHAR(50) NOT NULL UNIQUE,
          username VARCHAR(50) NULL,
          password VARCHAR(255) DEFAULT 'password123',
          nama VARCHAR(150) NOT NULL,
          kategori ENUM('MILITER', 'PNS') NOT NULL DEFAULT 'PNS',
          pangkat_golongan VARCHAR(100) NOT NULL,
          jabatan VARCHAR(150) NOT NULL,
          unit_bagian VARCHAR(100) NOT NULL,
          email VARCHAR(100) NULL,
          no_hp VARCHAR(30) NULL,
          role ENUM('STAF', 'ATASAN_LANGSUNG', 'HR', 'HR_DILMIL', 'HR_DILMILTOR', 'KADILMIL', 'KADILMILTOR', 'KADILMILTI', 'ADMIN') NOT NULL DEFAULT 'STAF',
          atasan_langsung_id VARCHAR(50) NULL,
          kuota_tahun_ini INT DEFAULT 12,
          kuota_tahun_lalu INT DEFAULT 6,
          kuota_tahun_sebelumnya INT DEFAULT 0,
          kuota_terpakai INT DEFAULT 0,
          ttd_digital_url LONGTEXT NULL,
          stempel_digital_url LONGTEXT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      // Ensure signature and stamp columns exist in the pegawai table
      try {
        await rootConn.query(`ALTER TABLE pegawai ADD COLUMN ttd_digital_url LONGTEXT NULL`);
      } catch (e) {}
      try {
        await rootConn.query(`ALTER TABLE pegawai ADD COLUMN stempel_digital_url LONGTEXT NULL`);
      } catch (e) {}

      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS permohonan_cuti (
          id VARCHAR(50) PRIMARY KEY,
          nomor_surat VARCHAR(100) NOT NULL UNIQUE,
          pegawai_id VARCHAR(50) NOT NULL,
          jenis_cuti VARCHAR(50) NOT NULL,
          alasan_cuti TEXT NOT NULL,
          tanggal_mulai DATE NOT NULL,
          tanggal_selesai DATE NOT NULL,
          jumlah_hari INT NOT NULL DEFAULT 1,
          alamat_selama_cuti TEXT NOT NULL,
          no_hp_selama_cuti VARCHAR(30) NOT NULL,
          plh_pegawai_id VARCHAR(50) NULL,
          status VARCHAR(50) NOT NULL DEFAULT 'MENUNGGU_VERIFIKASI_HR',
          tanggal_pengajuan TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          approval_plh JSON NULL,
          catatan_verifikasi_hr TEXT NULL,
          tgl_verifikasi_hr DATETIME NULL,
          catatan_atasan_langsung TEXT NULL,
          tgl_approval_atasan_langsung DATETIME NULL,
          catatan_kadilmilti TEXT NULL,
          tgl_keputusan_kadilmilti DATETIME NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS approval_history (
          id INT AUTO_INCREMENT PRIMARY KEY,
          permohonan_id VARCHAR(50) NOT NULL,
          pegawai_id VARCHAR(50) NOT NULL,
          level VARCHAR(50) NOT NULL,
          keputusan VARCHAR(50) NOT NULL,
          catatan TEXT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS plh_delegations (
          id VARCHAR(50) PRIMARY KEY,
          jabatan_target VARCHAR(100) NOT NULL,
          pejabat_definitif_id VARCHAR(50) NOT NULL,
          pejabat_plh_id VARCHAR(50) NOT NULL,
          tanggal_mulai DATE NOT NULL,
          tanggal_selesai DATE NOT NULL,
          nomor_surat_perintah VARCHAR(100) NOT NULL,
          alasan_penunjukan TEXT NOT NULL,
          status ENUM('AKTIF', 'SELESAI', 'DIBATALKAN') NOT NULL DEFAULT 'AKTIF',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS system_config (
          config_key VARCHAR(100) PRIMARY KEY,
          config_value JSON NOT NULL,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      const [tablesRows]: any = await rootConn.query('SHOW TABLES');
      const tables = tablesRows.map((r: any) => Object.values(r)[0]);
      await rootConn.end();

      return res.json({
        success: true,
        message: 'Tabel database phpMyAdmin (' + database + ') berhasil dibuat & diinisialisasi!',
        tables
      });
    } catch (err: any) {
      if (rootConn) await rootConn.end().catch(() => {});
      return res.status(500).json({
        success: false,
        message: 'Gagal inisialisasi tabel: ' + err.message,
        error: err.message
      });
    }
  });

  // Direct MySQL / phpMyAdmin Localhost Connection Tester Endpoint (Legacy POST)
  app.post('/api/mysql-connect', async (req, res) => {
    const {
      host = req.body?.host || process.env.DB_HOST || process.env.MYSQL_HOST || '127.0.0.1',
      port = Number(req.body?.port) || Number(process.env.DB_PORT) || Number(process.env.MYSQL_PORT) || 3306,
      user = req.body?.user || process.env.DB_USER || process.env.MYSQL_USER || 'root',
      password = req.body?.password || process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '',
      database = req.body?.database || process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_cuti_dilmilti5'
    } = req.body || {};

    let connection;
    try {
      connection = await mysql.createConnection({
        host,
        port,
        user,
        password,
        database,
        connectTimeout: 5000
      });

      const [versionRows]: any = await connection.query('SELECT VERSION() as version');
      const [tablesRows]: any = await connection.query('SHOW TABLES');

      const tables = tablesRows.map((r: any) => Object.values(r)[0]);

      let stats = { totalPegawai: 0, totalPermohonan: 0 };
      if (tables.includes('pegawai')) {
        const [pRows]: any = await connection.query('SELECT COUNT(*) as cnt FROM pegawai');
        stats.totalPegawai = pRows[0]?.cnt || 0;
      }

      if (tables.includes('permohonan_cuti')) {
        const [cRows]: any = await connection.query('SELECT COUNT(*) as cnt FROM permohonan_cuti');
        stats.totalPermohonan = cRows[0]?.cnt || 0;
      }

      await connection.end();

      return res.json({
        success: true,
        message: 'Koneksi ke Database MySQL / phpMyAdmin Localhost Berhasil!',
        config: { host, port, user, database },
        mysqlVersion: versionRows[0]?.version || 'Unknown',
        tables,
        stats,
        timestamp: new Date().toISOString()
      });
    } catch (err: any) {
      if (connection) await connection.end().catch(() => {});
      return res.status(500).json({
        success: false,
        message: 'Gagal terhubung ke MySQL / phpMyAdmin Localhost.',
        error: err.message || String(err),
        help: 'Pastikan XAMPP / MySQL service sudah berjalan di localhost port ' + port + ' dan database "' + database + '" sudah diimpor.'
      });
    }
  });

  // Proxy Endpoint to test direct local PHP API (http://localhost/cuti-dilmilti/api.php)
  app.all('/api/phpmyadmin-proxy', async (req, res) => {
    const targetUrl = (req.query.url as string) || (req.body?.url as string) || 'http://localhost/cuti-dilmilti/api.php?action=ping';
    try {
      const fetchOptions: any = {
        method: req.method === 'POST' ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' }
      };
      if (req.method === 'POST' && req.body) {
        fetchOptions.body = JSON.stringify(req.body);
      }
      const response = await fetch(targetUrl, fetchOptions);
      const text = await response.text();
      
      let data;
      try {
        data = JSON.parse(text);
      } catch (jsonErr) {
        return res.status(200).json({
          success: false,
          proxyTarget: targetUrl,
          statusCode: response.status,
          error: `Endpoint ${targetUrl} mengembalikan HTML (bukan JSON).`,
          details: text.substring(0, 300) + '...',
          solution: 'File api.php belum ada di folder htdocs/cuti-dilmilti/ pada server localhost, atau server PHP mengembalikan error HTML (404 Not Found / 500 Error).'
        });
      }

      return res.json({
        success: true,
        proxyTarget: targetUrl,
        data
      });
    } catch (err: any) {
      return res.status(200).json({
        success: false,
        proxyTarget: targetUrl,
        error: 'Gagal menghubungi ' + targetUrl + ': ' + err.message,
        tip: 'Pastikan Apache & MySQL XAMPP aktif di localhost, dan file api.php berada di C:\\xampp\\htdocs\\cuti-dilmilti\\api.php'
      });
    }
  });

  // Pull All Data from MySQL
  app.get('/api/mysql/get-all', async (req, res) => {
    const host = (req.query.host as string) || process.env.DB_HOST || process.env.MYSQL_HOST || '127.0.0.1';
    const port = Number(req.query.port) || Number(process.env.DB_PORT) || Number(process.env.MYSQL_PORT) || 3306;
    const user = (req.query.user as string) || process.env.DB_USER || process.env.MYSQL_USER || 'root';
    const password = (req.query.password as string) || process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '';
    const database = (req.query.database as string) || process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_cuti_dilmilti5';

    let conn;
    try {
      conn = await mysql.createConnection({ host, port, user, password, database, connectTimeout: 4000 });
      
      const [pegawaiRows]: any = await conn.query('SELECT * FROM pegawai ORDER BY id ASC');
      const [permohonanRows]: any = await conn.query('SELECT * FROM permohonan_cuti ORDER BY tanggal_pengajuan DESC');
      
      let plhRows: any[] = [];
      try {
        const [plh]: any = await conn.query('SELECT * FROM plh_delegations');
        plhRows = plh;
      } catch {}

      let configRows: any[] = [];
      try {
        const [configs]: any = await conn.query('SELECT * FROM system_config');
        configRows = configs;
      } catch {}

      const configMap: Record<string, any> = {};
      configRows.forEach((r: any) => {
        try {
          configMap[r.config_key] = typeof r.config_value === 'string' ? JSON.parse(r.config_value) : r.config_value;
        } catch {
          configMap[r.config_key] = r.config_value;
        }
      });

      await conn.end();

      const pegawai = (pegawaiRows || []).map((p: any) => ({
        id: p.id,
        nipNrp: p.nip_nrp,
        username: p.username || p.nip_nrp,
        password: p.password || 'password123',
        nama: p.nama,
        kategori: p.kategori,
        pangkatGolongan: p.pangkat_golongan,
        jabatan: p.jabatan,
        unitBagian: p.unit_bagian,
        email: p.email || '',
        noHp: p.no_hp || '',
        role: p.role,
        atasanLangsungId: p.atasan_langsung_id,
        ttdDigitalUrl: p.ttd_digital_url || '',
        stempelDigitalUrl: p.stempel_digital_url || '',
        kuotaCuti: {
          tahunIni: p.kuota_tahun_ini ?? 12,
          tahunLalu: p.kuota_tahun_lalu ?? 6,
          tahunSebelumnya: p.kuota_tahun_sebelumnya ?? 0,
          terpakai: p.kuota_terpakai ?? 0
        }
      }));

      const permohonan = (permohonanRows || []).map((c: any) => ({
        id: c.id,
        nomorSurat: c.nomor_surat,
        pegawaiId: c.pegawai_id,
        namaPegawai: c.nama_pegawai || '',
        jenisCuti: c.jenis_cuti,
        alasanCuti: c.alasan_cuti,
        tanggalMulai: String(c.tanggal_mulai).slice(0, 10),
        tanggalSelesai: String(c.tanggal_selesai).slice(0, 10),
        jumlahHari: c.jumlah_hari,
        alamatSelamaCuti: c.alamat_selama_cuti,
        noHpSelamaCuti: c.no_hp_selama_cuti,
        plhPegawaiId: c.plh_pegawai_id,
        status: c.status,
        tanggalPengajuan: String(c.tanggal_pengajuan).slice(0, 10)
      }));

      return res.json({
        success: true,
        data: {
          pegawai,
          permohonan,
          plh: plhRows,
          numbering: configMap['numbering'],
          instansi: configMap['instansi']
        }
      });
    } catch (err: any) {
      if (conn) await conn.end().catch(() => {});
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Sync All Data to MySQL
  app.post('/api/mysql/sync-all', async (req, res) => {
    const host = process.env.DB_HOST || process.env.MYSQL_HOST || '127.0.0.1';
    const port = Number(process.env.DB_PORT) || Number(process.env.MYSQL_PORT) || 3306;
    const user = process.env.DB_USER || process.env.MYSQL_USER || 'root';
    const password = process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '';
    const database = process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_cuti_dilmilti5';

    const { pegawai = [], permohonan = [], plh = [], numbering, instansi } = req.body || {};

    let conn;
    try {
      conn = await mysql.createConnection({ host, port, user, password, database, connectTimeout: 4000 });

      for (const p of pegawai) {
        const kuota = p.kuotaCuti || {};
        await conn.query(`
          INSERT INTO pegawai 
          (id, nip_nrp, username, password, nama, kategori, pangkat_golongan, jabatan, unit_bagian, email, no_hp, role, atasan_langsung_id, kuota_tahun_ini, kuota_tahun_lalu, kuota_tahun_sebelumnya, kuota_terpakai, ttd_digital_url, stempel_digital_url)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
          nip_nrp=VALUES(nip_nrp), username=VALUES(username), password=VALUES(password), nama=VALUES(nama), kategori=VALUES(kategori),
          pangkat_golongan=VALUES(pangkat_golongan), jabatan=VALUES(jabatan), unit_bagian=VALUES(unit_bagian), email=VALUES(email),
          no_hp=VALUES(no_hp), role=VALUES(role), atasan_langsung_id=VALUES(atasan_langsung_id), kuota_tahun_ini=VALUES(kuota_tahun_ini),
          kuota_tahun_lalu=VALUES(kuota_tahun_lalu), kuota_tahun_sebelumnya=VALUES(kuota_tahun_sebelumnya), kuota_terpakai=VALUES(kuota_terpakai),
          ttd_digital_url=VALUES(ttd_digital_url), stempel_digital_url=VALUES(stempel_digital_url)
        `, [
          p.id, p.nipNrp, p.username || p.nipNrp, p.password || 'password123', p.nama, p.kategori || 'PNS',
          p.pangkatGolongan || '', p.jabatan || '', p.unitBagian || '', p.email || '', p.noHp || '',
          p.role || 'PEGAWAI', p.atasanLangsungId || null, kuota.tahunIni ?? 12, kuota.tahunLalu ?? 6,
          kuota.tahunSebelumnya ?? 0, kuota.terpakai ?? 0, p.ttdDigitalUrl || '', p.stempelDigitalUrl || ''
        ]);
      }

      for (const c of permohonan) {
        await conn.query(`
          INSERT INTO permohonan_cuti
          (id, nomor_surat, pegawai_id, jenis_cuti, alasan_cuti, tanggal_mulai, tanggal_selesai, jumlah_hari, alamat_selama_cuti, no_hp_selama_cuti, plh_pegawai_id, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
          nomor_surat=VALUES(nomor_surat), pegawai_id=VALUES(pegawai_id), jenis_cuti=VALUES(jenis_cuti), alasan_cuti=VALUES(alasan_cuti),
          tanggal_mulai=VALUES(tanggal_mulai), tanggal_selesai=VALUES(tanggal_selesai), jumlah_hari=VALUES(jumlah_hari),
          alamat_selama_cuti=VALUES(alamat_selama_cuti), no_hp_selama_cuti=VALUES(no_hp_selama_cuti), plh_pegawai_id=VALUES(plh_pegawai_id), status=VALUES(status)
        `, [
          c.id, c.nomorSurat || ('CUTI/' + c.id), c.pegawaiId, c.jenisCuti, c.alasanCuti,
          c.tanggalMulai, c.tanggalSelesai, c.jumlahHari || 1, c.alamatSelamaCuti || '',
          c.noHpSelamaCuti || '', c.plhPegawaiId || null, c.status || 'MENUNGGU_VERIFIKASI_HR'
        ]);
      }

      for (const p of plh) {
        await conn.query(`
          INSERT INTO plh_delegations 
          (id, jabatan_target, pejabat_definitif_id, pejabat_plh_id, tanggal_mulai, tanggal_selesai, nomor_surat_perintah, alasan_penunjukan, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
          jabatan_target=VALUES(jabatan_target), pejabat_definitif_id=VALUES(pejabat_definitif_id), pejabat_plh_id=VALUES(pejabat_plh_id),
          tanggal_mulai=VALUES(tanggal_mulai), tanggal_selesai=VALUES(tanggal_selesai), nomor_surat_perintah=VALUES(nomor_surat_perintah),
          alasan_penunjukan=VALUES(alasan_penunjukan), status=VALUES(status)
        `, [
          p.id, p.jabatanTarget || 'KADILMILTI', p.pejabatDefinitifId, p.plhPegawaiId || p.pejabatPlhId || '',
          p.tanggalMulai, p.tanggalSelesai, p.nomorSuratPerintah || '', p.alasanPenunjukan || '',
          p.aktif ? 'AKTIF' : 'SELESAI'
        ]);
      }

      if (numbering) {
        await conn.query(`INSERT INTO system_config (config_key, config_value) VALUES ('numbering', ?) ON DUPLICATE KEY UPDATE config_value=VALUES(config_value)`, [JSON.stringify(numbering)]);
      }
      if (instansi) {
        await conn.query(`INSERT INTO system_config (config_key, config_value) VALUES ('instansi', ?) ON DUPLICATE KEY UPDATE config_value=VALUES(config_value)`, [JSON.stringify(instansi)]);
      }

      await conn.end();
      return res.json({ success: true, message: 'Semua data berhasil disimpan ke MySQL!' });
    } catch (err: any) {
      if (conn) await conn.end().catch(() => {});
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Single Pegawai save
  app.post('/api/mysql/pegawai', async (req, res) => {
    const p = req.body;
    if (!p || !p.id || !p.nipNrp) return res.status(400).json({ success: false, error: 'Data pegawai tidak lengkap' });
    let conn;
    try {
      conn = await mysql.createConnection({
        host: process.env.DB_HOST || process.env.MYSQL_HOST || '127.0.0.1',
        port: Number(process.env.DB_PORT) || Number(process.env.MYSQL_PORT) || 3306,
        user: process.env.DB_USER || process.env.MYSQL_USER || 'root',
        password: process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '',
        database: process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_cuti_dilmilti5'
      });
      const kuota = p.kuotaCuti || {};
      await conn.query(`
        INSERT INTO pegawai 
        (id, nip_nrp, username, password, nama, kategori, pangkat_golongan, jabatan, unit_bagian, email, no_hp, role, atasan_langsung_id, kuota_tahun_ini, kuota_tahun_lalu, kuota_tahun_sebelumnya, kuota_terpakai, ttd_digital_url, stempel_digital_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
        nip_nrp=VALUES(nip_nrp), username=VALUES(username), password=VALUES(password), nama=VALUES(nama), kategori=VALUES(kategori),
        pangkat_golongan=VALUES(pangkat_golongan), jabatan=VALUES(jabatan), unit_bagian=VALUES(unit_bagian), email=VALUES(email),
        no_hp=VALUES(no_hp), role=VALUES(role), atasan_langsung_id=VALUES(atasan_langsung_id), kuota_tahun_ini=VALUES(kuota_tahun_ini),
        kuota_tahun_lalu=VALUES(kuota_tahun_lalu), kuota_tahun_sebelumnya=VALUES(kuota_tahun_sebelumnya), kuota_terpakai=VALUES(kuota_terpakai),
        ttd_digital_url=VALUES(ttd_digital_url), stempel_digital_url=VALUES(stempel_digital_url)
      `, [
        p.id, p.nipNrp, p.username || p.nipNrp, p.password || 'password123', p.nama, p.kategori || 'PNS',
        p.pangkatGolongan || '', p.jabatan || '', p.unitBagian || '', p.email || '', p.noHp || '',
        p.role || 'PEGAWAI', p.atasanLangsungId || null, kuota.tahunIni ?? 12, kuota.tahunLalu ?? 6,
        kuota.tahunSebelumnya ?? 0, kuota.terpakai ?? 0, p.ttdDigitalUrl || '', p.stempelDigitalUrl || ''
      ]);
      await conn.end();
      return res.json({ success: true, message: 'Pegawai berhasil disimpan' });
    } catch (err: any) {
      if (conn) await conn.end().catch(() => {});
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Single Pegawai delete
  app.delete('/api/mysql/pegawai/:id', async (req, res) => {
    const id = req.params.id;
    let conn;
    try {
      conn = await mysql.createConnection({
        host: process.env.DB_HOST || process.env.MYSQL_HOST || '127.0.0.1',
        port: Number(process.env.DB_PORT) || Number(process.env.MYSQL_PORT) || 3306,
        user: process.env.DB_USER || process.env.MYSQL_USER || 'root',
        password: process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '',
        database: process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_cuti_dilmilti5'
      });
      await conn.query('DELETE FROM pegawai WHERE id = ?', [id]);
      await conn.end();
      return res.json({ success: true, message: 'Pegawai berhasil dihapus' });
    } catch (err: any) {
      if (conn) await conn.end().catch(() => {});
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Single Permohonan save
  app.post('/api/mysql/permohonan', async (req, res) => {
    const c = req.body;
    if (!c || !c.id || !c.pegawaiId) return res.status(400).json({ success: false, error: 'Data permohonan tidak lengkap' });
    let conn;
    try {
      conn = await mysql.createConnection({
        host: process.env.DB_HOST || process.env.MYSQL_HOST || '127.0.0.1',
        port: Number(process.env.DB_PORT) || Number(process.env.MYSQL_PORT) || 3306,
        user: process.env.DB_USER || process.env.MYSQL_USER || 'root',
        password: process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '',
        database: process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_cuti_dilmilti5'
      });
      await conn.query(`
        INSERT INTO permohonan_cuti
        (id, nomor_surat, pegawai_id, jenis_cuti, alasan_cuti, tanggal_mulai, tanggal_selesai, jumlah_hari, alamat_selama_cuti, no_hp_selama_cuti, plh_pegawai_id, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
        nomor_surat=VALUES(nomor_surat), pegawai_id=VALUES(pegawai_id), jenis_cuti=VALUES(jenis_cuti), alasan_cuti=VALUES(alasan_cuti),
        tanggal_mulai=VALUES(tanggal_mulai), tanggal_selesai=VALUES(tanggal_selesai), jumlah_hari=VALUES(jumlah_hari),
        alamat_selama_cuti=VALUES(alamat_selama_cuti), no_hp_selama_cuti=VALUES(no_hp_selama_cuti), plh_pegawai_id=VALUES(plh_pegawai_id), status=VALUES(status)
      `, [
        c.id, c.nomorSurat || ('CUTI/' + c.id), c.pegawaiId, c.jenisCuti, c.alasanCuti,
        c.tanggalMulai, c.tanggalSelesai, c.jumlahHari || 1, c.alamatSelamaCuti || '',
        c.noHpSelamaCuti || '', c.plhPegawaiId || null, c.status || 'MENUNGGU_VERIFIKASI_HR'
      ]);
      await conn.end();
      return res.json({ success: true, message: 'Permohonan berhasil disimpan' });
    } catch (err: any) {
      if (conn) await conn.end().catch(() => {});
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Optional Tiered Notification Dispatch Hook (Email / WhatsApp / Webhook Gateway)
  const isSafeWebhookUrl = (rawUrl?: string): boolean => {
    if (!rawUrl) return false;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      const host = parsed.hostname.toLowerCase();
      // Block cloud metadata & loopback/private ranges unless explicitly localhost dev HTTP
      if (host === '169.254.169.254' || host === 'metadata.google.internal' || host === '0.0.0.0') return false;
      if (parsed.protocol === 'http:' && host !== 'localhost' && host !== '127.0.0.1') return false;
      return true;
    } catch {
      return false;
    }
  };

  app.post('/api/notifications/dispatch', async (req, res) => {
    const body = req.body || {};
    const { event, receiver, notification, channels } = body;
    if (body.cc || body.bcc || body.broadcast || Array.isArray(body.receivers)) {
      return res.status(400).json({
        success: false,
        message: 'Broadcast / CC global tidak diizinkan.'
      });
    }
    if (!event || !notification?.judul || !receiver?.nama) {
      return res.status(400).json({
        success: false,
        message: 'Payload notifikasi tidak lengkap.'
      });
    }

    const emailEnabled = Boolean(channels?.emailEnabled);
    const whatsappEnabled = Boolean(channels?.whatsappEnabled);
    const emailUrl = channels?.emailEndpointUrl || process.env.NOTIFICATION_EMAIL_WEBHOOK_URL || '';
    const waUrl = channels?.whatsappWebhookUrl || process.env.NOTIFICATION_WA_WEBHOOK_URL || '';

    const dispatched: { inApp: string; email: string; whatsapp: string } = {
      inApp: 'terkirim',
      email: emailEnabled ? 'siaga' : 'nonaktif',
      whatsapp: whatsappEnabled ? 'siaga' : 'nonaktif'
    };

    const notes: string[] = [];

    const sendWebhook = async (url: string, label: string, bodyObj: Record<string, any>) => {
      if (!isSafeWebhookUrl(url)) {
        notes.push(`${label}: URL webhook belum diisi atau harus menggunakan https://.`);
        return 'siaga';
      }
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyObj),
          signal: controller.signal
        });
        clearTimeout(timer);
        if (resp.ok) {
          notes.push(`${label}: berhasil dikirim ke gateway.`);
          return 'terkirim';
        }
        notes.push(`${label}: gateway merespon status ${resp.status}.`);
        return 'gagal';
      } catch (err: any) {
        notes.push(`${label}: tidak terjangkau (${err?.message || 'timeout'}).`);
        return 'gagal';
      }
    };

    if (emailEnabled) {
      dispatched.email = await sendWebhook(emailUrl, 'Email', {
        channel: 'email',
        event,
        to: receiver.email || '',
        receiverName: receiver.nama,
        subject: `[LOSARI Dilmilti V Makassar] ${notification.judul}`,
        message: notification.pesan,
        linkId: notification.linkId || null,
        timestamp: new Date().toISOString()
      });
    }

    if (whatsappEnabled) {
      const rawWaPhone = String(receiver.noHp || '').trim();
      if (/[,;\n]/.test(rawWaPhone)) {
        notes.push('WhatsApp: multi-nomor/broadcast ditolak.');
        dispatched.whatsapp = 'gagal';
      } else {
        const normalizedWaPhone = normalizeWhatsAppNumber(rawWaPhone);
        if (!isValidWhatsAppNumber(normalizedWaPhone)) {
          notes.push('WhatsApp: nomor penerima kosong atau tidak valid format 628...');
          dispatched.whatsapp = 'siaga';
        } else {
          dispatched.whatsapp = await sendWebhook(waUrl, 'WhatsApp', {
            channel: 'whatsapp',
            event,
            phone: normalizedWaPhone,
            receiverName: receiver.nama,
            message: `*[LOSARI Dilmilti V Makassar]*\n*${notification.judul}*\n${notification.pesan}`,
            linkId: notification.linkId || null,
            timestamp: new Date().toISOString()
          });
        }
      }
    }

    return res.json({
      success: true,
      dispatched,
      message: notes.length > 0 ? notes.join(' ') : 'Hook notifikasi tercatat (in-app aktif).'
    });
  });

  // =========================================================================
  // Fonnte WhatsApp Gateway Configuration, Logs, Test & Non-Blocking Dispatch
  // =========================================================================
  const DEFAULT_FONNTE_TEMPLATES: Record<string, string> = {
    ...DEFAULT_FONNTE_EVENT_TEMPLATES
  };

  const DEFAULT_FONNTE_EVENTS: Record<string, boolean> = {
    PENGAJUAN_BARU: true,
    VERIFIKASI_HR: true,
    PERTIMBANGAN_ATASAN: true,
    KEPUTUSAN_KADILMILTI: true,
    PEMBATALAN_PENCABUTAN: true,
    KONFIRMASI_PLH: true
  };

  interface FonnteStoredConfig {
    enabled: boolean;
    apiToken: string;
    endpoint: string;
    countryCode: string;
    delay: string;
    events: Record<string, boolean>;
    templates: Record<string, string>;
    updatedAt?: string;
  }

  const readFonnteConfig = (): FonnteStoredConfig => {
    try {
      ensureStoreDir();
      if (!fs.existsSync(FONNTE_CONFIG_FILE)) {
        return {
          enabled: Boolean((process.env.FONNTE_API_TOKEN || '').trim()),
          apiToken: '',
          endpoint: process.env.FONNTE_ENDPOINT || 'https://api.fonnte.com/send',
          countryCode: process.env.FONNTE_COUNTRY_CODE || '62',
          delay: process.env.FONNTE_DELAY || '2',
          events: { ...DEFAULT_FONNTE_EVENTS },
          templates: { ...DEFAULT_FONNTE_TEMPLATES }
        };
      }
      const parsed = JSON.parse(fs.readFileSync(FONNTE_CONFIG_FILE, 'utf-8'));
      const mergedTemplates: Record<string, string> = {
        ...DEFAULT_FONNTE_TEMPLATES,
        ...(parsed?.templates || {})
      };
      for (const k of Object.keys(DEFAULT_FONNTE_TEMPLATES)) {
        if (typeof mergedTemplates[k] !== 'string' || isLegacyOrDefaultTemplate(mergedTemplates[k])) {
          mergedTemplates[k] = DEFAULT_FONNTE_TEMPLATES[k];
        }
      }
      return {
        enabled: Boolean(parsed?.enabled),
        apiToken: typeof parsed?.apiToken === 'string' ? parsed.apiToken : '',
        endpoint: typeof parsed?.endpoint === 'string' && parsed.endpoint.trim()
          ? parsed.endpoint.trim()
          : (process.env.FONNTE_ENDPOINT || 'https://api.fonnte.com/send'),
        countryCode: typeof parsed?.countryCode === 'string' && parsed.countryCode.trim()
          ? parsed.countryCode.trim()
          : (process.env.FONNTE_COUNTRY_CODE || '62'),
        delay: typeof parsed?.delay === 'string' && parsed.delay.trim()
          ? parsed.delay.trim()
          : (process.env.FONNTE_DELAY || '2'),
        events: { ...DEFAULT_FONNTE_EVENTS, ...(parsed?.events || {}) },
        templates: mergedTemplates,
        updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : undefined
      };
    } catch (err) {
      console.error('Failed reading Fonnte config:', err);
      return {
        enabled: false,
        apiToken: '',
        endpoint: process.env.FONNTE_ENDPOINT || 'https://api.fonnte.com/send',
        countryCode: process.env.FONNTE_COUNTRY_CODE || '62',
        delay: process.env.FONNTE_DELAY || '2',
        events: { ...DEFAULT_FONNTE_EVENTS },
        templates: { ...DEFAULT_FONNTE_TEMPLATES }
      };
    }
  };

  const resolveEffectiveFonnteToken = (cfg: FonnteStoredConfig): { token: string; source: 'env' | 'store' | 'none' } => {
    const storeToken = (cfg.apiToken || '').trim();
    if (storeToken) return { token: storeToken, source: 'store' };
    const envToken = (process.env.FONNTE_API_TOKEN || '').trim();
    if (envToken) return { token: envToken, source: 'env' };
    return { token: '', source: 'none' };
  };

  const maskApiToken = (token: string): string => {
    if (!token) return '';
    if (token.length <= 4) return '••••';
    return '••••••••' + token.slice(-4);
  };

  const toPublicFonnteConfig = (cfg: FonnteStoredConfig) => {
    const resolved = resolveEffectiveFonnteToken(cfg);
    return {
      enabled: cfg.enabled,
      hasToken: Boolean(resolved.token),
      maskedToken: maskApiToken(resolved.token),
      tokenSource: resolved.source,
      endpoint: cfg.endpoint,
      countryCode: cfg.countryCode,
      delay: cfg.delay,
      events: cfg.events,
      templates: cfg.templates,
      updatedAt: cfg.updatedAt
    };
  };

  const sanitizeBaseUrl = (candidate?: string | null): string => {
    const raw = String(candidate || '').trim().replace(/\/+$/, '');
    if (!raw || raw === '-' || raw === '{-}') return '';
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      if (!/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(parsed.host)) return '';
      if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(parsed.host)) return '';
      const cleanPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : '';
      return `${parsed.protocol}//${parsed.host}${cleanPath}`;
    } catch {
      return '';
    }
  };

  const resolveAppBaseUrl = (_req?: express.Request): string => {
    const envUrl = sanitizeBaseUrl(process.env.APP_BASE_URL);
    if (envUrl) return envUrl;
    return 'https://cuti.dilmilti-makassar.go.id';
  };

  const requireAdminRole = (
    req: express.Request,
    res: express.Response,
    resourceLabel = 'pengaturan gateway WhatsApp (Fonnte)'
  ): boolean => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const role = String(req.headers['x-user-role'] || '').trim().toUpperCase();
    if (!role) {
      res.status(401).json({
        success: false,
        message: 'Autentikasi diperlukan: sesi login Administrator tidak ditemukan.'
      });
      return false;
    }
    if (role !== 'ADMIN') {
      res.status(403).json({
        success: false,
        message: `Akses ditolak: ${resourceLabel} hanya dapat dikelola oleh Administrator.`
      });
      return false;
    }
    return true;
  };

  const sendViaFonnteGateway = async (params: {
    endpoint: string;
    token: string;
    target: string;
    message: string;
    countryCode: string;
    delay: string;
  }): Promise<{ ok: boolean; status: number; errorMessage?: string; rawResponse?: string }> => {
    if (!isSafeWebhookUrl(params.endpoint)) {
      return { ok: false, status: 0, errorMessage: 'Endpoint Fonnte tidak valid atau harus menggunakan HTTPS.' };
    }
    const rawTarget = String(params.target || '').trim();
    if (/[,;\s]/.test(rawTarget)) {
      return { ok: false, status: 0, errorMessage: 'Diblokir anti-broadcast: target Fonnte wajib berisi tepat satu nomor WhatsApp.' };
    }
    const singleNormalizedTarget = normalizeWhatsAppNumber(rawTarget);
    if (!isValidWhatsAppNumber(singleNormalizedTarget)) {
      return { ok: false, status: 0, errorMessage: 'Nomor WhatsApp target tidak valid format 628...' };
    }
    const scrubToken = (val: string) =>
      params.token ? val.split(params.token).join('[REDACTED]') : val;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const formBody = new URLSearchParams();
      formBody.set('target', singleNormalizedTarget);
      formBody.set('message', params.message);
      formBody.set('countryCode', params.countryCode || '62');
      if (params.delay !== undefined && params.delay !== '') {
        formBody.set('delay', String(params.delay));
      }

      // IMPORTANT: Fonnte expects raw token in Authorization header WITHOUT "Bearer " prefix
      const resp = await fetch(params.endpoint, {
        method: 'POST',
        headers: {
          Authorization: params.token,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: formBody.toString(),
        signal: controller.signal
      });
      clearTimeout(timer);

      const text = await resp.text();
      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      const rawResponse = scrubToken(
        json ? JSON.stringify(json, null, 2) : text
      ).slice(0, 1200);

      if (!resp.ok) {
        return {
          ok: false,
          status: resp.status,
          errorMessage: json?.reason || json?.message || `HTTP ${resp.status} dari gateway Fonnte.`,
          rawResponse
        };
      }

      if (json && json.status === false) {
        return {
          ok: false,
          status: resp.status,
          errorMessage: json.reason || json.message || 'Gateway Fonnte menolak pesan.',
          rawResponse
        };
      }

      return { ok: true, status: resp.status, rawResponse };
    } catch (err: any) {
      clearTimeout(timer);
      const errMsg = err?.name === 'AbortError'
        ? 'Koneksi ke gateway Fonnte timeout (8 detik).'
        : (err?.message || 'Gagal terhubung ke gateway Fonnte.');
      return {
        ok: false,
        status: 0,
        errorMessage: errMsg,
        rawResponse: scrubToken(errMsg).slice(0, 500)
      };
    }
  };

  // Ensure all Fonnte API endpoints always respond with JSON and disable proxy caching
  app.use('/api/fonnte', (_req, res, next) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  app.get('/api/fonnte/config', (req, res) => {
    if (!requireAdminRole(req, res)) return;
    const cfg = readFonnteConfig();
    const logs = readFonnteLogs().slice(0, 50);
    return res.json({
      success: true,
      config: toPublicFonnteConfig(cfg),
      logs
    });
  });

  app.post('/api/fonnte/config', (req, res) => {
    if (!requireAdminRole(req, res)) return;
    const body = req.body || {};
    const current = readFonnteConfig();

    const nextEndpoint = typeof body.endpoint === 'string' && body.endpoint.trim()
      ? body.endpoint.trim()
      : current.endpoint;

    if (!isSafeWebhookUrl(nextEndpoint)) {
      return res.status(400).json({
        success: false,
        message: 'Endpoint Fonnte wajib menggunakan URL HTTPS yang valid (contoh: https://api.fonnte.com/send).'
      });
    }

    const nextCountryCode = String(body.countryCode ?? current.countryCode ?? '62').replace(/[^\d]/g, '') || '62';
    const nextDelayNum = Math.min(60, Math.max(0, Number(body.delay ?? current.delay ?? 2) || 0));

    // Only update apiToken if user entered a brand new non-masked token; keep existing otherwise
    let nextToken = current.apiToken;
    if (typeof body.apiToken === 'string') {
      const candidate = body.apiToken.trim();
      if (candidate && !candidate.includes('••')) {
        nextToken = candidate;
      }
    }

    const nextEvents: Record<string, boolean> = { ...current.events };
    if (body.events && typeof body.events === 'object') {
      for (const k of Object.keys(DEFAULT_FONNTE_EVENTS)) {
        if (typeof body.events[k] === 'boolean') nextEvents[k] = body.events[k];
      }
    }

    const nextTemplates: Record<string, string> = { ...current.templates };
    if (body.templates && typeof body.templates === 'object') {
      for (const k of Object.keys(DEFAULT_FONNTE_TEMPLATES)) {
        if (typeof body.templates[k] === 'string' && body.templates[k].trim()) {
          nextTemplates[k] = body.templates[k].slice(0, 2000);
        }
      }
    }

    const updated: FonnteStoredConfig = {
      enabled: typeof body.enabled === 'boolean' ? body.enabled : current.enabled,
      apiToken: nextToken,
      endpoint: nextEndpoint,
      countryCode: nextCountryCode,
      delay: String(nextDelayNum),
      events: nextEvents,
      templates: nextTemplates,
      updatedAt: new Date().toISOString()
    };

    try {
      writeAtomicJsonFile(FONNTE_CONFIG_FILE, updated);
      return res.json({
        success: true,
        config: toPublicFonnteConfig(updated),
        message: 'Pengaturan notifikasi WhatsApp (Fonnte) berhasil disimpan di server.'
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal menyimpan konfigurasi Fonnte: ' + (err?.message || 'Error internal')
      });
    }
  });

  app.get('/api/fonnte/logs', (req, res) => {
    if (!requireAdminRole(req, res)) return;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    return res.json({
      success: true,
      logs: readFonnteLogs().slice(0, limit)
    });
  });

  app.post('/api/fonnte/test', async (req, res) => {
    if (!requireAdminRole(req, res)) return;
    const { targetPhone, message, satkerTujuan } = req.body || {};
    const cfg = readFonnteConfig();
    const resolved = resolveEffectiveFonnteToken(cfg);

    if (!resolved.token) {
      return res.status(400).json({
        success: false,
        message: 'API Token Fonnte belum dikonfigurasi (isi di form atau environment variable FONNTE_API_TOKEN).'
      });
    }

    if (/[,;\n]/.test(String(targetPhone || ''))) {
      return res.status(400).json({
        success: false,
        message: 'Uji kirim hanya mendukung satu nomor tujuan (broadcast banyak nomor dilarang).'
      });
    }

    const normalizedTarget = normalizeWhatsAppNumber(targetPhone);
    if (!isValidWhatsAppNumber(normalizedTarget)) {
      return res.status(400).json({
        success: false,
        message: 'Nomor tujuan uji coba tidak valid. Gunakan format Indonesia (contoh: 081234567890 atau 6281234567890).'
      });
    }

    const testTimestamp = new Date();
    const testRequestId = 'TEST-' + testTimestamp.getTime();
    const requesterRole = String(req.headers['x-user-role'] || 'ADMIN').trim().toUpperCase();
    const testSatker = String(satkerTujuan || '').trim() || 'Dilmilti V Makassar';
    const testMessage = String(message || '').trim() ||
      formatTestAdminMessage({
        timestamp: testTimestamp,
        roleTujuan: requesterRole,
        satkerTujuan: testSatker
      });

    const result = await sendViaFonnteGateway({
      endpoint: cfg.endpoint,
      token: resolved.token,
      target: normalizedTarget,
      message: testMessage,
      countryCode: cfg.countryCode,
      delay: '0'
    });

    const logEntry = enrichFonnteLogEntry({
      id: 'WALOG-TEST-' + Date.now(),
      timestamp: testTimestamp.toISOString(),
      event: 'TEST_ADMIN',
      stage: 'TEST_ADMIN',
      requestId: testRequestId,
      recipientName: 'Uji Coba Admin',
      recipientRole: 'ADMIN',
      targetPhoneNormalized: normalizedTarget,
      targetPhoneMasked: maskPhoneForLog(normalizedTarget),
      status: result.ok ? 'sent' : 'failed',
      idempotencyKey: `${testRequestId}:TEST_ADMIN:ADMIN:${normalizedTarget}`,
      appLinkAttached: false,
      httpStatus: result.status || undefined,
      rawResponse: result.rawResponse,
      errorMessage: result.errorMessage,
      messagePreview: testMessage.slice(0, 140)
    });
    appendFonnteLog(logEntry);

    if (!result.ok) {
      return res.status(200).json({
        success: false,
        message: `Gagal mengirim pesan uji ke gateway Fonnte: ${result.errorMessage || 'Kesalahan tidak diketahui.'}`,
        httpStatus: result.status || undefined,
        rawResponse: result.rawResponse,
        log: logEntry
      });
    }

    return res.json({
      success: true,
      message: `Pesan uji berhasil dikirim ke ${maskPhoneForLog(normalizedTarget)} melalui Fonnte!`,
      httpStatus: result.status || undefined,
      rawResponse: result.rawResponse,
      log: logEntry
    });
  });

  interface ServerSystemConfig {
    instansiConfig: Record<string, any>;
    numberingConfig: Record<string, any>;
    plhDelegations: any[];
    updatedAt: string;
  }

  const readSystemConfig = (): ServerSystemConfig => {
    try {
      ensureStoreDir();
      if (!fs.existsSync(SYSTEM_CONFIG_FILE)) {
        return {
          instansiConfig: {},
          numberingConfig: {},
          plhDelegations: [],
          updatedAt: new Date().toISOString()
        };
      }
      const parsed = JSON.parse(fs.readFileSync(SYSTEM_CONFIG_FILE, 'utf-8'));
      return {
        instansiConfig: parsed?.instansiConfig && typeof parsed.instansiConfig === 'object' ? parsed.instansiConfig : {},
        numberingConfig: parsed?.numberingConfig && typeof parsed.numberingConfig === 'object' ? parsed.numberingConfig : {},
        plhDelegations: Array.isArray(parsed?.plhDelegations) ? parsed.plhDelegations : [],
        updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString()
      };
    } catch {
      return {
        instansiConfig: {},
        numberingConfig: {},
        plhDelegations: [],
        updatedAt: new Date().toISOString()
      };
    }
  };

  const writeSystemConfig = (cfg: ServerSystemConfig) => {
    writeAtomicJsonFile(SYSTEM_CONFIG_FILE, cfg);
  };

  const inFlightStageRoleKeys = new Set<string>();

  const resolveStageRoleSlot = (stageName: string, roleName: string): string => {
    const s = String(stageName || '').trim().toUpperCase();
    const r = String(roleName || '').trim().toUpperCase();
    if (s === 'HR_APPROVED' || s === 'VERIFIED' || s === 'SUPERVISOR_APPROVED') {
      return r === 'PEMOHON' ? 'PEMOHON' : 'PROCESSOR_NEXT';
    }
    if (r === 'PLH') return 'PEJABAT_OR_PLH';
    return r;
  };

  app.post('/api/fonnte/dispatch', (req, res) => {
    const body = req.body || {};
    if (body.cc || body.bcc || body.broadcast || body.globalCc || body.allUsers) {
      return res.status(400).json({
        success: false,
        message: 'Kebijakan anti-broadcast: parameter broadcast/CC global dilarang pada endpoint Fonnte.'
      });
    }

    const eventKey = String(body.event || '').trim().toUpperCase();
    const stage = String(body.stage || '').trim().toUpperCase();
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const recipients = Array.isArray(body.recipients) ? body.recipients : [];
    const variables = body.variables && typeof body.variables === 'object' ? body.variables : {};
    const permohonanId = typeof body.permohonanId === 'string' ? body.permohonanId.trim() : undefined;
    const requestScopeId =
      typeof body.requestScopeId === 'string' && body.requestScopeId.trim()
        ? body.requestScopeId.trim()
        : permohonanId || idempotencyKey;
    const nomorSurat = typeof body.nomorSurat === 'string' ? body.nomorSurat.trim() : undefined;
    const activeBaseUrl = resolveAppBaseUrl(req);
    const tanggalCutiFormatted = formatDateRangeWita(variables.tanggal_mulai, variables.tanggal_selesai);

    if (!eventKey || !(eventKey in DEFAULT_FONNTE_EVENTS) || !stage || !(stage in STAGE_POLICY_MATRIX) || !requestScopeId) {
      return res.status(400).json({
        success: false,
        message: 'Payload dispatch Fonnte wajib menyertakan event, stage routing yang sah, dan requestScopeId / permohonanId.'
      });
    }

    if (stage === 'PLH_ASSIGNED' && body.explicitPlhAction !== true) {
      const blockedPlhReason =
        'Trigger WA penunjukan Plh hanya dikirim saat aksi penunjukan Plh dilakukan secara eksplisit, bukan otomatis saat SUBMITTED.';
      appendFonnteLog({
        id: 'WALOG-BLK-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        timestamp: new Date().toISOString(),
        event: eventKey,
        stage,
        requestId: requestScopeId,
        permohonanId,
        nomorSurat,
        tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
        recipientName: 'Penunjukan Plh',
        recipientRole: 'PLH',
        targetPhoneMasked: '-',
        status: 'skipped_policy_blocked',
        idempotencyKey: `${requestScopeId}:${stage}:PLH:EXPLICIT_ACTION_REQUIRED`,
        appLinkAttached: false,
        skipReason: blockedPlhReason,
        errorMessage: blockedPlhReason
      });
      return res.status(400).json({
        success: false,
        message: blockedPlhReason
      });
    }

    const cfg = readFonnteConfig();
    const resolved = resolveEffectiveFonnteToken(cfg);
    const store = readServerStore();
    const sysCfg = readSystemConfig();
    const effectivePegawaiList = mergePegawaiLists(INITIAL_PEGAWAI, store.pegawai || []);
    const storedPegawaiMap = new Map<string, any>();
    for (const p of effectivePegawaiList) {
      if (p?.id) storedPegawaiMap.set(String(p.id), p);
    }

    const storedPermohonanDoc = permohonanId
      ? (store.permohonan || []).find((p: any) => p && String(p.id) === permohonanId)
      : undefined;

    const effectiveLifecycleForDispatch = resolveLifecycleStatus(
      storedPermohonanDoc || {
        status: body.status || variables.status_terbaru,
        lifecycleStatus: body.lifecycleStatus
      }
    );
    const isCancellationStage = stage === 'CANCELLED' || stage === 'REVOKED';
    if (
      effectiveLifecycleForDispatch === 'VOID' ||
      effectiveLifecycleForDispatch === 'ARCHIVED' ||
      (effectiveLifecycleForDispatch === 'CANCELLED' && !isCancellationStage)
    ) {
      const blockedInactiveReason = `Pengiriman notifikasi tahap ${stage} diblokir karena ID cuti ${permohonanId || requestScopeId} berstatus non-aktif (${getInactiveLifecycleLabel(storedPermohonanDoc || { lifecycleStatus: effectiveLifecycleForDispatch })}).`;
      appendFonnteLog({
        id: 'WALOG-BLK-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        timestamp: new Date().toISOString(),
        event: eventKey,
        stage,
        requestId: requestScopeId,
        permohonanId,
        nomorSurat,
        tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
        recipientName: 'ID Cuti Non-Aktif',
        recipientRole: 'SYSTEM_GUARD',
        targetPhoneMasked: '-',
        status: 'skipped_policy_blocked',
        idempotencyKey: `${requestScopeId}:${stage}:INACTIVE_${effectiveLifecycleForDispatch}`,
        appLinkAttached: false,
        skipReason: blockedInactiveReason,
        errorMessage: blockedInactiveReason
      });
      return res.status(409).json({
        success: false,
        blocked: true,
        lifecycleStatus: effectiveLifecycleForDispatch,
        message: blockedInactiveReason
      });
    }

    const syntheticPermohonanDoc =
      !storedPermohonanDoc && body.permohonanPegawaiId
        ? {
            id: permohonanId || requestScopeId,
            nomorSurat: nomorSurat || '',
            pegawaiId: String(body.permohonanPegawaiId).trim(),
            namaPegawai: String(variables.nama || ''),
            ...(typeof body.plhPegawaiId === 'string' && body.plhPegawaiId.trim()
              ? { plhPegawaiId: body.plhPegawaiId.trim() }
              : {}),
            satkerId: typeof body.applicantSatkerId === 'string' ? body.applicantSatkerId : undefined,
            scope: body.applicantScope === 'SATKER' || body.applicantScope === 'DILMILTI_V'
              ? body.applicantScope
              : undefined,
            escalatedToDilmilti: typeof body.escalatedToDilmilti === 'boolean'
              ? body.escalatedToDilmilti
              : undefined
          }
        : undefined;

    const permohonanForResolution = storedPermohonanDoc || syntheticPermohonanDoc || null;

    const authoritative = resolveAuthoritativeStageRecipientsForServer({
      stage,
      permohonan: permohonanForResolution,
      pegawaiList: effectivePegawaiList,
      plhDelegations: sysCfg.plhDelegations || [],
      suppliedRecipients: recipients,
      directToPejabatBerwenang: typeof body.directToPejabatBerwenang === 'boolean'
        ? body.directToPejabatBerwenang
        : undefined,
      applicantScope:
        body.applicantScope === 'SATKER' || body.applicantScope === 'DILMILTI_V'
          ? body.applicantScope
          : undefined,
      applicantSatkerId:
        typeof body.applicantSatkerId === 'string' && body.applicantSatkerId.trim()
          ? normalizeSatkerId(body.applicantSatkerId)
          : undefined,
      escalatedToDilmilti: typeof body.escalatedToDilmilti === 'boolean'
        ? body.escalatedToDilmilti
        : undefined
    });

    if (!authoritative.policyValid || (authoritative.allowedRecipients.length === 0 && authoritative.blockedRecipients.length > 0)) {
      for (const blocked of authoritative.blockedRecipients) {
        const bNorm = normalizeWhatsAppNumber(blocked.rawPhone || '');
        appendFonnteLog({
          id: 'WALOG-BLK-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          timestamp: new Date().toISOString(),
          event: eventKey,
          stage,
          requestId: requestScopeId,
          permohonanId,
          nomorSurat,
          tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
          recipientId: blocked.id,
          recipientName: blocked.nama,
          recipientRole: blocked.recipientRole,
          hrScope: blocked.hrScope,
          satkerId: blocked.satkerId,
          targetPhoneNormalized: bNorm || undefined,
          targetPhoneMasked: maskPhoneForLog(bNorm || blocked.rawPhone),
          status: 'skipped_policy_blocked',
          idempotencyKey: `${requestScopeId}:${stage}:${blocked.recipientRole}:${bNorm || blocked.id || 'BLOCKED'}`,
          appLinkAttached: false,
          skipReason: blocked.reason,
          errorMessage: blocked.reason
        });
      }
      return res.status(400).json({
        success: false,
        message: authoritative.blockedRecipients[0]?.reason || 'Penerima ditolak oleh kebijakan anti-broadcast Fonnte.'
      });
    }

    const existingLogs = readFonnteLogs();
    const usedItemKeys = new Set<string>(
      existingLogs
        .filter((l: any) => l?.idempotencyKey && l.status !== 'failed' && l.status !== 'skipped_policy_blocked')
        .map((l: any) => String(l.idempotencyKey))
    );
    const usedStageRoleKeys = new Set<string>(
      existingLogs
        .filter((l: any) => l && l.status !== 'failed' && l.status !== 'skipped_policy_blocked' && (l.requestId || l.permohonanId) && l.stage && l.recipientRole)
        .map((l: any) => {
          const reqKey = String(l.requestId || l.permohonanId).trim();
          const stKey = String(l.stage).trim().toUpperCase();
          const roleSlot = resolveStageRoleSlot(stKey, String(l.recipientRole));
          return `${reqKey}:${stKey}:${roleSlot}`;
        })
    );

    const sentPhonesInBatch = new Set<string>();
    const skippedDuplicateEntries: any[] = [];
    const dispatchQueue: Array<{
      recipientId?: string;
      recipientName: string;
      recipientRole: string;
      recipientHrScope: any;
      recipientSatkerId: any;
      rawPhone: string;
      normalizedPhone: string;
      itemKey: string;
      stageRoleKey: string;
    }> = [];

    for (const r of authoritative.allowedRecipients) {
      if (!r || typeof r !== 'object') continue;
      const recipientId = r.id ? String(r.id) : undefined;
      const recipientName = String(r.nama || recipientId || 'Penerima');
      const recipientRole = String(r.recipientRole || r.role || 'PENERIMA').trim().toUpperCase();
      const storedPegawai = recipientId ? storedPegawaiMap.get(recipientId) : undefined;
      const recipientHrScope =
        r.hrScope || (storedPegawai ? resolvePegawaiHrScope(storedPegawai) : authoritative.applicantScope);
      const recipientSatkerId =
        r.satkerId || (storedPegawai ? extractSatkerId(storedPegawai) : authoritative.applicantSatkerId);
      const rawPhone = r.noHp || storedPegawai?.noHp || '';
      const normalizedPhone = normalizeWhatsAppNumber(rawPhone);
      const phonePart = normalizedPhone || recipientId || 'NO_PHONE';
      const itemKey = `${requestScopeId}:${stage}:${recipientRole}:${phonePart}`;
      const roleSlot = resolveStageRoleSlot(stage, recipientRole);
      const stageRoleKey = `${requestScopeId}:${stage}:${roleSlot}`;

      const isDupPhone = Boolean(normalizedPhone && sentPhonesInBatch.has(normalizedPhone));
      const isDupItem = usedItemKeys.has(itemKey) || inFlightStageRoleKeys.has(itemKey);
      const isDupStageRole = usedStageRoleKeys.has(stageRoleKey) || inFlightStageRoleKeys.has(stageRoleKey);

      if (isDupPhone || isDupItem || isDupStageRole) {
        const dupReason = isDupStageRole
          ? `Duplikat peran pada tahap yang sama dicegah (${requestScopeId}, ${stage}, ${recipientRole}, ${maskPhoneForLog(normalizedPhone || rawPhone)}).`
          : `Duplikat dicegah untuk (${requestScopeId}, ${stage}, ${recipientRole}, ${maskPhoneForLog(normalizedPhone || rawPhone)}).`;
        skippedDuplicateEntries.push({
          id: 'WALOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          timestamp: new Date().toISOString(),
          event: eventKey,
          stage,
          requestId: requestScopeId,
          permohonanId,
          nomorSurat,
          tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
          recipientId,
          recipientName,
          recipientRole,
          hrScope: recipientHrScope,
          satkerId: recipientSatkerId,
          targetPhoneNormalized: normalizedPhone || undefined,
          targetPhoneMasked: maskPhoneForLog(normalizedPhone || rawPhone),
          status: 'skipped_duplicate',
          idempotencyKey: itemKey,
          appLinkAttached: false,
          skipReason: dupReason,
          errorMessage: dupReason
        });
        continue;
      }

      // Reserve synchronously before returning HTTP response to eliminate concurrent double dispatch
      inFlightStageRoleKeys.add(stageRoleKey);
      inFlightStageRoleKeys.add(itemKey);
      if (normalizedPhone) sentPhonesInBatch.add(normalizedPhone);

      dispatchQueue.push({
        recipientId,
        recipientName,
        recipientRole,
        recipientHrScope,
        recipientSatkerId,
        rawPhone,
        normalizedPhone,
        itemKey,
        stageRoleKey
      });
    }

    // Always return immediately so leave workflow is never blocked by WhatsApp gateway
    res.json({
      success: true,
      queued: dispatchQueue.length,
      dedupSkippedCount: skippedDuplicateEntries.length,
      blockedCount: authoritative.blockedRecipients.length,
      diagnosticsCount: authoritative.diagnostics.length,
      applicantScope: authoritative.applicantScope,
      applicantSatkerId: authoritative.applicantSatkerId,
      escalatedToDilmilti: authoritative.escalatedToDilmilti,
      resolutionSource: authoritative.source,
      requestId: requestScopeId,
      stage,
      message: 'Pengiriman notifikasi WhatsApp ter-scope dijadwalkan di latar belakang.'
    });

    // Execute async non-blocking dispatch (strictly deduplicated by 62... phone & (request_id, stage, role, phone))
    (async () => {
      for (const diag of authoritative.diagnostics) {
        appendFonnteLog({
          id: 'WALOG-DIAG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          timestamp: new Date().toISOString(),
          event: eventKey,
          stage,
          requestId: requestScopeId,
          permohonanId,
          nomorSurat,
          tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
          recipientName: diag.satkerId ? `${diag.recipientRole} (${diag.satkerId})` : diag.recipientRole,
          recipientRole: diag.recipientRole,
          hrScope: diag.hrScope,
          satkerId: diag.satkerId,
          targetPhoneMasked: '-',
          status: 'skipped_policy_blocked',
          idempotencyKey: `${requestScopeId}:${stage}:${diag.recipientRole}:UNRESOLVED_${diag.satkerId || diag.hrScope || 'SCOPE'}`,
          appLinkAttached: false,
          skipReason: diag.reason,
          errorMessage: diag.reason
        });
      }

      for (const blocked of authoritative.blockedRecipients) {
        const bNorm = normalizeWhatsAppNumber(blocked.rawPhone || '');
        appendFonnteLog({
          id: 'WALOG-BLK-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          timestamp: new Date().toISOString(),
          event: eventKey,
          stage,
          requestId: requestScopeId,
          permohonanId,
          nomorSurat,
          tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
          recipientId: blocked.id,
          recipientName: blocked.nama,
          recipientRole: blocked.recipientRole,
          hrScope: blocked.hrScope,
          satkerId: blocked.satkerId,
          targetPhoneNormalized: bNorm || undefined,
          targetPhoneMasked: maskPhoneForLog(bNorm || blocked.rawPhone),
          status: 'skipped_policy_blocked',
          idempotencyKey: `${requestScopeId}:${stage}:${blocked.recipientRole}:${bNorm || blocked.id || 'BLOCKED'}`,
          appLinkAttached: false,
          skipReason: blocked.reason,
          errorMessage: blocked.reason
        });
      }

      for (const dupLog of skippedDuplicateEntries) {
        appendFonnteLog(dupLog);
      }

      for (const item of dispatchQueue) {
        const {
          recipientId,
          recipientName,
          recipientRole,
          recipientHrScope,
          recipientSatkerId,
          rawPhone,
          normalizedPhone,
          itemKey,
          stageRoleKey
        } = item;

        try {
          const template = cfg.templates[eventKey] || DEFAULT_FONNTE_TEMPLATES[eventKey] || '';
          const mergedVariables = {
            ...variables,
            id_pengajuan: variables.id_pengajuan || permohonanId || requestScopeId,
            satker_id: variables.satker_id || authoritative.applicantSatkerId,
            nama_satker: formatSatkerDisplayName(
              String(variables.satker_id || authoritative.applicantSatkerId || ''),
              String(variables.nama_satker || permohonanForResolution?.unitBagian || '')
            )
          };
          const formatted = formatFonnteMessageForRecipient({
            template,
            stage,
            recipientRole,
            recipientName,
            baseUrl: activeBaseUrl,
            permohonanId,
            variables: mergedVariables
          });
          const renderedMessage = formatted.message;

          if (!isValidWhatsAppNumber(normalizedPhone)) {
            const missingReason = rawPhone
              ? `Nomor HP / WhatsApp penerima (${recipientName}, ${recipientRole}) tidak valid format Indonesia (628...): "${rawPhone}".`
              : `Nomor HP / WhatsApp penerima (${recipientName}, ${recipientRole}) masih kosong di data pegawai.`;
            appendFonnteLog({
              id: 'WALOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
              timestamp: new Date().toISOString(),
              event: eventKey,
              stage,
              requestId: requestScopeId,
              permohonanId,
              nomorSurat,
              tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
              recipientId,
              recipientName,
              recipientRole,
              hrScope: recipientHrScope,
              satkerId: recipientSatkerId,
              targetPhoneMasked: '-',
              status: 'skipped_missing_phone',
              idempotencyKey: itemKey,
              appLinkAttached: formatted.appLinkAttached,
              skipReason: missingReason,
              errorMessage: missingReason,
              messagePreview: renderedMessage.slice(0, 140)
            });
            continue;
          }

          if (!cfg.enabled || !cfg.events[eventKey] || !resolved.token) {
            const disabledReason = !cfg.enabled
              ? 'Notifikasi WhatsApp Fonnte sedang dinonaktifkan.'
              : !resolved.token
              ? 'API Token Fonnte belum diisi.'
              : `Event ${eventKey} dinonaktifkan.`;
            appendFonnteLog({
              id: 'WALOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
              timestamp: new Date().toISOString(),
              event: eventKey,
              stage,
              requestId: requestScopeId,
              permohonanId,
              nomorSurat,
              tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
              recipientId,
              recipientName,
              recipientRole,
              hrScope: recipientHrScope,
              satkerId: recipientSatkerId,
              targetPhoneNormalized: normalizedPhone,
              targetPhoneMasked: maskPhoneForLog(normalizedPhone),
              status: 'skipped_disabled',
              idempotencyKey: itemKey,
              appLinkAttached: formatted.appLinkAttached,
              skipReason: disabledReason,
              errorMessage: disabledReason,
              messagePreview: renderedMessage.slice(0, 140)
            });
            continue;
          }

          // Re-verify live store immediately before calling Fonnte gateway to prevent race condition with concurrent cancellation
          if (permohonanId && !isCancellationStage) {
            const latestStore = readServerStore();
            const latestDoc = (latestStore.permohonan || []).find((p: any) => p && String(p.id) === permohonanId);
            if (latestDoc && isInactivePermohonan(latestDoc)) {
              const raceBlockReason = `Notifikasi tahap ${stage} dibatalkan sebelum kirim karena ${permohonanId} baru saja menjadi ${getInactiveLifecycleLabel(latestDoc)}.`;
              appendFonnteLog({
                id: 'WALOG-BLK-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
                timestamp: new Date().toISOString(),
                event: eventKey,
                stage,
                requestId: requestScopeId,
                permohonanId,
                nomorSurat,
                tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
                recipientId,
                recipientName,
                recipientRole,
                hrScope: recipientHrScope,
                satkerId: recipientSatkerId,
                targetPhoneNormalized: normalizedPhone,
                targetPhoneMasked: maskPhoneForLog(normalizedPhone),
                status: 'skipped_policy_blocked',
                idempotencyKey: itemKey,
                appLinkAttached: false,
                skipReason: raceBlockReason,
                errorMessage: raceBlockReason,
                supersededByCancellation: true
              });
              continue;
            }
          }

          const sendRes = await sendViaFonnteGateway({
            endpoint: cfg.endpoint,
            token: resolved.token,
            target: normalizedPhone,
            message: renderedMessage,
            countryCode: cfg.countryCode,
            delay: cfg.delay
          });

          appendFonnteLog({
            id: 'WALOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            timestamp: new Date().toISOString(),
            event: eventKey,
            stage,
            requestId: requestScopeId,
            permohonanId,
            nomorSurat,
            tanggalCuti: tanggalCutiFormatted !== '-' ? tanggalCutiFormatted : undefined,
            recipientId,
            recipientName,
            recipientRole,
            hrScope: recipientHrScope,
            satkerId: recipientSatkerId,
            targetPhoneNormalized: normalizedPhone,
            targetPhoneMasked: maskPhoneForLog(normalizedPhone),
            status: sendRes.ok ? 'sent' : 'failed',
            idempotencyKey: itemKey,
            appLinkAttached: formatted.appLinkAttached,
            httpStatus: sendRes.status || undefined,
            rawResponse: !sendRes.ok ? sendRes.rawResponse : undefined,
            errorMessage: sendRes.errorMessage,
            messagePreview: renderedMessage.slice(0, 140)
          });
        } finally {
          inFlightStageRoleKeys.delete(stageRoleKey);
          inFlightStageRoleKeys.delete(itemKey);
        }
      }
    })().catch((err) => {
      for (const item of dispatchQueue) {
        inFlightStageRoleKeys.delete(item.stageRoleKey);
        inFlightStageRoleKeys.delete(item.itemKey);
      }
      console.error('Background Fonnte dispatch error:', err);
    });
  });

  // =========================================================================
  // Verified JSON Backup & Safe Dry-Run Restore (ADMIN ONLY)
  // =========================================================================

  const readAuditLogs = (): any[] => {
    try {
      ensureStoreDir();
      if (!fs.existsSync(AUDIT_LOGS_FILE)) return [];
      const parsed = JSON.parse(fs.readFileSync(AUDIT_LOGS_FILE, 'utf-8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const appendServerAuditLog = (entry: {
    user: string;
    aksi: string;
    detail: string;
    actorId?: string;
    role?: string;
    metadata?: Record<string, any>;
  }) => {
    const now = new Date();
    const record = {
      id: 'AUDIT-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      waktu: formatDateTimeWita(now),
      waktuIso: now.toISOString(),
      tanggalWita: formatDateWita(now),
      user: entry.user,
      actorId: entry.actorId || '',
      role: entry.role || 'ADMIN',
      aksi: entry.aksi,
      detail: entry.detail,
      ...(entry.metadata ? { metadata: entry.metadata } : {})
    };
    const current = readAuditLogs();
    const updated = [record, ...current].slice(0, 500);
    writeAtomicJsonFile(AUDIT_LOGS_FILE, updated);
    return record;
  };

  const resolveAdminActor = (req: express.Request, pegawaiList: any[]) => {
    const actorId = String(req.headers['x-user-id'] || '').trim();
    const matched = actorId
      ? pegawaiList.find(p => p && String(p.id) === actorId)
      : undefined;
    return {
      id: actorId || matched?.id || 'ADMIN',
      nama: matched?.nama || 'Administrator Sistem',
      role: 'ADMIN'
    };
  };

  const ensureBackupDir = () => {
    ensureStoreDir();
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
  };

  const resolveBackupSnapshotPath = (filename: string): string | null => {
    if (!/^[a-zA-Z0-9._-]+\.json$/.test(filename)) return null;
    ensureBackupDir();
    const resolved = path.resolve(BACKUP_DIR, filename);
    if (!resolved.startsWith(BACKUP_DIR + path.sep)) return null;
    return resolved;
  };

  const buildCurrentVerifiedBackup = async (req: express.Request) => {
    const store = readServerStore();
    const mysqlState = await tryReadMysqlPermohonan();
    const mergedPermohonan = mysqlState.connected
      ? mergePermohonanCollections(store.permohonan, mysqlState.rows)
      : store.permohonan;
    const sysCfg = readSystemConfig();
    const fonnteCfg = readFonnteConfig();
    const resolvedToken = resolveEffectiveFonnteToken(fonnteCfg).token;
    const fonnteLogs = readFonnteLogs();
    const auditLogs = readAuditLogs();
    const actor = resolveAdminActor(req, store.pegawai);

    const rawSecrets: string[] = [];
    if (resolvedToken) rawSecrets.push(resolvedToken);
    if (process.env.DB_PASSWORD) rawSecrets.push(process.env.DB_PASSWORD);
    if (process.env.MYSQL_PASSWORD) rawSecrets.push(process.env.MYSQL_PASSWORD);

    return {
      actor,
      store,
      sysCfg,
      fonnteCfg,
      pkg: buildVerifiedBackupPackage({
        permohonan: mergedPermohonan,
        pegawai: store.pegawai,
        instansiConfig: sysCfg.instansiConfig,
        numberingConfig: sysCfg.numberingConfig,
        plhDelegations: sysCfg.plhDelegations,
        fonntePublicConfig: toPublicFonnteConfig(fonnteCfg),
        fonnteLogs,
        auditTrail: auditLogs,
        exportedBy: actor,
        rawSecretsToScrub: rawSecrets
      })
    };
  };

  const savePreRestoreSnapshot = async (req: express.Request, reason: string) => {
    ensureBackupDir();
    const { pkg } = await buildCurrentVerifiedBackup(req);
    const now = new Date();
    const datePart = formatDateWita(now);
    const timePart = formatDateTimeWita(now)
      .replace(/[^\d]/g, '')
      .slice(8, 12) || String(now.getTime()).slice(-4);
    const filename = `pre-restore-${datePart}-${timePart}-${now.getTime()}.json`;
    const targetPath = resolveBackupSnapshotPath(filename);
    if (!targetPath) {
      throw new Error('Gagal membuat path snapshot pra-restore yang valid.');
    }
    const snapshotWrapper = {
      ...pkg,
      snapshotMeta: {
        reason,
        createdAtIso: now.toISOString(),
        createdAtWita: formatDateWita(now),
        createdAtDisplayWita: formatDateTimeWita(now)
      }
    };
    writeAtomicJsonFile(targetPath, snapshotWrapper);

    // Prune older snapshots beyond 20 files
    try {
      const files = fs
        .readdirSync(BACKUP_DIR)
        .filter(f => f.startsWith('pre-restore-') && f.endsWith('.json'))
        .map(f => {
          const p = resolveBackupSnapshotPath(f);
          const stat = p && fs.existsSync(p) ? fs.statSync(p) : null;
          return { name: f, path: p, mtime: stat ? stat.mtimeMs : 0 };
        })
        .sort((a, b) => b.mtime - a.mtime);

      for (const old of files.slice(20)) {
        if (old.path && old.path.startsWith(BACKUP_DIR + path.sep)) {
          fs.unlinkSync(old.path);
        }
      }
    } catch (pruneErr) {
      console.warn('Snapshot pruning warning:', pruneErr);
    }

    return { filename, pkg };
  };

  app.use('/api/backup', (_req, res, next) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  app.post('/api/backup/sync-state', (req, res) => {
    if (!requireAdminRole(req, res, 'sinkronisasi snapshot data sistem')) return;
    const body = req.body || {};
    try {
      const nowIso = new Date().toISOString();
      const store = readServerStore();
      const sysCfg = readSystemConfig();

      const nextPegawai = Array.isArray(body.pegawai)
        ? mergePegawaiLists(store.pegawai || [], body.pegawai)
        : store.pegawai;
      const nextPermohonan = Array.isArray(body.permohonan)
        ? mergePermohonanCollections(store.permohonan || [], body.permohonan)
        : store.permohonan;

      writeServerStore({
        version: 1,
        updatedAt: nowIso,
        permohonan: nextPermohonan,
        pegawai: nextPegawai
      });

      const nextSysCfg: ServerSystemConfig = {
        instansiConfig: body.instansiConfig && typeof body.instansiConfig === 'object'
          ? body.instansiConfig
          : sysCfg.instansiConfig,
        numberingConfig: body.numberingConfig && typeof body.numberingConfig === 'object'
          ? body.numberingConfig
          : sysCfg.numberingConfig,
        plhDelegations: Array.isArray(body.plhDelegations)
          ? body.plhDelegations
          : sysCfg.plhDelegations,
        updatedAt: nowIso
      };
      writeSystemConfig(nextSysCfg);

      if (Array.isArray(body.activityLogs) && body.activityLogs.length > 0) {
        const existingAudit = readAuditLogs();
        const mergedAudit = mergeAuditTrails(existingAudit, body.activityLogs).slice(0, 500);
        writeAtomicJsonFile(AUDIT_LOGS_FILE, mergedAudit);
      }

      return res.json({
        success: true,
        updatedAt: nowIso,
        counts: {
          permohonan: nextPermohonan.length,
          pegawai: nextPegawai.length,
          plhDelegations: nextSysCfg.plhDelegations.length
        }
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal menyinkronkan snapshot ke server: ' + (err?.message || 'Error internal')
      });
    }
  });

  app.get('/api/backup/export', async (req, res) => {
    if (!requireAdminRole(req, res, 'ekspor paket backup JSON terverifikasi')) return;
    try {
      const { actor, pkg } = await buildCurrentVerifiedBackup(req);
      const filename = `losari-backup-${pkg.metadata.exportedAtWita}.json`;

      appendServerAuditLog({
        user: actor.nama,
        actorId: actor.id,
        role: actor.role,
        aksi: 'Ekspor Backup JSON Terverifikasi',
        detail: `Mengekspor paket backup (${pkg.metadata.counts.permohonan} permohonan, ${pkg.metadata.counts.saldoCuti} saldo cuti, ${pkg.metadata.counts.fonnteLogs} log Fonnte) • Checksum ${pkg.metadata.checksum.slice(0, 12)}...`,
        metadata: {
          filename,
          exportedAtWita: pkg.metadata.exportedAtWita,
          checksum: pkg.metadata.checksum,
          counts: pkg.metadata.counts
        }
      });

      if (req.query.raw === '1' || req.query.download === '1') {
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.json(pkg);
      }

      return res.json({
        success: true,
        filename,
        backup: pkg
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal membuat paket backup terverifikasi: ' + (err?.message || 'Error internal')
      });
    }
  });

  app.post('/api/backup/validate', async (req, res) => {
    if (!requireAdminRole(req, res, 'validasi / dry-run restore backup')) return;
    try {
      const { pkg: currentPkg } = await buildCurrentVerifiedBackup(req);
      const result = validateBackupPackage(req.body, currentPkg.metadata.counts);
      return res.status(result.valid ? 200 : 400).json(result);
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        valid: false,
        schemaValid: false,
        checksumValid: false,
        secretHygieneValid: false,
        errors: ['Gagal menjalankan validasi dry-run: ' + (err?.message || 'Error internal')],
        warnings: [],
        message: 'Gagal menjalankan validasi dry-run backup.'
      });
    }
  });

  app.post('/api/backup/restore', async (req, res) => {
    if (!requireAdminRole(req, res, 'restore database dari backup JSON')) return;
    try {
      const confirmOverwrite = req.body?.confirmOverwrite === true;
      if (!confirmOverwrite) {
        return res.status(400).json({
          success: false,
          message: 'Konfirmasi restore (confirmOverwrite: true) wajib disertakan setelah pratinjau dry-run.'
        });
      }

      const rawPackageInput = req.body?.backup || req.body;
      const { actor, pkg: currentPkg } = await buildCurrentVerifiedBackup(req);
      const validation = validateBackupPackage(rawPackageInput, currentPkg.metadata.counts);

      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          validation,
          message: validation.message
        });
      }

      const incomingPkg = extractBackupObject(rawPackageInput);
      const incomingData = incomingPkg.data;

      // 1. Create automatic pre-restore snapshot on server before overwriting anything
      const preRestoreSnapshot = await savePreRestoreSnapshot(
        req,
        `Pra-restore otomatis sebelum memulihkan backup tanggal ${incomingPkg.metadata.exportedAtWita}`
      );

      // 2. Restore pegawai + saldoCuti safely while preserving existing server passwords
      const currentStore = readServerStore();
      const existingPwdById = new Map<string, string>();
      for (const p of currentStore.pegawai || []) {
        if (p?.id && typeof p.password === 'string' && p.password) {
          existingPwdById.set(String(p.id), p.password);
        }
      }

      const saldoByPegawaiId = new Map<string, any>();
      for (const s of incomingData.saldoCuti || []) {
        if (s?.pegawaiId && s.kuotaCuti) {
          saldoByPegawaiId.set(String(s.pegawaiId), s);
        }
      }

      const incomingPegawaiBase = Array.isArray(incomingData.pegawai) && incomingData.pegawai.length > 0
        ? incomingData.pegawai
        : (currentStore.pegawai || []);

      const pegawaiMap = new Map<string, any>();
      for (const rawP of incomingPegawaiBase) {
        if (!rawP || !rawP.id) continue;
        const cleanP = sanitizePegawaiForBackup(rawP);
        const saldoRec = saldoByPegawaiId.get(String(cleanP.id));
        const restoredKuota = saldoRec?.kuotaCuti || cleanP.kuotaCuti;
        const existingPwd = existingPwdById.get(String(cleanP.id));
        pegawaiMap.set(String(cleanP.id), {
          ...cleanP,
          kuotaCuti: restoredKuota,
          ...(existingPwd ? { password: existingPwd } : {})
        });
      }

      // If saldoCuti contains records for pegawai missing from pegawai array, merge into existing
      for (const [pid, saldoRec] of saldoByPegawaiId.entries()) {
        if (!pegawaiMap.has(pid)) {
          const fallbackExisting = (currentStore.pegawai || []).find((p: any) => String(p?.id) === pid);
          if (fallbackExisting) {
            pegawaiMap.set(pid, { ...fallbackExisting, kuotaCuti: saldoRec.kuotaCuti });
          }
        }
      }

      const restoredPegawai = Array.from(pegawaiMap.values());
      const restoredPermohonan = Array.isArray(incomingData.permohonan) ? incomingData.permohonan : [];
      const nowIso = new Date().toISOString();

      writeServerStore({
        version: 1,
        updatedAt: nowIso,
        permohonan: restoredPermohonan,
        pegawai: restoredPegawai
      });

      // 3. Restore non-secret system config (instansi, numbering, plhDelegations)
      const incomingCfg = incomingData.konfigurasi || {};
      const currentSysCfg = readSystemConfig();
      const restoredSysCfg: ServerSystemConfig = {
        instansiConfig: incomingCfg.instansiConfig && typeof incomingCfg.instansiConfig === 'object'
          ? incomingCfg.instansiConfig
          : currentSysCfg.instansiConfig,
        numberingConfig: incomingCfg.numberingConfig && typeof incomingCfg.numberingConfig === 'object'
          ? incomingCfg.numberingConfig
          : currentSysCfg.numberingConfig,
        plhDelegations: Array.isArray(incomingCfg.plhDelegations)
          ? incomingCfg.plhDelegations
          : currentSysCfg.plhDelegations,
        updatedAt: nowIso
      };
      writeSystemConfig(restoredSysCfg);

      // 4. Restore non-secret Fonnte settings ONLY (never overwrite server apiToken!)
      const currentFonnte = readFonnteConfig();
      const incomingFonnte = incomingCfg.fonnteConfig || {};
      const safeEndpoint = typeof incomingFonnte.endpoint === 'string' && isSafeWebhookUrl(incomingFonnte.endpoint)
        ? incomingFonnte.endpoint.trim()
        : currentFonnte.endpoint;

      const updatedFonnte: FonnteStoredConfig = {
        enabled: typeof incomingFonnte.enabled === 'boolean' ? incomingFonnte.enabled : currentFonnte.enabled,
        apiToken: currentFonnte.apiToken,
        endpoint: safeEndpoint,
        countryCode: typeof incomingFonnte.countryCode === 'string' && incomingFonnte.countryCode.trim()
          ? incomingFonnte.countryCode.replace(/[^\d]/g, '') || currentFonnte.countryCode
          : currentFonnte.countryCode,
        delay: incomingFonnte.delay !== undefined
          ? String(Math.min(60, Math.max(0, Number(incomingFonnte.delay) || 0)))
          : currentFonnte.delay,
        events: { ...DEFAULT_FONNTE_EVENTS, ...(incomingFonnte.events || currentFonnte.events) },
        templates: { ...DEFAULT_FONNTE_TEMPLATES, ...(incomingFonnte.templates || currentFonnte.templates) },
        updatedAt: nowIso
      };
      writeAtomicJsonFile(FONNTE_CONFIG_FILE, updatedFonnte);

      // 5. Restore Fonnte logs
      const restoredFonnteLogs = Array.isArray(incomingData.fonnteLogs)
        ? incomingData.fonnteLogs.map(enrichFonnteLogEntry).slice(0, 200)
        : readFonnteLogs();
      writeAtomicJsonFile(FONNTE_LOGS_FILE, restoredFonnteLogs);

      // 6. Preserve & merge existing audit trail + record the restore event
      const existingAudit = readAuditLogs();
      const incomingAudit = Array.isArray(incomingData.auditTrail) ? incomingData.auditTrail : [];
      const mergedAudit = mergeAuditTrails(existingAudit, incomingAudit).slice(0, 500);
      writeAtomicJsonFile(AUDIT_LOGS_FILE, mergedAudit);

      const auditEntry = appendServerAuditLog({
        user: actor.nama,
        actorId: actor.id,
        role: actor.role,
        aksi: 'Restore Backup JSON Terverifikasi',
        detail:
          `Memulihkan data dari paket backup tanggal ${incomingPkg.metadata.exportedAtWita} ` +
          `(checksum ${String(incomingPkg.metadata.checksum).slice(0, 12)}...). ` +
          `Backup otomatis pra-restore: ${preRestoreSnapshot.filename}. ` +
          `Record dipulihkan: ${restoredPermohonan.length} permohonan, ${restoredPegawai.length} pegawai/saldo cuti, ${restoredFonnteLogs.length} log Fonnte.`,
        metadata: {
          sourceExportedAtWita: incomingPkg.metadata.exportedAtWita,
          sourceChecksum: incomingPkg.metadata.checksum,
          preRestoreBackupFile: preRestoreSnapshot.filename,
          restoredCounts: {
            permohonan: restoredPermohonan.length,
            saldoCuti: (incomingData.saldoCuti || []).length,
            pegawai: restoredPegawai.length,
            plhDelegations: restoredSysCfg.plhDelegations.length,
            fonnteLogs: restoredFonnteLogs.length
          }
        }
      });

      return res.json({
        success: true,
        message: `Restore aman berhasil! Backup otomatis pra-restore (${preRestoreSnapshot.filename}) telah dibuat di server.`,
        preRestoreBackupFile: preRestoreSnapshot.filename,
        restoredCounts: {
          permohonan: restoredPermohonan.length,
          saldoCuti: (incomingData.saldoCuti || []).length,
          pegawai: restoredPegawai.length,
          plhDelegations: restoredSysCfg.plhDelegations.length,
          fonnteLogs: restoredFonnteLogs.length
        },
        restoredData: {
          permohonan: restoredPermohonan,
          pegawai: restoredPegawai,
          instansiConfig: restoredSysCfg.instansiConfig,
          numberingConfig: restoredSysCfg.numberingConfig,
          plhDelegations: restoredSysCfg.plhDelegations
        },
        auditEntry
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal memulihkan data dari backup JSON: ' + (err?.message || 'Error internal')
      });
    }
  });

  app.get('/api/backup/snapshots', (req, res) => {
    if (!requireAdminRole(req, res, 'riwayat snapshot pra-restore & audit trail')) return;
    try {
      ensureBackupDir();
      const files = fs
        .readdirSync(BACKUP_DIR)
        .filter(f => /^[a-zA-Z0-9._-]+\.json$/.test(f))
        .map(f => {
          const fullPath = resolveBackupSnapshotPath(f);
          if (!fullPath || !fs.existsSync(fullPath)) return null;
          const stat = fs.statSync(fullPath);
          let parsed: any = null;
          try {
            parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
          } catch {
            parsed = null;
          }
          const createdIso = parsed?.snapshotMeta?.createdAtIso || stat.mtime.toISOString();
          return {
            filename: f,
            createdAtIso: createdIso,
            createdAtWita: parsed?.snapshotMeta?.createdAtWita || formatDateWita(createdIso),
            createdAtDisplayWita: parsed?.snapshotMeta?.createdAtDisplayWita || formatDateTimeWita(createdIso),
            sizeBytes: stat.size,
            reason: parsed?.snapshotMeta?.reason || 'Snapshot pra-restore otomatis',
            counts: parsed?.metadata?.counts || undefined
          };
        })
        .filter(Boolean)
        .sort((a: any, b: any) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso));

      return res.json({
        success: true,
        snapshots: files,
        auditLogs: readAuditLogs().slice(0, 50)
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal memuat daftar snapshot pra-restore: ' + (err?.message || 'Error internal')
      });
    }
  });

  app.get('/api/backup/snapshots/:filename', (req, res) => {
    if (!requireAdminRole(req, res, 'unduh file snapshot pra-restore')) return;
    const rawName = String(req.params.filename || '').trim();
    const targetPath = resolveBackupSnapshotPath(rawName);
    if (!targetPath || !fs.existsSync(targetPath)) {
      return res.status(404).json({
        success: false,
        message: 'File snapshot pra-restore tidak ditemukan atau nama file tidak valid.'
      });
    }
    try {
      const content = fs.readFileSync(targetPath, 'utf-8');
      const parsed = JSON.parse(content);
      res.setHeader('Content-Disposition', `attachment; filename="${rawName}"`);
      return res.json(parsed);
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: 'Gagal membaca file snapshot pra-restore: ' + (err?.message || 'Error internal')
      });
    }
  });

  // JSON 404 handler for unmatched API routes (prevent SPA index.html fallback on /api or /api/*)
  app.use('/api', (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({
      success: false,
      message: `Endpoint API tidak ditemukan: ${req.method} ${req.originalUrl || req.path}`
    });
  });

  // JSON error handler for API errors (PayloadTooLargeError -> 413, malformed JSON -> 400, internal -> 500)
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    const isTooLarge =
      err?.type === 'entity.too.large' ||
      err?.name === 'PayloadTooLargeError' ||
      err?.status === 413 ||
      err?.statusCode === 413;

    if (req.path === '/api' || req.path.startsWith('/api/') || isTooLarge) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (isTooLarge) {
        return res.status(413).json({
          success: false,
          message: 'Ukuran payload melebihi batas maksimum server (50 MB). Kompres lampiran/gambar lalu coba kembali.'
        });
      }
      const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
      return res.status(status).json({
        success: false,
        message: status === 400
          ? 'Format request JSON tidak valid.'
          : ('Kesalahan internal server API: ' + (err?.message || 'Error tidak diketahui.'))
      });
    }
    return next(err);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const cwdDist = path.join(process.cwd(), 'dist');
    const distPath = fs.existsSync(path.join(cwdDist, 'index.html'))
      ? cwdDist
      : path.resolve(__dirname);
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.status(404).json({
          success: false,
          message: `Endpoint API tidak ditemukan: ${req.method} ${req.originalUrl || req.path}`
        });
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server LOSARI DILMILTI V MAKASSAR running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
