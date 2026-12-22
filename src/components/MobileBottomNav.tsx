import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  LayoutDashboard,
  FilePlus,
  CheckSquare,
  Bell,
  Menu,
  X,
  Users,
  UserCheck,
  UserCog,
  Building2,
  Database,
  Hash,
  FileText,
  UserPlus,
  KeyRound,
  LogOut,
  MessageSquare
} from 'lucide-react';
import { isPendingUserAction } from '../utils/approvalUtils';

interface MobileBottomNavProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeTab, setActiveTab }) => {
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

  const [drawerOpen, setDrawerOpen] = useState(false);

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

  const role = currentUser.role;
  const isApprover = [
    'HR', 'HR_DILMIL', 'HR_DILMILTOR',
    'ATASAN_LANGSUNG',
    'KADILMILTI', 'KADILMIL', 'KADILMILTOR',
    'ADMIN'
  ].includes(role);

  const allMenuItems = [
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
      label: 'Cetak & Rekap Dokumen',
      icon: FileText,
      roles: ['ADMIN', 'HR', 'HR_DILMIL', 'HR_DILMILTOR', 'KADILMILTI', 'KADILMIL', 'KADILMILTOR', 'ATASAN_LANGSUNG', 'PEGAWAI']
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

  const filteredDrawerItems = allMenuItems.filter(item => item.roles.includes(role));

  const handleSelect = (tabId: string) => {
    setActiveTab(tabId);
    setDrawerOpen(false);
  };

  return (
    <>
      {/* Fixed Bottom Navigation Bar for Mobile (< md) */}
      <nav
        aria-label="Navigasi Cepat HP"
        className="md:hidden print:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
              activeTab === 'dashboard' ? 'text-[#023e8a]' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px] font-bold leading-none">Beranda</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect('pengajuan')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
              activeTab === 'pengajuan' ? 'text-[#023e8a]' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <FilePlus className="w-5 h-5" />
            <span className="text-[10px] font-bold leading-none">Ajukan</span>
          </button>

          {isApprover ? (
            <button
              type="button"
              onClick={() => handleSelect('persetujuan')}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
                activeTab === 'persetujuan' ? 'text-[#023e8a]' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div className="relative">
                <CheckSquare className="w-5 h-5" />
                {pendingCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 bg-rose-600 text-white text-[9px] font-extrabold rounded-full flex items-center justify-center">
                    {pendingCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-bold leading-none">Setuju</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSelect('rekap')}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
                activeTab === 'rekap' ? 'text-[#023e8a]' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <FileText className="w-5 h-5" />
              <span className="text-[10px] font-bold leading-none">Cetak</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleSelect('notifikasi')}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
              activeTab === 'notifikasi' ? 'text-[#023e8a]' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <div className="relative">
              <Bell className="w-5 h-5" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 bg-rose-600 text-white text-[9px] font-extrabold rounded-full flex items-center justify-center">
                  {unreadNotifCount}
                </span>
              )}
            </div>
            <span className="text-[10px] font-bold leading-none">Notif</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer ${
              drawerOpen ? 'text-[#023e8a]' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] font-bold leading-none">Menu</span>
          </button>
        </div>
      </nav>

      {/* Slide-over Mobile Drawer */}
      {drawerOpen && (
        <div className="md:hidden print:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative ml-auto w-[85vw] max-w-xs h-full bg-white shadow-2xl flex flex-col justify-between overflow-y-auto">
            <div className="p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#023e8a] uppercase tracking-wide">
                  <div className="w-6 h-6 rounded-md bg-white border border-slate-200 p-0.5 shrink-0 overflow-hidden flex items-center justify-center">
                    <img
                      src="/assets/aistudio/losari_4411eacb.webp"
                      alt="Ikon LOSARI Dilmilti V"
                      className="w-full h-full object-contain rounded-xs"
                    />
                  </div>
                  <span>Menu LOSARI Dilmilti V</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer"
                  aria-label="Tutup menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 bg-[#023e8a]/10 rounded-xl border border-[#023e8a]/25 space-y-1">
                <div className="text-xs font-bold text-slate-900 truncate">{currentUser.nama}</div>
                <div className="text-[11px] text-slate-600 truncate">{currentUser.jabatan}</div>
                <div className="text-[10px] font-mono text-[#023e8a] font-bold">{currentUser.nipNrp} • {currentUser.role}</div>
              </div>

              <div className="space-y-1">
                {filteredDrawerItems.map(item => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                        isActive
                          ? 'bg-[#023e8a] text-white font-bold shadow-sm'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                        <span className="truncate">{item.label}</span>
                      </div>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
                            isActive ? 'bg-white text-[#023e8a]' : 'bg-rose-500 text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  logout();
                }}
                className="w-full min-h-[44px] bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar / Logout</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
