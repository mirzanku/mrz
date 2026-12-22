import React from 'react';
import { useApp } from '../context/AppContext';
import { 
  LayoutDashboard, 
  FilePlus, 
  CheckSquare, 
  Users, 
  UserCog, 
  FileText, 
  Award,
  UserCheck,
  Hash,
  LogOut,
  UserPlus,
  Building2,
  Database,
  KeyRound,
  Bell,
  MessageSquare
} from 'lucide-react';
import { isPendingUserAction } from '../utils/approvalUtils';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab }) => {
  const {
    currentUser,
    permohonanList,
    pegawaiList,
    notifications,
    logout,
    isCurrentUserPlhKadilmilti,
    isCurrentUserPlhWakadilmilti,
    isCurrentUserPlhAtasanLangsung
  } = useApp();

  // Pending leave requests count (synchronized across Sidebar, Dashboard, and PersetujuanCuti)
  const pendingCount = permohonanList.filter(p =>
    isPendingUserAction(p, currentUser, pegawaiList, {
      isCurrentUserPlhKadilmilti,
      isCurrentUserPlhWakadilmilti,
      isCurrentUserPlhAtasanLangsung
    })
  ).length;

  const unreadNotifCount = notifications.filter(
    n => n.pegawaiId === currentUser.id && !n.dibaca
  ).length;

  const cutiMenuItems = [
    {
      id: 'dashboard',
      label: 'Dashboard Layanan Cuti',
      icon: LayoutDashboard,
      roles: ['ADMIN', 'HR', 'HR_DILMIL', 'HR_DILMILTOR', 'KADILMILTI', 'KADILMIL', 'KADILMILTOR', 'ATASAN_LANGSUNG', 'PEGAWAI']
    },
    {
      id: 'pengajuan',
      label: 'Pengajuan Cuti Saya',
      icon: FilePlus,
      roles: ['ADMIN', 'HR', 'HR_DILMIL', 'HR_DILMILTOR', 'KADILMILTI', 'KADILMIL', 'KADILMILTOR', 'ATASAN_LANGSUNG', 'PEGAWAI']
    },
    {
      id: 'persetujuan',
      label: 'Panel Persetujuan Cuti',
      icon: CheckSquare,
      badge: pendingCount,
      roles: ['HR', 'HR_DILMIL', 'HR_DILMILTOR', 'ATASAN_LANGSUNG', 'KADILMILTI', 'KADILMIL', 'KADILMILTOR', 'ADMIN']
    },
    {
      id: 'notifikasi',
      label: 'Pusat Notifikasi',
      icon: Bell,
      badge: unreadNotifCount,
      roles: ['ADMIN', 'HR', 'HR_DILMIL', 'HR_DILMILTOR', 'KADILMILTI', 'KADILMIL', 'KADILMILTOR', 'ATASAN_LANGSUNG', 'PEGAWAI']
    },
    {
      id: 'bawahan',
      label: 'Pemantauan Cuti Bawahan',
      icon: Users,
      roles: ['ATASAN_LANGSUNG', 'KADILMILTI', 'KADILMIL', 'KADILMILTOR', 'HR', 'HR_DILMIL', 'HR_DILMILTOR', 'ADMIN']
    },
    {
      id: 'plh_pimpinan',
      label: 'Delegasi Plh Pimpinan',
      icon: UserCheck,
      roles: ['ADMIN', 'KADILMILTI', 'KADILMIL', 'KADILMILTOR']
    },
    {
      id: 'pegawai',
      label: 'Data Personel (CRUD)',
      icon: UserCog,
      roles: ['ADMIN']
    },
    {
      id: 'setup_instansi',
      label: 'Setup Instansi & Logo',
      icon: Building2,
      roles: ['ADMIN']
    },
    {
      id: 'backup_restore',
      label: 'Backup & Restore Database',
      icon: Database,
      roles: ['ADMIN']
    },
    {
      id: 'penomoran',
      label: 'Format Penomoran Surat',
      icon: Hash,
      roles: ['ADMIN']
    },
    {
      id: 'rekap',
      label: 'Laporan & Rekapitulasi',
      icon: FileText,
      roles: ['ADMIN']
    },
    {
      id: 'registrasi_akun',
      label: 'Registrasi Akun / Password',
      icon: UserPlus,
      roles: ['ADMIN']
    },
    {
      id: 'pengaturan_fonnte',
      label: 'Pengaturan Notifikasi WA (Fonnte)',
      icon: MessageSquare,
      roles: ['ADMIN']
    },
    {
      id: 'ubah_password',
      label: 'Ubah Password Saya',
      icon: KeyRound,
      roles: ['ADMIN', 'HR', 'HR_DILMIL', 'HR_DILMILTOR', 'KADILMILTI', 'KADILMIL', 'KADILMILTOR', 'ATASAN_LANGSUNG', 'PEGAWAI']
    }
  ];

  const filteredCutiItems = cutiMenuItems.filter(item => item.roles.includes(currentUser.role));

  return (
    <aside className="hidden md:flex w-64 bg-white border-r border-slate-200 shrink-0 min-h-[calc(100vh-4rem)] p-4 flex-col justify-between text-slate-700 print:hidden overflow-y-auto shadow-sm">
      <div className="space-y-6">
        
        {/* User Status Card */}
        <div className="p-3.5 bg-[#023e8a]/10 rounded-2xl border border-[#023e8a]/30 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold text-[#023e8a] uppercase tracking-wider">
            <Award className="w-4 h-4 text-amber-500" />
            <span>Profile Aktif</span>
          </div>
          <div className="mt-2 text-sm font-bold text-slate-900 truncate">
            {currentUser.nama}
          </div>
          <div className="text-xs text-slate-600 truncate">
            {currentUser.pangkatGolongan}
          </div>
          <div className="mt-2 text-[11px] bg-white px-2.5 py-1 rounded-lg text-slate-700 border border-[#023e8a]/20 shadow-2xs">
            NIP/NRP: <span className="font-mono text-[#023e8a] font-bold">{currentUser.nipNrp}</span>
          </div>
        </div>

        {/* Menu Navigasi Layanan Cuti */}
        <div className="space-y-1">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3 mb-1.5">
            Layanan Administrasi Cuti
          </p>
          <nav className="space-y-1">
            {filteredCutiItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl font-medium text-xs transition ${
                    isActive 
                      ? 'bg-[#023e8a] text-white font-bold shadow-md shadow-[#023e8a]/20' 
                      : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                    <span className="truncate">{item.label}</span>
                  </div>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded-full ${
                      isActive ? 'bg-white text-[#023e8a]' : 'bg-rose-500 text-white animate-bounce'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

      </div>

      {/* Footer Info & Logout */}
      <div className="space-y-3 pt-4 border-t border-slate-100">
        <button
          onClick={logout}
          className="w-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center gap-2 shadow-2xs"
        >
          <LogOut className="w-4 h-4 text-rose-600" />
          <span>Keluar / Logout</span>
        </button>

        <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 p-0.5 shrink-0 overflow-hidden flex items-center justify-center shadow-2xs">
            <img
              src="/assets/aistudio/losari_4411eacb.webp"
              alt="Ikon LOSARI Dilmilti V Makassar"
              className="w-full h-full object-contain rounded"
            />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="font-bold text-slate-800 truncate">
              LOSARI DILMILTI V MAKASSAR
            </div>
            <p className="text-[10px] leading-tight text-slate-500">
              Layanan Online Surat &amp; Administrasi Registrasi Izin Cuti Dilmilti V Makassar
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
};