import express from 'express';
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { createServer as createViteServer } from 'vite';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3002;

  // Trust proxy for reverse proxy (nginx / Apache) headers (X-Forwarded-Host, X-Forwarded-Proto)
  app.set('trust proxy', true);

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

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

    const preferIncoming = incomingTime > existingTime || (incomingTime === existingTime && incomingRank >= existingRank) || incomingRank > existingRank;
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

  const validatePermohonanPayload = (body: any): { valid: boolean; message?: string } => {
    if (!body || typeof body !== 'object') {
      return { valid: false, message: 'Payload permohonan tidak valid.' };
    }
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const pegawaiId = typeof body.pegawaiId === 'string' ? body.pegawaiId.trim() : '';
    const jenisCuti = typeof body.jenisCuti === 'string' ? body.jenisCuti.trim() : '';
    const tanggalMulai = typeof body.tanggalMulai === 'string' ? body.tanggalMulai.trim() : '';
    const tanggalSelesai = typeof body.tanggalSelesai === 'string' ? body.tanggalSelesai.trim() : '';

    if (!id || id.length > 80) return { valid: false, message: 'ID permohonan wajib diisi dan valid.' };
    if (!pegawaiId || pegawaiId.length > 80) return { valid: false, message: 'ID pegawai pemohon wajib diisi.' };
    if (!jenisCuti || jenisCuti.length > 80) return { valid: false, message: 'Jenis cuti wajib diisi.' };
    if (!/^\d{4}-\d{2}-\d{2}/.test(tanggalMulai)) return { valid: false, message: 'Tanggal mulai cuti tidak valid.' };
    if (!/^\d{4}-\d{2}-\d{2}/.test(tanggalSelesai)) return { valid: false, message: 'Tanggal selesai cuti tidak valid.' };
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

  // Persistent Storage Read Endpoint (merges MySQL when available + atomic server store)
  app.get('/api/storage/permohonan', async (_req, res) => {
    try {
      const store = readServerStore();
      const mysqlState = await tryReadMysqlPermohonan();
      const permohonan = mysqlState.connected
        ? mergePermohonanCollections(store.permohonan, mysqlState.rows)
        : store.permohonan;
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

  // Persistent Storage Save Endpoint (Create or Upsert)
  app.post('/api/storage/permohonan', async (req, res) => {
    const incoming = req.body?.permohonan || req.body;
    const check = validatePermohonanPayload(incoming);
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
        jumlahHari: Math.max(0, Number(incoming.jumlahHari) || 0),
        serverSavedAt: savedAt,
        updatedAt: savedAt
      };

      const store = readServerStore();
      const existing = store.permohonan.find((item: any) => String(item.id) === sanitizedRecord.id);
      const mergedRecord = existing ? mergePermohonanRecord(existing, sanitizedRecord) : sanitizedRecord;
      mergedRecord.serverSavedAt = savedAt;
      mergedRecord.updatedAt = savedAt;

      const updatedList = existing
        ? store.permohonan.map((item: any) => (String(item.id) === mergedRecord.id ? mergedRecord : item))
        : [mergedRecord, ...store.permohonan];

      writeServerStore({
        version: 1,
        updatedAt: savedAt,
        permohonan: updatedList,
        pegawai: store.pegawai
      });

      const mysqlSaved = await tryUpsertMysqlPermohonan(mergedRecord);
      const backend = mysqlSaved ? 'MYSQL+SERVER_STORE' : 'SERVER_STORE';

      return res.json({
        success: true,
        backend,
        permohonan: mergedRecord,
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

  // Persistent Storage Update Endpoint (Merge approval/status/audit updates)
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
        const check = validatePermohonanPayload(incoming);
        if (!check.valid) {
          return res.status(404).json({ success: false, message: 'Permohonan tidak ditemukan di server dan payload tidak lengkap.' });
        }
      }

      const mergedRecord = existing
        ? mergePermohonanRecord(existing, { ...incoming, id, updatedAt: savedAt, serverSavedAt: savedAt })
        : { ...incoming, id, updatedAt: savedAt, serverSavedAt: savedAt };

      mergedRecord.updatedAt = savedAt;
      mergedRecord.serverSavedAt = savedAt;

      const updatedList = existing
        ? store.permohonan.map((item: any) => (String(item.id) === id ? mergedRecord : item))
        : [mergedRecord, ...store.permohonan];

      writeServerStore({
        version: 1,
        updatedAt: savedAt,
        permohonan: updatedList,
        pegawai: store.pegawai
      });

      const mysqlSaved = await tryUpsertMysqlPermohonan(mergedRecord);
      const backend = mysqlSaved ? 'MYSQL+SERVER_STORE' : 'SERVER_STORE';

      return res.json({
        success: true,
        backend,
        permohonan: mergedRecord,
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

  // Anti-IDOR Single Leave Document Endpoint (Ownership + Role + Hierarchy)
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

      const isOwner = String(doc.pegawaiId) === requesterId;
      const isPrivileged = requesterRole === 'ADMIN' || HR_ROLES.has(requesterRole) || KADILMILTI_ROLES.has(requesterRole);
      const isAssignedPlh = doc.plhPegawaiId && String(doc.plhPegawaiId) === requesterId;
      const isInApprovalTrail =
        String(doc.verifikasiHr?.olehPegawaiId || '') === requesterId ||
        String(doc.persetujuanAtasanLangsung?.olehPegawaiId || '') === requesterId ||
        String(doc.keputusanKadilmilti?.olehPegawaiId || '') === requesterId;
      const recursiveSubs = getRecursiveSubordinateIdsServer(requesterId, store.pegawai || []);
      const isSupervisor = recursiveSubs.has(String(doc.pegawaiId));

      if (!isOwner && !isPrivileged && !isAssignedPlh && !isInApprovalTrail && !isSupervisor) {
        return res.status(403).json({
          success: false,
          message: 'Akses ditolak (403): Anda tidak memiliki kewenangan untuk melihat atau mencetak dokumen cuti milik pegawai lain.'
        });
      }

      return res.json({ success: true, permohonan: doc });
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
    const { event, receiver, notification, channels } = req.body || {};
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
        subject: `[E-Cuti Dilmilti] ${notification.judul}`,
        message: notification.pesan,
        linkId: notification.linkId || null,
        timestamp: new Date().toISOString()
      });
    }

    if (whatsappEnabled) {
      dispatched.whatsapp = await sendWebhook(waUrl, 'WhatsApp', {
        channel: 'whatsapp',
        event,
        phone: receiver.noHp || '',
        receiverName: receiver.nama,
        message: `*E-Cuti Dilmilti*\n*${notification.judul}*\n${notification.pesan}`,
        linkId: notification.linkId || null,
        timestamp: new Date().toISOString()
      });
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
    PENGAJUAN_BARU:
      '*E-Cuti Dilmilti V Makassar*\nPengajuan cuti baru masuk:\n• Pemohon: {nama}\n• No. Surat: {nomor_surat}\n• Jenis: {jenis_cuti}\n• Tanggal: {tanggal_mulai} s/d {tanggal_selesai} ({jumlah_hari} hari)\n• Status: {status}\nMohon segera ditindaklanjuti pada aplikasi.',
    VERIFIKASI_HR:
      '*E-Cuti Dilmilti V Makassar*\nUpdate Verifikasi HR:\n• Pemohon: {nama}\n• No. Surat: {nomor_surat}\n• Status: {status}\n• Pejabat: {pejabat}\n• Catatan: {catatan}',
    PERTIMBANGAN_ATASAN:
      '*E-Cuti Dilmilti V Makassar*\nUpdate Pertimbangan Atasan Langsung:\n• Pemohon: {nama}\n• No. Surat: {nomor_surat}\n• Status: {status}\n• Pejabat: {pejabat}\n• Catatan: {catatan}',
    KEPUTUSAN_KADILMILTI:
      '*E-Cuti Dilmilti V Makassar*\nKeputusan Final Pejabat Berwenang:\n• Pemohon: {nama}\n• No. Surat: {nomor_surat}\n• Jenis: {jenis_cuti}\n• Tanggal: {tanggal_mulai} s/d {tanggal_selesai}\n• Status: {status}\n• Pejabat: {pejabat}\n• Catatan: {catatan}\nSilakan unduh/cetak dokumen resmi pada aplikasi.',
    PEMBATALAN_PENCABUTAN:
      '*E-Cuti Dilmilti V Makassar*\nPemberitahuan Pembatalan / Pencabutan:\n• Pemohon: {nama}\n• No. Surat: {nomor_surat}\n• Status: {status}\n• Oleh: {pejabat}\n• Alasan: {catatan}',
    KONFIRMASI_PLH:
      '*E-Cuti Dilmilti V Makassar*\nInformasi Pelaksana Harian (Plh):\n• Pemohon: {nama}\n• No. Surat: {nomor_surat}\n• Tanggal: {tanggal_mulai} s/d {tanggal_selesai}\n• Status/Konfirmasi: {status}\n• Catatan: {catatan}'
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
        templates: { ...DEFAULT_FONNTE_TEMPLATES, ...(parsed?.templates || {}) },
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

  const readFonnteLogs = (): any[] => {
    try {
      ensureStoreDir();
      if (!fs.existsSync(FONNTE_LOGS_FILE)) return [];
      const parsed = JSON.parse(fs.readFileSync(FONNTE_LOGS_FILE, 'utf-8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const appendFonnteLog = (entry: any) => {
    try {
      const current = readFonnteLogs();
      const updated = [entry, ...current].slice(0, 200);
      writeAtomicJsonFile(FONNTE_LOGS_FILE, updated);
    } catch (err) {
      console.error('Failed writing Fonnte log:', err);
    }
  };

  const renderFonnteTemplate = (template: string, vars: Record<string, string | number | undefined>): string => {
    return String(template || '').replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, key) => {
      const val = vars[key];
      return val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : '-';
    });
  };

  const requireAdminRole = (req: express.Request, res: express.Response): boolean => {
    const role = String(req.headers['x-user-role'] || '').trim().toUpperCase();
    if (role !== 'ADMIN') {
      res.status(403).json({
        success: false,
        message: 'Akses ditolak: pengaturan gateway WhatsApp (Fonnte) hanya dapat dikelola oleh Administrator.'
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
    const scrubToken = (val: string) =>
      params.token ? val.split(params.token).join('[REDACTED]') : val;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const formBody = new URLSearchParams();
      formBody.set('target', params.target);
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
    const { targetPhone, message } = req.body || {};
    const cfg = readFonnteConfig();
    const resolved = resolveEffectiveFonnteToken(cfg);

    if (!resolved.token) {
      return res.status(400).json({
        success: false,
        message: 'API Token Fonnte belum dikonfigurasi (isi di form atau environment variable FONNTE_API_TOKEN).'
      });
    }

    const normalizedTarget = normalizeWhatsAppNumber(targetPhone);
    if (!isValidWhatsAppNumber(normalizedTarget)) {
      return res.status(400).json({
        success: false,
        message: 'Nomor tujuan uji coba tidak valid. Gunakan format Indonesia (contoh: 081234567890 atau 6281234567890).'
      });
    }

    const testMessage = String(message || '').trim() ||
      `*Uji Coba E-Cuti Dilmilti V Makassar*\nKoneksi notifikasi WhatsApp melalui gateway Fonnte berjalan normal pada ${new Date().toLocaleString('id-ID')}.`;

    const result = await sendViaFonnteGateway({
      endpoint: cfg.endpoint,
      token: resolved.token,
      target: normalizedTarget,
      message: testMessage,
      countryCode: cfg.countryCode,
      delay: '0'
    });

    const logEntry = {
      id: 'WALOG-TEST-' + Date.now(),
      timestamp: new Date().toISOString(),
      event: 'TEST_ADMIN',
      recipientName: 'Uji Coba Admin',
      recipientRole: 'ADMIN',
      targetPhoneMasked: maskPhoneForLog(normalizedTarget),
      status: result.ok ? 'sent' : 'failed',
      idempotencyKey: 'TEST:' + Date.now(),
      httpStatus: result.status || undefined,
      rawResponse: result.rawResponse,
      errorMessage: result.errorMessage,
      messagePreview: testMessage.slice(0, 120)
    };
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

  app.post('/api/fonnte/dispatch', (req, res) => {
    const body = req.body || {};
    const eventKey = String(body.event || '').trim().toUpperCase();
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const recipients = Array.isArray(body.recipients) ? body.recipients : [];
    const variables = body.variables && typeof body.variables === 'object' ? body.variables : {};
    const permohonanId = typeof body.permohonanId === 'string' ? body.permohonanId.trim() : undefined;
    const nomorSurat = typeof body.nomorSurat === 'string' ? body.nomorSurat.trim() : undefined;

    if (!eventKey || !(eventKey in DEFAULT_FONNTE_EVENTS) || recipients.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Payload dispatch Fonnte tidak lengkap.'
      });
    }

    const cfg = readFonnteConfig();
    const resolved = resolveEffectiveFonnteToken(cfg);
    const store = readServerStore();
    const storedPegawaiMap = new Map<string, any>();
    for (const p of store.pegawai || []) {
      if (p?.id) storedPegawaiMap.set(String(p.id), p);
    }

    // Always return immediately so leave workflow is never blocked by WhatsApp gateway
    res.json({
      success: true,
      queued: recipients.length,
      message: 'Pengiriman notifikasi WhatsApp dijadwalkan di latar belakang.'
    });

    // Execute async non-blocking dispatch
    (async () => {
      const existingLogs = readFonnteLogs();
      const usedKeys = new Set<string>(
        existingLogs
          .filter((l: any) => l?.idempotencyKey && l.status !== 'failed')
          .map((l: any) => String(l.idempotencyKey))
      );

      for (const r of recipients) {
        if (!r || typeof r !== 'object') continue;
        const recipientId = r.id ? String(r.id) : undefined;
        const recipientName = String(r.nama || recipientId || 'Penerima');
        const recipientRole = r.role ? String(r.role) : undefined;
        const itemKey = idempotencyKey ? `${idempotencyKey}:${recipientId || recipientName}` : '';

        if (itemKey && usedKeys.has(itemKey)) {
          appendFonnteLog({
            id: 'WALOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            timestamp: new Date().toISOString(),
            event: eventKey,
            permohonanId,
            nomorSurat,
            recipientId,
            recipientName,
            recipientRole,
            targetPhoneMasked: maskPhoneForLog(r.noHp),
            status: 'skipped_duplicate',
            idempotencyKey: itemKey,
            errorMessage: 'Duplikat dicegah (idempotency key sudah diproses).'
          });
          continue;
        }

        // Resolve phone number from server pegawai store first, then fallback to payload noHp
        const storedPegawai = recipientId ? storedPegawaiMap.get(recipientId) : undefined;
        const rawPhone = storedPegawai?.noHp || r.noHp || '';
        const normalizedPhone = normalizeWhatsAppNumber(rawPhone);

        const template = cfg.templates[eventKey] || DEFAULT_FONNTE_TEMPLATES[eventKey] || '';
        const renderedMessage = renderFonnteTemplate(template, {
          ...variables,
          penerima: recipientName
        });

        if (!cfg.enabled || !cfg.events[eventKey] || !resolved.token) {
          appendFonnteLog({
            id: 'WALOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            timestamp: new Date().toISOString(),
            event: eventKey,
            permohonanId,
            nomorSurat,
            recipientId,
            recipientName,
            recipientRole,
            targetPhoneMasked: maskPhoneForLog(normalizedPhone),
            status: 'skipped_disabled',
            idempotencyKey: itemKey || undefined,
            errorMessage: !cfg.enabled
              ? 'Notifikasi WhatsApp Fonnte sedang dinonaktifkan.'
              : !resolved.token
              ? 'API Token Fonnte belum diisi.'
              : `Event ${eventKey} dinonaktifkan.`,
            messagePreview: renderedMessage.slice(0, 120)
          });
          continue;
        }

        if (!isValidWhatsAppNumber(normalizedPhone)) {
          appendFonnteLog({
            id: 'WALOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            timestamp: new Date().toISOString(),
            event: eventKey,
            permohonanId,
            nomorSurat,
            recipientId,
            recipientName,
            recipientRole,
            targetPhoneMasked: '-',
            status: 'skipped_missing_phone',
            idempotencyKey: itemKey || undefined,
            errorMessage: 'Nomor HP / WhatsApp penerima kosong atau tidak valid.',
            messagePreview: renderedMessage.slice(0, 120)
          });
          continue;
        }

        const sendRes = await sendViaFonnteGateway({
          endpoint: cfg.endpoint,
          token: resolved.token,
          target: normalizedPhone,
          message: renderedMessage,
          countryCode: cfg.countryCode,
          delay: cfg.delay
        });

        if (itemKey && sendRes.ok) {
          usedKeys.add(itemKey);
        }

        appendFonnteLog({
          id: 'WALOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          timestamp: new Date().toISOString(),
          event: eventKey,
          permohonanId,
          nomorSurat,
          recipientId,
          recipientName,
          recipientRole,
          targetPhoneMasked: maskPhoneForLog(normalizedPhone),
          status: sendRes.ok ? 'sent' : 'failed',
          idempotencyKey: itemKey || undefined,
          httpStatus: sendRes.status || undefined,
          rawResponse: !sendRes.ok ? sendRes.rawResponse : undefined,
          errorMessage: sendRes.errorMessage,
          messagePreview: renderedMessage.slice(0, 120)
        });
      }
    })().catch((err) => {
      console.error('Background Fonnte dispatch error:', err);
    });
  });

  // JSON 404 handler for unmatched API routes (prevent SPA index.html fallback on /api/*)
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      success: false,
      message: `Endpoint API tidak ditemukan: ${req.method} ${req.path}`
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server E-Cuti running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
