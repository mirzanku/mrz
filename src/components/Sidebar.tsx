import React from 'react';
import { useApp } from '../context/AppContext';
import { 
  LayoutDashboard, 
  FilePlus, 
  CheckSquare, 
  Users, 
  UserCog, 
  FileText, 
  Code2, 
  Award,
  Layers,
  UserCheck,
  Hash,
  LogOut,
  UserPlus
} from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab }) => {
  const { currentUser, permohonanList, pegawaiList, logout } = useApp();

  // Calculate pending tasks for current user based on role
  let pendingCount = 0;
  if (currentUser.role === 'HR') {
    pendingCount = permohonanList.filter(p => p.status === 'MENUNGGU_VERIFIKASI_HR').length;
  } else if (currentUser.role === 'ATASAN_LANGSUNG') {
    // Check permohonan where pemohon's atasanLangsungId === currentUser.id
    const mySubordinateIds = pegawaiList.filter(p => p.atasanLangsungId === currentUser.id).map(p => p.id);
    pendingCount = permohonanList.filter(p => p.status === 'MENUNGGU_ATASAN_LANGSUNG' && mySubordinateIds.includes(p.pegawaiId)).length;
  } else if (currentUser.role === 'KADILMILTI') {
    pendingCount = permohonanList.filter(p => p.status === 'MENUNGGU_KADILMILTI').length;
  }

  const menuItems = [
    {
      id: 'dashboard',
      label: 'Dashboard Utama',
      icon: LayoutDashboard,
      roles: ['ADMIN', 'HR', 'KADILMILTI', 'ATASAN_LANGSUNG', 'PEGAWAI']
    },
    {
      id: 'pengajuan',
      label: 'Pengajuan Cuti Saya',
      icon: FilePlus,
      roles: ['ADMIN', 'HR', 'KADILMILTI', 'ATASAN_LANGSUNG', 'PEGAWAI']
    },
    {
      id: 'persetujuan',
      label: 'Panel Persetujuan Cuti',
      icon: CheckSquare,
      badge: pendingCount,
      roles: ['HR', 'ATASAN_LANGSUNG', 'KADILMILTI', 'ADMIN']
    },
    {
      id: 'bawahan',
      label: 'Pemantauan Cuti Bawahan',
      icon: Users,
      roles: ['ATASAN_LANGSUNG', 'KADILMILTI', 'HR', 'ADMIN']
    },
    {
      id: 'plh_pimpinan',
      label: 'Delegasi Plh Pimpinan',
      icon: UserCheck,
      roles: ['KADILMILTI', 'ATASAN_LANGSUNG', 'HR', 'ADMIN', 'PEGAWAI']
    },
    {
      id: 'pegawai',
      label: 'Data Personel (CRUD)',
      icon: UserCog,
      roles: ['ADMIN', 'HR']
    },
    {
      id: 'penomoran',
      label: 'Format Penomoran Surat',
      icon: Hash,
      roles: ['ADMIN', 'HR', 'KADILMILTI']
    },
    {
      id: 'rekap',
      label: 'Laporan & Rekapitulasi',
      icon: FileText,
      roles: ['HR', 'KADILMILTI', 'ADMIN', 'ATASAN_LANGSUNG']
    },
    {
      id: 'registrasi_akun',
      label: 'Registrasi Akun / Password',
      icon: UserPlus,
      roles: ['ADMIN', 'HR', 'KADILMILTI', 'ATASAN_LANGSUNG', 'PEGAWAI', 'KADILMILTOR', 'HR_DILMILTOR']
    },
    {
      id: 'xampp',
      label: 'Code PHP & Database XAMPP',
      icon: Code2,
      roles: ['ADMIN', 'HR', 'KADILMILTI', 'ATASAN_LANGSUNG', 'PEGAWAI']
    }
  ];

  const filteredItems = menuItems.filter(item => item.roles.includes(currentUser.role));

  return (
    <aside className="w-64 bg-slate-900 border-r border-slate-800 shrink-0 min-h-[calc(100vh-4rem)] p-4 flex flex-col justify-between text-slate-300">
      <div className="space-y-6">
        
        {/* User Status Card */}
        <div className="p-3 bg-slate-800/80 rounded-xl border border-slate-700/80">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
            <Award className="w-4 h-4" />
            <span>Profile Aktif</span>
          </div>
          <div className="mt-2 text-sm font-bold text-white truncate">
            {currentUser.nama}
          </div>
          <div className="text-xs text-slate-400 truncate">
            {currentUser.pangkatGolongan}
          </div>
          <div className="mt-2 text-[11px] bg-slate-900 px-2 py-1 rounded text-slate-300 border border-slate-700">
            NIP/NRP: <span className="font-mono text-amber-300">{currentUser.nipNrp}</span>
          </div>
        </div>

        {/* Navigation Section */}
        <div>
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-3 mb-2">
            Navigasi Sistem
          </p>
          <nav className="space-y-1">
            {filteredItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium text-xs transition ${
                    isActive 
                      ? 'bg-amber-500 text-slate-950 font-bold shadow-md' 
                      : 'hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-slate-950' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </div>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                      isActive ? 'bg-slate-950 text-amber-400' : 'bg-rose-500 text-white animate-bounce'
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
      <div className="space-y-2">
        <button
          onClick={logout}
          className="w-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-bold py-2 px-3 rounded-xl text-xs transition flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar / Logout</span>
        </button>

        <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 text-[11px] text-slate-400 space-y-1">
          <div className="font-bold text-slate-300 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            Pengadilan Militer Tinggi
          </div>
          <p className="text-[10px] leading-tight text-slate-500">
            Sistem Cuti Hirarki Militer & PNS V.2.0 • XAMPP PHP Ready
          </p>
        </div>
      </div>
    </aside>
  );
};
