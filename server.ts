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
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Db-Host, X-Db-Port, X-Db-User, X-Db-Pass, X-Db-Name');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  // Persistent Server JSON Store (atomic writes to prevent corruption across HP/PC requests)
  const STORE_DIR = path.resolve(process.cwd(), 'data');
  const STORE_FILE = path.resolve(STORE_DIR, 'ecuti-store.json');

  interface ServerStoreData {
    version: number;
    updatedAt: string;
    permohonan: any[];
  }

  const ensureStoreDir = () => {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
  };

  const readServerStore = (): ServerStoreData => {
    try {
      ensureStoreDir();
      if (!fs.existsSync(STORE_FILE)) {
        return { version: 1, updatedAt: new Date().toISOString(), permohonan: [] };
      }
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        version: 1,
        updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        permohonan: Array.isArray(parsed?.permohonan) ? parsed.permohonan : []
      };
    } catch (err) {
      console.error('Failed reading server store:', err);
      return { version: 1, updatedAt: new Date().toISOString(), permohonan: [] };
    }
  };

  const writeServerStore = (data: ServerStoreData) => {
    ensureStoreDir();
    const tmpFile = path.resolve(STORE_DIR, `.ecuti-store.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
    if (!tmpFile.startsWith(STORE_DIR + path.sep) || !STORE_FILE.startsWith(STORE_DIR + path.sep)) {
      throw new Error('Invalid store file path.');
    }
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpFile, STORE_FILE);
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
        permohonan: updatedList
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
        permohonan: updatedList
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
