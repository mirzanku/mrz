import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { generateNomorSurat } from '../utils/numbering';
import { Hash, Settings, FileText, CheckCircle2, RotateCcw, HelpCircle, Layers, Sparkles, AlertCircle } from 'lucide-react';

export const AdminNumberingSettings: React.FC = () => {
  const { numberingConfig, updateNumberingConfig, currentUser } = useApp();

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-800">Akses Dibatasi</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Menu Format Penomoran Surat hanya dapat diakses oleh user dengan role <strong>Administrator</strong>.
        </p>
      </div>
    );
  }

  const [prefix, setPrefix] = useState(numberingConfig.prefix);
  const [kodeKlasifikasi, setKodeKlasifikasi] = useState(numberingConfig.kodeKlasifikasi);
  const [formatTemplate, setFormatTemplate] = useState(numberingConfig.formatTemplate);
  const [counterTerakhir, setCounterTerakhir] = useState(numberingConfig.counterTerakhir);
  const [digitCounter, setDigitCounter] = useState(numberingConfig.digitCounter);
  const [kodeSatker, setKodeSatker] = useState(numberingConfig.kodeSatker || 'W5-Mil');
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    setPrefix(numberingConfig.prefix);
    setKodeKlasifikasi(numberingConfig.kodeKlasifikasi);
    setFormatTemplate(numberingConfig.formatTemplate);
    setCounterTerakhir(numberingConfig.counterTerakhir);
    setDigitCounter(numberingConfig.digitCounter);
    setKodeSatker(numberingConfig.kodeSatker || 'W5-Mil');
  }, [numberingConfig]);

  // Live sample calculated
  const tempConfig = {
    prefix,
    kodeKlasifikasi,
    formatTemplate,
    counterTerakhir,
    digitCounter,
    kodeSatker
  };

  const nextSampleNumber = generateNomorSurat(tempConfig, counterTerakhir + 1);
  const currentSampleNumber = generateNomorSurat(tempConfig, counterTerakhir);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateNumberingConfig({
      prefix,
      kodeKlasifikasi,
      formatTemplate,
      counterTerakhir: Number(counterTerakhir),
      digitCounter: Number(digitCounter),
      kodeSatker
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const applyPreset = (presetType: 'DILMILTI_V' | 'MA_STANDARD' | 'BKN_STANDARD') => {
    if (presetType === 'DILMILTI_V') {
      setPrefix('KPMT.W5-Mil');
      setKodeKlasifikasi('KP5.3');
      setFormatTemplate('{NO}/{PREFIX}/{KODE}/{BULAN_ROMAWI}/{TAHUN}');
      setDigitCounter(3);
      setKodeSatker('W5-Mil');
    } else if (presetType === 'MA_STANDARD') {
      setPrefix('W1-Mil01');
      setKodeKlasifikasi('CT.01');
      setFormatTemplate('{PREFIX}/{NO}/{KODE}/{BULAN_ROMAWI}/{TAHUN}');
      setDigitCounter(3);
      setKodeSatker('W1-Mil01');
    } else if (presetType === 'BKN_STANDARD') {
      setPrefix('KP.05.02');
      setKodeKlasifikasi('PERM-CUTI');
      setFormatTemplate('{NO}/{PREFIX}/{SATKER}/{BULAN_ROMAWI}/{TAHUN}');
      setDigitCounter(4);
      setKodeSatker('DILMILTI-V');
    }
  };

  const insertVariable = (variableTag: string) => {
    setFormatTemplate(prev => prev + variableTag);
  };

  return (
    <div className="space-y-6">
      
      {/* Banner Header */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] text-white p-6 rounded-2xl border border-[#023e8a]/50 shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs px-2.5 py-0.5 rounded-full font-bold">
            <Hash className="w-3.5 h-3.5" />
            Pengaturan Format Penomoran Otomatis
          </div>
          <h2 className="text-xl font-bold tracking-tight">
            Konfigurasi Penomoran Surat Cuti Resmi
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            Pengaturan pola generator penomoran otomatis surat permohonan dan surat izin cuti yang berlaku untuk seluruh pengajuan pegawai di lingkungan Pengadilan Militer Tinggi V Makassar.
          </p>
        </div>

        <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700 text-right font-mono text-xs">
          <span className="text-[10px] text-slate-400 uppercase block font-sans">Nomor Berikutnya:</span>
          <span className="font-bold text-amber-400">{nextSampleNumber}</span>
        </div>
      </div>

      {savedSuccess && (
        <div className="bg-emerald-500 text-white p-4 rounded-xl shadow flex items-center justify-between text-xs font-bold animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5" />
            <span>Format penomoran surat berhasil diperbarui dan disimpan ke sistem!</span>
          </div>
          <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded">Tersimpan</span>
        </div>
      )}

      {/* Grid Settings & Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Form Panel (2 Cols) */}
        <form onSubmit={handleSave} className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Settings className="w-5 h-5 text-amber-600" />
              Parameter Format & Elemen Penomoran
            </h3>
            <span className="text-xs text-slate-500 font-semibold">Sistem Administrasi Cuti</span>
          </div>

          {/* Quick Presets */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              Pilihan Preset Standar Tata Naskah Dinas:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <button
                type="button"
                onClick={() => applyPreset('DILMILTI_V')}
                className="p-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl font-bold text-left transition"
              >
                <span className="block text-[10px] text-amber-700 uppercase">Preset 1 (Default)</span>
                Dilmilti V Makassar
              </button>
              <button
                type="button"
                onClick={() => applyPreset('MA_STANDARD')}
                className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl font-bold text-left transition"
              >
                <span className="block text-[10px] text-slate-500 uppercase">Preset 2</span>
                Mahkamah Agung RI
              </button>
              <button
                type="button"
                onClick={() => applyPreset('BKN_STANDARD')}
                className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl font-bold text-left transition"
              >
                <span className="block text-[10px] text-slate-500 uppercase">Preset 3</span>
                BKN No. 24 / 2017
              </button>
            </div>
          </div>

          {/* Form Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            
            {/* Kode Prefix Organisasi */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Kode Prefix Organisasi / Pengadilan *
              </label>
              <input
                type="text"
                value={prefix}
                onChange={e => setPrefix(e.target.value)}
                placeholder="Contoh: KPMT.W5-Mil"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-slate-900 font-bold focus:ring-2 focus:ring-[#023e8a]"
                required
              />
              <span className="text-[10px] text-slate-500 mt-1 block">Variabel: {'{PREFIX}'}</span>
            </div>

            {/* Kode Klasifikasi Surat */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Kode Klasifikasi Cuti / Kepegawaian *
              </label>
              <input
                type="text"
                value={kodeKlasifikasi}
                onChange={e => setKodeKlasifikasi(e.target.value)}
                placeholder="Contoh: KP5.3 atau CT.01"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-slate-900 font-bold focus:ring-2 focus:ring-[#023e8a]"
                required
              />
              <span className="text-[10px] text-slate-500 mt-1 block">Variabel: {'{KODE}'}</span>
            </div>

            {/* Kode Satker */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Kode Satuan Kerja (Satker)
              </label>
              <input
                type="text"
                value={kodeSatker}
                onChange={e => setKodeSatker(e.target.value)}
                placeholder="Contoh: W5-Mil"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-slate-900 font-bold focus:ring-2 focus:ring-[#023e8a]"
              />
              <span className="text-[10px] text-slate-500 mt-1 block">Variabel: {'{SATKER}'}</span>
            </div>

            {/* Formatting Digit Counter */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Jumlah Digit Format Nomor Urut *
              </label>
              <select
                value={digitCounter}
                onChange={e => setDigitCounter(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-[#023e8a]"
              >
                <option value={2}>2 Digit (01, 02, 03...)</option>
                <option value={3}>3 Digit (001, 002, 003...)</option>
                <option value={4}>4 Digit (0001, 0002, 0003...)</option>
              </select>
              <span className="text-[10px] text-slate-500 mt-1 block">Variabel: {'{NO}'}</span>
            </div>

            {/* Nomor Urut Terakhir */}
            <div className="sm:col-span-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <label className="block font-bold text-slate-800 mb-1">
                Nomor Urut Terakhir Ditertbitkan (Counter Saat Ini)
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  value={counterTerakhir}
                  onChange={e => setCounterTerakhir(Number(e.target.value))}
                  min={0}
                  className="w-32 px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold font-mono text-amber-700 text-sm focus:ring-2 focus:ring-[#023e8a]"
                  required
                />
                <p className="text-xs text-slate-500">
                  Pengajuan berikutnya secara otomatis akan diberi nomor urut <strong>#{counterTerakhir + 1}</strong>.
                </p>
              </div>
            </div>

            {/* Template String Formatter */}
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block font-bold text-slate-700">
                Pola Template Penomoran Surat *
              </label>
              <input
                type="text"
                value={formatTemplate}
                onChange={e => setFormatTemplate(e.target.value)}
                placeholder="{NO}/{PREFIX}/{KODE}/{BULAN_ROMAWI}/{TAHUN}"
                className="w-full px-3 py-2 bg-[#023e8a] text-white font-mono text-xs font-bold rounded-xl border border-[#012f6c] focus:ring-2 focus:ring-amber-400 focus:outline-none"
                required
              />

              {/* Tag Helper Chips */}
              <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-500 font-medium">Klik tag untuk menambahkan:</span>
                {['{NO}', '{PREFIX}', '{KODE}', '{BULAN_ROMAWI}', '{TAHUN}', '{SATKER}'].map(tag => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => insertVariable(tag)}
                    className="px-2 py-0.5 bg-slate-100 hover:bg-amber-100 text-slate-700 hover:text-amber-900 font-mono font-bold rounded border border-slate-300 text-[10px] transition"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            </div>

          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setPrefix(numberingConfig.prefix);
                setKodeKlasifikasi(numberingConfig.kodeKlasifikasi);
                setFormatTemplate(numberingConfig.formatTemplate);
                setCounterTerakhir(numberingConfig.counterTerakhir);
                setDigitCounter(numberingConfig.digitCounter);
              }}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition"
            >
              Reset Pembatalan
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-xs shadow-md transition"
            >
              Simpan Format Penomoran
            </button>
          </div>
        </form>

        {/* Right Panel: Live Preview Card */}
        <div className="space-y-6">
          <div className="bg-[#023e8a] text-white p-6 rounded-2xl border border-[#012f6c] shadow-md space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#012f6c]">
              <h3 className="font-bold text-xs uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <FileText className="w-4 h-4" />
                Live Preview Output Penomoran
              </h3>
              <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded border border-amber-500/30">
                Real-time
              </span>
            </div>

            <div className="p-4 bg-[#012f6c] rounded-xl border border-[#023e8a] space-y-3">
              <div>
                <span className="text-[10px] text-slate-300 uppercase font-semibold block">Nomor Terakhir Terbit:</span>
                <span className="font-mono font-bold text-slate-200 text-sm">{currentSampleNumber}</span>
              </div>

              <div className="pt-2 border-t border-[#023e8a]">
                <span className="text-[10px] text-amber-300 uppercase font-semibold block">Pengajuan Baru Berikutnya (# {counterTerakhir + 1}):</span>
                <span className="font-mono font-bold text-amber-300 text-base">{nextSampleNumber}</span>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-200 bg-[#012f6c] p-3 rounded-xl border border-[#023e8a]">
              <p className="font-bold text-amber-300">Penjelasan Komponen Penomoran:</p>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-200">
                <li><strong className="text-white">{'{NO}'}:</strong> Counter urut padded ({String(counterTerakhir + 1).padStart(digitCounter, '0')})</li>
                <li><strong className="text-white">{'{PREFIX}'}:</strong> Kode instansi ({prefix})</li>
                <li><strong className="text-white">{'{KODE}'}:</strong> Klasifikasi surat ({kodeKlasifikasi})</li>
                <li><strong className="text-white">{'{BULAN_ROMAWI}'}:</strong> Bulan romawi berjalan (Contoh: VII)</li>
                <li><strong className="text-white">{'{TAHUN}'}:</strong> Tahun berjalan ({new Date().getFullYear()})</li>
              </ul>
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};
