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
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'pengajuan':
        return <PengajuanCutiForm setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'persetujuan':
        return <PersetujuanCuti />;
      case 'bawahan':
        return <BawahanMonitoring setSelectedPermohonanId={setSelectedPermohonanId} setActiveTab={setActiveTab} />;
      case 'plh_pimpinan':
        return <PlhLeadershipManager />;
      case 'pegawai':
        return <PegawaiCRUD />;
      case 'setup_instansi':
        return <SetupInstansi />;
      case 'backup_restore':
        return <BackupRestore />;
      case 'penomoran':
        return <AdminNumberingSettings />;
      case 'rekap':
        return <SuratCutiPrint selectedId={selectedPermohonanId} />;
      case 'registrasi_akun':
        return <RegistrasiAkun />;
      case 'ubah_password':
        return <UbahPassword />;
      default:
        return <Dashboard setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-800 antialiased selection:bg-amber-400 selection:text-slate-950 print:bg-white print:min-h-0 print:block print:p-0 print:m-0">
      
      {/* Top Fixed Navbar */}
      <Navbar setActiveTab={setActiveTab} />

      {/* Real-time Notification Banner */}
      <NotificationToast />

      {/* Main Layout Area */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex flex-col md:flex-row print:block print:max-w-none print:w-full print:p-0 print:m-0">
        
        {/* Navigation Sidebar */}
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />

        {/* Main Content View Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto min-w-0 print:p-0 print:m-0 print:overflow-visible">
          {renderTabContent()}
        </main>
      </div>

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
