import React, { useState, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginScreen } from './components/LoginScreen';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { Dashboard } from './components/Dashboard';
import { PengajuanCutiForm } from './components/PengajuanCutiForm';
import { PersetujuanCuti } from './components/PersetujuanCuti';
import { BawahanMonitoring } from './components/BawahanMonitoring';
import { PegawaiCRUD } from './components/PegawaiCRUD';
import { AdminNumberingSettings } from './components/AdminNumberingSettings';
import { SuratCutiPrint } from './components/SuratCutiPrint';
import { PlhLeadershipManager } from './components/PlhLeadershipManager';
import { NotificationToast } from './components/NotificationToast';
import { RegistrasiAkun } from './components/RegistrasiAkun';
import { SetupInstansi } from './components/SetupInstansi';
import { BackupRestore } from './components/BackupRestore';
import { UbahPassword } from './components/UbahPassword';
import { NotificationCenter } from './components/NotificationCenter';
import { MobileBottomNav } from './components/MobileBottomNav';
import { FonnteSettings } from './components/FonnteSettings';
import {
  DeepLinkStage,
  clearPendingLoginRedirect,
  getDeepLinkTargetUrl,
  parseDeepLinkLocation,
  readPendingLoginRedirect,
  savePendingLoginRedirect
} from './utils/deepLink';
import { ShieldAlert } from 'lucide-react';

const AccessDeniedView: React.FC<{ setActiveTab: (tab: string) => void }> = ({ setActiveTab }) => {
  const { currentUser } = useApp();
  return (
    <div className="bg-white p-8 rounded-2xl border border-rose-200 shadow-sm max-w-lg mx-auto text-center space-y-4 my-12">
      <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
        <ShieldAlert className="w-8 h-8" />
      </div>
      <h3 className="text-xl font-bold text-slate-900">Akses Ditolak (Unauthorized)</h3>
      <p className="text-xs text-slate-600 leading-relaxed">
        Akun Anda dengan role <strong className="text-slate-900 font-mono">[{currentUser.role}]</strong> tidak memiliki hak akses untuk membuka modul ini. Menu ini dibatasi secara ketat hanya untuk Administrator atau Pejabat berwenang.
      </p>
      <button
        onClick={() => setActiveTab('dashboard')}
        className="bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold px-5 py-2.5 rounded-xl text-xs transition shadow-md cursor-pointer"
      >
        Kembali ke Dashboard Utama
      </button>
    </div>
  );
};

function AppContent() {
  const { isLoggedIn, currentUser } = useApp();
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [selectedPermohonanId, setSelectedPermohonanId] = useState<string>('');
  const [deepLinkStage, setDeepLinkStage] = useState<DeepLinkStage | undefined>(undefined);
  const [pendingRedirectPath, setPendingRedirectPath] = useState<string | undefined>(() => {
    if (typeof window === 'undefined') return undefined;
    return (
      getDeepLinkTargetUrl(window.location.pathname, window.location.search) ||
      readPendingLoginRedirect(window.location.search) ||
      undefined
    );
  });

  // Redirect unauthenticated deep-link visits to /login?redirect=... and restore destination URL after login
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const applyRouteFromCurrentLocation = () => {
      if (!isLoggedIn) {
        const directTarget = getDeepLinkTargetUrl(window.location.pathname, window.location.search);
        if (directTarget) {
          savePendingLoginRedirect(directTarget);
          setPendingRedirectPath(directTarget);
          window.history.replaceState(null, '', `/login?redirect=${encodeURIComponent(directTarget)}`);
          return;
        }
        const savedRedirect = readPendingLoginRedirect(window.location.search);
        if (savedRedirect) {
          savePendingLoginRedirect(savedRedirect);
          setPendingRedirectPath(savedRedirect);
        } else {
          setPendingRedirectPath(undefined);
        }
        return;
      }

      // Logged in: restore any saved post-login deep-link target or honor current URL directly
      const pendingTarget = readPendingLoginRedirect(window.location.search);
      if (pendingTarget) {
        clearPendingLoginRedirect();
        setPendingRedirectPath(undefined);
        window.history.replaceState(null, '', pendingTarget);
      }

      const activeTarget = pendingTarget || `${window.location.pathname}${window.location.search}`;
      const [destPathname, destQuery] = activeTarget.split('?');
      const parsed = parseDeepLinkLocation(destPathname, destQuery ? `?${destQuery}` : '');

      if (parsed) {
        if (parsed.permohonanId) {
          setSelectedPermohonanId(parsed.permohonanId);
        }
        setDeepLinkStage(parsed.stage);
        setActiveTab(parsed.tab);
        return;
      }

      if (window.location.pathname === '/login') {
        window.history.replaceState(null, '', '/');
      }
      setDeepLinkStage(undefined);
      setActiveTab('dashboard');
    };

    applyRouteFromCurrentLocation();
    window.addEventListener('popstate', applyRouteFromCurrentLocation);
    return () => window.removeEventListener('popstate', applyRouteFromCurrentLocation);
  }, [isLoggedIn, currentUser?.id]);

  const handleNavigateTab = (nextTab: string) => {
    setActiveTab(nextTab);
    if (
      typeof window !== 'undefined' &&
      nextTab !== 'persetujuan' &&
      window.location.pathname !== '/'
    ) {
      setDeepLinkStage(undefined);
      window.history.replaceState(null, '', '/');
    }
  };

  if (!isLoggedIn) {
    return <LoginScreen pendingRedirectPath={pendingRedirectPath} />;
  }

  const renderTabContent = () => {
    const role = currentUser.role;
    const isAdmin = role === 'ADMIN';
    const isLeadership = isAdmin || role === 'KADILMILTI' || role === 'KADILMIL' || role === 'KADILMILTOR';
    const isApprover = isLeadership || role === 'HR' || role === 'HR_DILMIL' || role === 'HR_DILMILTOR' || role === 'ATASAN_LANGSUNG';

    switch (activeTab) {
      case 'dashboard':
        return <Dashboard setActiveTab={handleNavigateTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'pengajuan':
        return <PengajuanCutiForm setActiveTab={handleNavigateTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'persetujuan':
        if (!isApprover) return <AccessDeniedView setActiveTab={handleNavigateTab} />;
        return <PersetujuanCuti initialSelectedId={selectedPermohonanId} deepLinkStage={deepLinkStage} />;
      case 'notifikasi':
        return <NotificationCenter setActiveTab={handleNavigateTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'bawahan':
        if (!isApprover) return <AccessDeniedView setActiveTab={handleNavigateTab} />;
        return <BawahanMonitoring setSelectedPermohonanId={setSelectedPermohonanId} setActiveTab={handleNavigateTab} />;
      case 'plh_pimpinan':
        if (!isLeadership) return <AccessDeniedView setActiveTab={handleNavigateTab} />;
        return <PlhLeadershipManager />;
      case 'rekap':
        return <SuratCutiPrint selectedId={selectedPermohonanId} setActiveTab={handleNavigateTab} />;
      case 'pegawai':
      case 'setup_instansi':
      case 'backup_restore':
      case 'penomoran':
      case 'registrasi_akun':
      case 'pengaturan_fonnte':
        if (!isAdmin) return <AccessDeniedView setActiveTab={handleNavigateTab} />;
        if (activeTab === 'pegawai') return <PegawaiCRUD />;
        if (activeTab === 'setup_instansi') return <SetupInstansi />;
        if (activeTab === 'backup_restore') return <BackupRestore />;
        if (activeTab === 'penomoran') return <AdminNumberingSettings />;
        if (activeTab === 'registrasi_akun') return <RegistrasiAkun />;
        if (activeTab === 'pengaturan_fonnte') return <FonnteSettings />;
        return <Dashboard setActiveTab={handleNavigateTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'ubah_password':
        return <UbahPassword />;
      default:
        return <Dashboard setActiveTab={handleNavigateTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-800 antialiased selection:bg-amber-400 selection:text-slate-950 print:bg-white print:min-h-0 print:block print:p-0 print:m-0">
      
      {/* Top Fixed Navbar */}
      <Navbar setActiveTab={handleNavigateTab} setSelectedPermohonanId={setSelectedPermohonanId} />

      {/* Real-time Notification Banner */}
      <NotificationToast setActiveTab={handleNavigateTab} setSelectedPermohonanId={setSelectedPermohonanId} />

      {/* Main Layout Area */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex flex-col md:flex-row print:block print:max-w-none print:w-full print:p-0 print:m-0">
        
        {/* Navigation Sidebar (Desktop >= md) */}
        <Sidebar activeTab={activeTab} setActiveTab={handleNavigateTab} />

        {/* Main Content View Container */}
        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-24 md:pb-8 overflow-y-auto min-w-0 print:p-0 print:m-0 print:overflow-visible flex flex-col">
          <div className="flex-1">
            {renderTabContent()}
          </div>
          <footer className="mt-8 pt-4 border-t border-slate-200/80 text-center text-[11px] text-slate-500 print:hidden">
            <span className="font-bold text-slate-700">LOSARI DILMILTI V MAKASSAR</span>
            <span className="mx-1.5">•</span>
            <span>Layanan Online Surat &amp; Administrasi Registrasi Izin Cuti Dilmilti V Makassar</span>
          </footer>
        </main>
      </div>

      {/* Compact Mobile Bottom Navigation Bar (< md) */}
      <MobileBottomNav activeTab={activeTab} setActiveTab={handleNavigateTab} />

    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
