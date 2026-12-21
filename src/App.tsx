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

  // Default to Dashboard when logging in
  useEffect(() => {
    if (isLoggedIn) {
      setActiveTab('dashboard');
    }
  }, [isLoggedIn, currentUser?.id]);

  if (!isLoggedIn) {
    return <LoginScreen />;
  }

  const renderTabContent = () => {
    const role = currentUser.role;
    const isAdmin = role === 'ADMIN';
    const isLeadership = isAdmin || role === 'KADILMILTI' || role === 'KADILMIL' || role === 'KADILMILTOR';
    const isApprover = isLeadership || role === 'HR' || role === 'HR_DILMIL' || role === 'HR_DILMILTOR' || role === 'ATASAN_LANGSUNG';

    switch (activeTab) {
      case 'dashboard':
        return <Dashboard setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'pengajuan':
        return <PengajuanCutiForm setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'persetujuan':
        if (!isApprover) return <AccessDeniedView setActiveTab={setActiveTab} />;
        return <PersetujuanCuti initialSelectedId={selectedPermohonanId} />;
      case 'notifikasi':
        return <NotificationCenter setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'bawahan':
        if (!isApprover) return <AccessDeniedView setActiveTab={setActiveTab} />;
        return <BawahanMonitoring setSelectedPermohonanId={setSelectedPermohonanId} setActiveTab={setActiveTab} />;
      case 'plh_pimpinan':
        if (!isLeadership) return <AccessDeniedView setActiveTab={setActiveTab} />;
        return <PlhLeadershipManager />;
      case 'rekap':
        return <SuratCutiPrint selectedId={selectedPermohonanId} setActiveTab={setActiveTab} />;
      case 'pegawai':
      case 'setup_instansi':
      case 'backup_restore':
      case 'penomoran':
      case 'registrasi_akun':
      case 'pengaturan_fonnte':
        if (!isAdmin) return <AccessDeniedView setActiveTab={setActiveTab} />;
        if (activeTab === 'pegawai') return <PegawaiCRUD />;
        if (activeTab === 'setup_instansi') return <SetupInstansi />;
        if (activeTab === 'backup_restore') return <BackupRestore />;
        if (activeTab === 'penomoran') return <AdminNumberingSettings />;
        if (activeTab === 'registrasi_akun') return <RegistrasiAkun />;
        if (activeTab === 'pengaturan_fonnte') return <FonnteSettings />;
        return <Dashboard setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'ubah_password':
        return <UbahPassword />;
      default:
        return <Dashboard setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-800 antialiased selection:bg-amber-400 selection:text-slate-950 print:bg-white print:min-h-0 print:block print:p-0 print:m-0">
      
      {/* Top Fixed Navbar */}
      <Navbar setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />

      {/* Real-time Notification Banner */}
      <NotificationToast setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />

      {/* Main Layout Area */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex flex-col md:flex-row print:block print:max-w-none print:w-full print:p-0 print:m-0">
        
        {/* Navigation Sidebar (Desktop >= md) */}
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />

        {/* Main Content View Container */}
        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-24 md:pb-8 overflow-y-auto min-w-0 print:p-0 print:m-0 print:overflow-visible">
          {renderTabContent()}
        </main>
      </div>

      {/* Compact Mobile Bottom Navigation Bar (< md) */}
      <MobileBottomNav activeTab={activeTab} setActiveTab={setActiveTab} />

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
