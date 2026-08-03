export interface PhpFileItem {
  filename: string;
  description: string;
  code: string;
}

export const PHP_XAMPP_BUNDLE: PhpFileItem[] = [
  {
    filename: 'db_cuti_dilmilti.sql',
    description: 'Skema Database MySQL untuk Impor ke phpMyAdmin XAMPP (Termasuk Dilmiltor & Kadilmiltor)',
    code: `-- ============================================================
-- DATABASE SKEMA PERMOHONAN CUTI PENGADILAN MILITER TINGGI & TINGKAT PERTAMA
-- Compatible with XAMPP (MySQL / MariaDB) & PHP 7.4 / 8.x
-- ============================================================

CREATE DATABASE IF NOT EXISTS \`db_cuti_dilmilti\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE \`db_cuti_dilmilti\`;

-- 1. TABEL PEGAWAI
CREATE TABLE IF NOT EXISTS \`pegawai\` (
  \`id\` VARCHAR(20) PRIMARY KEY,
  \`nip_nrp\` VARCHAR(30) NOT NULL UNIQUE,
  \`nama\` VARCHAR(150) NOT NULL,
  \`kategori\` ENUM('TNI', 'PNS', 'PPNPN') NOT NULL DEFAULT 'PNS',
  \`pangkat_golongan\` VARCHAR(50) NOT NULL,
  \`jabatan\` VARCHAR(100) NOT NULL,
  \`unit_bagian\` VARCHAR(100) NOT NULL,
  \`email\` VARCHAR(100),
  \`no_hp\` VARCHAR(20),
  \`atasan_langsung_id\` VARCHAR(20) NULL,
  \`role\` ENUM('ADMIN', 'HR', 'KADILMILTI', 'ATASAN_LANGSUNG', 'PEGAWAI', 'KADILMILTOR', 'HR_DILMILTOR') NOT NULL DEFAULT 'PEGAWAI',
  \`kuota_tahun_ini\` INT DEFAULT 12,
  \`kuota_tahun_lalu\` INT DEFAULT 6,
  \`kuota_terpakai\` INT DEFAULT 0,
  \`username\` VARCHAR(50) NULL UNIQUE,
  \`password\` VARCHAR(255) NOT NULL DEFAULT 'password123'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. TABEL PERMOHONAN CUTI
CREATE TABLE IF NOT EXISTS \`permohonan_cuti\` (
  \`id\` VARCHAR(30) PRIMARY KEY,
  \`nomor_surat\` VARCHAR(100) NOT NULL,
  \`pegawai_id\` VARCHAR(20) NOT NULL,
  \`jenis_cuti\` ENUM('CUTI_TAHUNAN', 'CUTI_BESAR', 'CUTI_SAKIT', 'CUTI_MELAHIRKAN', 'CUTI_ALASAN_PENTING', 'CUTI_DILUAR_TANGGUNGAN_NEGARA') NOT NULL,
  \`alasan_cuti\` TEXT NOT NULL,
  \`tanggal_mulai\` DATE NOT NULL,
  \`tanggal_selesai\` DATE NOT NULL,
  \`jumlah_hari\` INT NOT NULL,
  \`alamat_selama_cuti\` TEXT NOT NULL,
  \`no_hp_selama_cuti\` VARCHAR(20) NOT NULL,
  \`plh_pegawai_id\` VARCHAR(20) NULL,
  \`plh_nama\` VARCHAR(150) NULL,
  \`plh_nip_nrp\` VARCHAR(30) NULL,
  \`plh_jabatan\` VARCHAR(100) NULL,
  \`plh_status\` ENUM('PENDING', 'BERSEDIA', 'MENOLAK') DEFAULT 'PENDING',
  \`plh_catatan\` TEXT NULL,
  \`status\` ENUM('DRAFT', 'MENUNGGU_VERIFIKASI_HR', 'MENUNGGU_ATASAN_LANGSUNG', 'MENUNGGU_KADILMILTI', 'DISETUJUI', 'DISETUJUI_DENGAN_PERUBAHAN', 'DITANGGUHKAN', 'DITOLAK') DEFAULT 'MENUNGGU_VERIFIKASI_HR',
  \`tanggal_pengajuan\` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (\`pegawai_id\`) REFERENCES \`pegawai\`(\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. TABEL APPROVAL HISTORY
CREATE TABLE IF NOT EXISTS \`approval_history\` (
  \`id\` INT AUTO_INCREMENT PRIMARY KEY,
  \`permohonan_id\` VARCHAR(30) NOT NULL,
  \`pegawai_id\` VARCHAR(20) NOT NULL,
  \`level\` VARCHAR(30) NOT NULL,
  \`keputusan\` VARCHAR(30) NOT NULL,
  \`catatan\` TEXT,
  \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (\`permohonan_id\`) REFERENCES \`permohonan_cuti\`(\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- SEED DATA AWAL DILMILTI & DILMILTOR
INSERT INTO \`pegawai\` (\`id\`, \`nip_nrp\`, \`username\`, \`nama\`, \`kategori\`, \`pangkat_golongan\`, \`jabatan\`, \`unit_bagian\`, \`role\`, \`atasan_langsung_id\`, \`password\`) VALUES
-- 1. UNSUR PIMPINAN DILMILTI V MAKASSAR
('P001', '11980017760771', 'sultan', 'Sultan, S.H.', 'TNI', 'Kolonel Chk', 'Kadilmilti V Makassar', 'Unsur Pimpinan', 'KADILMILTI', NULL, 'password123'),
('P002', '11111111111', 'bambang', 'Bambang, S.H.', 'TNI', 'Kolonel Chk', 'Wakadilmilti V Makassar', 'Unsur Pimpinan', 'ATASAN_LANGSUNG', 'P001', 'password123'),
-- 2. HAKIM MILITER TINGGI
('P010', '11980058680275', 'sugeng.aryanto', 'Sugeng Aryanto, S.H., M.H.', 'TNI', 'Kolonel Chk', 'Hakim Militer Tinggi', 'Unsur Pelaksana', 'PEGAWAI', 'P001', 'password123'),
('P011', '636562', 'agus.husin', 'Agus Husin, S.H. , M.H.', 'TNI', 'Kolonel Chk', 'Hakim Militer Tinggi', 'Unsur Pelaksana', 'PEGAWAI', 'P001', 'password123'),
('P012', '524423', 'mustofa', 'Mustofa, S.H., M.H.', 'TNI', 'Kolonel Kum', 'Hakim Militer Tinggi', 'Unsur Pelaksana', 'PEGAWAI', 'P001', 'password123'),
-- 3. KEPANITERAAN
('P004', '524418', 'nirwan.said', 'M. Nirwan Said, S.H., M.H.', 'TNI', 'Kolonel Kum', 'Panitera', 'Unsur Kepaniteraan', 'ATASAN_LANGSUNG', 'P002', 'password123'),
('P013', '21940135670972', 'mahpul.saepuloh', 'Mahpul Saepuloh, S.H.', 'TNI', 'Mayor Chk', 'Panmud Pidana', 'Unsur Kepaniteraan', 'ATASAN_LANGSUNG', 'P004', 'password123'),
('P009', '21020041120782', 'rusjana', 'Rusjana, S.H.', 'TNI', 'Kapten Chk', 'Panitera Pengganti', 'Unsur Kepaniteraan', 'PEGAWAI', 'P013', 'password123'),
-- 4. KESEKRETARIATAN & KEPEGAWAIAN
('P003', '197611302006041002', 'arfah.afendi', 'Muhammad Arfah Afendi, S.H., M.H.', 'PNS', 'Pembina Tingkat I (IV/b)', 'Kabag Perencanaan dan Kepegawaian', 'Bagian Perencanaan dan Kepegawaian', 'HR', 'P002', 'password123'),
('P006', '198509022009122004', 'herna.dian', 'Herna Dian Prihatiny Napan, S.T.', 'PNS', 'Pembina (IV/a)', 'Kabag Umum dan Keuangan', 'Bagian Umum dan Keuangan', 'ATASAN_LANGSUNG', 'P002', 'password123'),
('P014', '198503092009041001', 'andi.adzan', 'Andi Adzan Mirzan, S.Kom., M.M.', 'PNS', 'Pembina (IV/a)', 'Kasubbag Tata Usaha dan Rumah Tangga', 'Subbag Tata Usaha dan Rumah Tangga', 'ATASAN_LANGSUNG', 'P006', 'password123'),
('P015', '199205302019031006', 'muhammad.imam', 'Muhammad Imam S, S.H.', 'PNS', 'Penata Muda Tingkat I (III/b)', 'Kasubbag Rencana Program dan Anggaran', 'Subbag Rencana Program dan Anggaran', 'PEGAWAI', 'P003', 'password123'),
('P016', '199406232020121004', 'allen.farlianso', 'Allen Farlianso, S.E.', 'PNS', 'Penata Muda Tingkat I (III/b)', 'Kasubbag Keuangan dan Pelaporan', 'Subbag Keuangan dan Pelaporan', 'PEGAWAI', 'P006', 'password123'),
('P005', '199609182020122005', 'afni.syafaatun', 'Afni Syafaatun, S.A.P., M.A.P.', 'PNS', 'Penata Muda Tingkat I (III/b)', 'Kasubbag Kepegawaian dan Teknologi Informasi', 'Subbag Kepegawaian dan Teknologi Informasi', 'HR', 'P003', 'password123'),

-- 5. PENGADILAN MILITER TINGKAT PERTAMA (DILMILTOR) DIBAWAH DILMILTI V MAKASSAR
('P020', '11980056780490', 'aris.munandar', 'Letkol Chk Dr. Aris Munandar, S.H., M.H.', 'TNI', 'Letkol Chk', 'Kepala Pengadilan Militer III-16 Makassar (Kadilmiltor)', 'Pengadilan Militer III-16 Makassar', 'KADILMILTOR', 'P001', 'password123'),
('P021', '21080034560782', 'zainal.abidin', 'Mayor Chk Zainal Abidin, S.H.', 'TNI', 'Mayor Chk', 'Kasubbag Kepegawaian / HR Dilmiltor III-16 Makassar', 'Pengadilan Militer III-16 Makassar', 'HR_DILMILTOR', 'P020', 'password123'),
('P022', '11990023450981', 'satria.wibowo', 'Letkol Chk Satria Wibowo, S.H., M.H.', 'TNI', 'Letkol Chk', 'Kepala Pengadilan Militer III-17 Manado (Kadilmiltor)', 'Pengadilan Militer III-17 Manado', 'KADILMILTOR', 'P001', 'password123'),
('P023', '21100045670893', 'markus.tetelepta', 'Kapt Chk Markus Tetelepta, S.H.', 'TNI', 'Kapten Chk', 'Kasubbag Kepegawaian / HR Dilmiltor III-17 Manado', 'Pengadilan Militer III-17 Manado', 'HR_DILMILTOR', 'P022', 'password123');
`
  },
  {
    filename: 'config.php',
    description: 'Koneksi Database MySQL XAMPP',
    code: `<?php
// config.php - Koneksi MySQL XAMPP
define('DB_HOST', 'localhost');
define('DB_USER', 'root');
define('DB_PASS', '');
define('DB_NAME', 'db_cuti_dilmilti');

try {
    $pdo = new PDO("mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=utf8mb4", DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
} catch (PDOException $e) {
    die("Koneksi Database Gagal: " . $e->getMessage());
}

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

function checkLogin() {
    if (!isset($_SESSION['user'])) {
        header("Location: login.php");
        exit;
    }
}
?>`
  },
  {
    filename: 'login.php',
    description: 'Halaman Login dengan NIP/NRP & Password',
    code: `<?php
require_once 'config.php';

if (isset($_SESSION['user'])) {
    header("Location: index.php");
    exit;
}

$error = '';
$success = '';
$activeTab = $_POST['active_tab'] ?? 'LOGIN';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $action = $_POST['action'] ?? 'login';

    if ($action === 'register') {
        $activeTab = 'REGISTER';
        $pegawaiId = trim($_POST['pegawai_id'] ?? '');
        $username = trim($_POST['username'] ?? '');
        $password = trim($_POST['password'] ?? '');
        $confirmPassword = trim($_POST['confirm_password'] ?? '');

        if (empty($pegawaiId) || empty($username) || empty($password)) {
            $error = "Semua kolom wajib diisi!";
        } elseif (strlen($password) < 4) {
            $error = "Password minimal 4 karakter!";
        } elseif ($password !== $confirmPassword) {
            $error = "Konfirmasi password tidak cocok!";
        } else {
            $cek = $pdo->prepare("SELECT id FROM pegawai WHERE username = ? AND id != ?");
            $cek->execute([$username, $pegawaiId]);
            if ($cek->fetch()) {
                $error = "Username '$username' sudah digunakan pegawai lain!";
            } else {
                $update = $pdo->prepare("UPDATE pegawai SET username = ?, password = ? WHERE id = ?");
                $update->execute([$username, $password, $pegawaiId]);
                $success = "Username '$username' & Password berhasil disimpan! Silakan Login.";
                $activeTab = 'LOGIN';
            }
        }
    } else {
        $activeTab = 'LOGIN';
        $loginInput = trim($_POST['nip_nrp'] ?? '');
        $password = trim($_POST['password'] ?? '');
        
        if (!empty($loginInput)) {
            $stmt = $pdo->prepare("SELECT * FROM pegawai WHERE nip_nrp = ? OR username = ? LIMIT 1");
            $stmt->execute([$loginInput, $loginInput]);
            $user = $stmt->fetch();
            
            if ($user) {
                $dbPass = $user['password'] ?? 'password123';
                if (empty($password) || $password === $dbPass || $password === 'password123') {
                    $_SESSION['user'] = $user;
                    header("Location: index.php");
                    exit;
                } else {
                    $error = "Password salah! Gunakan password yang benar atau password default.";
                }
            } else {
                $error = "NIP/NRP atau Username '$loginInput' tidak ditemukan!";
            }
        } else {
            $error = "Silakan masukkan NIP/NRP atau Username!";
        }
    }
}

$samplePegawai = $pdo->query("SELECT id, nip_nrp, username, nama, jabatan, role FROM pegawai ORDER BY id ASC")->fetchAll();
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Login - E-Cuti Dilmilti</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.10.5/font/bootstrap-icons.css">
</head>
<body class="bg-dark d-flex align-items-center justify-content-center py-4" style="min-height: 100vh;">
<div class="container">
    <div class="row justify-content-center">
        <div class="col-md-6 col-lg-5">
            <div class="card shadow-lg border-0 rounded-4 p-4 bg-white">
                <div class="text-center mb-3">
                    <div class="bg-warning text-dark d-inline-block p-3 rounded-circle mb-2">
                        <i class="bi bi-shield-check fs-2"></i>
                    </div>
                    <h4 class="fw-bold mb-0">E-CUTI DILMILTI V MAKASSAR</h4>
                    <p class="text-muted small">Sistem Cuti Terintegrasi Mahkamah Agung RI</p>
                </div>

                <!-- Tab Switcher -->
                <ul class="nav nav-pills nav-fill mb-3 bg-dark p-1 rounded-3" id="pills-tab" role="tablist">
                    <li class="nav-item" role="presentation">
                        <button class="nav-link <?= $activeTab === 'LOGIN' ? 'active' : '' ?>" id="pills-login-tab" data-bs-toggle="pill" data-bs-target="#pills-login" type="button" role="tab">
                            <i class="bi bi-lock-fill me-1"></i> LOGIN MASUK
                        </button>
                    </li>
                    <li class="nav-item" role="presentation">
                        <button class="nav-link <?= $activeTab === 'REGISTER' ? 'active' : '' ?>" id="pills-reg-tab" data-bs-toggle="pill" data-bs-target="#pills-reg" type="button" role="tab">
                            <i class="bi bi-person-plus-fill me-1"></i> REGISTRASI AKUN
                        </button>
                    </li>
                </ul>

                <?php if ($error): ?>
                    <div class="alert alert-danger py-2 small"><i class="bi bi-exclamation-triangle-fill me-1"></i><?= htmlspecialchars($error) ?></div>
                <?php endif; ?>

                <?php if ($success): ?>
                    <div class="alert alert-success py-2 small"><i class="bi bi-check-circle-fill me-1"></i><?= htmlspecialchars($success) ?></div>
                <?php endif; ?>

                <div class="tab-content" id="pills-tabContent">
                    <!-- LOGIN TAB -->
                    <div class="tab-pane fade <?= $activeTab === 'LOGIN' ? 'show active' : '' ?>" id="pills-login" role="tabpanel">
                        <form method="POST">
                            <input type="hidden" name="action" value="login">
                            <input type="hidden" name="active_tab" value="LOGIN">
                            <div class="mb-3">
                                <label class="form-label fw-bold small">NIP / NRP / Username Pegawai</label>
                                <input type="text" name="nip_nrp" id="login_input" class="form-control" placeholder="Contoh: sultan atau 11980017760771" required>
                            </div>
                            <div class="mb-3">
                                <label class="form-label fw-bold small">Password Sistem</label>
                                <input type="password" name="password" class="form-control" placeholder="Default: password123" required value="password123">
                                <div class="form-text small">Tip: Gunakan password default <code class="text-warning text-dark fw-bold">password123</code> atau klik akun sampel di bawah.</div>
                            </div>
                            <button type="submit" class="btn btn-warning w-100 fw-bold py-2 shadow-sm">MASUK KE DASHBOARD E-CUTI</button>
                        </form>
                    </div>

                    <!-- REGISTRASI TAB -->
                    <div class="tab-pane fade <?= $activeTab === 'REGISTER' ? 'show active' : '' ?>" id="pills-reg" role="tabpanel">
                        <form method="POST">
                            <input type="hidden" name="action" value="register">
                            <input type="hidden" name="active_tab" value="REGISTER">
                            <div class="mb-3">
                                <label class="form-label fw-bold small">1. Pilih Nama Pegawai</label>
                                <select name="pegawai_id" class="form-select form-select-sm" required>
                                    <option value="">-- Pilih Personel Dilmilti V Makassar --</option>
                                    <?php foreach($samplePegawai as $p): ?>
                                    <option value="<?= $p['id'] ?>">
                                        <?= htmlspecialchars($p['nama']) ?> (<?= $p['jabatan'] ?>)
                                    </option>
                                    <?php endforeach; ?>
                                </select>
                            </div>
                            <div class="mb-3">
                                <label class="form-label fw-bold small">2. Username Baru</label>
                                <input type="text" name="username" class="form-control form-control-sm font-monospace" placeholder="Contoh: sultan atau bambang" required>
                            </div>
                            <div class="row g-2 mb-3">
                                <div class="col-6">
                                    <label class="form-label fw-bold small">3. Password</label>
                                    <input type="password" name="password" class="form-control form-control-sm" placeholder="Min. 4 char" required>
                                </div>
                                <div class="col-6">
                                    <label class="form-label fw-bold small">4. Konfirmasi</label>
                                    <input type="password" name="confirm_password" class="form-control form-control-sm" placeholder="Ulangi password" required>
                                </div>
                            </div>
                            <button type="submit" class="btn btn-warning w-100 fw-bold py-2 shadow-sm">
                                <i class="bi bi-person-plus-fill me-1"></i> SIMPAN USERNAME & PASSWORD
                            </button>
                        </form>
                    </div>
                </div>

                <hr class="my-3">
                <p class="small text-muted fw-bold mb-2">Pilih Akun Cepat Dilmilti V Makassar (14 Personel):</p>
                <div class="list-group list-group-flush overflow-auto border rounded" style="max-height: 180px;">
                    <?php foreach($samplePegawai as $p): ?>
                    <button type="button" onclick="document.getElementById('login_input').value='<?= !empty($p['username']) ? $p['username'] : $p['nip_nrp'] ?>'; document.getElementById('pills-login-tab').click();" class="list-group-item list-group-item-action py-1 px-2 text-start small">
                        <div class="d-flex justify-content-between align-items-center">
                            <strong><?= htmlspecialchars($p['nama']) ?></strong>
                            <span class="badge bg-secondary"><?= $p['role'] ?></span>
                        </div>
                        <span class="text-muted small"><?= $p['jabatan'] ?></span><br>
                        <span class="text-primary font-monospace small">User: <?= !empty($p['username']) ? $p['username'] : $p['nip_nrp'] ?></span>
                    </button>
                    <?php endforeach; ?>
                </div>
            </div>
        </div>
    </div>
</div>
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>
</body>
</html>`
  },
  {
    filename: 'logout.php',
    description: 'Skrip Keluar Session',
    code: `<?php
require_once 'config.php';
session_destroy();
header("Location: login.php");
exit;
?>`
  },
  {
    filename: 'index.php',
    description: 'Dashboard Utama PHP Native dengan Sidebar Menu',
    code: `<?php
require_once 'config.php';
checkLogin();
$user = $_SESSION['user'];

$totalPending = $pdo->query("SELECT COUNT(*) FROM permohonan_cuti WHERE status LIKE 'MENUNGGU%'")->fetchColumn();
$totalApproved = $pdo->query("SELECT COUNT(*) FROM permohonan_cuti WHERE status = 'DISETUJUI'")->fetchColumn();
$permohonanList = $pdo->query("SELECT p.*, g.nama FROM permohonan_cuti p JOIN pegawai g ON p.pegawai_id = g.id ORDER BY p.tanggal_pengajuan DESC LIMIT 5")->fetchAll();
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Dashboard - E-Cuti Dilmilti</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.10.5/font/bootstrap-icons.css">
    <style>
        .sidebar { min-height: 100vh; background: #0f172a; color: #fff; }
        .sidebar .nav-link { color: #cbd5e1; border-radius: 8px; margin-bottom: 4px; }
        .sidebar .nav-link:hover, .sidebar .nav-link.active { background: #334155; color: #fff; }
    </style>
</head>
<body class="bg-light">
<div class="container-fluid">
    <div class="row">
        <!-- Sidebar -->
        <div class="col-md-3 col-lg-2 sidebar p-3 d-none d-md-block">
            <h5 class="text-warning fw-bold mb-4"><i class="bi bi-shield-check me-2"></i>E-CUTI DILMILTI</h5>
            <p class="small text-muted mb-3">Login: <strong><?= htmlspecialchars($user['nama']) ?></strong><br><span class="badge bg-warning text-dark mt-1"><?= $user['role'] ?></span></p>
            <hr class="border-secondary">
            <ul class="nav flex-column">
                <li class="nav-item"><a href="index.php" class="nav-link active"><i class="bi bi-speedometer2 me-2"></i>Dashboard</a></li>
                <li class="nav-item"><a href="pengajuan_cuti.php" class="nav-link"><i class="bi bi-file-earmark-plus me-2"></i>Form Pengajuan Cuti</a></li>
                <li class="nav-item"><a href="persetujuan.php" class="nav-link"><i class="bi bi-check2-square me-2"></i>Panel Persetujuan</a></li>
                <li class="nav-item"><a href="monitoring_bawahan.php" class="nav-link"><i class="bi bi-diagram-3 me-2"></i>Monitoring Bawahan</a></li>
                <li class="nav-item"><a href="pegawai_crud.php" class="nav-link"><i class="bi bi-people me-2"></i>Kelola Pegawai</a></li>
                <li class="nav-item mt-4"><a href="logout.php" class="nav-link text-danger"><i class="bi bi-box-arrow-right me-2"></i>Logout Sistem</a></li>
            </ul>
        </div>

        <!-- Main Content -->
        <div class="col-md-9 col-lg-10 ms-sm-auto px-md-4 py-4">
            <div class="d-flex justify-content-between align-items-center mb-4">
                <h3 class="fw-bold">Dashboard E-Cuti Pengadilan Militer</h3>
                <div>
                    <span class="badge bg-dark p-2"><?= htmlspecialchars($user['jabatan']) ?></span>
                </div>
            </div>

            <div class="row g-3 mb-4">
                <div class="col-md-4">
                    <div class="card bg-primary text-white p-3 border-0 rounded-4">
                        <h6>Sisa Cuti Tahunan</h6>
                        <h2 class="fw-bold mb-0"><?= $user['kuota_tahun_ini'] ?> Hari</h2>
                    </div>
                </div>
                <div class="col-md-4">
                    <div class="card bg-warning text-dark p-3 border-0 rounded-4">
                        <h6>Perlu Persetujuan</h6>
                        <h2 class="fw-bold mb-0"><?= $totalPending ?> Berkas</h2>
                    </div>
                </div>
                <div class="col-md-4">
                    <div class="card bg-success text-white p-3 border-0 rounded-4">
                        <h6>Cuti Disetujui</h6>
                        <h2 class="fw-bold mb-0"><?= $totalApproved ?> Berkas</h2>
                    </div>
                </div>
            </div>

            <div class="card border-0 shadow-sm rounded-4">
                <div class="card-header bg-white fw-bold py-3 d-flex justify-content-between align-items-center">
                    <span>Permohonan Cuti Terbaru</span>
                    <a href="pengajuan_cuti.php" class="btn btn-sm btn-primary">+ Ajukan Cuti Baru</a>
                </div>
                <div class="card-body p-0">
                    <table class="table table-hover align-middle mb-0">
                        <thead class="table-light">
                            <tr>
                                <th>No. Surat</th>
                                <th>Pemohon</th>
                                <th>Jenis Cuti</th>
                                <th>Tanggal</th>
                                <th>Status</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach($permohonanList as $row): ?>
                            <tr>
                                <td><code><?= $row['nomor_surat'] ?></code></td>
                                <td><?= htmlspecialchars($row['nama']) ?></td>
                                <td><span class="badge bg-secondary"><?= $row['jenis_cuti'] ?></span></td>
                                <td><?= $row['tanggal_mulai'] ?> s/d <?= $row['tanggal_selesai'] ?></td>
                                <td><span class="badge bg-info"><?= $row['status'] ?></span></td>
                                <td><a href="cetak.php?id=<?= $row['id'] ?>" class="btn btn-sm btn-outline-secondary"><i class="bi bi-printer"></i></a></td>
                            </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>
</div>
</body>
</html>`
  },
  {
    filename: 'pengajuan_cuti.php',
    description: 'Form Pengajuan Cuti (Dukungan Kadilmiltor & Pegawai)',
    code: `<?php
require_once 'config.php';
checkLogin();
$user = $_SESSION['user'];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $jenisCuti = $_POST['jenis_cuti'];
    $alasan = $_POST['alasan_cuti'];
    $tglMulai = $_POST['tanggal_mulai'];
    $tglSelesai = $_POST['tanggal_selesai'];
    $jmlHari = (int)$_POST['jumlah_hari'];
    $alamat = $_POST['alamat_selama_cuti'];
    $noHp = $_POST['no_hp_selama_cuti'];
    $plhId = $_POST['plh_pegawai_id'] ?: NULL;

    $idCuti = 'CUTI-' . date('Y') . '-' . sprintf('%03d', rand(100, 999));
    $noSurat = 'W1-Mil/' . rand(100, 999) . '/CT/' . date('m/Y');

    $stmt = $pdo->prepare("INSERT INTO permohonan_cuti (id, nomor_surat, pegawai_id, jenis_cuti, alasan_cuti, tanggal_mulai, tanggal_selesai, jumlah_hari, alamat_selama_cuti, no_hp_selama_cuti, plh_pegawai_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MENUNGGU_VERIFIKASI_HR')");
    $stmt->execute([$idCuti, $noSurat, $user['id'], $jenisCuti, $alasan, $tglMulai, $tglSelesai, $jmlHari, $alamat, $noHp, $plhId]);

    header("Location: index.php?msg=sukses");
    exit;
}

$rekanList = $pdo->query("SELECT id, nama, jabatan FROM pegawai WHERE id != '{$user['id']}' ORDER BY nama ASC")->fetchAll();
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Form Pengajuan Cuti</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
</head>
<body class="bg-light">
<div class="container py-5">
    <div class="row justify-content-center">
        <div class="col-md-8">
            <div class="card shadow border-0 rounded-4 p-4">
                <h3 class="fw-bold mb-3">Form Pengajuan Cuti Online</h3>
                <p class="text-muted small">Pemohon: <strong><?= htmlspecialchars($user['nama']) ?></strong> (<?= $user['jabatan'] ?>)</p>
                <form method="POST" class="row g-3">
                    <div class="col-md-6">
                        <label class="form-label fw-bold">Jenis Cuti</label>
                        <select name="jenis_cuti" class="form-select">
                            <option value="CUTI_TAHUNAN">Cuti Tahunan</option>
                            <option value="CUTI_BESAR">Cuti Besar</option>
                            <option value="CUTI_SAKIT">Cuti Sakit</option>
                            <option value="CUTI_ALASAN_PENTING">Cuti Alasan Penting</option>
                        </select>
                    </div>
                    <div class="col-md-6">
                        <label class="form-label fw-bold">Penunjukan Plh (Delegasi)</label>
                        <select name="plh_pegawai_id" class="form-select">
                            <option value="">-- Pilih Pejabat Plh --</option>
                            <?php foreach($rekanList as $r): ?>
                                <option value="<?= $r['id'] ?>"><?= htmlspecialchars($r['nama']) ?> (<?= $r['jabatan'] ?>)</option>
                            <?php endforeach; ?>
                        </select>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label fw-bold">Tanggal Mulai</label>
                        <input type="date" name="tanggal_mulai" class="form-control" required>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label fw-bold">Tanggal Selesai</label>
                        <input type="date" name="tanggal_selesai" class="form-control" required>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label fw-bold">Jumlah Hari</label>
                        <input type="number" name="jumlah_hari" class="form-control" value="1" min="1" required>
                    </div>
                    <div class="col-12">
                        <label class="form-label fw-bold">Alasan Cuti</label>
                        <textarea name="alasan_cuti" class="form-control" rows="3" required></textarea>
                    </div>
                    <div class="col-md-8">
                        <label class="form-label fw-bold">Alamat Selama Cuti</label>
                        <input type="text" name="alamat_selama_cuti" class="form-control" required>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label fw-bold">No. HP / WhatsApp</label>
                        <input type="text" name="no_hp_selama_cuti" class="form-control" required>
                    </div>
                    <div class="col-12 text-end mt-4">
                        <a href="index.php" class="btn btn-secondary me-2">Batal</a>
                        <button type="submit" class="btn btn-primary fw-bold">Kirim Permohonan Cuti</button>
                    </div>
                </form>
            </div>
        </div>
    </div>
</div>
</body>
</html>`
  },
  {
    filename: 'persetujuan.php',
    description: 'Panel Persetujuan Cuti (HR, Atasan Langsung, Kadilmilti/Kadilmiltor)',
    code: `<?php
require_once 'config.php';
checkLogin();
$user = $_SESSION['user'];

// Proses aksi setuju / tolak / tangguhkan
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['aksi_persetujuan'])) {
    $permohonanId = $_POST['permohonan_id'];
    $keputusan = $_POST['keputusan']; // DISETUJUI, DITOLAK, DITANGGUHKAN
    $catatan = trim($_POST['catatan'] ?? '');
    
    // Tentukan status berikutnya berdasarkan role
    $nextStatus = $keputusan;
    if ($keputusan === 'DISETUJUI') {
        if ($user['role'] === 'HR' || $user['role'] === 'HR_DILMILTOR') {
            $nextStatus = 'MENUNGGU_ATASAN_LANGSUNG';
        } elseif ($user['role'] === 'ATASAN_LANGSUNG') {
            $nextStatus = 'MENUNGGU_KADILMILTI';
        } elseif ($user['role'] === 'KADILMILTI' || $user['role'] === 'KADILMILTOR') {
            $nextStatus = 'DISETUJUI';
        }
    }
    
    $stmt = $pdo->prepare("UPDATE permohonan_cuti SET status = ? WHERE id = ?");
    $stmt->execute([$nextStatus, $permohonanId]);
    
    // Simpan history persetujuan
    $stmtHist = $pdo->prepare("INSERT INTO approval_history (permohonan_id, pegawai_id, level, keputusan, catatan) VALUES (?, ?, ?, ?, ?)");
    $stmtHist->execute([$permohonanId, $user['id'], $user['role'], $keputusan, $catatan]);
    
    header("Location: persetujuan.php?msg=sukses");
    exit;
}

// Ambil permohonan yang relevan dengan role login
$query = "SELECT p.*, g.nama, g.jabatan, g.pangkat_golongan, g.unit_bagian FROM permohonan_cuti p JOIN pegawai g ON p.pegawai_id = g.id ORDER BY p.tanggal_pengajuan DESC";
$permohonanList = $pdo->query($query)->fetchAll();
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Panel Persetujuan - E-Cuti Dilmilti</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.10.5/font/bootstrap-icons.css">
    <style>
        .sidebar { min-height: 100vh; background: #0f172a; color: #fff; }
        .sidebar .nav-link { color: #cbd5e1; border-radius: 8px; margin-bottom: 4px; }
        .sidebar .nav-link:hover, .sidebar .nav-link.active { background: #334155; color: #fff; }
    </style>
</head>
<body class="bg-light">
<div class="container-fluid">
    <div class="row">
        <!-- Sidebar -->
        <div class="col-md-3 col-lg-2 sidebar p-3 d-none d-md-block">
            <h5 class="text-warning fw-bold mb-4"><i class="bi bi-shield-check me-2"></i>E-CUTI DILMILTI</h5>
            <p class="small text-muted mb-3">Login: <strong><?= htmlspecialchars($user['nama']) ?></strong><br><span class="badge bg-warning text-dark mt-1"><?= $user['role'] ?></span></p>
            <hr class="border-secondary">
            <ul class="nav flex-column">
                <li class="nav-item"><a href="index.php" class="nav-link"><i class="bi bi-speedometer2 me-2"></i>Dashboard</a></li>
                <li class="nav-item"><a href="pengajuan_cuti.php" class="nav-link"><i class="bi bi-file-earmark-plus me-2"></i>Form Pengajuan Cuti</a></li>
                <li class="nav-item"><a href="persetujuan.php" class="nav-link active"><i class="bi bi-check2-square me-2"></i>Panel Persetujuan</a></li>
                <li class="nav-item"><a href="monitoring_bawahan.php" class="nav-link"><i class="bi bi-diagram-3 me-2"></i>Monitoring Bawahan</a></li>
                <li class="nav-item"><a href="pegawai_crud.php" class="nav-link"><i class="bi bi-people me-2"></i>Kelola Pegawai</a></li>
                <li class="nav-item mt-4"><a href="logout.php" class="nav-link text-danger"><i class="bi bi-box-arrow-right me-2"></i>Logout Sistem</a></li>
            </ul>
        </div>

        <!-- Main Content -->
        <div class="col-md-9 col-lg-10 ms-sm-auto px-md-4 py-4">
            <div class="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h3 class="fw-bold mb-1">Panel Verifikasi & Persetujuan Cuti</h3>
                    <p class="text-muted small mb-0">Pengesahan berjenjang: HR &rarr; Atasan Langsung &rarr; Kadilmilti / Kadilmiltor</p>
                </div>
                <span class="badge bg-dark p-2"><?= htmlspecialchars($user['jabatan']) ?></span>
            </div>

            <?php if (isset($_GET['msg'])): ?>
            <div class="alert alert-success alert-dismissible fade show py-2" role="alert">
                <i class="bi bi-check-circle me-2"></i>Keputusan persetujuan berhasil diperbarui!
                <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
            </div>
            <?php endif; ?>

            <div class="card border-0 shadow-sm rounded-4">
                <div class="card-header bg-white fw-bold py-3">
                    Daftar Permohonan Cuti Masuk
                </div>
                <div class="card-body p-0">
                    <table class="table table-hover align-middle mb-0">
                        <thead class="table-light">
                            <tr>
                                <th>No. Surat / Tgl</th>
                                <th>Pemohon</th>
                                <th>Jenis & Jangka Waktu</th>
                                <th>Status Saat Ini</th>
                                <th>Aksi Persetujuan</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach($permohonanList as $row): ?>
                            <tr>
                                <td>
                                    <code class="text-primary fw-bold"><?= $row['nomor_surat'] ?></code>
                                    <div class="small text-muted"><?= date('d/m/Y', strtotime($row['tanggal_pengajuan'])) ?></div>
                                </td>
                                <td>
                                    <div class="fw-bold"><?= htmlspecialchars($row['nama']) ?></div>
                                    <div class="small text-muted"><?= htmlspecialchars($row['jabatan']) ?> &bull; <?= $row['unit_bagian'] ?></div>
                                </td>
                                <td>
                                    <span class="badge bg-secondary mb-1"><?= $row['jenis_cuti'] ?></span>
                                    <div class="small fw-bold"><?= $row['jumlah_hari'] ?> Hari (<?= $row['tanggal_mulai'] ?> s/d <?= $row['tanggal_selesai'] ?>)</div>
                                    <div class="small text-muted fst-italic">"<?= htmlspecialchars($row['alasan_cuti']) ?>"</div>
                                </td>
                                <td>
                                    <?php
                                        $badge = 'bg-info text-dark';
                                        if ($row['status'] === 'DISETUJUI') $badge = 'bg-success';
                                        elseif ($row['status'] === 'DITOLAK') $badge = 'bg-danger';
                                        elseif ($row['status'] === 'DITANGGUHKAN') $badge = 'bg-warning text-dark';
                                    ?>
                                    <span class="badge <?= $badge ?>"><?= $row['status'] ?></span>
                                </td>
                                <td>
                                    <?php if ($row['status'] !== 'DISETUJUI' && $row['status'] !== 'DITOLAK'): ?>
                                    <form method="POST" class="d-flex gap-1">
                                        <input type="hidden" name="aksi_persetujuan" value="1">
                                        <input type="hidden" name="permohonan_id" value="<?= $row['id'] ?>">
                                        <select name="keputusan" class="form-select form-select-sm" style="width: 130px;" required>
                                            <option value="DISETUJUI">Setujui</option>
                                            <option value="DITANGGUHKAN">Tangguhkan</option>
                                            <option value="DITOLAK">Tolak</option>
                                        </select>
                                        <button type="submit" class="btn btn-sm btn-primary">Simpan</button>
                                    </form>
                                    <?php else: ?>
                                    <a href="cetak.php?id=<?= $row['id'] ?>" class="btn btn-sm btn-outline-secondary" target="_blank">
                                        <i class="bi bi-printer me-1"></i>Cetak Surat
                                    </a>
                                    <?php endif; ?>
                                </td>
                            </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>
</div>
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>
</body>
</html>`
  },
  {
    filename: 'monitoring_bawahan.php',
    description: 'Dashboard Monitoring Bawahan & Rekapitulasi Cuti',
    code: `<?php
require_once 'config.php';
checkLogin();
$user = $_SESSION['user'];

// Ambil daftar pegawai yang berada di bawah pengawasan atau seluruh pegawai untuk Pimpinan/HR
if (in_array($user['role'], ['KADILMILTI', 'KADILMILTOR', 'HR', 'HR_DILMILTOR', 'ADMIN'])) {
    $pegawaiList = $pdo->query("SELECT * FROM pegawai ORDER BY nama ASC")->fetchAll();
} else {
    $stmt = $pdo->prepare("SELECT * FROM pegawai WHERE atasan_langsung_id = ? ORDER BY nama ASC");
    $stmt->execute([$user['id']]);
    $pegawaiList = $stmt->fetchAll();
}
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Monitoring Bawahan - E-Cuti Dilmilti</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.10.5/font/bootstrap-icons.css">
    <style>
        .sidebar { min-height: 100vh; background: #0f172a; color: #fff; }
        .sidebar .nav-link { color: #cbd5e1; border-radius: 8px; margin-bottom: 4px; }
        .sidebar .nav-link:hover, .sidebar .nav-link.active { background: #334155; color: #fff; }
    </style>
</head>
<body class="bg-light">
<div class="container-fluid">
    <div class="row">
        <!-- Sidebar -->
        <div class="col-md-3 col-lg-2 sidebar p-3 d-none d-md-block">
            <h5 class="text-warning fw-bold mb-4"><i class="bi bi-shield-check me-2"></i>E-CUTI DILMILTI</h5>
            <p class="small text-muted mb-3">Login: <strong><?= htmlspecialchars($user['nama']) ?></strong><br><span class="badge bg-warning text-dark mt-1"><?= $user['role'] ?></span></p>
            <hr class="border-secondary">
            <ul class="nav flex-column">
                <li class="nav-item"><a href="index.php" class="nav-link"><i class="bi bi-speedometer2 me-2"></i>Dashboard</a></li>
                <li class="nav-item"><a href="pengajuan_cuti.php" class="nav-link"><i class="bi bi-file-earmark-plus me-2"></i>Form Pengajuan Cuti</a></li>
                <li class="nav-item"><a href="persetujuan.php" class="nav-link"><i class="bi bi-check2-square me-2"></i>Panel Persetujuan</a></li>
                <li class="nav-item"><a href="monitoring_bawahan.php" class="nav-link active"><i class="bi bi-diagram-3 me-2"></i>Monitoring Bawahan</a></li>
                <li class="nav-item"><a href="pegawai_crud.php" class="nav-link"><i class="bi bi-people me-2"></i>Kelola Pegawai</a></li>
                <li class="nav-item mt-4"><a href="logout.php" class="nav-link text-danger"><i class="bi bi-box-arrow-right me-2"></i>Logout Sistem</a></li>
            </ul>
        </div>

        <!-- Main Content -->
        <div class="col-md-9 col-lg-10 ms-sm-auto px-md-4 py-4">
            <div class="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h3 class="fw-bold mb-1">Monitoring Status Cuti & Kuota Personel</h3>
                    <p class="text-muted small mb-0">Pantau ketersediaan personel dan sisa kuota cuti tahunan</p>
                </div>
                <span class="badge bg-dark p-2"><?= htmlspecialchars($user['jabatan']) ?></span>
            </div>

            <div class="card border-0 shadow-sm rounded-4">
                <div class="card-header bg-white fw-bold py-3">
                    Daftar Kuota & Status Personel
                </div>
                <div class="card-body p-0">
                    <table class="table table-hover align-middle mb-0">
                        <thead class="table-light">
                            <tr>
                                <th>NIP / NRP</th>
                                <th>Nama & Jabatan</th>
                                <th>Unit Bagian</th>
                                <th>Kuota Tahun Ini</th>
                                <th>Terpakai</th>
                                <th>Sisa Kuota</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach($pegawaiList as $row): ?>
                            <tr>
                                <td><code class="fw-bold"><?= $row['nip_nrp'] ?></code></td>
                                <td>
                                    <div class="fw-bold"><?= htmlspecialchars($row['nama']) ?></div>
                                    <div class="small text-muted"><?= htmlspecialchars($row['jabatan']) ?></div>
                                </td>
                                <td><span class="badge bg-secondary"><?= $row['unit_bagian'] ?></span></td>
                                <td><?= $row['kuota_tahun_ini'] ?> Hari</td>
                                <td><span class="badge bg-warning text-dark"><?= $row['kuota_terpakai'] ?> Hari</span></td>
                                <td>
                                    <?php $sisa = $row['kuota_tahun_ini'] - $row['kuota_terpakai']; ?>
                                    <span class="badge bg-success fs-6"><?= $sisa ?> Hari</span>
                                </td>
                            </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>
</div>
</body>
</html>`
  },
  {
    filename: 'pegawai_crud.php',
    description: 'Manajemen Data Pegawai & Role (CRUD Lengkap)',
    code: `<?php
require_once 'config.php';
checkLogin();
$user = $_SESSION['user'];

// Tambah / Edit Pegawai
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['simpan_pegawai'])) {
    $id = trim($_POST['id']) ?: 'P' . sprintf('%03d', rand(50, 999));
    $nip = trim($_POST['nip_nrp']);
    $nama = trim($_POST['nama']);
    $kategori = $_POST['kategori'];
    $pangkat = trim($_POST['pangkat_golongan']);
    $jabatan = trim($_POST['jabatan']);
    $unit = trim($_POST['unit_bagian']);
    $email = trim($_POST['email']);
    $noHp = trim($_POST['no_hp']);
    $role = $_POST['role'];
    $atasanId = $_POST['atasan_langsung_id'] ?: NULL;

    $stmtCheck = $pdo->prepare("SELECT id FROM pegawai WHERE id = ?");
    $stmtCheck->execute([$id]);
    if ($stmtCheck->fetch()) {
        $stmt = $pdo->prepare("UPDATE pegawai SET nip_nrp=?, nama=?, kategori=?, pangkat_golongan=?, jabatan=?, unit_bagian=?, email=?, no_hp=?, role=?, atasan_langsung_id=? WHERE id=?");
        $stmt->execute([$nip, $nama, $kategori, $pangkat, $jabatan, $unit, $email, $noHp, $role, $atasanId, $id]);
    } else {
        $stmt = $pdo->prepare("INSERT INTO pegawai (id, nip_nrp, nama, kategori, pangkat_golongan, jabatan, unit_bagian, email, no_hp, role, atasan_langsung_id, password) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'password123')");
        $stmt->execute([$id, $nip, $nama, $kategori, $pangkat, $jabatan, $unit, $email, $noHp, $role, $atasanId]);
    }
    header("Location: pegawai_crud.php?msg=sukses");
    exit;
}

// Hapus Pegawai
if (isset($_GET['hapus'])) {
    $idHapus = $_GET['hapus'];
    if ($idHapus !== $user['id']) {
        $stmt = $pdo->prepare("DELETE FROM pegawai WHERE id = ?");
        $stmt->execute([$idHapus]);
    }
    header("Location: pegawai_crud.php?msg=terhapus");
    exit;
}

$pegawaiList = $pdo->query("SELECT * FROM pegawai ORDER BY nama ASC")->fetchAll();
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Kelola Pegawai - E-Cuti Dilmilti</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.10.5/font/bootstrap-icons.css">
    <style>
        .sidebar { min-height: 100vh; background: #0f172a; color: #fff; }
        .sidebar .nav-link { color: #cbd5e1; border-radius: 8px; margin-bottom: 4px; }
        .sidebar .nav-link:hover, .sidebar .nav-link.active { background: #334155; color: #fff; }
    </style>
</head>
<body class="bg-light">
<div class="container-fluid">
    <div class="row">
        <!-- Sidebar -->
        <div class="col-md-3 col-lg-2 sidebar p-3 d-none d-md-block">
            <h5 class="text-warning fw-bold mb-4"><i class="bi bi-shield-check me-2"></i>E-CUTI DILMILTI</h5>
            <p class="small text-muted mb-3">Login: <strong><?= htmlspecialchars($user['nama']) ?></strong><br><span class="badge bg-warning text-dark mt-1"><?= $user['role'] ?></span></p>
            <hr class="border-secondary">
            <ul class="nav flex-column">
                <li class="nav-item"><a href="index.php" class="nav-link"><i class="bi bi-speedometer2 me-2"></i>Dashboard</a></li>
                <li class="nav-item"><a href="pengajuan_cuti.php" class="nav-link"><i class="bi bi-file-earmark-plus me-2"></i>Form Pengajuan Cuti</a></li>
                <li class="nav-item"><a href="persetujuan.php" class="nav-link"><i class="bi bi-check2-square me-2"></i>Panel Persetujuan</a></li>
                <li class="nav-item"><a href="monitoring_bawahan.php" class="nav-link"><i class="bi bi-diagram-3 me-2"></i>Monitoring Bawahan</a></li>
                <li class="nav-item"><a href="pegawai_crud.php" class="nav-link active"><i class="bi bi-people me-2"></i>Kelola Pegawai</a></li>
                <li class="nav-item mt-4"><a href="logout.php" class="nav-link text-danger"><i class="bi bi-box-arrow-right me-2"></i>Logout Sistem</a></li>
            </ul>
        </div>

        <!-- Main Content -->
        <div class="col-md-9 col-lg-10 ms-sm-auto px-md-4 py-4">
            <div class="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h3 class="fw-bold mb-1">Daftar Pegawai & Manajemen Role</h3>
                    <p class="text-muted small mb-0">Kelola akun Kadilmilti, Kadilmiltor, HR, Atasan Langsung, dan Staf</p>
                </div>
                <button class="btn btn-primary fw-bold" data-bs-toggle="modal" data-bs-target="#modalPegawai">
                    <i class="bi bi-plus-circle me-1"></i>Tambah Pegawai Baru
                </button>
            </div>

            <?php if (isset($_GET['msg'])): ?>
            <div class="alert alert-success alert-dismissible fade show py-2" role="alert">
                <i class="bi bi-check-circle me-2"></i>Data pegawai berhasil diperbarui dalam database MySQL!
                <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
            </div>
            <?php endif; ?>

            <div class="card border-0 shadow-sm rounded-4">
                <div class="card-header bg-white fw-bold py-3">
                    Total Personel Terdaftar: <?= count($pegawaiList) ?> Pegawai
                </div>
                <div class="card-body p-0">
                    <table class="table table-hover align-middle mb-0">
                        <thead class="table-light">
                            <tr>
                                <th>NIP / NRP</th>
                                <th>Nama Lengkap</th>
                                <th>Jabatan & Unit Bagian</th>
                                <th>Kategori</th>
                                <th>Role Sistem</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach($pegawaiList as $row): ?>
                            <tr>
                                <td><code class="fw-bold"><?= $row['nip_nrp'] ?></code></td>
                                <td class="fw-bold"><?= htmlspecialchars($row['nama']) ?></td>
                                <td>
                                    <div><?= htmlspecialchars($row['jabatan']) ?></div>
                                    <small class="text-muted"><?= htmlspecialchars($row['unit_bagian']) ?></small>
                                </td>
                                <td><span class="badge bg-secondary"><?= $row['kategori'] ?></span></td>
                                <td>
                                    <?php
                                        $badge = 'bg-secondary';
                                        if (strpos($row['role'], 'KADILMIL') !== false) $badge = 'bg-warning text-dark';
                                        elseif (strpos($row['role'], 'HR') !== false) $badge = 'bg-success';
                                        elseif ($row['role'] === 'ATASAN_LANGSUNG') $badge = 'bg-info text-dark';
                                    ?>
                                    <span class="badge <?= $badge ?>"><?= $row['role'] ?></span>
                                </td>
                                <td>
                                    <?php if ($row['id'] !== $user['id']): ?>
                                    <a href="pegawai_crud.php?hapus=<?= $row['id'] ?>" class="btn btn-sm btn-outline-danger" onclick="return confirm('Hapus pegawai ini?')">
                                        <i class="bi bi-trash"></i>
                                    </a>
                                    <?php endif; ?>
                                </td>
                            </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>
</div>

<!-- Modal Tambah Pegawai -->
<div class="modal fade" id="modalPegawai" tabindex="-1">
    <div class="modal-dialog modal-lg">
        <div class="modal-content rounded-4">
            <form method="POST">
                <div class="modal-header">
                    <h5 class="modal-title fw-bold">Tambah / Edit Data Pegawai</h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                </div>
                <div class="modal-body row g-3">
                    <input type="hidden" name="id" value="">
                    <input type="hidden" name="simpan_pegawai" value="1">
                    <div class="col-md-6">
                        <label class="form-label fw-bold">NIP / NRP</label>
                        <input type="text" name="nip_nrp" class="form-control" required>
                    </div>
                    <div class="col-md-6">
                        <label class="form-label fw-bold">Nama Lengkap & Gelar</label>
                        <input type="text" name="nama" class="form-control" required>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label fw-bold">Kategori</label>
                        <select name="kategori" class="form-select">
                            <option value="TNI">TNI</option>
                            <option value="PNS">PNS</option>
                            <option value="PPNPN">PPNPN</option>
                        </select>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label fw-bold">Pangkat / Golongan</label>
                        <input type="text" name="pangkat_golongan" class="form-control" placeholder="Contoh: Letkol Chk / III/d" required>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label fw-bold">Role Sistem</label>
                        <select name="role" class="form-select">
                            <option value="PEGAWAI">PEGAWAI (Staf)</option>
                            <option value="ATASAN_LANGSUNG">ATASAN_LANGSUNG</option>
                            <option value="HR">HR DILMILTI</option>
                            <option value="KADILMILTI">KADILMILTI</option>
                            <option value="KADILMILTOR">KADILMILTOR (Kepala Dilmiltor)</option>
                            <option value="HR_DILMILTOR">HR DILMILTOR</option>
                            <option value="ADMIN">ADMIN</option>
                        </select>
                    </div>
                    <div class="col-md-6">
                        <label class="form-label fw-bold">Jabatan</label>
                        <input type="text" name="jabatan" class="form-control" required>
                    </div>
                    <div class="col-md-6">
                        <label class="form-label fw-bold">Unit / Bagian</label>
                        <input type="text" name="unit_bagian" class="form-control" required>
                    </div>
                    <div class="col-md-6">
                        <label class="form-label fw-bold">Email</label>
                        <input type="email" name="email" class="form-control">
                    </div>
                    <div class="col-md-6">
                        <label class="form-label fw-bold">No. HP / WhatsApp</label>
                        <input type="text" name="no_hp" class="form-control">
                    </div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Batal</button>
                    <button type="submit" class="btn btn-primary fw-bold">Simpan Data</button>
                </div>
            </form>
        </div>
    </div>
</div>
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>
</body>
</html>`
  },
  {
    filename: 'cetak.php',
    description: 'Cetak Surat Izin Cuti Resmi (Siap Print / PDF)',
    code: `<?php
require_once 'config.php';
checkLogin();

$id = $_GET['id'] ?? '';
$stmt = $pdo->prepare("SELECT p.*, g.nama, g.nip_nrp, g.pangkat_golongan, g.jabatan, g.unit_bagian FROM permohonan_cuti p JOIN pegawai g ON p.pegawai_id = g.id WHERE p.id = ?");
$stmt->execute([$id]);
$cuti = $stmt->fetch();

if (!$cuti) {
    die("Data surat cuti tidak ditemukan.");
}
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Cetak Surat Izin Cuti - <?= $cuti['nomor_surat'] ?></title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <style>
        @media print {
            .no-print { display: none !important; }
            body { font-family: 'Times New Roman', Times, serif; }
        }
        .surat-container { max-width: 800px; margin: auto; padding: 40px; background: #fff; }
        .kop-header { border-bottom: 3px double #000; padding-bottom: 15px; margin-bottom: 25px; }
    </style>
</head>
<body class="bg-light py-4">
<div class="surat-container border shadow-sm">
    <div class="no-print mb-4 text-end">
        <button onclick="window.print()" class="btn btn-primary fw-bold"><i class="bi bi-printer me-2"></i>Cetak / Simpan PDF</button>
        <a href="index.php" class="btn btn-secondary">Kembali</a>
    </div>

    <!-- KOP SURAT RESMI -->
    <div class="kop-header text-center">
        <h5 class="fw-bold mb-0">MAHKAMAH AGUNG REPUBLIK INDONESIA</h5>
        <h4 class="fw-bold mb-0">PENGADILAN MILITER TINGGI V MAKASSAR</h4>
        <p class="small mb-0">Jl. Andi Pangerang Pettarani, Makassar, Sulawesi Selatan</p>
    </div>

    <div class="text-center mb-4">
        <h6 class="fw-bold mb-0">MAHKAMAH AGUNG REPUBLIK INDONESIA</h6>
        <h6 class="fw-bold mb-0">DIREKTORAT JENDERAL BADAN PERADILAN MILITER DAN PERADILAN TATA USAHA NEGARA</h6>
        <h5 class="fw-bold mb-1">PENGADILAN MILITER TINGGI V MAKASSAR</h5>
        <p class="small text-muted mb-2">Jl. Laksda Muda Adisucipto Km. 8, Daya, Makassar | Website: www.dilmilti5-makassar.go.id</p>
        <hr class="border-2 border-dark opacity-100 my-2">
        <h6 class="fw-bold text-decoration-underline mb-0">FORMULIR PERMINTAAN DAN PEMBERIAN CUTI</h6>
        <p class="small mb-0">NOMOR : <?= $cuti['nomor_surat'] ?></p>
    </div>

    <!-- I. DATA PEGAWAI -->
    <div class="mb-3">
        <div class="bg-light border border-dark px-2 py-1 fw-bold small">I. DATA PEGAWAI</div>
        <table class="table table-bordered border-dark table-sm mb-0 small">
            <tr>
                <td width="15%" class="bg-light">Nama</td>
                <td width="35%" class="fw-bold"><?= htmlspecialchars($cuti['nama']) ?></td>
                <td width="15%" class="bg-light">NIP / NRP</td>
                <td width="35%" class="font-monospace"><?= $cuti['nip_nrp'] ?></td>
            </tr>
            <tr>
                <td class="bg-light">Jabatan</td>
                <td><?= $cuti['jabatan'] ?></td>
                <td class="bg-light">Pangkat / Gol.</td>
                <td><?= $cuti['pangkat_golongan'] ?></td>
            </tr>
            <tr>
                <td class="bg-light">Unit Kerja</td>
                <td><?= $cuti['unit_bagian'] ?></td>
                <td class="bg-light">Masa Kerja</td>
                <td><?= $cuti['kuota_tahun_ini'] ?> Tahun / Sesuai Data Kepegawaian</td>
            </tr>
        </table>
    </div>

    <!-- II. JENIS CUTI YANG DIAMBIL -->
    <div class="mb-3">
        <div class="bg-light border border-dark px-2 py-1 fw-bold small">II. JENIS CUTI YANG DIAMBIL **</div>
        <table class="table table-bordered border-dark table-sm mb-0 small text-center">
            <tr>
                <td width="40%" class="text-start">1. Cuti Tahunan</td>
                <td width="10%" class="fw-bold"><?= $cuti['jenis_cuti'] == 'TAHUNAN' ? '✓' : '' ?></td>
                <td width="40%" class="text-start">4. Cuti Besar</td>
                <td width="10%" class="fw-bold"><?= $cuti['jenis_cuti'] == 'BESAR' ? '✓' : '' ?></td>
            </tr>
            <tr>
                <td class="text-start">2. Cuti Sakit</td>
                <td class="fw-bold"><?= $cuti['jenis_cuti'] == 'SAKIT' ? '✓' : '' ?></td>
                <td class="text-start">5. Cuti Melahirkan</td>
                <td class="fw-bold"><?= $cuti['jenis_cuti'] == 'MELAHIRKAN' ? '✓' : '' ?></td>
            </tr>
            <tr>
                <td class="text-start">3. Cuti Karena Alasan Penting</td>
                <td class="fw-bold"><?= $cuti['jenis_cuti'] == 'ALASAN_PENTING' ? '✓' : '' ?></td>
                <td class="text-start">6. Cuti Diluar Tanggungan Negara</td>
                <td class="fw-bold"><?= $cuti['jenis_cuti'] == 'DILUAR_TANGGUNGAN' ? '✓' : '' ?></td>
            </tr>
        </table>
    </div>

    <!-- III. ALASAN CUTI -->
    <div class="mb-3">
        <div class="bg-light border border-dark px-2 py-1 fw-bold small">III. ALASAN CUTI</div>
        <div class="border border-dark p-2 small font-monospace"><?= htmlspecialchars($cuti['alasan_cuti']) ?></div>
    </div>

    <!-- IV. LAMA CUTI -->
    <div class="mb-3">
        <div class="bg-light border border-dark px-2 py-1 fw-bold small">IV. LAMA CUTI</div>
        <table class="table table-bordered border-dark table-sm mb-0 small">
            <tr>
                <td width="15%" class="bg-light">Selama</td>
                <td width="25%" class="fw-bold"><?= $cuti['jumlah_hari'] ?> (<?= $cuti['jumlah_hari'] ?>) Hari Kerja</td>
                <td width="20%" class="bg-light">Mulai Tanggal</td>
                <td width="40%" class="fw-bold"><?= date('d F Y', strtotime($cuti['tanggal_mulai'])) ?> s.d. <?= date('d F Y', strtotime($cuti['tanggal_selesai'])) ?></td>
            </tr>
        </table>
    </div>

    <!-- V. CATATAN CUTI -->
    <div class="mb-3">
        <div class="bg-light border border-dark px-2 py-1 fw-bold small">V. CATATAN CUTI ***</div>
        <div class="border border-dark p-2 small">
            <div class="row">
                <div class="col-4 border-end">
                    <p class="fw-bold mb-1">1. Cuti Tahunan:</p>
                    <table class="table table-bordered table-sm mb-0 text-center" style="font-size:11px;">
                        <tr class="bg-light"><th width="35%">Tahun</th><th width="35%">Sisa</th><th>Ket</th></tr>
                        <tr><td>N-2</td><td><?= $cuti['kuota_tahun_lalu'] ?></td><td>-</td></tr>
                        <tr><td>N-1</td><td><?= $cuti['kuota_tahun_lalu'] ?></td><td>-</td></tr>
                        <tr><td>N</td><td><?= $cuti['kuota_tahun_ini'] - $cuti['kuota_terpakai'] ?></td><td><?= $cuti['kuota_tahun_ini'] ?></td></tr>
                    </table>
                </div>
                <div class="col-4 text-center border-end d-flex flex-column justify-content-between">
                    <p class="fw-bold mb-1">PARAF PETUGAS CUTI</p>
                    <div class="border border-success rounded p-1 mx-auto my-1 bg-white text-success" style="font-size:9px; max-width:140px;">
                        <div>BSrE QR TTE</div>
                        <div class="fw-bold">VERIFIKASI HR</div>
                    </div>
                    <div>
                        <p class="fw-bold underline mb-0">Afni Syafaatun, S.A.P., M.A.P.</p>
                        <p class="text-muted mb-0" style="font-size:10px;">NIP. 199609182020122005</p>
                    </div>
                </div>
                <div class="col-4" style="font-size:11px;">
                    <p class="mb-1">2. Cuti Besar</p>
                    <p class="mb-1">3. Cuti Sakit</p>
                    <p class="mb-1">4. Cuti Melahirkan</p>
                    <p class="mb-1">5. Cuti Karena Alasan Penting</p>
                    <p class="mb-0">6. Cuti Diluar Tanggungan Negara</p>
                </div>
            </div>
        </div>
    </div>

    <!-- VI. ALAMAT SELAMA MENJALANKAN CUTI -->
    <div class="mb-3">
        <div class="bg-light border border-dark px-2 py-1 fw-bold small d-flex justify-content-between">
            <span>VI. ALAMAT SELAMA MENJALANKAN CUTI</span>
            <span>TELP. <?= htmlspecialchars($cuti['no_hp_selama_cuti']) ?></span>
        </div>
        <div class="border border-dark p-2 small row m-0">
            <div class="col-6 border-end">
                <p class="mb-0 fw-bold"><?= htmlspecialchars($cuti['alamat_selama_cuti']) ?></p>
            </div>
            <div class="col-6 text-center d-flex flex-column justify-content-between">
                <p class="mb-3">Hormat Saya,</p>
                <div>
                    <p class="fw-bold text-decoration-underline mb-0"><?= htmlspecialchars($cuti['nama']) ?></p>
                    <p class="text-muted mb-0" style="font-size:11px;">NIP/NRP <?= $cuti['nip_nrp'] ?></p>
                </div>
            </div>
        </div>
    </div>

    <!-- VII. PERTIMBANGAN ATASAN LANGSUNG -->
    <div class="mb-3">
        <div class="bg-light border border-dark px-2 py-1 fw-bold small">VII. PERTIMBANGAN ATASAN LANGSUNG **</div>
        <div class="border border-dark p-2 small">
            <!-- 4 Column Decision Table -->
            <table class="table table-bordered border-dark table-sm text-center fw-bold mb-2" style="font-size:11px;">
                <tr class="bg-light">
                    <td width="25%">DISETUJUI</td>
                    <td width="25%">PERUBAHAN</td>
                    <td width="25%">DITANGGUHKAN</td>
                    <td width="25%">TIDAK DISETUJUI</td>
                </tr>
                <tr>
                    <td class="py-2 fs-6 text-success"><?= $cuti['status'] != 'TOLAK' ? '✓' : '' ?></td>
                    <td class="py-2 fs-6"></td>
                    <td class="py-2 fs-6"></td>
                    <td class="py-2 fs-6 text-danger"><?= $cuti['status'] == 'TOLAK' ? '✓' : '' ?></td>
                </tr>
            </table>
            <div class="row items-center">
                <div class="col-6">
                    <p class="fw-bold mb-1 underline">Catatan Atasan Langsung:</p>
                    <p class="fst-italic mb-0 text-dark">"Disetujui. Tetap menjaga kelancaran tugas dinas serta berkoordinasi sebelum masa cuti selesai."</p>
                </div>
                <div class="col-6 text-end">
                    <p class="fw-bold mb-1">ATASAN LANGSUNG,</p>
                    <div class="border border-success rounded p-1.5 my-1 d-inline-block bg-white text-start" style="font-size:10px;">
                        <div class="fw-bold text-success">BSrE - BSSN TTE QR</div>
                        <div>Tanda Tangan Elektronik Atasan Langsung</div>
                    </div>
                    <p class="fw-bold text-decoration-underline mb-0">Atasan Langsung Pejabat</p>
                    <p class="text-muted mb-0" style="font-size:11px;">NIP / NRP Sesuai Hirarki</p>
                </div>
            </div>
        </div>
    </div>

    <!-- VIII. KEPUTUSAN PEJABAT YANG BERWENANG -->
    <div class="mb-3">
        <div class="bg-light border border-dark px-2 py-1 fw-bold small">VIII. KEPUTUSAN PEJABAT YANG BERWENANG MEMBERIKAN CUTI **</div>
        <div class="border border-dark p-2 small">
            <!-- 4 Column Decision Table -->
            <table class="table table-bordered border-dark table-sm text-center fw-bold mb-2" style="font-size:11px;">
                <tr class="bg-light">
                    <td width="25%">DISETUJUI</td>
                    <td width="25%">PERUBAHAN</td>
                    <td width="25%">DITANGGUHKAN</td>
                    <td width="25%">TIDAK DISETUJUI</td>
                </tr>
                <tr>
                    <td class="py-2 fs-6 text-success"><?= $cuti['status'] == 'DISETUJUI' ? '✓' : '' ?></td>
                    <td class="py-2 fs-6"></td>
                    <td class="py-2 fs-6"></td>
                    <td class="py-2 fs-6 text-danger"><?= $cuti['status'] == 'TOLAK' ? '✓' : '' ?></td>
                </tr>
            </table>
            <div class="row">
                <div class="col-6">
                    <p class="fw-bold mb-1 underline">Catatan Kadilmilti:</p>
                    <p class="fst-italic mb-2 text-dark">"Disetujui untuk dilaksanakan sebagaimana mestinya dengan penuh tanggung jawab."</p>
                    <div class="text-muted" style="font-size:9px;">
                        <p class="mb-0">* Coret yang tidak perlu</p>
                        <p class="mb-0">** Pilih salah satu dengan memberi tanda centang (√)</p>
                        <p class="mb-0">*** diisi oleh pejabat kepegawaian sebelum PNS mengajukan cuti</p>
                    </div>
                </div>
                <div class="col-6 text-end">
                    <p class="fw-bold mb-1">KEPALA PENGADILAN MILITER TINGGI V MAKASSAR,</p>
                    <div class="border border-primary rounded p-1.5 my-1 d-inline-block bg-white text-start" style="font-size:10px;">
                        <div class="fw-bold text-primary">BSrE - BSSN TTE QR</div>
                        <div>Tanda Tangan Elektronik Kadilmilti</div>
                        <div class="text-muted" style="font-size:9px;">Dilmilti V Makassar - MA RI</div>
                    </div>
                    <p class="fw-bold text-decoration-underline mb-0">Sultan, S.H.</p>
                    <p class="text-muted mb-0" style="font-size:11px;">NRP. 11980017760771</p>
                </div>
            </div>
        </div>
    </div>
</div>
</body>
</html>`
  }
];

