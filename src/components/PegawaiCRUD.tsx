import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Pegawai, KategoriPegawai, Role } from '../types';
import { UserPlus, Search, Edit3, Trash2, Filter, Shield, UserCheck, Layers, X, Check } from 'lucide-react';

export const PegawaiCRUD: React.FC = () => {
  const { pegawaiList, addPegawai, updatePegawai, deletePegawai } = useApp();
  const [searchTerm, setSearchTerm] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState<string>('ALL');
  const [editingPegawai, setEditingPegawai] = useState<Pegawai | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // New Employee Form State
  const [formData, setFormData] = useState<Omit<Pegawai, 'id'>>({
    nipNrp: '',
    nama: '',
    kategori: 'PNS',
    pangkatGolongan: '',
    jabatan: '',
    unitBagian: 'Kesekretariatan',
    email: '',
    noHp: '',
    atasanLangsungId: '',
    role: 'PEGAWAI',
    kuotaCuti: { tahunIni: 12, tahunLalu: 6, tahunSebelumnya: 0, terpakai: 0 }
  });

  const filteredList = pegawaiList.filter(p => {
    const matchesSearch = p.nama.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          p.nipNrp.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          p.jabatan.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesKategori = kategoriFilter === 'ALL' || p.kategori === kategoriFilter;
    return matchesSearch && matchesKategori;
  });

  const handleSubmitNew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nama || !formData.nipNrp || !formData.jabatan) {
      alert('Mohon isi field NIP/NRP, Nama, dan Jabatan!');
      return;
    }
    addPegawai(formData);
    setShowAddModal(false);
    // Reset form
    setFormData({
      nipNrp: '',
      nama: '',
      kategori: 'PNS',
      pangkatGolongan: '',
      jabatan: '',
      unitBagian: 'Kesekretariatan',
      email: '',
      noHp: '',
      atasanLangsungId: '',
      role: 'PEGAWAI',
      kuotaCuti: { tahunIni: 12, tahunLalu: 6, tahunSebelumnya: 0, terpakai: 0 }
    });
  };

  const handleUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPegawai) return;
    updatePegawai(editingPegawai.id, editingPegawai);
    setEditingPegawai(null);
  };

  const possibleAtasanList = pegawaiList.filter(p => p.role === 'KADILMILTI' || p.role === 'ATASAN_LANGSUNG' || p.role === 'HR');

  return (
    <div className="space-y-6">
      
      {/* Header & Actions */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <UserCheck className="w-6 h-6 text-amber-600" />
            Manajemen Personel Pengadilan Militer Tinggi (CRUD)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Kelola data Prajurit TNI & PNS, pemetaan hirarki Atasan Langsung, serta kuota sisa cuti.
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition shadow-md flex items-center gap-2 shrink-0"
        >
          <UserPlus className="w-4 h-4 text-amber-400" />
          + Tambah Personel Baru
        </button>
      </div>

      {/* Search & Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Cari Nama, NIP/NRP, atau Jabatan..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-500" />
          <span className="text-xs text-slate-500 font-semibold">Filter:</span>
          <select
            value={kategoriFilter}
            onChange={(e) => setKategoriFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-xl px-3 py-2 font-medium focus:ring-2 focus:ring-amber-500 focus:outline-none"
          >
            <option value="ALL">Semua Kategori (TNI & PNS)</option>
            <option value="TNI">Prajurit TNI</option>
            <option value="PNS">Pegawai Negeri Sipil (PNS)</option>
            <option value="PPNPN">PPNPN</option>
          </select>
        </div>
      </div>

      {/* Table List of Employees */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white text-[11px] font-bold uppercase tracking-wider">
                <th className="p-3.5">NIP / NRP</th>
                <th className="p-3.5">Nama Personel & Golongan</th>
                <th className="p-3.5">Jabatan & Unit</th>
                <th className="p-3.5">Atasan Langsung</th>
                <th className="p-3.5">Kuota Cuti</th>
                <th className="p-3.5">Role</th>
                <th className="p-3.5 text-right">Aksi CRUD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredList.map((p) => {
                const atasan = pegawaiList.find(a => a.id === p.atasanLangsungId);
                const sisa = p.kuotaCuti.tahunIni + p.kuotaCuti.tahunLalu - p.kuotaCuti.terpakai;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition">
                    <td className="p-3.5 font-mono text-slate-700 font-semibold">{p.nipNrp}</td>
                    <td className="p-3.5">
                      <div className="font-bold text-slate-900">{p.nama}</div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {p.pangkatGolongan} • <span className={`font-bold ${p.kategori === 'TNI' ? 'text-amber-700' : 'text-blue-700'}`}>{p.kategori}</span>
                      </div>
                    </td>
                    <td className="p-3.5">
                      <div className="font-semibold text-slate-800">{p.jabatan}</div>
                      <div className="text-[10px] text-slate-500">{p.unitBagian}</div>
                    </td>
                    <td className="p-3.5">
                      {atasan ? (
                        <span className="text-[11px] font-medium text-slate-800 bg-slate-100 px-2 py-1 rounded-md border border-slate-200 inline-block">
                          {atasan.nama}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 italic">Pimpinan Utama / Kadilmilti</span>
                      )}
                    </td>
                    <td className="p-3.5">
                      <span className="font-bold text-amber-600">{sisa} Hari</span>
                      <span className="text-[10px] text-slate-400 block">(N: {p.kuotaCuti.tahunIni}, Terpakai: {p.kuotaCuti.terpakai})</span>
                    </td>
                    <td className="p-3.5">
                      <span className="bg-slate-100 text-slate-800 font-mono text-[10px] font-bold px-2 py-0.5 rounded border border-slate-300 uppercase">
                        {p.role}
                      </span>
                    </td>
                    <td className="p-3.5 text-right space-x-1.5">
                      <button
                        onClick={() => setEditingPegawai(p)}
                        className="p-1.5 bg-amber-100 text-amber-800 hover:bg-amber-200 rounded-lg transition"
                        title="Edit Personel"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Yakin ingin menghapus data ${p.nama}?`)) {
                            deletePegawai(p.id);
                          }
                        }}
                        className="p-1.5 bg-rose-100 text-rose-800 hover:bg-rose-200 rounded-lg transition"
                        title="Hapus Personel"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add Personel Baru */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-amber-400" />
                Tambah Data Personel Pengadilan Militer Tinggi
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitNew} className="p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">NIP / NRP *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: 1198001234 / 198204..."
                    value={formData.nipNrp}
                    onChange={e => setFormData({ ...formData, nipNrp: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nama Lengkap & Gelar *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Mayor Chk Triyono, S.H."
                    value={formData.nama}
                    onChange={e => setFormData({ ...formData, nama: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kategori Personel</label>
                  <select
                    value={formData.kategori}
                    onChange={e => setFormData({ ...formData, kategori: e.target.value as KategoriPegawai })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  >
                    <option value="TNI">Prajurit TNI</option>
                    <option value="PNS">Pegawai Negeri Sipil (PNS)</option>
                    <option value="PPNPN">PPNPN</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Pangkat / Golongan</label>
                  <input
                    type="text"
                    placeholder="Contoh: Letkol Chk / Pembina (IV/a)"
                    value={formData.pangkatGolongan}
                    onChange={e => setFormData({ ...formData, pangkatGolongan: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Jabatan *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Panitera Pengganti"
                    value={formData.jabatan}
                    onChange={e => setFormData({ ...formData, jabatan: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Unit / Sub Bagian</label>
                  <input
                    type="text"
                    placeholder="Contoh: Kesekretariatan / Kepaniteraan"
                    value={formData.unitBagian}
                    onChange={e => setFormData({ ...formData, unitBagian: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Atasan Langsung (Pemetaan Hirarki)</label>
                  <select
                    value={formData.atasanLangsungId || ''}
                    onChange={e => setFormData({ ...formData, atasanLangsungId: e.target.value || null })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  >
                    <option value="">-- Tidak Ada / Pimpinan Kadilmilti --</option>
                    {possibleAtasanList.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.nama} ({a.jabatan})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Role Sistem</label>
                  <select
                    value={formData.role}
                    onChange={e => setFormData({ ...formData, role: e.target.value as Role })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  >
                    <option value="PEGAWAI">PEGAWAI / STAF</option>
                    <option value="ATASAN_LANGSUNG">ATASAN LANGSUNG</option>
                    <option value="HR">PETUGAS HR / KEPEGAWAIAN</option>
                    <option value="KADILMILTI">KADILMILTI (Atasan Paling Tinggi)</option>
                    <option value="ADMIN">ADMIN SISTEM</option>
                  </select>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 font-semibold rounded-xl text-xs hover:bg-slate-100 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs transition shadow-md flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4 text-amber-400" />
                  Simpan Personel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Personel */}
      {editingPegawai && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-amber-400" />
                Edit Data Personel: {editingPegawai.nama}
              </h3>
              <button onClick={() => setEditingPegawai(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdate} className="p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">NIP / NRP</label>
                  <input
                    type="text"
                    required
                    value={editingPegawai.nipNrp}
                    onChange={e => setEditingPegawai({ ...editingPegawai, nipNrp: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nama Lengkap & Gelar</label>
                  <input
                    type="text"
                    required
                    value={editingPegawai.nama}
                    onChange={e => setEditingPegawai({ ...editingPegawai, nama: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Pangkat / Golongan</label>
                  <input
                    type="text"
                    value={editingPegawai.pangkatGolongan}
                    onChange={e => setEditingPegawai({ ...editingPegawai, pangkatGolongan: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Jabatan</label>
                  <input
                    type="text"
                    required
                    value={editingPegawai.jabatan}
                    onChange={e => setEditingPegawai({ ...editingPegawai, jabatan: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Atasan Langsung</label>
                  <select
                    value={editingPegawai.atasanLangsungId || ''}
                    onChange={e => setEditingPegawai({ ...editingPegawai, atasanLangsungId: e.target.value || null })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  >
                    <option value="">-- Tidak Ada / Kadilmilti --</option>
                    {possibleAtasanList.filter(a => a.id !== editingPegawai.id).map(a => (
                      <option key={a.id} value={a.id}>
                        {a.nama} ({a.jabatan})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Role Sistem</label>
                  <select
                    value={editingPegawai.role}
                    onChange={e => setEditingPegawai({ ...editingPegawai, role: e.target.value as Role })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  >
                    <option value="PEGAWAI">PEGAWAI / STAF</option>
                    <option value="ATASAN_LANGSUNG">ATASAN LANGSUNG</option>
                    <option value="HR">PETUGAS HR / KEPEGAWAIAN</option>
                    <option value="KADILMILTI">KADILMILTI (Atasan Paling Tinggi)</option>
                    <option value="ADMIN">ADMIN SISTEM</option>
                  </select>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingPegawai(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 font-semibold rounded-xl text-xs hover:bg-slate-100 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition shadow-md"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
