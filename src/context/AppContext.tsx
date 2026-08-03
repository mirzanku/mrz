import React, { createContext, useContext, useState, useEffect } from 'react';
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
import { INITIAL_PEGAWAI, INITIAL_PERMOHONAN, INITIAL_NOTIFIKASI, INITIAL_PLH_DELEGATIONS, INITIAL_NUMBERING_CONFIG, INITIAL_INSTANSI_CONFIG } from '../data/initialData';
import { generateNomorSurat } from '../utils/numbering';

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
  
  // Notifications
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  
  // Reset Data
  resetToDefaultData: () => void;
}

const ensureDefaultCredentials = (list: Pegawai[]): Pegawai[] => {
  return list.map(p => {
    let username = p.username;
    if (!username) {
      const cleanName = p.nama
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
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Load initial state from LocalStorage if available
  const [pegawaiList, setPegawaiList] = useState<Pegawai[]>(() => {
    const saved = localStorage.getItem('dilmilti_pegawai');
    const loaded: Pegawai[] = saved ? JSON.parse(saved) : INITIAL_PEGAWAI;
    return ensureDefaultCredentials(loaded);
  });

  const [currentUser, setCurrentUser] = useState<Pegawai>(() => {
    return pegawaiList.find(p => p.role === 'HR') || pegawaiList[0];
  });

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    return localStorage.getItem('dilmilti_logged_in') === 'true';
  });

  const handleSetCurrentUser = (user: Pegawai) => {
    setCurrentUser(user);
    setIsLoggedIn(true);
    localStorage.setItem('dilmilti_logged_in', 'true');
  };

  const logout = () => {
    setIsLoggedIn(false);
    localStorage.removeItem('dilmilti_logged_in');
  };

  const [permohonanList, setPermohonanList] = useState<PermohonanCuti[]>(() => {
    const saved = localStorage.getItem('dilmilti_permohonan');
    return saved ? JSON.parse(saved) : INITIAL_PERMOHONAN;
  });

  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    const saved = localStorage.getItem('dilmilti_notifikasi');
    return saved ? JSON.parse(saved) : INITIAL_NOTIFIKASI;
  });

  const [activityLogs, setActivityLogs] = useState<LogAktivitas[]>(() => {
    const saved = localStorage.getItem('dilmilti_logs');
    return saved ? JSON.parse(saved) : [];
  });

  const [plhDelegations, setPlhDelegations] = useState<PlhDelegation[]>(() => {
    const saved = localStorage.getItem('dilmilti_plh_delegations');
    return saved ? JSON.parse(saved) : INITIAL_PLH_DELEGATIONS;
  });

  const [numberingConfig, setNumberingConfig] = useState<NumberingFormatConfig>(() => {
    const saved = localStorage.getItem('dilmilti_numbering_config');
    return saved ? JSON.parse(saved) : INITIAL_NUMBERING_CONFIG;
  });

  const [instansiConfig, setInstansiConfig] = useState<InstansiConfig>(() => {
    const saved = localStorage.getItem('dilmilti_instansi_config');
    return saved ? JSON.parse(saved) : INITIAL_INSTANSI_CONFIG;
  });

  const [activeToast, setActiveToast] = useState<NotificationItem | null>(null);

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
      return updated;
    });
  };

  const updateInstansiConfig = (data: Partial<InstansiConfig>) => {
    setInstansiConfig(prev => {
      const updated = { ...prev, ...data };
      addLog('Setup Instansi', `Memperbarui profil instansi: ${updated.namaInstansi}`);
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
      const jsonStr = JSON.stringify(backupData, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `backup_ecuti_dilmilti_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      addLog('Backup Database', 'Mengunduh file backup database system .json');
    } catch (e) {
      console.error('Error backup database:', e);
    }
  };

  const restoreDatabase = (jsonString: string): { success: boolean; message: string } => {
    try {
      const data = JSON.parse(jsonString);
      if (!data || !data.pegawaiList || !Array.isArray(data.pegawaiList)) {
        return { success: false, message: 'Format file backup tidak valid!' };
      }
      if (data.instansiConfig) setInstansiConfig(data.instansiConfig);
      if (data.numberingConfig) setNumberingConfig(data.numberingConfig);
      if (data.pegawaiList) setPegawaiList(ensureDefaultCredentials(data.pegawaiList));
      if (data.permohonanList) setPermohonanList(data.permohonanList);
      if (data.plhDelegations) setPlhDelegations(data.plhDelegations);
      if (data.notifications) setNotifications(data.notifications);
      if (data.activityLogs) setActivityLogs(data.activityLogs);

      addLog('Restore Database', 'Berhasil memulihkan data sistem dari file backup');
      return { success: true, message: `Database berhasil dipulihkan! (${data.pegawaiList.length} Personel, ${data.permohonanList?.length || 0} Pengajuan Cuti)` };
    } catch (err: any) {
      return { success: false, message: 'Gagal membaca file JSON: ' + (err.message || 'Error tidak diketahui') };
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

    // Send Realtime Notification
    sendNotification(
      data.plhPegawaiId,
      `Penunjukan Sebagai Plh ${data.jabatanTarget}`,
      `Anda resmi ditunjuk sebagai Pelaksana Harian (Plh) ${data.jabatanTarget} (${data.pejabatDefinitifNama}) untuk periode ${data.tanggalMulai} s/d ${data.tanggalSelesai}.`,
      'WARNING'
    );
  };

  const updatePlhDelegation = (id: string, data: Partial<PlhDelegation>) => {
    setPlhDelegations(prev => prev.map(d => d.id === id ? { ...d, ...data } : d));
    addLog('Update Plh Pimpinan', `Memperbarui data penunjukan Plh ID: ${id}`);
  };

  const deletePlhDelegation = (id: string) => {
    setPlhDelegations(prev => prev.filter(d => d.id !== id));
    addLog('Hapus Plh Pimpinan', `Menghapus penunjukan Plh ID: ${id}`);
  };

  const togglePlhDelegationStatus = (id: string) => {
    setPlhDelegations(prev => prev.map(d => {
      if (d.id === id) {
        const updated = !d.aktif;
        addLog('Status Plh Pimpinan', `Status Plh ${d.plhNama} (${d.jabatanTarget}) diubah menjadi: ${updated ? 'AKTIF' : 'NON-AKTIF'}`);
        return { ...d, aktif: updated };
      }
      return d;
    }));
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
    setActiveToast(newNotif);
  };

  // CRUD Pegawai
  const addPegawai = (data: Omit<Pegawai, 'id'>) => {
    const newId = 'P' + String(pegawaiList.length + 10).padStart(3, '0');
    const newPegawai: Pegawai = { ...data, id: newId };
    setPegawaiList(prev => [...prev, newPegawai]);
    addLog('Tambah Personel', `Menambahkan pegawai baru: ${newPegawai.nama} (${newPegawai.nipNrp})`);
  };

  const updatePegawai = (id: string, data: Partial<Pegawai>) => {
    setPegawaiList(prev => prev.map(p => p.id === id ? { ...p, ...data } : p));
    if (currentUser.id === id) {
      setCurrentUser(prev => ({ ...prev, ...data }));
    }
    addLog('Edit Personel', `Memperbarui data pegawai ID: ${id}`);
  };

  const deletePegawai = (id: string) => {
    const target = pegawaiList.find(p => p.id === id);
    setPegawaiList(prev => prev.filter(p => p.id !== id));
    addLog('Hapus Personel', `Menghapus pegawai: ${target?.nama || id}`);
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

    let nextStatus: StatusPengajuan = permohonan.status;
    if (keputusan === 'SETUJU' || keputusan === 'SETUJU_PERUBAHAN') {
      nextStatus = 'MENUNGGU_ATASAN_LANGSUNG';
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

    addLog('Verifikasi HR', `Petugas HR memproses ${permohonanId}: ${keputusan}`);

    // Notify Pemohon
    sendNotification(
      permohonan.pegawaiId,
      `Verifikasi HR: ${keputusan}`,
      `Permohonan Cuti (${permohonanId}) telah diverifikasi oleh Petugas HR (${currentUser.nama}) dengan status: ${nextStatus}. Catatan: ${catatan}`,
      keputusan === 'SETUJU' ? 'SUCCESS' : 'DANGER',
      permohonanId
    );

    // If verified successfully, notify Atasan Langsung
    if (nextStatus === 'MENUNGGU_ATASAN_LANGSUNG') {
      const pemohon = pegawaiList.find(p => p.id === permohonan.pegawaiId);
      const atasanLangsungId = pemohon?.atasanLangsungId;
      if (atasanLangsungId) {
        sendNotification(
          atasanLangsungId,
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
    if (keputusan === 'SETUJU' || keputusan === 'SETUJU_PERUBAHAN') {
      nextStatus = 'MENUNGGU_KADILMILTI';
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
          persetujuanAtasanLangsung: atasanApproval
        };
      }
      return p;
    }));

    addLog('Persetujuan Atasan Langsung', `${isPlhAct ? '[Plh. Atasan Langsung] ' : ''}${currentUser.nama} memproses ${permohonanId}: ${keputusan}`);

    // Notify Pemohon
    sendNotification(
      permohonan.pegawaiId,
      `Pertimbangan ${isPlhAct ? 'Plh. Atasan Langsung' : 'Atasan Langsung'}: ${keputusan}`,
      `${isPlhAct ? 'Plh. Atasan Langsung' : 'Atasan Langsung Anda'} (${currentUser.nama}) telah memberikan pertimbangan pada permohonan (${permohonanId}). Status saat ini: ${nextStatus}.`,
      keputusan === 'SETUJU' ? 'INFO' : 'DANGER',
      permohonanId
    );

    // If approved, notify Kadilmilti (Atasan Paling Tinggi)
    if (nextStatus === 'MENUNGGU_KADILMILTI') {
      const kadilmilti = pegawaiList.find(p => p.role === 'KADILMILTI');
      if (kadilmilti) {
        sendNotification(
          kadilmilti.id,
          'Permohonan Cuti Membutuhkan Keputusan Kadilmilti',
          `Permohonan cuti a.n. ${permohonan.namaPegawai} (${permohonanId}) telah disetujui Atasan Langsung dan siap diputuskan.`,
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

    // If approved, update user's leave balance terpakai
    if (nextStatus === 'DISETUJUI' || nextStatus === 'DISETUJUI_DENGAN_PERUBAHAN') {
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
    }

    addLog('Keputusan Kadilmilti', `${isPlhAct ? '[Plh. Kadilmilti] ' : ''}${currentUser.nama} memutuskan ${permohonanId}: ${nextStatus}`);

    // Notify Pemohon REAL-TIME!
    sendNotification(
      permohonan.pegawaiId,
      `KEPUTUSAN FINAL ${isPlhAct ? 'PLH. KADILMILTI' : 'KADILMILTI'}: ${nextStatus.replace(/_/g, ' ')}`,
      `Permohonan Cuti Anda (${permohonanId}) telah mendapatkan Keputusan Resmi dari ${isPlhAct ? 'Plh. Kepala Pengadilan Militer Tinggi' : 'Kepala Pengadilan Militer Tinggi'}. Surat Izin Cuti siap dicetak!`,
      nextStatus.includes('DISETUJUI') ? 'SUCCESS' : 'DANGER',
      permohonanId
    );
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
      markNotificationAsRead,
      markAllNotificationsAsRead,
      resetToDefaultData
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
