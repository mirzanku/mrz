<?php
// E-Cuti DILMILTI - Bulletproof PHP REST API for Production & XAMPP MySQL
@ini_set('display_errors', '0');
error_reporting(0);

// Load .env without putenv() to avoid data overwriting on reload/restart
$envFile = __DIR__ . '/../.env';
if (file_exists($envFile)) {
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        if (strpos(trim($line), '#') === 0) continue;
        if (strpos($line, '=') !== false) {
            list($name, $value) = explode('=', $line, 2);
            $name = trim($name);
            $value = trim($value, "\"' \t\n\r\0\x0B");
            if (!empty($name)) {
                $_ENV[$name] = $value;
                $_SERVER[$name] = $value;
            }
        }
    }
}

// CORS Whitelist for production domains & local development
$allowedOrigins = [
    'https://cuti.dilmilti-makassar.go.id',
    'https://dilmilti-makassar.go.id',
    'http://localhost:3000',
    'http://localhost:3002',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3002'
];
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin && (in_array($origin, $allowedOrigins) || preg_match('/\.dilmilti-makassar\.go\.id$/', $origin))) {
    header("Access-Control-Allow-Origin: $origin");
    header("Access-Control-Allow-Credentials: true");
} else {
    header("Access-Control-Allow-Origin: *");
}

header("Access-Control-Allow-Methods: GET, POST, OPTIONS, PUT, DELETE");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, X-Db-Host, X-Db-Port, X-Db-User, X-Db-Pass, X-Db-Name");
header("Content-Type: application/json; charset=UTF-8");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    echo json_encode(["status" => "success", "success" => true]);
    exit(0);
}

// Read input data first to allow parameters from JSON payload
$inputData = json_decode(file_get_contents('php://input'), true);

$host = $_SERVER['HTTP_X_DB_HOST'] ?? $_GET['db_host'] ?? ($_POST['db_host'] ?? ($inputData['db_host'] ?? ($_ENV['DB_HOST'] ?? ($_SERVER['DB_HOST'] ?? "127.0.0.1"))));
$db   = $_SERVER['HTTP_X_DB_NAME'] ?? $_GET['db_name'] ?? ($_POST['db_name'] ?? ($inputData['db_name'] ?? ($_ENV['DB_NAME'] ?? ($_SERVER['DB_NAME'] ?? "db_cuti_dilmilti5"))));
$user = $_SERVER['HTTP_X_DB_USER'] ?? $_GET['db_user'] ?? ($_POST['db_user'] ?? ($inputData['db_user'] ?? ($_ENV['DB_USER'] ?? ($_SERVER['DB_USER'] ?? "root"))));
$pass = $_SERVER['HTTP_X_DB_PASS'] ?? $_GET['db_pass'] ?? ($_POST['db_pass'] ?? ($inputData['db_pass'] ?? ($_ENV['DB_PASSWORD'] ?? ($_SERVER['DB_PASSWORD'] ?? ""))));
$port = (int)($_SERVER['HTTP_X_DB_PORT'] ?? $_GET['db_port'] ?? ($_POST['db_port'] ?? ($inputData['db_port'] ?? ($_ENV['DB_PORT'] ?? ($_SERVER['DB_PORT'] ?? 3306)))));

try {
    $pdo = new PDO("mysql:host=$host;port=$port;charset=utf8mb4", $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);

    $pdo->exec("CREATE DATABASE IF NOT EXISTS `$db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `$db`");

} catch (Exception $e) {
    echo json_encode([
        "status" => "error",
        "success" => false,
        "message" => "Gagal koneksi ke MySQL/XAMPP: " . $e->getMessage() . ". Pastikan XAMPP Apache & MySQL aktif."
    ]);
    exit;
}

function ensure_column($pdo, $table, $column, $definition) {
    try {
        $stmt = $pdo->query("SHOW COLUMNS FROM `$table` LIKE '$column'");
        if ($stmt->rowCount() == 0) {
            $pdo->exec("ALTER TABLE `$table` ADD COLUMN `$column` $definition");
        }
    } catch (Exception $e) {
        // Silently skip
    }
}

$action = $_GET['action'] ?? ($_POST['action'] ?? '');
if (isset($inputData['action']) && empty($action)) {
    $action = $inputData['action'];
}

try {
    if ($action === 'ping' || empty($action)) {
        $stmt = $pdo->query("SHOW TABLES");
        $tables = $stmt->fetchAll(PDO::FETCH_COLUMN);
        
        $totalPegawai = 0;
        $totalPermohonan = 0;
        if (in_array('pegawai', $tables)) {
            $totalPegawai = (int)$pdo->query("SELECT COUNT(*) FROM pegawai")->fetchColumn();
        }
        if (in_array('permohonan_cuti', $tables)) {
            $totalPermohonan = (int)$pdo->query("SELECT COUNT(*) FROM permohonan_cuti")->fetchColumn();
        }

        echo json_encode([
            "status" => "success",
            "success" => true,
            "message" => "Terhubung langsung ke database phpMyAdmin ($db)!",
            "db_name" => $db,
            "mysql_version" => $pdo->getAttribute(PDO::ATTR_SERVER_VERSION),
            "tables" => $tables,
            "stats" => [
                "total_pegawai" => $totalPegawai,
                "total_permohonan" => $totalPermohonan
            ]
        ]);
        exit;
    }

    if ($action === 'init_tables') {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS pegawai (
              id VARCHAR(50) PRIMARY KEY,
              nip_nrp VARCHAR(50) NOT NULL UNIQUE,
              username VARCHAR(50) NULL,
              password VARCHAR(255) DEFAULT 'password123',
              nama VARCHAR(150) NOT NULL,
              kategori VARCHAR(50) NOT NULL DEFAULT 'PNS',
              pangkat_golongan VARCHAR(100) NOT NULL,
              jabatan VARCHAR(150) NOT NULL,
              unit_bagian VARCHAR(100) NOT NULL,
              email VARCHAR(100) NULL,
              no_hp VARCHAR(30) NULL,
              role VARCHAR(50) NOT NULL DEFAULT 'STAF',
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
        ");

        ensure_column($pdo, 'pegawai', 'username', "VARCHAR(50) NULL");
        ensure_column($pdo, 'pegawai', 'password', "VARCHAR(255) DEFAULT 'password123'");
        ensure_column($pdo, 'pegawai', 'kategori', "VARCHAR(50) NOT NULL DEFAULT 'PNS'");
        ensure_column($pdo, 'pegawai', 'kuota_tahun_ini', "INT DEFAULT 12");
        ensure_column($pdo, 'pegawai', 'kuota_tahun_lalu', "INT DEFAULT 6");
        ensure_column($pdo, 'pegawai', 'kuota_tahun_sebelumnya', "INT DEFAULT 0");
        ensure_column($pdo, 'pegawai', 'kuota_terpakai', "INT DEFAULT 0");
        ensure_column($pdo, 'pegawai', 'ttd_digital_url', "LONGTEXT NULL");
        ensure_column($pdo, 'pegawai', 'stempel_digital_url', "LONGTEXT NULL");

        $pdo->exec("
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
              approval_plh TEXT NULL,
              catatan_verifikasi_hr TEXT NULL,
              tgl_verifikasi_hr DATETIME NULL,
              catatan_atasan_langsung TEXT NULL,
              tgl_approval_atasan_langsung DATETIME NULL,
              catatan_kadilmilti TEXT NULL,
              tgl_keputusan_kadilmilti DATETIME NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        ensure_column($pdo, 'permohonan_cuti', 'approval_plh', "TEXT NULL");
        ensure_column($pdo, 'permohonan_cuti', 'catatan_verifikasi_hr', "TEXT NULL");
        ensure_column($pdo, 'permohonan_cuti', 'tgl_verifikasi_hr', "DATETIME NULL");
        ensure_column($pdo, 'permohonan_cuti', 'catatan_atasan_langsung', "TEXT NULL");
        ensure_column($pdo, 'permohonan_cuti', 'tgl_approval_atasan_langsung', "DATETIME NULL");
        ensure_column($pdo, 'permohonan_cuti', 'catatan_kadilmilti', "TEXT NULL");
        ensure_column($pdo, 'permohonan_cuti', 'tgl_keputusan_kadilmilti', "DATETIME NULL");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS approval_history (
              id INT AUTO_INCREMENT PRIMARY KEY,
              permohonan_id VARCHAR(50) NOT NULL,
              pegawai_id VARCHAR(50) NOT NULL,
              level VARCHAR(50) NOT NULL,
              keputusan VARCHAR(50) NOT NULL,
              catatan TEXT NULL,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS plh_delegations (
              id VARCHAR(50) PRIMARY KEY,
              jabatan_target VARCHAR(100) NOT NULL,
              pejabat_definitif_id VARCHAR(50) NOT NULL,
              pejabat_plh_id VARCHAR(50) NOT NULL,
              tanggal_mulai DATE NOT NULL,
              tanggal_selesai DATE NOT NULL,
              nomor_surat_perintah VARCHAR(100) NOT NULL,
              alasan_penunjukan TEXT NOT NULL,
              status VARCHAR(50) NOT NULL DEFAULT 'AKTIF',
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS system_config (
              config_key VARCHAR(100) PRIMARY KEY,
              config_value LONGTEXT NOT NULL,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");
        
        try {
            $pdo->exec("ALTER TABLE system_config MODIFY COLUMN config_value LONGTEXT NOT NULL");
        } catch (Exception $e) {
            // Safe fallback
        }

        $stmt = $pdo->query("SHOW TABLES");
        $tables = $stmt->fetchAll(PDO::FETCH_COLUMN);

        echo json_encode([
            "status" => "success",
            "success" => true,
            "message" => "Tabel database berhasil diinisialisasi di phpMyAdmin!",
            "tables" => $tables
        ]);
        exit;
    }

    if ($action === 'get_all') {
        $pegawai = [];
        $permohonan = [];
        $plh = [];
        $logs = [];

        $tablesStmt = $pdo->query("SHOW TABLES");
        $tables = $tablesStmt->fetchAll(PDO::FETCH_COLUMN);

        if (in_array('pegawai', $tables)) {
            $rawPegawai = $pdo->query("SELECT * FROM pegawai")->fetchAll();
            foreach ($rawPegawai as $p) {
                $pegawai[] = [
                    'id' => $p['id'],
                    'nipNrp' => $p['nip_nrp'] ?? '',
                    'username' => $p['username'] ?? '',
                    'password' => $p['password'] ?? 'password123',
                    'nama' => $p['nama'] ?? '',
                    'kategori' => $p['kategori'] ?? 'PNS',
                    'pangkatGolongan' => $p['pangkat_golongan'] ?? '',
                    'jabatan' => $p['jabatan'] ?? '',
                    'unitBagian' => $p['unit_bagian'] ?? '',
                    'email' => $p['email'] ?? '',
                    'noHp' => $p['no_hp'] ?? '',
                    'role' => $p['role'] ?? 'PEGAWAI',
                    'atasanLangsungId' => $p['atasan_langsung_id'] ?? null,
                    'ttdDigitalUrl' => $p['ttd_digital_url'] ?? '',
                    'stempelDigitalUrl' => $p['stempel_digital_url'] ?? '',
                    'kuotaCuti' => [
                        'tahunIni' => (int)($p['kuota_tahun_ini'] ?? 12),
                        'tahunLalu' => (int)($p['kuota_tahun_lalu'] ?? 6),
                        'tahunSebelumnya' => (int)($p['kuota_tahun_sebelumnya'] ?? 0),
                        'terpakai' => (int)($p['kuota_terpakai'] ?? 0)
                    ]
                ];
            }
        }
        if (in_array('permohonan_cuti', $tables)) {
            $rawPermohonan = $pdo->query("SELECT * FROM permohonan_cuti")->fetchAll();
            foreach ($rawPermohonan as $p) {
                $approvalPlh = null;
                if (!empty($p['approval_plh'])) {
                    $decoded = json_decode($p['approval_plh'], true);
                    if ($decoded !== null) {
                        $approvalPlh = $decoded;
                    }
                }
                $permohonan[] = [
                    'id' => $p['id'],
                    'nomorSurat' => $p['nomor_surat'] ?? '',
                    'pegawaiId' => $p['pegawai_id'] ?? '',
                    'jenisCuti' => $p['jenis_cuti'] ?? 'CUTI_TAHUNAN',
                    'alasanCuti' => $p['alasan_cuti'] ?? '',
                    'tanggalMulai' => $p['tanggal_mulai'] ?? '',
                    'tanggalSelesai' => $p['tanggal_selesai'] ?? '',
                    'jumlahHari' => (int)($p['jumlah_hari'] ?? 1),
                    'alamatSelamaCuti' => $p['alamat_selama_cuti'] ?? '',
                    'noHpSelamaCuti' => $p['no_hp_selama_cuti'] ?? '',
                    'plhPegawaiId' => $p['plh_pegawai_id'] ?? null,
                    'status' => $p['status'] ?? 'MENUNGGU_VERIFIKASI_HR',
                    'tanggalPengajuan' => $p['tanggal_pengajuan'] ?? '',
                    'approvalPlh' => $approvalPlh,
                    'catatanVerifikasiHr' => $p['catatan_verifikasi_hr'] ?? null,
                    'tglVerifikasiHr' => $p['tgl_verifikasi_hr'] ?? null,
                    'catatanAtasanLangsung' => $p['catatan_atasan_langsung'] ?? null,
                    'tglApprovalAtasanLangsung' => $p['tgl_approval_atasan_langsung'] ?? null,
                    'catatanKadilmilti' => $p['catatan_kadilmilti'] ?? null,
                    'tglKeputusanKadilmilti' => $p['tgl_keputusan_kadilmilti'] ?? null
                ];
            }
        }
        if (in_array('plh_delegations', $tables)) {
            $rawPlh = $pdo->query("SELECT * FROM plh_delegations")->fetchAll();
            foreach ($rawPlh as $pl) {
                $plh[] = [
                    'id' => $pl['id'],
                    'jabatanTarget' => $pl['jabatan_target'] ?? 'KADILMILTI',
                    'pejabatDefinitifId' => $pl['pejabat_definitif_id'] ?? '',
                    'pejabatPlhId' => $pl['pejabat_plh_id'] ?? '',
                    'tanggalMulai' => $pl['tanggal_mulai'] ?? '',
                    'tanggalSelesai' => $pl['tanggal_selesai'] ?? '',
                    'nomorSuratPerintah' => $pl['nomor_surat_perintah'] ?? '',
                    'alasanPenunjukan' => $pl['alasan_penunjukan'] ?? '',
                    'aktif' => ($pl['status'] ?? 'AKTIF') === 'AKTIF'
                ];
            }
        }
        $numbering = null;
        $instansi = null;
        if (in_array('system_config', $tables)) {
            $configs = $pdo->query("SELECT * FROM system_config")->fetchAll();
            foreach ($configs as $cfg) {
                $decoded = json_decode($cfg['config_value'], true);
                if ($cfg['config_key'] === 'numbering') {
                    $numbering = $decoded;
                } elseif ($cfg['config_key'] === 'instansi') {
                    $instansi = $decoded;
                }
            }
        }

        if (in_array('approval_history', $tables)) {
            $logs = $pdo->query("SELECT * FROM approval_history ORDER BY id DESC LIMIT 100")->fetchAll();
        }

        echo json_encode([
            "status" => "success",
            "success" => true,
            "data" => [
                "pegawai" => $pegawai,
                "permohonan" => $permohonan,
                "plh" => $plh,
                "numbering" => $numbering,
                "instansi" => $instansi,
                "logs" => $logs
            ]
        ]);
        exit;
    }

    if ($action === 'sync_all' || $action === 'push' || $action === 'save_all') {
        $pegawaiList = $inputData['pegawai'] ?? ($inputData['data']['pegawai'] ?? []);
        $permohonanList = $inputData['permohonan'] ?? ($inputData['data']['permohonan'] ?? []);
        $plhList = $inputData['plh'] ?? ($inputData['data']['plh'] ?? []);
        $numbering = $inputData['numbering'] ?? ($inputData['data']['numbering'] ?? null);
        $instansi = $inputData['instansi'] ?? ($inputData['data']['instansi'] ?? null);

        // Pastikan tabel ada dulu
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS system_config (
              config_key VARCHAR(100) PRIMARY KEY,
              config_value LONGTEXT NOT NULL,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        try {
            $pdo->exec("ALTER TABLE system_config MODIFY COLUMN config_value LONGTEXT NOT NULL");
        } catch (Exception $e) {
            // Safe fallback
        }

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS pegawai (
              id VARCHAR(50) PRIMARY KEY,
              nip_nrp VARCHAR(50) NOT NULL UNIQUE,
              username VARCHAR(50) NULL,
              password VARCHAR(255) DEFAULT 'password123',
              nama VARCHAR(150) NOT NULL,
              kategori VARCHAR(50) NOT NULL DEFAULT 'PNS',
              pangkat_golongan VARCHAR(100) NOT NULL,
              jabatan VARCHAR(150) NOT NULL,
              unit_bagian VARCHAR(100) NOT NULL,
              email VARCHAR(100) NULL,
              no_hp VARCHAR(30) NULL,
              role VARCHAR(50) NOT NULL DEFAULT 'STAF',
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
        ");

        ensure_column($pdo, 'pegawai', 'username', "VARCHAR(50) NULL");
        ensure_column($pdo, 'pegawai', 'password', "VARCHAR(255) DEFAULT 'password123'");
        ensure_column($pdo, 'pegawai', 'kategori', "VARCHAR(50) NOT NULL DEFAULT 'PNS'");
        ensure_column($pdo, 'pegawai', 'kuota_tahun_ini', "INT DEFAULT 12");
        ensure_column($pdo, 'pegawai', 'kuota_tahun_lalu', "INT DEFAULT 6");
        ensure_column($pdo, 'pegawai', 'kuota_tahun_sebelumnya', "INT DEFAULT 0");
        ensure_column($pdo, 'pegawai', 'kuota_terpakai', "INT DEFAULT 0");
        ensure_column($pdo, 'pegawai', 'ttd_digital_url', "LONGTEXT NULL");
        ensure_column($pdo, 'pegawai', 'stempel_digital_url', "LONGTEXT NULL");

        $pdo->exec("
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
              approval_plh TEXT NULL,
              catatan_verifikasi_hr TEXT NULL,
              tgl_verifikasi_hr DATETIME NULL,
              catatan_atasan_langsung TEXT NULL,
              tgl_approval_atasan_langsung DATETIME NULL,
              catatan_kadilmilti TEXT NULL,
              tgl_keputusan_kadilmilti DATETIME NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        ensure_column($pdo, 'permohonan_cuti', 'approval_plh', "TEXT NULL");
        ensure_column($pdo, 'permohonan_cuti', 'catatan_verifikasi_hr', "TEXT NULL");
        ensure_column($pdo, 'permohonan_cuti', 'tgl_verifikasi_hr', "DATETIME NULL");
        ensure_column($pdo, 'permohonan_cuti', 'catatan_atasan_langsung', "TEXT NULL");
        ensure_column($pdo, 'permohonan_cuti', 'tgl_approval_atasan_langsung', "DATETIME NULL");
        ensure_column($pdo, 'permohonan_cuti', 'catatan_kadilmilti', "TEXT NULL");
        ensure_column($pdo, 'permohonan_cuti', 'tgl_keputusan_kadilmilti', "DATETIME NULL");

        if (!empty($pegawaiList)) {
            $stmt = $pdo->prepare("
                INSERT INTO pegawai (id, nip_nrp, username, password, nama, kategori, pangkat_golongan, jabatan, unit_bagian, email, no_hp, role, atasan_langsung_id, kuota_tahun_ini, kuota_tahun_lalu, kuota_tahun_sebelumnya, kuota_terpakai, ttd_digital_url, stempel_digital_url)
                VALUES (:id, :nip_nrp, :username, :password, :nama, :kategori, :pangkat_golongan, :jabatan, :unit_bagian, :email, :no_hp, :role, :atasan_langsung_id, :kuota_tahun_ini, :kuota_tahun_lalu, :kuota_tahun_sebelumnya, :kuota_terpakai, :ttd_digital_url, :stempel_digital_url)
                ON DUPLICATE KEY UPDATE
                    nip_nrp = VALUES(nip_nrp),
                    nama = VALUES(nama),
                    kategori = VALUES(kategori),
                    pangkat_golongan = VALUES(pangkat_golongan),
                    jabatan = VALUES(jabatan),
                    unit_bagian = VALUES(unit_bagian),
                    email = VALUES(email),
                    no_hp = VALUES(no_hp),
                    role = VALUES(role),
                    atasan_langsung_id = VALUES(atasan_langsung_id),
                    kuota_tahun_ini = VALUES(kuota_tahun_ini),
                    kuota_tahun_lalu = VALUES(kuota_tahun_lalu),
                    kuota_tahun_sebelumnya = VALUES(kuota_tahun_sebelumnya),
                    kuota_terpakai = VALUES(kuota_terpakai),
                    ttd_digital_url = VALUES(ttd_digital_url),
                    stempel_digital_url = VALUES(stempel_digital_url)
            ");

            foreach ($pegawaiList as $p) {
                $kuota = $p['kuotaCuti'] ?? [];
                $stmt->execute([
                    ':id' => $p['id'] ?? uniqid(),
                    ':nip_nrp' => $p['nipNrp'] ?? ($p['nip_nrp'] ?? ''),
                    ':username' => $p['username'] ?? null,
                    ':password' => $p['password'] ?? 'password123',
                    ':nama' => $p['nama'] ?? '',
                    ':kategori' => $p['kategori'] ?? 'PNS',
                    ':pangkat_golongan' => $p['pangkatGolongan'] ?? ($p['pangkat_golongan'] ?? ''),
                    ':jabatan' => $p['jabatan'] ?? '',
                    ':unit_bagian' => $p['unitBagian'] ?? ($p['unit_bagian'] ?? ''),
                    ':email' => $p['email'] ?? null,
                    ':no_hp' => $p['noHp'] ?? ($p['no_hp'] ?? null),
                    ':role' => $p['role'] ?? 'STAF',
                    ':atasan_langsung_id' => $p['atasanLangsungId'] ?? ($p['atasan_langsung_id'] ?? null),
                    ':kuota_tahun_ini' => $kuota['tahunIni'] ?? ($p['kuota_tahun_ini'] ?? 12),
                    ':kuota_tahun_lalu' => $kuota['tahunLalu'] ?? ($p['kuota_tahun_lalu'] ?? 6),
                    ':kuota_tahun_sebelumnya' => $kuota['tahunSebelumnya'] ?? ($p['kuota_tahun_sebelumnya'] ?? 0),
                    ':kuota_terpakai' => $kuota['terpakai'] ?? ($p['kuota_terpakai'] ?? 0),
                    ':ttd_digital_url' => $p['ttdDigitalUrl'] ?? ($p['ttd_digital_url'] ?? ''),
                    ':stempel_digital_url' => $p['stempelDigitalUrl'] ?? ($p['stempel_digital_url'] ?? '')
                ]);
            }
        }

        if (!empty($permohonanList)) {
            $stmtCuti = $pdo->prepare("
                INSERT INTO permohonan_cuti (id, nomor_surat, pegawai_id, jenis_cuti, alasan_cuti, tanggal_mulai, tanggal_selesai, jumlah_hari, alamat_selama_cuti, no_hp_selama_cuti, plh_pegawai_id, status, approval_plh)
                VALUES (:id, :nomor_surat, :pegawai_id, :jenis_cuti, :alasan_cuti, :tanggal_mulai, :tanggal_selesai, :jumlah_hari, :alamat_selama_cuti, :no_hp_selama_cuti, :plh_pegawai_id, :status, :approval_plh)
                ON DUPLICATE KEY UPDATE
                    status = VALUES(status),
                    approval_plh = VALUES(approval_plh)
            ");

            foreach ($permohonanList as $c) {
                $approvalPlhStr = isset($c['approval_plh']) ? (is_array($c['approval_plh']) ? json_encode($c['approval_plh']) : $c['approval_plh']) : (isset($c['approvalPlh']) ? json_encode($c['approvalPlh']) : null);
                $stmtCuti->execute([
                    ':id' => $c['id'] ?? uniqid(),
                    ':nomor_surat' => $c['nomorSurat'] ?? ($c['nomor_surat'] ?? ('CUTI/' . time())),
                    ':pegawai_id' => $c['pegawaiId'] ?? ($c['pegawai_id'] ?? ''),
                    ':jenis_cuti' => $c['jenisCuti'] ?? ($c['jenis_cuti'] ?? 'Tahunan'),
                    ':alasan_cuti' => $c['alasanCuti'] ?? ($c['alasan_cuti'] ?? ''),
                    ':tanggal_mulai' => $c['tanggalMulai'] ?? ($c['tanggal_mulai'] ?? date('Y-m-d')),
                    ':tanggal_selesai' => $c['tanggalSelesai'] ?? ($c['tanggal_selesai'] ?? date('Y-m-d')),
                    ':jumlah_hari' => $c['jumlahHari'] ?? ($c['jumlah_hari'] ?? 1),
                    ':alamat_selama_cuti' => $c['alamatSelamaCuti'] ?? ($c['alamat_selama_cuti'] ?? ''),
                    ':no_hp_selama_cuti' => $c['noHpSelamaCuti'] ?? ($c['no_hp_selama_cuti'] ?? ''),
                    ':plh_pegawai_id' => $c['plhPegawaiId'] ?? ($c['plh_pegawai_id'] ?? null),
                    ':status' => $c['status'] ?? 'MENUNGGU_VERIFIKASI_HR',
                    ':approval_plh' => $approvalPlhStr
                ]);
            }
        }

        if (!empty($plhList)) {
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS plh_delegations (
                  id VARCHAR(50) PRIMARY KEY,
                  jabatan_target VARCHAR(100) NOT NULL,
                  pejabat_definitif_id VARCHAR(50) NOT NULL,
                  pejabat_plh_id VARCHAR(50) NOT NULL,
                  tanggal_mulai DATE NOT NULL,
                  tanggal_selesai DATE NOT NULL,
                  nomor_surat_perintah VARCHAR(100) NOT NULL,
                  alasan_penunjukan TEXT NOT NULL,
                  status VARCHAR(50) NOT NULL DEFAULT 'AKTIF',
                  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            ");

            $stmtPlh = $pdo->prepare("
                INSERT INTO plh_delegations (id, jabatan_target, pejabat_definitif_id, pejabat_plh_id, tanggal_mulai, tanggal_selesai, nomor_surat_perintah, alasan_penunjukan, status)
                VALUES (:id, :jabatan_target, :pejabat_definitif_id, :pejabat_plh_id, :tanggal_mulai, :tanggal_selesai, :nomor_surat_perintah, :alasan_penunjukan, :status)
                ON DUPLICATE KEY UPDATE
                    jabatan_target = VALUES(jabatan_target),
                    pejabat_definitif_id = VALUES(pejabat_definitif_id),
                    pejabat_plh_id = VALUES(pejabat_plh_id),
                    tanggal_mulai = VALUES(tanggal_mulai),
                    tanggal_selesai = VALUES(tanggal_selesai),
                    nomor_surat_perintah = VALUES(nomor_surat_perintah),
                    alasan_penunjukan = VALUES(alasan_penunjukan),
                    status = VALUES(status)
            ");

            foreach ($plhList as $pl) {
                $stmtPlh->execute([
                    ':id' => $pl['id'] ?? uniqid(),
                    ':jabatan_target' => $pl['jabatanTarget'] ?? ($pl['jabatan_target'] ?? 'KADILMILTI'),
                    ':pejabat_definitif_id' => $pl['pejabatDefinitifId'] ?? ($pl['pejabat_definitif_id'] ?? ''),
                    ':pejabat_plh_id' => $pl['plhPegawaiId'] ?? ($pl['pejabatPlhId'] ?? ($pl['pejabat_plh_id'] ?? '')),
                    ':tanggal_mulai' => $pl['tanggalMulai'] ?? ($pl['tanggal_mulai'] ?? date('Y-m-d')),
                    ':tanggal_selesai' => $pl['tanggalSelesai'] ?? ($pl['tanggal_selesai'] ?? date('Y-m-d')),
                    ':nomor_surat_perintah' => $pl['nomorSuratPerintah'] ?? ($pl['nomor_surat_perintah'] ?? ''),
                    ':alasan_penunjukan' => $pl['alasanPenunjukan'] ?? ($pl['alasan_penunjukan'] ?? ''),
                    ':status' => (isset($pl['aktif']) && !$pl['aktif']) ? 'NONAKTIF' : (($pl['status'] ?? 'AKTIF') === 'AKTIF' ? 'AKTIF' : $pl['status'])
                ]);
            }
        }

        if ($numbering !== null) {
            $stmtCfg = $pdo->prepare("INSERT INTO system_config (config_key, config_value) VALUES ('numbering', ?) ON DUPLICATE KEY UPDATE config_value = VALUES(config_value)");
            $stmtCfg->execute([is_array($numbering) ? json_encode($numbering) : $numbering]);
        }

        if ($instansi !== null) {
            $stmtCfg = $pdo->prepare("INSERT INTO system_config (config_key, config_value) VALUES ('instansi', ?) ON DUPLICATE KEY UPDATE config_value = VALUES(config_value)");
            $stmtCfg->execute([is_array($instansi) ? json_encode($instansi) : $instansi]);
        }

        echo json_encode([
            "status" => "success",
            "success" => true,
            "message" => "Data berhasil disinkronkan ke database MySQL phpMyAdmin!"
        ]);
        exit;
    }

    if ($action === 'delete_pegawai') {
        $id = $inputData['id'] ?? ($_POST['id'] ?? ($_GET['id'] ?? ''));
        if (empty($id)) {
            echo json_encode(["status" => "error", "success" => false, "message" => "ID pegawai tidak boleh kosong."]);
            exit;
        }
        $stmt = $pdo->prepare("DELETE FROM pegawai WHERE id = ?");
        $stmt->execute([$id]);
        echo json_encode(["status" => "success", "success" => true, "message" => "Pegawai berhasil dihapus dari database MySQL."]);
        exit;
    }

    if ($action === 'save_pegawai') {
        $p = $inputData['pegawai'] ?? [];
        if (empty($p)) {
            echo json_encode(["status" => "error", "success" => false, "message" => "Data pegawai tidak boleh kosong."]);
            exit;
        }
        $kuota = $p['kuotaCuti'] ?? [];
        $stmt = $pdo->prepare("
            INSERT INTO pegawai (id, nip_nrp, username, password, nama, kategori, pangkat_golongan, jabatan, unit_bagian, email, no_hp, role, atasan_langsung_id, kuota_tahun_ini, kuota_tahun_lalu, kuota_tahun_sebelumnya, kuota_terpakai, ttd_digital_url, stempel_digital_url)
            VALUES (:id, :nip_nrp, :username, :password, :nama, :kategori, :pangkat_golongan, :jabatan, :unit_bagian, :email, :no_hp, :role, :atasan_langsung_id, :kuota_tahun_ini, :kuota_tahun_lalu, :kuota_tahun_sebelumnya, :kuota_terpakai, :ttd_digital_url, :stempel_digital_url)
            ON DUPLICATE KEY UPDATE
                nip_nrp = VALUES(nip_nrp),
                username = VALUES(username),
                password = VALUES(password),
                nama = VALUES(nama),
                kategori = VALUES(kategori),
                pangkat_golongan = VALUES(pangkat_golongan),
                jabatan = VALUES(jabatan),
                unit_bagian = VALUES(unit_bagian),
                email = VALUES(email),
                no_hp = VALUES(no_hp),
                role = VALUES(role),
                atasan_langsung_id = VALUES(atasan_langsung_id),
                kuota_tahun_ini = VALUES(kuota_tahun_ini),
                kuota_tahun_lalu = VALUES(kuota_tahun_lalu),
                kuota_tahun_sebelumnya = VALUES(kuota_tahun_sebelumnya),
                kuota_terpakai = VALUES(kuota_terpakai),
                ttd_digital_url = VALUES(ttd_digital_url),
                stempel_digital_url = VALUES(stempel_digital_url)
        ");
        $stmt->execute([
            ':id' => $p['id'] ?? uniqid(),
            ':nip_nrp' => $p['nipNrp'] ?? ($p['nip_nrp'] ?? ''),
            ':username' => $p['username'] ?? null,
            ':password' => $p['password'] ?? 'password123',
            ':nama' => $p['nama'] ?? '',
            ':kategori' => $p['kategori'] ?? 'PNS',
            ':pangkat_golongan' => $p['pangkatGolongan'] ?? ($p['pangkat_golongan'] ?? ''),
            ':jabatan' => $p['jabatan'] ?? '',
            ':unit_bagian' => $p['unitBagian'] ?? ($p['unit_bagian'] ?? ''),
            ':email' => $p['email'] ?? null,
            ':no_hp' => $p['noHp'] ?? ($p['no_hp'] ?? null),
            ':role' => $p['role'] ?? 'STAF',
            ':atasan_langsung_id' => $p['atasanLangsungId'] ?? ($p['atasan_langsung_id'] ?? null),
            ':kuota_tahun_ini' => $kuota['tahunIni'] ?? ($p['kuota_tahun_ini'] ?? 12),
            ':kuota_tahun_lalu' => $kuota['tahunLalu'] ?? ($p['kuota_tahun_lalu'] ?? 6),
            ':kuota_tahun_sebelumnya' => $kuota['tahunSebelumnya'] ?? ($p['kuota_tahun_sebelumnya'] ?? 0),
            ':kuota_terpakai' => $kuota['terpakai'] ?? ($p['kuota_terpakai'] ?? 0),
            ':ttd_digital_url' => $p['ttdDigitalUrl'] ?? ($p['ttd_digital_url'] ?? ''),
            ':stempel_digital_url' => $p['stempelDigitalUrl'] ?? ($p['stempel_digital_url'] ?? '')
        ]);
        echo json_encode(["status" => "success", "success" => true, "message" => "Pegawai berhasil disimpan ke database MySQL."]);
        exit;
    }

    if ($action === 'save_permohonan') {
        $c = $inputData['permohonan'] ?? [];
        if (empty($c)) {
            echo json_encode(["status" => "error", "success" => false, "message" => "Data permohonan tidak boleh kosong."]);
            exit;
        }
        $approvalPlhStr = isset($c['approval_plh']) ? (is_array($c['approval_plh']) ? json_encode($c['approval_plh']) : $c['approval_plh']) : (isset($c['approvalPlh']) ? json_encode($c['approvalPlh']) : null);
        $stmtCuti = $pdo->prepare("
            INSERT INTO permohonan_cuti (id, nomor_surat, pegawai_id, jenis_cuti, alasan_cuti, tanggal_mulai, tanggal_selesai, jumlah_hari, alamat_selama_cuti, no_hp_selama_cuti, plh_pegawai_id, status, approval_plh)
            VALUES (:id, :nomor_surat, :pegawai_id, :jenis_cuti, :alasan_cuti, :tanggal_mulai, :tanggal_selesai, :jumlah_hari, :alamat_selama_cuti, :no_hp_selama_cuti, :plh_pegawai_id, :status, :approval_plh)
            ON DUPLICATE KEY UPDATE
                status = VALUES(status),
                approval_plh = VALUES(approval_plh),
                jenis_cuti = VALUES(jenis_cuti),
                alasan_cuti = VALUES(alasan_cuti),
                tanggal_mulai = VALUES(tanggal_mulai),
                tanggal_selesai = VALUES(tanggal_selesai),
                jumlah_hari = VALUES(jumlah_hari),
                alamat_selama_cuti = VALUES(alamat_selama_cuti),
                no_hp_selama_cuti = VALUES(no_hp_selama_cuti),
                plh_pegawai_id = VALUES(plh_pegawai_id)
        ");
        $stmtCuti->execute([
            ':id' => $c['id'] ?? uniqid(),
            ':nomor_surat' => $c['nomorSurat'] ?? ($c['nomor_surat'] ?? ('CUTI/' . time())),
            ':pegawai_id' => $c['pegawaiId'] ?? ($c['pegawai_id'] ?? ''),
            ':jenis_cuti' => $c['jenisCuti'] ?? ($c['jenis_cuti'] ?? 'Tahunan'),
            ':alasan_cuti' => $c['alasanCuti'] ?? ($c['alasan_cuti'] ?? ''),
            ':tanggal_mulai' => $c['tanggalMulai'] ?? ($c['tanggal_mulai'] ?? date('Y-m-d')),
            ':tanggal_selesai' => $c['tanggalSelesai'] ?? ($c['tanggal_selesai'] ?? date('Y-m-d')),
            ':jumlah_hari' => $c['jumlahHari'] ?? ($c['jumlah_hari'] ?? 1),
            ':alamat_selama_cuti' => $c['alamatSelamaCuti'] ?? ($c['alamat_selama_cuti'] ?? ''),
            ':no_hp_selama_cuti' => $c['noHpSelamaCuti'] ?? ($c['no_hp_selama_cuti'] ?? ''),
            ':plh_pegawai_id' => $c['plhPegawaiId'] ?? ($c['plh_pegawai_id'] ?? null),
            ':status' => $c['status'] ?? 'MENUNGGU_VERIFIKASI_HR',
            ':approval_plh' => $approvalPlhStr
        ]);
        echo json_encode(["status" => "success", "success" => true, "message" => "Permohonan cuti berhasil disimpan ke database MySQL."]);
        exit;
    }

    if ($action === 'update_status') {
        $permohonanId = $inputData['permohonan_id'] ?? ($_POST['permohonan_id'] ?? '');
        $status = $inputData['status'] ?? ($_POST['status'] ?? '');
        $keputusan = $inputData['keputusan'] ?? ($_POST['keputusan'] ?? $status);
        $catatan = $inputData['catatan'] ?? ($_POST['catatan'] ?? null);
        $approverId = $inputData['approver_id'] ?? ($_POST['approver_id'] ?? null);
        $level = $inputData['level'] ?? ($_POST['level'] ?? '');

        if (empty($permohonanId) || empty($status)) {
            echo json_encode(["status" => "error", "success" => false, "message" => "Parameter permohonan_id dan status harus disertakan."]);
            exit;
        }

        if ($level === 'PLH') {
            $stmt = $pdo->prepare("UPDATE permohonan_cuti SET status = ?, approval_plh = ? WHERE id = ?");
            $approvalObj = ["status" => $status, "catatan" => $catatan, "tanggal" => date('Y-m-d H:i:s')];
            $stmt->execute([$status, json_encode($approvalObj), $permohonanId]);
        } elseif ($level === 'HR' || $level === 'VERIFIKASI_HR' || $status === 'MENUNGGU_APPROVAL_ATASAN' || $status === 'DITOLAK_HR') {
            $stmt = $pdo->prepare("UPDATE permohonan_cuti SET status = ?, catatan_verifikasi_hr = ?, tgl_verifikasi_hr = NOW() WHERE id = ?");
            $stmt->execute([$status, $catatan, $permohonanId]);
        } elseif ($level === 'ATASAN' || $level === 'ATASAN_LANGSUNG' || $status === 'MENUNGGU_KEPUTUSAN_KADILMILTI' || $status === 'DITOLAK_ATASAN') {
            $stmt = $pdo->prepare("UPDATE permohonan_cuti SET status = ?, catatan_atasan_langsung = ?, tgl_approval_atasan_langsung = NOW() WHERE id = ?");
            $stmt->execute([$status, $catatan, $permohonanId]);
        } elseif ($level === 'KADILMILTI' || $status === 'DISETUJUI' || $status === 'DITANGGUHKAN' || $status === 'TIDAK_DISETUJUI') {
            $stmt = $pdo->prepare("UPDATE permohonan_cuti SET status = ?, catatan_kadilmilti = ?, tgl_keputusan_kadilmilti = NOW() WHERE id = ?");
            $stmt->execute([$status, $catatan, $permohonanId]);
        } else {
            $stmt = $pdo->prepare("UPDATE permohonan_cuti SET status = ? WHERE id = ?");
            $stmt->execute([$status, $permohonanId]);
        }

        if (!empty($approverId) && !empty($level)) {
            $stmtLog = $pdo->prepare("INSERT INTO approval_history (permohonan_id, pegawai_id, level, keputusan, catatan) VALUES (?, ?, ?, ?, ?)");
            $stmtLog->execute([$permohonanId, $approverId, $level, $keputusan, $catatan]);
        }

        echo json_encode(["status" => "success", "success" => true, "message" => "Status permohonan berhasil diperbarui di database MySQL."]);
        exit;
    }

    if ($action === 'save_plh') {
        $pl = $inputData['plh'] ?? [];
        if (empty($pl)) {
            echo json_encode(["status" => "error", "success" => false, "message" => "Data PLH tidak boleh kosong."]);
            exit;
        }
        $stmt = $pdo->prepare("
            INSERT INTO plh_delegations (id, jabatan_target, pejabat_definitif_id, pejabat_plh_id, tanggal_mulai, tanggal_selesai, nomor_surat_perintah, alasan_penunjukan, status)
            VALUES (:id, :jabatan_target, :pejabat_definitif_id, :pejabat_plh_id, :tanggal_mulai, :tanggal_selesai, :nomor_surat_perintah, :alasan_penunjukan, :status)
            ON DUPLICATE KEY UPDATE
                jabatan_target = VALUES(jabatan_target),
                pejabat_definitif_id = VALUES(pejabat_definitif_id),
                pejabat_plh_id = VALUES(pejabat_plh_id),
                tanggal_mulai = VALUES(tanggal_mulai),
                tanggal_selesai = VALUES(tanggal_selesai),
                nomor_surat_perintah = VALUES(nomor_surat_perintah),
                alasan_penunjukan = VALUES(alasan_penunjukan),
                status = VALUES(status)
        ");
        $stmt->execute([
            ':id' => $pl['id'] ?? uniqid(),
            ':jabatan_target' => $pl['jabatanTarget'] ?? 'KADILMILTI',
            ':pejabat_definitif_id' => $pl['pejabatDefinitifId'] ?? '',
            ':pejabat_plh_id' => $pl['plhPegawaiId'] ?? ($pl['pejabatPlhId'] ?? ''),
            ':tanggal_mulai' => $pl['tanggalMulai'] ?? date('Y-m-d'),
            ':tanggal_selesai' => $pl['tanggalSelesai'] ?? date('Y-m-d'),
            ':nomor_surat_perintah' => $pl['nomorSuratPerintah'] ?? '',
            ':alasan_penunjukan' => $pl['alasanPenunjukan'] ?? '',
            ':status' => (isset($pl['aktif']) && !$pl['aktif']) ? 'NONAKTIF' : 'AKTIF'
        ]);
        echo json_encode(["status" => "success", "success" => true, "message" => "Pendelegasian PLH berhasil disimpan ke database MySQL."]);
        exit;
    }

    if ($action === 'delete_plh') {
        $id = $inputData['id'] ?? ($_POST['id'] ?? ($_GET['id'] ?? ''));
        if (empty($id)) {
            echo json_encode(["status" => "error", "success" => false, "message" => "ID delegasi PLH tidak boleh kosong."]);
            exit;
        }
        $stmt = $pdo->prepare("DELETE FROM plh_delegations WHERE id = ?");
        $stmt->execute([$id]);
        echo json_encode(["status" => "success", "success" => true, "message" => "Pendelegasian PLH berhasil dihapus dari database MySQL."]);
        exit;
    }

    if ($action === 'save_config') {
        $key = $inputData['key'] ?? ($_POST['key'] ?? '');
        $value = $inputData['value'] ?? ($_POST['value'] ?? null);
        if (empty($key)) {
            echo json_encode(["status" => "error", "success" => false, "message" => "Key config tidak boleh kosong."]);
            exit;
        }
        
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS system_config (
              config_key VARCHAR(100) PRIMARY KEY,
              config_value LONGTEXT NOT NULL,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");

        try {
            $pdo->exec("ALTER TABLE system_config MODIFY COLUMN config_value LONGTEXT NOT NULL");
        } catch (Exception $e) {
            // Safe fallback
        }

        $jsonVal = is_array($value) ? json_encode($value) : $value;
        $stmt = $pdo->prepare("INSERT INTO system_config (config_key, config_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE config_value = VALUES(config_value)");
        $stmt->execute([$key, $jsonVal]);
        echo json_encode(["status" => "success", "success" => true, "message" => "Konfigurasi '$key' berhasil disimpan ke database."]);
        exit;
    }

    if ($action === 'upload_file') {
        $type = $inputData['type'] ?? ($_POST['type'] ?? 'misc');
        $filename = $inputData['filename'] ?? ($_POST['filename'] ?? '');
        $base64Data = $inputData['base64_data'] ?? ($_POST['base64_data'] ?? '');

        if (empty($base64Data)) {
            echo json_encode(["status" => "error", "success" => false, "message" => "Data berkas kosong."]);
            exit;
        }

        $ext = 'png';
        if (preg_match('/^data:image\/(\w+);base64,/', $base64Data, $typeMatches)) {
            $ext = $typeMatches[1];
            $base64Data = substr($base64Data, strpos($base64Data, ',') + 1);
        }

        $decodedData = base64_decode($base64Data);
        if ($decodedData === false) {
            echo json_encode(["status" => "error", "success" => false, "message" => "Gagal mendecode Base64."]);
            exit;
        }

        // Persistent Private Storage Directory configuration
        $storageBase = $_ENV['CUTI_STORAGE_DIR'] ?? $_SERVER['CUTI_STORAGE_DIR'] ?? '/www/wwwroot/cuti_private_storage';
        $targetDir = rtrim($storageBase, '/') . '/' . $type . '/';

        if (!@mkdir($targetDir, 0777, true) && !is_dir($targetDir)) {
            // Fallback to local webroot uploads if private storage directory is not accessible/writable
            $targetDir = 'uploads/' . $type . '/';
            if (!file_exists($targetDir)) {
                mkdir($targetDir, 0777, true);
            }
        }

        // Clean filename
        $cleanFilename = preg_replace("/[^a-zA-Z0-9\._-]/", "", $filename);
        if (empty($cleanFilename)) {
            $cleanFilename = $type . '_' . time() . '.' . $ext;
        } else {
            $pathInfo = pathinfo($cleanFilename);
            $cleanFilename = $pathInfo['filename'] . '_' . time() . '.' . ($pathInfo['extension'] ?? $ext);
        }

        $targetFile = $targetDir . $cleanFilename;
        if (file_put_contents($targetFile, $decodedData) === false) {
            echo json_encode(["status" => "error", "success" => false, "message" => "Gagal menulis file ke disk server persisten."]);
            exit;
        }

        // Generate full URLs or path reference
        $protocol = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') ? "https" : "http";
        $host = $_SERVER['HTTP_HOST'];
        $dir = dirname($_SERVER['SCRIPT_NAME']);
        $dir = rtrim($dir, '/\\');
        $fileUrl = strpos($targetFile, '/') === 0 ? $targetFile : ($protocol . "://" . $host . $dir . "/" . $targetFile);

        echo json_encode([
            "status" => "success",
            "success" => true,
            "message" => "Berkas berhasil disimpan di penyimpanan persisten.",
            "file_path" => $targetFile,
            "file_url" => $fileUrl
        ]);
        exit;
    }


    echo json_encode([
        "status" => "error",
        "success" => false,
        "message" => "Action '$action' tidak dikenali di api.php."
    ]);

} catch (Exception $e) {
    echo json_encode([
        "status" => "error",
        "success" => false,
        "message" => "Database Query Error: " . $e->getMessage()
    ]);
}
?>
