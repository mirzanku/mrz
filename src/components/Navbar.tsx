import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { 
  ShieldCheck, 
  Bell, 
  ChevronDown, 
  LogOut, 
  User, 
  Database, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  KeyRound,
  FileText,
  Download,
  ExternalLink,
  X,
  BookOpen,
  Stethoscope,
  Plane,
  Building2,
  Scale,
  CalendarCheck,
  Award
} from 'lucide-react';

interface NavbarProps {
  setActiveTab?: (tab: string) => void;
  setSelectedPermohonanId?: (id: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ setActiveTab, setSelectedPermohonanId }) => {
  const { 
    currentUser, 
    notifications, 
    markNotificationAsRead, 
    markAllNotificationsAsRead, 
    logout,
    dbStatus,
    isDbSyncing,
    testDatabaseConnection,
    pullFromMySQLDatabase,
    pushToMySQLDatabase
  } = useApp();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showDbModal, setShowDbModal] = useState(false);
  const [showBknPdfModal, setShowBknPdfModal] = useState(false);
  const [activeBknTab, setActiveBknTab] = useState<'ringkasan' | 'pdf'>('ringkasan');
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  // Unread count for current user
  const userNotifications = notifications.filter(n => n.pegawaiId === currentUser.id);
  const unreadCount = userNotifications.filter(n => !n.dibaca).length;

  const handleQuickSync = async (direction: 'pull' | 'push') => {
    setSyncFeedback(direction === 'pull' ? 'Mengambil data dari phpMyAdmin...' : 'Menyimpan data ke phpMyAdmin...');
    if (direction === 'pull') {
      const res = await pullFromMySQLDatabase();
      setSyncFeedback(res.message);
    } else {
      const res = await pushToMySQLDatabase();
      setSyncFeedback(res.message);
    }
    setTimeout(() => setSyncFeedback(null), 4000);
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'KADILMILTI':
        return <span className="bg-[#023e8a]/10 text-[#023e8a] border border-[#023e8a]/30 text-xs px-2.5 py-0.5 rounded-full font-semibold">Atasan Paling Tinggi (Kadilmilti)</span>;
      case 'KADILMIL':
      case 'KADILMILTOR':
        return <span className="bg-[#023e8a]/10 text-[#023e8a] border border-[#023e8a]/30 text-xs px-2.5 py-0.5 rounded-full font-semibold">Kadilmil (Kepala Satker)</span>;
      case 'ATASAN_LANGSUNG':
        return <span className="bg-sky-50 text-sky-700 border border-sky-200 text-xs px-2.5 py-0.5 rounded-full font-semibold">Atasan Langsung</span>;
      case 'HR':
        return <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs px-2.5 py-0.5 rounded-full font-semibold">Petugas HR / Kepegawaian</span>;
      case 'HR_DILMIL':
      case 'HR_DILMILTOR':
        return <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs px-2.5 py-0.5 rounded-full font-semibold">Petugas HR Dilmil</span>;
      case 'ADMIN':
        return <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs px-2.5 py-0.5 rounded-full font-semibold">Admin Sistem</span>;
      default:
        return <span className="bg-slate-100 text-slate-700 border border-slate-200 text-xs px-2.5 py-0.5 rounded-full font-semibold">Pegawai / Staf</span>;
    }
  };

  return (
    <header className="bg-[#023e8a] border-b border-[#012f6c] text-white sticky top-0 z-40 shadow-sm print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Brand Logo & Compact Application Title */}
        <div 
          className="flex items-center gap-3 cursor-pointer group select-none"
          onClick={() => setActiveTab && setActiveTab('dashboard')}
          title="Ke Dashboard Utama"
        >
          <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shadow-md border border-white/20 transition-transform group-hover:scale-105 shrink-0 overflow-hidden p-0.5">
            <img
              src="/assets/aistudio/losari_4411eacb.webp"
              alt="Ikon Aplikasi LOSARI DILMILTI V MAKASSAR"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-black text-white tracking-tight leading-tight truncate">
              LOSARI DILMILTI V MAKASSAR
            </h1>
            <p className="hidden sm:block text-[11px] text-blue-100 font-medium truncate max-w-md">
              Layanan Online Surat &amp; Administrasi Registrasi Izin Cuti Dilmilti V Makassar
            </p>
          </div>
        </div>

        {/* Right Section: Panduan BKN, DB Live Status, Notifications & Account Dropdown */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Tombol Ikon Panduan & Salinan Peraturan BKN No. 7/2021 */}
          <button
            onClick={() => setShowBknPdfModal(true)}
            className="flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 bg-[#012f6c] hover:bg-[#01265b] text-white border border-[#023e8a]/60 hover:border-amber-300/60 rounded-lg text-xs font-semibold transition cursor-pointer shadow-xs group"
            title="Pedoman & Dokumen Regulasi BKN No. 7 Tahun 2021 jo. No. 24 Tahun 2017"
            aria-label="Pedoman Regulasi BKN"
          >
            <BookOpen className="w-4 h-4 text-amber-300 group-hover:scale-110 transition-transform" />
            <span className="hidden md:inline text-amber-200">Pedoman BKN</span>
          </button>
          {/* Database phpMyAdmin Live Connection Badge */}
          <div className="relative">
            <button
              onClick={() => {
                setShowDbModal(prev => !prev);
                setShowNotifications(false);
                setShowUserDropdown(false);
              }}
              className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition ${
                dbStatus.isConnected
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40 hover:bg-emerald-500/30'
                  : 'bg-sky-500/20 text-sky-200 border-sky-400/40 hover:bg-sky-500/30'
              }`}
              title={
                dbStatus.isConnected
                  ? (dbStatus.connectionType === 'SERVER_STORAGE'
                      ? 'Terhubung ke Penyimpanan Persisten Server (Sinkron HP/PC)'
                      : 'Terhubung ke Database MySQL phpMyAdmin')
                  : 'Server belum terhubung — pengajuan baru memerlukan koneksi server aktif'
              }
            >
              <Database className={`w-3.5 h-3.5 ${isDbSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline font-mono">
                {(() => {
                  const isProductionDomain = typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1' && !window.location.hostname.includes('192.168.');
                  if (isDbSyncing) return 'Sinkronisasi...';
                  if (dbStatus.isConnected) {
                    return dbStatus.connectionType === 'SERVER_STORAGE' ? 'Server Tersinkron' : 'Server Terhubung';
                  }
                  return isProductionDomain ? 'LOSARI Dilmilti V' : 'Mode Lokal (Dev)';
                })()}
              </span>
              <span className={`w-2 h-2 rounded-full ${dbStatus.isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-sky-400 animate-pulse'}`} />
            </button>

            {/* DB Status Dropdown Menu */}
            {showDbModal && (
              <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 w-auto sm:w-96 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50">
                <div className="p-3 bg-[#023e8a] text-white flex items-center justify-between border-b border-[#012f6c]">
                  <span className="font-bold text-sm flex items-center gap-2">
                    <Database className="w-4 h-4 text-white" />
                    Status Koneksi & Sinkronisasi
                  </span>
                  <button 
                    onClick={() => testDatabaseConnection()}
                    className="p-1 hover:bg-[#012f6c] rounded text-white transition"
                    title="Cek Ulang Koneksi"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isDbSyncing ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="p-4 space-y-3">
                  <div className={`p-3 rounded-lg border flex items-start gap-2.5 ${
                    dbStatus.isConnected ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-[#023e8a]/10 border-[#023e8a]/30 text-[#023e8a]'
                  }`}>
                    {dbStatus.isConnected ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-[#023e8a] shrink-0 mt-0.5" />
                    )}
                    <div className="text-xs leading-relaxed">
                      <p className="font-bold">
                        {dbStatus.isConnected
                          ? (dbStatus.connectionType === 'SERVER_STORAGE'
                              ? 'Penyimpanan Persisten Server Aktif'
                              : 'Terhubung ke Database MySQL')
                          : 'Status: ' + dbStatus.message}
                      </p>
                      {dbStatus.connectionType === 'SERVER_STORAGE' && (
                        <p className="text-[11px] text-emerald-800 mt-0.5">
                          Pengajuan cuti tersimpan permanen di server dan tersinkron otomatis lintas perangkat (HP/PC).
                        </p>
                      )}
                      {dbStatus.mysqlVersion && (
                        <p className="text-[11px] text-slate-600 mt-0.5">Versi MySQL: {dbStatus.mysqlVersion}</p>
                      )}
                      {typeof dbStatus.totalPermohonan === 'number' && dbStatus.isConnected && (
                        <p className="text-[11px] text-slate-600 mt-0.5">Total berkas di server: {dbStatus.totalPermohonan} permohonan</p>
                      )}
                      {dbStatus.tables && (
                        <p className="text-[11px] text-slate-600">Tabel aktif: {dbStatus.tables.length} tabel ({dbStatus.tables.join(', ')})</p>
                      )}
                    </div>
                  </div>

                  {syncFeedback && (
                    <div className="p-2.5 bg-[#023e8a]/10 border border-[#023e8a]/30 rounded-lg text-[#023e8a] text-xs font-medium">
                      {syncFeedback}
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => handleQuickSync('pull')}
                        disabled={isDbSyncing}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold py-2 px-2.5 rounded-lg border border-slate-300 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isDbSyncing ? 'animate-spin' : ''}`} />
                        <span>Tarik dari DB</span>
                      </button>
                      <button
                        onClick={() => handleQuickSync('push')}
                        disabled={isDbSyncing}
                        className="bg-[#023e8a] hover:bg-[#012f6c] text-white text-xs font-bold py-2 px-2.5 rounded-lg transition flex items-center justify-center gap-1.5 disabled:opacity-50 shadow-xs"
                      >
                        <Database className="w-3.5 h-3.5" />
                        <span>Kirim ke DB</span>
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => testDatabaseConnection()}
                        disabled={isDbSyncing}
                        className="flex-1 bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold py-2 px-2.5 rounded-lg transition flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className={`w-3 h-3 ${isDbSyncing ? 'animate-spin' : ''}`} />
                        <span>Uji Ulang Koneksi</span>
                      </button>

                      {setActiveTab && (
                        <button
                          onClick={() => {
                            setActiveTab('backup_restore');
                            setShowDbModal(false);
                          }}
                          className="flex-1 bg-[#023e8a]/10 hover:bg-[#023e8a]/20 text-[#023e8a] border border-[#023e8a]/30 text-[11px] font-bold py-2 px-2.5 rounded-lg transition flex items-center justify-center gap-1.5"
                        >
                          <Database className="w-3 h-3 text-[#023e8a]" />
                          <span>Pengaturan DB</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Real-time Notification Bell */}
          <div className="relative">
            <button
              onClick={() => {
                setShowNotifications(prev => !prev);
                setShowDbModal(false);
                setShowUserDropdown(false);
              }}
              className="p-2 text-white hover:bg-[#012f6c] rounded-lg transition relative"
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
              <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 w-auto sm:w-96 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50">
                <div className="p-3 bg-[#023e8a] text-white flex items-center justify-between border-b border-[#012f6c]">
                  <span className="font-bold text-sm flex items-center gap-2">
                    <Bell className="w-4 h-4 text-white" />
                    Notifikasi Real-time
                  </span>
                  {unreadCount > 0 && (
                    <button 
                      onClick={markAllNotificationsAsRead}
                      className="text-xs text-slate-200 hover:underline cursor-pointer"
                    >
                      Tandai Semua Dibaca
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {userNotifications.length === 0 ? (
                    <div className="p-6 text-center text-slate-400 text-xs">
                      Belum ada notifikasi untuk akun ini.
                    </div>
                  ) : (
                    userNotifications.slice(0, 10).map((notif) => (
                      <div 
                        key={notif.id}
                        onClick={() => {
                          markNotificationAsRead(notif.id);
                          setShowNotifications(false);
                          if (notif.linkId && setSelectedPermohonanId) {
                            setSelectedPermohonanId(notif.linkId);
                          }
                          if (setActiveTab) {
                            setActiveTab(notif.linkId ? (notif.targetTab || 'dashboard') : 'notifikasi');
                          }
                        }}
                        className={`p-3 transition cursor-pointer hover:bg-slate-50 ${!notif.dibaca ? 'bg-[#023e8a]/5' : ''}`}
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className={`font-semibold uppercase ${notif.tipe === 'SUCCESS' ? 'text-emerald-600' : notif.tipe === 'DANGER' ? 'text-rose-600' : 'text-[#023e8a]'}`}>
                            {notif.tipe}
                          </span>
                          <span>{notif.tanggal}</span>
                        </div>
                        <h5 className="font-bold text-xs text-slate-900 mt-0.5">{notif.judul}</h5>
                        <p className="text-xs text-slate-600 mt-1 leading-snug line-clamp-2">{notif.pesan}</p>
                        {notif.linkId && (
                          <span className="inline-flex items-center gap-1 mt-1.5 text-[10px] font-bold text-[#023e8a]">
                            <ExternalLink className="w-3 h-3" />
                            Buka berkas {notif.linkId}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {setActiveTab && (
                  <div className="p-2.5 bg-slate-50 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        setActiveTab('notifikasi');
                      }}
                      className="w-full min-h-[38px] bg-[#023e8a] hover:bg-[#012f6c] text-white text-xs font-bold rounded-lg transition cursor-pointer"
                    >
                      Buka Pusat Notifikasi
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* User Account Menu */}
          <div className="relative">
            <button
              onClick={() => {
                setShowUserDropdown(prev => !prev);
                setShowDbModal(false);
                setShowNotifications(false);
              }}
              className="flex items-center gap-3 bg-[#012f6c] hover:bg-[#023575] border border-[#023e8a]/50 px-3 py-1.5 rounded-xl transition"
            >
              <div className="w-8 h-8 rounded-full bg-white text-[#023e8a] font-bold flex items-center justify-center text-sm shadow">
                {currentUser.nama.charAt(0)}
              </div>
              <div className="text-left hidden sm:block">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  {currentUser.nama}
                </div>
                <div className="text-[10px] text-slate-200 truncate max-w-[150px]">
                  {currentUser.jabatan}
                </div>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-200" />
            </button>

            {/* Account Info Dropdown */}
            {showUserDropdown && (
              <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 w-auto sm:w-72 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50">
                <div className="p-4 bg-[#023e8a] text-white border-b border-[#012f6c]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-white text-[#023e8a] font-bold flex items-center justify-center text-base shadow">
                      {currentUser.nama.charAt(0)}
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white">{currentUser.nama}</h4>
                      <p className="text-[11px] text-slate-200 mt-0.5">{currentUser.jabatan}</p>
                      <p className="text-[10px] font-mono text-slate-300 mt-0.5">NIP/NRP: {currentUser.nipNrp}</p>
                    </div>
                  </div>
                  <div className="mt-3">
                    {getRoleBadge(currentUser.role)}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 space-y-2">
                  <button
                    onClick={() => {
                      if (setActiveTab) setActiveTab('ubah_password');
                      setShowUserDropdown(false);
                    }}
                    className="w-full bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center gap-2 border border-[#023e8a]/50 shadow-xs cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 text-white" />
                    <span>Ubah Password Saya</span>
                  </button>

                  <button
                    onClick={() => {
                      logout();
                      setShowUserDropdown(false);
                    }}
                    className="w-full bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center gap-2 border border-rose-200 shadow-xs cursor-pointer"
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

      {/* MODAL PEDOMAN RESMI PERATURAN BKN NO. 7 TAHUN 2021 */}
      {showBknPdfModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white text-slate-800 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            
            {/* Modal Header */}
            <div className="p-4 sm:p-5 bg-[#023e8a] text-white flex items-center justify-between border-b border-[#012f6c] shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20 text-amber-300">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base sm:text-lg text-white flex items-center gap-2">
                    Peraturan BKN RI Nomor 7 Tahun 2021
                    <span className="text-[10px] bg-amber-400 text-slate-950 font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                      Pedoman Resmi
                    </span>
                  </h3>
                  <p className="text-xs text-slate-200">
                    Perubahan atas Peraturan BKN No. 24 Tahun 2017 tentang Tata Cara Pemberian Cuti Pegawai Negeri Sipil
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href="/assets/aistudio/peraturan_BKN_NO._7_Tahun_2021_e8a2d4c9.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-semibold border border-white/20 transition"
                  title="Buka PDF di tab browser baru"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka Tab Baru</span>
                </a>
                <button
                  onClick={() => setShowBknPdfModal(false)}
                  className="p-2 hover:bg-white/10 rounded-xl text-white transition cursor-pointer"
                  title="Tutup Modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Sub-header Tabs */}
            <div className="flex items-center justify-between px-6 pt-3 border-b border-slate-200 bg-slate-50 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveBknTab('ringkasan')}
                  className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 ${
                    activeBknTab === 'ringkasan'
                      ? 'border-[#023e8a] text-[#023e8a] bg-white rounded-t-lg shadow-2xs'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Ringkasan Ketentuan Pokok Regulasi</span>
                </button>
                <button
                  onClick={() => setActiveBknTab('pdf')}
                  className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 ${
                    activeBknTab === 'pdf'
                      ? 'border-[#023e8a] text-[#023e8a] bg-white rounded-t-lg shadow-2xs'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Dokumen Asli PDF (7 Halaman)</span>
                </button>
              </div>

              <div className="hidden sm:flex items-center gap-2 pb-2">
                <a
                  href="/assets/aistudio/peraturan_BKN_NO._7_Tahun_2021_e8a2d4c9.pdf"
                  download="Peraturan_BKN_No_7_Tahun_2021.pdf"
                  className="px-3 py-1 bg-[#023e8a] text-white hover:bg-[#012f6c] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-xs"
                >
                  <Download className="w-3 h-3" />
                  <span>Unduh File PDF</span>
                </a>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 bg-white space-y-6">
              {activeBknTab === 'ringkasan' ? (
                <div className="space-y-6">
                  {/* Status Banner */}
                  <div className="p-4 bg-[#023e8a]/5 border border-[#023e8a]/20 rounded-2xl flex items-start gap-3">
                    <Award className="w-5 h-5 text-[#023e8a] shrink-0 mt-0.5" />
                    <div className="text-xs text-slate-700 leading-relaxed">
                      <strong className="text-slate-900 block text-sm">Pedoman Implementasi LOSARI Dilmilti V Berdasarkan BKN No. 7 Tahun 2021:</strong>
                      Aplikasi ini secara murni menerapkan seluruh pasal perubahan atas Peraturan BKN No. 24 Tahun 2017, menjamin kepatuhan hukum administrasi kepegawaian dalam pemberian hak cuti PNS dan ASN.
                    </div>
                  </div>

                  {/* 6 Key Regulation Provisions Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* 1. Cuti Sakit 1 Hari vs > 1 Hari */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 hover:border-[#023e8a]/40 transition">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#023e8a]">
                        <Stethoscope className="w-4 h-4 text-[#023e8a]" />
                        <span>1. Cuti Sakit 1 Hari vs &gt; 1 Hari (Angka III.C)</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        • <strong>Sakit 1 Hari:</strong> Cukup menyampaikan surat keterangan sakit tertulis kepada <strong>Atasan Langsung</strong> dengan melampirkan surat keterangan dokter berizin praktik.
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        • <strong>Sakit &gt; 1 Hari:</strong> Harus mengajukan permintaan tertulis kepada <strong>PPK (atau pejabat delegasi)</strong> dengan melampirkan surat dokter berizin praktik resmi (dalam/luar negeri).
                      </p>
                      <span className="inline-block text-[10px] bg-sky-100 text-[#023e8a] px-2 py-0.5 rounded font-mono font-bold">
                        Jangka Waktu: Max 1 Thn (+ 6 bln Tim Penguji Kes)
                      </span>
                    </div>

                    {/* 2. Gugur Kandungan */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 hover:border-[#023e8a]/40 transition">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#023e8a]">
                        <CalendarCheck className="w-4 h-4 text-[#023e8a]" />
                        <span>2. Cuti Sakit Keguguran Kandungan (Angka III.C.9)</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        PNS yang mengalami gugur kandungan berhak atas cuti sakit untuk paling lama <strong>1 ½ (satu setengah) bulan</strong> dengan melampirkan surat keterangan dari dokter atau bidan berizin praktik.
                      </p>
                      <span className="inline-block text-[10px] bg-rose-100 text-rose-800 px-2 py-0.5 rounded font-mono font-bold">
                        Durasi Maksimal: 1,5 Bulan
                      </span>
                    </div>

                    {/* 3. Kecelakaan Menjalankan Tugas */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 hover:border-[#023e8a]/40 transition">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#023e8a]">
                        <ShieldCheck className="w-4 h-4 text-[#023e8a]" />
                        <span>3. Kecelakaan dalam Tugas Kewajiban (Angka III.C.13)</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        PNS yang mengalami kecelakaan dalam dan oleh karena menjalankan tugas kedinasan berhak atas cuti sakit <strong>sampai yang bersangkutan sembuh dari penyakitnya</strong>.
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Tetap menerima penghasilan PNS penuh: Gaji Pokok, Tunjangan Keluarga, Tunjangan Pangan, dan Tunjangan Jabatan.
                      </p>
                    </div>

                    {/* 4. Cuti Luar Negeri Wewenang PPK */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 hover:border-[#023e8a]/40 transition">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#023e8a]">
                        <Plane className="w-4 h-4 text-[#023e8a]" />
                        <span>4. Cuti yang Dijalankan di Luar Negeri (Angka IV)</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Hak cuti tahunan, besar, sakit, melahirkan, dan alasan penting yang dijalankan di <strong>luar negeri</strong> HANYA dapat diberikan oleh <strong>PPK</strong> (atau pejabat penerima kuasa).
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Dalam hal mendesak, <strong>pejabat tertinggi di tempat bekerja</strong> dapat memberikan izin sementara tertulis sebelum penetapan PPK.
                      </p>
                    </div>

                    {/* 5. Ruang Lingkup Peradilan Militer */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 hover:border-[#023e8a]/40 transition">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#023e8a]">
                        <Scale className="w-4 h-4 text-[#023e8a]" />
                        <span>5. Ruang Lingkup Hakim Militer & ASN Peradilan Militer</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Diterapkan khusus bagi <strong>Hakim Militer dan seluruh Aparatur Sipil Negara (ASN)</strong> di lingkungan <strong>Pengadilan Militer Tinggi V Makassar</strong> serta seluruh Pengadilan Militer Tingkat Pertama di bawah wilayah hukumnya.
                      </p>
                      <span className="inline-block text-[10px] bg-sky-100 text-[#023e8a] px-2 py-0.5 rounded font-mono font-bold">
                        Dilmil V-17 Makassar, Dilmil V-18 Kendari, Dilmil V-19 Manado, Dilmil V-20 Ambon, Dilmil V-21 Manokwari, Dilmil V-22 Jayapura
                      </span>
                    </div>

                    {/* 6. Hierarki Persetujuan & Pendelegasian */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 hover:border-[#023e8a]/40 transition">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#023e8a]">
                        <Building2 className="w-4 h-4 text-[#023e8a]" />
                        <span>6. Alur Persetujuan Berjenjang & Keputusan Kadilmilti</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Permohonan cuti diproses berjenjang: <strong>Verifikasi Kepegawaian (HR)</strong> &rarr; <strong>Pertimbangan Atasan Langsung</strong> &rarr; <strong>Keputusan Kepala Pengadilan Militer Tinggi V Makassar (Kadilmilti)</strong> atau Pejabat Pelaksana Harian (Plh) yang sah.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Dokumen Regulasi: Peraturan BKN No. 7 Tahun 2021 (Format PDF Resmi)</span>
                    <a
                      href="/assets/aistudio/peraturan_BKN_NO._7_Tahun_2021_e8a2d4c9.pdf"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#023e8a] font-bold hover:underline flex items-center gap-1"
                    >
                      Buka jendela terpisah <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <div className="w-full h-[600px] rounded-xl border border-slate-200 overflow-hidden bg-slate-100 flex items-center justify-center">
                    <iframe
                      src="/assets/aistudio/peraturan_BKN_NO._7_Tahun_2021_e8a2d4c9.pdf#toolbar=1"
                      title="Salinan Peraturan BKN No 7 Tahun 2021"
                      className="w-full h-full border-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
              <span>Sumber: JDIH Badan Kepegawaian Negara RI • Diundangkan 26 Juli 2021 (BNRI Tahun 2021 No. 842)</span>
              <button
                onClick={() => setShowBknPdfModal(false)}
                className="px-4 py-2 bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold rounded-xl transition cursor-pointer"
              >
                Tutup Pedoman
              </button>
            </div>

          </div>
        </div>
      )}

    </header>
  );
};
