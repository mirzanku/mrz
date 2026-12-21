import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { 
  Pegawai, 
  PermohonanCuti, 
  NotificationItem, 
  LogAktivitas,
  Role,
  StatusPengajuan,
  TanggapanApproval,
  PlhDelegation,
  NumberingFormatConfig,
  InstansiConfig
} from '../types';
import { 
  INITIAL_PEGAWAI, 
  INITIAL_PERMOHONAN, 
  INITIAL_NOTIFIKASI, 
  INITIAL_PLH_DELEGATIONS, 
  INITIAL_NUMBERING_CONFIG, 
  INITIAL_INSTANSI_CONFIG 
} from '../data/initialData';
import { generateNomorSurat } from '../utils/numbering';
import {
  DbSyncConfig,
  DbConnectionStatus,
  getDbSyncConfig,
  saveDbSyncConfig,
  testDbConnection,
  initializeDatabaseTables,
  pullDataFromMySQL,
  pushDataToMySQL,
  syncSinglePegawaiToMySQL,
  deletePegawaiFromMySQL,
  syncSinglePermohonanToMySQL,
  syncPermohonanStatusToMySQL,
  syncPlhDelegationToMySQL,
  deletePlhDelegationFromMySQL,
  syncConfigToMySQL
} from '../services/apiService';

interface AppContextType {
  currentUser: Pegawai;
  setCurrentUser: (user: Pegawai) => void;
  isLoggedIn: boolean;
  setIsLoggedIn: (val: boolean) => void;
  logout: () => void;
  pegawaiList: Pegawai[];
  permohonanList: PermohonanCuti[];
  notifications: NotificationItem[];
  activityLogs: LogAktivitas[];
  plhDelegations: PlhDelegation[];
  numberingConfig: NumberingFormatConfig;
  updateNumberingConfig: (data: Partial<NumberingFormatConfig>) => void;
  instansiConfig: InstansiConfig;
  updateInstansiConfig: (data: Partial<InstansiConfig>) => void;
  backupDatabase: () => void;
  restoreDatabase: (jsonString: string) => { success: boolean; message: string };
  activeToast: NotificationItem | null;
  setActiveToast: (toast: NotificationItem | null) => void;
  
  // phpMyAdmin / MySQL Live Sync State & Methods
  dbStatus: DbConnectionStatus;
  isDbSyncing: boolean;
  dbSyncConfig: DbSyncConfig;
  updateDbSyncConfig: (data: Partial<DbSyncConfig>) => void;
  testDatabaseConnection: () => Promise<DbConnectionStatus>;
  pullFromMySQLDatabase: () => Promise<{ success: boolean; message: string }>;
  pushToMySQLDatabase: () => Promise<{ success: boolean; message: string }>;
  initMySQLDatabase: () => Promise<{ success: boolean; message: string }>;

  // Pegawai CRUD
  addPegawai: (data: Omit<Pegawai, 'id'>) => void;
  updatePegawai: (id: string, data: Partial<Pegawai>) => void;
  deletePegawai: (id: string) => void;
  
  // Plh Delegations Management
  addPlhDelegation: (data: Omit<PlhDelegation, 'id'>) => void;
  updatePlhDelegation: (id: string, data: Partial<PlhDelegation>) => void;
  deletePlhDelegation: (id: string) => void;
  togglePlhDelegationStatus: (id: string) => void;

  // Plh Authority Statuses
  isCurrentUserPlhKadilmilti: boolean;
  isCurrentUserPlhWakadilmilti: boolean;
  isCurrentUserPlhAtasanLangsung: boolean;
  
  // Permohonan Cuti Workflow
  submitPermohonan: (data: Omit<PermohonanCuti, 'id' | 'nomorSurat' | 'status' | 'tanggalPengajuan'>) => void;
  processPlhApproval: (permohonanId: string, disetujui: boolean, catatan: string) => void;
  processHrVerification: (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => void;
  processAtasanLangsungApproval: (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => void;
  processKadilmiltiDecision: (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => void;
  cancelPermohonan: (permohonanId: string, alasanBatal?: string) => void;
  
  // Notifications
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;

  // Reset Data
  resetToDefaultData: () => void;
  clearCacheAndUseLocalhost: () => Promise<{ success: boolean; message: string }>;
}

const ensureDefaultCredentials = (list: Pegawai[]): Pegawai[] => {
  const adminObj: Pegawai = {
    id: 'ADM01',
    nipNrp: '199001012020011001',
    username: 'admin',
    password: 'password123',
    nama: 'Administrator Sistem',
    kategori: 'PNS',
    pangkatGolongan: 'Penata (III/c)',
    jabatan: 'Administrator IT & Sistem',
    unitBagian: 'Kesekretariatan',
    email: 'admin@dilmilti.go.id',
    noHp: '081299887766',
    atasanLangsungId: 'P005',
    role: 'ADMIN',
    kuotaCuti: { tahunIni: 12, tahunLalu: 6, tahunSebelumnya: 0, terpakai: 0 }
  };

  let updated: Pegawai[] = list.map((raw: any) => {
    // Map snake_case from MySQL database to camelCase properties for Pegawai
    const p: any = {
      id: raw.id,
      nama: raw.nama || '',
      nipNrp: raw.nipNrp || raw.nip_nrp || '',
      username: raw.username || '',
      password: raw.password || '',
      kategori: raw.kategori || 'PNS',
      pangkatGolongan: raw.pangkatGolongan || raw.pangkat_golongan || '',
      jabatan: raw.jabatan || '',
      unitBagian: raw.unitBagian || raw.unit_bagian || '',
      email: raw.email || '',
      noHp: raw.noHp || raw.no_hp || '',
      atasanLangsungId: raw.atasanLangsungId || raw.atasan_langsung_id || '',
      role: raw.role || 'STAF',
      ttdDigitalUrl: raw.ttdDigitalUrl || raw.ttd_digital_url || null,
      stempelDigitalUrl: raw.stempelDigitalUrl || raw.stempel_digital_url || null,
      kuotaCuti: raw.kuotaCuti && typeof raw.kuotaCuti.tahunIni === 'number' 
        ? raw.kuotaCuti 
        : {
            tahunIni: typeof raw.kuota_tahun_ini !== 'undefined' ? Number(raw.kuota_tahun_ini) : (typeof raw.kuotaTahunIni !== 'undefined' ? Number(raw.kuotaTahunIni) : 12),
            tahunLalu: typeof raw.kuota_tahun_lalu !== 'undefined' ? Number(raw.kuota_tahun_lalu) : (typeof raw.kuotaTahunLalu !== 'undefined' ? Number(raw.kuotaTahunLalu) : 6),
            tahunSebelumnya: typeof raw.kuota_tahun_sebelumnya !== 'undefined' ? Number(raw.kuota_tahun_sebelumnya) : (typeof raw.kuotaTahunSebelumnya !== 'undefined' ? Number(raw.kuotaTahunSebelumnya) : 0),
            terpakai: typeof raw.kuota_terpakai !== 'undefined' ? Number(raw.kuota_terpakai) : (typeof raw.kuotaTerpakai !== 'undefined' ? Number(raw.kuotaTerpakai) : 0)
          }
    };

    let username = p.username;
    if (!username) {
      const cleanName = (p.nama || 'pegawai')
        .replace(/Kolonel|Letkol|Mayor|Kapt|Lettu|Letda|Chk|Dr\.|Drs\.|S\.H\.|M\.H\.|S\.Kom\.|S\.T\.|M\.M\.|A\.Md\.|Pranata|Komputer|Hakim|Militer|Tinggi|PNS|TNI|\(|\)|,/gi, ' ')
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(w => w.length >= 2);
      username = cleanName.slice(0, 2).join('.') || p.nipNrp;
    }
    return {
      ...p,
      username,
      password: p.password || 'password123'
    };
  });

  // Ensure ADM01 exists
  if (!updated.some(p => p.id === 'ADM01' || p.nipNrp === '199001012020011001')) {
    updated = [adminObj, ...updated];
  }

  return updated;
};

const normalizeKeputusan = (val: any): 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK' | null => {
  if (!val) return null;
  const s = String(val).toUpperCase();
  if (s === 'SETUJU' || s === 'DISETUJUI') return 'SETUJU';
  if (s === 'SETUJU_PERUBAHAN' || s === 'DISETUJUI_DENGAN_PERUBAHAN') return 'SETUJU_PERUBAHAN';
  if (s === 'TANGGUHKAN' || s === 'DITANGGUHKAN') return 'TANGGUHKAN';
  if (s === 'TOLAK' || s === 'DITOLAK' || s === 'TIDAK_DISETUJUI') return 'TOLAK';
  return null;
};

const enrichPermohonanList = (
  rawPermohonans: any[],
  currentPegawaiList: Pegawai[],
  rawApprovalLogs: any[] = [],
  existingPermohonanList: PermohonanCuti[] = []
): PermohonanCuti[] => {
  return rawPermohonans.map(raw => {
    const existingItem = existingPermohonanList.find(e => e.id === raw.id);
    const logsForItem = (rawApprovalLogs || []).filter(
      l => (l.permohonan_id || l.permohonanId) === raw.id
    );
    const findLatestLog = (levels: string[]) =>
      logsForItem.find(l => levels.includes(String(l.level || '').toUpperCase()));

    // Map snake_case from MySQL database to camelCase properties for PermohonanCuti
    const item: any = {
      ...(existingItem || {}),
      ...raw,
      id: raw.id,
      nomorSurat: raw.nomorSurat || raw.nomor_surat || existingItem?.nomorSurat || '',
      pegawaiId: raw.pegawaiId || raw.pegawai_id || existingItem?.pegawaiId || '',
      namaPegawai: raw.namaPegawai || raw.nama_pegawai || existingItem?.namaPegawai || '',
      nipNrp: raw.nipNrp || raw.nip_nrp || existingItem?.nipNrp || '',
      pangkatGolongan: raw.pangkatGolongan || raw.pangkat_golongan || existingItem?.pangkatGolongan || '',
      jabatan: raw.jabatan || existingItem?.jabatan || '',
      unitBagian: raw.unitBagian || raw.unit_bagian || existingItem?.unitBagian || '',
      jenisCuti: raw.jenisCuti || raw.jenis_cuti || existingItem?.jenisCuti || '',
      alasanCuti: raw.alasanCuti || raw.alasan_cuti || existingItem?.alasanCuti || '',
      tanggalMulai: raw.tanggalMulai || raw.tanggal_mulai || existingItem?.tanggalMulai || '',
      tanggalSelesai: raw.tanggalSelesai || raw.tanggal_selesai || existingItem?.tanggalSelesai || '',
      jumlahHari: typeof raw.jumlahHari === 'number' ? raw.jumlahHari : (typeof raw.jumlah_hari === 'number' ? raw.jumlah_hari : Number(raw.jumlah_hari || existingItem?.jumlahHari || 1)),
      alamatSelamaCuti: raw.alamatSelamaCuti || raw.alamat_selama_cuti || existingItem?.alamatSelamaCuti || '',
      noHpSelamaCuti: raw.noHpSelamaCuti || raw.no_hp_selama_cuti || existingItem?.noHpSelamaCuti || '',
      plhPegawaiId: raw.plhPegawaiId || raw.plh_pegawai_id || existingItem?.plhPegawaiId || null,
      status: raw.status || existingItem?.status || 'MENUNGGU_VERIFIKASI_HR',
      catatanVerifikasiHr: raw.catatanVerifikasiHr || raw.catatan_verifikasi_hr || '',
      tglVerifikasiHr: raw.tglVerifikasiHr || raw.tgl_verifikasi_hr || '',
      catatanAtasanLangsung: raw.catatanAtasanLangsung || raw.catatan_atasan_langsung || '',
      tglApprovalAtasanLangsung: raw.tglApprovalAtasanLangsung || raw.tgl_approval_atasan_langsung || '',
      catatanKadilmilti: raw.catatanKadilmilti || raw.catatan_kadilmilti || '',
      tglKeputusanKadilmilti: raw.tglKeputusanKadilmilti || raw.tgl_keputusan_kadilmilti || '',
      created_at: raw.created_at || raw.createdAt
    };

    const applicant = currentPegawaiList.find(p => p.id === item.pegawaiId);
    const plhObj = item.plhPegawaiId ? currentPegawaiList.find(p => p.id === item.plhPegawaiId) : null;

    const hrLog = findLatestLog(['HR', 'VERIFIKASI_HR']);
    const atasanLog = findLatestLog(['ATASAN_LANGSUNG', 'ATASAN']);
    const kadilmiltiLog = findLatestLog(['KADILMILTI']);

    const tglHr = item.tglVerifikasiHr || item.tgl_verifikasi_hr;
    const tglAtasan = item.tglApprovalAtasanLangsung || item.tgl_approval_atasan_langsung;
    const tglKadilmilti = item.tglKeputusanKadilmilti || item.tgl_keputusan_kadilmilti;

    // Dynamically reconstruct nested approval objects for progress bars & authorization flows
    let verifikasiHr = item.verifikasiHr || existingItem?.verifikasiHr;
    if (!verifikasiHr && (tglHr || hrLog)) {
      const hrUser =
        (hrLog?.pegawai_id ? currentPegawaiList.find(p => p.id === hrLog.pegawai_id) : null) ||
        currentPegawaiList.find(p => p.role === 'HR') ||
        currentPegawaiList.find(p => p.role === 'ADMIN');
      const hrKeputusan =
        normalizeKeputusan(hrLog?.keputusan) ||
        (!tglAtasan && !tglKadilmilti && item.status === 'DITANGGUHKAN'
          ? 'TANGGUHKAN'
          : !tglAtasan && !tglKadilmilti && item.status === 'DITOLAK'
          ? 'TOLAK'
          : 'SETUJU');
      verifikasiHr = {
        olehPegawaiId: hrUser?.id || hrLog?.pegawai_id || 'ADM01',
        namaPegawai: hrUser?.nama || 'Petugas HR / Kepegawaian',
        jabatan: hrUser?.jabatan || 'Kepegawaian',
        level: 'HR',
        keputusan: hrKeputusan,
        catatan: item.catatanVerifikasiHr || item.catatan_verifikasi_hr || hrLog?.catatan || 'Diverifikasi oleh Kepegawaian',
        tanggalAction: String(tglHr || hrLog?.created_at || '').slice(0, 19).replace('T', ' ')
      };
    } else if (!verifikasiHr && !['DRAFT', 'MENUNGGU_VERIFIKASI_HR'].includes(item.status)) {
      const hrUser = currentPegawaiList.find(p => p.role === 'HR') || currentPegawaiList.find(p => p.role === 'ADMIN');
      verifikasiHr = {
        olehPegawaiId: hrUser?.id || 'ADM01',
        namaPegawai: hrUser?.nama || 'Petugas HR / Kepegawaian',
        jabatan: hrUser?.jabatan || 'Kepegawaian',
        level: 'HR',
        keputusan: 'SETUJU',
        catatan: item.catatanVerifikasiHr || item.catatan_verifikasi_hr || 'Diverifikasi oleh Kepegawaian',
        tanggalAction: item.tanggalPengajuan || new Date().toLocaleString('id-ID')
      };
    }

    let persetujuanAtasanLangsung = item.persetujuanAtasanLangsung || existingItem?.persetujuanAtasanLangsung;
    if (!persetujuanAtasanLangsung && (tglAtasan || atasanLog)) {
      const atasan =
        (atasanLog?.pegawai_id ? currentPegawaiList.find(p => p.id === atasanLog.pegawai_id) : null) ||
        (applicant && applicant.atasanLangsungId ? currentPegawaiList.find(p => p.id === applicant.atasanLangsungId) : null);
      const atasanKeputusan =
        normalizeKeputusan(atasanLog?.keputusan) ||
        (!tglKadilmilti && !kadilmiltiLog && item.status === 'DITANGGUHKAN'
          ? 'TANGGUHKAN'
          : !tglKadilmilti && !kadilmiltiLog && item.status === 'DITOLAK'
          ? 'TOLAK'
          : 'SETUJU');
      persetujuanAtasanLangsung = {
        olehPegawaiId: atasan?.id || atasanLog?.pegawai_id || 'ATASAN01',
        namaPegawai: atasan?.nama || 'Atasan Langsung',
        jabatan: atasan?.jabatan || 'Atasan',
        level: 'ATASAN_LANGSUNG',
        keputusan: atasanKeputusan,
        catatan: item.catatanAtasanLangsung || item.catatan_atasan_langsung || atasanLog?.catatan || 'Pertimbangan Atasan Langsung',
        tanggalAction: String(tglAtasan || atasanLog?.created_at || '').slice(0, 19).replace('T', ' ')
      };
    } else if (!persetujuanAtasanLangsung && !['DRAFT', 'MENUNGGU_VERIFIKASI_HR', 'MENUNGGU_ATASAN_LANGSUNG'].includes(item.status)) {
      const atasan = applicant && applicant.atasanLangsungId ? currentPegawaiList.find(p => p.id === applicant.atasanLangsungId) : null;
      persetujuanAtasanLangsung = {
        olehPegawaiId: atasan?.id || 'ATASAN01',
        namaPegawai: atasan?.nama || 'Atasan Langsung',
        jabatan: atasan?.jabatan || 'Atasan',
        level: 'ATASAN_LANGSUNG',
        keputusan: item.status === 'DITANGGUHKAN' && !tglKadilmilti ? 'TANGGUHKAN' : 'SETUJU',
        catatan: item.catatanAtasanLangsung || item.catatan_atasan_langsung || 'Pertimbangan Atasan Langsung',
        tanggalAction: item.tanggalPengajuan || new Date().toLocaleString('id-ID')
      };
    }

    let keputusanKadilmilti = item.keputusanKadilmilti || existingItem?.keputusanKadilmilti;
    if (!keputusanKadilmilti && (tglKadilmilti || kadilmiltiLog || ['DISETUJUI', 'DISETUJUI_DENGAN_PERUBAHAN'].includes(item.status))) {
      const kadilmilti =
        (kadilmiltiLog?.pegawai_id ? currentPegawaiList.find(p => p.id === kadilmiltiLog.pegawai_id) : null) ||
        currentPegawaiList.find(p => p.role === 'KADILMILTI') ||
        currentPegawaiList.find(p => p.id === 'P001');
      const kadilmiltiKeputusan =
        normalizeKeputusan(kadilmiltiLog?.keputusan) ||
        (item.status === 'DISETUJUI_DENGAN_PERUBAHAN'
          ? 'SETUJU_PERUBAHAN'
          : item.status === 'DITANGGUHKAN'
          ? 'TANGGUHKAN'
          : item.status === 'DITOLAK'
          ? 'TOLAK'
          : 'SETUJU');
      keputusanKadilmilti = {
        olehPegawaiId: kadilmilti?.id || kadilmiltiLog?.pegawai_id || 'P001',
        namaPegawai: kadilmilti?.nama || 'KADILMILTI',
        jabatan: kadilmilti?.jabatan || 'Kepala Pengadilan Militer Tinggi',
        level: 'KADILMILTI',
        keputusan: kadilmiltiKeputusan,
        catatan: item.catatanKadilmilti || item.catatan_kadilmilti || kadilmiltiLog?.catatan || 'Keputusan Resmi Kadilmilti',
        tanggalAction: tglKadilmilti ? String(tglKadilmilti).slice(0, 19).replace('T', ' ') : (kadilmiltiLog?.created_at ? String(kadilmiltiLog.created_at).slice(0, 19).replace('T', ' ') : new Date().toLocaleString('id-ID'))
      };
    }

    return {
      ...item,
      namaPegawai: item.namaPegawai || applicant?.nama || 'Pegawai',
      nipNrp: item.nipNrp || applicant?.nipNrp || '',
      pangkatGolongan: item.pangkatGolongan || applicant?.pangkatGolongan || '',
      jabatan: item.jabatan || applicant?.jabatan || '',
      unitBagian: item.unitBagian || applicant?.unitBagian || '',
      plhNama: item.plhNama || plhObj?.nama || undefined,
      plhNipNrp: item.plhNipNrp || plhObj?.nipNrp || undefined,
      plhJabatan: item.plhJabatan || plhObj?.jabatan || undefined,
      verifikasiHr,
      persetujuanAtasanLangsung,
      keputusanKadilmilti
    };
  });
};

const enrichPlhDelegations = (rawPlh: any[], currentPegawaiList: Pegawai[]): PlhDelegation[] => {
  return rawPlh.map(item => {
    const plhPegawaiId = item.plhPegawaiId || item.pejabatPlhId || item.pejabat_plh_id || '';
    const pejabatDefinitifId = item.pejabatDefinitifId || item.pejabat_definitif_id || '';
    const plhOfficer = currentPegawaiList.find(p => p.id === plhPegawaiId);
    const official = currentPegawaiList.find(p => p.id === pejabatDefinitifId);
    const statusVal = item.status || item.aktif;

    return {
      id: item.id,
      jabatanTarget: item.jabatanTarget || item.jabatan_target || 'KADILMILTI',
      pejabatDefinitifId,
      pejabatDefinitifNama: item.pejabatDefinitifNama || official?.nama || 'Pimpinan Definitif',
      pejabatDefinitifJabatan: item.pejabatDefinitifJabatan || official?.jabatan || 'KADILMILTI',
      plhPegawaiId,
      plhNama: item.plhNama || plhOfficer?.nama || 'Pelaksana Harian',
      plhNipNrp: item.plhNipNrp || plhOfficer?.nipNrp || '',
      plhJabatan: item.plhJabatan || plhOfficer?.jabatan || '',
      alasanPenunjukan: item.alasanPenunjukan || item.alasan_penunjukan || '',
      tanggalMulai: item.tanggalMulai || (item.tanggal_mulai ? String(item.tanggal_mulai).slice(0, 10) : ''),
      tanggalSelesai: item.tanggalSelesai || (item.tanggal_selesai ? String(item.tanggal_selesai).slice(0, 10) : ''),
      aktif: typeof item.aktif === 'boolean' ? item.aktif : (statusVal === 'AKTIF' || statusVal === true || statusVal === 1 || statusVal === '1'),
    };
  });
};

const safeJsonParse = <T,>(key: string, fallback: T): T => {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return fallback;
    return JSON.parse(saved) as T;
  } catch (e) {
    console.error(`Error parsing localStorage key "${key}":`, e);
    return fallback;
  }
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Load initial state from LocalStorage if available
  const [pegawaiList, setPegawaiList] = useState<Pegawai[]>(() => {
    const loaded = safeJsonParse<Pegawai[]>('dilmilti_pegawai', INITIAL_PEGAWAI);
    return ensureDefaultCredentials(loaded);
  });

  const [currentUser, setCurrentUser] = useState<Pegawai>(() => {
    try {
      const savedUserId = localStorage.getItem('dilmilti_current_user_id');
      if (savedUserId) {
        const found = pegawaiList.find(p => p.id === savedUserId);
        if (found) return found;
      }
    } catch (e) {
      console.error('Failed reading saved user ID:', e);
    }
    return pegawaiList.find(p => p.role === 'HR') || pegawaiList[0] || ensureDefaultCredentials(INITIAL_PEGAWAI)[0];
  });

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dilmilti_logged_in') === 'true';
    } catch {
      return false;
    }
  });

  const handleSetCurrentUser = (user: Pegawai) => {
    setCurrentUser(user);
    setIsLoggedIn(true);
    try {
      localStorage.setItem('dilmilti_logged_in', 'true');
      localStorage.setItem('dilmilti_current_user_id', user.id);
    } catch (e) {
      console.error('Failed to set localStorage:', e);
    }
  };

  const logout = () => {
    setIsLoggedIn(false);
    try {
      localStorage.removeItem('dilmilti_logged_in');
      localStorage.removeItem('dilmilti_current_user_id');
    } catch (e) {
      console.error('Failed to remove localStorage:', e);
    }
  };

  const [permohonanList, setPermohonanList] = useState<PermohonanCuti[]>(() => {
    return safeJsonParse<PermohonanCuti[]>('dilmilti_permohonan', INITIAL_PERMOHONAN);
  });

  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    return safeJsonParse<NotificationItem[]>('dilmilti_notifikasi', INITIAL_NOTIFIKASI);
  });

  const [activityLogs, setActivityLogs] = useState<LogAktivitas[]>(() => {
    return safeJsonParse<LogAktivitas[]>('dilmilti_logs', []);
  });

  const [plhDelegations, setPlhDelegations] = useState<PlhDelegation[]>(() => {
    return safeJsonParse<PlhDelegation[]>('dilmilti_plh_delegations', INITIAL_PLH_DELEGATIONS);
  });

  const [numberingConfig, setNumberingConfig] = useState<NumberingFormatConfig>(() => {
    return safeJsonParse<NumberingFormatConfig>('dilmilti_numbering_config', INITIAL_NUMBERING_CONFIG);
  });

  const [instansiConfig, setInstansiConfig] = useState<InstansiConfig>(() => {
    return safeJsonParse<InstansiConfig>('dilmilti_instansi_config', INITIAL_INSTANSI_CONFIG);
  });

  const [activeToast, setActiveToast] = useState<NotificationItem | null>(null);

  // Database Live Sync State
  const [dbSyncConfig, setDbSyncConfigState] = useState<DbSyncConfig>(() => getDbSyncConfig());
  const [dbStatus, setDbStatus] = useState<DbConnectionStatus>({ isConnected: false, message: 'Menghubungkan ke phpMyAdmin...' });
  const [isDbSyncing, setIsDbSyncing] = useState<boolean>(false);

  const updateDbSyncConfig = useCallback((data: Partial<DbSyncConfig>) => {
    setDbSyncConfigState(prev => {
      const updated = { ...prev, ...data };
      saveDbSyncConfig(updated);
      return updated;
    });
  }, []);

  const testDatabaseConnection = useCallback(async (customUrl?: string) => {
    const status = await testDbConnection(customUrl);
    setDbStatus(status);
    return status;
  }, []);

  const initMySQLDatabase = useCallback(async () => {
    setIsDbSyncing(true);
    try {
      const result = await initializeDatabaseTables();
      await testDatabaseConnection();
      return result;
    } finally {
      setIsDbSyncing(false);
    }
  }, [testDatabaseConnection]);

  const pullFromMySQLDatabase = useCallback(async () => {
    setIsDbSyncing(true);
    try {
      const result = await pullDataFromMySQL();
      if (result.success) {
        let activePegawaiList = pegawaiList;
        if (result.pegawai && result.pegawai.length > 0) {
          const processedPegawai = ensureDefaultCredentials(result.pegawai);
          activePegawaiList = processedPegawai;
          setPegawaiList(processedPegawai);
          try {
            const savedUserId = localStorage.getItem('dilmilti_current_user_id');
            if (savedUserId) {
              const found = processedPegawai.find(p => p.id === savedUserId);
              if (found) setCurrentUser(found);
            }
          } catch (e) {
            console.error('Failed syncing current user after pull:', e);
          }
        }
        if (result.permohonan && result.permohonan.length > 0) {
          setPermohonanList(prev => enrichPermohonanList(result.permohonan!, activePegawaiList, result.logs || [], prev));
        }
        if (result.plh && result.plh.length > 0) {
          const enrichedPlh = enrichPlhDelegations(result.plh, activePegawaiList);
          setPlhDelegations(enrichedPlh);
        }
        if (result.numbering) {
          setNumberingConfig(result.numbering);
        }
        if (result.instansi) {
          setInstansiConfig(result.instansi);
        }
      }
      return result;
    } finally {
      setIsDbSyncing(false);
    }
  }, []);

  const pushToMySQLDatabase = useCallback(async () => {
    setIsDbSyncing(true);
    try {
      const result = await pushDataToMySQL({
        pegawai: pegawaiList,
        permohonan: permohonanList,
        plh: plhDelegations,
        numbering: numberingConfig,
        instansi: instansiConfig,
        logs: activityLogs
      });
      return result;
    } finally {
      setIsDbSyncing(false);
    }
  }, [pegawaiList, permohonanList, plhDelegations, numberingConfig, instansiConfig, activityLogs]);

  // Initial connection check on app load - Auto connect & auto pull from phpMyAdmin
  useEffect(() => {
    let isMounted = true;
    const autoBootstrapDb = async () => {
      try {
        const status = await testDbConnection();
        if (isMounted) {
          setDbStatus(status);
          if (status.isConnected) {
            // Automatically pull live data from phpMyAdmin on start
            const pullRes = await pullDataFromMySQL();
            if (pullRes.success && isMounted) {
              let activePegawaiList = pegawaiList;
              if (pullRes.pegawai && pullRes.pegawai.length > 0) {
                const processed = ensureDefaultCredentials(pullRes.pegawai);
                activePegawaiList = processed;
                setPegawaiList(processed);
                try {
                  const savedUserId = localStorage.getItem('dilmilti_current_user_id');
                  if (savedUserId) {
                    const found = processed.find(p => p.id === savedUserId);
                    if (found) setCurrentUser(found);
                  }
                } catch (e) {
                  // ignore
                }
              }
              if (pullRes.permohonan && pullRes.permohonan.length > 0) {
                setPermohonanList(prev => enrichPermohonanList(pullRes.permohonan!, activePegawaiList, pullRes.logs || [], prev));
              }
              if (pullRes.plh && pullRes.plh.length > 0) {
                const enrichedPlh = enrichPlhDelegations(pullRes.plh, activePegawaiList);
                setPlhDelegations(enrichedPlh);
              }
              if (pullRes.numbering) setNumberingConfig(pullRes.numbering);
              if (pullRes.instansi) setInstansiConfig(pullRes.instansi);
            }
          }
        }
      } catch (err) {
        console.warn('Initial DB auto-connect check completed with offline fallback:', err);
      }
    };

    autoBootstrapDb();

    return () => {
      isMounted = false;
    };
  }, []);

  // Migration/Reset Effect for Clean State requested by User
  useEffect(() => {
    const isResetDone = localStorage.getItem('dilmilti_reset_fresh_v3');
    if (!isResetDone) {
      localStorage.removeItem('dilmilti_permohonan');
      localStorage.removeItem('dilmilti_notifikasi');
      localStorage.removeItem('dilmilti_numbering_config');
      localStorage.removeItem('dilmilti_pegawai');
      localStorage.setItem('dilmilti_reset_fresh_v3', 'true');

      const defaultPeg = ensureDefaultCredentials(INITIAL_PEGAWAI);
      setPegawaiList(defaultPeg);
      setPermohonanList([]);
      setNotifications([]);
      setNumberingConfig(INITIAL_NUMBERING_CONFIG);
    }
  }, []);

  // Sync to LocalStorage
  useEffect(() => {
    localStorage.setItem('dilmilti_pegawai', JSON.stringify(pegawaiList));
  }, [pegawaiList]);

  useEffect(() => {
    localStorage.setItem('dilmilti_permohonan', JSON.stringify(permohonanList));
  }, [permohonanList]);

  useEffect(() => {
    localStorage.setItem('dilmilti_notifikasi', JSON.stringify(notifications));
  }, [notifications]);

  useEffect(() => {
    localStorage.setItem('dilmilti_logs', JSON.stringify(activityLogs));
  }, [activityLogs]);

  useEffect(() => {
    localStorage.setItem('dilmilti_plh_delegations', JSON.stringify(plhDelegations));
  }, [plhDelegations]);

  useEffect(() => {
    localStorage.setItem('dilmilti_numbering_config', JSON.stringify(numberingConfig));
  }, [numberingConfig]);

  useEffect(() => {
    localStorage.setItem('dilmilti_instansi_config', JSON.stringify(instansiConfig));
  }, [instansiConfig]);

  const updateNumberingConfig = (data: Partial<NumberingFormatConfig>) => {
    setNumberingConfig(prev => {
      const updated = { ...prev, ...data };
      addLog('Pengaturan System', `Memperbarui format penomoran surat: Prefix=${updated.prefix}, Kode=${updated.kodeKlasifikasi}`);
      if (dbSyncConfig.autoSync) {
        syncConfigToMySQL('numbering', updated).catch(() => {});
      }
      return updated;
    });
  };

  const updateInstansiConfig = (data: Partial<InstansiConfig>) => {
    setInstansiConfig(prev => {
      const updated = { ...prev, ...data };
      addLog('Setup Instansi', `Memperbarui profil instansi: ${updated.namaInstansi}`);
      if (dbSyncConfig.autoSync) {
        syncConfigToMySQL('instansi', updated).catch(() => {});
      }
      return updated;
    });
  };

  const backupDatabase = () => {
    try {
      const backupData = {
        version: '1.0',
        timestamp: new Date().toISOString(),
        instansiConfig,
        numberingConfig,
        pegawaiList,
        permohonanList,
        plhDelegations,
        notifications,
        activityLogs
      };

      const dateStr = new Date().toISOString().slice(0, 10);
      const jsonStr = JSON.stringify(backupData, null, 2);

      let sqlDump = `-- ========================================================\n`;
      sqlDump += `-- BACKUP DATABASE E-CUTI DILMILTI V MAKASSAR (.SQL)\n`;
      sqlDump += `-- Tanggal Ekspor : ${new Date().toLocaleString('id-ID')}\n`;
      sqlDump += `-- Total Personel : ${pegawaiList.length} Personel\n`;
      sqlDump += `-- Total Permohonan: ${permohonanList.length} Pengajuan\n`;
      sqlDump += `-- ========================================================\n\n`;

      // Embed JSON metadata for loss-less web application restore
      sqlDump += `-- ECUTI_METADATA_START\n`;
      sqlDump += `/*\n${jsonStr}\n*/\n`;
      sqlDump += `-- ECUTI_METADATA_END\n\n`;

      sqlDump += `-- ========================================================\n`;
      sqlDump += `-- TABEL PEGAWAI & CUTI (DML MYSQL)\n`;
      sqlDump += `-- ========================================================\n\n`;

      pegawaiList.forEach(p => {
        const escNama = (p.nama || '').replace(/'/g, "''");
        const escJabatan = (p.jabatan || '').replace(/'/g, "''");
        const escUsername = (p.username || p.nipNrp || '').replace(/'/g, "''");
        const escPassword = (p.password || 'password123').replace(/'/g, "''");
        sqlDump += `INSERT INTO \`pegawai\` (\`id\`, \`nama\`, \`nip_nrp\`, \`username\`, \`password\`, \`pangkat_golongan\`, \`jabatan\`, \`unit_bagian\`, \`role\`) `;
        sqlDump += `VALUES ('${p.id}', '${escNama}', '${p.nipNrp || ''}', '${escUsername}', '${escPassword}', '${p.pangkatGolongan || ''}', '${escJabatan}', '${p.unitBagian || ''}', '${p.role || ''}') `;
        sqlDump += `ON DUPLICATE KEY UPDATE \`nama\`='${escNama}', \`username\`='${escUsername}', \`jabatan\`='${escJabatan}';\n`;
      });

      sqlDump += `\n`;
      permohonanList.forEach(p => {
        const escNama = (p.namaPegawai || '').replace(/'/g, "''");
        const escAlasan = (p.alasanCuti || '').replace(/'/g, "''");
        sqlDump += `INSERT INTO \`permohonan_cuti\` (\`id\`, \`nomor_surat\`, \`pegawai_id\`, \`nama_pegawai\`, \`jenis_cuti\`, \`alasan_cuti\`, \`status\`) `;
        sqlDump += `VALUES ('${p.id}', '${p.nomorSurat || ''}', '${p.pegawaiId || ''}', '${escNama}', '${p.jenisCuti || ''}', '${escAlasan}', '${p.status || ''}') `;
        sqlDump += `ON DUPLICATE KEY UPDATE \`status\`='${p.status || ''}';\n`;
      });

      const blob = new Blob([sqlDump], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_ecuti_dilmilti_${dateStr}.sql`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      addLog('Backup Database', 'Mengunduh file backup database system .sql');
    } catch (e) {
      console.error('Error backup database:', e);
    }
  };

  const restoreDatabase = (fileContent: string): { success: boolean; message: string } => {
    try {
      let data: any = null;

      // 1. Try finding ECUTI_METADATA comment block in .sql
      const metadataMatch = fileContent.match(/-- ECUTI_METADATA_START\s*\/\*([\s\S]*?)\*\/\s*-- ECUTI_METADATA_END/);
      if (metadataMatch && metadataMatch[1]) {
        data = JSON.parse(metadataMatch[1].trim());
      } else {
        // 2. Fallback to direct JSON parse if uploaded as .json or raw JSON string
        try {
          data = JSON.parse(fileContent);
        } catch (e) {
          // Ignore json parse error
        }
      }

      if (!data || !data.pegawaiList || !Array.isArray(data.pegawaiList)) {
        return { success: false, message: 'Format file backup .sql tidak valid atau tidak memiliki metadata yang cocok!' };
      }

      if (data.instansiConfig) setInstansiConfig(data.instansiConfig);
      if (data.numberingConfig) setNumberingConfig(data.numberingConfig);
      if (data.pegawaiList) setPegawaiList(ensureDefaultCredentials(data.pegawaiList));
      if (data.permohonanList) setPermohonanList(data.permohonanList);
      if (data.plhDelegations) setPlhDelegations(data.plhDelegations);
      if (data.notifications) setNotifications(data.notifications);
      if (data.activityLogs) setActivityLogs(data.activityLogs);

      addLog('Restore Database', 'Berhasil memulihkan data sistem dari file backup .sql');
      return { 
        success: true, 
        message: `Database .SQL berhasil dipulihkan! (${data.pegawaiList.length} Personel, ${data.permohonanList?.length || 0} Pengajuan Cuti)` 
      };
    } catch (err: any) {
      return { success: false, message: 'Gagal memulihkan file SQL: ' + (err.message || 'Error tidak diketahui') };
    }
  };

  // Checkers for Plh Authority on Current User
  const isCurrentUserPlhKadilmilti = plhDelegations.some(d => d.aktif && d.jabatanTarget === 'KADILMILTI' && d.plhPegawaiId === currentUser.id);
  const isCurrentUserPlhWakadilmilti = plhDelegations.some(d => d.aktif && d.jabatanTarget === 'WAKADILMILTI' && d.plhPegawaiId === currentUser.id);
  const isCurrentUserPlhAtasanLangsung = plhDelegations.some(d => d.aktif && d.jabatanTarget === 'ATASAN_LANGSUNG' && d.plhPegawaiId === currentUser.id);

  // Plh Delegations CRUD
  const addPlhDelegation = (data: Omit<PlhDelegation, 'id'>) => {
    const newId = 'PLH-' + String(plhDelegations.length + 1).padStart(3, '0');
    const newDelegation: PlhDelegation = { ...data, id: newId };
    setPlhDelegations(prev => [newDelegation, ...prev]);
    addLog('Penunjukan Plh Pimpinan', `Menunjuk ${data.plhNama} sebagai Plh ${data.jabatanTarget} (${data.pejabatDefinitifNama})`);

    if (dbSyncConfig.autoSync) {
      syncPlhDelegationToMySQL(newDelegation).catch(() => {});
    }

    // Send Realtime Notification
    sendNotification(
      data.plhPegawaiId,
      `Penunjukan Sebagai Plh ${data.jabatanTarget}`,
      `Anda resmi ditunjuk sebagai Pelaksana Harian (Plh) ${data.jabatanTarget} (${data.pejabatDefinitifNama}) untuk periode ${data.tanggalMulai} s/d ${data.tanggalSelesai}.`,
      'WARNING'
    );
  };

  const updatePlhDelegation = (id: string, data: Partial<PlhDelegation>) => {
    let updatedPlh: PlhDelegation | undefined;
    setPlhDelegations(prev => prev.map(d => {
      if (d.id === id) {
        updatedPlh = { ...d, ...data };
        return updatedPlh;
      }
      return d;
    }));
    addLog('Update Plh Pimpinan', `Memperbarui data penunjukan Plh ID: ${id}`);
    if (dbSyncConfig.autoSync && updatedPlh) {
      syncPlhDelegationToMySQL(updatedPlh).catch(() => {});
    }
  };

  const deletePlhDelegation = (id: string) => {
    setPlhDelegations(prev => prev.filter(d => d.id !== id));
    addLog('Hapus Plh Pimpinan', `Menghapus penunjukan Plh ID: ${id}`);
    if (dbSyncConfig.autoSync) {
      deletePlhDelegationFromMySQL(id).catch(() => {});
    }
  };

  const togglePlhDelegationStatus = (id: string) => {
    let updatedPlh: PlhDelegation | undefined;
    setPlhDelegations(prev => prev.map(d => {
      if (d.id === id) {
        const updated = !d.aktif;
        updatedPlh = { ...d, aktif: updated };
        addLog('Status Plh Pimpinan', `Status Plh ${d.plhNama} (${d.jabatanTarget}) diubah menjadi: ${updated ? 'AKTIF' : 'NON-AKTIF'}`);
        return updatedPlh;
      }
      return d;
    }));
    if (dbSyncConfig.autoSync && updatedPlh) {
      syncPlhDelegationToMySQL(updatedPlh).catch(() => {});
    }
  };

  // Helper log function
  const addLog = (aksi: string, detail: string) => {
    const newLog: LogAktivitas = {
      id: 'LOG-' + Date.now(),
      waktu: new Date().toLocaleString('id-ID'),
      user: `${currentUser.nama} (${currentUser.jabatan})`,
      aksi,
      detail
    };
    setActivityLogs(prev => [newLog, ...prev]);
  };

  // Helper function to send real-time notification
  const sendNotification = (receiverId: string, judul: string, pesan: string, tipe: 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER', linkId?: string) => {
    const newNotif: NotificationItem = {
      id: 'NOTIF-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      pegawaiId: receiverId,
      judul,
      pesan,
      tipe,
      tanggal: new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }),
      dibaca: false,
      linkId
    };
    setNotifications(prev => [newNotif, ...prev]);
    // Only show active toast on UI if notification belongs to currently logged in user
    if (receiverId === currentUser.id) {
      setActiveToast(newNotif);
    }
  };

  // CRUD Pegawai
  const addPegawai = (data: Omit<Pegawai, 'id'>) => {
    const newId = 'P' + String(pegawaiList.length + 10).padStart(3, '0');
    const newPegawai: Pegawai = { ...data, id: newId };
    setPegawaiList(prev => [...prev, newPegawai]);
    addLog('Tambah Personel', `Menambahkan pegawai baru: ${newPegawai.nama} (${newPegawai.nipNrp})`);

    // Auto-sync with MySQL phpMyAdmin if active
    if (dbSyncConfig.autoSync) {
      syncSinglePegawaiToMySQL(newPegawai).catch(() => {});
    }
  };

  const updatePegawai = (id: string, data: Partial<Pegawai>) => {
    let updatedPeg: Pegawai | undefined;
    setPegawaiList(prev => prev.map(p => {
      if (p.id === id) {
        updatedPeg = { ...p, ...data };
        return updatedPeg;
      }
      return p;
    }));
    if (currentUser.id === id) {
      setCurrentUser(prev => ({ ...prev, ...data }));
    }
    addLog('Edit Personel', `Memperbarui data pegawai ID: ${id}`);

    if (dbSyncConfig.autoSync && updatedPeg) {
      syncSinglePegawaiToMySQL(updatedPeg).catch(() => {});
    }
  };

  const deletePegawai = (id: string) => {
    const target = pegawaiList.find(p => p.id === id);
    setPegawaiList(prev => prev.filter(p => p.id !== id));
    addLog('Hapus Personel', `Menghapus pegawai: ${target?.nama || id}`);

    if (dbSyncConfig.autoSync) {
      deletePegawaiFromMySQL(id).catch(() => {});
    }
  };

  // Submit Permohonan Cuti Baru oleh Pegawai
  const submitPermohonan = (data: Omit<PermohonanCuti, 'id' | 'nomorSurat' | 'status' | 'tanggalPengajuan'>) => {
    const nextCounter = numberingConfig.counterTerakhir + 1;
    const nomorSurat = generateNomorSurat(numberingConfig, nextCounter);
    const newId = 'CUTI-2026-' + String(permohonanList.length + 1).padStart(3, '0');

    // Auto-update counter in config
    setNumberingConfig(prev => ({ ...prev, counterTerakhir: nextCounter }));

    const newPermohonan: PermohonanCuti = {
      ...data,
      id: newId,
      nomorSurat,
      status: 'MENUNGGU_VERIFIKASI_HR',
      tanggalPengajuan: new Date().toISOString().split('T')[0]
    };

    setPermohonanList(prev => [newPermohonan, ...prev]);
    addLog('Pengajuan Cuti', `Permohonan baru ${newId} oleh ${data.namaPegawai}`);

    if (dbSyncConfig.autoSync) {
      syncSinglePermohonanToMySQL(newPermohonan).catch(() => {});
    }

    // Notify HR / Petugas Cuti
    const hrUsers = pegawaiList.filter(p => p.role === 'HR');
    hrUsers.forEach(hr => {
      sendNotification(
        hr.id,
        'Permohonan Cuti Baru Perlu Verifikasi',
        `Permohonan cuti baru (${newId}) diajukan oleh ${data.namaPegawai}. Mohon lakukan verifikasi kelengkapan berkas.`,
        'WARNING',
        newId
      );
    });

    // Notify Pemohon
    sendNotification(
      data.pegawaiId,
      'Permohonan Cuti Berhasil Dikirim',
      `Permohonan cuti Anda dengan No. Surat ${nomorSurat} telah dikirim dan menunggu verifikasi Petugas HR.`,
      'INFO',
      newId
    );

    // Notify Designated Plh (Pelaksana Harian) if assigned
    if (data.plhPegawaiId) {
      sendNotification(
        data.plhPegawaiId,
        'Penunjukan Pelaksana Harian (Plh)',
        `Anda ditunjuk oleh ${data.namaPegawai} sebagai Pelaksana Harian (Plh) selama masa cuti ${data.tanggalMulai} s/d ${data.tanggalSelesai}.`,
        'WARNING',
        newId
      );
    }
  };

  // Process 0: Persetujuan Pelaksana Harian (Plh)
  const processPlhApproval = (permohonanId: string, disetujui: boolean, catatan: string) => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    if (!permohonan) return;

    const plhPersetujuan = {
      disetujui,
      catatan: catatan || (disetujui ? 'Bersedia melaksanakan tugas harian sebagai Plh.' : 'Tidak bersedia.'),
      tanggalAction: new Date().toLocaleString('id-ID')
    };

    setPermohonanList(prev => prev.map(p => {
      if (p.id === permohonanId) {
        return {
          ...p,
          plhPersetujuan
        };
      }
      return p;
    }));

    addLog('Persetujuan Plh', `Pelaksana Harian (${currentUser.nama}) ${disetujui ? 'MENERIMA' : 'MENOLAK'} penunjukan Plh untuk permohonan ${permohonanId}`);

    // Notify Pemohon
    sendNotification(
      permohonan.pegawaiId,
      `Konfirmasi Plh: ${disetujui ? 'Bersedia' : 'Ditolak'}`,
      `${currentUser.nama} ${disetujui ? 'BERSEDIA' : 'TIDAK BERSEDIA'} menjadi Pelaksana Harian (Plh) selama Anda cuti. Catatan: ${catatan || '-'}`,
      disetujui ? 'SUCCESS' : 'DANGER',
      permohonanId
    );
  };

  // Process 1: Verifikasi Petugas HR / Kepegawaian
  const processHrVerification = (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    if (!permohonan) return;

    const hrApproval: TanggapanApproval = {
      olehPegawaiId: currentUser.id,
      namaPegawai: currentUser.nama,
      jabatan: currentUser.jabatan,
      level: 'HR',
      keputusan,
      catatan,
      tanggalAction: new Date().toLocaleString('id-ID')
    };

    const pemohon = pegawaiList.find(p => p.id === permohonan.pegawaiId);
    const isKadilmilSatker = pemohon?.role === 'KADILMIL' || 
                             pemohon?.role === 'KADILMILTOR' || 
                             (pemohon?.jabatan && pemohon.jabatan.toLowerCase().includes('kepala pengadilan militer iii')) ||
                             pemohon?.atasanLangsungId === 'P001' ||
                             pemohon?.atasanLangsungId === pegawaiList.find(p => p.role === 'KADILMILTI')?.id;

    let nextStatus: StatusPengajuan = permohonan.status;
    if (keputusan === 'SETUJU' || keputusan === 'SETUJU_PERUBAHAN') {
      if (isKadilmilSatker) {
        // Kepala Pengadilan Militer Satker has no local Atasan Langsung, goes directly to Kadilmilti V Makassar!
        nextStatus = 'MENUNGGU_KADILMILTI';
      } else {
        nextStatus = 'MENUNGGU_ATASAN_LANGSUNG';
      }
    } else if (keputusan === 'TANGGUHKAN') {
      nextStatus = 'DITANGGUHKAN';
    } else {
      nextStatus = 'DITOLAK';
    }

    setPermohonanList(prev => prev.map(p => {
      if (p.id === permohonanId) {
        return {
          ...p,
          status: nextStatus,
          verifikasiHr: hrApproval
        };
      }
      return p;
    }));

    if (dbSyncConfig.autoSync) {
      syncPermohonanStatusToMySQL({
        permohonanId,
        status: nextStatus,
        keputusan,
        catatan,
        approverId: currentUser.id,
        level: 'HR'
      }).catch(() => {});
    }

    addLog('Verifikasi HR', `Petugas HR (${currentUser.nama}) memproses ${permohonanId}: ${keputusan} -> Status: ${nextStatus}`);

    // Notify Pemohon
    sendNotification(
      permohonan.pegawaiId,
      `Verifikasi HR: ${keputusan}`,
      `Permohonan Cuti (${permohonanId}) telah diverifikasi oleh Petugas HR (${currentUser.nama}) dengan status: ${nextStatus}. Catatan: ${catatan}`,
      keputusan === 'SETUJU' ? 'SUCCESS' : 'DANGER',
      permohonanId
    );

    // Notifications for next approver
    if (nextStatus === 'MENUNGGU_KADILMILTI') {
      const kadilmilti = pegawaiList.find(p => p.role === 'KADILMILTI') || pegawaiList.find(p => p.id === 'P001');
      if (kadilmilti) {
        sendNotification(
          kadilmilti.id,
          'Permohonan Cuti Kadilmil Satker Membutuhkan Keputusan Kadilmilti',
          `Permohonan cuti dari Kepala Pengadilan Militer (${permohonan.namaPegawai}) telah diverifikasi oleh HR Satker (${currentUser.nama}) dan siap diputuskan oleh Kadilmilti V Makassar.`,
          'WARNING',
          permohonanId
        );
      }
    } else if (nextStatus === 'MENUNGGU_ATASAN_LANGSUNG') {
      const atasanLangsungId = pemohon?.atasanLangsungId;
      const targetId = atasanLangsungId || pegawaiList.find(p => p.role === 'KADILMILTI')?.id;
      if (targetId) {
        sendNotification(
          targetId,
          'Permohonan Cuti Bawahan Membutuhkan Pertimbangan',
          `Bawahan Anda (${permohonan.namaPegawai}) mengajukan cuti (${permohonanId}). Telah lolos verifikasi HR dan menunggu pertimbangan Anda.`,
          'WARNING',
          permohonanId
        );
      }
    }
  };

  // Process 2: Pertimbangan Atasan Langsung
  const processAtasanLangsungApproval = (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    if (!permohonan) return;

    const isPlhAct = currentUser.role !== 'ATASAN_LANGSUNG' && (isCurrentUserPlhAtasanLangsung || isCurrentUserPlhWakadilmilti || isCurrentUserPlhKadilmilti);

    const atasanApproval: TanggapanApproval = {
      olehPegawaiId: currentUser.id,
      namaPegawai: currentUser.nama,
      jabatan: currentUser.jabatan,
      isPlh: isPlhAct,
      plhJabatanText: isPlhAct ? 'Plh. Atasan Langsung' : undefined,
      level: 'ATASAN_LANGSUNG',
      keputusan,
      catatan,
      tanggalAction: new Date().toLocaleString('id-ID')
    };

    let nextStatus: StatusPengajuan = permohonan.status;
    if (keputusan === 'SETUJU' || keputusan === 'SETUJU_PERUBAHAN' || keputusan === 'TANGGUHKAN') {
      // Sesuai PP & Peraturan BKN 24/2017 jo. 7/2021:
      // Pertimbangan Atasan Langsung (termasuk usulan TANGGUHKAN) tetap diteruskan ke Kadilmilti untuk keputusan & TTD final
      nextStatus = 'MENUNGGU_KADILMILTI';
    } else {
      nextStatus = 'DITOLAK';
    }

    setPermohonanList(prev => prev.map(p => {
      if (p.id === permohonanId) {
        return {
          ...p,
          status: nextStatus,
          persetujuanAtasanLangsung: atasanApproval
        };
      }
      return p;
    }));

    if (dbSyncConfig.autoSync) {
      syncPermohonanStatusToMySQL({
        permohonanId,
        status: nextStatus,
        keputusan,
        catatan,
        approverId: currentUser.id,
        level: 'ATASAN_LANGSUNG'
      }).catch(() => {});
    }

    addLog('Persetujuan Atasan Langsung', `${isPlhAct ? '[Plh. Atasan Langsung] ' : ''}${currentUser.nama} memproses ${permohonanId}: ${keputusan} -> Status: ${nextStatus}`);

    // Notify Pemohon
    sendNotification(
      permohonan.pegawaiId,
      `Pertimbangan ${isPlhAct ? 'Plh. Atasan Langsung' : 'Atasan Langsung'}: ${keputusan}`,
      keputusan === 'TANGGUHKAN'
        ? `${isPlhAct ? 'Plh. Atasan Langsung' : 'Atasan Langsung Anda'} (${currentUser.nama}) mengusulkan PENANGGUHAN pada permohonan (${permohonanId}) dan meneruskannya ke Kadilmilti untuk keputusan final.`
        : `${isPlhAct ? 'Plh. Atasan Langsung' : 'Atasan Langsung Anda'} (${currentUser.nama}) telah memberikan pertimbangan pada permohonan (${permohonanId}). Status saat ini: ${nextStatus}.`,
      keputusan === 'SETUJU' || keputusan === 'SETUJU_PERUBAHAN' ? 'INFO' : keputusan === 'TANGGUHKAN' ? 'WARNING' : 'DANGER',
      permohonanId
    );

    // Notify Kadilmilti (Atasan Paling Tinggi) if forwarded to Stage 3
    if (nextStatus === 'MENUNGGU_KADILMILTI') {
      const kadilmilti = pegawaiList.find(p => p.role === 'KADILMILTI');
      if (kadilmilti && kadilmilti.id !== currentUser.id) {
        sendNotification(
          kadilmilti.id,
          keputusan === 'TANGGUHKAN'
            ? 'Permohonan Cuti (Usulan Penangguhan Atasan) Menunggu Keputusan Kadilmilti'
            : 'Permohonan Cuti Membutuhkan Keputusan Kadilmilti',
          keputusan === 'TANGGUHKAN'
            ? `Permohonan cuti a.n. ${permohonan.namaPegawai} (${permohonanId}) diusulkan DITANGGUHKAN oleh Atasan Langsung dan menunggu pengesahan/keputusan final serta TTD Kadilmilti.`
            : `Permohonan cuti a.n. ${permohonan.namaPegawai} (${permohonanId}) telah disetujui Atasan Langsung dan siap diputuskan.`,
          'WARNING',
          permohonanId
        );
      }
    }
  };

  // Process 3: Keputusan Kadilmilti (Atasan Paling Tinggi)
  const processKadilmiltiDecision = (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    if (!permohonan) return;

    const isPlhAct = currentUser.role !== 'KADILMILTI' && isCurrentUserPlhKadilmilti;

    const kadilmiltiApproval: TanggapanApproval = {
      olehPegawaiId: currentUser.id,
      namaPegawai: currentUser.nama,
      jabatan: currentUser.jabatan,
      isPlh: isPlhAct,
      plhJabatanText: isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : undefined,
      level: 'KADILMILTI',
      keputusan,
      catatan,
      tanggalAction: new Date().toLocaleString('id-ID')
    };

    let nextStatus: StatusPengajuan;
    if (keputusan === 'SETUJU') {
      nextStatus = 'DISETUJUI';
    } else if (keputusan === 'SETUJU_PERUBAHAN') {
      nextStatus = 'DISETUJUI_DENGAN_PERUBAHAN';
    } else if (keputusan === 'TANGGUHKAN') {
      nextStatus = 'DITANGGUHKAN';
    } else {
      nextStatus = 'DITOLAK';
    }

    // Update Permohonan
    setPermohonanList(prev => prev.map(p => {
      if (p.id === permohonanId) {
        return {
          ...p,
          status: nextStatus,
          keputusanKadilmilti: kadilmiltiApproval
        };
      }
      return p;
    }));

    if (dbSyncConfig.autoSync) {
      syncPermohonanStatusToMySQL({
        permohonanId,
        status: nextStatus,
        keputusan,
        catatan,
        approverId: currentUser.id,
        level: 'KADILMILTI'
      }).catch(() => {});
    }

    // If approved, update user's leave balance terpakai (HANYA UNTUK CUTI TAHUNAN SESUAI PERATURAN BKN NO. 7/2021)
    if (permohonan.jenisCuti === 'CUTI_TAHUNAN') {
      if (nextStatus === 'DISETUJUI' || nextStatus === 'DISETUJUI_DENGAN_PERUBAHAN') {
        if (permohonan.status !== 'DISETUJUI' && permohonan.status !== 'DISETUJUI_DENGAN_PERUBAHAN') {
          setPegawaiList(prev => prev.map(p => {
            if (p.id === permohonan.pegawaiId) {
              return {
                ...p,
                kuotaCuti: {
                  ...p.kuotaCuti,
                  terpakai: p.kuotaCuti.terpakai + permohonan.jumlahHari
                }
              };
            }
            return p;
          }));
          if (currentUser.id === permohonan.pegawaiId) {
            setCurrentUser(prev => ({
              ...prev,
              kuotaCuti: {
                ...prev.kuotaCuti,
                terpakai: prev.kuotaCuti.terpakai + permohonan.jumlahHari
              }
            }));
          }
        }
      } else if ((permohonan.status === 'DISETUJUI' || permohonan.status === 'DISETUJUI_DENGAN_PERUBAHAN') && (nextStatus === 'DITOLAK' || nextStatus === 'DITANGGUHKAN')) {
        // If was previously approved and now rejected/suspended, restore terpakai
        const restoredCount = permohonan.jumlahHari;
        setPegawaiList(prev => prev.map(p => {
          if (p.id === permohonan.pegawaiId) {
            return {
              ...p,
              kuotaCuti: {
                ...p.kuotaCuti,
                terpakai: Math.max(0, p.kuotaCuti.terpakai - restoredCount)
              }
            };
          }
          return p;
        }));
        if (currentUser.id === permohonan.pegawaiId) {
          setCurrentUser(prev => ({
            ...prev,
            kuotaCuti: {
              ...prev.kuotaCuti,
              terpakai: Math.max(0, prev.kuotaCuti.terpakai - restoredCount)
            }
          }));
        }
      }
    }

    addLog('Keputusan Kadilmilti', `${isPlhAct ? '[Plh. Kadilmilti] ' : ''}${currentUser.nama} memutuskan ${permohonanId}: ${nextStatus}`);

    // Notify Pemohon REAL-TIME!
    sendNotification(
      permohonan.pegawaiId,
      `KEPUTUSAN FINAL ${isPlhAct ? 'PLH. KADILMILTI' : 'KADILMILTI'}: ${(nextStatus || '').replace(/_/g, ' ')}`,
      nextStatus.includes('DISETUJUI')
        ? `Permohonan Cuti Anda (${permohonanId}) telah mendapatkan Keputusan Resmi dari ${isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : 'Kepala Pengadilan Militer Tinggi'}. Surat Izin Cuti siap dicetak!`
        : `Permohonan Cuti Anda (${permohonanId}) telah diputuskan & ditandatangani oleh ${isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : 'Kepala Pengadilan Militer Tinggi'} dengan status: ${(nextStatus || '').replace(/_/g, ' ')}.`,
      nextStatus.includes('DISETUJUI') ? 'SUCCESS' : nextStatus === 'DITANGGUHKAN' ? 'WARNING' : 'DANGER',
      permohonanId
    );
  };

  // Pembatalan Permohonan Cuti oleh Pemohon
  const cancelPermohonan = (permohonanId: string, alasanBatal?: string) => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    if (!permohonan) return;

    const previousStatus = permohonan.status;

    setPermohonanList(prev => prev.map(p => {
      if (p.id === permohonanId) {
        return {
          ...p,
          status: 'DIBATALKAN' as StatusPengajuan,
          alasanBatal: alasanBatal || 'Dibatalkan oleh Pemohon'
        };
      }
      return p;
    }));

    if (dbSyncConfig.autoSync) {
      syncPermohonanStatusToMySQL({
        permohonanId,
        status: 'DIBATALKAN',
        catatan: alasanBatal || 'Dibatalkan oleh Pemohon',
        approverId: currentUser.id,
        level: 'PEMOHON'
      }).catch(() => {});
    }

    // If the request was previously approved (DISETUJUI / DISETUJUI_DENGAN_PERUBAHAN), restore the quota by reducing terpakai HANYA untuk CUTI_TAHUNAN
    if (permohonan.jenisCuti === 'CUTI_TAHUNAN' && (previousStatus === 'DISETUJUI' || previousStatus === 'DISETUJUI_DENGAN_PERUBAHAN')) {
      const restoredCount = permohonan.jumlahHari;
      setPegawaiList(prev => prev.map(p => {
        if (p.id === permohonan.pegawaiId) {
          return {
            ...p,
            kuotaCuti: {
              ...p.kuotaCuti,
              terpakai: Math.max(0, p.kuotaCuti.terpakai - restoredCount)
            }
          };
        }
        return p;
      }));
      if (currentUser.id === permohonan.pegawaiId) {
        setCurrentUser(prev => ({
          ...prev,
          kuotaCuti: {
            ...prev.kuotaCuti,
            terpakai: Math.max(0, prev.kuotaCuti.terpakai - restoredCount)
          }
        }));
      }
    }

    addLog('Pembatalan Cuti', `Permohonan ${permohonanId} (${permohonan.nomorSurat}) DIBATALKAN oleh ${currentUser.nama}`);

    // Notify Pemohon
    sendNotification(
      permohonan.pegawaiId,
      'Permohonan Cuti Berhasil Dibatalkan',
      `Permohonan cuti Anda (No. Surat: ${permohonan.nomorSurat}) telah DIBATALKAN. Kuota cuti Anda tetap utuh / tidak berkurang.`,
      'INFO',
      permohonanId
    );

    // Notify HR
    const hrUsers = pegawaiList.filter(p => p.role === 'HR');
    hrUsers.forEach(hr => {
      sendNotification(
        hr.id,
        'Permohonan Cuti Dibatalkan Pemohon',
        `Permohonan cuti No. ${permohonan.nomorSurat} a.n. ${permohonan.namaPegawai} telah DIBATALKAN oleh pemohon.`,
        'INFO',
        permohonanId
      );
    });
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, dibaca: true } : n));
  };

  const markAllNotificationsAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, dibaca: true })));
  };

  const resetToDefaultData = () => {
    localStorage.removeItem('dilmilti_pegawai');
    localStorage.removeItem('dilmilti_permohonan');
    localStorage.removeItem('dilmilti_notifikasi');
    localStorage.removeItem('dilmilti_logs');
    localStorage.removeItem('dilmilti_plh_delegations');
    localStorage.removeItem('dilmilti_numbering_config');
    localStorage.removeItem('dilmilti_instansi_config');
    const defaultPeg = ensureDefaultCredentials(INITIAL_PEGAWAI);
    setPegawaiList(defaultPeg);
    setPermohonanList(INITIAL_PERMOHONAN);
    setNotifications(INITIAL_NOTIFIKASI);
    setPlhDelegations(INITIAL_PLH_DELEGATIONS);
    setNumberingConfig(INITIAL_NUMBERING_CONFIG);
    setInstansiConfig(INITIAL_INSTANSI_CONFIG);
    setActivityLogs([]);
    setCurrentUser(defaultPeg[5] || defaultPeg[0]); // Default to HR
  };

  const clearCacheAndUseLocalhost = useCallback(async (): Promise<{ success: boolean; message: string }> => {
    // 1. Clear all localStorage cache keys
    localStorage.removeItem('dilmilti_pegawai');
    localStorage.removeItem('dilmilti_permohonan');
    localStorage.removeItem('dilmilti_notifikasi');
    localStorage.removeItem('dilmilti_logs');
    localStorage.removeItem('dilmilti_plh_delegations');
    localStorage.removeItem('dilmilti_numbering_config');
    localStorage.removeItem('dilmilti_instansi_config');
    localStorage.removeItem('dilmilti_current_user_id');
    localStorage.removeItem('dilmilti_logged_in');

    // 2. Set default production/local API URL
    updateDbSyncConfig({
      apiUrl: 'https://cuti.dilmilti-makassar.go.id/api.php',
      host: '127.0.0.1',
      database: 'db_cuti_dilmilti5',
      autoSync: true
    });

    setIsDbSyncing(true);
    try {
      const connStatus = await testDatabaseConnection('https://cuti.dilmilti-makassar.go.id/api.php');
      if (connStatus.isConnected) {
        const pullRes = await pullFromMySQLDatabase();
        return {
          success: pullRes.success,
          message: pullRes.success
            ? 'Cache berhasil dibersihkan dan data berhasil dimuat murni dari database MySQL localhost!'
            : 'Koneksi MySQL terhubung, namun gagal mengambil data: ' + pullRes.message
        };
      } else {
        return {
          success: false,
          message: 'Cache lokal dibersihkan. Gagal terhubung ke http://localhost/cuti-dilmilti/api.php. Pastikan XAMPP (Apache & MySQL) aktif dan file api.php sudah diletakkan di folder C:\\xampp\\htdocs\\cuti-dilmilti\\'
        };
      }
    } catch (e: any) {
      return {
        success: false,
        message: 'Error koneksi database: ' + (e.message || 'Gagal menghubungi localhost')
      };
    } finally {
      setIsDbSyncing(false);
    }
  }, [testDatabaseConnection, pullFromMySQLDatabase, updateDbSyncConfig]);

  return (
    <AppContext.Provider value={{
      currentUser,
      setCurrentUser: handleSetCurrentUser,
      isLoggedIn,
      setIsLoggedIn,
      logout,
      pegawaiList,
      permohonanList,
      notifications,
      activityLogs,
      plhDelegations,
      numberingConfig,
      updateNumberingConfig,
      instansiConfig,
      updateInstansiConfig,
      backupDatabase,
      restoreDatabase,
      activeToast,
      setActiveToast,
      dbStatus,
      isDbSyncing,
      dbSyncConfig,
      updateDbSyncConfig,
      testDatabaseConnection,
      pullFromMySQLDatabase,
      pushToMySQLDatabase,
      initMySQLDatabase,
      addPegawai,
      updatePegawai,
      deletePegawai,
      addPlhDelegation,
      updatePlhDelegation,
      deletePlhDelegation,
      togglePlhDelegationStatus,
      isCurrentUserPlhKadilmilti,
      isCurrentUserPlhWakadilmilti,
      isCurrentUserPlhAtasanLangsung,
      submitPermohonan,
      processPlhApproval,
      processHrVerification,
      processAtasanLangsungApproval,
      processKadilmiltiDecision,
      cancelPermohonan,
      markNotificationAsRead,
      markAllNotificationsAsRead,
      resetToDefaultData,
      clearCacheAndUseLocalhost
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
