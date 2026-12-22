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
  InstansiConfig,
  AuditTrailEntry,
  JenisAksiPembatalan,
  MetadataPenangguhan,
  PengajuanPembatalan,
  NotificationEventKey,
  NotificationChannelConfig,
  NotificationDispatchLog,
  RincianPotongKuota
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
  isHrRole,
  isHrAuthorizedForPermohonan,
  isKadilmiltiRole,
  isApprovedFinal,
  isPendingStatus,
  isQuotaCurrentlyDeducted,
  hasActiveCancellationRequest,
  resolveApplicantScope
} from '../utils/approvalUtils';
import {
  allocateFifoDeduction,
  computeAnnualLeaveBalance,
  rollbackFifoDeduction,
  formatFifoDeductionText,
  normalizeKuotaCutiForSave
} from '../utils/leaveBalanceUtils';
import {
  buildCancelledByMetadata,
  buildStructuredAuditEntry,
  formatWitaAuditTimestamp,
  isInactivePermohonan,
  validateCancellationTransition,
  validateForwardWorkflowTransition
} from '../utils/cancellationStateMachine';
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
  savePermohonanToServer,
  updatePermohonanOnServer,
  cancelPermohonanOnServer,
  fetchPermohonanFromServer,
  savePegawaiToServer,
  fetchPegawaiFromServer,
  SavePermohonanResult,
  syncPermohonanStatusToMySQL,
  syncPlhDelegationToMySQL,
  deletePlhDelegationFromMySQL,
  syncConfigToMySQL
} from '../services/apiService';
import {
  loadNotificationConfig,
  saveNotificationConfig,
  dispatchTieredNotification
} from '../services/notificationService';
import { triggerFonnteDispatch } from '../services/fonnteService';
import { buildStageRecipients, resolveScopedRelationsForPermohonan } from '../utils/fonnteRouting';
import { isValidWhatsAppNumber, normalizeWhatsAppNumber } from '../utils/phoneUtils';
import { clearPendingLoginRedirect } from '../utils/deepLink';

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
  applyServerBackupRestore: (restoredData: {
    permohonan?: PermohonanCuti[];
    pegawai?: Pegawai[];
    instansiConfig?: Partial<InstansiConfig>;
    numberingConfig?: Partial<NumberingFormatConfig>;
    plhDelegations?: PlhDelegation[];
  }, auditEntry?: LogAktivitas) => void;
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
  submitPermohonan: (data: Omit<PermohonanCuti, 'id' | 'nomorSurat' | 'status' | 'tanggalPengajuan'>) => Promise<SavePermohonanResult>;
  syncPermohonanFromServer: () => Promise<{ success: boolean; count: number; backend?: string; message: string }>;
  processPlhApproval: (permohonanId: string, disetujui: boolean, catatan: string) => void;
  processHrVerification: (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => void;
  processAtasanLangsungApproval: (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => void;
  processKadilmiltiDecision: (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => void;
  cancelPermohonan: (permohonanId: string, alasanBatal?: string) => { success: boolean; message: string };
  requestCancellationOrSuspension: (permohonanId: string, jenis: JenisAksiPembatalan, alasan: string) => { success: boolean; message: string };
  processCancellationWorkflow: (permohonanId: string, disetujui: boolean, catatan: string) => { success: boolean; message: string };
  hrAdminCancelOrCorrect: (permohonanId: string, alasan: string, mode: 'BATALKAN' | 'KOREKSI_CATATAN') => { success: boolean; message: string };
  atasanRecommendCancellation: (permohonanId: string, alasan: string) => { success: boolean; message: string };
  kadilmiltiRevokePermohonan: (permohonanId: string, hasil: 'DIBATALKAN' | 'DITANGGUHKAN', alasan: string) => { success: boolean; message: string };
  voidOrArchivePermohonan: (permohonanId: string, target: 'VOID' | 'ARCHIVED', alasan: string) => { success: boolean; message: string };
  
  // Notifications
  notificationConfig: NotificationChannelConfig;
  notificationDispatchLogs: NotificationDispatchLog[];
  updateNotificationConfig: (patch: Partial<NotificationChannelConfig>) => void;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  deleteNotification: (id: string) => void;
  testNotificationChannel: () => Promise<{ success: boolean; message: string }>;

  // Activity Log helper
  addLog: (aksi: string, detail: string) => void;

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
      satkerId: raw.satkerId || raw.satker_id || undefined,
      hrScope: raw.hrScope || raw.hr_scope || undefined,
      ttdDigitalUrl: raw.ttdDigitalUrl || raw.ttd_digital_url || null,
      stempelDigitalUrl: raw.stempelDigitalUrl || raw.stempel_digital_url || null,
      kuotaCuti: raw.kuotaCuti && typeof raw.kuotaCuti.tahunIni === 'number' 
        ? {
            ...raw.kuotaCuti,
            terpakai: typeof raw.kuotaCuti.terpakai === 'number' ? raw.kuotaCuti.terpakai : 0,
            ...(typeof raw.kuotaCuti.terpakaiN1 === 'number' ? { terpakaiN1: raw.kuotaCuti.terpakaiN1 } : {}),
            ...(typeof raw.kuotaCuti.terpakaiN === 'number' ? { terpakaiN: raw.kuotaCuti.terpakaiN } : {}),
            ...(raw.kuotaCuti.skPenangguhan ? { skPenangguhan: raw.kuotaCuti.skPenangguhan } : {})
          }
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

const mergeAuditTrailEntries = (a: AuditTrailEntry[] = [], b: AuditTrailEntry[] = []): AuditTrailEntry[] => {
  const map = new Map<string, AuditTrailEntry>();
  for (const entry of [...a, ...b]) {
    if (!entry) continue;
    const key = entry.id || `${entry.waktu || ''}|${entry.aksi || ''}|${entry.olehPegawaiId || ''}`;
    if (!map.has(key)) map.set(key, entry);
  }
  return Array.from(map.values());
};

const getPermohonanStatusRank = (item: Partial<PermohonanCuti>): number => {
  const s = String(item.status || '').toUpperCase();
  if (s === 'DRAFT') return 0;
  if (s === 'MENUNGGU_VERIFIKASI_HR') return 1;
  if (s === 'MENUNGGU_ATASAN_LANGSUNG') return 2;
  if (s === 'MENUNGGU_KADILMILTI') return 3;
  if (['DISETUJUI', 'DISETUJUI_DENGAN_PERUBAHAN', 'DITANGGUHKAN', 'DITOLAK', 'DIBATALKAN'].includes(s)) {
    return item.keputusanKadilmilti ? 5 : 4;
  }
  return 1;
};

const mergePermohonanLists = (
  localList: PermohonanCuti[],
  serverList: PermohonanCuti[]
): PermohonanCuti[] => {
  const map = new Map<string, PermohonanCuti>();
  const addOrMerge = (item: PermohonanCuti) => {
    if (!item || !item.id) return;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
      return;
    }
    const existingTime = Date.parse((existing as any).updatedAt || (existing as any).serverSavedAt || existing.tanggalPengajuan || '') || 0;
    const incomingTime = Date.parse((item as any).updatedAt || (item as any).serverSavedAt || item.tanggalPengajuan || '') || 0;
    const existingRank = getPermohonanStatusRank(existing);
    const incomingRank = getPermohonanStatusRank(item);
    const preferIncoming =
      incomingTime > existingTime ||
      (incomingTime === existingTime && incomingRank >= existingRank) ||
      incomingRank > existingRank;

    const merged: PermohonanCuti = {
      ...(preferIncoming ? existing : item),
      ...(preferIncoming ? item : existing),
      verifikasiHr: item.verifikasiHr || existing.verifikasiHr,
      persetujuanAtasanLangsung: item.persetujuanAtasanLangsung || existing.persetujuanAtasanLangsung,
      keputusanKadilmilti: item.keputusanKadilmilti || existing.keputusanKadilmilti,
      plhPersetujuan: item.plhPersetujuan || existing.plhPersetujuan,
      metadataPenangguhan: item.metadataPenangguhan || existing.metadataPenangguhan,
      rekomendasiBatalAtasan: item.rekomendasiBatalAtasan || existing.rekomendasiBatalAtasan,
      pengajuanPembatalan: item.pengajuanPembatalan || existing.pengajuanPembatalan,
      alasanBatal: item.alasanBatal || existing.alasanBatal,
      auditTrail: mergeAuditTrailEntries(existing.auditTrail || [], item.auditTrail || [])
    };
    map.set(item.id, merged);
  };

  for (const l of localList) addOrMerge(l);
  for (const s of serverList) addOrMerge(s);

  return Array.from(map.values()).sort((a, b) => {
    const ta = Date.parse(a.tanggalPengajuan || (a as any).serverSavedAt || '') || 0;
    const tb = Date.parse(b.tanggalPengajuan || (b as any).serverSavedAt || '') || 0;
    if (tb !== ta) return tb - ta;
    return String(b.id || '').localeCompare(String(a.id || ''));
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
    clearPendingLoginRedirect();
    try {
      localStorage.removeItem('dilmilti_logged_in');
      localStorage.removeItem('dilmilti_current_user_id');
      if (
        typeof window !== 'undefined' &&
        /^\/(login|verifikasi|pertimbangan|keputusan|persetujuan)(\/|$)/i.test(window.location.pathname)
      ) {
        window.history.replaceState(null, '', '/');
      }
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
  const [notificationConfig, setNotificationConfig] = useState<NotificationChannelConfig>(() => loadNotificationConfig());
  const [notificationDispatchLogs, setNotificationDispatchLogs] = useState<NotificationDispatchLog[]>(() => {
    return safeJsonParse<NotificationDispatchLog[]>('dilmilti_notification_logs', []);
  });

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

  const lastServerSyncRef = React.useRef<number>(0);

  const syncPermohonanFromServer = useCallback(async (force: boolean = false) => {
    const now = Date.now();
    if (!force && now - lastServerSyncRef.current < 2500) {
      return { success: true, count: 0, message: 'Sinkronisasi dilewati (baru saja disinkronkan).' };
    }
    lastServerSyncRef.current = now;
    try {
      const result = await fetchPermohonanFromServer();
      if (result.success) {
        if (result.permohonan.length > 0) {
          setPermohonanList(prev => {
            const enriched = enrichPermohonanList(result.permohonan, pegawaiList, [], prev);
            return mergePermohonanLists(prev, enriched);
          });
        }
        return {
          success: true,
          count: result.permohonan.length,
          backend: result.backend,
          message: result.message || 'Data permohonan tersinkron dari server.'
        };
      }
      return {
        success: false,
        count: 0,
        message: result.message || 'Gagal menyinkronkan permohonan dari server.'
      };
    } catch (err: any) {
      return {
        success: false,
        count: 0,
        message: 'Gagal menyinkronkan permohonan dari server: ' + (err?.message || 'Error')
      };
    }
  }, [pegawaiList]);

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
          setPermohonanList(prev => {
            const enriched = enrichPermohonanList(result.permohonan!, activePegawaiList, result.logs || [], prev);
            return mergePermohonanLists(prev, enriched);
          });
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

      // Always pull from persistent server storage too (ensures HP -> Server -> PC sync)
      const storageSync = await syncPermohonanFromServer(true);
      if (result.success) return result;
      if (storageSync.success) {
        return {
          success: true,
          message: `Berhasil menyinkronkan ${storageSync.count} permohonan cuti dari penyimpanan server.`
        };
      }
      return result;
    } finally {
      setIsDbSyncing(false);
    }
  }, [pegawaiList, syncPermohonanFromServer]);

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

  // Initial connection check on app load - Auto connect & auto pull from server / phpMyAdmin
  useEffect(() => {
    let isMounted = true;
    const autoBootstrapDb = async () => {
      try {
        const status = await testDbConnection();
        if (isMounted) {
          setDbStatus(status);
        }

        // Sync updated pegawai WhatsApp numbers from server store (HP <-> PC)
        const serverPegawaiRes = await fetchPegawaiFromServer();
        if (serverPegawaiRes.success && serverPegawaiRes.pegawai.length > 0 && isMounted) {
          setPegawaiList(prev => {
            const serverMap = new Map(serverPegawaiRes.pegawai.map(sp => [sp.id, sp]));
            const merged = prev.map(p => {
              const sp = serverMap.get(p.id);
              if (!sp) return p;
              return {
                ...p,
                ...sp,
                noHp: sp.noHp !== undefined ? sp.noHp : p.noHp
              };
            });
            for (const sp of serverPegawaiRes.pegawai) {
              if (!merged.some(m => m.id === sp.id)) merged.push(sp);
            }
            const processed = ensureDefaultCredentials(merged);
            try {
              const savedUserId = localStorage.getItem('dilmilti_current_user_id');
              if (savedUserId) {
                const found = processed.find(u => u.id === savedUserId);
                if (found) setCurrentUser(found);
              }
            } catch {
              // ignore
            }
            return processed;
          });
        }

        // Always pull latest permohonan from persistent server storage first (HP -> Server -> PC)
        const serverSync = await fetchPermohonanFromServer();
        if (serverSync.success && serverSync.permohonan.length > 0 && isMounted) {
          setPermohonanList(prev => {
            const enriched = enrichPermohonanList(serverSync.permohonan, pegawaiList, [], prev);
            return mergePermohonanLists(prev, enriched);
          });
        }

        if (isMounted && status.isConnected && status.connectionType !== 'SERVER_STORAGE') {
          // Automatically pull full live data from phpMyAdmin/MySQL if connected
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
              } catch {
                // ignore
              }
            }
            if (pullRes.permohonan && pullRes.permohonan.length > 0) {
              setPermohonanList(prev => {
                const enriched = enrichPermohonanList(pullRes.permohonan!, activePegawaiList, pullRes.logs || [], prev);
                return mergePermohonanLists(prev, enriched);
              });
            }
            if (pullRes.plh && pullRes.plh.length > 0) {
              const enrichedPlh = enrichPlhDelegations(pullRes.plh, activePegawaiList);
              setPlhDelegations(enrichedPlh);
            }
            if (pullRes.numbering) setNumberingConfig(pullRes.numbering);
            if (pullRes.instansi) setInstansiConfig(pullRes.instansi);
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

  // Re-sync permohonan from server on login and when browser tab regains focus
  useEffect(() => {
    if (isLoggedIn) {
      syncPermohonanFromServer(true).catch(() => {});
    }
  }, [isLoggedIn, currentUser.id, syncPermohonanFromServer]);

  useEffect(() => {
    const handleFocus = () => {
      syncPermohonanFromServer(false).catch(() => {});
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncPermohonanFromServer(false).catch(() => {});
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [syncPermohonanFromServer]);

  // Sync to LocalStorage (tanpa auto-reset atau overwrite data saat start)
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

  useEffect(() => {
    saveNotificationConfig(notificationConfig);
  }, [notificationConfig]);

  useEffect(() => {
    try {
      localStorage.setItem('dilmilti_notification_logs', JSON.stringify(notificationDispatchLogs.slice(0, 60)));
    } catch {
      // Ignore quota errors
    }
  }, [notificationDispatchLogs]);

  const updateNotificationConfig = useCallback((patch: Partial<NotificationChannelConfig>) => {
    setNotificationConfig(prev => ({
      ...prev,
      ...patch,
      events: patch.events ? { ...prev.events, ...patch.events } : prev.events
    }));
  }, []);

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

  const applyServerBackupRestore = useCallback((
    restoredData: {
      permohonan?: PermohonanCuti[];
      pegawai?: Pegawai[];
      instansiConfig?: Partial<InstansiConfig>;
      numberingConfig?: Partial<NumberingFormatConfig>;
      plhDelegations?: PlhDelegation[];
    },
    auditEntry?: LogAktivitas
  ) => {
    if (Array.isArray(restoredData.pegawai) && restoredData.pegawai.length > 0) {
      setPegawaiList(prev => {
        const prevMap = new Map<string, Pegawai>(prev.map(p => [p.id, p]));
        const merged = restoredData.pegawai!.map(rp => {
          const existing = prevMap.get(rp.id);
          return {
            ...rp,
            password: rp.password || existing?.password || 'password123'
          } as Pegawai;
        });
        return ensureDefaultCredentials(merged);
      });
    }
    if (Array.isArray(restoredData.permohonan)) {
      setPermohonanList(restoredData.permohonan);
    }
    if (restoredData.instansiConfig && Object.keys(restoredData.instansiConfig).length > 0) {
      setInstansiConfig(prev => ({ ...prev, ...restoredData.instansiConfig }));
    }
    if (restoredData.numberingConfig && Object.keys(restoredData.numberingConfig).length > 0) {
      setNumberingConfig(prev => ({ ...prev, ...restoredData.numberingConfig }));
    }
    if (Array.isArray(restoredData.plhDelegations)) {
      setPlhDelegations(restoredData.plhDelegations);
    }
    if (auditEntry) {
      setActivityLogs(prev => [auditEntry, ...prev]);
    } else {
      addLog('Restore Backup JSON Terverifikasi', 'Berhasil memulihkan data terverifikasi dari paket backup JSON.');
    }
  }, []);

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

    // Send Realtime Notification (in-app)
    sendNotification(
      data.plhPegawaiId,
      `Penunjukan Sebagai Plh ${data.jabatanTarget}`,
      `Anda resmi ditunjuk sebagai Pelaksana Harian (Plh) ${data.jabatanTarget} (${data.pejabatDefinitifNama}) untuk periode ${data.tanggalMulai} s/d ${data.tanggalSelesai}.`,
      'WARNING'
    );

    // Explicit PLH delegation WhatsApp dispatch (separated from leave submission SUBMITTED stage)
    const official = pegawaiList.find(p => p.id === data.pejabatDefinitifId);
    const plhOfficer = pegawaiList.find(p => p.id === data.plhPegawaiId);
    if (plhOfficer) {
      const appScope = official
        ? resolveApplicantScope(
            {
              pegawaiId: official.id,
              unitBagian: official.unitBagian,
              satkerId: official.satkerId
            } as PermohonanCuti,
            official
          )
        : { scope: 'DILMILTI_V' as const, satkerId: 'DILMILTI_V', escalatedToDilmilti: false };
      const startMs = Date.parse(data.tanggalMulai);
      const endMs = Date.parse(data.tanggalSelesai);
      const dayCount =
        !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs
          ? Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1
          : 1;
      const syntheticDelegationPermohonan: PermohonanCuti = {
        id: newId,
        nomorSurat: `PLH-${newId}`,
        pegawaiId: data.pejabatDefinitifId,
        namaPegawai: data.pejabatDefinitifNama,
        nipNrp: official?.nipNrp || '-',
        pangkatGolongan: official?.pangkatGolongan || '-',
        jabatan: data.pejabatDefinitifJabatan,
        unitBagian: official?.unitBagian || 'Pimpinan',
        satkerId: appScope.satkerId,
        scope: appScope.scope,
        escalatedToDilmilti: appScope.escalatedToDilmilti,
        jenisCuti: 'CUTI_TAHUNAN',
        alasanCuti: data.alasanPenunjukan,
        tanggalMulai: data.tanggalMulai,
        tanggalSelesai: data.tanggalSelesai,
        jumlahHari: dayCount,
        alamatSelamaCuti: '-',
        noHpSelamaCuti: official?.noHp || '',
        status: 'MENUNGGU_KADILMILTI',
        tanggalPengajuan: new Date().toISOString().slice(0, 10),
        plhPegawaiId: plhOfficer.id,
        plhNama: plhOfficer.nama,
        plhNipNrp: plhOfficer.nipNrp,
        plhJabatan: plhOfficer.jabatan
      };
      triggerFonnteDispatch({
        event: 'KONFIRMASI_PLH',
        stage: 'PLH_ASSIGNED',
        explicitPlhAction: true,
        permohonan: syntheticDelegationPermohonan,
        recipients: [
          {
            id: plhOfficer.id,
            nama: plhOfficer.nama,
            role: plhOfficer.role,
            recipientRole: 'PLH',
            noHp: plhOfficer.noHp,
            hrScope: plhOfficer.hrScope,
            satkerId: plhOfficer.satkerId
          }
        ],
        applicantScope: appScope.scope,
        applicantSatkerId: appScope.satkerId,
        escalatedToDilmilti: appScope.escalatedToDilmilti,
        idempotencyKey: `${newId}:PLH_ASSIGNED`,
        statusLabel: `PENUNJUKAN PLH ${data.jabatanTarget}`,
        pejabatNama: currentUser.nama,
        catatan: `Penunjukan Plh ${data.jabatanTarget} (${data.pejabatDefinitifNama}): ${data.alasanPenunjukan}`
      });
    }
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

  // Helper function to send real-time tiered notification (in-app + optional email/WhatsApp webhook)
  const sendNotification = (
    receiverId: string,
    judul: string,
    pesan: string,
    tipe: 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER',
    linkId?: string,
    opts?: { event?: NotificationEventKey; targetTab?: string; inAppOnly?: boolean }
  ) => {
    const eventKey = opts?.event;
    if (eventKey && notificationConfig.events && notificationConfig.events[eventKey] === false) {
      return;
    }

    const receiver = pegawaiList.find(p => p.id === receiverId);
    const waktu = new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
    const kanalTerkirim: Array<'in-app' | 'email' | 'whatsapp'> = notificationConfig.inAppEnabled ? ['in-app'] : [];

    const newNotif: NotificationItem = {
      id: 'NOTIF-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      pegawaiId: receiverId,
      judul,
      pesan,
      tipe,
      tanggal: waktu,
      dibaca: false,
      linkId,
      event: eventKey,
      targetTab: opts?.targetTab,
      kanalTerkirim
    };

    if (notificationConfig.inAppEnabled) {
      setNotifications(prev => [newNotif, ...prev]);
      // Only show active toast on UI if notification belongs to currently logged in user
      if (receiverId === currentUser.id) {
        setActiveToast(newNotif);
      }
    }

    const shouldDispatchExternal = Boolean(
      !opts?.inAppOnly &&
      eventKey &&
      (notificationConfig.emailEnabled || notificationConfig.whatsappEnabled)
    );
    const logId = 'DLOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000);

    if (eventKey) {
      const initialLog: NotificationDispatchLog = {
        id: logId,
        waktu,
        event: eventKey,
        penerimaNama: receiver?.nama || receiverId,
        penerimaId: receiverId,
        judul,
        linkId,
        inApp: notificationConfig.inAppEnabled ? 'terkirim' : 'nonaktif',
        email: notificationConfig.emailEnabled ? 'siaga' : 'nonaktif',
        whatsapp: notificationConfig.whatsappEnabled ? 'siaga' : 'nonaktif',
        catatan: shouldDispatchExternal
          ? 'Mengirim ke kanal eksternal opsional...'
          : 'Terkirim via kotak masuk in-app.'
      };
      setNotificationDispatchLogs(prev => [initialLog, ...prev].slice(0, 60));
    }

    if (shouldDispatchExternal && eventKey) {
      dispatchTieredNotification({
        event: eventKey,
        receiver: {
          id: receiverId,
          nama: receiver?.nama || receiverId,
          email: receiver?.email,
          noHp: receiver?.noHp,
          role: receiver?.role
        },
        notification: { judul, pesan, tipe, linkId },
        config: notificationConfig
      }).then(res => {
        setNotificationDispatchLogs(prev => prev.map(entry => (
          entry.id === logId
            ? { ...entry, email: res.emailStatus, whatsapp: res.whatsappStatus, catatan: res.note }
            : entry
        )));
        if (res.emailStatus === 'terkirim' || res.whatsappStatus === 'terkirim') {
          setNotifications(prev => prev.map(n => {
            if (n.id !== newNotif.id) return n;
            const nextChannels = [...(n.kanalTerkirim || [])];
            if (res.emailStatus === 'terkirim' && !nextChannels.includes('email')) nextChannels.push('email');
            if (res.whatsappStatus === 'terkirim' && !nextChannels.includes('whatsapp')) nextChannels.push('whatsapp');
            return { ...n, kanalTerkirim: nextChannels };
          }));
        }
      }).catch(() => {});
    }
  };

  // CRUD Pegawai
  const addPegawai = (data: Omit<Pegawai, 'id'>) => {
    const newId = 'P' + String(pegawaiList.length + 10).padStart(3, '0');
    const normalizedNoHp = data.noHp ? normalizeWhatsAppNumber(data.noHp) : '';
    const newPegawai: Pegawai = {
      ...data,
      id: newId,
      noHp: normalizedNoHp,
      kuotaCuti: normalizeKuotaCutiForSave(data.kuotaCuti)
    };
    setPegawaiList(prev => [...prev, newPegawai]);
    addLog('Tambah Personel', `Menambahkan pegawai baru: ${newPegawai.nama} (${newPegawai.nipNrp})`);

    // Persist to Node.js server store (guarantees updated noHp & kuota/SK across HP/PC & backend Fonnte)
    savePegawaiToServer(newPegawai).catch(() => {});

    // Auto-sync with MySQL phpMyAdmin if active
    if (dbSyncConfig.autoSync) {
      syncSinglePegawaiToMySQL(newPegawai).catch(() => {});
    }
  };

  const updatePegawai = (id: string, data: Partial<Pegawai>) => {
    const normalizedPatch: Partial<Pegawai> = {
      ...data,
      ...(data.noHp !== undefined ? { noHp: data.noHp ? normalizeWhatsAppNumber(data.noHp) : '' } : {}),
      ...(data.kuotaCuti ? { kuotaCuti: normalizeKuotaCutiForSave(data.kuotaCuti) } : {})
    };
    const existing = pegawaiList.find(p => p.id === id);
    const updatedPeg: Pegawai | undefined = existing ? { ...existing, ...normalizedPatch } : undefined;
    setPegawaiList(prev => prev.map(p => (p.id === id ? { ...p, ...normalizedPatch } : p)));
    if (currentUser.id === id) {
      setCurrentUser(prev => ({ ...prev, ...normalizedPatch }));
    }
    addLog('Edit Personel', `Memperbarui data pegawai ID: ${id}`);

    // Persist to Node.js server store so WhatsApp number & SK Penangguhan updates sync across devices
    if (updatedPeg) {
      savePegawaiToServer(updatedPeg).catch(() => {});
    }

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

  // Helper: buat entri audit trail terstruktur (zona waktu Asia/Makassar WITA)
  const createAuditEntry = (
    aksi: string,
    alasan: string,
    statusSebelum?: string,
    statusSesudah?: string,
    dampakKuota?: string
  ): AuditTrailEntry =>
    buildStructuredAuditEntry({
      actor: currentUser,
      aksi,
      alasan,
      statusSebelum,
      statusSesudah,
      dampakKuota
    });

  // Helper: pemotongan kuota cuti tahunan secara atomik FIFO (N-1 terlebih dahulu, lalu N) + simpan ke server
  const deductAnnualQuotaFifo = (pegawaiId: string, jumlahHari: number): RincianPotongKuota => {
    const target = pegawaiList.find(p => p.id === pegawaiId) || (currentUser.id === pegawaiId ? currentUser : undefined);
    const { nextKuota, rincian } = allocateFifoDeduction(target?.kuotaCuti, jumlahHari);
    if (target) {
      const updatedPeg: Pegawai = { ...target, kuotaCuti: nextKuota };
      setPegawaiList(prev => prev.map(p => (p.id === pegawaiId ? { ...p, kuotaCuti: nextKuota } : p)));
      if (currentUser.id === pegawaiId) {
        setCurrentUser(prev => ({ ...prev, kuotaCuti: nextKuota }));
      }
      savePegawaiToServer(updatedPeg).catch(() => {});
      if (dbSyncConfig.autoSync) {
        syncSinglePegawaiToMySQL(updatedPeg).catch(() => {});
      }
    }
    return rincian;
  };

  // Helper: pengembalian kuota cuti tahunan secara atomik ke bucket asal (N-1 & N) + simpan ke server
  const rollbackAnnualQuotaFifo = (pegawaiId: string, permohonan: PermohonanCuti): { dariN1: number; dariN: number } => {
    const target = pegawaiList.find(p => p.id === pegawaiId) || (currentUser.id === pegawaiId ? currentUser : undefined);
    const { nextKuota, returned } = rollbackFifoDeduction(
      target?.kuotaCuti,
      permohonan.jumlahHari,
      permohonan.rincianPotongKuota
    );
    if (target) {
      const updatedPeg: Pegawai = { ...target, kuotaCuti: nextKuota };
      setPegawaiList(prev => prev.map(p => (p.id === pegawaiId ? { ...p, kuotaCuti: nextKuota } : p)));
      if (currentUser.id === pegawaiId) {
        setCurrentUser(prev => ({ ...prev, kuotaCuti: nextKuota }));
      }
      savePegawaiToServer(updatedPeg).catch(() => {});
      if (dbSyncConfig.autoSync) {
        syncSinglePegawaiToMySQL(updatedPeg).catch(() => {});
      }
    }
    return returned;
  };

  // Helper: metadata penangguhan konsisten agar hak cuti tidak terpotong
  const buildSuspensionMeta = (
    p: PermohonanCuti,
    sumber: 'ATASAN_LANGSUNG' | 'KADILMILTI' | 'HR' | 'PEMOHON',
    catatan: string,
    opts?: { diusulkanOlehNama?: string; disahkanOlehNama?: string; tanggalPengesahan?: string }
  ): MetadataPenangguhan => {
    const yearN = p.tanggalMulai ? new Date(p.tanggalMulai).getFullYear() : new Date().getFullYear();
    return {
      tahunHakCuti: p.metadataPenangguhan?.tahunHakCuti || yearN,
      tahunN1: p.metadataPenangguhan?.tahunN1 ?? yearN - 1,
      catatanPenangguhan: catatan.trim() || p.metadataPenangguhan?.catatanPenangguhan || 'Ditangguhkan demi kepentingan dinas.',
      diusulkanOlehNama: opts?.diusulkanOlehNama ?? p.metadataPenangguhan?.diusulkanOlehNama ?? (p.persetujuanAtasanLangsung?.keputusan === 'TANGGUHKAN' ? p.persetujuanAtasanLangsung.namaPegawai : undefined),
      disahkanOlehNama: opts?.disahkanOlehNama ?? p.metadataPenangguhan?.disahkanOlehNama,
      tanggalPengesahan: opts?.tanggalPengesahan ?? p.metadataPenangguhan?.tanggalPengesahan,
      kuotaTerpotong: false,
      sumber
    };
  };

  // Submit Permohonan Cuti Baru oleh Pegawai (validasi lengkap sebelum membuat ID permanen CUTI-YYYY-NNN)
  const submitPermohonan = async (
    data: Omit<PermohonanCuti, 'id' | 'nomorSurat' | 'status' | 'tanggalPengajuan'>
  ): Promise<SavePermohonanResult> => {
    const cleanReason = String(data.alasanCuti || '').trim();
    const cleanAddress = String(data.alamatSelamaCuti || '').trim();
    const startStr = String(data.tanggalMulai || '').trim().slice(0, 10);
    const endStr = String(data.tanggalSelesai || '').trim().slice(0, 10);
    const phoneStr = String(data.noHpSelamaCuti || '').trim();

    if (!data.pegawaiId || !data.jenisCuti || !cleanReason || !cleanAddress) {
      return {
        success: false,
        message: 'Validasi gagal: jenis cuti, alasan cuti, dan alamat selama cuti wajib diisi.'
      };
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startStr) || !/^\d{4}-\d{2}-\d{2}$/.test(endStr) || endStr < startStr) {
      return {
        success: false,
        message: 'Validasi gagal: rentang tanggal mulai dan tanggal selesai cuti tidak valid.'
      };
    }

    if (!Number.isFinite(data.jumlahHari) || data.jumlahHari <= 0) {
      return {
        success: false,
        message: 'Validasi gagal: jumlah hari kerja cuti harus minimal 1 hari kerja.'
      };
    }

    if (phoneStr && !isValidWhatsAppNumber(phoneStr)) {
      return {
        success: false,
        message: 'Validasi gagal: nomor HP / WhatsApp aktif selama cuti tidak valid (format 08... atau 628...).'
      };
    }

    const pemohonPegawai = pegawaiList.find(p => p.id === data.pegawaiId);
    if (data.jenisCuti === 'CUTI_TAHUNAN' && pemohonPegawai) {
      const balance = computeAnnualLeaveBalance(pemohonPegawai.kuotaCuti);
      const pendingDays = permohonanList
        .filter(p => p.pegawaiId === data.pegawaiId && p.jenisCuti === 'CUTI_TAHUNAN' && isPendingStatus(p))
        .reduce((sum, p) => sum + (p.jumlahHari || 0), 0);
      const effectiveRemaining = Math.max(0, balance.sisaTotal - pendingDays);
      if (data.jumlahHari > effectiveRemaining) {
        return {
          success: false,
          message: `Validasi gagal: lama cuti (${data.jumlahHari} hari) melebihi sisa kuota cuti tahunan efektif (${effectiveRemaining} hari).`
        };
      }
    }

    const overlappingActive = permohonanList.find(p => {
      if (p.pegawaiId !== data.pegawaiId) return false;
      if (isInactivePermohonan(p)) return false;
      if (p.status === 'DITOLAK' || p.status === 'DITANGGUHKAN') return false;
      return startStr <= String(p.tanggalSelesai).slice(0, 10) && endStr >= String(p.tanggalMulai).slice(0, 10);
    });
    if (overlappingActive) {
      return {
        success: false,
        message: `Validasi gagal: tanggal cuti bertabrakan dengan permohonan aktif ${overlappingActive.nomorSurat} (${overlappingActive.tanggalMulai} s/d ${overlappingActive.tanggalSelesai}).`
      };
    }

    // Pembuatan ID permanen & nomor surat HANYA setelah seluruh validasi lolos
    const nextCounter = numberingConfig.counterTerakhir + 1;
    const nomorSurat = generateNomorSurat(numberingConfig, nextCounter);
    const currentYear = new Date().getFullYear();
    const baseId = `CUTI-${currentYear}-${String(permohonanList.length + 1).padStart(3, '0')}`;
    const hasCollision = permohonanList.some(p => p.id === baseId);
    const newId = hasCollision
      ? `CUTI-${currentYear}-${Date.now().toString().slice(-5)}${Math.floor(Math.random() * 90 + 10)}`
      : baseId;

    const initialAudit = createAuditEntry(
      'Pengajuan Cuti Baru',
      cleanReason,
      'DRAFT',
      'MENUNGGU_VERIFIKASI_HR',
      data.jenisCuti === 'CUTI_TAHUNAN' ? 'Belum terpotong (menunggu keputusan final)' : 'Tidak memotong cuti tahunan'
    );

    const appScope = resolveApplicantScope(data, pemohonPegawai);

    const newPermohonan: PermohonanCuti = {
      ...data,
      alasanCuti: cleanReason,
      alamatSelamaCuti: cleanAddress,
      tanggalMulai: startStr,
      tanggalSelesai: endStr,
      noHpSelamaCuti: phoneStr ? normalizeWhatsAppNumber(phoneStr) : '',
      id: newId,
      nomorSurat,
      status: 'MENUNGGU_VERIFIKASI_HR',
      lifecycleStatus: 'ACTIVE',
      tanggalPengajuan: new Date().toISOString().split('T')[0],
      satkerId: data.satkerId || appScope.satkerId,
      scope: data.scope || appScope.scope,
      escalatedToDilmilti: data.escalatedToDilmilti ?? appScope.escalatedToDilmilti,
      kuotaSudahDipotong: false,
      auditTrail: [initialAudit]
    };

    // CRITICAL: Must persist to server BEFORE updating state or advancing permanent counter
    const saveResult = await savePermohonanToServer(newPermohonan);
    if (!saveResult.success) {
      return saveResult;
    }

    const persistedRecord = (saveResult.permohonan || newPermohonan) as PermohonanCuti;

    // Auto-update counter in config only after server confirms save
    setNumberingConfig(prev => ({ ...prev, counterTerakhir: Math.max(prev.counterTerakhir, nextCounter) }));
    setPermohonanList(prev => mergePermohonanLists(prev, [persistedRecord]));
    addLog('Pengajuan Cuti', `Permohonan baru ${persistedRecord.id} oleh ${data.namaPegawai} (tersimpan ke ${saveResult.backend || 'server'})`);

    // Notify ONLY authorized scoped HR / Verifikator (HR Dilmilti vs HR Satker, no cross-satker broadcast)
    const hrUsers = pegawaiList.filter(p =>
      isHrAuthorizedForPermohonan(p, persistedRecord, pemohonPegawai)
    );
    hrUsers.forEach(hr => {
      sendNotification(
        hr.id,
        'Permohonan Cuti Baru Perlu Verifikasi',
        `Permohonan cuti baru (${persistedRecord.id}) diajukan oleh ${data.namaPegawai}. Mohon lakukan verifikasi kelengkapan berkas.`,
        'WARNING',
        persistedRecord.id,
        { event: 'PENGAJUAN_BARU_HR', targetTab: 'persetujuan', inAppOnly: true }
      );
    });

    // Notify Pemohon
    sendNotification(
      data.pegawaiId,
      'Permohonan Cuti Berhasil Dikirim',
      `Permohonan cuti Anda dengan No. Surat ${nomorSurat} telah tersimpan di server dan menunggu verifikasi Petugas HR.`,
      'INFO',
      persistedRecord.id,
      { event: 'PENGAJUAN_BARU_HR', targetTab: 'dashboard' }
    );

    // Notify Designated Plh (in-app only during SUBMITTED; WA PLH_ASSIGNED only fires on explicit Plh assignment action)
    if (data.plhPegawaiId) {
      sendNotification(
        data.plhPegawaiId,
        'Penunjukan Pelaksana Harian (Plh)',
        `Anda ditunjuk oleh ${data.namaPegawai} sebagai Pelaksana Harian (Plh) selama masa cuti ${data.tanggalMulai} s/d ${data.tanggalSelesai}.`,
        'WARNING',
        persistedRecord.id,
        { event: 'KONFIRMASI_PLH', targetTab: 'persetujuan', inAppOnly: true }
      );
    }

    // Async non-blocking Fonnte WhatsApp notifications (step-by-step & scoped per request & HR scope)
    const scopedSubmitRelations = resolveScopedRelationsForPermohonan(
      persistedRecord,
      pegawaiList,
      plhDelegations
    );
    triggerFonnteDispatch({
      event: 'PENGAJUAN_BARU',
      stage: 'SUBMITTED',
      permohonan: persistedRecord,
      recipients: buildStageRecipients('SUBMITTED', scopedSubmitRelations),
      applicantScope: scopedSubmitRelations.applicantScope,
      applicantSatkerId: scopedSubmitRelations.applicantSatkerId,
      escalatedToDilmilti: scopedSubmitRelations.escalatedToDilmilti,
      idempotencyKey: `${persistedRecord.id}:SUBMITTED`,
      statusLabel: 'MENUNGGU VERIFIKASI HR',
      pejabatNama: data.namaPegawai,
      catatan: data.alasanCuti
    });

    return {
      ...saveResult,
      permohonan: persistedRecord
    };
  };

  // Process 0: Persetujuan Pelaksana Harian (Plh)
  const processPlhApproval = (permohonanId: string, disetujui: boolean, catatan: string) => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const forwardCheck = validateForwardWorkflowTransition({ stage: 'PLH_CONFIRM', permohonan });
    if (!permohonan || !forwardCheck.allowed) return;

    const finalCatatan = catatan || (disetujui ? 'Bersedia melaksanakan tugas harian sebagai Plh.' : 'Tidak bersedia.');
    const plhPersetujuan = {
      disetujui,
      catatan: finalCatatan,
      tanggalAction: formatWitaAuditTimestamp()
    };
    const audit = createAuditEntry(
      disetujui ? 'Konfirmasi Plh: Bersedia' : 'Konfirmasi Plh: Menolak',
      finalCatatan,
      permohonan.status,
      permohonan.status,
      'Tidak mengubah kuota cuti'
    );

    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      plhPersetujuan,
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };
    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});

    addLog('Persetujuan Plh', `Pelaksana Harian (${currentUser.nama}) ${disetujui ? 'MENERIMA' : 'MENOLAK'} penunjukan Plh untuk permohonan ${permohonanId}`);

    // Notify Pemohon
    sendNotification(
      permohonan.pegawaiId,
      `Konfirmasi Plh: ${disetujui ? 'Bersedia' : 'Ditolak'}`,
      `${currentUser.nama} ${disetujui ? 'BERSEDIA' : 'TIDAK BERSEDIA'} menjadi Pelaksana Harian (Plh) selama Anda cuti. Catatan: ${catatan || '-'}`,
      disetujui ? 'SUCCESS' : 'DANGER',
      permohonanId,
      { event: 'KONFIRMASI_PLH', targetTab: 'dashboard' }
    );

    const scopedPlhRespRelations = resolveScopedRelationsForPermohonan(
      updatedRecord,
      pegawaiList,
      plhDelegations
    );
    triggerFonnteDispatch({
      event: 'KONFIRMASI_PLH',
      stage: 'PLH_RESPONDED',
      permohonan: updatedRecord,
      recipients: buildStageRecipients('PLH_RESPONDED', scopedPlhRespRelations),
      applicantScope: scopedPlhRespRelations.applicantScope,
      applicantSatkerId: scopedPlhRespRelations.applicantSatkerId,
      escalatedToDilmilti: scopedPlhRespRelations.escalatedToDilmilti,
      idempotencyKey: `${permohonanId}:PLH_RESPONDED:${disetujui ? 'YES' : 'NO'}`,
      statusLabel: disetujui ? 'PLH BERSEDIA' : 'PLH MENOLAK',
      pejabatNama: currentUser.nama,
      catatan: finalCatatan
    });
  };

  // Process 1: Verifikasi Petugas HR / Kepegawaian
  const processHrVerification = (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const forwardCheck = validateForwardWorkflowTransition({ stage: 'VERIFIKASI_HR', permohonan });
    if (!permohonan || !forwardCheck.allowed) return;

    const hrApproval: TanggapanApproval = {
      olehPegawaiId: currentUser.id,
      namaPegawai: currentUser.nama,
      jabatan: currentUser.jabatan,
      level: 'HR',
      keputusan,
      catatan,
      tanggalAction: formatWitaAuditTimestamp()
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

    const wasDeducted = isQuotaCurrentlyDeducted(permohonan);
    const shouldRestore = wasDeducted && (nextStatus === 'DITANGGUHKAN' || nextStatus === 'DITOLAK');
    const restoredSplit = shouldRestore ? rollbackAnnualQuotaFifo(permohonan.pegawaiId, permohonan) : null;

    const nextMeta = keputusan === 'TANGGUHKAN'
      ? buildSuspensionMeta(permohonan, 'HR', catatan || 'Ditangguhkan pada tahap verifikasi administrasi HR.')
      : permohonan.metadataPenangguhan;

    const audit = createAuditEntry(
      `Verifikasi HR: ${keputusan.replace(/_/g, ' ')}`,
      catatan || `Hasil verifikasi administrasi: ${keputusan}`,
      permohonan.status,
      nextStatus,
      shouldRestore && restoredSplit
        ? `Hak cuti dikembalikan +${permohonan.jumlahHari} hari ke bucket asal (${formatFifoDeductionText(restoredSplit)})`
        : keputusan === 'TANGGUHKAN'
        ? 'Hak cuti tetap utuh (tidak terpotong)'
        : 'Tidak mengubah kuota cuti'
    );

    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      status: nextStatus,
      verifikasiHr: hrApproval,
      kuotaSudahDipotong: shouldRestore ? false : permohonan.kuotaSudahDipotong,
      rincianPotongKuota: shouldRestore ? undefined : permohonan.rincianPotongKuota,
      metadataPenangguhan: nextMeta,
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };
    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});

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
      permohonanId,
      { event: keputusan === 'SETUJU' || keputusan === 'SETUJU_PERUBAHAN' ? 'LOLOS_HR_ATASAN' : 'KEPUTUSAN_PEMOHON', targetTab: 'dashboard' }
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
          permohonanId,
          { event: 'SIAP_KADILMILTI', targetTab: 'persetujuan' }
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
          permohonanId,
          { event: 'LOLOS_HR_ATASAN', targetTab: 'persetujuan' }
        );
      }
    }

    const hrStage =
      keputusan === 'SETUJU' || keputusan === 'SETUJU_PERUBAHAN'
        ? 'HR_APPROVED'
        : 'HR_REJECTED';
    const scopedHrRelations = resolveScopedRelationsForPermohonan(
      updatedRecord,
      pegawaiList,
      plhDelegations
    );
    triggerFonnteDispatch({
      event: 'VERIFIKASI_HR',
      stage: hrStage,
      permohonan: updatedRecord,
      recipients: buildStageRecipients(hrStage, scopedHrRelations, {
        directToPejabatBerwenang: nextStatus === 'MENUNGGU_KADILMILTI'
      }),
      directToPejabatBerwenang: nextStatus === 'MENUNGGU_KADILMILTI',
      applicantScope: scopedHrRelations.applicantScope,
      applicantSatkerId: scopedHrRelations.applicantSatkerId,
      escalatedToDilmilti: scopedHrRelations.escalatedToDilmilti,
      idempotencyKey: `${permohonanId}:${hrStage}:${keputusan}`,
      statusLabel: nextStatus.replace(/_/g, ' '),
      pejabatNama: currentUser.nama,
      catatan
    });
  };

  // Process 2: Pertimbangan Atasan Langsung
  const processAtasanLangsungApproval = (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const forwardCheck = validateForwardWorkflowTransition({ stage: 'PERTIMBANGAN_ATASAN', permohonan });
    if (!permohonan || !forwardCheck.allowed) return;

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
      tanggalAction: formatWitaAuditTimestamp()
    };

    let nextStatus: StatusPengajuan = permohonan.status;
    if (keputusan === 'SETUJU' || keputusan === 'SETUJU_PERUBAHAN' || keputusan === 'TANGGUHKAN') {
      // Sesuai PP & Peraturan BKN 24/2017 jo. 7/2021:
      // Pertimbangan Atasan Langsung (termasuk usulan TANGGUHKAN) tetap diteruskan ke Kadilmilti untuk keputusan & TTD final
      nextStatus = 'MENUNGGU_KADILMILTI';
    } else {
      nextStatus = 'DITOLAK';
    }

    const nextMeta = keputusan === 'TANGGUHKAN'
      ? buildSuspensionMeta(
          permohonan,
          'ATASAN_LANGSUNG',
          catatan || 'Usulan penangguhan oleh Atasan Langsung (menunggu pengesahan Kadilmilti).',
          { diusulkanOlehNama: currentUser.nama }
        )
      : permohonan.metadataPenangguhan;

    const audit = createAuditEntry(
      `Pertimbangan ${isPlhAct ? 'Plh. Atasan Langsung' : 'Atasan Langsung'}: ${keputusan.replace(/_/g, ' ')}`,
      catatan || `Pertimbangan atasan langsung: ${keputusan}`,
      permohonan.status,
      nextStatus,
      keputusan === 'TANGGUHKAN' ? 'Hak cuti tetap utuh (menunggu keputusan final Kadilmilti)' : 'Belum memotong kuota cuti'
    );

    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      status: nextStatus,
      persetujuanAtasanLangsung: atasanApproval,
      metadataPenangguhan: nextMeta,
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };
    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});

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
      permohonanId,
      { event: keputusan === 'TANGGUHKAN' ? 'TANGGUHKAN_KE_KADILMILTI' : keputusan === 'TOLAK' ? 'KEPUTUSAN_PEMOHON' : 'SIAP_KADILMILTI', targetTab: 'dashboard' }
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
          permohonanId,
          { event: keputusan === 'TANGGUHKAN' ? 'TANGGUHKAN_KE_KADILMILTI' : 'SIAP_KADILMILTI', targetTab: 'persetujuan' }
        );
      }
    }

    const atasanStage =
      keputusan === 'SETUJU' || keputusan === 'SETUJU_PERUBAHAN'
        ? 'SUPERVISOR_APPROVED'
        : keputusan === 'TANGGUHKAN'
        ? 'SUPERVISOR_DEFERRED'
        : 'REJECTED';
    const scopedAtasanRelations = resolveScopedRelationsForPermohonan(
      updatedRecord,
      pegawaiList,
      plhDelegations
    );
    triggerFonnteDispatch({
      event: 'PERTIMBANGAN_ATASAN',
      stage: atasanStage,
      permohonan: updatedRecord,
      recipients: buildStageRecipients(atasanStage, scopedAtasanRelations),
      applicantScope: scopedAtasanRelations.applicantScope,
      applicantSatkerId: scopedAtasanRelations.applicantSatkerId,
      escalatedToDilmilti: scopedAtasanRelations.escalatedToDilmilti,
      idempotencyKey: `${permohonanId}:${atasanStage}:${keputusan}`,
      statusLabel:
        keputusan === 'TANGGUHKAN'
          ? 'USULAN TANGGUHKAN (MENUNGGU KADILMILTI)'
          : nextStatus.replace(/_/g, ' '),
      pejabatNama: isPlhAct ? `Plh. Atasan Langsung (${currentUser.nama})` : currentUser.nama,
      catatan
    });
  };

  // Process 3: Keputusan Kadilmilti (Atasan Paling Tinggi)
  const processKadilmiltiDecision = (permohonanId: string, keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK', catatan: string) => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const forwardCheck = validateForwardWorkflowTransition({ stage: 'KEPUTUSAN_KADILMILTI', permohonan });
    if (!permohonan || !forwardCheck.allowed) return;

    const isPlhAct = currentUser.role !== 'KADILMILTI' && isCurrentUserPlhKadilmilti;
    const actionTime = formatWitaAuditTimestamp();

    const kadilmiltiApproval: TanggapanApproval = {
      olehPegawaiId: currentUser.id,
      namaPegawai: currentUser.nama,
      jabatan: currentUser.jabatan,
      isPlh: isPlhAct,
      plhJabatanText: isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : undefined,
      level: 'KADILMILTI',
      keputusan,
      catatan,
      tanggalAction: actionTime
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

    // Penyesuaian kuota cuti tahunan secara atomik FIFO (N-1 dulu, lalu N) — mencegah pemotongan / pengembalian ganda
    const wasDeducted = isQuotaCurrentlyDeducted(permohonan);
    const shouldBeDeducted = permohonan.jenisCuti === 'CUTI_TAHUNAN' && (nextStatus === 'DISETUJUI' || nextStatus === 'DISETUJUI_DENGAN_PERUBAHAN');
    let nextQuotaFlag = wasDeducted;
    let nextRincianPotong: RincianPotongKuota | undefined = permohonan.rincianPotongKuota;
    let dampakKuota = 'Tidak mengubah kuota cuti';

    if (shouldBeDeducted && !wasDeducted) {
      nextRincianPotong = deductAnnualQuotaFifo(permohonan.pegawaiId, permohonan.jumlahHari);
      nextQuotaFlag = true;
      const sumberLabel = nextRincianPotong.sumberN1 === 'SK_PENANGGUHAN' && nextRincianPotong.nomorSkPenangguhan
        ? `SK No. ${nextRincianPotong.nomorSkPenangguhan}`
        : 'Otomatis maks. 6 hr';
      dampakKuota = `Dipotong FIFO ${permohonan.jumlahHari} hari (${formatFifoDeductionText(nextRincianPotong)}; N-1: ${sumberLabel})`;
    } else if (!shouldBeDeducted && wasDeducted) {
      const returned = rollbackAnnualQuotaFifo(permohonan.pegawaiId, permohonan);
      nextRincianPotong = undefined;
      nextQuotaFlag = false;
      dampakKuota = `Hak cuti tahunan dikembalikan +${permohonan.jumlahHari} hari ke bucket asal (${formatFifoDeductionText(returned)})`;
    } else if (nextStatus === 'DITANGGUHKAN') {
      dampakKuota = 'Hak cuti tetap utuh (ditangguhkan, tidak terpotong)';
    }

    const nextMeta = nextStatus === 'DITANGGUHKAN'
      ? buildSuspensionMeta(
          permohonan,
          'KADILMILTI',
          catatan || permohonan.persetujuanAtasanLangsung?.catatan || 'Ditangguhkan resmi oleh Kadilmilti demi kepentingan dinas.',
          {
            disahkanOlehNama: currentUser.nama,
            tanggalPengesahan: actionTime
          }
        )
      : permohonan.metadataPenangguhan;

    const audit = createAuditEntry(
      `Keputusan Final ${isPlhAct ? 'Plh. Kadilmilti' : 'Kadilmilti'}: ${nextStatus.replace(/_/g, ' ')}`,
      catatan || `Keputusan pejabat berwenang: ${nextStatus.replace(/_/g, ' ')}`,
      permohonan.status,
      nextStatus,
      dampakKuota
    );

    // Update Permohonan
    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      status: nextStatus,
      keputusanKadilmilti: kadilmiltiApproval,
      kuotaSudahDipotong: permohonan.jenisCuti === 'CUTI_TAHUNAN' ? nextQuotaFlag : false,
      rincianPotongKuota: permohonan.jenisCuti === 'CUTI_TAHUNAN' && nextQuotaFlag ? nextRincianPotong : undefined,
      metadataPenangguhan: nextMeta,
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };
    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});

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

    addLog('Keputusan Kadilmilti', `${isPlhAct ? '[Plh. Kadilmilti] ' : ''}${currentUser.nama} memutuskan ${permohonanId}: ${nextStatus}`);

    // Notify Pemohon REAL-TIME!
    sendNotification(
      permohonan.pegawaiId,
      `KEPUTUSAN FINAL ${isPlhAct ? 'PLH. KADILMILTI' : 'KADILMILTI'}: ${(nextStatus || '').replace(/_/g, ' ')}`,
      nextStatus.includes('DISETUJUI')
        ? `Permohonan Cuti Anda (${permohonanId}) telah mendapatkan Keputusan Resmi dari ${isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : 'Kepala Pengadilan Militer Tinggi'}. Surat Izin Cuti siap dicetak!`
        : nextStatus === 'DITANGGUHKAN'
        ? `Permohonan Cuti Anda (${permohonanId}) telah resmi DITANGGUHKAN oleh ${isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : 'Kepala Pengadilan Militer Tinggi'}. Hak cuti Anda tetap utuh dan Berita Acara Penangguhan siap dicetak.`
        : `Permohonan Cuti Anda (${permohonanId}) telah diputuskan & ditandatangani oleh ${isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : 'Kepala Pengadilan Militer Tinggi'} dengan status: ${(nextStatus || '').replace(/_/g, ' ')}.`,
      nextStatus.includes('DISETUJUI') ? 'SUCCESS' : nextStatus === 'DITANGGUHKAN' ? 'WARNING' : 'DANGER',
      permohonanId,
      { event: 'KEPUTUSAN_PEMOHON', targetTab: nextStatus.includes('DISETUJUI') || nextStatus === 'DITANGGUHKAN' ? 'rekap' : 'dashboard' }
    );

    const scopedFinalRelations = resolveScopedRelationsForPermohonan(
      updatedRecord,
      pegawaiList,
      plhDelegations
    );
    triggerFonnteDispatch({
      event: 'KEPUTUSAN_KADILMILTI',
      stage: 'FINAL_DECISION',
      permohonan: updatedRecord,
      recipients: buildStageRecipients('FINAL_DECISION', scopedFinalRelations),
      applicantScope: scopedFinalRelations.applicantScope,
      applicantSatkerId: scopedFinalRelations.applicantSatkerId,
      escalatedToDilmilti: scopedFinalRelations.escalatedToDilmilti,
      idempotencyKey: `${permohonanId}:FINAL_DECISION:${nextStatus}`,
      statusLabel: nextStatus.replace(/_/g, ' '),
      pejabatNama: isPlhAct ? `Plh. Kadilmilti (${currentUser.nama})` : currentUser.nama,
      catatan
    });
  };

  const currentPlhFlags = {
    isCurrentUserPlhKadilmilti,
    isCurrentUserPlhWakadilmilti,
    isCurrentUserPlhAtasanLangsung
  };

  // Pembatalan Permohonan Cuti oleh Pemohon (via State Machine Pembatalan Terpadu)
  const cancelPermohonan = (permohonanId: string, alasanBatal?: string): { success: boolean; message: string } => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const check = validateCancellationTransition({
      actionType: 'PEMOHON_CANCEL_DIRECT',
      actor: currentUser,
      permohonan,
      pegawaiList,
      plhFlags: currentPlhFlags,
      reason: alasanBatal
    });
    if (!permohonan || !check.valid || !check.normalizedReason) {
      return { success: false, message: check.message || 'Permohonan tidak dapat dibatalkan.' };
    }

    const cleanReason = check.normalizedReason;
    const actionTime = formatWitaAuditTimestamp();
    const previousStatus = permohonan.status;
    const wasDeducted = isQuotaCurrentlyDeducted(permohonan);
    const returnedSplit = wasDeducted ? rollbackAnnualQuotaFifo(permohonan.pegawaiId, permohonan) : null;
    const dampakKuota =
      wasDeducted && returnedSplit
        ? `Hak cuti dikembalikan +${permohonan.jumlahHari} hari ke bucket asal (${formatFifoDeductionText(returnedSplit)})`
        : 'Hak cuti tetap utuh (tidak terpotong)';

    const audit = createAuditEntry(
      'Pembatalan Pengajuan oleh Pemohon',
      cleanReason,
      previousStatus,
      'DIBATALKAN',
      dampakKuota
    );

    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      status: 'DIBATALKAN' as StatusPengajuan,
      lifecycleStatus: 'CANCELLED',
      alasanBatal: cleanReason,
      cancelledAtWita: actionTime,
      cancelledBy: buildCancelledByMetadata({ actor: currentUser, alasan: cleanReason, waktuWita: actionTime }),
      kuotaSudahDipotong: false,
      rincianPotongKuota: undefined,
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };
    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    cancelPermohonanOnServer({
      permohonanId,
      actionType: 'PEMOHON_CANCEL_DIRECT',
      reason: cleanReason,
      permohonan: updatedRecord,
      actor: { id: currentUser.id, role: currentUser.role, nama: currentUser.nama }
    }).catch(() => {});

    if (dbSyncConfig.autoSync) {
      syncPermohonanStatusToMySQL({
        permohonanId,
        status: 'DIBATALKAN',
        catatan: cleanReason,
        approverId: currentUser.id,
        level: 'PEMOHON'
      }).catch(() => {});
    }

    addLog('Pembatalan Cuti', `Permohonan ${permohonanId} (${permohonan.nomorSurat}) DIBATALKAN oleh ${currentUser.nama}. Alasan: ${cleanReason}`);

    sendNotification(
      permohonan.pegawaiId,
      'Permohonan Cuti Berhasil Dibatalkan',
      `Permohonan cuti Anda (No. Surat: ${permohonan.nomorSurat}) telah DIBATALKAN. Kuota cuti Anda tetap utuh / tidak berkurang.`,
      'INFO',
      permohonanId,
      { event: 'PEMBATALAN_CUTI', targetTab: 'dashboard' }
    );

    const pemohonCancel = pegawaiList.find(p => p.id === permohonan.pegawaiId);
    const hrUsers = pegawaiList.filter(p =>
      isHrAuthorizedForPermohonan(p, updatedRecord, pemohonCancel)
    );
    hrUsers.forEach(hr => {
      sendNotification(
        hr.id,
        'Permohonan Cuti Dibatalkan Pemohon',
        `Permohonan cuti No. ${permohonan.nomorSurat} a.n. ${permohonan.namaPegawai} telah DIBATALKAN oleh pemohon. Alasan: ${cleanReason}`,
        'INFO',
        permohonanId,
        { event: 'PEMBATALAN_CUTI', targetTab: 'persetujuan', inAppOnly: true }
      );
    });

    const scopedCancelRelations = resolveScopedRelationsForPermohonan(
      updatedRecord,
      pegawaiList,
      plhDelegations
    );
    triggerFonnteDispatch({
      event: 'PEMBATALAN_PENCABUTAN',
      stage: 'CANCELLED',
      permohonan: updatedRecord,
      recipients: buildStageRecipients('CANCELLED', scopedCancelRelations),
      applicantScope: scopedCancelRelations.applicantScope,
      applicantSatkerId: scopedCancelRelations.applicantSatkerId,
      escalatedToDilmilti: scopedCancelRelations.escalatedToDilmilti,
      idempotencyKey: `${permohonanId}:CANCELLED`,
      statusLabel: 'DIBATALKAN PEMOHON (CANCELLED)',
      pejabatNama: currentUser.nama,
      catatan: cleanReason
    });

    return { success: true, message: 'Permohonan cuti berhasil dibatalkan dan hak cuti tetap utuh.' };
  };

  // Pemohon: Ajukan Pembatalan / Penangguhan pasca keputusan disetujui (masuk alur persetujuan)
  const requestCancellationOrSuspension = (
    permohonanId: string,
    jenis: JenisAksiPembatalan,
    alasan: string
  ): { success: boolean; message: string } => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const check = validateCancellationTransition({
      actionType: 'PEMOHON_REQUEST_POST_APPROVAL',
      actor: currentUser,
      permohonan,
      pegawaiList,
      plhFlags: currentPlhFlags,
      reason: alasan,
      jenisUsulan: jenis
    });
    if (!permohonan || !check.valid || !check.normalizedReason) {
      return { success: false, message: check.message || 'Usulan pembatalan tidak valid.' };
    }

    const cleanReason = check.normalizedReason;
    const actionTime = formatWitaAuditTimestamp();

    const reqObj: PengajuanPembatalan = {
      id: 'BTL-' + Date.now(),
      jenis,
      alasan: cleanReason,
      diajukanOlehId: currentUser.id,
      diajukanOlehNama: currentUser.nama,
      diajukanOlehRole: currentUser.role,
      tanggalPengajuan: actionTime,
      tahap: 'MENUNGGU_VERIFIKASI_HR'
    };

    const audit = createAuditEntry(
      `Usulan ${jenis === 'PENANGGUHAN' ? 'Penangguhan' : 'Pembatalan'} Pasca-Persetujuan`,
      cleanReason,
      permohonan.status,
      permohonan.status,
      'Menunggu persetujuan berjenjang sebelum penyesuaian kuota'
    );

    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      pengajuanPembatalan: reqObj,
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };
    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});

    addLog('Usulan Pembatalan/Penangguhan', `${currentUser.nama} mengajukan ${jenis} untuk ${permohonanId}. Alasan: ${cleanReason}`);

    const pemohonCancelReq = pegawaiList.find(p => p.id === permohonan.pegawaiId);
    const hrUsers = pegawaiList.filter(p =>
      isHrAuthorizedForPermohonan(p, updatedRecord, pemohonCancelReq)
    );
    hrUsers.forEach(hr => {
      sendNotification(
        hr.id,
        `Usulan ${jenis === 'PENANGGUHAN' ? 'Penangguhan' : 'Pembatalan'} Cuti Disetujui`,
        `${permohonan.namaPegawai} mengajukan ${jenis.toLowerCase()} atas cuti yang sudah disetujui (${permohonan.nomorSurat}). Alasan: ${cleanReason}`,
        'WARNING',
        permohonanId,
        { event: 'USULAN_PEMBATALAN', targetTab: 'persetujuan', inAppOnly: true }
      );
    });

    const scopedCancelReqRelations = resolveScopedRelationsForPermohonan(
      updatedRecord,
      pegawaiList,
      plhDelegations
    );
    triggerFonnteDispatch({
      event: 'PEMBATALAN_PENCABUTAN',
      stage: 'SUBMITTED',
      permohonan: updatedRecord,
      recipients: buildStageRecipients('SUBMITTED', scopedCancelReqRelations),
      applicantScope: scopedCancelReqRelations.applicantScope,
      applicantSatkerId: scopedCancelReqRelations.applicantSatkerId,
      escalatedToDilmilti: scopedCancelReqRelations.escalatedToDilmilti,
      requestScopeId: `${permohonanId}#${reqObj.id}`,
      idempotencyKey: `${permohonanId}#${reqObj.id}:SUBMITTED`,
      statusLabel: `USULAN ${jenis} (MENUNGGU VERIFIKASI HR)`,
      pejabatNama: currentUser.nama,
      catatan: cleanReason
    });

    return {
      success: true,
      message: `Usulan ${jenis === 'PENANGGUHAN' ? 'penangguhan' : 'pembatalan'} berhasil dikirim ke alur persetujuan (HR → Atasan → Kadilmilti).`
    };
  };

  // Proses persetujuan usulan pembatalan/penangguhan pasca-persetujuan (HR -> Atasan -> Kadilmilti)
  const processCancellationWorkflow = (
    permohonanId: string,
    disetujui: boolean,
    catatan: string
  ): { success: boolean; message: string } => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const check = validateCancellationTransition({
      actionType: 'WORKFLOW_STEP_DECISION',
      actor: currentUser,
      permohonan,
      pegawaiList,
      plhFlags: currentPlhFlags,
      reason: catatan
    });
    if (!permohonan || !permohonan.pengajuanPembatalan || !check.valid || !check.normalizedReason) {
      return { success: false, message: check.message || 'Usulan pembatalan/penangguhan tidak valid.' };
    }

    const cleanReason = check.normalizedReason;
    const req = permohonan.pengajuanPembatalan;
    const actionTime = formatWitaAuditTimestamp();
    const pemohon = pegawaiList.find(p => p.id === permohonan.pegawaiId);
    const isAdmin = currentUser.role === 'ADMIN';

    if (req.tahap === 'MENUNGGU_VERIFIKASI_HR') {
      if (!isAdmin && !isHrAuthorizedForPermohonan(currentUser, permohonan, pemohon)) {
        return { success: false, message: 'Tahap ini hanya dapat diproses oleh Petugas HR yang berwenang atas satker terkait.' };
      }
      const approval: TanggapanApproval = {
        olehPegawaiId: currentUser.id,
        namaPegawai: currentUser.nama,
        jabatan: currentUser.jabatan,
        level: 'HR',
        keputusan: disetujui ? 'SETUJU' : 'TOLAK',
        catatan: cleanReason,
        tanggalAction: actionTime
      };
      const isDirectToKadilmilti = !pemohon?.atasanLangsungId || pemohon.role === 'KADILMIL' || pemohon.role === 'KADILMILTOR';
      const nextTahap = disetujui
        ? (isDirectToKadilmilti ? 'MENUNGGU_KADILMILTI' : 'MENUNGGU_ATASAN_LANGSUNG')
        : 'DITOLAK';

      const audit = createAuditEntry(
        `Verifikasi HR Usulan ${req.jenis}: ${disetujui ? 'SETUJU' : 'TOLAK'}`,
        cleanReason,
        permohonan.status,
        permohonan.status,
        disetujui ? 'Diteruskan ke tahap berikutnya' : 'Cuti tetap berlaku, kuota tidak berubah'
      );

      const updatedRecord: PermohonanCuti = {
        ...permohonan,
        pengajuanPembatalan: { ...req, tahap: nextTahap, verifikasiHr: approval },
        auditTrail: [...(permohonan.auditTrail || []), audit]
      };
      setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
      updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});

      if (disetujui) {
        const nextReceiverId = isDirectToKadilmilti
          ? (pegawaiList.find(p => p.role === 'KADILMILTI')?.id || 'P001')
          : pemohon?.atasanLangsungId;
        if (nextReceiverId) {
          sendNotification(
            nextReceiverId,
            `Usulan ${req.jenis} Cuti Menunggu Tindak Lanjut`,
            `Usulan ${req.jenis.toLowerCase()} cuti a.n. ${permohonan.namaPegawai} (${permohonan.nomorSurat}) lolos verifikasi HR dan menunggu pertimbangan/keputusan Anda.`,
            'WARNING',
            permohonanId,
            { event: 'USULAN_PEMBATALAN', targetTab: 'persetujuan' }
          );
        }
      } else {
        sendNotification(
          permohonan.pegawaiId,
          `Usulan ${req.jenis} Ditolak HR`,
          `Usulan ${req.jenis.toLowerCase()} cuti (${permohonan.nomorSurat}) ditolak pada verifikasi HR. Alasan: ${cleanReason}`,
          'DANGER',
          permohonanId,
          { event: 'USULAN_PEMBATALAN', targetTab: 'dashboard' }
        );
      }

      const cancelHrStage = disetujui ? 'HR_APPROVED' : 'HR_REJECTED';
      const scopedCancelHrRelations = resolveScopedRelationsForPermohonan(
        updatedRecord,
        pegawaiList,
        plhDelegations
      );
      triggerFonnteDispatch({
        event: 'PEMBATALAN_PENCABUTAN',
        stage: cancelHrStage,
        permohonan: updatedRecord,
        recipients: buildStageRecipients(cancelHrStage, scopedCancelHrRelations, {
          directToPejabatBerwenang: isDirectToKadilmilti
        }),
        directToPejabatBerwenang: isDirectToKadilmilti,
        applicantScope: scopedCancelHrRelations.applicantScope,
        applicantSatkerId: scopedCancelHrRelations.applicantSatkerId,
        escalatedToDilmilti: scopedCancelHrRelations.escalatedToDilmilti,
        requestScopeId: `${permohonanId}#${req.id}`,
        idempotencyKey: `${permohonanId}#${req.id}:${cancelHrStage}`,
        statusLabel: `USULAN ${req.jenis} (${nextTahap.replace(/_/g, ' ')})`,
        pejabatNama: currentUser.nama,
        catatan: cleanReason
      });

      addLog(`Verifikasi Usulan ${req.jenis}`, `${currentUser.nama} ${disetujui ? 'meneruskan' : 'menolak'} usulan ${permohonanId}`);
      return { success: true, message: disetujui ? 'Usulan berhasil diverifikasi dan diteruskan.' : 'Usulan ditolak, cuti tetap berlaku.' };
    }

    if (req.tahap === 'MENUNGGU_ATASAN_LANGSUNG') {
      const isSubordinate = pemohon?.atasanLangsungId === currentUser.id;
      if (!isSubordinate && !isCurrentUserPlhAtasanLangsung && !isCurrentUserPlhWakadilmilti && !isAdmin) {
        return { success: false, message: 'Tahap ini hanya dapat diproses oleh Atasan Langsung/Plh.' };
      }
      const approval: TanggapanApproval = {
        olehPegawaiId: currentUser.id,
        namaPegawai: currentUser.nama,
        jabatan: currentUser.jabatan,
        isPlh: currentUser.role !== 'ATASAN_LANGSUNG' && !isSubordinate,
        level: 'ATASAN_LANGSUNG',
        keputusan: disetujui ? 'SETUJU' : 'TOLAK',
        catatan: cleanReason,
        tanggalAction: actionTime
      };
      const nextTahap = disetujui ? 'MENUNGGU_KADILMILTI' : 'DITOLAK';

      const audit = createAuditEntry(
        `Pertimbangan Atasan Usulan ${req.jenis}: ${disetujui ? 'SETUJU' : 'TOLAK'}`,
        cleanReason,
        permohonan.status,
        permohonan.status,
        disetujui ? 'Diteruskan ke Kadilmilti untuk pengesahan final' : 'Cuti tetap berlaku, kuota tidak berubah'
      );

      const updatedRecord: PermohonanCuti = {
        ...permohonan,
        pengajuanPembatalan: { ...req, tahap: nextTahap, rekomendasiAtasan: approval },
        auditTrail: [...(permohonan.auditTrail || []), audit]
      };
      setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
      updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});

      if (disetujui) {
        const kadilmilti = pegawaiList.find(p => p.role === 'KADILMILTI');
        if (kadilmilti) {
          sendNotification(
            kadilmilti.id,
            `Usulan ${req.jenis} Cuti Menunggu Keputusan Kadilmilti`,
            `Usulan ${req.jenis.toLowerCase()} cuti a.n. ${permohonan.namaPegawai} (${permohonan.nomorSurat}) disetujui Atasan Langsung dan siap diputuskan.`,
            'WARNING',
            permohonanId,
            { event: 'USULAN_PEMBATALAN', targetTab: 'persetujuan' }
          );
        }
      } else {
        sendNotification(
          permohonan.pegawaiId,
          `Usulan ${req.jenis} Ditolak Atasan Langsung`,
          `Usulan ${req.jenis.toLowerCase()} cuti (${permohonan.nomorSurat}) ditolak Atasan Langsung. Alasan: ${cleanReason}`,
          'DANGER',
          permohonanId,
          { event: 'USULAN_PEMBATALAN', targetTab: 'dashboard' }
        );
      }

      const cancelAtasanStage = disetujui ? 'SUPERVISOR_APPROVED' : 'REJECTED';
      const scopedCancelAtasanRelations = resolveScopedRelationsForPermohonan(
        updatedRecord,
        pegawaiList,
        plhDelegations
      );
      triggerFonnteDispatch({
        event: 'PEMBATALAN_PENCABUTAN',
        stage: cancelAtasanStage,
        permohonan: updatedRecord,
        recipients: buildStageRecipients(cancelAtasanStage, scopedCancelAtasanRelations),
        applicantScope: scopedCancelAtasanRelations.applicantScope,
        applicantSatkerId: scopedCancelAtasanRelations.applicantSatkerId,
        escalatedToDilmilti: scopedCancelAtasanRelations.escalatedToDilmilti,
        requestScopeId: `${permohonanId}#${req.id}`,
        idempotencyKey: `${permohonanId}#${req.id}:${cancelAtasanStage}`,
        statusLabel: `USULAN ${req.jenis} (${nextTahap.replace(/_/g, ' ')})`,
        pejabatNama: currentUser.nama,
        catatan: cleanReason
      });

      addLog(`Pertimbangan Usulan ${req.jenis}`, `${currentUser.nama} ${disetujui ? 'menyetujui' : 'menolak'} usulan ${permohonanId}`);
      return { success: true, message: disetujui ? 'Rekomendasi diteruskan ke Kadilmilti.' : 'Usulan ditolak, cuti tetap berlaku.' };
    }

    if (req.tahap === 'MENUNGGU_KADILMILTI') {
      if (!isKadilmiltiRole(currentUser.role) && !isCurrentUserPlhKadilmilti && !isAdmin) {
        return { success: false, message: 'Tahap ini hanya dapat diputuskan oleh Kadilmilti / Plh. Kadilmilti.' };
      }
      const isPlhAct = currentUser.role !== 'KADILMILTI' && isCurrentUserPlhKadilmilti;
      const targetStatus: StatusPengajuan = req.jenis === 'PENANGGUHAN' ? 'DITANGGUHKAN' : 'DIBATALKAN';
      const approval: TanggapanApproval = {
        olehPegawaiId: currentUser.id,
        namaPegawai: currentUser.nama,
        jabatan: currentUser.jabatan,
        isPlh: isPlhAct,
        plhJabatanText: isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : undefined,
        level: 'KADILMILTI',
        keputusan: disetujui ? (req.jenis === 'PENANGGUHAN' ? 'TANGGUHKAN' : 'TOLAK') : 'SETUJU',
        catatan: cleanReason,
        tanggalAction: actionTime
      };

      let dampakKuota = 'Cuti tetap berlaku, kuota tidak berubah';
      let nextQuotaFlag = isQuotaCurrentlyDeducted(permohonan);
      let nextRincianPotong = permohonan.rincianPotongKuota;
      if (disetujui && nextQuotaFlag) {
        const returned = rollbackAnnualQuotaFifo(permohonan.pegawaiId, permohonan);
        nextQuotaFlag = false;
        nextRincianPotong = undefined;
        dampakKuota = `Hak cuti tahunan dikembalikan +${permohonan.jumlahHari} hari ke bucket asal (${formatFifoDeductionText(returned)})`;
      } else if (disetujui) {
        dampakKuota = 'Hak cuti tetap utuh (tidak terpotong)';
      }

      const finalStatus: StatusPengajuan = disetujui ? targetStatus : permohonan.status;
      const isCancelledFinal = disetujui && finalStatus === 'DIBATALKAN';
      const nextMeta = disetujui && targetStatus === 'DITANGGUHKAN'
        ? buildSuspensionMeta(permohonan, 'KADILMILTI', cleanReason, {
            diusulkanOlehNama: req.diajukanOlehNama,
            disahkanOlehNama: currentUser.nama,
            tanggalPengesahan: actionTime
          })
        : permohonan.metadataPenangguhan;

      const audit = createAuditEntry(
        `Keputusan Final Kadilmilti atas Usulan ${req.jenis}: ${disetujui ? 'DISETUJUI' : 'DITOLAK'}`,
        cleanReason,
        permohonan.status,
        finalStatus,
        dampakKuota
      );

      const updatedRecord: PermohonanCuti = {
        ...permohonan,
        status: finalStatus,
        lifecycleStatus: isCancelledFinal ? 'CANCELLED' : 'ACTIVE',
        alasanBatal: isCancelledFinal ? cleanReason : permohonan.alasanBatal,
        cancelledAtWita: isCancelledFinal ? actionTime : permohonan.cancelledAtWita,
        cancelledBy: isCancelledFinal
          ? buildCancelledByMetadata({ actor: currentUser, alasan: cleanReason, waktuWita: actionTime })
          : permohonan.cancelledBy,
        kuotaSudahDipotong: permohonan.jenisCuti === 'CUTI_TAHUNAN' ? nextQuotaFlag : false,
        rincianPotongKuota: permohonan.jenisCuti === 'CUTI_TAHUNAN' && nextQuotaFlag ? nextRincianPotong : undefined,
        metadataPenangguhan: nextMeta,
        keputusanKadilmilti: disetujui && targetStatus === 'DITANGGUHKAN' ? approval : permohonan.keputusanKadilmilti,
        pengajuanPembatalan: { ...req, tahap: disetujui ? 'DISETUJUI' : 'DITOLAK', keputusanKadilmilti: approval },
        auditTrail: [...(permohonan.auditTrail || []), audit]
      };
      setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
      if (isCancelledFinal) {
        cancelPermohonanOnServer({
          permohonanId,
          actionType: 'WORKFLOW_STEP_DECISION',
          reason: cleanReason,
          permohonan: updatedRecord,
          actor: { id: currentUser.id, role: currentUser.role, nama: currentUser.nama },
          targetStatus: finalStatus
        }).catch(() => {});
      } else {
        updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});
      }

      if (dbSyncConfig.autoSync && disetujui) {
        syncPermohonanStatusToMySQL({
          permohonanId,
          status: finalStatus,
          catatan: cleanReason,
          approverId: currentUser.id,
          level: 'KADILMILTI'
        }).catch(() => {});
      }

      sendNotification(
        permohonan.pegawaiId,
        `Keputusan Usulan ${req.jenis}: ${disetujui ? 'DISETUJUI' : 'DITOLAK'}`,
        disetujui
          ? `Usulan ${req.jenis.toLowerCase()} cuti (${permohonan.nomorSurat}) disahkan Kadilmilti. Status menjadi ${finalStatus}. ${dampakKuota}.`
          : `Usulan ${req.jenis.toLowerCase()} cuti (${permohonan.nomorSurat}) ditolak Kadilmilti. Izin cuti sebelumnya tetap berlaku.`,
        disetujui ? 'SUCCESS' : 'WARNING',
        permohonanId,
        { event: 'PEMBATALAN_CUTI', targetTab: finalStatus === 'DITANGGUHKAN' ? 'rekap' : 'dashboard' }
      );

      addLog(`Keputusan Usulan ${req.jenis}`, `${currentUser.nama} ${disetujui ? `mengesahkan ${finalStatus}` : 'menolak usulan'} pada ${permohonanId}`);

      const cancelFinalStage = disetujui
        ? (finalStatus === 'DITANGGUHKAN' ? 'REVOKED' : 'CANCELLED')
        : 'FINAL_DECISION';
      const scopedCancelWfRelations = resolveScopedRelationsForPermohonan(
        updatedRecord,
        pegawaiList,
        plhDelegations
      );
      triggerFonnteDispatch({
        event: 'PEMBATALAN_PENCABUTAN',
        stage: cancelFinalStage,
        permohonan: updatedRecord,
        recipients: buildStageRecipients(cancelFinalStage, scopedCancelWfRelations),
        applicantScope: scopedCancelWfRelations.applicantScope,
        applicantSatkerId: scopedCancelWfRelations.applicantSatkerId,
        escalatedToDilmilti: scopedCancelWfRelations.escalatedToDilmilti,
        requestScopeId: disetujui ? permohonanId : `${permohonanId}#${req.id}`,
        idempotencyKey: `${permohonanId}:${cancelFinalStage}:${disetujui ? 'DISETUJUI' : 'DITOLAK'}`,
        statusLabel: `${req.jenis} ${disetujui ? `DISAHKAN (${finalStatus.replace(/_/g, ' ')})` : 'DITOLAK'}`,
        pejabatNama: isPlhAct ? `Plh. Kadilmilti (${currentUser.nama})` : currentUser.nama,
        catatan: cleanReason
      });
      return {
        success: true,
        message: disetujui
          ? `Usulan ${req.jenis.toLowerCase()} disahkan. ${dampakKuota}.`
          : `Usulan ${req.jenis.toLowerCase()} ditolak. Cuti tetap berlaku.`
      };
    }

    return { success: false, message: 'Usulan pembatalan/penangguhan sudah selesai diproses.' };
  };

  // HR / Admin: Koreksi atau Pembatalan Administratif (wajib alasan, cek scope Satker, audit WITA, FIFO rollback)
  const hrAdminCancelOrCorrect = (
    permohonanId: string,
    alasan: string,
    mode: 'BATALKAN' | 'KOREKSI_CATATAN'
  ): { success: boolean; message: string } => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const actionType = mode === 'BATALKAN' ? 'HR_ADMIN_CANCEL' : 'HR_ADMIN_CORRECT';
    const check = validateCancellationTransition({
      actionType,
      actor: currentUser,
      permohonan,
      pegawaiList,
      plhFlags: currentPlhFlags,
      reason: alasan
    });
    if (!permohonan || !check.valid || !check.normalizedReason) {
      return { success: false, message: check.message || 'Aksi administratif HR tidak valid.' };
    }

    const cleanReason = check.normalizedReason;
    const actionTime = formatWitaAuditTimestamp();
    const prevStatus = permohonan.status;
    const nextStatus: StatusPengajuan = mode === 'BATALKAN' ? 'DIBATALKAN' : prevStatus;
    const wasDeducted = isQuotaCurrentlyDeducted(permohonan);
    let nextQuotaFlag = wasDeducted;
    let nextRincianPotong = permohonan.rincianPotongKuota;
    let dampakKuota = 'Tidak mengubah kuota cuti';

    if (mode === 'BATALKAN' && wasDeducted) {
      const returned = rollbackAnnualQuotaFifo(permohonan.pegawaiId, permohonan);
      nextQuotaFlag = false;
      nextRincianPotong = undefined;
      dampakKuota = `Hak cuti tahunan dikembalikan +${permohonan.jumlahHari} hari ke bucket asal (${formatFifoDeductionText(returned)})`;
    } else if (mode === 'BATALKAN') {
      dampakKuota = 'Hak cuti tetap utuh (tidak terpotong)';
    }

    const audit = createAuditEntry(
      mode === 'BATALKAN' ? 'Pembatalan Administratif HR' : 'Koreksi Administratif HR',
      cleanReason,
      prevStatus,
      nextStatus,
      dampakKuota
    );

    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      status: nextStatus,
      lifecycleStatus: mode === 'BATALKAN' ? 'CANCELLED' : (permohonan.lifecycleStatus || 'ACTIVE'),
      alasanBatal: mode === 'BATALKAN' ? `[HR] ${cleanReason}` : permohonan.alasanBatal,
      cancelledAtWita: mode === 'BATALKAN' ? actionTime : permohonan.cancelledAtWita,
      cancelledBy:
        mode === 'BATALKAN'
          ? buildCancelledByMetadata({ actor: currentUser, alasan: `[HR] ${cleanReason}`, waktuWita: actionTime })
          : permohonan.cancelledBy,
      kuotaSudahDipotong: permohonan.jenisCuti === 'CUTI_TAHUNAN' ? nextQuotaFlag : false,
      rincianPotongKuota: permohonan.jenisCuti === 'CUTI_TAHUNAN' && nextQuotaFlag ? nextRincianPotong : undefined,
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };
    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    if (mode === 'BATALKAN') {
      cancelPermohonanOnServer({
        permohonanId,
        actionType: 'HR_ADMIN_CANCEL',
        reason: `[HR] ${cleanReason}`,
        permohonan: updatedRecord,
        actor: { id: currentUser.id, role: currentUser.role, nama: currentUser.nama }
      }).catch(() => {});
    } else {
      updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});
    }

    if (dbSyncConfig.autoSync && mode === 'BATALKAN') {
      syncPermohonanStatusToMySQL({
        permohonanId,
        status: nextStatus,
        catatan: `[HR] ${cleanReason}`,
        approverId: currentUser.id,
        level: 'HR'
      }).catch(() => {});
    }

    addLog(
      mode === 'BATALKAN' ? 'Pembatalan Administratif HR' : 'Koreksi Administratif HR',
      `${currentUser.nama} melakukan ${mode} pada ${permohonanId}. Alasan: ${cleanReason}`
    );

    sendNotification(
      permohonan.pegawaiId,
      mode === 'BATALKAN' ? 'Pembatalan Administratif oleh HR' : 'Catatan Koreksi Administratif HR',
      `Berkas cuti (${permohonan.nomorSurat}): ${cleanReason}`,
      mode === 'BATALKAN' ? 'WARNING' : 'INFO',
      permohonanId,
      { event: 'PEMBATALAN_CUTI', targetTab: 'dashboard' }
    );

    if (mode === 'BATALKAN') {
      const scopedHrCancelRelations = resolveScopedRelationsForPermohonan(
        updatedRecord,
        pegawaiList,
        plhDelegations
      );
      triggerFonnteDispatch({
        event: 'PEMBATALAN_PENCABUTAN',
        stage: 'CANCELLED',
        permohonan: updatedRecord,
        recipients: buildStageRecipients('CANCELLED', scopedHrCancelRelations),
        applicantScope: scopedHrCancelRelations.applicantScope,
        applicantSatkerId: scopedHrCancelRelations.applicantSatkerId,
        escalatedToDilmilti: scopedHrCancelRelations.escalatedToDilmilti,
        idempotencyKey: `${permohonanId}:CANCELLED`,
        statusLabel: 'DIBATALKAN ADMINISTRATIF OLEH HR (CANCELLED)',
        pejabatNama: currentUser.nama,
        catatan: cleanReason
      });
    }

    return {
      success: true,
      message: mode === 'BATALKAN'
        ? 'Pembatalan administratif HR berhasil dicatat pada audit trail.'
        : 'Catatan koreksi administratif HR berhasil disimpan ke audit trail.'
    };
  };

  // Atasan Langsung: Rekomendasi / Usulan Pembatalan saat tahap pertimbangan (diteruskan ke Kadilmilti)
  const atasanRecommendCancellation = (
    permohonanId: string,
    alasan: string
  ): { success: boolean; message: string } => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const check = validateCancellationTransition({
      actionType: 'ATASAN_RECOMMEND_CANCEL',
      actor: currentUser,
      permohonan,
      pegawaiList,
      plhFlags: currentPlhFlags,
      reason: alasan
    });
    if (!permohonan || !check.valid || !check.normalizedReason) {
      return { success: false, message: check.message || 'Rekomendasi pembatalan tidak valid.' };
    }

    const cleanReason = check.normalizedReason;
    const actionTime = formatWitaAuditTimestamp();
    const isPlhAct = currentUser.role !== 'ATASAN_LANGSUNG' && (isCurrentUserPlhAtasanLangsung || isCurrentUserPlhWakadilmilti);

    const approvalRecord: TanggapanApproval = {
      olehPegawaiId: currentUser.id,
      namaPegawai: currentUser.nama,
      jabatan: currentUser.jabatan,
      isPlh: isPlhAct,
      plhJabatanText: isPlhAct ? 'Plh. Atasan Langsung' : undefined,
      level: 'ATASAN_LANGSUNG',
      keputusan: 'TOLAK',
      catatan: `[REKOMENDASI PEMBATALAN] ${cleanReason}`,
      tanggalAction: actionTime
    };

    const audit = createAuditEntry(
      'Rekomendasi Pembatalan oleh Atasan Langsung',
      cleanReason,
      permohonan.status,
      'MENUNGGU_KADILMILTI',
      'Diteruskan ke Kadilmilti untuk keputusan akhir (kuota tetap utuh)'
    );

    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      status: 'MENUNGGU_KADILMILTI',
      persetujuanAtasanLangsung: approvalRecord,
      rekomendasiBatalAtasan: {
        olehPegawaiId: currentUser.id,
        namaPegawai: currentUser.nama,
        jabatan: currentUser.jabatan,
        alasan: cleanReason,
        tanggalAction: actionTime
      },
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };
    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});

    addLog('Rekomendasi Pembatalan Atasan', `${currentUser.nama} merekomendasikan pembatalan untuk ${permohonanId}. Alasan: ${cleanReason}`);

    const kadilmilti = pegawaiList.find(p => p.role === 'KADILMILTI');
    if (kadilmilti) {
      sendNotification(
        kadilmilti.id,
        'Rekomendasi Pembatalan Cuti dari Atasan Langsung',
        `Atasan Langsung (${currentUser.nama}) merekomendasikan pembatalan atas permohonan cuti a.n. ${permohonan.namaPegawai} (${permohonan.nomorSurat}). Alasan: ${cleanReason}`,
        'WARNING',
        permohonanId,
        { event: 'PEMBATALAN_CUTI', targetTab: 'persetujuan' }
      );
    }

    sendNotification(
      permohonan.pegawaiId,
      'Atasan Langsung Mengusulkan Pembatalan',
      `Atasan Langsung Anda (${currentUser.nama}) merekomendasikan pembatalan pada permohonan (${permohonan.nomorSurat}) dan meneruskannya ke Kadilmilti. Alasan: ${cleanReason}`,
      'WARNING',
      permohonanId,
      { event: 'PEMBATALAN_CUTI', targetTab: 'dashboard' }
    );

    const scopedAtasanRecRelations = resolveScopedRelationsForPermohonan(
      updatedRecord,
      pegawaiList,
      plhDelegations
    );
    triggerFonnteDispatch({
      event: 'PERTIMBANGAN_ATASAN',
      stage: 'SUPERVISOR_DEFERRED',
      permohonan: updatedRecord,
      recipients: buildStageRecipients('SUPERVISOR_DEFERRED', scopedAtasanRecRelations),
      applicantScope: scopedAtasanRecRelations.applicantScope,
      applicantSatkerId: scopedAtasanRecRelations.applicantSatkerId,
      escalatedToDilmilti: scopedAtasanRecRelations.escalatedToDilmilti,
      idempotencyKey: `${permohonanId}:SUPERVISOR_DEFERRED:REKOM_BATAL`,
      statusLabel: 'REKOMENDASI PEMBATALAN ATASAN (KE KADILMILTI)',
      pejabatNama: isPlhAct ? `Plh. Atasan Langsung (${currentUser.nama})` : currentUser.nama,
      catatan: cleanReason
    });

    return { success: true, message: 'Rekomendasi pembatalan berhasil dicatat dan diteruskan ke Kadilmilti.' };
  };

  // Pejabat Berwenang (Kadilmilti / Plh / Admin): Pencabutan / Pembatalan / Penangguhan Resmi (termasuk setelah disetujui)
  const kadilmiltiRevokePermohonan = (
    permohonanId: string,
    hasil: 'DIBATALKAN' | 'DITANGGUHKAN',
    alasan: string
  ): { success: boolean; message: string } => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const check = validateCancellationTransition({
      actionType: 'PEJABAT_REVOKE',
      actor: currentUser,
      permohonan,
      pegawaiList,
      plhFlags: currentPlhFlags,
      reason: alasan,
      targetStatus: hasil
    });
    if (!permohonan || !check.valid || !check.normalizedReason) {
      return { success: false, message: check.message || 'Pencabutan izin cuti tidak valid.' };
    }

    const cleanReason = check.normalizedReason;
    const prevStatus = permohonan.status;
    const isPlhAct = currentUser.role !== 'KADILMILTI' && isCurrentUserPlhKadilmilti;
    const actionTime = formatWitaAuditTimestamp();

    const wasDeducted = isQuotaCurrentlyDeducted(permohonan);
    let dampakKuota = 'Hak cuti tetap utuh (tidak terpotong)';
    if (wasDeducted) {
      const returned = rollbackAnnualQuotaFifo(permohonan.pegawaiId, permohonan);
      dampakKuota = `Hak cuti tahunan dikembalikan +${permohonan.jumlahHari} hari ke bucket asal (${formatFifoDeductionText(returned)})`;
    }

    const kadilmiltiApproval: TanggapanApproval = {
      olehPegawaiId: currentUser.id,
      namaPegawai: currentUser.nama,
      jabatan: currentUser.jabatan,
      isPlh: isPlhAct,
      plhJabatanText: isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : undefined,
      level: 'KADILMILTI',
      keputusan: hasil === 'DITANGGUHKAN' ? 'TANGGUHKAN' : 'TOLAK',
      catatan: `[PENCABUTAN RESMI] ${cleanReason}`,
      tanggalAction: actionTime
    };

    const nextMeta = hasil === 'DITANGGUHKAN'
      ? buildSuspensionMeta(permohonan, 'KADILMILTI', cleanReason, {
          disahkanOlehNama: currentUser.nama,
          tanggalPengesahan: actionTime
        })
      : permohonan.metadataPenangguhan;

    const audit = createAuditEntry(
      `Pencabutan Resmi Pejabat Berwenang (${hasil})`,
      cleanReason,
      prevStatus,
      hasil,
      dampakKuota
    );

    const isCancelledStatus = hasil === 'DIBATALKAN';
    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      status: hasil,
      lifecycleStatus: isCancelledStatus ? 'CANCELLED' : 'ACTIVE',
      alasanBatal: isCancelledStatus ? `[PENCABUTAN RESMI] ${cleanReason}` : permohonan.alasanBatal,
      cancelledAtWita: isCancelledStatus ? actionTime : permohonan.cancelledAtWita,
      cancelledBy: isCancelledStatus
        ? buildCancelledByMetadata({ actor: currentUser, alasan: `[PENCABUTAN RESMI] ${cleanReason}`, waktuWita: actionTime })
        : permohonan.cancelledBy,
      kuotaSudahDipotong: false,
      rincianPotongKuota: undefined,
      keputusanKadilmilti: kadilmiltiApproval,
      metadataPenangguhan: nextMeta,
      pengajuanPembatalan: permohonan.pengajuanPembatalan && hasActiveCancellationRequest(permohonan)
        ? { ...permohonan.pengajuanPembatalan, tahap: 'DISETUJUI', keputusanKadilmilti: kadilmiltiApproval }
        : permohonan.pengajuanPembatalan,
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };
    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    if (isCancelledStatus) {
      cancelPermohonanOnServer({
        permohonanId,
        actionType: 'PEJABAT_REVOKE',
        reason: `[PENCABUTAN RESMI] ${cleanReason}`,
        permohonan: updatedRecord,
        actor: { id: currentUser.id, role: currentUser.role, nama: currentUser.nama },
        targetStatus: hasil
      }).catch(() => {});
    } else {
      updatePermohonanOnServer(updatedRecord, { id: currentUser.id, role: currentUser.role }).catch(() => {});
    }

    if (dbSyncConfig.autoSync) {
      syncPermohonanStatusToMySQL({
        permohonanId,
        status: hasil,
        catatan: `[PENCABUTAN RESMI] ${cleanReason}`,
        approverId: currentUser.id,
        level: 'KADILMILTI'
      }).catch(() => {});
    }

    addLog('Pencabutan Resmi Kadilmilti', `${currentUser.nama} menetapkan ${hasil} untuk ${permohonanId}. ${dampakKuota}. Alasan: ${cleanReason}`);

    sendNotification(
      permohonan.pegawaiId,
      `Pencabutan Resmi Cuti (${hasil})`,
      `Izin/permohonan cuti Anda (${permohonan.nomorSurat}) resmi berstatus ${hasil} oleh ${isPlhAct ? 'Plh. Kadilmilti' : currentUser.nama}. ${dampakKuota}. Alasan: ${cleanReason}`,
      'WARNING',
      permohonanId,
      { event: 'PEMBATALAN_CUTI', targetTab: hasil === 'DITANGGUHKAN' ? 'rekap' : 'dashboard' }
    );

    const pemohonRevoke = pegawaiList.find(p => p.id === permohonan.pegawaiId);
    const hrUsers = pegawaiList.filter(p =>
      isHrAuthorizedForPermohonan(p, updatedRecord, pemohonRevoke)
    );
    hrUsers.forEach(hr => {
      sendNotification(
        hr.id,
        `Pencabutan Resmi Cuti a.n. ${permohonan.namaPegawai}`,
        `Pejabat berwenang (${currentUser.nama}) menetapkan ${hasil} pada ${permohonan.nomorSurat}. ${dampakKuota}.`,
        'INFO',
        permohonanId,
        { event: 'PEMBATALAN_CUTI', targetTab: 'persetujuan', inAppOnly: true }
      );
    });

    const scopedRevokeRelations = resolveScopedRelationsForPermohonan(
      updatedRecord,
      pegawaiList,
      plhDelegations
    );
    triggerFonnteDispatch({
      event: 'PEMBATALAN_PENCABUTAN',
      stage: 'REVOKED',
      permohonan: updatedRecord,
      recipients: buildStageRecipients('REVOKED', scopedRevokeRelations),
      applicantScope: scopedRevokeRelations.applicantScope,
      applicantSatkerId: scopedRevokeRelations.applicantSatkerId,
      escalatedToDilmilti: scopedRevokeRelations.escalatedToDilmilti,
      idempotencyKey: `${permohonanId}:REVOKED:${hasil}`,
      statusLabel: `PENCABUTAN RESMI (${hasil})`,
      pejabatNama: isPlhAct ? `Plh. Kadilmilti (${currentUser.nama})` : currentUser.nama,
      catatan: cleanReason
    });

    return {
      success: true,
      message: `Permohonan resmi ditetapkan ${hasil}. ${dampakKuota}.`
    };
  };

  // Administrator: Penetapan Status Non-Aktif Terstandar VOID / ARCHIVED (wajib alasan, WITA audit, rollback FIFO)
  const voidOrArchivePermohonan = (
    permohonanId: string,
    target: 'VOID' | 'ARCHIVED',
    alasan: string
  ): { success: boolean; message: string } => {
    const permohonan = permohonanList.find(p => p.id === permohonanId);
    const actionType = target === 'VOID' ? 'ADMIN_VOID' : 'ADMIN_ARCHIVE';
    const check = validateCancellationTransition({
      actionType,
      actor: currentUser,
      permohonan,
      pegawaiList,
      plhFlags: currentPlhFlags,
      reason: alasan
    });
    if (!permohonan || !check.valid || !check.normalizedReason) {
      return { success: false, message: check.message || 'Penonaktifan/pengarsipan tidak valid.' };
    }

    const cleanReason = check.normalizedReason;
    const actionTime = formatWitaAuditTimestamp();
    const prevStatus = permohonan.status;
    const wasDeducted = isQuotaCurrentlyDeducted(permohonan);
    let dampakKuota = 'Hak cuti tetap utuh (tidak terpotong)';
    if (wasDeducted) {
      const returned = rollbackAnnualQuotaFifo(permohonan.pegawaiId, permohonan);
      dampakKuota = `Hak cuti tahunan dikembalikan +${permohonan.jumlahHari} hari ke bucket asal (${formatFifoDeductionText(returned)})`;
    }

    const nextStatus: StatusPengajuan =
      target === 'VOID'
        ? 'DIBATALKAN'
        : prevStatus === 'DISETUJUI' || prevStatus === 'DISETUJUI_DENGAN_PERUBAHAN' || prevStatus === 'DITANGGUHKAN' || prevStatus === 'DITOLAK'
        ? prevStatus
        : 'DIBATALKAN';

    const audit = createAuditEntry(
      target === 'VOID' ? 'Penetapan VOID oleh Administrator' : 'Pengarsipan (ARCHIVED) oleh Administrator',
      cleanReason,
      prevStatus,
      `${nextStatus} [${target}]`,
      dampakKuota
    );

    const updatedRecord: PermohonanCuti = {
      ...permohonan,
      status: nextStatus,
      lifecycleStatus: target,
      alasanBatal: `[${target}] ${cleanReason}`,
      cancelledAtWita: permohonan.cancelledAtWita || actionTime,
      voidedAtWita: target === 'VOID' ? actionTime : permohonan.voidedAtWita,
      archivedAtWita: target === 'ARCHIVED' ? actionTime : permohonan.archivedAtWita,
      cancelledBy: buildCancelledByMetadata({
        actor: currentUser,
        alasan: `[${target}] ${cleanReason}`,
        waktuWita: actionTime
      }),
      kuotaSudahDipotong: false,
      rincianPotongKuota: undefined,
      auditTrail: [...(permohonan.auditTrail || []), audit]
    };

    setPermohonanList(prev => prev.map(p => (p.id === permohonanId ? updatedRecord : p)));
    cancelPermohonanOnServer({
      permohonanId,
      actionType,
      reason: `[${target}] ${cleanReason}`,
      permohonan: updatedRecord,
      actor: { id: currentUser.id, role: currentUser.role, nama: currentUser.nama },
      targetStatus: target
    }).catch(() => {});

    if (dbSyncConfig.autoSync) {
      syncPermohonanStatusToMySQL({
        permohonanId,
        status: nextStatus,
        catatan: `[${target}] ${cleanReason}`,
        approverId: currentUser.id,
        level: 'ADMIN'
      }).catch(() => {});
    }

    addLog(
      `Status Non-Aktif (${target})`,
      `${currentUser.nama} menetapkan ${target} pada ${permohonanId}. ${dampakKuota}. Alasan: ${cleanReason}`
    );

    if (target === 'VOID') {
      const scopedVoidRelations = resolveScopedRelationsForPermohonan(
        updatedRecord,
        pegawaiList,
        plhDelegations
      );
      triggerFonnteDispatch({
        event: 'PEMBATALAN_PENCABUTAN',
        stage: 'CANCELLED',
        permohonan: updatedRecord,
        recipients: buildStageRecipients('CANCELLED', scopedVoidRelations),
        applicantScope: scopedVoidRelations.applicantScope,
        applicantSatkerId: scopedVoidRelations.applicantSatkerId,
        escalatedToDilmilti: scopedVoidRelations.escalatedToDilmilti,
        idempotencyKey: `${permohonanId}:CANCELLED:VOID`,
        statusLabel: 'DIBATALKAN SISTEM (VOID)',
        pejabatNama: currentUser.nama,
        catatan: cleanReason
      });
    }

    return {
      success: true,
      message: `Permohonan ${permohonanId} resmi berstatus ${target}. ${dampakKuota}.`
    };
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, dibaca: true } : n));
  };

  const markAllNotificationsAsRead = () => {
    setNotifications(prev => prev.map(n => n.pegawaiId === currentUser.id ? { ...n, dibaca: true } : n));
  };

  const deleteNotification = (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  const testNotificationChannel = async (): Promise<{ success: boolean; message: string }> => {
    const waktu = new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
    const judul = 'Uji Coba Sistem Notifikasi LOSARI Dilmilti V';
    const pesan = `Notifikasi uji coba untuk ${currentUser.nama}. Kanal in-app berjalan normal.`;

    if (notificationConfig.inAppEnabled) {
      const testNotif: NotificationItem = {
        id: 'NOTIF-TEST-' + Date.now(),
        pegawaiId: currentUser.id,
        judul,
        pesan,
        tipe: 'INFO',
        tanggal: waktu,
        dibaca: false,
        targetTab: 'notifikasi',
        kanalTerkirim: ['in-app']
      };
      setNotifications(prev => [testNotif, ...prev]);
      setActiveToast(testNotif);
    }

    const res = await dispatchTieredNotification({
      event: 'PENGAJUAN_BARU_HR',
      receiver: {
        id: currentUser.id,
        nama: currentUser.nama,
        email: currentUser.email,
        noHp: currentUser.noHp,
        role: currentUser.role
      },
      notification: { judul, pesan, tipe: 'INFO' },
      config: notificationConfig
    });

    const logEntry: NotificationDispatchLog = {
      id: 'DLOG-TEST-' + Date.now(),
      waktu,
      event: 'PENGAJUAN_BARU_HR',
      penerimaNama: currentUser.nama,
      penerimaId: currentUser.id,
      judul,
      inApp: notificationConfig.inAppEnabled ? 'terkirim' : 'nonaktif',
      email: res.emailStatus,
      whatsapp: res.whatsappStatus,
      catatan: `[Uji Coba] ${res.note}`
    };
    setNotificationDispatchLogs(prev => [logEntry, ...prev].slice(0, 60));

    return {
      success: res.success || notificationConfig.inAppEnabled,
      message: res.note
    };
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
      applyServerBackupRestore,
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
      syncPermohonanFromServer,
      processPlhApproval,
      processHrVerification,
      processAtasanLangsungApproval,
      processKadilmiltiDecision,
      cancelPermohonan,
      requestCancellationOrSuspension,
      processCancellationWorkflow,
      hrAdminCancelOrCorrect,
      atasanRecommendCancellation,
      kadilmiltiRevokePermohonan,
      voidOrArchivePermohonan,
      notificationConfig,
      notificationDispatchLogs,
      updateNotificationConfig,
      markNotificationAsRead,
      markAllNotificationsAsRead,
      deleteNotification,
      testNotificationChannel,
      addLog,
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
