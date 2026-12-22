import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Pegawai, KategoriPegawai, Role, KuotaCuti, HrScope } from '../types';
import { UserPlus, Search, Edit3, Trash2, Filter, Shield, UserCheck, Layers, X, Check, RefreshCw, AlertCircle, MessageSquare } from 'lucide-react';
import { uploadFileToServer } from '../services/apiService';
import { isValidWhatsAppNumber, normalizeWhatsAppNumber } from '../utils/phoneUtils';
import { computeAnnualLeaveBalance } from '../utils/leaveBalanceUtils';
import { extractSatkerId, resolvePegawaiHrScope } from '../utils/approvalUtils';

import { SATKER_MASTER_LIST } from '../utils/satkerMaster';

const SATKER_OPTIONS: Array<{ value: string; label: string }> = SATKER_MASTER_LIST.map(item => ({
  value: item.id,
  label: `${item.id} (${item.name})`
}));

interface KuotaCutiEditorProps {
  value: KuotaCuti;
  onChange: (next: KuotaCuti) => void;
}

const KuotaCutiEditor: React.FC<KuotaCutiEditorProps> = ({ value, onChange }) => {
  const safeKuota: KuotaCuti = value || { tahunIni: 12, tahunLalu: 6, tahunSebelumnya: 0, terpakai: 0 };
  const sk = safeKuota.skPenangguhan || {
    aktif: false,
    nomorSk: '',
    tanggalSk: '',
    jumlahHari: safeKuota.tahunLalu || 0,
    clampKeSisaRiil: true,
    catatan: ''
  };
  const balance = computeAnnualLeaveBalance(safeKuota);

  const updateSk = (patch: Partial<typeof sk>) => {
    onChange({
      ...safeKuota,
      skPenangguhan: {
        ...sk,
        ...patch
      }
    });
  };

  return (
    <div className="col-span-1 md:col-span-2 p-3.5 bg-amber-50/60 border border-amber-200/80 rounded-xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-amber-900">
          Pengaturan Kuota Cuti (FIFO N-1 → N &amp; SK Penangguhan)
        </span>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
          balance.hasActiveSk
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-white text-slate-700 border-amber-300'
        }`}>
          {balance.sumberN1Label}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Cuti Tahun Ini (N)</label>
          <input
            type="number"
            min={0}
            max={30}
            value={safeKuota.tahunIni ?? 12}
            onChange={e => onChange({ ...safeKuota, tahunIni: parseInt(e.target.value, 10) || 0 })}
            className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-bold text-slate-800"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Sisa Riil Thn Lalu (N-1)</label>
          <input
            type="number"
            min={0}
            max={24}
            value={safeKuota.tahunLalu ?? 6}
            onChange={e => onChange({ ...safeKuota, tahunLalu: parseInt(e.target.value, 10) || 0 })}
            className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-bold text-slate-800"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Total Terpakai</label>
          <input
            type="number"
            min={0}
            max={36}
            value={safeKuota.terpakai ?? 0}
            onChange={e => onChange({ ...safeKuota, terpakai: parseInt(e.target.value, 10) || 0 })}
            className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-bold text-slate-800"
          />
        </div>
      </div>

      {/* Conditional SK Penangguhan Config */}
      <div className="pt-2 border-t border-amber-200/80 space-y-2.5">
        <label className="flex items-start gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={Boolean(sk.aktif)}
            onChange={e => updateSk({ aktif: e.target.checked })}
            className="mt-0.5 rounded border-amber-400 text-[#023e8a] focus:ring-[#023e8a]"
          />
          <span className="text-[11px] font-semibold text-slate-800 leading-snug">
            Aktifkan SK Penangguhan N-1
            <span className="block text-[10px] font-normal text-slate-600">
              Jika tidak aktif, saldo pindahan N-1 otomatis = min(sisa tahun lalu, 6 hari kerja). Jika aktif, N-1 mengikuti jumlah hari pada SK penangguhan.
            </span>
          </span>
        </label>

        {sk.aktif && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-2.5 bg-white rounded-lg border border-emerald-200">
            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-1">Nomor SK Penangguhan</label>
              <input
                type="text"
                placeholder="Contoh: SK-01/KPMT/2026"
                value={sk.nomorSk}
                onChange={e => updateSk({ nomorSk: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-1">Tanggal SK</label>
              <input
                type="date"
                value={sk.tanggalSk}
                onChange={e => updateSk({ tanggalSk: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-1">Jumlah Hari di SK</label>
              <input
                type="number"
                min={0}
                max={24}
                value={sk.jumlahHari}
                onChange={e => updateSk({ jumlahHari: parseInt(e.target.value, 10) || 0 })}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
              />
            </div>
            <label className="sm:col-span-3 flex items-center gap-2 text-[10px] text-slate-700 cursor-pointer select-none pt-0.5">
              <input
                type="checkbox"
                checked={sk.clampKeSisaRiil !== false}
                onChange={e => updateSk({ clampKeSisaRiil: e.target.checked })}
                className="rounded border-slate-300 text-[#023e8a] focus:ring-[#023e8a]"
              />
              <span>
                Batasi (clamp) ke sisa riil tahun lalu ({balance.rawSisaN1} hr) agar tidak melebihi sisa sebenarnya
              </span>
            </label>
            <div className="sm:col-span-3">
              <input
                type="text"
                placeholder="Catatan SK penangguhan (opsional)"
                value={sk.catatan || ''}
                onChange={e => updateSk({ catatan: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
              />
            </div>
            {(!sk.nomorSk.trim() || (sk.jumlahHari || 0) <= 0) && (
              <div className="sm:col-span-3 text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                Isi Nomor SK dan Jumlah Hari (&gt; 0) agar aturan SK Penangguhan aktif; jika kosong sistem memakai otomatis maks. 6 hari.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Preview */}
      <div className="p-2.5 bg-white/90 rounded-lg border border-amber-200 text-[11px] flex flex-wrap items-center justify-between gap-2">
        <div className="text-slate-700">
          Diakui N-1: <strong className="text-slate-900">{balance.diakuiN1} hr</strong>
          <span className="mx-1.5 text-slate-300">•</span>
          Sisa N-1: <strong className="text-amber-700">{balance.sisaN1} hr</strong>
          <span className="mx-1.5 text-slate-300">•</span>
          Sisa N: <strong className="text-[#023e8a]">{balance.sisaN} hr</strong>
        </div>
        <div className="font-bold text-slate-900">
          Total Sisa: <span className="text-amber-700">{balance.sisaTotal} Hari</span>
        </div>
        {balance.isClampedByRealBalance && (
          <div className="w-full text-[10px] text-amber-800">
            * Hari SK ({balance.skHariDiminta} hr) di-clamp ke sisa riil tahun lalu ({balance.rawSisaN1} hr).
          </div>
        )}
      </div>
    </div>
  );
};

export const PegawaiCRUD: React.FC = () => {
  const { pegawaiList, addPegawai, updatePegawai, deletePegawai } = useApp();
  const [searchTerm, setSearchTerm] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState<string>('ALL');
  const [editingPegawai, setEditingPegawai] = useState<Pegawai | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [uploadingTtd, setUploadingTtd] = useState(false);
  const [uploadingStempel, setUploadingStempel] = useState(false);
  const [addError, setAddError] = useState('');
  const [editError, setEditError] = useState('');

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
    hrScope: 'DILMILTI_V',
    satkerId: 'DILMILTI_V',
    kuotaCuti: { tahunIni: 12, tahunLalu: 6, tahunSebelumnya: 0, terpakai: 0 },
    ttdDigitalUrl: ''
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, isEdit: boolean) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadingTtd(true);
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64Str = reader.result as string;
        try {
          const res = await uploadFileToServer('ttd', file.name, base64Str);
          const finalUrl = (res.success && res.fileUrl) ? res.fileUrl : base64Str;
          if (isEdit && editingPegawai) {
            setEditingPegawai({ ...editingPegawai, ttdDigitalUrl: finalUrl });
          } else {
            setFormData({ ...formData, ttdDigitalUrl: finalUrl });
          }
        } catch {
          if (isEdit && editingPegawai) {
            setEditingPegawai({ ...editingPegawai, ttdDigitalUrl: base64Str });
          } else {
            setFormData({ ...formData, ttdDigitalUrl: base64Str });
          }
        } finally {
          setUploadingTtd(false);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleStempelFileChange = (e: React.ChangeEvent<HTMLInputElement>, isEdit: boolean) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadingStempel(true);
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64Str = reader.result as string;
        try {
          const res = await uploadFileToServer('stempel', file.name, base64Str);
          const finalUrl = (res.success && res.fileUrl) ? res.fileUrl : base64Str;
          if (isEdit && editingPegawai) {
            setEditingPegawai({ ...editingPegawai, stempelDigitalUrl: finalUrl });
          } else {
            setFormData({ ...formData, stempelDigitalUrl: finalUrl });
          }
        } catch {
          if (isEdit && editingPegawai) {
            setEditingPegawai({ ...editingPegawai, stempelDigitalUrl: base64Str });
          } else {
            setFormData({ ...formData, stempelDigitalUrl: base64Str });
          }
        } finally {
          setUploadingStempel(false);
        }
      };
      reader.readAsDataURL(file);
    }
  };


  const filteredList = pegawaiList.filter(p => {
    const matchesSearch = (p.nama || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
                          (p.nipNrp || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (p.jabatan || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesKategori = kategoriFilter === 'ALL' || p.kategori === kategoriFilter;
    return matchesSearch && matchesKategori;
  });

  const handleSubmitNew = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError('');
    if (!formData.nama || !formData.nipNrp || !formData.jabatan) {
      setAddError('Mohon isi field NIP/NRP, Nama, dan Jabatan!');
      return;
    }
    const rawHp = (formData.noHp || '').trim();
    if (!rawHp) {
      setAddError('Nomor HP Aktif / WhatsApp wajib diisi untuk notifikasi cuti.');
      return;
    }
    if (!isValidWhatsAppNumber(rawHp)) {
      setAddError('Format No. HP / WhatsApp tidak valid. Gunakan nomor seluler Indonesia (contoh: 081234567890 atau 6281234567890).');
      return;
    }
    addPegawai({
      ...formData,
      hrScope: resolvePegawaiHrScope(formData),
      satkerId: extractSatkerId(formData),
      noHp: normalizeWhatsAppNumber(rawHp)
    });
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
      hrScope: 'DILMILTI_V',
      satkerId: 'DILMILTI_V',
      kuotaCuti: { tahunIni: 12, tahunLalu: 6, tahunSebelumnya: 0, terpakai: 0 },
      ttdDigitalUrl: ''
    });
  };

  const handleUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPegawai) return;
    setEditError('');
    const rawHp = (editingPegawai.noHp || '').trim();
    if (rawHp && !isValidWhatsAppNumber(rawHp)) {
      setEditError('Format No. HP / WhatsApp tidak valid. Gunakan nomor seluler Indonesia (contoh: 081234567890 atau 6281234567890).');
      return;
    }
    updatePegawai(editingPegawai.id, {
      ...editingPegawai,
      hrScope: resolvePegawaiHrScope(editingPegawai),
      satkerId: extractSatkerId(editingPegawai),
      noHp: rawHp ? normalizeWhatsAppNumber(rawHp) : ''
    });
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
          className="bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold px-4 py-2.5 rounded-xl text-xs transition shadow-md flex items-center gap-2 shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4 text-amber-300" />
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
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-500" />
          <span className="text-xs text-slate-500 font-semibold">Filter:</span>
          <select
            value={kategoriFilter}
            onChange={(e) => setKategoriFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-xl px-3 py-2 font-medium focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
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
              <tr className="bg-[#023e8a] text-white text-[11px] font-bold uppercase tracking-wider border-b border-[#012f6c]">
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
                const balance = computeAnnualLeaveBalance(p.kuotaCuti);
                const sisa = balance.sisaTotal;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition">
                    <td className="p-3.5 font-mono text-slate-700 font-semibold">{p.nipNrp}</td>
                    <td className="p-3.5">
                      <div className="font-bold text-slate-900">{p.nama}</div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {p.pangkatGolongan} • <span className={`font-bold ${p.kategori === 'TNI' ? 'text-amber-700' : 'text-[#023e8a]'}`}>{p.kategori}</span>
                      </div>
                      <div className="text-[10px] mt-1 flex items-center gap-1.5 flex-wrap">
                        {p.noHp && isValidWhatsAppNumber(p.noHp) ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-semibold">
                            <MessageSquare className="w-2.5 h-2.5" />
                            {normalizeWhatsAppNumber(p.noHp)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                            <AlertCircle className="w-2.5 h-2.5 text-amber-600" />
                            Belum ada No. HP
                          </span>
                        )}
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
                      <span className="text-[10px] text-slate-500 block">
                        N-1: {balance.sisaN1}/{balance.diakuiN1} • N: {balance.sisaN}/{balance.hakN}
                      </span>
                      <span className={`mt-0.5 inline-flex items-center text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                        balance.hasActiveSk
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}>
                        {balance.sumberN1ShortLabel}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <span className="bg-slate-100 text-slate-800 font-mono text-[10px] font-bold px-2 py-0.5 rounded border border-slate-300 uppercase">
                        {p.role}
                      </span>
                      <div className="mt-1">
                        <span className={`font-mono text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                          resolvePegawaiHrScope(p) === 'SATKER'
                            ? 'bg-sky-50 text-sky-800 border-sky-200'
                            : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                        }`}>
                          {resolvePegawaiHrScope(p)} • {extractSatkerId(p)}
                        </span>
                      </div>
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
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8">
            <div className="p-4 bg-[#023e8a] text-white flex items-center justify-between border-b border-[#012f6c]">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-amber-300" />
                Tambah Data Personel Pengadilan Militer Tinggi
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-300 hover:text-white cursor-pointer">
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
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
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
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kategori Personel</label>
                  <select
                    value={formData.kategori}
                    onChange={e => setFormData({ ...formData, kategori: e.target.value as KategoriPegawai })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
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
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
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
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Unit / Sub Bagian</label>
                  <input
                    type="text"
                    placeholder="Contoh: Kesekretariatan / Kepaniteraan"
                    value={formData.unitBagian}
                    onChange={e => setFormData({ ...formData, unitBagian: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">No. HP Aktif / WhatsApp *</label>
                  <input
                    type="tel"
                    required
                    placeholder="Contoh: 081234567890"
                    value={formData.noHp}
                    onChange={e => {
                      setFormData({ ...formData, noHp: e.target.value });
                      if (addError) setAddError('');
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                  {formData.noHp && (
                    <p className={`text-[10px] mt-1 font-mono ${isValidWhatsAppNumber(formData.noHp) ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {isValidWhatsAppNumber(formData.noHp)
                        ? `✓ Format WA: ${normalizeWhatsAppNumber(formData.noHp)}`
                        : 'Format belum valid (awalan 08... atau 628...)'}
                    </p>
                  )}
                  {addError && (
                    <p className="text-[10px] mt-1 text-rose-600 font-semibold">{addError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Email Personel</label>
                  <input
                    type="email"
                    placeholder="Contoh: nama@mahkamahagung.go.id"
                    value={formData.email}
                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Atasan Langsung (Pemetaan Hirarki)</label>
                  <select
                    value={formData.atasanLangsungId || ''}
                    onChange={e => setFormData({ ...formData, atasanLangsungId: e.target.value || null })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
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
                    onChange={e => {
                      const nextRole = e.target.value as Role;
                      const isSatkerRole = nextRole === 'HR_DILMIL' || nextRole === 'HR_DILMILTOR' || nextRole === 'KADILMIL' || nextRole === 'KADILMILTOR';
                      setFormData({
                        ...formData,
                        role: nextRole,
                        hrScope: isSatkerRole ? 'SATKER' : (nextRole === 'HR' ? 'DILMILTI_V' : formData.hrScope),
                        satkerId: nextRole === 'HR' || nextRole === 'KADILMILTI' ? 'DILMILTI_V' : (isSatkerRole && formData.satkerId === 'DILMILTI_V' ? 'V-17' : formData.satkerId)
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  >
                    <option value="PEGAWAI">PEGAWAI / STAF</option>
                    <option value="ATASAN_LANGSUNG">ATASAN LANGSUNG</option>
                    <option value="HR">PETUGAS HR / KEPEGAWAIAN (DILMILTI)</option>
                    <option value="HR_DILMIL">HR_Dilmil (Petugas Kepegawaian Dilmil Satker)</option>
                    <option value="KADILMIL">KADILMIL (Kepala Pengadilan Militer Satker)</option>
                    <option value="KADILMILTI">KADILMILTI (Atasan Paling Tinggi)</option>
                    <option value="ADMIN">ADMIN SISTEM</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Cakupan Scope (Routing WA &amp; HR)</label>
                  <select
                    value={formData.hrScope || resolvePegawaiHrScope(formData)}
                    onChange={e => {
                      const nextScope = e.target.value as HrScope;
                      setFormData({
                        ...formData,
                        hrScope: nextScope,
                        satkerId: nextScope === 'DILMILTI_V' ? 'DILMILTI_V' : (formData.satkerId === 'DILMILTI_V' ? 'V-17' : formData.satkerId)
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  >
                    <option value="DILMILTI_V">DILMILTI_V (Pengadilan Militer Tinggi V)</option>
                    <option value="SATKER">SATKER (Pengadilan Militer Tingkat I)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Satker ID</label>
                  <select
                    value={formData.satkerId || extractSatkerId(formData)}
                    onChange={e => {
                      const nextSatker = e.target.value;
                      setFormData({
                        ...formData,
                        satkerId: nextSatker,
                        hrScope: nextSatker === 'DILMILTI_V' ? 'DILMILTI_V' : 'SATKER'
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  >
                    {SATKER_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* Kuota Cuti & SK Penangguhan Inputs */}
                <KuotaCutiEditor
                  value={formData.kuotaCuti}
                  onChange={(nextKuota) => setFormData({ ...formData, kuotaCuti: nextKuota })}
                />

                <div className="col-span-1 md:col-span-2 space-y-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      1. Tanda Tangan Digital / TTE (Murni Tanpa Stempel)
                    </label>
                    <p className="text-[10px] text-slate-500 mb-1.5">
                      Gunakan gambar PNG transparan tanda tangan saja. TTD ini dipakai saat menandatangani sebagai Pemohon (Bagian VI), Atasan Langsung (Bagian VII), maupun Kadilmilti (Bagian VIII).
                    </p>
                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={e => handleFileChange(e, false)}
                        className="w-full sm:w-1/2 text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-amber-100 file:text-amber-800 hover:file:bg-amber-200"
                      />
                      <input
                        type="text"
                        placeholder="Atau tempel URL gambar TTD / Base64..."
                        value={formData.ttdDigitalUrl || ''}
                        onChange={e => setFormData({ ...formData, ttdDigitalUrl: e.target.value })}
                        className="w-full sm:w-1/2 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                      />
                    </div>
                    {uploadingTtd && (
                      <div className="mt-2 flex items-center gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <RefreshCw className="w-4 h-4 text-amber-500 animate-spin" />
                        <span className="text-[10px] text-slate-500">Sedang mengunggah TTD ke server...</span>
                      </div>
                    )}
                    {!uploadingTtd && formData.ttdDigitalUrl && (
                      <div className="mt-2 flex items-center gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <img src={formData.ttdDigitalUrl} alt="TTD Preview" className="h-10 w-auto object-contain bg-white p-1 border rounded" />
                        <span className="text-[10px] text-emerald-700 font-semibold">TTD Digital siap disimpan</span>
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, ttdDigitalUrl: '' })}
                          className="ml-auto text-rose-600 hover:text-rose-800 text-xs font-bold"
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      2. Cap Stempel Personel Khusus (Opsional)
                    </label>
                    <p className="text-[10px] text-slate-500 mb-1.5">
                      Opsional. Jika dikosongkan, sistem akan otomatis menggunakan Cap Stempel Dinas Resmi Satker dari menu Setup Instansi.
                    </p>
                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={e => handleStempelFileChange(e, false)}
                        className="w-full sm:w-1/2 text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#023e8a]/15 file:text-[#023e8a] hover:file:bg-[#023e8a]/25"
                      />
                      <input
                        type="text"
                        placeholder="Atau tempel URL gambar Cap Stempel / Base64..."
                        value={formData.stempelDigitalUrl || ''}
                        onChange={e => setFormData({ ...formData, stempelDigitalUrl: e.target.value })}
                        className="w-full sm:w-1/2 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                      />
                    </div>
                    {uploadingStempel && (
                      <div className="mt-2 flex items-center gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <RefreshCw className="w-4 h-4 text-[#023e8a] animate-spin" />
                        <span className="text-[10px] text-slate-500">Sedang mengunggah Stempel ke server...</span>
                      </div>
                    )}
                    {!uploadingStempel && formData.stempelDigitalUrl && (
                      <div className="mt-2 flex items-center gap-2 p-2 bg-[#023e8a]/10 rounded-xl border border-[#023e8a]/30">
                        <img src={formData.stempelDigitalUrl} alt="Stempel Preview" className="h-10 w-auto object-contain bg-white p-1 border rounded" />
                        <span className="text-[10px] text-[#023e8a] font-semibold">Cap Stempel Khusus siap disimpan</span>
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, stempelDigitalUrl: '' })}
                          className="ml-auto text-rose-600 hover:text-rose-800 text-xs font-bold"
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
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
                  className="px-5 py-2 bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold rounded-xl text-xs transition shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4 text-amber-300" />
                  Simpan Personel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Personel */}
      {editingPegawai && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8">
            <div className="p-4 bg-[#023e8a] text-white flex items-center justify-between border-b border-[#012f6c]">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-amber-300" />
                Edit Data Personel: {editingPegawai.nama}
              </h3>
              <button onClick={() => setEditingPegawai(null)} className="text-slate-300 hover:text-white cursor-pointer">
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
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nama Lengkap & Gelar</label>
                  <input
                    type="text"
                    required
                    value={editingPegawai.nama}
                    onChange={e => setEditingPegawai({ ...editingPegawai, nama: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Pangkat / Golongan</label>
                  <input
                    type="text"
                    value={editingPegawai.pangkatGolongan}
                    onChange={e => setEditingPegawai({ ...editingPegawai, pangkatGolongan: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Jabatan</label>
                  <input
                    type="text"
                    required
                    value={editingPegawai.jabatan}
                    onChange={e => setEditingPegawai({ ...editingPegawai, jabatan: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">No. HP Aktif / WhatsApp</label>
                  <input
                    type="tel"
                    placeholder="Contoh: 081234567890"
                    value={editingPegawai.noHp || ''}
                    onChange={e => {
                      setEditingPegawai({ ...editingPegawai, noHp: e.target.value });
                      if (editError) setEditError('');
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                  {editingPegawai.noHp ? (
                    <p className={`text-[10px] mt-1 font-mono ${isValidWhatsAppNumber(editingPegawai.noHp) ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {isValidWhatsAppNumber(editingPegawai.noHp)
                        ? `✓ Format WA: ${normalizeWhatsAppNumber(editingPegawai.noHp)}`
                        : 'Format belum valid (awalan 08... atau 628...)'}
                    </p>
                  ) : (
                    <p className="text-[10px] mt-1 text-amber-700 font-medium">
                      Belum ada No. HP — notifikasi WA untuk pegawai ini akan dilewati.
                    </p>
                  )}
                  {editError && (
                    <p className="text-[10px] mt-1 text-rose-600 font-semibold">{editError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Email Personel</label>
                  <input
                    type="email"
                    value={editingPegawai.email || ''}
                    onChange={e => setEditingPegawai({ ...editingPegawai, email: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Atasan Langsung</label>
                  <select
                    value={editingPegawai.atasanLangsungId || ''}
                    onChange={e => setEditingPegawai({ ...editingPegawai, atasanLangsungId: e.target.value || null })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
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
                    onChange={e => {
                      const nextRole = e.target.value as Role;
                      const isSatkerRole = nextRole === 'HR_DILMIL' || nextRole === 'HR_DILMILTOR' || nextRole === 'KADILMIL' || nextRole === 'KADILMILTOR';
                      const curSatker = extractSatkerId(editingPegawai);
                      setEditingPegawai({
                        ...editingPegawai,
                        role: nextRole,
                        hrScope: isSatkerRole ? 'SATKER' : (nextRole === 'HR' ? 'DILMILTI_V' : editingPegawai.hrScope),
                        satkerId: nextRole === 'HR' || nextRole === 'KADILMILTI' ? 'DILMILTI_V' : (isSatkerRole && curSatker === 'DILMILTI_V' ? 'V-17' : curSatker)
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  >
                    <option value="PEGAWAI">PEGAWAI / STAF</option>
                    <option value="ATASAN_LANGSUNG">ATASAN LANGSUNG</option>
                    <option value="HR">PETUGAS HR / KEPEGAWAIAN (DILMILTI)</option>
                    <option value="HR_DILMIL">HR_Dilmil (Petugas Kepegawaian Dilmil Satker)</option>
                    <option value="KADILMIL">KADILMIL (Kepala Pengadilan Militer Satker)</option>
                    <option value="KADILMILTI">KADILMILTI (Atasan Paling Tinggi)</option>
                    <option value="ADMIN">ADMIN SISTEM</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Cakupan Scope (Routing WA &amp; HR)</label>
                  <select
                    value={editingPegawai.hrScope || resolvePegawaiHrScope(editingPegawai)}
                    onChange={e => {
                      const nextScope = e.target.value as HrScope;
                      const curSatker = extractSatkerId(editingPegawai);
                      setEditingPegawai({
                        ...editingPegawai,
                        hrScope: nextScope,
                        satkerId: nextScope === 'DILMILTI_V' ? 'DILMILTI_V' : (curSatker === 'DILMILTI_V' ? 'V-17' : curSatker)
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  >
                    <option value="DILMILTI_V">DILMILTI_V (Pengadilan Militer Tinggi V)</option>
                    <option value="SATKER">SATKER (Pengadilan Militer Tingkat I)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Satker ID</label>
                  <select
                    value={editingPegawai.satkerId || extractSatkerId(editingPegawai)}
                    onChange={e => {
                      const nextSatker = e.target.value;
                      setEditingPegawai({
                        ...editingPegawai,
                        satkerId: nextSatker,
                        hrScope: nextSatker === 'DILMILTI_V' ? 'DILMILTI_V' : 'SATKER'
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  >
                    {SATKER_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* Kuota Cuti & SK Penangguhan Inputs Edit */}
                <KuotaCutiEditor
                  value={editingPegawai.kuotaCuti || { tahunIni: 12, tahunLalu: 6, tahunSebelumnya: 0, terpakai: 0 }}
                  onChange={(nextKuota) => setEditingPegawai({ ...editingPegawai, kuotaCuti: nextKuota })}
                />

                <div className="col-span-1 md:col-span-2 space-y-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      1. Tanda Tangan Digital / TTE (Murni Tanpa Stempel)
                    </label>
                    <p className="text-[10px] text-slate-500 mb-1.5">
                      Gunakan gambar PNG transparan tanda tangan saja. TTD ini dipakai saat menandatangani sebagai Pemohon (Bagian VI), Atasan Langsung (Bagian VII), maupun Kadilmilti (Bagian VIII).
                    </p>
                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={e => handleFileChange(e, true)}
                        className="w-full sm:w-1/2 text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-amber-100 file:text-amber-800 hover:file:bg-amber-200"
                      />
                      <input
                        type="text"
                        placeholder="Atau tempel URL gambar TTD / Base64..."
                        value={editingPegawai.ttdDigitalUrl || ''}
                        onChange={e => setEditingPegawai({ ...editingPegawai, ttdDigitalUrl: e.target.value })}
                        className="w-full sm:w-1/2 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                      />
                    </div>
                    {uploadingTtd && (
                      <div className="mt-2 flex items-center gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <RefreshCw className="w-4 h-4 text-amber-500 animate-spin" />
                        <span className="text-[10px] text-slate-500">Sedang mengunggah TTD ke server...</span>
                      </div>
                    )}
                    {!uploadingTtd && editingPegawai.ttdDigitalUrl && (
                      <div className="mt-2 flex items-center gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <img src={editingPegawai.ttdDigitalUrl} alt="TTD Preview" className="h-10 w-auto object-contain bg-white p-1 border rounded" />
                        <span className="text-[10px] text-emerald-700 font-semibold">TTD Digital tersimpan</span>
                        <button
                          type="button"
                          onClick={() => setEditingPegawai({ ...editingPegawai, ttdDigitalUrl: '' })}
                          className="ml-auto text-rose-600 hover:text-rose-800 text-xs font-bold"
                        >
                          Hapus TTD
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      2. Cap Stempel Personel Khusus (Opsional)
                    </label>
                    <p className="text-[10px] text-slate-500 mb-1.5">
                      Opsional. Jika dikosongkan, sistem akan menggunakan Cap Stempel Dinas Resmi Satker dari menu Setup Instansi.
                    </p>
                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={e => handleStempelFileChange(e, true)}
                        className="w-full sm:w-1/2 text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#023e8a]/15 file:text-[#023e8a] hover:file:bg-[#023e8a]/25"
                      />
                      <input
                        type="text"
                        placeholder="Atau tempel URL gambar Cap Stempel / Base64..."
                        value={editingPegawai.stempelDigitalUrl || ''}
                        onChange={e => setEditingPegawai({ ...editingPegawai, stempelDigitalUrl: e.target.value })}
                        className="w-full sm:w-1/2 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                      />
                    </div>
                    {uploadingStempel && (
                      <div className="mt-2 flex items-center gap-2 p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <RefreshCw className="w-4 h-4 text-[#023e8a] animate-spin" />
                        <span className="text-[10px] text-slate-500">Sedang mengunggah Stempel ke server...</span>
                      </div>
                    )}
                    {!uploadingStempel && editingPegawai.stempelDigitalUrl && (
                      <div className="mt-2 flex items-center gap-2 p-2 bg-[#023e8a]/10 rounded-xl border border-[#023e8a]/30">
                        <img src={editingPegawai.stempelDigitalUrl} alt="Stempel Preview" className="h-10 w-auto object-contain bg-white p-1 border rounded" />
                        <span className="text-[10px] text-[#023e8a] font-semibold">Cap Stempel Khusus tersimpan</span>
                        <button
                          type="button"
                          onClick={() => setEditingPegawai({ ...editingPegawai, stempelDigitalUrl: '' })}
                          className="ml-auto text-rose-600 hover:text-rose-800 text-xs font-bold"
                        >
                          Hapus Stempel
                        </button>
                      </div>
                    )}
                  </div>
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
