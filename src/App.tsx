import React, { useState } from 'react';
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
import { XamppExport } from './components/XamppExport';
import { PlhLeadershipManager } from './components/PlhLeadershipManager';
import { NotificationToast } from './components/NotificationToast';
import { RegistrasiAkun } from './components/RegistrasiAkun';

function AppContent() {
  const { isLoggedIn } = useApp();
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [selectedPermohonanId, setSelectedPermohonanId] = useState<string>('');

  if (!isLoggedIn) {
    return <LoginScreen />;
  }

  const renderTabContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
      case 'pengajuan':
        return <PengajuanCutiForm setActiveTab={setActiveTab} />;
      case 'persetujuan':
        return <PersetujuanCuti />;
      case 'bawahan':
        return <BawahanMonitoring setSelectedPermohonanId={setSelectedPermohonanId} setActiveTab={setActiveTab} />;
      case 'plh_pimpinan':
        return <PlhLeadershipManager />;
      case 'pegawai':
        return <PegawaiCRUD />;
      case 'penomoran':
        return <AdminNumberingSettings />;
      case 'rekap':
        return <SuratCutiPrint selectedId={selectedPermohonanId} />;
      case 'registrasi_akun':
        return <RegistrasiAkun />;
      case 'xampp':
        return <XamppExport />;
      default:
        return <Dashboard setActiveTab={setActiveTab} setSelectedPermohonanId={setSelectedPermohonanId} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-800 antialiased selection:bg-amber-400 selection:text-slate-950">
      
      {/* Top Fixed Navbar */}
      <Navbar />

      {/* Real-time Notification Banner */}
      <NotificationToast />

      {/* Main Layout Area */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex flex-col md:flex-row">
        
        {/* Navigation Sidebar */}
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />

        {/* Main Content View Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto min-w-0">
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
