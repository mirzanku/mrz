import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { PlhDelegation } from '../types';
import { UserCheck, ShieldCheck, Plus, Trash2, CheckCircle2, XCircle, Calendar, FileText, ArrowRight, AlertCircle, ToggleLeft, ToggleRight } from 'lucide-react';

export const PlhLeadershipManager: React.FC = () => {
  const { 
    currentUser, 
    setCurrentUser,
    pegawaiList, 
    plhDelegations, 
    addPlhDelegation, 
    deletePlhDelegation, 
    togglePlhDelegationStatus 
  } = useApp();

  const [showForm, setShowForm] = useState(false);
  const [jabatanTarget, setJabatanTarget] = useState<'KADILMILTI' | 'WAKADILMILTI' | 'ATASAN_LANGSUNG'>('KADILMILTI');
  const [pejabatDefinitifId, setPejabatDefinitifId] = useState('');
  const [plhPegawaiId, setPlhPegawaiId] = useState('');
  const [alasanPenunjukan, setAlasanPenunjukan] = useState('');
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalSelesai, setTanggalSelesai] = useState('');

  // Guard: KADILMILTI and HR roles can access delegasi pimpinan
  const allowedRoles = ['KADILMILTI', 'HR', 'HR_DILMIL', 'HR_DILMILTOR'];
  if (!allowedRoles.includes(currentUser.role)) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
        <h3 className="font-bold text-slate-800 text-base">Akses Terbatas</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Menu Pengelolaan Delegasi Plh Pimpinan hanya dapat diakses oleh user dengan role <strong>Kadilmilti / HR</strong>.
        </p>
      </div>
    );
  }

  // Handle Target Position Selection change to auto-fill official
  const handlePositionChange = (target: 'KADILMILTI' | 'WAKADILMILTI' | 'ATASAN_LANGSUNG') => {
    setJabatanTarget(target);
    if (target === 'KADILMILTI') {
      const kadilmilti = pegawaiList.find(p => p.role === 'KADILMILTI');
      if (kadilmilti) setPejabatDefinitifId(kadilmilti.id);
    } else if (target === 'WAKADILMILTI') {
      const wakadilmilti = pegawaiList.find(p => (p.jabatan || '').toLowerCase().includes('wakil'));
      if (wakadilmilti) setPejabatDefinitifId(wakadilmilti.id);
    } else {
      setPejabatDefinitifId('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!plhPegawaiId || !alasanPenunjukan || !tanggalMulai || !tanggalSelesai) {
      alert('Mohon lengkapi seluruh formulir penunjukan Plh!');
      return;
    }

    const official = pegawaiList.find(p => p.id === pejabatDefinitifId) || pegawaiList.find(p => p.role === 'KADILMILTI');
    const plhOfficer = pegawaiList.find(p => p.id === plhPegawaiId);

    if (!official || !plhOfficer) {
      alert('Pilih pejabat definitif dan pegawai Plh yang valid!');
      return;
    }

    addPlhDelegation({
      jabatanTarget,
      pejabatDefinitifId: official.id,
      pejabatDefinitifNama: official.nama,
      pejabatDefinitifJabatan: official.jabatan,
      plhPegawaiId: plhOfficer.id,
      plhNama: plhOfficer.nama,
      plhNipNrp: plhOfficer.nipNrp,
      plhJabatan: plhOfficer.jabatan,
      alasanPenunjukan,
      tanggalMulai,
      tanggalSelesai,
      aktif: true
    });

    setShowForm(false);
    setAlasanPenunjukan('');
    setTanggalMulai('');
    setTanggalSelesai('');
    setPlhPegawaiId('');
    alert(`Berhasil menetapkan ${plhOfficer.nama} sebagai Plh ${jabatanTarget}!`);
  };

  const getPositionTitle = (target: string) => {
    switch (target) {
      case 'KADILMILTI':
        return 'Plh. Kepala Pengadilan Militer Tinggi (Kadilmilti)';
      case 'WAKADILMILTI':
        return 'Plh. Wakil Kepala Dilmilti (Wakadilmilti)';
      case 'ATASAN_LANGSUNG':
        return 'Plh. Atasan Langsung (Kasubbag / Panitera / Sekretaris)';
      default:
        return 'Pelaksana Harian (Plh)';
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] text-white p-6 rounded-2xl border border-[#023e8a]/50 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs px-2.5 py-0.5 rounded-full font-bold">
            <ShieldCheck className="w-3.5 h-3.5" />
            Manajemen Delegasi Wewenang Kedinasan
          </div>
          <h2 className="text-xl font-bold tracking-tight">
            Penunjukan Pelaksana Harian (Plh) Pimpinan & Atasan
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            Pengaturan resmi penunjukan Pelaksana Harian (Plh) untuk Jabatan **Kadilmilti**, **Wakadilmilti**, dan **Atasan Langsung** saat pimpinan/atasan definitif sedang dinas luar, cuti, atau berhalangan sementara. Personel Plh memiliki wewenang sah melakukan persetujuan & pengesahan cuti.
          </p>
        </div>

        <button
          onClick={() => {
            setShowForm(!showForm);
            handlePositionChange('KADILMILTI');
          }}
          className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-2 shadow-lg transition shrink-0"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Batal Tambah' : 'Tambah Penunjukan Plh'}
        </button>
      </div>

      {/* Form Tambah Penunjukan Plh */}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white p-6 rounded-2xl border-2 border-amber-500 shadow-xl space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-amber-600" />
              Formulir SK Penunjukan Pelaksana Harian (Plh)
            </h3>
            <span className="text-xs text-slate-500">Dilmilti Official Delegation Form</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            
            {/* Target Position */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">Target Jabatan Plh *</label>
              <select
                value={jabatanTarget}
                onChange={e => handlePositionChange(e.target.value as any)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900 focus:ring-2 focus:ring-[#023e8a]"
              >
                <option value="KADILMILTI">Plh. Kepala Pengadilan Militer Tinggi (Kadilmilti)</option>
                <option value="WAKADILMILTI">Plh. Wakil Kepala Dilmilti (Wakadilmilti)</option>
                <option value="ATASAN_LANGSUNG">Plh. Atasan Langsung (Kasubbag / Panitera / Sekretaris)</option>
              </select>
            </div>

            {/* Pejabat Definitif */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">Pejabat Definitif (Yang Berhalangan) *</label>
              <select
                value={pejabatDefinitifId}
                onChange={e => setPejabatDefinitifId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900 focus:ring-2 focus:ring-[#023e8a]"
              >
                <option value="">-- Pilih Pejabat Definitif --</option>
                {pegawaiList.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.nama} — {p.jabatan}
                  </option>
                ))}
              </select>
            </div>

            {/* Personel Ditunjuk Sebagai Plh */}
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Pegawai Yang Ditunjuk Sebagai Plh *</label>
              <select
                value={plhPegawaiId}
                onChange={e => setPlhPegawaiId(e.target.value)}
                className="w-full px-3 py-2 bg-amber-50/60 border border-amber-300 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-[#023e8a]"
              >
                <option value="">-- Pilih Personel Yang Diberi Mandat Plh --</option>
                {pegawaiList
                  .filter(p => p.id !== pejabatDefinitifId)
                  .map(p => (
                    <option key={p.id} value={p.id}>
                      {p.nama} ({p.pangkatGolongan}) — {p.jabatan} [{p.unitBagian}]
                    </option>
                  ))}
              </select>
            </div>

            {/* Alasan Penunjukan */}
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Dasar & Alasan Penunjukan Plh *</label>
              <input
                type="text"
                value={alasanPenunjukan}
                onChange={e => setAlasanPenunjukan(e.target.value)}
                placeholder="Contoh: Kadilmilti menghadiri Rapim Mahkamah Agung / Cuti Tahunan"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-[#023e8a]"
              />
            </div>

            {/* Masa Berlaku */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tanggal Mulai Plh *</label>
              <input
                type="date"
                value={tanggalMulai}
                onChange={e => setTanggalMulai(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-medium"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Tanggal Selesai Plh *</label>
              <input
                type="date"
                value={tanggalSelesai}
                onChange={e => setTanggalSelesai(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-medium"
              />
            </div>

          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold rounded-xl text-xs"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs shadow transition"
            >
              Simpan & Terbitkan SK Plh
            </button>
          </div>
        </form>
      )}

      {/* Grid Delegasi Plh Aktif */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {(['KADILMILTI', 'WAKADILMILTI', 'ATASAN_LANGSUNG'] as const).map(targetKey => {
          const delegations = plhDelegations.filter(d => d.jabatanTarget === targetKey);
          const activeItem = delegations.find(d => d.aktif);

          return (
            <div 
              key={targetKey}
              className={`rounded-2xl border transition shadow-sm p-5 space-y-4 ${
                activeItem ? 'bg-white border-amber-300 ring-2 ring-amber-500/20' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    {targetKey === 'KADILMILTI' ? 'Pimpinan Tertinggi' : targetKey === 'WAKADILMILTI' ? 'Wakil Pimpinan' : 'Struktural Subbag'}
                  </span>
                  <h3 className="font-bold text-sm text-slate-900">
                    {targetKey === 'KADILMILTI' ? 'Plh. Kadilmilti' : targetKey === 'WAKADILMILTI' ? 'Plh. Wakadilmilti' : 'Plh. Atasan Langsung'}
                  </h3>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  activeItem ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-slate-200 text-slate-600'
                }`}>
                  {activeItem ? '✓ Plh Aktif' : 'Belum Ada Plh'}
                </span>
              </div>

              {activeItem ? (
                <div className="space-y-3 text-xs">
                  <div className="p-3 bg-amber-50/80 rounded-xl border border-amber-200 space-y-1.5">
                    <div className="text-[11px] text-amber-900 font-bold uppercase tracking-wide">
                      Mandat Pelaksana Harian (Plh):
                    </div>
                    <div className="font-bold text-slate-900 text-sm">
                      {activeItem.plhNama}
                    </div>
                    <div className="text-slate-600 text-[11px]">
                      {activeItem.plhJabatan} (NIP/NRP: {activeItem.plhNipNrp})
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    <p><strong>Pejabat Definitif:</strong> {activeItem.pejabatDefinitifNama}</p>
                    <p><strong>Dasar Penunjukan:</strong> "{activeItem.alasanPenunjukan}"</p>
                    <p><strong>Periode Tugas:</strong> {activeItem.tanggalMulai} s/d {activeItem.tanggalSelesai}</p>
                  </div>

                  {/* Switch account button to test approval as this Plh */}
                  <div className="pt-1 flex items-center justify-between gap-2">
                    <button
                      onClick={() => {
                        const officer = pegawaiList.find(p => p.id === activeItem.plhPegawaiId);
                        if (officer) {
                          setCurrentUser(officer);
                          alert(`Akun berhasil dialihkan ke Sdr. ${officer.nama} (Plh. ${targetKey}). Anda dapat langsung melakukan persetujuan atas nama Plh.`);
                        }
                      }}
                      className="w-full py-2 bg-indigo-900 hover:bg-indigo-800 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                      Uji Persetujuan Sebagai {activeItem.plhNama.split(' ')[0]}
                    </button>
                    
                    <button
                      onClick={() => togglePlhDelegationStatus(activeItem.id)}
                      className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 shrink-0"
                      title="Non-aktifkan Plh"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center text-slate-400 text-xs space-y-2">
                  <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
                  <p>Tidak ada personel yang saat ini aktif sebagai Plh untuk posisi ini.</p>
                  <button
                    onClick={() => {
                      setShowForm(true);
                      handlePositionChange(targetKey);
                    }}
                    className="text-xs text-amber-600 hover:underline font-bold"
                  >
                    + Penunjukan Plh {targetKey}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Tabel Riwayat Penunjukan Plh */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 bg-[#023e8a] text-white flex items-center justify-between border-b border-[#012f6c]">
          <h3 className="font-bold text-xs uppercase tracking-wider flex items-center gap-2 text-amber-300">
            <FileText className="w-4 h-4" />
            Daftar SK & Riwayat Delegasi Pelaksana Harian (Plh)
          </h3>
          <span className="text-xs text-slate-200 font-mono">
            Total {plhDelegations.length} Data Delegasi
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-100 text-slate-800 font-bold uppercase text-[10px] border-b border-slate-200">
              <tr>
                <th className="p-3">Posisi Target</th>
                <th className="p-3">Pejabat Definitif</th>
                <th className="p-3">Personel Plh Ditunjuk</th>
                <th className="p-3">Periode Tugas</th>
                <th className="p-3">Dasar & Alasan</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {plhDelegations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-400">
                    Belum ada riwayat penunjukan Plh yang tersimpan.
                  </td>
                </tr>
              ) : (
                plhDelegations.map(item => (
                  <tr key={item.id} className="hover:bg-slate-50 transition">
                    <td className="p-3 font-bold text-slate-900">
                      {getPositionTitle(item.jabatanTarget)}
                    </td>
                    <td className="p-3">
                      <div>{item.pejabatDefinitifNama}</div>
                      <div className="text-[10px] text-slate-500">{item.pejabatDefinitifJabatan}</div>
                    </td>
                    <td className="p-3 font-bold text-amber-900">
                      <div>{item.plhNama}</div>
                      <div className="text-[10px] text-slate-500">{item.plhJabatan} ({item.plhNipNrp})</div>
                    </td>
                    <td className="p-3 text-[11px]">
                      {item.tanggalMulai} s/d {item.tanggalSelesai}
                    </td>
                    <td className="p-3 italic text-slate-600 max-w-xs truncate">
                      "{item.alasanPenunjukan}"
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => togglePlhDelegationStatus(item.id)}
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full border transition ${
                          item.aktif
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        {item.aktif ? <ToggleRight className="w-3.5 h-3.5 text-emerald-600" /> : <ToggleLeft className="w-3.5 h-3.5 text-slate-400" />}
                        {item.aktif ? 'AKTIF' : 'NON-AKTIF'}
                      </button>
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => {
                          if (confirm(`Hapus data penunjukan Plh ${item.plhNama}?`)) {
                            deletePlhDelegation(item.id);
                          }
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        title="Hapus Penunjukan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
