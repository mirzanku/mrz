import express from 'express';
import path from 'path';
import mysql from 'mysql2/promise';
import { createServer as createViteServer } from 'vite';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3002;

  // Trust proxy for reverse proxy (nginx / Apache) headers (X-Forwarded-Host, X-Forwarded-Proto)
  app.set('trust proxy', true);

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // CORS Middleware with whitelist for production domains & local development
  const allowedOrigins = [
    'https://cuti.dilmilti-makassar.go.id',
    'https://dilmilti-makassar.go.id',
    'http://localhost:3000',
    'http://localhost:3002',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3002'
  ];

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && (allowedOrigins.includes(origin) || origin.endsWith('.dilmilti-makassar.go.id'))) {
      res.header('Access-Control-Allow-Origin', origin);
    } else {
      res.header('Access-Control-Allow-Origin', '*');
    }
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Db-Host, X-Db-Port, X-Db-User, X-Db-Pass, X-Db-Name');
    res.header('Access-Control-Allow-Credentials', 'true');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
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
