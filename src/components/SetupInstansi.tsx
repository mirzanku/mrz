import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Building2, Upload, Save, CheckCircle2, Database, Download, RefreshCw, Trash2, Image as ImageIcon, ShieldAlert, AlertCircle } from 'lucide-react';
import { syncConfigToMySQL, uploadFileToServer } from '../services/apiService';

export const SetupInstansi: React.FC = () => {
  const { 
    instansiConfig, 
    updateInstansiConfig, 
    backupDatabase, 
    restoreDatabase, 
    pegawaiList, 
    currentUser,
    dbStatus,
    isDbSyncing,
    pushToMySQLDatabase,
    pullFromMySQLDatabase,
    dbSyncConfig
  } = useApp();

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-800">Akses Dibatasi</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Menu Setup Instansi & Logo hanya dapat diakses oleh user dengan role <strong>Administrator</strong>.
        </p>
      </div>
    );
  }

  const [formData, setFormData] = useState(instansiConfig);
  const [isSaved, setIsSaved] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState<{ success: boolean; text: string } | null>(null);
  const [dbSyncMessage, setDbSyncMessage] = useState<{ success: boolean; text: string } | null>(null);
  const [localIsSyncing, setLocalIsSyncing] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingStempel, setUploadingStempel] = useState(false);

  const handlePushToMySQL = async () => {
    setLocalIsSyncing(true);
    setDbSyncMessage(null);
    try {
      // First update local react state & localStorage
      updateInstansiConfig(formData);
      
      // Force sync directly with current formData bypassing react state latency
      const success = await syncConfigToMySQL('instansi', formData, true);
      if (success) {
        setDbSyncMessage({ success: true, text: 'Profil Instansi & Logo berhasil disimpan ke database MySQL (system_config)!' });
      } else {
        setDbSyncMessage({ success: false, text: 'Gagal menyimpan ke MySQL. Pastikan database aktif.' });
      }
    } catch (err: any) {
      setDbSyncMessage({ success: false, text: `Error: ${err.message || err}` });
    } finally {
      setLocalIsSyncing(false);
    }
  };

  const handlePullFromMySQL = async () => {
    setLocalIsSyncing(true);
    setDbSyncMessage(null);
    try {
      const res = await pullFromMySQLDatabase();
      if (res.success) {
        if (res.instansi) {
          setFormData(res.instansi);
        }
        setDbSyncMessage({ success: true, text: 'Profil Instansi & Logo berhasil ditarik dari database MySQL!' });
      } else {
        setDbSyncMessage({ success: false, text: `Gagal menarik dari MySQL: ${res.message}` });
      }
    } catch (err: any) {
      setDbSyncMessage({ success: false, text: `Error: ${err.message || err}` });
    } finally {
      setLocalIsSyncing(false);
    }
  };

  const handleChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setIsSaved(false);
  };

  const resizeImage = (file: File, maxWidth = 300, maxHeight = 300): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > maxWidth) {
              height *= maxWidth / width;
              width = maxWidth;
            }
          } else {
            if (height > maxHeight) {
              width *= maxHeight / height;
              height = maxHeight;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/png', 0.85));
        };
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadingLogo(true);
      try {
        const optimizedBase64 = await resizeImage(file, 250, 250);
        const res = await uploadFileToServer('logo', file.name, optimizedBase64);
        if (res.success && res.fileUrl) {
          setFormData(prev => ({ ...prev, logoUrl: res.fileUrl }));
          setDbSyncMessage({ success: true, text: 'Logo instansi berhasil diunggah ke server & dioptimalkan!' });
        } else {
          setFormData(prev => ({ ...prev, logoUrl: optimizedBase64 }));
          setDbSyncMessage({ success: true, text: 'Logo disimpan dalam mode lokal teroptimasi (offline-ready).' });
        }
      } catch {
        setDbSyncMessage({ success: false, text: 'Gagal memproses file gambar logo.' });
      } finally {
        setIsSaved(false);
        setUploadingLogo(false);
      }
    }
  };

  const handleStempelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadingStempel(true);
      try {
        const optimizedBase64 = await resizeImage(file, 250, 250);
        const res = await uploadFileToServer('stempel', file.name, optimizedBase64);
        if (res.success && res.fileUrl) {
          setFormData(prev => ({ ...prev, stempelUrl: res.fileUrl }));
          setDbSyncMessage({ success: true, text: 'Stempel dinas berhasil diunggah ke server & dioptimalkan!' });
        } else {
          setFormData(prev => ({ ...prev, stempelUrl: optimizedBase64 }));
          setDbSyncMessage({ success: true, text: 'Stempel disimpan dalam mode lokal teroptimasi (offline-ready).' });
        }
      } catch {
        setDbSyncMessage({ success: false, text: 'Gagal memproses file gambar stempel.' });
      } finally {
        setIsSaved(false);
        setUploadingStempel(false);
      }
    }
  };


  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateInstansiConfig(formData);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 4000);
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const jsonStr = event.target?.result as string;
      if (jsonStr) {
        const res = restoreDatabase(jsonStr);
        setRestoreMessage({ success: res.success, text: res.message });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] text-white p-6 rounded-2xl shadow-lg border border-[#023e8a]/50 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-amber-400 font-semibold text-xs uppercase tracking-wider">
            <Building2 className="w-4 h-4" />
            Konfigurasi & Identitas Satuan Kerja
          </div>
          <h1 className="text-2xl font-black mt-1">
            Setup Instansi & Logo Resmi
          </h1>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Sesuaikan nama lembaga, kementerian, alamat dinas, nomor kontak, serta logo instansi yang akan ditampilkan secara otomatis pada Kop Surat Cuti Resmi dan header aplikasi.
          </p>
        </div>

        {/* Quick Backup/Restore Header Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={backupDatabase}
            className="flex items-center gap-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs shadow-md transition transform active:scale-95"
          >
            <Download className="w-4 h-4" />
            Backup Database
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Setup Instansi Form */}
        <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#023e8a]" />
              Profil & Kop Surat Satuan Kerja
            </h2>
            {isSaved && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full animate-pulse">
                <CheckCircle2 className="w-4 h-4" />
                Perubahan Disimpan!
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="col-span-1 md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Instansi / Satuan Kerja Utama
                </label>
                <input
                  type="text"
                  required
                  value={formData.namaInstansi}
                  onChange={e => handleChange('namaInstansi', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  placeholder="e.g. PENGADILAN MILITER TINGGI V MAKASSAR"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Kementerian / Lembaga Induk
                </label>
                <input
                  type="text"
                  required
                  value={formData.kementerian}
                  onChange={e => handleChange('kementerian', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  placeholder="e.g. MAHKAMAH AGUNG REPUBLIK INDONESIA"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Direktorat Jenderal / Eselon I
                </label>
                <input
                  type="text"
                  required
                  value={formData.ditjen}
                  onChange={e => handleChange('ditjen', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  placeholder="e.g. DITJEN BADAN PERADILAN MILITER DAN PTUN"
                />
              </div>

              <div className="col-span-1 md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Alamat Lengkap Satker
                </label>
                <input
                  type="text"
                  required
                  value={formData.alamat}
                  onChange={e => handleChange('alamat', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  placeholder="e.g. Jl. Laksda Muda Adisucipto Km. 8, Daya, Makassar"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Kota / Wilayah
                </label>
                <input
                  type="text"
                  required
                  value={formData.kota}
                  onChange={e => handleChange('kota', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  placeholder="e.g. Makassar"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nomor Telepon / Fax
                </label>
                <input
                  type="text"
                  required
                  value={formData.noTelp}
                  onChange={e => handleChange('noTelp', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  placeholder="e.g. (0411) 512345"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Email Resmi Instansi
                </label>
                <input
                  type="text"
                  required
                  value={formData.email}
                  onChange={e => handleChange('email', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  placeholder="e.g. dilmilti5_makassar@mahkamahagung.go.id"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Website Resmi
                </label>
                <input
                  type="text"
                  required
                  value={formData.website}
                  onChange={e => handleChange('website', e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                  placeholder="e.g. www.dilmilti5-makassar.go.id"
                />
              </div>

              {/* Logo Instansi Section */}
              <div className="col-span-1 md:col-span-2 pt-3 border-t border-slate-100">
                <label className="block text-xs font-bold text-slate-800 mb-2">
                  Logo Resmi Instansi (Untuk Kop Surat & Header Aplikasi)
                </label>
                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-200">
                  <div className="w-16 h-16 bg-white border-2 border-slate-300 rounded-xl flex items-center justify-center shrink-0 overflow-hidden p-1 shadow-sm relative">
                    {uploadingLogo ? (
                      <RefreshCw className="w-5 h-5 text-amber-500 animate-spin" />
                    ) : formData.logoUrl ? (
                      <img src={formData.logoUrl} alt="Logo Instansi" className="w-full h-full object-contain" />
                    ) : (
                      <div className="text-[10px] font-bold text-slate-400 text-center leading-tight">
                        LOGO<br />INSTANSI
                      </div>
                    )}
                  </div>
                  <div className="flex-1 space-y-2 w-full">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-sky-100 file:text-[#023e8a] hover:file:bg-sky-200"
                      />
                      {formData.logoUrl && (
                        <button
                          type="button"
                          onClick={() => handleChange('logoUrl', '')}
                          className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl transition"
                        >
                          Hapus Logo
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={formData.logoUrl || ''}
                      onChange={e => handleChange('logoUrl', e.target.value)}
                      placeholder="Atau tempel URL gambar logo / Base64 di sini..."
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Cap Stempel Dinas Resmi Satker Section */}
              <div className="col-span-1 md:col-span-2 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-800">
                    Cap Stempel Dinas Resmi Satker (Terpisah Dari Tanda Tangan)
                  </label>
                  <span className="text-[10px] bg-[#023e8a]/15 text-[#023e8a] font-bold px-2 py-0.5 rounded-full">
                    Gunakan PNG Transparan
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mb-2">
                  Cap stempel dinas ini akan otomatis ditumpuk di sebelah kiri tanda tangan Kadilmilti pada Keputusan Cuti (Bagian VIII & Lembar Surat Cuti Resmi). Tanda tangan Atasan Langsung (Bagian VII) akan tetap tampil bersih tanpa stempel!
                </p>
                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 bg-[#023e8a]/10 rounded-2xl border border-[#023e8a]/30">
                  <div className="w-20 h-20 bg-white border-2 border-[#023e8a]/40 rounded-xl flex items-center justify-center shrink-0 overflow-hidden p-1 shadow-sm relative">
                    {uploadingStempel ? (
                      <RefreshCw className="w-5 h-5 text-[#023e8a] animate-spin" />
                    ) : formData.stempelUrl ? (
                      <img src={formData.stempelUrl} alt="Stempel Dinas" className="w-full h-full object-contain" />
                    ) : (
                      <div className="text-[9px] font-bold text-[#023e8a]/70 text-center leading-tight">
                        CAP STEMPEL<br />DINAS
                      </div>
                    )}
                  </div>
                  <div className="flex-1 space-y-2 w-full">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleStempelUpload}
                        className="text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#023e8a]/15 file:text-[#023e8a] hover:file:bg-[#023e8a]/25"
                      />
                      {formData.stempelUrl && (
                        <button
                          type="button"
                          onClick={() => handleChange('stempelUrl', '')}
                          className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl transition"
                        >
                          Hapus Stempel
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={formData.stempelUrl || ''}
                      onChange={e => handleChange('stempelUrl', e.target.value)}
                      placeholder="Atau tempel URL / Base64 gambar Cap Stempel Dinas..."
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Global Signature and Stamp Adjustments */}
              <div className="col-span-1 md:col-span-2 pt-5 border-t border-slate-100 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-amber-500" />
                  <div>
                    <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                      Pengaturan Posisi Tanda Tangan & Stempel Dinas (Global)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Gunakan slider di bawah ini untuk mengatur jarak atas/kiri dan tinggi stempel secara global agar selaras pada semua cetakan cuti pegawai.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  {/* Halaman 1 (Formulir BKN) */}
                  <div className="space-y-4 border-b md:border-b-0 md:border-r border-slate-200 pb-4 md:pb-0 md:pr-4">
                    <h4 className="text-[11px] font-extrabold text-slate-900 uppercase tracking-widest border-b border-slate-200 pb-1 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 bg-[#023e8a] rounded-full"></span>
                      Halaman 1 (Formulir BKN)
                    </h4>
                    
                    {/* Pemohon */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700">1. TTD Pemohon (Top Offset & Tinggi)</label>
                        <span className="text-[10px] font-mono text-slate-500 bg-white border px-1.5 py-0.5 rounded">
                          {formData.applicantSigTop ?? -24}px / {formData.applicantSigScale ?? 56}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[9px] text-slate-400">Jarak Atas (px)</span>
                          <input
                            type="range"
                            min="-120"
                            max="120"
                            value={formData.applicantSigTop ?? -24}
                            onChange={e => setFormData(prev => ({ ...prev, applicantSigTop: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400">Tinggi Gambar (px)</span>
                          <input
                            type="range"
                            min="20"
                            max="120"
                            value={formData.applicantSigScale ?? 56}
                            onChange={e => setFormData(prev => ({ ...prev, applicantSigScale: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Atasan Langsung */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700">2. TTD Atasan Langsung (Top Offset & Tinggi)</label>
                        <span className="text-[10px] font-mono text-slate-500 bg-white border px-1.5 py-0.5 rounded">
                          {formData.atasanSigTop ?? -32}px / {formData.atasanSigScale ?? 64}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[9px] text-slate-400">Jarak Atas (px)</span>
                          <input
                            type="range"
                            min="-120"
                            max="120"
                            value={formData.atasanSigTop ?? -32}
                            onChange={e => setFormData(prev => ({ ...prev, atasanSigTop: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400">Tinggi Gambar (px)</span>
                          <input
                            type="range"
                            min="20"
                            max="120"
                            value={formData.atasanSigScale ?? 64}
                            onChange={e => setFormData(prev => ({ ...prev, atasanSigScale: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Kadilmilti Page 1 */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700">3. TTD Pejabat Berwenang (Top Offset & Tinggi)</label>
                        <span className="text-[10px] font-mono text-slate-500 bg-white border px-1.5 py-0.5 rounded">
                          {formData.kadilmiltiSigTop ?? -32}px / {formData.kadilmiltiSigScale ?? 72}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[9px] text-slate-400">Jarak Atas (px)</span>
                          <input
                            type="range"
                            min="-120"
                            max="120"
                            value={formData.kadilmiltiSigTop ?? -32}
                            onChange={e => setFormData(prev => ({ ...prev, kadilmiltiSigTop: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400">Tinggi Gambar (px)</span>
                          <input
                            type="range"
                            min="20"
                            max="120"
                            value={formData.kadilmiltiSigScale ?? 72}
                            onChange={e => setFormData(prev => ({ ...prev, kadilmiltiSigScale: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Stempel Page 1 */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700">4. Stempel Dinas Hlm 1 (Posisi & Ukuran)</label>
                        <span className="text-[10px] font-mono text-slate-500 bg-white border px-1.5 py-0.5 rounded">
                          T:{formData.stempelTop ?? -32}px / L:{formData.stempelLeft ?? 4}px / S:{formData.stempelScale ?? 80}px
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        <div>
                          <span className="text-[8px] text-slate-400">Jarak Atas (px)</span>
                          <input
                            type="range"
                            min="-150"
                            max="150"
                            value={formData.stempelTop ?? -32}
                            onChange={e => setFormData(prev => ({ ...prev, stempelTop: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-400">Jarak Kiri (px)</span>
                          <input
                            type="range"
                            min="-150"
                            max="150"
                            value={formData.stempelLeft ?? 4}
                            onChange={e => setFormData(prev => ({ ...prev, stempelLeft: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-400">Ukuran/Scale (px)</span>
                          <input
                            type="range"
                            min="30"
                            max="180"
                            value={formData.stempelScale ?? 80}
                            onChange={e => setFormData(prev => ({ ...prev, stempelScale: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Logo Kop Surat Halaman 1 */}
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700">5. Logo Kop Surat Hlm 1 (Ukuran & Posisi)</label>
                        <span className="text-[10px] font-mono text-slate-500 bg-white border px-1.5 py-0.5 rounded">
                          U:{formData.logo1Size ?? 72}px / T:{formData.logo1Top ?? 0}px / L:{formData.logo1Left ?? 0}px
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        <div>
                          <span className="text-[8px] text-slate-400">Ukuran/Scale (px)</span>
                          <input
                            type="range"
                            min="30"
                            max="150"
                            value={formData.logo1Size ?? 72}
                            onChange={e => setFormData(prev => ({ ...prev, logo1Size: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-400">Geser Vertikal (px)</span>
                          <input
                            type="range"
                            min="-50"
                            max="50"
                            value={formData.logo1Top ?? 0}
                            onChange={e => setFormData(prev => ({ ...prev, logo1Top: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-400">Geser Horisontal (px)</span>
                          <input
                            type="range"
                            min="-50"
                            max="50"
                            value={formData.logo1Left ?? 0}
                            onChange={e => setFormData(prev => ({ ...prev, logo1Left: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Jarak Tempat TTD Pemohon */}
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700">6. Jarak Tempat TTD Pemohon (Hlm 1)</label>
                        <span className="text-[10px] font-mono text-slate-500 bg-white border px-1.5 py-0.5 rounded">
                          {formData.applicantSigGap ?? 32}px
                        </span>
                      </div>
                      <div>
                        <input
                          type="range"
                          min="10"
                          max="120"
                          value={formData.applicantSigGap ?? 32}
                          onChange={e => setFormData(prev => ({ ...prev, applicantSigGap: Number(e.target.value) }))}
                          className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#023e8a]"
                        />
                        <div className="flex justify-between text-[8px] text-slate-400 mt-1">
                          <span>Sempit (10px)</span>
                          <span>Default (32px)</span>
                          <span>Lebar (120px)</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Halaman 2 (Lembar Keputusan Cuti) */}
                  <div className="space-y-4">
                    <h4 className="text-[11px] font-extrabold text-slate-900 uppercase tracking-widest border-b border-slate-200 pb-1 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                      Halaman 2 (Lembar Surat Cuti)
                    </h4>

                    {/* Kadilmilti Page 2 */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700">1. TTD Pejabat Berwenang (Top Offset & Tinggi)</label>
                        <span className="text-[10px] font-mono text-slate-500 bg-white border px-1.5 py-0.5 rounded">
                          {formData.kadilmiltiSig2Top ?? -40}px / {formData.kadilmiltiSig2Scale ?? 96}px
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[9px] text-slate-400">Jarak Atas (px)</span>
                          <input
                            type="range"
                            min="-150"
                            max="150"
                            value={formData.kadilmiltiSig2Top ?? -40}
                            onChange={e => setFormData(prev => ({ ...prev, kadilmiltiSig2Top: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                          />
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400">Tinggi Gambar (px)</span>
                          <input
                            type="range"
                            min="20"
                            max="240"
                            value={formData.kadilmiltiSig2Scale ?? 96}
                            onChange={e => setFormData(prev => ({ ...prev, kadilmiltiSig2Scale: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Stempel Page 2 */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700">2. Stempel Dinas Hlm 2 (Posisi & Ukuran)</label>
                        <span className="text-[10px] font-mono text-slate-500 bg-white border px-1.5 py-0.5 rounded">
                          T:{formData.stempel2Top ?? -40}px / L:{formData.stempel2Left ?? 8}px / S:{formData.stempel2Scale ?? 104}px
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        <div>
                          <span className="text-[8px] text-slate-400">Jarak Atas (px)</span>
                          <input
                            type="range"
                            min="-150"
                            max="150"
                            value={formData.stempel2Top ?? -40}
                            onChange={e => setFormData(prev => ({ ...prev, stempel2Top: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                          />
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-400">Jarak Kiri (px)</span>
                          <input
                            type="range"
                            min="-150"
                            max="150"
                            value={formData.stempel2Left ?? 8}
                            onChange={e => setFormData(prev => ({ ...prev, stempel2Left: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                          />
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-400">Ukuran/Scale (px)</span>
                          <input
                            type="range"
                            min="30"
                            max="240"
                            value={formData.stempel2Scale ?? 104}
                            onChange={e => setFormData(prev => ({ ...prev, stempel2Scale: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Logo Kop Surat */}
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700">3. Logo Kop Surat (Ukuran & Posisi)</label>
                        <span className="text-[10px] font-mono text-slate-500 bg-white border px-1.5 py-0.5 rounded">
                          U:{formData.logoSize ?? 80}px / T:{formData.logoTop ?? 0}px / L:{formData.logoLeft ?? 0}px
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        <div>
                          <span className="text-[8px] text-slate-400">Ukuran/Scale (px)</span>
                          <input
                            type="range"
                            min="40"
                            max="160"
                            value={formData.logoSize ?? 80}
                            onChange={e => setFormData(prev => ({ ...prev, logoSize: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                          />
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-400">Geser Vertikal (px)</span>
                          <input
                            type="range"
                            min="-50"
                            max="50"
                            value={formData.logoTop ?? 0}
                            onChange={e => setFormData(prev => ({ ...prev, logoTop: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                          />
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-400">Geser Horisontal (px)</span>
                          <input
                            type="range"
                            min="-50"
                            max="50"
                            value={formData.logoLeft ?? 0}
                            onChange={e => setFormData(prev => ({ ...prev, logoLeft: Number(e.target.value) }))}
                            className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 flex flex-col sm:flex-row justify-between items-center gap-4 border-t border-slate-100 mt-6">
              {/* Database Connection Indicator */}
              <div className="flex items-center gap-2">
                <div className={`w-2.5 h-2.5 rounded-full ${dbStatus.isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-rose-400'}`} />
                <span className="text-[11px] font-bold text-slate-600">
                  Koneksi MySQL phpMyAdmin: {dbStatus.isConnected ? 'TERHUBUNG' : 'TERPUTUS / PENDING'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-end">
                {dbStatus.isConnected && (
                  <>
                    <button
                      type="button"
                      disabled={localIsSyncing || isDbSyncing}
                      onClick={handlePullFromMySQL}
                      className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-4 py-2.5 rounded-xl transition text-xs disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${localIsSyncing ? 'animate-spin' : ''}`} />
                      Tarik dari MySQL
                    </button>
                    <button
                      type="button"
                      disabled={localIsSyncing || isDbSyncing}
                      onClick={handlePushToMySQL}
                      className="flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl shadow-sm transition text-xs disabled:opacity-50"
                    >
                      <Database className="w-3.5 h-3.5" />
                      Kirim ke MySQL
                    </button>
                  </>
                )}
                <button
                  type="submit"
                  className="flex items-center gap-2 bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold px-6 py-2.5 rounded-xl shadow-md transition text-xs cursor-pointer"
                >
                  <Save className="w-4 h-4 text-amber-300" />
                  Simpan Lokal (Browser)
                </button>
              </div>
            </div>

            {dbSyncMessage && (
              <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 mt-3 ${
                dbSyncMessage.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}>
                {dbSyncMessage.success ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" /> : <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />}
                <span>{dbSyncMessage.text}</span>
              </div>
            )}
          </form>
        </div>

        {/* Right 1 Col: Live Preview Kop Surat & Backup/Restore Panel */}
        <div className="space-y-6">
          {/* Live Kop Surat Preview */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-[#023e8a]" />
              Preview Kop Surat Cuti Resmi
            </h3>
            <div className="p-4 bg-slate-50 border-2 border-slate-900 rounded-xl text-slate-900 font-serif">
              <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2 mb-2">
                <div 
                  className="flex items-center justify-center shrink-0 overflow-hidden"
                  style={{
                    width: `${(formData.logoSize ?? 80) * 0.6}px`,
                    height: `${(formData.logoSize ?? 80) * 0.6}px`,
                    transform: `translate(${(formData.logoLeft ?? 0) * 0.6}px, ${(formData.logoTop ?? 0) * 0.6}px)`
                  }}
                >
                  {formData.logoUrl ? (
                    <img src={formData.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                  ) : (
                    <div className="w-10 h-10 border-2 border-slate-900 rounded-full flex items-center justify-center font-bold text-[7px] text-center p-0.5 leading-tight">
                      LOGO
                    </div>
                  )}
                </div>
                <div className="text-center flex-grow px-1">
                  <h4 className="font-bold text-[9px] uppercase tracking-wider">{formData.kementerian}</h4>
                  <h4 className="font-bold text-[9px] uppercase tracking-wide">{formData.ditjen}</h4>
                  <h3 className="font-black text-xs uppercase tracking-wider mt-0.5">{formData.namaInstansi}</h3>
                  <p className="text-[8px] font-sans text-slate-700 mt-0.5">{formData.alamat}</p>
                  <p className="text-[7.5px] font-sans text-slate-700">Email: {formData.email} | Telp: {formData.noTelp}</p>
                </div>
              </div>
              <div className="text-center font-sans">
                <span className="text-[9px] font-bold underline uppercase">FORMULIR PERMINTAAN DAN PEMBERIAN CUTI</span>
              </div>
            </div>
          </div>

          {/* Backup & Restore Database Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Database className="w-5 h-5 text-emerald-600" />
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  Backup & Restore Database
                </h3>
                <p className="text-[11px] text-slate-500">
                  Simpan cadangan data system (JSON) & pulihkan kapan saja.
                </p>
              </div>
            </div>

            {/* Backup Button */}
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-amber-900">Ekspor Database (Backup SQL)</h4>
                  <p className="text-[10px] text-[#023e8a]">
                    Unduh file SQL berisi {pegawaiList.length} Personel & konfigurasi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={backupDatabase}
                  className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs shadow-sm transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Backup SQL
                </button>
              </div>
            </div>

            {/* Restore File Input */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <h4 className="text-xs font-bold text-slate-800">Impor Database (Restore)</h4>
              <p className="text-[10px] text-slate-600">
                Pilih file backup <code className="bg-white px-1 py-0.5 rounded border">.sql</code> yang pernah diunduh sebelumnya.
              </p>
              <label className="flex items-center justify-center gap-2 w-full p-3 border-2 border-dashed border-slate-300 hover:border-[#023e8a] rounded-xl cursor-pointer bg-white transition group">
                <Upload className="w-4 h-4 text-slate-400 group-hover:text-[#023e8a]" />
                <span className="text-xs font-semibold text-slate-600 group-hover:text-[#012f6c]">
                  Pilih File Backup SQL untuk Restore...
                </span>
                <input
                  type="file"
                  accept=".sql,.json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
              </label>

              {restoreMessage && (
                <div className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                  restoreMessage.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}>
                  {restoreMessage.success ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" /> : <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />}
                  <span>{restoreMessage.text}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
