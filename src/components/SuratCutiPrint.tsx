import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { PermohonanCuti } from '../types';
import { Printer, Search, FileText, Check, ShieldCheck, Layers } from 'lucide-react';

interface PrintProps {
  selectedId?: string;
}

export const SuratCutiPrint: React.FC<PrintProps> = ({ selectedId }) => {
  const { permohonanList, pegawaiList, plhDelegations } = useApp();
  const [activePermohonanId, setActivePermohonanId] = useState<string>(selectedId || permohonanList[0]?.id || '');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeDocView, setActiveDocView] = useState<'ALL' | 'FORMULIR' | 'SURAT_RESMI'>('ALL');

  const activePermohonan = permohonanList.find(p => p.id === activePermohonanId) || permohonanList[0];

  const kadilmiltiDefinitif = pegawaiList.find(p => p.role === 'KADILMILTI') || pegawaiList.find(p => p.id === 'P001');

  // Active Plh Delegation for Kadilmilti
  const activePlhKadilmilti = plhDelegations?.find(d => d.jabatanTarget === 'KADILMILTI' && d.aktif);

  const handlePrint = () => {
    window.print();
  };

  const filteredRequests = permohonanList.filter(p => 
    p.namaPegawai.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.nomorSurat.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const numberToWords = (n: number): string => {
    const words = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas', 'dua belas'];
    if (n <= 12) return `${n} (${words[n] || n})`;
    return `${n}`;
  };

  if (!activePermohonan) {
    return (
      <div className="bg-white p-12 text-center text-slate-400 text-xs rounded-2xl border">
        Pilih permohonan cuti untuk mencetak dokumen resmi.
      </div>
    );
  }

  // 1. Applicant details
  const applicantObj = pegawaiList.find(p => p.id === activePermohonan.pegawaiId);
  const isHakimTinggi = activePermohonan.jabatan.toLowerCase().includes('hakim') || 
                        (applicantObj?.unitBagian && applicantObj.unitBagian.toLowerCase().includes('hakim')) ||
                        (activePermohonan.unitBagian && activePermohonan.unitBagian.toLowerCase().includes('hakim'));

  // 2. Section VII: Pertimbangan Atasan Langsung
  let atasanLangsungTitle = '';
  let atasanLangsungNama = '';
  let atasanLangsungNipNrp = '';

  if (activePermohonan.persetujuanAtasanLangsung) {
    const pAL = activePermohonan.persetujuanAtasanLangsung;
    const approverObj = pegawaiList.find(p => p.id === pAL.olehPegawaiId);
    atasanLangsungNama = pAL.namaPegawai;
    atasanLangsungNipNrp = approverObj?.nipNrp || pAL.olehPegawaiId;
    
    if (pAL.isPlh) {
      atasanLangsungTitle = pAL.plhJabatanText || `Plh. ${pAL.jabatan || 'Atasan Langsung'}`;
    } else {
      atasanLangsungTitle = pAL.jabatan || approverObj?.jabatan || 'Atasan Langsung';
    }
  } else {
    // Unprocessed fallback
    if (isHakimTinggi) {
      // Hakim Militer Tinggi's direct supervisor is Kadilmilti or Plh Kadilmilti
      if (activePlhKadilmilti) {
        atasanLangsungTitle = 'Plh. KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
        atasanLangsungNama = activePlhKadilmilti.plhNama;
        atasanLangsungNipNrp = activePlhKadilmilti.plhNipNrp;
      } else {
        atasanLangsungTitle = 'KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
        atasanLangsungNama = kadilmiltiDefinitif?.nama || 'Kolonel Chk Dr. Hendra Wijaya, S.H., M.H.';
        atasanLangsungNipNrp = kadilmiltiDefinitif?.nipNrp || '11960012340372';
      }
    } else {
      // General employee: resolve applicant's atasanLangsungId
      const directSupervisor = pegawaiList.find(p => p.id === applicantObj?.atasanLangsungId);
      if (directSupervisor) {
        const directSupervisorPlh = plhDelegations?.find(d => d.pejabatDefinitifId === directSupervisor.id && d.aktif);
        if (directSupervisorPlh) {
          atasanLangsungTitle = `Plh. ${directSupervisor.jabatan}`;
          atasanLangsungNama = directSupervisorPlh.plhNama;
          atasanLangsungNipNrp = directSupervisorPlh.plhNipNrp;
        } else {
          atasanLangsungTitle = directSupervisor.jabatan;
          atasanLangsungNama = directSupervisor.nama;
          atasanLangsungNipNrp = directSupervisor.nipNrp;
        }
      } else {
        // Pimpinan / No Supervisor assigned
        atasanLangsungTitle = 'Kepala Pengadilan Militer Tinggi V Makassar';
        atasanLangsungNama = kadilmiltiDefinitif?.nama || 'Kolonel Chk Dr. Hendra Wijaya, S.H., M.H.';
        atasanLangsungNipNrp = kadilmiltiDefinitif?.nipNrp || '11960012340372';
      }
    }
  }

  // 3. Section VIII & Page 2: Keputusan Pejabat Yang Berwenang Memberikan Cuti (Kadilmilti / Plh Kadilmilti)
  let kadilmiltiTitle = '';
  let kadilmiltiNama = '';
  let kadilmiltiPangkatNrp = '';

  if (activePermohonan.keputusanKadilmilti) {
    const kK = activePermohonan.keputusanKadilmilti;
    const deciderObj = pegawaiList.find(p => p.id === kK.olehPegawaiId);
    kadilmiltiNama = kK.namaPegawai;
    if (kK.isPlh) {
      kadilmiltiTitle = 'Plt. / Plh. KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
    } else {
      kadilmiltiTitle = 'KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
    }
    
    if (deciderObj) {
      kadilmiltiPangkatNrp = `${deciderObj.pangkatGolongan} ${deciderObj.kategori === 'TNI' ? 'NRP' : 'NIP'} ${deciderObj.nipNrp}`;
    } else {
      kadilmiltiPangkatNrp = kadilmiltiDefinitif 
        ? `${kadilmiltiDefinitif.pangkatGolongan} NRP ${kadilmiltiDefinitif.nipNrp}`
        : 'Kolonel Chk NRP 11960012340372';
    }
  } else {
    if (activePlhKadilmilti) {
      kadilmiltiTitle = 'Plt. / Plh. KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
      kadilmiltiNama = activePlhKadilmilti.plhNama;
      const plhOfficer = pegawaiList.find(p => p.id === activePlhKadilmilti.plhPegawaiId);
      if (plhOfficer) {
        kadilmiltiPangkatNrp = `${plhOfficer.pangkatGolongan} ${plhOfficer.kategori === 'TNI' ? 'NRP' : 'NIP'} ${plhOfficer.nipNrp}`;
      } else {
        kadilmiltiPangkatNrp = `Letkol Chk NRP ${activePlhKadilmilti.plhNipNrp}`;
      }
    } else {
      kadilmiltiTitle = 'KEPALA PENGADILAN MILITER TINGGI V MAKASSAR';
      kadilmiltiNama = kadilmiltiDefinitif?.nama || 'Kolonel Chk Dr. Hendra Wijaya, S.H., M.H.';
      kadilmiltiPangkatNrp = kadilmiltiDefinitif 
        ? `${kadilmiltiDefinitif.pangkatGolongan} ${kadilmiltiDefinitif.kategori === 'TNI' ? 'NRP' : 'NIP'} ${kadilmiltiDefinitif.nipNrp}`
        : 'Kolonel Chk NRP 11960012340372';
    }
  }

  const isCutiTahunan = activePermohonan.jenisCuti.toLowerCase().includes('tahunan');
  const isCutiSakit = activePermohonan.jenisCuti.toLowerCase().includes('sakit');
  const isCutiBesar = activePermohonan.jenisCuti.toLowerCase().includes('besar');
  const isCutiMelahirkan = activePermohonan.jenisCuti.toLowerCase().includes('melahirkan');
  const isCutiPenting = activePermohonan.jenisCuti.toLowerCase().includes('penting');
  const isCutiOutside = activePermohonan.jenisCuti.toLowerCase().includes('tanggungan');

  return (
    <div className="space-y-6">
      
      {/* Top Controls Bar (Hidden when printing) */}
      <div className="print:hidden bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            Format Standar BKN No. 24 Th. 2017 & MA-RI Dilmilti V Makassar
          </div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Printer className="w-6 h-6 text-amber-600" />
            Cetak Dokumen Resmi Permohonan & Surat Izin Cuti
          </h2>
          <p className="text-xs text-slate-500">
            Cetak persis sesuai dengan format Anak Lampiran 1.b Peraturan BKN No. 24/2017 dan Surat Izin Cuti Resmi Dilmilti.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold text-slate-700">
            <button
              onClick={() => setActiveDocView('ALL')}
              className={`px-3 py-1.5 rounded-lg transition ${activeDocView === 'ALL' ? 'bg-white text-slate-900 shadow' : 'hover:text-slate-900'}`}
            >
              Semua (2 Halaman)
            </button>
            <button
              onClick={() => setActiveDocView('FORMULIR')}
              className={`px-3 py-1.5 rounded-lg transition ${activeDocView === 'FORMULIR' ? 'bg-white text-slate-900 shadow' : 'hover:text-slate-900'}`}
            >
              Page 1: Formulir BKN
            </button>
            <button
              onClick={() => setActiveDocView('SURAT_RESMI')}
              className={`px-3 py-1.5 rounded-lg transition ${activeDocView === 'SURAT_RESMI' ? 'bg-white text-slate-900 shadow' : 'hover:text-slate-900'}`}
            >
              Page 2: Surat Cuti
            </button>
          </div>

          <button
            onClick={handlePrint}
            className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-5 py-2.5 rounded-xl text-xs shadow-lg flex items-center gap-2 transition shrink-0"
          >
            <Printer className="w-4 h-4 text-amber-400" />
            Cetak / Export PDF
          </button>
        </div>
      </div>

      {/* Filter Selector Bar for Screen */}
      <div className="print:hidden bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
        <Search className="w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder="Cari nama pemohon atau nomor permohonan..."
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
        />
        <select
          value={activePermohonanId}
          onChange={e => setActivePermohonanId(e.target.value)}
          className="bg-slate-900 text-white font-semibold text-xs rounded-xl px-3 py-2 max-w-md truncate"
        >
          {filteredRequests.map(p => (
            <option key={p.id} value={p.id}>
              {p.nomorSurat} — {p.namaPegawai} ({p.status.replace(/_/g, ' ')})
            </option>
          ))}
        </select>
      </div>

      {/* PRINT PAPER CONTAINER */}
      <div className="space-y-12 print:space-y-0 text-slate-900 font-serif leading-tight">

        {/* ========================================================================= */}
        {/* PAGE 1: FORMULIR PERMINTAAN DAN PEMBERIAN CUTI (BKN NO 24 / 2017)        */}
        {/* ========================================================================= */}
        {(activeDocView === 'ALL' || activeDocView === 'FORMULIR') && (
          <div className="bg-white p-8 md:p-12 rounded-2xl border border-slate-300 shadow-xl max-w-4xl mx-auto print:p-0 print:border-none print:shadow-none print:m-0 print:max-w-none print:break-after-page">
            
            {/* Kop Surat Resmi Dilmilti V Makassar */}
            <div className="flex items-center gap-4 border-b-4 border-double border-slate-900 pb-3 mb-2">
              <div className="w-20 h-20 flex-shrink-0 flex items-center justify-center border-2 border-slate-900 rounded-full p-1 bg-slate-50 text-center font-bold text-[9px] text-slate-900">
                PENGADILAN MILITER V
              </div>
              <div className="text-center flex-grow">
                <h3 className="font-bold text-xs uppercase tracking-wider">MAHKAMAH AGUNG REPUBLIK INDONESIA</h3>
                <h3 className="font-bold text-[11px] uppercase tracking-wide">DIREKTORAT JENDERAL BADAN PERADILAN MILITER</h3>
                <h3 className="font-bold text-[11px] uppercase tracking-wide">DAN PERADILAN TATA USAHA NEGARA</h3>
                <h3 className="font-bold text-xs uppercase tracking-wide">PENGADILAN MILITER UTAMA</h3>
                <h2 className="font-black text-sm uppercase tracking-wider mt-0.5 text-slate-900">PENGADILAN MILITER TINGGI V MAKASSAR</h2>
                <p className="text-[9px] font-sans font-medium text-slate-700">Jalan Metro Tanjung Bunga Kompleks Mall Phinisi Point Makassar Sulawesi Selatan 90121</p>
                <p className="text-[9px] font-sans text-slate-700">Email : dilmiti5makassar@gmail.com</p>
              </div>
            </div>

            {/* Sub Header & Lampiran Text */}
            <div className="flex justify-between items-start text-[9px] font-sans mb-3 pt-1">
              <div></div>
              <div className="text-right leading-tight max-w-md">
                <p className="font-bold">ANAK LAMPIRAN 1.b : PERATURAN BADAN KEPEGAWAIAN NEGARA R.I.</p>
                <p>NOMOR 24 TAHUN 2017 TENTANG TATA CARA</p>
                <p>PEMBERIAN CUTI PEGAWAI NEGERI SIPIL</p>
                <p className="mt-2 font-bold text-slate-900">Makassar, {activePermohonan.tanggalPengajuan}</p>
                <div className="text-left mt-2 pl-12 font-bold">
                  <p>Kepada Yth. :</p>
                  <p>{activePermohonan.keputusanKadilmilti?.isPlh ? 'Plt. / Plh. KEPALA PENGADILAN MILITER TINGGI V MAKASSAR' : 'KEPALA PENGADILAN MILITER TINGGI V MAKASSAR'}</p>
                  <p>Di –</p>
                  <p className="tracking-widest font-black ml-4">M A K A S S A R</p>
                </div>
              </div>
            </div>

            {/* Title */}
            <div className="text-center my-4 font-sans">
              <h1 className="font-bold text-xs tracking-wide uppercase border-b border-slate-900 inline-block pb-0.5">
                FORMULIR PERMINTAAN DAN PEMBERIAN CUTI
              </h1>
              <p className="text-[10px] font-bold font-mono mt-0.5">
                NOMOR : {activePermohonan.nomorSurat} /KPMT.W5-Mil/KP5.3/VII/2026
              </p>
            </div>

            {/* SECTION I. DATA PEGAWAI */}
            <div className="mb-3 font-sans text-[10px]">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[10px]">
                I. DATA PEGAWAI
              </div>
              <table className="w-full border-collapse border border-slate-900 text-[10px]">
                <tbody>
                  <tr className="border-b border-slate-900">
                    <td className="w-24 p-1.5 font-semibold bg-slate-50 border-r border-slate-900">Nama</td>
                    <td className="p-1.5 font-bold border-r border-slate-900">{activePermohonan.namaPegawai}</td>
                    <td className="w-20 p-1.5 font-semibold bg-slate-50 border-r border-slate-900">NIP / NRP</td>
                    <td className="p-1.5 font-mono font-bold">{activePermohonan.nipNrp}</td>
                  </tr>
                  <tr className="border-b border-slate-900">
                    <td className="p-1.5 font-semibold bg-slate-50 border-r border-slate-900">Jabatan</td>
                    <td colSpan={3} className="p-1.5">{activePermohonan.jabatan}</td>
                  </tr>
                  <tr>
                    <td className="p-1.5 font-semibold bg-slate-50 border-r border-slate-900">Unit Kerja</td>
                    <td colSpan={3} className="p-1.5 font-bold uppercase">{activePermohonan.unitBagian || 'PENGADILAN MILITER TINGGI V MAKASSAR'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* SECTION II. JENIS CUTI YANG DIAMBIL */}
            <div className="mb-3 font-sans text-[10px]">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[10px]">
                II. JENIS CUTI YANG DIAMBIL**
              </div>
              <table className="w-full border-collapse border border-slate-900 text-[10px]">
                <tbody>
                  <tr className="border-b border-slate-900">
                    <td className="p-1.5 w-1/2 border-r border-slate-900">
                      1. Cuti Tahunan <span className="ml-4 font-bold">{isCutiTahunan ? '✓' : '-'}</span>
                    </td>
                    <td className="p-1.5 w-1/2">
                      2. Cuti Besar <span className="ml-4 font-bold">{isCutiBesar ? '✓' : '-'}</span>
                    </td>
                  </tr>
                  <tr className="border-b border-slate-900">
                    <td className="p-1.5 border-r border-slate-900">
                      3. Cuti Sakit <span className="ml-4 font-bold">{isCutiSakit ? '✓' : '-'}</span>
                    </td>
                    <td className="p-1.5">
                      4. Cuti Melahirkan <span className="ml-4 font-bold">{isCutiMelahirkan ? '✓' : '-'}</span>
                    </td>
                  </tr>
                  <tr>
                    <td className="p-1.5 border-r border-slate-900">
                      5. Cuti Karena Alasan Penting <span className="ml-4 font-bold">{isCutiPenting ? '✓' : '-'}</span>
                    </td>
                    <td className="p-1.5">
                      6. Cuti di Luar Tanggungan Negara <span className="ml-4 font-bold">{isCutiOutside ? '✓' : '-'}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* SECTION III. ALASAN CUTI */}
            <div className="mb-3 font-sans text-[10px]">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[10px]">
                III. ALASAN CUTI
              </div>
              <div className="border border-slate-900 p-2 text-[10px] min-h-[32px]">
                {activePermohonan.alasanCuti}
              </div>
            </div>

            {/* SECTION IV. LAMANYA CUTI */}
            <div className="mb-3 font-sans text-[10px]">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[10px]">
                IV. LAMANYA CUTI
              </div>
              <table className="w-full border-collapse border border-slate-900 text-[10px]">
                <tbody>
                  <tr>
                    <td className="w-24 p-1.5 font-semibold bg-slate-50 border-r border-slate-900">Selama</td>
                    <td className="p-1.5 font-bold border-r border-slate-900 w-48">{numberToWords(activePermohonan.jumlahHari)} hari</td>
                    <td className="w-28 p-1.5 font-semibold bg-slate-50 border-r border-slate-900">Mulai tanggal</td>
                    <td className="p-1.5 font-bold">{activePermohonan.tanggalMulai} s/d {activePermohonan.tanggalSelesai}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* SECTION V. CATATAN CUTI */}
            <div className="mb-3 font-sans text-[10px]">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[10px]">
                V. CATATAN CUTI***
              </div>
              <table className="w-full border-collapse border border-slate-900 text-[10px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-900 text-center font-bold">
                    <th className="p-1 border-r border-slate-900 w-1/2" colSpan={3}>1. CUTI TAHUNAN</th>
                    <th className="p-1 border-r border-slate-900">2. CUTI BESAR</th>
                    <th className="p-1 border-r border-slate-900">3. CUTI SAKIT</th>
                  </tr>
                  <tr className="border-b border-slate-900 text-center text-[9px] font-semibold">
                    <th className="p-1 border-r border-slate-900 w-16">Tahun</th>
                    <th className="p-1 border-r border-slate-900 w-16">Sisa</th>
                    <th className="p-1 border-r border-slate-900">Keterangan</th>
                    <th className="p-1 border-r border-slate-900" rowSpan={4}>-</th>
                    <th className="p-1 border-r border-slate-900" rowSpan={4}>-</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-900">
                    <td className="p-1 border-r border-slate-900 text-center">N-2</td>
                    <td className="p-1 border-r border-slate-900 text-center">-</td>
                    <td className="p-1 border-r border-slate-900"></td>
                  </tr>
                  <tr className="border-b border-slate-900">
                    <td className="p-1 border-r border-slate-900 text-center">N-1 Th. 2025</td>
                    <td className="p-1 border-r border-slate-900 text-center">-</td>
                    <td className="p-1 border-r border-slate-900"></td>
                  </tr>
                  <tr className="border-b border-slate-900 font-bold">
                    <td className="p-1 border-r border-slate-900 text-center">N Th. 2026</td>
                    <td className="p-1 border-r border-slate-900 text-center">9 (sembilan) hari</td>
                    <td className="p-1 border-r border-slate-900">Hak Cuti Berjalan</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* SECTION VI. ALAMAT SELAMA MENJALANKAN CUTI */}
            <div className="mb-3 font-sans text-[10px]">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[10px] flex justify-between">
                <span>VI. ALAMAT SELAMA MENJALANKAN CUTI</span>
                <span>TELP. {activePermohonan.noHpSelamaCuti || '................'}</span>
              </div>
              <div className="border border-slate-900 grid grid-cols-2 text-[10px]">
                <div className="p-2 border-r border-slate-900 min-h-[70px]">
                  <p className="font-semibold">{activePermohonan.alamatSelamaCuti}</p>
                </div>
                <div className="p-2 text-center flex flex-col justify-between min-h-[70px]">
                  <p>Hormat Saya,</p>
                  <p className="text-[9px] text-slate-600 font-medium">{activePermohonan.jabatan}</p>
                  <div className="mt-4">
                    <p className="font-bold underline">{activePermohonan.namaPegawai}</p>
                    <p className="font-mono text-[9px]">NIP/NRP {activePermohonan.nipNrp}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION VII. PERTIMBANGAN ATASAN LANGSUNG */}
            <div className="mb-3 font-sans text-[10px]">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[10px]">
                VII. PERTIMBANGAN ATASAN LANGSUNG**
              </div>
              <div className="border border-slate-900 p-2">
                {/* 4-Column Decision Grid */}
                <div className="grid grid-cols-4 gap-1.5 text-center border-b border-slate-300 pb-2 mb-2 font-bold text-[8.5px]">
                  <div className="border border-slate-400 py-1 bg-slate-50 flex items-center justify-center gap-1.5">
                    <span>DISETUJUI</span>
                    <span className="inline-block w-3.5 h-3.5 border border-slate-600 rounded-sm bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[10px]">
                      {(activePermohonan.atasanLangsungApproval?.disetujui || activePermohonan.atasanLangsungApproval?.keputusan === 'SETUJU' || activePermohonan.status !== 'MENUNGGU_ATASAN') ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-1 bg-slate-50 flex items-center justify-center gap-1.5">
                    <span>PERUBAHAN</span>
                    <span className="inline-block w-3.5 h-3.5 border border-slate-600 rounded-sm bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[10px]">
                      {activePermohonan.atasanLangsungApproval?.keputusan === 'SETUJU_PERUBAHAN' ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-1 bg-slate-50 flex items-center justify-center gap-1.5">
                    <span>DITANGGUHKAN</span>
                    <span className="inline-block w-3.5 h-3.5 border border-slate-600 rounded-sm bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[10px]">
                      {activePermohonan.atasanLangsungApproval?.keputusan === 'TANGGUHKAN' ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-1 bg-slate-50 flex items-center justify-center gap-1.5">
                    <span>TIDAK DISETUJUI</span>
                    <span className="inline-block w-3.5 h-3.5 border border-slate-600 rounded-sm bg-white text-rose-700 font-black leading-none flex items-center justify-center text-[10px]">
                      {activePermohonan.atasanLangsungApproval?.keputusan === 'TOLAK' ? '✓' : ''}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-12 gap-2 text-[8.5px] items-center">
                  {/* Catatan Atasan Langsung */}
                  <div className="col-span-6 border border-slate-300 bg-slate-50/80 p-2 rounded min-h-[64px]">
                    <p className="font-bold text-slate-900 underline mb-1">Catatan Atasan Langsung :</p>
                    <p className="italic text-slate-800 font-medium leading-relaxed">
                      "{activePermohonan.atasanLangsungApproval?.catatan || 'Disetujui sesuai dengan ketentuan dinas yang berlaku.'}"
                    </p>
                  </div>

                  {/* Tanda Tangan Elektronik Atasan Langsung */}
                  <div className="col-span-6 text-right flex flex-col items-end justify-between">
                    <p className="font-bold text-slate-900 text-[9.5px]">
                      {atasanLangsungTitle}
                    </p>
                    
                    <div className="my-1.5 inline-flex items-center gap-2 px-2.5 py-1 border-2 border-emerald-700 bg-emerald-50/90 rounded-lg text-left shadow-xs">
                      <div className="w-8 h-8 border border-emerald-700 rounded bg-white flex items-center justify-center shrink-0 p-0.5">
                        <div className="text-[6.5px] font-mono text-emerald-900 text-center leading-none font-bold">
                          <div>BSrE</div>
                          <div className="text-[8px] my-0.5">QR</div>
                          <div>TTE</div>
                        </div>
                      </div>
                      <div>
                        <div className="text-[7.5px] font-black text-emerald-900 uppercase tracking-wider">
                          Tanda Tangan Elektronik
                        </div>
                        <div className="text-[6.5px] text-emerald-800 font-mono">
                          ID: TTE-AL-{activePermohonan.id}
                        </div>
                        <div className="text-[6.5px] text-emerald-700 font-semibold">
                          {activePermohonan.atasanLangsungApproval?.tanggalAction || activePermohonan.tanggalPengajuan}
                        </div>
                      </div>
                    </div>

                    <div className="w-full text-right">
                      <p className="font-bold underline text-slate-900 text-[9.5px]">
                        {atasanLangsungNama}
                      </p>
                      <p className="font-mono text-[8.5px] text-slate-700 font-bold">
                        NIP / NRP {atasanLangsungNipNrp}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION VIII. KEPUTUSAN PEJABAT YANG BERWENANG */}
            <div className="mb-2 font-sans text-[10px]">
              <div className="bg-slate-200 border border-slate-900 px-2 py-0.5 font-bold uppercase text-[10px]">
                VIII. KEPUTUSAN PEJABAT YANG BERWENANG MEMBERIKAN CUTI**
              </div>
              <div className="border border-slate-900 p-2">
                {/* 4-Column Decision Grid */}
                <div className="grid grid-cols-4 gap-1.5 text-center border-b border-slate-300 pb-2 mb-2 font-bold text-[8.5px]">
                  <div className="border border-slate-400 py-1 bg-slate-50 flex items-center justify-center gap-1.5">
                    <span>DISETUJUI</span>
                    <span className="inline-block w-3.5 h-3.5 border border-slate-600 rounded-sm bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[10px]">
                      {(activePermohonan.kadilmiltiApproval?.disetujui || activePermohonan.kadilmiltiApproval?.keputusan === 'SETUJU' || activePermohonan.status === 'DISETUJUI') ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-1 bg-slate-50 flex items-center justify-center gap-1.5">
                    <span>PERUBAHAN</span>
                    <span className="inline-block w-3.5 h-3.5 border border-slate-600 rounded-sm bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[10px]">
                      {activePermohonan.kadilmiltiApproval?.keputusan === 'SETUJU_PERUBAHAN' ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-1 bg-slate-50 flex items-center justify-center gap-1.5">
                    <span>DITANGGUHKAN</span>
                    <span className="inline-block w-3.5 h-3.5 border border-slate-600 rounded-sm bg-white text-emerald-800 font-black leading-none flex items-center justify-center text-[10px]">
                      {activePermohonan.kadilmiltiApproval?.keputusan === 'TANGGUHKAN' ? '✓' : ''}
                    </span>
                  </div>
                  <div className="border border-slate-400 py-1 bg-slate-50 flex items-center justify-center gap-1.5">
                    <span>TIDAK DISETUJUI</span>
                    <span className="inline-block w-3.5 h-3.5 border border-slate-600 rounded-sm bg-white text-rose-700 font-black leading-none flex items-center justify-center text-[10px]">
                      {activePermohonan.kadilmiltiApproval?.keputusan === 'TOLAK' ? '✓' : ''}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-12 text-[8px] leading-tight gap-2">
                  <div className="col-span-6 space-y-1">
                    {/* Catatan Pejabat Yang Berwenang (Kadilmilti) */}
                    <div className="border border-slate-300 bg-slate-50/80 p-2 rounded mb-2">
                      <p className="font-bold text-slate-900 underline mb-0.5">Catatan Kadilmilti :</p>
                      <p className="italic text-slate-800 font-medium">
                        "{activePermohonan.kadilmiltiApproval?.catatan || 'Disetujui untuk dilaksanakan sebagaimana mestinya.'}"
                      </p>
                    </div>

                    <div className="italic text-slate-700 text-[7.5px] space-y-0.5">
                      <p className="font-bold not-italic">Catatan Tambahan :</p>
                      <p>* Coret yang tidak perlu</p>
                      <p>** Pilih salah satu dengan memberi tanda centang (√)</p>
                      <p>*** diisi oleh pejabat kepegawaian sebelum PNS mengajukan cuti</p>
                    </div>

                    <div className="not-italic font-bold text-slate-900 mt-1.5 text-[8px]">
                      <p>Tembusan disampaikan Kepada Yth. :</p>
                      <p>1. Dirjen Badilmiltun MA RI</p>
                      <p>2. Kadilmiltama</p>
                      <p>3. Ybs</p>
                    </div>
                  </div>

                  {/* Tanda Tangan Elektronik Kadilmilti */}
                  <div className="col-span-6 text-right flex flex-col items-end justify-between pl-2">
                    <p className="font-bold text-[9.5px] text-slate-900">
                      {kadilmiltiTitle}
                    </p>
                    
                    <div className="my-1.5 inline-flex items-center gap-2.5 px-3 py-1.5 border-2 border-indigo-900 bg-indigo-50/90 rounded-xl text-left shadow-xs">
                      <div className="w-9 h-9 border-2 border-indigo-900 rounded bg-white flex items-center justify-center shrink-0">
                        <div className="text-[6.5px] font-mono text-indigo-950 text-center leading-none font-extrabold">
                          <div>BSrE</div>
                          <div className="text-[9px] my-0.5">TTE</div>
                          <div>BSSN</div>
                        </div>
                      </div>
                      <div>
                        <div className="text-[8px] font-black text-indigo-950 uppercase tracking-wider">
                          DITANDATANGANI SECARA ELEKTRONIK
                        </div>
                        <div className="text-[7px] text-indigo-900 font-mono font-bold">
                          DILMILTI V MAKASSAR - MA RI
                        </div>
                        <div className="text-[6.5px] text-indigo-800 font-mono">
                          ID: TTE-KADILMILTI-{activePermohonan.id}
                        </div>
                        <div className="text-[6.5px] text-indigo-700 font-semibold">
                          Tanggal: {activePermohonan.kadilmiltiApproval?.tanggalAction || activePermohonan.tanggalPengajuan}
                        </div>
                      </div>
                    </div>

                    <div className="w-full text-right">
                      <p className="font-bold underline text-[10px] text-slate-900">
                        {kadilmiltiNama}
                      </p>
                      <p className="font-mono text-[9px] font-bold text-slate-800">
                        {kadilmiltiPangkatNrp}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* ========================================================================= */}
        {/* PAGE 2: SURAT CUTI TAHUNAN RESMI (LEMBAR SURAT IZIN CUTI)                 */}
        {/* ========================================================================= */}
        {(activeDocView === 'ALL' || activeDocView === 'SURAT_RESMI') && (
          <div className="bg-white p-8 md:p-12 rounded-2xl border border-slate-300 shadow-xl max-w-4xl mx-auto print:p-0 print:border-none print:shadow-none print:m-0 print:max-w-none">
            
            {/* Kop Surat Resmi Dilmilti V Makassar */}
            <div className="flex items-center gap-4 border-b-4 border-double border-slate-900 pb-3 mb-6">
              <div className="w-20 h-20 flex-shrink-0 flex items-center justify-center border-2 border-slate-900 rounded-full p-1 bg-slate-50 text-center font-bold text-[9px] text-slate-900">
                PENGADILAN MILITER V
              </div>
              <div className="text-center flex-grow">
                <h3 className="font-bold text-xs uppercase tracking-wider">MAHKAMAH AGUNG REPUBLIK INDONESIA</h3>
                <h3 className="font-bold text-[11px] uppercase tracking-wide">DIREKTORAT JENDERAL BADAN PERADILAN MILITER</h3>
                <h3 className="font-bold text-[11px] uppercase tracking-wide">DAN PERADILAN TATA USAHA NEGARA</h3>
                <h3 className="font-bold text-xs uppercase tracking-wide">PENGADILAN MILITER UTAMA</h3>
                <h2 className="font-black text-sm uppercase tracking-wider mt-0.5 text-slate-900">PENGADILAN MILITER TINGGI V MAKASSAR</h2>
                <p className="text-[9px] font-sans font-medium text-slate-700">Jalan Metro Tanjung Bunga Kompleks Mall Phinisi Point Makassar Sulawesi Selatan 90121</p>
                <p className="text-[9px] font-sans text-slate-700">Email : dilmiti5makassar@gmail.com</p>
              </div>
            </div>

            {/* Title Surat */}
            <div className="text-center my-6 font-sans">
              <h1 className="font-bold text-sm tracking-wide uppercase border-b-2 border-slate-900 inline-block pb-0.5">
                SURAT CUTI TAHUNAN
              </h1>
              <p className="text-xs font-bold font-mono mt-1">
                Nomor : {activePermohonan.nomorSurat} /KPMT.W5-Mil/KP5.3/VII/2026
              </p>
            </div>

            {/* Body Text */}
            <div className="space-y-4 font-sans text-xs leading-relaxed">
              <p>1. Diberikan cuti tahunan untuk tahun 2026 kepada :</p>

              <table className="w-full text-xs ml-6 space-y-1">
                <tbody>
                  <tr>
                    <td className="w-44 py-1 font-semibold">N a m a</td>
                    <td className="w-4">:</td>
                    <td className="font-bold text-slate-900">{activePermohonan.namaPegawai}</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-semibold">Pangkat/NRP/NIP</td>
                    <td>:</td>
                    <td className="font-mono">{activePermohonan.pangkatGolongan} / {activePermohonan.nipNrp}</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-semibold">Jabatan</td>
                    <td>:</td>
                    <td>{activePermohonan.jabatan}</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-semibold">Satuan Organisasi</td>
                    <td>:</td>
                    <td className="font-bold">{activePermohonan.unitBagian || 'Pengadilan Militer Tinggi V Makassar'}</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-semibold">Diberi cuti oleh</td>
                    <td>:</td>
                    <td>{kadilmiltiTitle}</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-semibold">Tujuan</td>
                    <td>:</td>
                    <td>{activePermohonan.alamatSelamaCuti}</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-semibold">Keperluan</td>
                    <td>:</td>
                    <td className="italic">"{activePermohonan.alasanCuti}"</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-semibold">Sisa Cuti tahun 2025</td>
                    <td>:</td>
                    <td>-</td>
                  </tr>
                  <tr>
                    <td className="py-1 font-semibold">Sisa Cuti Tahun 2026</td>
                    <td>:</td>
                    <td className="font-bold">9 (sembilan) hari kerja</td>
                  </tr>
                </tbody>
              </table>

              <p className="mt-4 leading-relaxed">
                Selama <strong>{numberToWords(activePermohonan.jumlahHari)} hari kerja</strong> pada tanggal <strong>{activePermohonan.tanggalMulai}</strong> s/d <strong>{activePermohonan.tanggalSelesai}</strong>, dengan ketentuan sebagai berikut:
              </p>

              <div className="ml-6 space-y-2 text-xs">
                <p>
                  a. Sebelum menjalani cuti tahunan wajib menyerahkan pekerjaan kepada atasan langsungnya atau pejabat lain yang ditunjuk (Plh: <strong>{activePermohonan.plhNama || '—'}</strong>).
                </p>
                <p>
                  b. Setelah selesai menjalankan cuti tahunan wajib melaporkan diri kepada atasan langsungnya dan bekerja kembali sebagaimana biasa.
                </p>
              </div>

              <p className="pt-2">
                2. Demikian surat ijin cuti tahunan ini dibuat untuk dapat digunakan sebagaimana mestinya.
              </p>
            </div>

            {/* Signature & Tembusan */}
            <div className="mt-12 grid grid-cols-2 text-xs font-sans">
              <div className="space-y-1 font-semibold">
                <p className="font-bold text-slate-900">Tembusan :</p>
                <p>1. Dirjen Badilmiltun MA RI</p>
                <p>2. Kadilmiltama</p>
              </div>

              <div className="text-left pl-12 space-y-1">
                <p>Dikeluarkan di Makassar</p>
                <p>Pada tanggal {activePermohonan.tanggalPengajuan}</p>
                <p className="font-bold">
                  {kadilmiltiTitle}
                </p>

                {/* Tanda Tangan Elektronik Resmi Kadilmilti - BSrE */}
                <div className="my-3 inline-flex items-center gap-3 px-3.5 py-2 border-2 border-indigo-900 bg-indigo-50/90 rounded-xl text-left shadow-sm">
                  <div className="w-12 h-12 border-2 border-indigo-900 rounded-lg bg-white flex items-center justify-center shrink-0">
                    <div className="text-[7.5px] font-mono text-indigo-950 text-center leading-tight font-black">
                      <div>BSrE</div>
                      <div className="text-[10px] my-0.5">TTE</div>
                      <div>BSSN</div>
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-black text-indigo-950 uppercase tracking-wider">
                      DITANDATANGANI SECARA ELEKTRONIK
                    </div>
                    <div className="text-[8px] text-indigo-900 font-mono font-bold">
                      DILMILTI V MAKASSAR - MA RI
                    </div>
                    <div className="text-[7.5px] text-indigo-800 font-mono">
                      ID Dokumen: TTE-W5.Mil-{activePermohonan.nomorSurat || activePermohonan.id}
                    </div>
                    <div className="text-[7.5px] text-indigo-700 font-semibold">
                      Timestamp: {activePermohonan.kadilmiltiApproval?.tanggalAction || activePermohonan.tanggalPengajuan}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="font-bold underline text-sm">
                    {kadilmiltiNama}
                  </p>
                  <p className="font-mono text-xs font-bold text-slate-800">
                    {kadilmiltiPangkatNrp}
                  </p>
                </div>
              </div>
            </div>

          </div>
        )}

      </div>

    </div>
  );
};
