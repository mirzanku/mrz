/**
 * Database Synchronization Service for phpMyAdmin / MySQL Localhost
 * Connects directly to local MySQL via PHP REST API (api.php) or Node.js Backend
 */

import { Pegawai, PermohonanCuti, PlhDelegation, NumberingFormatConfig, InstansiConfig, LogAktivitas } from '../types';

export interface DbSyncConfig {
  apiUrl: string;
  host: string;
  port: string;
  user: string;
  password?: string;
  database: string;
  autoSync: boolean;
}

const DEFAULT_CONFIG: DbSyncConfig = {
  apiUrl: 'https://cuti.dilmilti-makassar.go.id/api.php',
  host: '127.0.0.1',
  port: '3306',
  user: 'root',
  password: '',
  database: 'db_cuti_dilmilti5',
  autoSync: true
};

const STORAGE_KEY = 'dilmilti_db_sync_config_v2';

export function getDbSyncConfig(): DbSyncConfig {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...DEFAULT_CONFIG, ...parsed };
    }
  } catch (e) {
    console.error('Failed reading DB sync config:', e);
  }
  return DEFAULT_CONFIG;
}

export function saveDbSyncConfig(config: Partial<DbSyncConfig>): DbSyncConfig {
  const current = getDbSyncConfig();
  const updated = { ...current, ...config };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed saving DB sync config:', e);
  }
  return updated;
}

/**
 * Get HTTP headers containing the active database configuration
 */
export function getDbHeaders(config: DbSyncConfig): Record<string, string> {
  return {
    'X-Db-Host': config.host || 'localhost',
    'X-Db-Port': String(config.port || '3306'),
    'X-Db-User': config.user || 'root',
    'X-Db-Pass': config.password || '',
    'X-Db-Name': config.database || 'db_cuti_dilmilti'
  };
}

/**
 * Get URL query parameters containing the active database configuration
 */
export function getDbQueryParams(config: DbSyncConfig): string {
  return `&db_host=${encodeURIComponent(config.host)}&db_port=${encodeURIComponent(config.port)}&db_user=${encodeURIComponent(config.user)}&db_pass=${encodeURIComponent(config.password || '')}&db_name=${encodeURIComponent(config.database)}`;
}

export interface DbConnectionStatus {
  isConnected: boolean;
  connected?: boolean;
  message: string;
  mysqlVersion?: string;
  database?: string;
  endpoint?: string;
  tables?: string[];
  totalPegawai?: number;
  totalPermohonan?: number;
  connectionType?: 'DIRECT_PHP' | 'PROXY_PHP' | 'NODEJS_MYSQL' | 'SERVER_STORAGE' | 'OFFLINE';
  errorDetails?: string;
  timestamp?: string;
}

export interface SavePermohonanResult {
  success: boolean;
  message: string;
  backend?: string;
  permohonan?: PermohonanCuti;
  savedAt?: string;
}

export interface FetchPermohonanResult {
  success: boolean;
  permohonan: PermohonanCuti[];
  backend?: string;
  message?: string;
}

async function safeFetchJson(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = 4000
): Promise<{ ok: boolean; status: number; data: any | null; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith('<') || trimmed.toLowerCase().includes('<!doctype')) {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: `Respons server tidak valid (HTTP ${res.status}, bukan JSON).`
      };
    }
    try {
      const data = JSON.parse(trimmed);
      return { ok: res.ok, status: res.status, data };
    } catch {
      return {
        ok: false,
        status: res.status,
        data: null,
        error: `Gagal membaca respons JSON dari server (HTTP ${res.status}).`
      };
    }
  } catch (err: any) {
    const msg = err?.name === 'AbortError'
      ? 'Koneksi ke server melewati batas waktu (timeout).'
      : (err?.message || 'Koneksi ke server gagal.');
    return { ok: false, status: 0, data: null, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

function shouldAttemptPhpUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') || url.startsWith('./') || url === 'api.php') return true;
  if (typeof window === 'undefined') return false;
  try {
    const target = new URL(url, window.location.origin);
    const current = window.location;
    // Always allow same-origin PHP API or official production domain when on that domain
    if (target.origin === current.origin) return true;
    if (current.hostname === 'cuti.dilmilti-makassar.go.id' && target.hostname.endsWith('dilmilti-makassar.go.id')) {
      return true;
    }
    // Avoid blocking mobile devices in preview/cloud against unreachable localhost/LAN IPs
    if (['localhost', '127.0.0.1'].includes(target.hostname) && !['localhost', '127.0.0.1'].includes(current.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Candidate URLs for Auto-Discovery & Auto-Connection to phpMyAdmin
 */
function getCandidateUrls(preferredUrl?: string): string[] {
  const currentConfig = getDbSyncConfig();
  const list: (string | null | undefined)[] = [
    preferredUrl,
    currentConfig.apiUrl
  ];

  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    const pathname = window.location.pathname || '';
    const basePath = pathname.substring(0, pathname.lastIndexOf('/') + 1);

    // Current page origin variants
    list.push(`${origin}${basePath}api.php`);
    list.push(`${origin}/cuti-dilmilti/api.php`);
    list.push(`${origin}/api.php`);
    list.push('./api.php');
    list.push('api.php');
  }

  // Standard XAMPP Localhost & LAN candidates
  list.push(
    'http://192.168.100.167/cuti-dilmilti/api.php',
    'http://192.168.100.167/api.php',
    'http://localhost/cuti-dilmilti/api.php',
    'http://localhost/api.php',
    'http://127.0.0.1/cuti-dilmilti/api.php',
    'http://127.0.0.1/api.php',
    '/cuti-dilmilti/api.php',
    '/api.php'
  );

  return Array.from(new Set(list.filter(Boolean) as string[]));
}

/**
 * Test connectivity to phpMyAdmin / MySQL via all available channels
 */
export async function testDbConnection(customUrl?: string): Promise<DbConnectionStatus> {
  const config = getDbSyncConfig();
  const candidates = getCandidateUrls(customUrl);

  // 1. Try Direct Browser Fetch across candidate URLs (with timeout to stay snappy)
  for (const targetUrl of candidates) {
    const pingUrl = `${targetUrl}?action=ping${getDbQueryParams(config)}`;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);

      const directRes = await fetch(pingUrl, {
        method: 'GET',
        mode: 'cors',
        headers: { 
          'Accept': 'application/json',
          ...getDbHeaders(config)
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const text = await directRes.text();
      if (text.trim().startsWith('<') || text.trim().toLowerCase().includes('<!doctype')) {
        continue; // HTML response (404 or Apache error), skip
      }
      try {
        const data = JSON.parse(text);
        if (data.status === 'success' || data.success) {
          // Auto-save working endpoint
          let host = config.host;
          if (targetUrl.includes('localhost')) host = 'localhost';
          else if (targetUrl.includes('127.0.0.1')) host = '127.0.0.1';
          else if (targetUrl.includes('192.168.100.167')) host = '192.168.100.167';

          saveDbSyncConfig({ apiUrl: targetUrl, host });

          return {
            isConnected: true,
            connected: true,
            message: data.message || `Terhubung langsung ke database phpMyAdmin (${data.db_name || config.database})!`,
            mysqlVersion: data.mysql_version || data.mysqlVersion,
            database: data.db_name || data.config?.database || config.database,
            endpoint: targetUrl,
            tables: data.tables || [],
            totalPegawai: data.stats?.total_pegawai ?? data.stats?.totalPegawai ?? 0,
            totalPermohonan: data.stats?.total_permohonan ?? data.stats?.totalPermohonan ?? 0,
            connectionType: 'DIRECT_PHP',
            timestamp: new Date().toISOString()
          };
        } else if (data.status === 'error' || data.success === false) {
          // The API was reached but MySQL has connection errors! Propagate this!
          return {
            isConnected: false,
            connected: false,
            message: data.message || 'Koneksi PHP berhasil tetapi gagal terhubung ke database MySQL XAMPP.',
            endpoint: targetUrl,
            errorDetails: data.message,
            connectionType: 'PROXY_PHP',
            timestamp: new Date().toISOString()
          };
        }
      } catch {
        // Not JSON
      }
    } catch {
      // Continue to next candidate
    }
  }

  // 2. Try Node.js Proxy Endpoint for each candidate
  for (const targetUrl of candidates.slice(0, 3)) {
    const pingUrl = `${targetUrl}?action=ping${getDbQueryParams(config)}`;
    try {
      const proxyRes = await fetch(`/api/phpmyadmin-proxy?url=${encodeURIComponent(pingUrl)}`, {
        headers: getDbHeaders(config)
      });
      const proxyText = await proxyRes.text();
      try {
        const proxyData = JSON.parse(proxyText);
        if (proxyData.success && proxyData.data) {
          const d = proxyData.data;
          saveDbSyncConfig({ apiUrl: targetUrl });
          return {
            isConnected: true,
            connected: true,
            message: d.message || 'Terhubung via Backend Proxy ke phpMyAdmin!',
            mysqlVersion: d.mysql_version || 'MySQL Active',
            database: d.db_name || config.database,
            endpoint: targetUrl,
            tables: d.tables || [],
            totalPegawai: d.stats?.total_pegawai ?? 0,
            totalPermohonan: d.stats?.total_permohonan ?? 0,
            connectionType: 'PROXY_PHP',
            timestamp: new Date().toISOString()
          };
        } else if (proxyData.success === false) {
          // Check if api.php returned a specific DB connection error via the proxy
          if (proxyData.error) {
            return {
              isConnected: false,
              connected: false,
              message: proxyData.error,
              endpoint: targetUrl,
              errorDetails: proxyData.details || proxyData.solution,
              connectionType: 'PROXY_PHP',
              timestamp: new Date().toISOString()
            };
          }
        }
      } catch {
        // ignore
      }
    } catch {
      // proxy failed
    }
  }

  // 3. Try Node.js Direct MySQL Status Endpoint (localhost / 127.0.0.1)
  try {
    const nodeRes = await fetch('/api/mysql/status?host=localhost');
    const nodeText = await nodeRes.text();
    try {
      const nodeData = JSON.parse(nodeText);
      if (nodeData.success) {
        return {
          isConnected: true,
          connected: true,
          message: nodeData.message || 'Terhubung via Node.js MySQL Driver (localhost)',
          mysqlVersion: nodeData.mysqlVersion,
          database: nodeData.config?.database || config.database,
          endpoint: 'localhost:3306',
          tables: nodeData.tables || [],
          totalPegawai: nodeData.stats?.totalPegawai || 0,
          totalPermohonan: nodeData.stats?.totalPermohonan || 0,
          connectionType: 'NODEJS_MYSQL',
          timestamp: new Date().toISOString()
        };
      }
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }

  // 4. Try Persistent Server Storage Endpoint (/api/storage/status)
  try {
    const storageRes = await safeFetchJson('/api/storage/status', { method: 'GET' }, 3000);
    if (storageRes.ok && storageRes.data?.success) {
      const d = storageRes.data;
      return {
        isConnected: true,
        connected: true,
        message: d.mysqlConnected
          ? 'Terhubung ke MySQL & Penyimpanan Persisten Server (Sinkron HP/PC).'
          : 'Terhubung ke Penyimpanan Persisten Server (Sinkron HP/PC).',
        database: d.mysqlConnected ? config.database : 'Server Persistent Store',
        endpoint: '/api/storage/permohonan',
        totalPermohonan: d.totalPermohonan ?? 0,
        connectionType: 'SERVER_STORAGE',
        timestamp: d.updatedAt || new Date().toISOString()
      };
    }
  } catch {
    // ignore
  }

  const primaryTarget = customUrl || config.apiUrl;
  return {
    isConnected: false,
    connected: false,
    message: 'Tidak dapat terhubung ke server database di ' + primaryTarget,
    endpoint: primaryTarget,
    errorDetails: 'Server API tidak merespon. Pengajuan baru memerlukan koneksi server aktif agar tersinkron antara HP dan PC.',
    connectionType: 'OFFLINE',
    timestamp: new Date().toISOString()
  };
}

/**
 * Initialize Tables in phpMyAdmin / MySQL
 */
export async function initializeDatabaseTables(): Promise<{ success: boolean; message: string; tablesCreated?: string[] }> {
  const config = getDbSyncConfig();
  const candidates = getCandidateUrls(config.apiUrl);

  for (const targetUrl of candidates) {
    const initUrl = `${targetUrl}?action=init_tables${getDbQueryParams(config)}`;
    try {
      const res = await fetch(initUrl, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...getDbHeaders(config)
        },
        body: JSON.stringify({ action: 'init_tables' })
      });
      const text = await res.text();
      try {
        const data = JSON.parse(text);
        if (data.status === 'success' || data.success) {
          saveDbSyncConfig({ apiUrl: targetUrl });
          return {
            success: true,
            message: data.message || 'Tabel database berhasil diinisialisasi di phpMyAdmin!',
            tablesCreated: data.tables || ['pegawai', 'permohonan_cuti', 'approval_history', 'plh_delegations', 'system_config']
          };
        } else if (data.status === 'error' || data.success === false) {
          return {
            success: false,
            message: data.message || 'Gagal inisialisasi tabel di phpMyAdmin'
          };
        }
      } catch {
        // fallback
      }
    } catch {
      // fallback
    }
  }

  // Fallback to Node.js backend if available
  try {
    const nodeRes = await fetch('/api/mysql/init-tables', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host: config.host || 'localhost' })
    });
    const contentType = nodeRes.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error('Backend local mengembalikan HTML. Silakan konfigurasikan koneksi XAMPP / database phpMyAdmin di menu Pengaturan Database.');
    }
    const nodeData = await nodeRes.json();
    if (nodeData.success) {
      return {
        success: true,
        message: nodeData.message,
        tablesCreated: nodeData.tables
      };
    }
  } catch (e: any) {
    return {
      success: false,
      message: 'Gagal inisialisasi tabel: ' + (e.message || 'Koneksi error')
    };
  }

  return {
    success: false,
    message: 'Gagal menghubungi server database phpMyAdmin. Pastikan Apache & MySQL XAMPP aktif dan api.php ada di htdocs/cuti-dilmilti/'
  };
}

/**
 * Fetch all data from MySQL / phpMyAdmin (Pull)
 */
export async function pullDataFromMySQL(): Promise<{
  success: boolean;
  pegawai?: Pegawai[];
  permohonan?: PermohonanCuti[];
  plh?: PlhDelegation[];
  numbering?: NumberingFormatConfig;
  instansi?: InstansiConfig;
  logs?: LogAktivitas[];
  message?: string;
}> {
  const config = getDbSyncConfig();
  const candidates = getCandidateUrls(config.apiUrl);

  for (const targetUrl of candidates) {
    const url = `${targetUrl}?action=get_all${getDbQueryParams(config)}`;
    try {
      const res = await fetch(url, {
        headers: { 
          'Accept': 'application/json',
          ...getDbHeaders(config)
        }
      });
      const text = await res.text();
      if (text.trim().startsWith('<') || text.trim().toLowerCase().includes('<!doctype')) {
        continue;
      }
      const data = JSON.parse(text);

      if (data.status === 'success' && data.data) {
        const d = data.data;
        saveDbSyncConfig({ apiUrl: targetUrl });
        return {
          success: true,
          pegawai: d.pegawai || [],
          permohonan: d.permohonan || [],
          plh: d.plh || [],
          numbering: d.numbering || undefined,
          instansi: d.instansi || undefined,
          logs: d.logs || [],
          message: 'Data berhasil ditarik dari database phpMyAdmin'
        };
      } else if (data.status === 'error' || data.success === false) {
        return {
          success: false,
          message: data.message || 'Gagal menarik data dari database phpMyAdmin'
        };
      }
    } catch {
      // try next candidate
    }
  }

  // Fallback to Node.js backend
  try {
    const res = await fetch('/api/mysql/get-all');
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error('Backend local mengembalikan HTML. Silakan konfigurasikan koneksi XAMPP / database phpMyAdmin di menu Pengaturan Database.');
    }
    const data = await res.json();
    if (data.success && data.data) {
      return {
        success: true,
        pegawai: data.data.pegawai || [],
        permohonan: data.data.permohonan || [],
        plh: data.data.plh || [],
        numbering: data.data.numbering,
        instansi: data.data.instansi,
        logs: data.data.logs || [],
        message: 'Data berhasil ditarik dari database via Node.js MySQL'
      };
    }
  } catch (err: any) {
    return {
      success: false,
      message: 'Gagal menarik data dari MySQL: ' + err.message
    };
  }

  return {
    success: false,
    message: 'Gagal menarik data dari phpMyAdmin'
  };
}

/**
 * Push full application state into MySQL / phpMyAdmin (Push/Sync All)
 */
export async function pushDataToMySQL(payload: {
  pegawai: Pegawai[];
  permohonan: PermohonanCuti[];
  plh: PlhDelegation[];
  numbering: NumberingFormatConfig;
  instansi: InstansiConfig;
  logs: LogAktivitas[];
}): Promise<{ success: boolean; message: string; details?: any }> {
  const config = getDbSyncConfig();
  const candidates = getCandidateUrls(config.apiUrl);

  for (const targetUrl of candidates) {
    const url = `${targetUrl}?action=sync_all${getDbQueryParams(config)}`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...getDbHeaders(config)
        },
        body: JSON.stringify({
          action: 'sync_all',
          data: payload
        })
      });
      const text = await res.text();
      if (text.trim().startsWith('<') || text.trim().toLowerCase().includes('<!doctype')) {
        continue;
      }
      try {
        const data = JSON.parse(text);
        if (data.status === 'success' || data.success) {
          saveDbSyncConfig({ apiUrl: targetUrl });
          return {
            success: true,
            message: data.message || 'Semua data berhasil disimpan & disinkronkan ke database phpMyAdmin!',
            details: data
          };
        } else if (data.status === 'error' || data.success === false) {
          return {
            success: false,
            message: data.message || 'Gagal menyimpan data ke phpMyAdmin.'
          };
        }
      } catch {
        // try next
      }
    } catch {
      // try next
    }
  }

  // Fallback to Node.js backend
  try {
    const nodeRes = await fetch('/api/mysql/sync-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const contentType = nodeRes.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error('Backend local mengembalikan HTML. Silakan konfigurasikan koneksi XAMPP / database phpMyAdmin di menu Pengaturan Database.');
    }
    const nodeData = await nodeRes.json();
    if (nodeData.success) {
      return {
        success: true,
        message: nodeData.message || 'Semua data berhasil disimpan ke MySQL via Node.js backend!',
        details: nodeData
      };
    }
  } catch (err: any) {
    return {
      success: false,
      message: 'Gagal mengirim data ke database MySQL: ' + (err.message || 'Error')
    };
  }

  return {
    success: false,
    message: 'Gagal sinkronisasi data ke phpMyAdmin. Pastikan Apache & MySQL XAMPP aktif di localhost.'
  };
}

/**
 * Sync single Pegawai addition/update to MySQL
 */
export async function syncSinglePegawaiToMySQL(pegawai: Pegawai): Promise<boolean> {
  const config = getDbSyncConfig();
  if (!config.autoSync) return false;

  try {
    await fetch(`${config.apiUrl}?action=save_pegawai${getDbQueryParams(config)}`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getDbHeaders(config)
      },
      body: JSON.stringify({ action: 'save_pegawai', pegawai })
    });
    return true;
  } catch {
    try {
      await fetch('/api/mysql/pegawai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pegawai)
      });
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Delete single Pegawai from MySQL
 */
export async function deletePegawaiFromMySQL(id: string): Promise<boolean> {
  const config = getDbSyncConfig();
  if (!config.autoSync) return false;

  try {
    await fetch(`${config.apiUrl}?action=delete_pegawai${getDbQueryParams(config)}`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getDbHeaders(config)
      },
      body: JSON.stringify({ action: 'delete_pegawai', id })
    });
    return true;
  } catch {
    try {
      await fetch(`/api/mysql/pegawai/${encodeURIComponent(id)}`, { method: 'DELETE' });
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Save one or more Pegawai records (including normalized noHp) to persistent server storage.
 */
export async function savePegawaiToServer(
  pegawai: Pegawai | Pegawai[]
): Promise<{ success: boolean; pegawai?: Pegawai[]; message?: string }> {
  const payload = Array.isArray(pegawai) ? { pegawai } : { pegawai: [pegawai] };
  const res = await safeFetchJson(
    '/api/storage/pegawai',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(payload)
    },
    5000
  );
  if (res.ok && res.data?.success) {
    return {
      success: true,
      pegawai: Array.isArray(res.data.pegawai) ? (res.data.pegawai as Pegawai[]) : undefined,
      message: res.data.message
    };
  }
  return {
    success: false,
    message: res.data?.message || res.error || 'Gagal menyimpan data pegawai ke server.'
  };
}

/**
 * Fetch Pegawai records from persistent server storage to sync updated WhatsApp numbers across HP/PC.
 */
export async function fetchPegawaiFromServer(): Promise<{ success: boolean; pegawai: Pegawai[] }> {
  const res = await safeFetchJson(
    '/api/storage/pegawai',
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store'
    },
    4000
  );
  if (res.ok && res.data?.success && Array.isArray(res.data.pegawai)) {
    return {
      success: true,
      pegawai: res.data.pegawai as Pegawai[]
    };
  }
  return { success: false, pegawai: [] };
}

/**
 * Save a single Permohonan Cuti strictly to persistent server storage (PHP/MySQL and/or Node.js server store).
 * Never fakes success if POST fails.
 */
export async function savePermohonanToServer(permohonan: PermohonanCuti): Promise<SavePermohonanResult> {
  const config = getDbSyncConfig();
  const errors: string[] = [];

  // 1. Try configured PHP API if reachable from current host
  if (shouldAttemptPhpUrl(config.apiUrl)) {
    const phpUrl = `${config.apiUrl}?action=save_permohonan${getDbQueryParams(config)}`;
    const phpRes = await safeFetchJson(
      phpUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...getDbHeaders(config)
        },
        body: JSON.stringify({ action: 'save_permohonan', permohonan })
      },
      3000
    );

    if (phpRes.ok && (phpRes.data?.status === 'success' || phpRes.data?.success === true)) {
      // Mirror to Node.js persistent store too when available so rich audit/approval fields are preserved
      safeFetchJson(
        '/api/storage/permohonan',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ permohonan })
        },
        3000
      ).catch(() => {});

      return {
        success: true,
        backend: 'DIRECT_PHP',
        permohonan,
        savedAt: new Date().toISOString(),
        message: phpRes.data?.message || 'Permohonan berhasil disimpan ke database server PHP/MySQL.'
      };
    }

    if (phpRes.error) {
      errors.push(`PHP API: ${phpRes.error}`);
    } else if (phpRes.data?.message) {
      errors.push(`PHP API: ${phpRes.data.message}`);
    }
  }

  // 2. Try Node.js Persistent Storage Endpoint (atomic JSON store + MySQL upsert when available)
  const serverRes = await safeFetchJson(
    '/api/storage/permohonan',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ permohonan })
    },
    6000
  );

  if (serverRes.ok && serverRes.data?.success === true) {
    return {
      success: true,
      backend: serverRes.data.backend || 'SERVER_STORE',
      permohonan: serverRes.data.permohonan || permohonan,
      savedAt: serverRes.data.savedAt || new Date().toISOString(),
      message: serverRes.data.message || 'Permohonan berhasil disimpan ke server dan siap disinkronkan lintas perangkat.'
    };
  }

  errors.push(
    serverRes.data?.message ||
    serverRes.error ||
    `Server menolak permintaan (HTTP ${serverRes.status || 'tidak terjangkau'}).`
  );

  return {
    success: false,
    message: `Gagal menyimpan permohonan ke server. Data belum terkirim agar tidak hanya tersimpan di perangkat ini. Detail: ${errors.join(' | ')}`
  };
}

/**
 * Update an existing Permohonan Cuti on persistent server storage (status, approvals, audit trail, cancellations).
 */
export async function updatePermohonanOnServer(
  permohonan: PermohonanCuti,
  actor?: { id?: string; role?: string }
): Promise<SavePermohonanResult> {
  const config = getDbSyncConfig();
  const errors: string[] = [];

  const actorHeaders: Record<string, string> = {};
  if (actor?.id) actorHeaders['X-User-Id'] = actor.id;
  if (actor?.role) actorHeaders['X-User-Role'] = actor.role;

  const serverRes = await safeFetchJson(
    '/api/storage/permohonan/update',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...actorHeaders
      },
      body: JSON.stringify({ permohonan })
    },
    5000
  );

  if (serverRes.ok && serverRes.data?.success === true) {
    // Also mirror basic status to PHP API when reachable on same host
    if (shouldAttemptPhpUrl(config.apiUrl)) {
      safeFetchJson(
        `${config.apiUrl}?action=save_permohonan${getDbQueryParams(config)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            ...getDbHeaders(config)
          },
          body: JSON.stringify({ action: 'save_permohonan', permohonan })
        },
        3000
      ).catch(() => {});
    }
    return {
      success: true,
      backend: serverRes.data.backend || 'SERVER_STORE',
      permohonan: serverRes.data.permohonan || permohonan,
      savedAt: serverRes.data.savedAt || new Date().toISOString(),
      message: serverRes.data.message || 'Pembaruan permohonan berhasil disimpan ke server.'
    };
  }

  errors.push(serverRes.data?.message || serverRes.error || `HTTP ${serverRes.status || 0}`);

  if (shouldAttemptPhpUrl(config.apiUrl)) {
    const phpRes = await safeFetchJson(
      `${config.apiUrl}?action=save_permohonan${getDbQueryParams(config)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...getDbHeaders(config)
        },
        body: JSON.stringify({ action: 'save_permohonan', permohonan })
      },
      3000
    );
    if (phpRes.ok && (phpRes.data?.status === 'success' || phpRes.data?.success === true)) {
      return {
        success: true,
        backend: 'DIRECT_PHP',
        permohonan,
        savedAt: new Date().toISOString(),
        message: 'Pembaruan permohonan berhasil disimpan ke server PHP/MySQL.'
      };
    }
    if (phpRes.error) errors.push(`PHP API: ${phpRes.error}`);
  }

  return {
    success: false,
    message: `Gagal memperbarui data permohonan di server: ${errors.join(' | ')}`
  };
}

/**
 * Authoritative consolidated cancellation / void / archive endpoint on server.
 * Enforces per-role state machine, non-empty reason, terminal locks, and halts active Fonnte notifications.
 */
export async function cancelPermohonanOnServer(params: {
  permohonanId: string;
  actionType: string;
  reason: string;
  permohonan: PermohonanCuti;
  actor: { id: string; role: string; nama?: string };
  targetStatus?: string;
}): Promise<SavePermohonanResult> {
  const serverRes = await safeFetchJson(
    '/api/storage/permohonan/cancel',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-User-Id': params.actor.id,
        'X-User-Role': params.actor.role
      },
      body: JSON.stringify({
        permohonanId: params.permohonanId,
        actionType: params.actionType,
        reason: params.reason,
        targetStatus: params.targetStatus,
        permohonan: params.permohonan
      })
    },
    5000
  );

  if (serverRes.ok && serverRes.data?.success === true) {
    return {
      success: true,
      backend: serverRes.data.backend || 'SERVER_STORE',
      permohonan: serverRes.data.permohonan || params.permohonan,
      savedAt: serverRes.data.savedAt || new Date().toISOString(),
      message: serverRes.data.message || 'Status pembatalan permohonan tersimpan di server.'
    };
  }

  return updatePermohonanOnServer(params.permohonan, params.actor);
}

/**
 * Fetch authoritative Permohonan Cuti list from persistent server storage (HP -> Server -> PC sync).
 */
export async function fetchPermohonanFromServer(): Promise<FetchPermohonanResult> {
  const config = getDbSyncConfig();

  // 1. Prefer Node.js persistent server store (contains full rich records + merged MySQL rows)
  const serverRes = await safeFetchJson(
    '/api/storage/permohonan',
    {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store'
    },
    5000
  );

  if (serverRes.ok && serverRes.data?.success === true && Array.isArray(serverRes.data?.permohonan)) {
    return {
      success: true,
      permohonan: serverRes.data.permohonan as PermohonanCuti[],
      backend: serverRes.data.backend || 'SERVER_STORE',
      message: 'Daftar permohonan berhasil disinkronkan dari server.'
    };
  }

  // 2. Fallback to configured PHP API get_all
  if (shouldAttemptPhpUrl(config.apiUrl)) {
    const phpRes = await safeFetchJson(
      `${config.apiUrl}?action=get_all${getDbQueryParams(config)}`,
      {
        method: 'GET',
        headers: { 'Accept': 'application/json', ...getDbHeaders(config) },
        cache: 'no-store'
      },
      4000
    );
    if (phpRes.ok && phpRes.data?.status === 'success' && Array.isArray(phpRes.data?.data?.permohonan)) {
      return {
        success: true,
        permohonan: phpRes.data.data.permohonan as PermohonanCuti[],
        backend: 'DIRECT_PHP',
        message: 'Daftar permohonan berhasil disinkronkan dari PHP/MySQL.'
      };
    }
  }

  return {
    success: false,
    permohonan: [],
    message: serverRes.error || serverRes.data?.message || 'Gagal menyinkronkan daftar permohonan dari server.'
  };
}

/**
 * Sync single Permohonan Cuti to persistent server (strict boolean based on real POST response)
 */
export async function syncSinglePermohonanToMySQL(permohonan: PermohonanCuti): Promise<boolean> {
  const res = await savePermohonanToServer(permohonan);
  return res.success;
}

/**
 * Update Permohonan Status & Approval History in MySQL
 */
export async function syncPermohonanStatusToMySQL(payload: {
  permohonanId: string;
  status: string;
  keputusan?: string;
  catatan?: string;
  approverId?: string;
  level?: string;
}): Promise<boolean> {
  const config = getDbSyncConfig();
  if (!config.autoSync) return false;

  try {
    await fetch(`${config.apiUrl}?action=update_status${getDbQueryParams(config)}`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getDbHeaders(config)
      },
      body: JSON.stringify({
        action: 'update_status',
        permohonan_id: payload.permohonanId,
        status: payload.status,
        keputusan: payload.keputusan || payload.status,
        catatan: payload.catatan,
        approver_id: payload.approverId,
        level: payload.level
      })
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Sync Plh Delegation to MySQL
 */
export async function syncPlhDelegationToMySQL(plh: PlhDelegation): Promise<boolean> {
  const config = getDbSyncConfig();
  if (!config.autoSync) return false;

  try {
    await fetch(`${config.apiUrl}?action=save_plh${getDbQueryParams(config)}`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getDbHeaders(config)
      },
      body: JSON.stringify({ action: 'save_plh', plh })
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Delete Plh Delegation from MySQL
 */
export async function deletePlhDelegationFromMySQL(id: string): Promise<boolean> {
  const config = getDbSyncConfig();
  if (!config.autoSync) return false;

  try {
    await fetch(`${config.apiUrl}?action=delete_plh${getDbQueryParams(config)}`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getDbHeaders(config)
      },
      body: JSON.stringify({ action: 'delete_plh', id })
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Sync System Configuration (Numbering / Instansi) to MySQL
 */
export async function syncConfigToMySQL(key: 'numbering' | 'instansi', value: any, force: boolean = false): Promise<boolean> {
  const config = getDbSyncConfig();
  if (!config.autoSync && !force) return false;

  try {
    await fetch(`${config.apiUrl}?action=save_config${getDbQueryParams(config)}`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getDbHeaders(config)
      },
      body: JSON.stringify({ action: 'save_config', key, value })
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Upload File to phpMyAdmin / MySQL Local Server (saves physically into uploads/ folder)
 */
export async function uploadFileToServer(
  type: 'logo' | 'stempel' | 'ttd',
  filename: string,
  base64Data: string
): Promise<{ success: boolean; fileUrl?: string; filePath?: string; message: string }> {
  const config = getDbSyncConfig();
  const candidates = getCandidateUrls(config.apiUrl);

  for (const targetUrl of candidates) {
    const url = `${targetUrl}?action=upload_file${getDbQueryParams(config)}`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getDbHeaders(config)
        },
        body: JSON.stringify({ action: 'upload_file', type, filename, base64_data: base64Data })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.status === 'success') {
          return {
            success: true,
            fileUrl: data.file_url,
            filePath: data.file_path,
            message: data.message
          };
        } else {
          return {
            success: false,
            message: data.message || 'Gagal mengunggah berkas.'
          };
        }
      }
    } catch (e: any) {
      console.warn(`Failed uploading to ${targetUrl}:`, e);
    }
  }

  return {
    success: false,
    message: 'Gagal mengunggah ke server MySQL lokal.'
  };
}

