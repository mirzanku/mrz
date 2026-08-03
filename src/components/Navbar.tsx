import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { downloadXamppZip } from '../utils/downloadXamppZip';
import { ShieldCheck, Bell, UserCheck, ChevronDown, CheckCircle2, User, LogOut, Info, FolderArchive } from 'lucide-react';

export const Navbar: React.FC = () => {
  const { currentUser, setCurrentUser, pegawaiList, notifications, markNotificationAsRead, markAllNotificationsAsRead, logout } = useApp();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  // Unread count for current user
  const userNotifications = notifications.filter(n => n.pegawaiId === currentUser.id);
  const unreadCount = userNotifications.filter(n => !n.dibaca).length;

  const handleDownloadXamppZipNavbar = () => {
    downloadXamppZip(() => setIsZipping(true), () => setIsZipping(false));
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'KADILMILTI':
        return <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs px-2.5 py-0.5 rounded-full font-semibold">Atasan Paling Tinggi (Kadilmilti)</span>;
      case 'ATASAN_LANGSUNG':
        return <span className="bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs px-2.5 py-0.5 rounded-full font-semibold">Atasan Langsung</span>;
      case 'HR':
        return <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs px-2.5 py-0.5 rounded-full font-semibold">Petugas HR / Kepegawaian</span>;
      case 'ADMIN':
        return <span className="bg-purple-500/20 text-purple-300 border border-purple-500/30 text-xs px-2.5 py-0.5 rounded-full font-semibold">Admin Sistem</span>;
      default:
        return <span className="bg-slate-700 text-slate-300 border border-slate-600 text-xs px-2.5 py-0.5 rounded-full font-semibold">Pegawai / Staf</span>;
    }
  };

  return (
    <header className="bg-slate-900 border-b-2 border-amber-500 text-white sticky top-0 z-40 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Brand Logo & Institution Header */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center text-slate-950 font-black shadow-md">
            <ShieldCheck className="w-6 h-6 text-slate-950" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-100 tracking-wide flex items-center gap-2">
              E-CUTI DILMILTI
              <span className="text-[10px] bg-amber-500/20 text-amber-400 border border-amber-500/40 px-1.5 py-0.5 rounded uppercase font-semibold">
                Official
              </span>
            </h1>
            <p className="text-xs text-slate-400">Pengadilan Militer Tinggi</p>
          </div>
        </div>

        {/* Right Section: Notifications, Download ZIP & Account Switcher */}
        <div className="flex items-center gap-3">
          {/* Quick Download ZIP All XAMPP Files Button */}
          <button
            onClick={handleDownloadXamppZipNavbar}
            disabled={isZipping}
            className="hidden sm:flex items-center gap-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow border border-emerald-400/30 transition transform active:scale-95 disabled:opacity-50"
            title="Download ZIP Semua File PHP XAMPP (Sinkron dengan Preview)"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-300 animate-ping"></span>
            <span>{isZipping ? 'Mengemas ZIP...' : 'Download ZIP XAMPP'}</span>
          </button>

          {/* Real-time Notification Bell */}
          <div className="relative">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition relative"
              title="Notifikasi Real-time"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-5 h-5 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-pulse">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Notification Dropdown */}
            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50">
                <div className="p-3 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
                  <span className="font-bold text-sm flex items-center gap-2">
                    <Bell className="w-4 h-4 text-amber-400" />
                    Notifikasi Real-time
                  </span>
                  {unreadCount > 0 && (
                    <button 
                      onClick={markAllNotificationsAsRead}
                      className="text-xs text-amber-400 hover:underline"
                    >
                      Tandai Semua Dibaca
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {userNotifications.length === 0 ? (
                    <div className="p-6 text-center text-slate-400 text-xs">
                      Belum ada notifikasi untuk akun ini.
                    </div>
                  ) : (
                    userNotifications.map((notif) => (
                      <div 
                        key={notif.id}
                        onClick={() => markNotificationAsRead(notif.id)}
                        className={`p-3 transition cursor-pointer hover:bg-slate-50 ${!notif.dibaca ? 'bg-amber-50/50' : ''}`}
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className={`font-semibold uppercase ${notif.tipe === 'SUCCESS' ? 'text-emerald-600' : notif.tipe === 'DANGER' ? 'text-rose-600' : 'text-sky-600'}`}>
                            {notif.tipe}
                          </span>
                          <span>{notif.tanggal}</span>
                        </div>
                        <h5 className="font-bold text-xs text-slate-900 mt-0.5">{notif.judul}</h5>
                        <p className="text-xs text-slate-600 mt-1 leading-snug">{notif.pesan}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Quick Role & Account Switcher Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowUserDropdown(!showUserDropdown)}
              className="flex items-center gap-3 bg-slate-800/90 hover:bg-slate-800 border border-slate-700/80 px-3 py-1.5 rounded-xl transition"
            >
              <div className="w-8 h-8 rounded-full bg-amber-500 text-slate-950 font-bold flex items-center justify-center text-sm shadow">
                {currentUser.nama.charAt(0)}
              </div>
              <div className="text-left hidden sm:block">
                <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                  {currentUser.nama}
                </div>
                <div className="text-[10px] text-slate-400 truncate max-w-[150px]">
                  {currentUser.jabatan}
                </div>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-400" />
            </button>

            {/* Quick Switch Accounts Dropdown */}
            {showUserDropdown && (
              <div className="absolute right-0 mt-2 w-80 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50">
                <div className="p-3 bg-slate-100 border-b border-slate-200">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Beralih Akun (Simulasi Role / Hirarki)
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Pilih akun di bawah untuk menguji alur persetujuan secara instan:
                  </p>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {pegawaiList.map((pegawai) => (
                    <button
                      key={pegawai.id}
                      onClick={() => {
                        setCurrentUser(pegawai);
                        setShowUserDropdown(false);
                      }}
                      className={`w-full p-3 text-left hover:bg-slate-50 transition flex items-start justify-between ${
                        currentUser.id === pegawai.id ? 'bg-amber-50/80 font-bold' : ''
                      }`}
                    >
                      <div className="pr-2">
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          {pegawai.nama}
                          {currentUser.id === pegawai.id && <CheckCircle2 className="w-3.5 h-3.5 text-amber-600" />}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {pegawai.jabatan} • {pegawai.pangkatGolongan}
                        </div>
                      </div>
                      <div className="shrink-0 mt-0.5">
                        {getRoleBadge(pegawai.role)}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="p-3 bg-slate-50 border-t border-slate-200">
                  <button
                    onClick={() => {
                      logout();
                      setShowUserDropdown(false);
                    }}
                    className="w-full bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold py-2 px-3 rounded-xl text-xs transition flex items-center justify-center gap-2 border border-rose-200"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Keluar / Logout Akun</span>
                  </button>
                </div>
              </div>
            )}
          </div>

        </div>
      </div>
    </header>
  );
};
