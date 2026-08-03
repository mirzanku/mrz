import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { downloadXamppZip } from '../utils/downloadXamppZip';
import { 
  CalendarCheck2, 
  Hourglass, 
  CheckCircle2, 
  XCircle, 
  FileText, 
  Users, 
  Clock, 
  ShieldAlert,
  ArrowRight,
  TrendingUp,
  Building2,
  UserCheck,
  Filter,
  ShieldCheck,
  Search,
  Download,
  FolderArchive
} from 'lucide-react';

interface DashboardProps {
  setActiveTab: (tab: string) => void;
  setSelectedPermohonanId: (id: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ setActiveTab, setSelectedPermohonanId }) => {
  const { currentUser, permohonanList, pegawaiList, plhDelegations } = useApp();

  // Role privilege check: Admin, HR, or Kadilmilti (Pimpinan Tertinggi) have full viewing access
  const isHighLevelRole = currentUser.role === 'ADMIN' || currentUser.role === 'HR' || currentUser.role === 'KADILMILTI';

  // Filter state for "Daftar Permohonan Cuti Terbaru"
  // Default to SUBORDINATES for standard officers/atasan, or ALL for Admin/HR/Kadilmilti
  const [recentFilter, setRecentFilter] = useState<'SUBORDINATES' | 'ALL'>(
    isHighLevelRole ? 'ALL' : 'SUBORDINATES'
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [isZipping, setIsZipping] = useState(false);

  // Direct subordinates of current user
  const directSubordinateIds = pegawaiList
    .filter(p => p.atasanLangsungId === currentUser.id)
    .map(p => p.id);

  // Filtered requests list
  const recentPermohonanList = permohonanList.filter(p => {
    // Search match
    const matchesSearch = 
      p.namaPegawai.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.nomorSurat.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.jabatan.toLowerCase().includes(searchTerm.toLowerCase());

    if (!matchesSearch) return false;

    if (isHighLevelRole && recentFilter === 'ALL') {
      return true; // Full view for Admin, HR, Kadilmilti
    }

    // Direct subordinate view: only direct subordinates, self, or assigned Plh
    return (
      directSubordinateIds.includes(p.pegawaiId) ||
      p.pegawaiId === currentUser.id ||
      p.plhPegawaiId === currentUser.id
    );
  });

  // Metrics calculation
  const totalApproved = permohonanList.filter(p => p.status === 'DISETUJUI' || p.status === 'DISETUJUI_DENGAN_PERUBAHAN').length;
  const totalPending = permohonanList.filter(p => p.status.startsWith('MENUNGGU')).length;
  const totalRejected = permohonanList.filter(p => p.status === 'DITOLAK' || p.status === 'DITANGGUHKAN').length;

  // Subordinates calculation
  const mySubordinates = pegawaiList.filter(p => p.atasanLangsungId === currentUser.id);

  // My leave requests
  const myLeaves = permohonanList.filter(p => p.pegawaiId === currentUser.id);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'DISETUJUI':
        return <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full border border-emerald-300">Disetujui Kadilmilti</span>;
      case 'DISETUJUI_DENGAN_PERUBAHAN':
        return <span className="px-2.5 py-1 bg-teal-100 text-teal-800 text-xs font-bold rounded-full border border-teal-300">Disetujui Dg Perubahan</span>;
      case 'MENUNGGU_VERIFIKASI_HR':
        return <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full border border-amber-300">Verifikasi HR</span>;
      case 'MENUNGGU_ATASAN_LANGSUNG':
        return <span className="px-2.5 py-1 bg-sky-100 text-sky-800 text-xs font-bold rounded-full border border-sky-300">Persetujuan Atasan</span>;
      case 'MENUNGGU_KADILMILTI':
        return <span className="px-2.5 py-1 bg-indigo-100 text-indigo-800 text-xs font-bold rounded-full border border-indigo-300">Keputusan Kadilmilti</span>;
      case 'DITANGGUHKAN':
        return <span className="px-2.5 py-1 bg-orange-100 text-orange-800 text-xs font-bold rounded-full border border-orange-300">Ditangguhkan</span>;
      default:
        return <span className="px-2.5 py-1 bg-rose-100 text-rose-800 text-xs font-bold rounded-full border border-rose-300">Ditolak</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* XAMPP PHP Project Full ZIP Banner */}
      <div className="bg-gradient-to-r from-emerald-900/90 via-slate-900 to-teal-950 border-2 border-emerald-500/40 rounded-2xl p-4 sm:p-5 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400 shrink-0">
            <FolderArchive className="w-6 h-6 animate-bounce" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider bg-emerald-500 text-slate-950 px-2 py-0.5 rounded-full">
                PAKET XAMPP SIAP
              </span>
              <span className="text-xs text-emerald-300 font-semibold">
                Sesuai dengan Seluruh Fitur & Tampilan Preview
              </span>
            </div>
            <h4 className="text-base font-bold text-white mt-1">
              File PHP Native & Database MySQL E-Cuti Dilmilti + Dilmiltor (XAMPP)
            </h4>
            <p className="text-xs text-slate-300 mt-0.5">
              Termasuk fitur Login, Form Pengajuan Cuti, Panel Persetujuan Berjenjang, Monitoring Bawahan, CRUD Pegawai, dan Cetak Surat.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => downloadXamppZip(() => setIsZipping(true), () => setIsZipping(false))}
            disabled={isZipping}
            className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black px-4 py-2.5 rounded-xl text-xs transition shadow-md flex items-center gap-2 active:scale-95 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {isZipping ? 'Mengemas ZIP...' : 'Download ZIP Project'}
          </button>
          <button
            onClick={() => setActiveTab('xampp_export')}
            className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-3.5 py-2.5 rounded-xl text-xs transition border border-slate-600"
          >
            Lihat Kode PHP
          </button>
        </div>
      </div>
      
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950 p-6 rounded-2xl text-white shadow-xl border border-slate-700/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-amber-400 font-semibold text-xs uppercase tracking-wider">
            <Building2 className="w-4 h-4" />
            Pengadilan Militer Tinggi • Sistem Manajemen Cuti Digital
          </div>
          <h2 className="text-2xl font-black mt-1 text-slate-100">
            Selamat Datang, {currentUser.nama}
          </h2>
          <p className="text-sm text-slate-300 mt-1 max-w-2xl">
            {currentUser.jabatan} — Unit: <span className="text-amber-300 font-semibold">{currentUser.unitBagian}</span>
          </p>
        </div>

        <div className="flex items-center gap-3 bg-slate-950/60 p-3 rounded-xl border border-amber-500/30">
          <div className="text-right">
            <div className="text-xs text-slate-400">Sisa Cuti Tahunan Anda</div>
            <div className="text-xl font-black text-amber-400">
              {currentUser.kuotaCuti.tahunIni + currentUser.kuotaCuti.tahunLalu - currentUser.kuotaCuti.terpakai} Hari
            </div>
            <div className="text-[10px] text-slate-400">N: {currentUser.kuotaCuti.tahunIni} | N-1: {currentUser.kuotaCuti.tahunLalu} | Terpakai: {currentUser.kuotaCuti.terpakai}</div>
          </div>
          <button
            onClick={() => setActiveTab('pengajuan')}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs transition shadow-lg flex items-center gap-1.5 shrink-0"
          >
            + Ajukan Cuti
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Permohonan</p>
            <h3 className="text-2xl font-black text-slate-900 mt-1">{permohonanList.length}</h3>
            <span className="text-[11px] text-slate-500">Seluruh dokumen terdaftar</span>
          </div>
          <div className="w-12 h-12 bg-slate-100 text-slate-700 rounded-xl flex items-center justify-center font-bold">
            <FileText className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-amber-200 bg-amber-50/30 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-amber-800 uppercase tracking-wider">Perlu Persetujuan</p>
            <h3 className="text-2xl font-black text-amber-900 mt-1">{totalPending}</h3>
            <span className="text-[11px] text-amber-700 font-medium">Dalam proses alur hirarki</span>
          </div>
          <div className="w-12 h-12 bg-amber-500 text-slate-950 rounded-xl flex items-center justify-center font-bold shadow-md">
            <Hourglass className="w-6 h-6 animate-spin" style={{ animationDuration: '8s' }} />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-emerald-200 bg-emerald-50/30 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-emerald-800 uppercase tracking-wider">Telah Disetujui</p>
            <h3 className="text-2xl font-black text-emerald-900 mt-1">{totalApproved}</h3>
            <span className="text-[11px] text-emerald-700 font-medium">Surat izin terbit</span>
          </div>
          <div className="w-12 h-12 bg-emerald-500 text-white rounded-xl flex items-center justify-center font-bold shadow-md">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-rose-200 bg-rose-50/30 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-rose-800 uppercase tracking-wider">Ditangguhkan / Ditolak</p>
            <h3 className="text-2xl font-black text-rose-900 mt-1">{totalRejected}</h3>
            <span className="text-[11px] text-rose-700 font-medium">Perlu penyesuaian/revisi</span>
          </div>
          <div className="w-12 h-12 bg-rose-500 text-white rounded-xl flex items-center justify-center font-bold shadow-md">
            <XCircle className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Main Grid: Pending Approvals & Recent Leave Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column (2 cols): Permohonan Terbaru */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            
            {/* Table Header & Controls */}
            <div className="p-4 bg-slate-900 text-white space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-amber-400" />
                  <h3 className="font-bold text-sm">Daftar Permohonan Cuti Terbaru</h3>
                </div>
                
                <button 
                  onClick={() => setActiveTab('persetujuan')}
                  className="text-xs text-amber-400 hover:underline flex items-center gap-1 font-semibold shrink-0"
                >
                  Lihat Semua Panel <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Subordinate Filter Controls & Search */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs">
                
                {/* Filter Scope Toggle Buttons */}
                <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 gap-1">
                  <button
                    onClick={() => setRecentFilter('SUBORDINATES')}
                    className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition text-[11px] ${
                      recentFilter === 'SUBORDINATES'
                        ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    Bawahan Langsung & Saya
                  </button>

                  {isHighLevelRole ? (
                    <button
                      onClick={() => setRecentFilter('ALL')}
                      className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition text-[11px] ${
                        recentFilter === 'ALL'
                          ? 'bg-amber-500 text-slate-950 shadow-sm font-black'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Semua Pegawai ({currentUser.role})
                    </button>
                  ) : (
                    <span 
                      className="px-2.5 py-1 text-[10px] text-slate-500 italic font-medium cursor-not-allowed"
                      title="Akses melihat seluruh pegawai hanya untuk Admin, HR, dan Kadilmilti"
                    >
                      (Akses Terbatas Atasan)
                    </span>
                  )}
                </div>

                {/* Quick Search */}
                <div className="relative w-full sm:w-48">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    placeholder="Cari permohonan..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:ring-1 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

              </div>
            </div>

            {/* Scope Information Bar */}
            <div className="bg-amber-50/80 px-4 py-2 border-b border-amber-200/70 flex items-center justify-between text-xs text-amber-900 font-medium">
              <div className="flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  {recentFilter === 'SUBORDINATES' ? (
                    <>
                      Mode Tampilan: <strong>Hanya Bawahan Langsung Saya ({mySubordinates.length} Personel)</strong> & Pengajuan Saya
                    </>
                  ) : (
                    <>
                      Mode Tampilan: <strong>Seluruh Permohonan Pegawai</strong> (Otoritas Khusus {currentUser.role})
                    </>
                  )}
                </span>
              </div>
              <span className="font-bold text-[11px] bg-amber-200/80 text-amber-950 px-2 py-0.5 rounded-full">
                {recentPermohonanList.length} Permohonan
              </span>
            </div>

            <div className="divide-y divide-slate-100 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                    <th className="p-3">No. Surat</th>
                    <th className="p-3">Pemohon</th>
                    <th className="p-3">Jenis Cuti</th>
                    <th className="p-3">Tanggal</th>
                    <th className="p-3">Status Hirarki</th>
                    <th className="p-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentPermohonanList.length > 0 ? (
                    recentPermohonanList.slice(0, 8).map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50 transition">
                        <td className="p-3 font-mono text-slate-700 font-semibold">{item.nomorSurat}</td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{item.namaPegawai}</div>
                          <div className="text-[10px] text-slate-500">{item.pangkatGolongan} — {item.jabatan}</div>
                        </td>
                        <td className="p-3">
                          <span className="font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                            {item.jenisCuti.replace('CUTI_', '')}
                          </span>
                        </td>
                        <td className="p-3 text-slate-600 font-medium">
                          {item.tanggalMulai} s/d {item.tanggalSelesai}
                          <span className="block text-[10px] text-slate-400">({item.jumlahHari} hari)</span>
                        </td>
                        <td className="p-3">{getStatusBadge(item.status)}</td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => {
                              setSelectedPermohonanId(item.id);
                              setActiveTab('rekap');
                            }}
                            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-[11px] font-semibold transition"
                          >
                            Cetak / Detail
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500">
                        <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="font-bold text-slate-700">Tidak ada permohonan cuti ditemukan.</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {recentFilter === 'SUBORDINATES' 
                            ? 'Belum ada bawahan langsung Anda yang mengajukan permohonan cuti.' 
                            : 'Tidak ada data permohonan sesuai pencarian.'}
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column (1 col): Subordinates Monitoring & Quick Info */}
        <div className="space-y-6">
          
          {/* Subordinates Quick Widget */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-600" />
                Bawahan Langsung Saya ({mySubordinates.length})
              </h3>
              <button 
                onClick={() => setActiveTab('bawahan')}
                className="text-xs text-amber-600 hover:underline font-bold"
              >
                Pantau
              </button>
            </div>

            {mySubordinates.length === 0 ? (
              <p className="text-xs text-slate-500 italic">
                Anda tidak memiliki bawahan langsung dalam peta struktur saat ini.
              </p>
            ) : (
              <div className="space-y-3">
                {mySubordinates.map(sub => {
                  const subLeaves = permohonanList.filter(p => p.pegawaiId === sub.id && (p.status === 'DISETUJUI' || p.status === 'DISETUJUI_DENGAN_PERUBAHAN'));
                  const sisa = sub.kuotaCuti.tahunIni + sub.kuotaCuti.tahunLalu - sub.kuotaCuti.terpakai;
                  return (
                    <div key={sub.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-xs text-slate-900">{sub.nama}</div>
                        <div className="text-[10px] text-slate-500">{sub.jabatan}</div>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold text-slate-800 block">Sisa: {sisa} hr</span>
                        <span className="text-[10px] text-emerald-600 font-semibold">{subLeaves.length} Cuti</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Plh Pimpinan & Atasan Delegations */}
          <div className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-5 rounded-2xl border border-indigo-900 shadow-md space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-indigo-800">
              <h3 className="font-bold text-xs uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-amber-400" />
                Delegasi Plh Pimpinan & Atasan
              </h3>
              <button
                onClick={() => setActiveTab('plh_pimpinan')}
                className="text-[10px] bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-2 py-0.5 rounded transition"
              >
                Kelola Plh →
              </button>
            </div>

            {plhDelegations.filter(d => d.aktif).length === 0 ? (
              <p className="text-xs text-slate-400 italic">
                Tidak ada penunjukan Plh pimpinan yang aktif saat ini.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {plhDelegations.filter(d => d.aktif).map(item => (
                  <div key={item.id} className="p-2.5 bg-indigo-900/60 rounded-xl border border-indigo-700/80 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-amber-300">
                        {item.jabatanTarget === 'KADILMILTI' ? 'Plh. Kadilmilti' : item.jabatanTarget === 'WAKADILMILTI' ? 'Plh. Wakadilmilti' : 'Plh. Atasan Langsung'}
                      </span>
                      <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-500/30 font-mono">
                        AKTIF
                      </span>
                    </div>
                    <div className="font-bold text-white text-xs">{item.plhNama}</div>
                    <div className="text-[10px] text-slate-300">Definitif: {item.pejabatDefinitifNama}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Plh (Pelaksana Harian) Pemohon Cuti Widget */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-amber-600" />
                Plh Tugas Pemohon Cuti
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                {permohonanList.filter(p => p.plhNama).length} Terdaftar
              </span>
            </div>

            {permohonanList.filter(p => p.plhNama).length === 0 ? (
              <p className="text-xs text-slate-500 italic">
                Belum ada pelimpahan tugas Plh yang terdaftar.
              </p>
            ) : (
              <div className="space-y-3">
                {permohonanList
                  .filter(p => p.plhNama)
                  .slice(0, 3)
                  .map(item => (
                    <div key={item.id} className="p-3 rounded-xl bg-amber-50/50 border border-amber-200/60 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{item.namaPegawai}</span>
                        <span className="text-[10px] text-slate-500">{item.tanggalMulai} s/d {item.tanggalSelesai}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 flex items-center gap-1">
                        <span>Plh:</span> <strong className="text-amber-900">{item.plhNama}</strong>
                      </div>
                      <div className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                        <span>Status Plh:</span>
                        <span>{item.plhPersetujuan?.disetujui ? '✓ Bersedia' : item.plhPersetujuan?.disetujui === false ? '✕ Menolak' : '⏳ Menunggu Respon'}</span>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Institutional Info & Hierarchy Explanation */}
          <div className="bg-slate-900 p-5 rounded-2xl text-white border border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
              <ShieldAlert className="w-4 h-4" />
              Alur Persetujuan Cuti Dilmilti
            </div>
            <ol className="text-xs space-y-2 text-slate-300 pl-4 list-decimal marker:text-amber-400">
              <li><strong>Pengajuan Pegawai:</strong> Pemohon mengisi formulir permohonan.</li>
              <li><strong>Verifikasi HR:</strong> Kasubbag Kepegawaian memverifikasi sisa kuota & kelengkapan.</li>
              <li><strong>Pertimbangan Atasan Langsung:</strong> Atasan memberikan rekomendasi.</li>
              <li><strong>Keputusan Kadilmilti:</strong> Kepala Pengadilan Militer Tinggi menerbitkan keputusan final & Surat Izin Cuti.</li>
            </ol>
          </div>

        </div>

      </div>

    </div>
  );
};
