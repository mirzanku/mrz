import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Database, 
  Server, 
  CheckCircle2, 
  XCircle, 
  RefreshCw, 
  Code2, 
  Copy, 
  Check, 
  Send, 
  Globe, 
  ShieldCheck, 
  Cpu, 
  UploadCloud, 
  DownloadCloud, 
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Info
} from 'lucide-react';

export const DirectDbApiConnector: React.FC = () => {
  const { 
    dbStatus, 
    isDbSyncing, 
    dbSyncConfig, 
    updateDbSyncConfig, 
    testDatabaseConnection, 
    pullFromMySQLDatabase, 
    pushToMySQLDatabase, 
    initMySQLDatabase,
    clearCacheAndUseLocalhost,
    pegawaiList,
    permohonanList
  } = useApp();

  const [dbConfig, setDbConfig] = useState({
    host: dbSyncConfig.host || '192.168.100.167',
    port: String(dbSyncConfig.port || '3306'),
    user: dbSyncConfig.user || 'root',
    password: dbSyncConfig.password || '',
    database: dbSyncConfig.database || 'db_cuti_dilmilti',
    apiUrl: dbSyncConfig.apiUrl || 'http://192.168.100.167/cuti-dilmilti/api.php'
  });

  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [copiedTab, setCopiedTab] = useState<string | null>(null);
  const [activeCodeTab, setActiveCodeTab] = useState<'php' | 'node' | 'react'>('php');

  const handleConfigChange = (key: string, val: any) => {
    const updated = { ...dbConfig, [key]: val };
    setDbConfig(updated);
    updateDbSyncConfig({
      [key]: key === 'port' ? Number(val) : val
    });
  };

  const handleCopy = (text: string, tabKey: string) => {
    navigator.clipboard.writeText(text);
    setCopiedTab(tabKey);
    setTimeout(() => setCopiedTab(null), 2000);
  };

  const handleTestConnection = async () => {
    setSyncFeedback({ type: 'info', message: 'Menguji koneksi ke database phpMyAdmin...' });
    const res = await testDatabaseConnection();
    if (res.isConnected) {
      setSyncFeedback({ type: 'success', message: 'Koneksi ke database phpMyAdmin (' + (res.database || dbConfig.database) + ') Berhasil!' });
    } else {
      setSyncFeedback({ type: 'error', message: res.message || 'Gagal terhubung ke database MySQL.' });
    }
  };

  const handleInitTables = async () => {
    setSyncFeedback({ type: 'info', message: 'Sedang membuat & menginisialisasi tabel-tabel di MySQL...' });
    const res = await initMySQLDatabase();
    if (res.success) {
      setSyncFeedback({ type: 'success', message: res.message });
    } else {
      setSyncFeedback({ type: 'error', message: res.message });
    }
  };

  const handlePushData = async () => {
    setSyncFeedback({ type: 'info', message: 'Sedang mengirim seluruh data aplikasi ke MySQL phpMyAdmin...' });
    const res = await pushToMySQLDatabase();
    if (res.success) {
      setSyncFeedback({ type: 'success', message: res.message });
    } else {
      setSyncFeedback({ type: 'error', message: res.message });
    }
  };

  const handlePullData = async () => {
    setSyncFeedback({ type: 'info', message: 'Sedang mengambil data terbaru dari database phpMyAdmin...' });
    const res = await pullFromMySQLDatabase();
    if (res.success) {
      setSyncFeedback({ type: 'success', message: res.message });
    } else {
      setSyncFeedback({ type: 'error', message: res.message });
    }
  };

  const handleClearCacheAndLocalhost = async () => {
    if (!window.confirm('Bersihkan seluruh cache data lokal dan muat murni dari database MySQL localhost?')) {
      return;
    }
    setSyncFeedback({ type: 'info', message: 'Membersihkan cache dan menghubungkan ke MySQL localhost...' });
    const res = await clearCacheAndUseLocalhost();
    if (res.success) {
      setSyncFeedback({ type: 'success', message: res.message });
    } else {
      setSyncFeedback({ type: 'error', message: res.message });
    }
  };

  const toggleAutoSync = () => {
    const newVal = !dbSyncConfig.autoSync;
    updateDbSyncConfig({ autoSync: newVal });
    setSyncFeedback({
      type: 'info',
      message: newVal 
        ? 'Auto-Sync Aktif: Setiap penambahan pegawai / permohonan baru akan otomatis dikirim ke MySQL phpMyAdmin.' 
        : 'Auto-Sync Dinonaktifkan.'
    });
  };

  const phpConfigSnippet = `<?php
// config.php - Koneksi Direct PDO MySQL phpMyAdmin Localhost
$host   = '${dbConfig.host}';
$db     = '${dbConfig.database}';
$user   = '${dbConfig.user}';
$pass   = '${dbConfig.password}';
$port   = ${dbConfig.port};

try {
    $pdo = new PDO("mysql:host=$host;port=$port;dbname=$db;charset=utf8mb4", $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
    echo "Koneksi Database $db pada $host Berhasil!";
} catch (PDOException $e) {
    die("Koneksi Gagal: " . $e->getMessage());
}
?>`;

  const nodeExpressSnippet = `// server.js - Node.js Express Direct Connection mysql2
import express from 'express';
import mysql from 'mysql2/promise';

const app = express();
app.use(express.json());

const dbPool = mysql.createPool({
  host: '${dbConfig.host}',
  port: ${dbConfig.port},
  user: '${dbConfig.user}',
  password: '${dbConfig.password}',
  database: '${dbConfig.database}',
  waitForConnections: true,
  connectionLimit: 10
});

app.get('/api/pegawai', async (req, res) => {
  try {
    const [rows] = await dbPool.query('SELECT * FROM pegawai ORDER BY id ASC');
    res.json({ status: 'success', data: rows });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.listen(3000, () => console.log('Server API MySQL running on port 3000'));`;

  const reactFetchSnippet = `// Connection Helper React Frontend ke REST API phpMyAdmin
const fetchPegawaiFromPhpMyAdmin = async () => {
  try {
    const response = await fetch('${dbConfig.apiUrl}?action=get_pegawai');
    const result = await response.json();
    if (result.status === 'success') {
      console.log('Data Pegawai MySQL:', result.data);
      return result.data;
    }
  } catch (error) {
    console.error('Koneksi API phpMyAdmin Gagal:', error);
  }
};`;

  return (
    <div className="space-y-6">
      
      {/* Top Banner Header */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] p-6 rounded-2xl text-white shadow-xl border border-[#023e8a]/50">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs uppercase tracking-wider">
              <Database className="w-4 h-4" />
              Direct Database & REST API Connector phpMyAdmin
            </div>
            <h2 className="text-xl font-black text-slate-100 mt-1">
              Koneksi Langsung Database phpMyAdmin & API Localhost
            </h2>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl">
              Hubungkan aplikasi langsung dengan database MySQL pada phpMyAdmin di <code className="font-mono bg-emerald-900/60 text-emerald-300 px-1.5 py-0.5 rounded font-bold">{dbConfig.apiUrl}</code>. Sinkronisasi data real-time dua arah tanpa kehilangan data.
            </p>
          </div>

          <div className="flex items-center gap-3 bg-[#012f6c] border border-[#023e8a] p-3 rounded-xl shrink-0">
            <div className={`w-3 h-3 rounded-full ${dbStatus.isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
            <div>
              <span className="text-xs font-bold text-slate-200 block">
                {dbStatus.isConnected ? 'MySQL Terhubung' : 'Mode Lokal (Dev)'}
              </span>
              <span className="text-[10px] text-slate-300">
                {dbStatus.isConnected ? (dbStatus.database || dbConfig.database) : 'Penyimpanan Lokal Aktif'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Auto-Sync Banner & Quick Actions */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Sinkronisasi Real-Time Dua Arah (Auto-Sync)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Saat Auto-Sync aktif, setiap permohonan cuti baru atau perubahan pegawai akan otomatis ditulis ke MySQL phpMyAdmin.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleAutoSync}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition shrink-0 ${
              dbSyncConfig.autoSync
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
            }`}
          >
            {dbSyncConfig.autoSync ? (
              <>
                <ToggleRight className="w-5 h-5 text-emerald-200" />
                <span>Auto-Sync Aktif</span>
              </>
            ) : (
              <>
                <ToggleLeft className="w-5 h-5 text-slate-400" />
                <span>Auto-Sync Nonaktif</span>
              </>
            )}
          </button>
        </div>

        {/* Sync Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <button
            onClick={handleTestConnection}
            disabled={isDbSyncing}
            className="bg-[#023e8a] hover:bg-[#012f6c] text-white text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-2 shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 text-emerald-300 ${isDbSyncing ? 'animate-spin' : ''}`} />
            <span>1. Uji Koneksi</span>
          </button>

          <button
            onClick={handleInitTables}
            disabled={isDbSyncing}
            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-2 shadow-xs disabled:opacity-50"
          >
            <Database className="w-4 h-4 text-indigo-200" />
            <span>2. Buat Tabel MySQL</span>
          </button>

          <button
            onClick={handlePushData}
            disabled={isDbSyncing}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-2 shadow-xs disabled:opacity-50"
          >
            <UploadCloud className="w-4 h-4 text-emerald-200" />
            <span>3. Kirim ke DB ({pegawaiList.length} Personel)</span>
          </button>

          <button
            onClick={handlePullData}
            disabled={isDbSyncing}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-2 shadow-xs disabled:opacity-50"
          >
            <DownloadCloud className="w-4 h-4" />
            <span>4. Tarik dari DB</span>
          </button>
        </div>

        <div className="pt-1">
          <button
            onClick={handleClearCacheAndLocalhost}
            disabled={isDbSyncing}
            className="w-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold py-3 px-4 rounded-xl transition flex items-center justify-center gap-2 shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isDbSyncing ? 'animate-spin' : ''}`} />
            <span>Hapus Cache & Muat Murni dari Database Localhost MySQL</span>
          </button>
        </div>

        {/* Dynamic Sync Feedback Banner */}
        {syncFeedback && (
          <div className={`p-3 rounded-xl text-xs font-medium border flex items-start gap-2 ${
            syncFeedback.type === 'success' 
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900' 
              : syncFeedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-[#023e8a]/10 border-[#023e8a]/30 text-[#023e8a]'
          }`}>
            {syncFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : syncFeedback.type === 'error' ? (
              <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-[#023e8a] shrink-0 mt-0.5" />
            )}
            <div>{syncFeedback.message}</div>
          </div>
        )}
      </div>

      {/* Explanation Box for Localhost phpMyAdmin Sync */}
      <div className="bg-amber-500/10 border-2 border-amber-500/30 p-5 rounded-2xl text-amber-900 space-y-3">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-amber-500/20 text-amber-700 rounded-xl shrink-0 font-bold">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-extrabold text-sm text-slate-900">
              Panduan Menghubungkan ke phpMyAdmin pada Localhost (http://localhost/cuti-dilmilti/)
            </h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              Aplikasi telah dikonfigurasi untuk langsung mencari dan terhubung ke MySQL phpMyAdmin di <code>localhost</code> atau IP LAN (<code>192.168.100.167</code>) saat aplikasi pertama kali dibuka.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs">
          <div className="bg-white/90 p-3.5 rounded-xl border border-amber-200 space-y-2">
            <span className="font-bold text-emerald-700 flex items-center gap-1.5 text-xs">
              <CheckCircle2 className="w-4 h-4" /> Langkah 1: Pastikan file api.php & config.php ada di XAMPP
            </span>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              Salin file <code>api.php</code> dan <code>config.php</code> dari Tab <strong>"3. Paket PHP Native"</strong> ke dalam folder server Anda: <code className="bg-amber-100 font-mono px-1 py-0.5 rounded text-amber-900">C:\xampp\htdocs\cuti-dilmilti\</code>
            </p>
          </div>

          <div className="bg-white/90 p-3.5 rounded-xl border border-amber-200 space-y-2">
            <span className="font-bold text-indigo-700 flex items-center gap-1.5 text-xs">
              <Globe className="w-4 h-4" /> Langkah 2: Klik Tombol "2. Buat Tabel MySQL" & "3. Kirim ke DB"
            </span>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              Setelah file ada di folder htdocs, klik <strong>"2. Buat Tabel MySQL"</strong> di panel atas. Sistem akan membuat database <code>db_cuti_dilmilti</code> dan semua tabelnya secara otomatis!
            </p>
          </div>
        </div>
      </div>

      {/* Configuration & Test Panel Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Connection Form (Left Column) */}
        <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Server className="w-5 h-5 text-indigo-600" />
              <div>
                <h3 className="font-bold text-sm text-slate-900">Parameter Koneksi MySQL</h3>
                <p className="text-[11px] text-slate-500">Konfigurasi XAMPP phpMyAdmin Localhost</p>
              </div>
            </div>
          </div>

          {/* Quick Preset Buttons */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-600 block">Pilih Preset Endpoint Cepat:</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  handleConfigChange('host', 'localhost');
                  handleConfigChange('apiUrl', 'http://localhost/cuti-dilmilti/api.php');
                }}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold text-left border transition ${
                  dbConfig.host === 'localhost' ? 'bg-indigo-50 border-indigo-300 text-indigo-700' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                🏠 Localhost (XAMPP)
              </button>
              <button
                type="button"
                onClick={() => {
                  handleConfigChange('host', '127.0.0.1');
                  handleConfigChange('apiUrl', 'http://127.0.0.1/cuti-dilmilti/api.php');
                }}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold text-left border transition ${
                  dbConfig.host === '127.0.0.1' ? 'bg-indigo-50 border-indigo-300 text-indigo-700' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                ⚡ 127.0.0.1 (Loopback)
              </button>
              <button
                type="button"
                onClick={() => {
                  handleConfigChange('host', '192.168.100.167');
                  handleConfigChange('apiUrl', 'http://192.168.100.167/cuti-dilmilti/api.php');
                }}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold text-left border transition ${
                  dbConfig.host === '192.168.100.167' ? 'bg-indigo-50 border-indigo-300 text-indigo-700' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                🌐 IP LAN (192.168.100.167)
              </button>
              <button
                type="button"
                onClick={() => {
                  handleConfigChange('host', 'localhost');
                  handleConfigChange('apiUrl', './api.php');
                }}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold text-left border transition ${
                  dbConfig.apiUrl === './api.php' ? 'bg-indigo-50 border-indigo-300 text-indigo-700' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                📁 Relative Path (./api.php)
              </button>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Host Database</label>
              <div className="relative">
                <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={dbConfig.host}
                  onChange={(e) => handleConfigChange('host', e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono focus:bg-white focus:border-indigo-500 outline-none"
                  placeholder="192.168.100.167"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Port MySQL</label>
                <input
                  type="text"
                  value={dbConfig.port}
                  onChange={(e) => handleConfigChange('port', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono focus:bg-white focus:border-indigo-500 outline-none"
                  placeholder="3306"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Database</label>
                <input
                  type="text"
                  value={dbConfig.database}
                  onChange={(e) => handleConfigChange('database', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono focus:bg-white focus:border-indigo-500 outline-none"
                  placeholder="db_cuti_dilmilti"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">User MySQL</label>
                <input
                  type="text"
                  value={dbConfig.user}
                  onChange={(e) => handleConfigChange('user', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono focus:bg-white focus:border-indigo-500 outline-none"
                  placeholder="root"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Password MySQL</label>
                <input
                  type="password"
                  value={dbConfig.password}
                  onChange={(e) => handleConfigChange('password', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono focus:bg-white focus:border-indigo-500 outline-none"
                  placeholder="Password (Default: kosong)"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">URL Endpoint REST API (api.php)</label>
              <input
                type="text"
                value={dbConfig.apiUrl}
                onChange={(e) => handleConfigChange('apiUrl', e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono focus:bg-white focus:border-indigo-500 outline-none text-indigo-700 font-bold"
                placeholder="http://192.168.100.167/cuti-dilmilti/api.php"
              />
            </div>
          </div>
        </div>

        {/* Live Test Results & Status (Right Column) */}
        <div className="lg:col-span-7 space-y-4">
          
          {/* Direct MySQL Connection Status Card */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900">Status Database phpMyAdmin</h3>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 ${
                dbStatus.isConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
              }`}>
                {dbStatus.isConnected ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                {dbStatus.isConnected ? 'TERHUBUNG (ONLINE)' : 'TERPUTUS / PENDING'}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className={`p-3.5 rounded-xl border ${
                dbStatus.isConnected ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900' : 'bg-rose-50/80 border-rose-200 text-rose-900'
              }`}>
                <p className="font-bold">{dbStatus.message}</p>
                {dbStatus.endpoint && <p className="mt-1 font-mono text-[11px] text-slate-600">Endpoint: {dbStatus.endpoint}</p>}
                {dbStatus.mysqlVersion && <p className="mt-0.5 text-[11px] text-slate-600">Versi MySQL: {dbStatus.mysqlVersion}</p>}
              </div>

              {dbStatus.tables && dbStatus.tables.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold block">Tabel Database</span>
                    <span className="font-mono font-bold text-slate-900 text-xs">{dbStatus.tables.length} Tabel</span>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold block">Total Personel</span>
                    <span className="font-mono font-bold text-indigo-600 text-xs">{pegawaiList.length} Pegawai</span>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold block">Total Permohonan</span>
                    <span className="font-mono font-bold text-emerald-600 text-xs">{permohonanList.length} Cuti</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* PHP API REST Response Status Card */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-sm text-slate-900">Spesifikasi Endpoint REST API</h3>
              </div>
              <span className="bg-indigo-50 text-indigo-700 text-[10px] font-bold px-2 py-0.5 rounded-md border border-indigo-200">
                JSON REST API
              </span>
            </div>

            <div className="text-xs text-slate-600 space-y-2 leading-relaxed">
              <div className="bg-[#012f6c] text-slate-100 p-3 rounded-xl font-mono text-[11px] space-y-1 border border-[#023e8a]">
                <div><span className="text-emerald-300 font-bold">GET</span> ?action=ping &rarr; Tes koneksi database</div>
                <div><span className="text-amber-300 font-bold">POST</span> ?action=init_tables &rarr; Inisialisasi tabel otomatis</div>
                <div><span className="text-emerald-300 font-bold">GET</span> ?action=get_all &rarr; Ambil seluruh data MySQL</div>
                <div><span className="text-sky-300 font-bold">POST</span> ?action=sync_all &rarr; Kirim seluruh data ke MySQL</div>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Code Snippets & Examples */}
      <div className="bg-[#023e8a] rounded-2xl border border-[#023e8a]/50 shadow-xl overflow-hidden p-5 space-y-4 text-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#012f6c] pb-3">
          <div className="flex items-center gap-2">
            <Code2 className="w-5 h-5 text-amber-400" />
            <h3 className="font-bold text-sm">Kode Snippet Koneksi API & MySQL Localhost</h3>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-1 bg-[#012f6c] p-1 rounded-xl border border-[#023e8a]">
            <button
              onClick={() => setActiveCodeTab('php')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                activeCodeTab === 'php' ? 'bg-[#023e8a] text-white shadow-xs' : 'text-slate-300 hover:text-white'
              }`}
            >
              PHP PDO (config.php)
            </button>
            <button
              onClick={() => setActiveCodeTab('node')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                activeCodeTab === 'node' ? 'bg-[#023e8a] text-white shadow-xs' : 'text-slate-300 hover:text-white'
              }`}
            >
              Node.js Express (mysql2)
            </button>
            <button
              onClick={() => setActiveCodeTab('react')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                activeCodeTab === 'react' ? 'bg-[#023e8a] text-white shadow-xs' : 'text-slate-300 hover:text-white'
              }`}
            >
              React Fetch API
            </button>
          </div>
        </div>

        <div className="relative">
          <button
            onClick={() => {
              const codeToCopy = activeCodeTab === 'php' ? phpConfigSnippet : activeCodeTab === 'node' ? nodeExpressSnippet : reactFetchSnippet;
              handleCopy(codeToCopy, activeCodeTab);
            }}
            className="absolute right-3 top-3 px-3 py-1.5 bg-[#023e8a] hover:bg-[#023575] text-white border border-[#012f6c] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition z-10 cursor-pointer shadow-xs"
          >
            {copiedTab === activeCodeTab ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5 text-amber-300" />}
            <span>{copiedTab === activeCodeTab ? 'Tercopy!' : 'Salin Kode'}</span>
          </button>

          <pre className="bg-[#012f6c] p-4 rounded-xl text-xs font-mono text-slate-100 border border-[#023e8a] overflow-auto max-h-[300px] leading-relaxed">
            <code>
              {activeCodeTab === 'php' && phpConfigSnippet}
              {activeCodeTab === 'node' && nodeExpressSnippet}
              {activeCodeTab === 'react' && reactFetchSnippet}
            </code>
          </pre>
        </div>
      </div>

    </div>
  );
};
