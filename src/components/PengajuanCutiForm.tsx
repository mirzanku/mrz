import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { JenisCuti } from '../types';
import { generateNomorSurat } from '../utils/numbering';
import { FilePlus, Calendar, Send, ShieldAlert, CheckCircle2, User, Phone, MapPin, AlertTriangle, UserCheck, Hash } from 'lucide-react';

interface FormProps {
  setActiveTab: (tab: string) => void;
}

export const PengajuanCutiForm: React.FC<FormProps> = ({ setActiveTab }) => {
  const { currentUser, pegawaiList, submitPermohonan, numberingConfig } = useApp();

  const nextNumberPreview = generateNomorSurat(numberingConfig, numberingConfig.counterTerakhir + 1);

  const [jenisCuti, setJenisCuti] = useState<JenisCuti>('CUTI_TAHUNAN');
  const [alasanCuti, setAlasanCuti] = useState('');
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalSelesai, setTanggalSelesai] = useState('');
  const [alamatSelamaCuti, setAlamatSelamaCuti] = useState('');
  const [noHpSelamaCuti, setNoHpSelamaCuti] = useState(currentUser.noHp || '');
  const [plhPegawaiId, setPlhPegawaiId] = useState<string>('');
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  // Calculate working days between two dates (excluding Saturdays & Sundays)
  const calculateDays = () => {
    if (!tanggalMulai || !tanggalSelesai) return 0;
    const start = new Date(tanggalMulai);
    const end = new Date(tanggalSelesai);
    if (end < start) return 0;

    let count = 0;
    const cur = new Date(start);
    while (cur <= end) {
      const day = cur.getDay();
      if (day !== 0 && day !== 6) { // Not Sunday (0) or Saturday (6)
        count++;
      }
      cur.setDate(cur.getDate() + 1);
    }
    return count;
  };

  const jumlahHari = calculateDays();
  const sisaQuota = currentUser.kuotaCuti.tahunIni + currentUser.kuotaCuti.tahunLalu - currentUser.kuotaCuti.terpakai;
  const isOverQuota = jenisCuti === 'CUTI_TAHUNAN' && jumlahHari > sisaQuota;

  // Identify supervisor
  const atasanLangsung = pegawaiList.find(p => p.id === currentUser.atasanLangsungId);
  const kadilmilti = pegawaiList.find(p => p.role === 'KADILMILTI');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!alasanCuti || !tanggalMulai || !tanggalSelesai || !alamatSelamaCuti) {
      alert('Mohon lengkapi seluruh isian formulir permohonan!');
      return;
    }

    if (isOverQuota) {
      alert(`Jumlah hari cuti yang diajukan (${jumlahHari} hari) melebihi sisa kuota cuti tahunan Anda (${sisaQuota} hari)!`);
      return;
    }

    const selectedPlh = pegawaiList.find(p => p.id === plhPegawaiId);

    submitPermohonan({
      pegawaiId: currentUser.id,
      namaPegawai: currentUser.nama,
      nipNrp: currentUser.nipNrp,
      pangkatGolongan: currentUser.pangkatGolongan,
      jabatan: currentUser.jabatan,
      unitBagian: currentUser.unitBagian,
      jenisCuti,
      alasanCuti,
      tanggalMulai,
      tanggalSelesai,
      jumlahHari,
      alamatSelamaCuti,
      noHpSelamaCuti,
      plhPegawaiId: selectedPlh?.id,
      plhNama: selectedPlh?.nama,
      plhNipNrp: selectedPlh?.nipNrp,
      plhJabatan: selectedPlh?.jabatan
    });

    setSubmittedSuccess(true);
  };

  if (submittedSuccess) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm max-w-2xl mx-auto text-center space-y-4 my-8">
        <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Permohonan Cuti Berhasil Terkirim!</h2>
        <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
          Formulir permohonan cuti Anda telah diteruskan ke Petugas Kepegawaian (HR) untuk verifikasi awal dan selanjutnya akan diproses ke Atasan Langsung & Kepala Pengadilan Militer Tinggi.
        </p>
        <div className="pt-4 flex items-center justify-center gap-3">
          <button
            onClick={() => {
              setSubmittedSuccess(false);
              setAlasanCuti('');
              setTanggalMulai('');
              setTanggalSelesai('');
            }}
            className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold hover:bg-slate-50"
          >
            + Buat Pengajuan Lain
          </button>
          <button
            onClick={() => setActiveTab('dashboard')}
            className="px-5 py-2 bg-slate-900 text-white font-bold rounded-xl text-xs hover:bg-slate-800"
          >
            Kembali ke Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      
      {/* Top Banner */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FilePlus className="w-6 h-6 text-amber-600" />
            Formulir Permohonan Cuti Pegawai
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Standard Peraturan BKN No. 24 Tahun 2017 / Format Mahkamah Agung RI Pengadilan Militer Tinggi.
          </p>
          <div className="mt-2 inline-flex items-center gap-1.5 bg-slate-900 text-amber-400 font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg">
            <Hash className="w-3.5 h-3.5" />
            No. Surat Estimasi: {nextNumberPreview}
          </div>
        </div>
        <div className="text-right bg-amber-50 p-3 rounded-xl border border-amber-200 shrink-0">
          <span className="text-[10px] text-amber-800 uppercase font-semibold block">Sisa Cuti Tahunan Anda</span>
          <span className="text-lg font-black text-amber-900">{sisaQuota} Hari Kerja</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
        
        {/* Step 1: Identitas Pemohon (Readonly) */}
        <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
          <h3 className="font-bold text-xs text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <User className="w-4 h-4 text-amber-600" />
            I. Data Diri Pemohon Cuti
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block">Nama Lengkap</span>
              <strong className="text-slate-900">{currentUser.nama}</strong>
            </div>
            <div>
              <span className="text-slate-400 block">NIP / NRP</span>
              <strong className="text-slate-900 font-mono">{currentUser.nipNrp}</strong>
            </div>
            <div>
              <span className="text-slate-400 block">Pangkat / Golongan</span>
              <strong className="text-slate-900">{currentUser.pangkatGolongan} ({currentUser.kategori})</strong>
            </div>
            <div>
              <span className="text-slate-400 block">Jabatan</span>
              <strong className="text-slate-900">{currentUser.jabatan}</strong>
            </div>
            <div className="col-span-2">
              <span className="text-slate-400 block">Unit Kerja</span>
              <strong className="text-slate-900">{currentUser.unitBagian}</strong>
            </div>
          </div>
        </div>

        {/* Step 2: Detail Cuti */}
        <div className="space-y-4">
          <h3 className="font-bold text-xs text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-amber-600" />
            II. Jenis & Rencana Pelaksanaan Cuti
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jenis Cuti Yang Diajukan *</label>
              <select
                value={jenisCuti}
                onChange={e => setJenisCuti(e.target.value as JenisCuti)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-amber-500 focus:outline-none"
              >
                <option value="CUTI_TAHUNAN">Cuti Tahunan</option>
                <option value="CUTI_BESAR">Cuti Besar</option>
                <option value="CUTI_SAKIT">Cuti Sakit</option>
                <option value="CUTI_MELAHIRKAN">Cuti Melahirkan</option>
                <option value="CUTI_ALASAN_PENTING">Cuti Alasan Penting</option>
                <option value="CUTI_DILUAR_TANGGUNGAN_NEGARA">Cuti Di Luar Tanggungan Negara</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Alasan Mengambil Cuti *</label>
              <textarea
                required
                rows={2}
                placeholder="Jelaskan alasan permohonan cuti secara rinci..."
                value={alasanCuti}
                onChange={e => setAlasanCuti(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal Mulai Cuti *</label>
              <input
                type="date"
                required
                value={tanggalMulai}
                onChange={e => setTanggalMulai(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal Selesai Cuti *</label>
              <input
                type="date"
                required
                value={tanggalSelesai}
                onChange={e => setTanggalSelesai(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Day count calculation callout */}
          {tanggalMulai && tanggalSelesai && (
            <div className={`p-4 rounded-xl border flex items-center justify-between text-xs ${
              isOverQuota ? 'bg-rose-50 border-rose-300 text-rose-900' : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}>
              <div className="flex items-center gap-2 font-semibold">
                {isOverQuota ? <AlertTriangle className="w-5 h-5 text-rose-600" /> : <Calendar className="w-5 h-5 text-amber-600" />}
                <div>
                  <span className="font-bold">Lama Cuti: {jumlahHari} Hari Kerja</span> (tidak menghitung Sabtu & Minggu)
                  {isOverQuota && <span className="block text-rose-600 mt-0.5">Peringatan: Melebihi kuota cuti tahunan tersisa ({sisaQuota} Hari)!</span>}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Step 3: Penunjukan Pelaksana Harian (Plh) */}
        <div className="space-y-4">
          <h3 className="font-bold text-xs text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-amber-600" />
            III. Penunjukan Pelaksana Harian (Plh) / Pj. Tugas
          </h3>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Pilih Personel Pelaksana Harian (Plh) *
              </label>
              <select
                value={plhPegawaiId}
                onChange={e => setPlhPegawaiId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-amber-500 focus:outline-none"
              >
                <option value="">-- Pilih Pegawai Pelimpahan Tugas (Plh) --</option>
                {pegawaiList
                  .filter(p => p.id !== currentUser.id)
                  .map(p => (
                    <option key={p.id} value={p.id}>
                      {p.nama} ({p.pangkatGolongan}) — {p.jabatan} [{p.unitBagian}]
                    </option>
                  ))}
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                Selama Anda menjalankan cuti, tugas kedinasan harian Anda akan dilimpahkan sementara kepada pegawai Plh yang dipilih.
              </p>
            </div>

            {plhPegawaiId && (
              <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg flex items-center gap-3 text-xs">
                <div className="w-8 h-8 rounded-full bg-amber-500 text-slate-950 font-bold flex items-center justify-center shrink-0">
                  PLH
                </div>
                <div>
                  <div className="font-bold text-slate-900">
                    {pegawaiList.find(p => p.id === plhPegawaiId)?.nama}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    NIP/NRP: {pegawaiList.find(p => p.id === plhPegawaiId)?.nipNrp} • {pegawaiList.find(p => p.id === plhPegawaiId)?.jabatan}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Step 4: Alamat & Kontak Emergency */}
        <div className="space-y-4">
          <h3 className="font-bold text-xs text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-amber-600" />
            IV. Alamat & Kontak Selama Menjalankan Cuti
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Alamat Lengkap Selama Cuti *</label>
              <input
                type="text"
                required
                placeholder="Jl. Pemuda No. 45, Magelang, Jawa Tengah"
                value={alamatSelamaCuti}
                onChange={e => setAlamatSelamaCuti(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">No. HP / WhatsApp Aktif *</label>
              <input
                type="text"
                required
                placeholder="081234567890"
                value={noHpSelamaCuti}
                onChange={e => setNoHpSelamaCuti(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Step 4: Preview Alur Persetujuan (Hirarki Digital) */}
        <div className="p-4 bg-slate-900 text-white rounded-xl space-y-3">
          <h3 className="font-bold text-xs uppercase tracking-wider text-amber-400 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4" />
            Alur Persetujuan Berjenjang Pengadilan Militer Tinggi
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 bg-slate-800 rounded-lg border border-slate-700">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">1. Verifikasi Kepegawaian</span>
              <strong className="text-white block mt-1">Petugas HR / Kepegawaian</strong>
              <span className="text-[11px] text-slate-400">Pemeriksaan kuota & berkas</span>
            </div>
            <div className="p-3 bg-slate-800 rounded-lg border border-slate-700">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">2. Pertimbangan Atasan</span>
              <strong className="text-amber-300 block mt-1">{atasanLangsung ? atasanLangsung.nama : 'Pimpinan Dilmilti'}</strong>
              <span className="text-[11px] text-slate-400">{atasanLangsung ? atasanLangsung.jabatan : 'Atasan Langsung'}</span>
            </div>
            <div className="p-3 bg-slate-800 rounded-lg border border-slate-700">
              <span className="text-[10px] text-slate-400 uppercase font-bold block">3. Keputusan Final</span>
              <strong className="text-amber-400 block mt-1">{kadilmilti?.nama || 'Kadilmilti'}</strong>
              <span className="text-[11px] text-slate-400">Kepala Pengadilan Militer Tinggi</span>
            </div>
          </div>
        </div>

        <div className="pt-4 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="px-4 py-2.5 border border-slate-300 text-slate-700 font-semibold rounded-xl text-xs hover:bg-slate-50 transition"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isOverQuota}
            className={`px-6 py-2.5 font-bold rounded-xl text-xs transition shadow-lg flex items-center gap-2 ${
              isOverQuota 
                ? 'bg-slate-300 text-slate-500 cursor-not-allowed' 
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            <Send className="w-4 h-4" />
            Kirim Permohonan Cuti
          </button>
        </div>

      </form>

    </div>
  );
};
