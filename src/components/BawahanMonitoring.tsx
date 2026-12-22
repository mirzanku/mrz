import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Users, Calendar, AlertCircle, CheckCircle, Clock, Shield, Search, Eye } from 'lucide-react';
import { isPendingStatus, isOfficiallySuspended, isApprovedFinal, getSubordinateHierarchy } from '../utils/approvalUtils';
import { isInactivePermohonan } from '../utils/cancellationStateMachine';
import { computeAnnualLeaveBalance } from '../utils/leaveBalanceUtils';

interface BawahanProps {
  setSelectedPermohonanId: (id: string) => void;
  setActiveTab: (tab: string) => void;
}

export const BawahanMonitoring: React.FC<BawahanProps> = ({ setSelectedPermohonanId, setActiveTab }) => {
  const { currentUser, pegawaiList, permohonanList } = useApp();
  const [searchTerm, setSearchTerm] = useState('');

  // Determine recursive subordinates (direct + subordinates of direct subordinates, excluding self)
  const hierarchy = getSubordinateHierarchy(currentUser.id, pegawaiList);
  let mySubordinates = pegawaiList.filter(p => hierarchy.ids.includes(p.id));

  if (currentUser.role === 'KADILMILTI' || currentUser.role === 'ADMIN') {
    // Kadilmilti and Admin oversee all court personnel (excluding own account)
    mySubordinates = pegawaiList.filter(p => p.id !== currentUser.id);
  }

  const filteredSubordinates = mySubordinates.filter(s => 
    (s.nama || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (s.nipNrp || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (s.jabatan || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      
      {/* Top Banner */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-amber-600" />
            Dashboard Pemantauan Status Cuti Bawahan
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Pantau ketersediaan personel, jadwal cuti aktif, dan riwayat pengajuan bawahan langsung maupun turunan struktur di bawah kewenangan Anda.
          </p>
        </div>

        <div className="bg-[#023e8a] text-white px-4 py-2 rounded-xl text-xs flex items-center gap-2 border border-[#012f6c] shadow-xs">
          <Shield className="w-4 h-4 text-amber-300" />
          <span>Atasan: <strong className="text-amber-300">{currentUser.nama}</strong> ({currentUser.jabatan})</span>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Cari nama bawahan, NIP/NRP, atau jabatan..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
          />
        </div>
        <div className="text-xs text-slate-500 font-semibold">
          Total Bawahan Dipantau: <strong className="text-slate-900">{filteredSubordinates.length} Personel</strong>
        </div>
      </div>

      {/* Grid of Subordinates */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredSubordinates.map(sub => {
          const subRequests = permohonanList.filter(p => p.pegawaiId === sub.id);
          const pendingSubRequests = subRequests.filter(p => isPendingStatus(p));
          const suspendedSubRequests = subRequests.filter(p => isOfficiallySuspended(p));
          const activeApprovedLeaves = subRequests.filter(p => isApprovedFinal(p));
          const activePlhRequest = subRequests.find(p => !isInactivePermohonan(p) && Boolean(p.plhNama));
          const subBalance = computeAnnualLeaveBalance(sub.kuotaCuti);
          const sisaKuota = subBalance.sisaTotal;

          return (
            <div key={sub.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col justify-between hover:border-[#023e8a] transition">
              <div className="p-5">
                <div className="flex items-start justify-between">
                  <div className="w-10 h-10 rounded-full bg-[#023e8a] text-amber-300 font-black flex items-center justify-center text-sm shadow border border-[#012f6c]">
                    {sub.nama.charAt(0)}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {hierarchy.depthById[sub.id] !== undefined && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          hierarchy.depthById[sub.id] === 1
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        }`}
                      >
                        {hierarchy.depthById[sub.id] === 1 ? 'Langsung' : `Tk. ${hierarchy.depthById[sub.id]}`}
                      </span>
                    )}
                    <span className="text-[10px] uppercase font-mono font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                      {sub.kategori}
                    </span>
                  </div>
                </div>

                <h3 className="font-bold text-sm text-slate-900 mt-3">{sub.nama}</h3>
                <p className="text-xs text-slate-500">{sub.jabatan}</p>
                <p className="text-[11px] font-mono text-slate-400 mt-0.5">NIP/NRP: {sub.nipNrp}</p>

                {/* Leave Quota Metrics */}
                <div className="mt-4 space-y-2">
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="px-3 py-2.5 bg-amber-50/70 rounded-xl border border-amber-200/70 space-y-1">
                      <span className="text-[10px] text-amber-900/80 uppercase font-semibold block leading-tight">Sisa Cuti N &amp; N-1</span>
                      <span className="text-base font-black text-amber-700 block leading-tight">{sisaKuota} Hari</span>
                      <span className="text-[9px] text-amber-800/80 block leading-tight">N-1: {subBalance.sisaN1} • N: {subBalance.sisaN}</span>
                    </div>
                    <div className="px-3 py-2.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1">
                      <span className="text-[10px] text-slate-500 uppercase font-semibold block leading-tight">Cuti Terpakai</span>
                      <span className="text-base font-black text-slate-700 block leading-tight">{subBalance.terpakaiTotal} Hari</span>
                      <span className="text-[9px] text-slate-500 block leading-tight">N-1: {subBalance.terpakaiN1} • N: {subBalance.terpakaiN}</span>
                    </div>
                  </div>
                  <div className={`px-2.5 py-1 rounded-lg border text-[10px] font-semibold flex items-center justify-between gap-2 ${
                    subBalance.hasActiveSk
                      ? 'bg-emerald-50/80 text-emerald-800 border-emerald-200'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}>
                    <span className="truncate">N-1: {subBalance.sumberN1Label}</span>
                    <span className="shrink-0 font-mono">{subBalance.diakuiN1} hr</span>
                  </div>
                </div>

                {/* Status Indicator */}
                <div className="mt-4 space-y-2">
                  {pendingSubRequests.length > 0 ? (
                    <div className="p-2.5 bg-amber-50 text-amber-900 text-xs rounded-xl border border-amber-200 flex items-center gap-2 font-semibold animate-pulse">
                      <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                      Ada {pendingSubRequests.length} pengajuan menunggu persetujuan!
                    </div>
                  ) : (
                    <div className="p-2 bg-emerald-50 text-emerald-800 text-xs rounded-xl border border-emerald-100 flex items-center gap-2">
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                      Tidak ada permohonan pending
                    </div>
                  )}
                  {suspendedSubRequests.length > 0 && (
                    <div className="p-2 bg-orange-50 text-orange-900 text-[11px] rounded-xl border border-orange-200 flex items-center gap-1.5 font-semibold">
                      <AlertCircle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                      {suspendedSubRequests.length} cuti ditangguhkan (hak cuti utuh)
                    </div>
                  )}

                  {activePlhRequest && activePlhRequest.plhNama && (
                    <div className="p-2 bg-amber-50/60 rounded-xl border border-amber-200/60 text-[11px]">
                      <span className="text-slate-500 font-medium">Pelaksana Harian (Plh): </span>
                      <strong className="text-amber-900">{activePlhRequest.plhNama}</strong>
                      <span className="text-[10px] block font-semibold text-emerald-700">
                        {activePlhRequest.plhPersetujuan?.disetujui ? '✓ Plh Bersedia' : '⏳ Menunggu Konfirmasi Plh'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Card Footer: History Stream */}
              <div className="p-3 bg-slate-50 border-t border-slate-100 text-xs flex items-center justify-between">
                <span className="text-slate-500 font-medium">Total Permohonan: {subRequests.length}</span>
                {pendingSubRequests.length > 0 && (
                  <button
                    onClick={() => {
                      setSelectedPermohonanId(pendingSubRequests[0].id);
                      setActiveTab('persetujuan');
                    }}
                    className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-[11px] shadow transition flex items-center gap-1"
                  >
                    <Eye className="w-3 h-3" />
                    Proses
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

    </div>
  );
};
