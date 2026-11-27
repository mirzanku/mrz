export type Role = 'ADMIN' | 'HR' | 'KADILMILTI' | 'ATASAN_LANGSUNG' | 'PEGAWAI' | 'KADILMIL' | 'HR_DILMIL' | 'KADILMILTOR' | 'HR_DILMILTOR';

export type KategoriPegawai = 'TNI' | 'PNS' | 'PPNPN';

export type StatusPengajuan = 
  | 'DRAFT'
  | 'MENUNGGU_VERIFIKASI_HR'
  | 'MENUNGGU_ATASAN_LANGSUNG'
  | 'MENUNGGU_KADILMILTI'
  | 'DISETUJUI'
  | 'DISETUJUI_DENGAN_PERUBAHAN'
  | 'DITANGGUHKAN'
  | 'DITOLAK'
  | 'DIBATALKAN';

export type JenisCuti = 
  | 'CUTI_TAHUNAN'
  | 'CUTI_BESAR'
  | 'CUTI_SAKIT'
  | 'CUTI_MELAHIRKAN'
  | 'CUTI_ALASAN_PENTING'
  | 'CUTI_DILUAR_TANGGUNGAN_NEGARA';

export interface KuotaCuti {
  tahunIni: number;       // N (biasanya 12 hari)
  tahunLalu: number;      // N-1 (maksimal 6 hari carry over)
  tahunSebelumnya: number;// N-2
  terpakai: number;
}

export interface Pegawai {
  id: string;
  nipNrp: string;
  username?: string;
  password?: string;
  nama: string;
  kategori: KategoriPegawai;
  pangkatGolongan: string; // e.g. "Kolonel Chk", "Mayor Chk", "Pembina (IV/a)", "Penata (III/c)"
  jabatan: string;        // e.g. "Kadilmilti", "Wakadilmilti", "Hakim Militer Tinggi", "Sekretaris", "Kasubbag Kepegawaian", "Staf Kesekretariatan"
  unitBagian: string;     // e.g. "Pimpinan", "Pokkimmilti", "Kepaniteraan", "Subbag Kepegawaian & Ortala", "Subbag Umum & Keuangan"
  email: string;
  noHp: string;
  atasanLangsungId: string | null; // Refers to another Pegawai ID
  role: Role;
  kuotaCuti: KuotaCuti;
  fotoUrl?: string;
  ttdDigitalUrl?: string; // Base64 or image URL untuk Tanda Tangan Elektronik / QR TTE
  stempelDigitalUrl?: string; // Base64 or image URL untuk Stempel Personel (jika ada)
}

export interface PlhDelegation {
  id: string;
  jabatanTarget: 'KADILMILTI' | 'WAKADILMILTI' | 'ATASAN_LANGSUNG';
  pejabatDefinitifId: string;
  pejabatDefinitifNama: string;
  pejabatDefinitifJabatan: string;
  plhPegawaiId: string;
  plhNama: string;
  plhNipNrp: string;
  plhJabatan: string;
  alasanPenunjukan: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  aktif: boolean;
}

export interface TanggapanApproval {
  olehPegawaiId: string;
  namaPegawai: string;
  jabatan: string;
  isPlh?: boolean;
  plhJabatanText?: string;
  level: 'HR' | 'ATASAN_LANGSUNG' | 'KADILMILTI';
  keputusan: 'SETUJU' | 'SETUJU_PERUBAHAN' | 'TANGGUHKAN' | 'TOLAK';
  catatan: string;
  tanggalAction: string;
}

export type LokasiPelaksanaanCuti = 'DALAM_NEGERI' | 'LUAR_NEGERI';

export type KategoriCutiSakit = 
  | 'SAKIT_1_HARI' 
  | 'SAKIT_LEBIH_1_HARI' 
  | 'KEGUGURAN' 
  | 'KECELAKAAN_TUGAS';

export interface PermohonanCuti {
  id: string;
  nomorSurat: string;
  pegawaiId: string;
  namaPegawai: string;
  nipNrp: string;
  pangkatGolongan: string;
  jabatan: string;
  unitBagian: string;
  jenisCuti: JenisCuti;
  alasanCuti: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  jumlahHari: number;
  alamatSelamaCuti: string;
  noHpSelamaCuti: string;
  status: StatusPengajuan;
  tanggalPengajuan: string;
  lampiranUrl?: string;

  // Ketentuan Peraturan BKN No. 7 Tahun 2021
  lokasiCuti?: LokasiPelaksanaanCuti; // 'DALAM_NEGERI' | 'LUAR_NEGERI' (PPK Approval required)
  kategoriCutiSakit?: KategoriCutiSakit;
  suratDokterNomor?: string;
  suratDokterPenerbit?: string;
  suratDokterTanggal?: string;
  timPengujiKesehatan?: boolean; // Untuk perpanjangan 6 bulan (Angka III.C.6)
  izinSementaraLuarNegeri?: boolean; // Angka IV.4 dalam hal mendesak
  
  // Pelaksana Harian (Plh) Delegation
  plhPegawaiId?: string;
  plhNama?: string;
  plhNipNrp?: string;
  plhJabatan?: string;
  plhPersetujuan?: {
    disetujui: boolean;
    catatan: string;
    tanggalAction: string;
  };

  // History of approvals
  verifikasiHr?: TanggapanApproval;
  persetujuanAtasanLangsung?: TanggapanApproval;
  keputusanKadilmilti?: TanggapanApproval;
  alasanBatal?: string;
}

export interface NotificationItem {
  id: string;
  pegawaiId: string; // Receiver ID
  judul: string;
  pesan: string;
  tipe: 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER';
  tanggal: string;
  dibaca: boolean;
  linkId?: string; // PermohonanCuti ID
}

export interface LogAktivitas {
  id: string;
  waktu: string;
  user: string;
  aksi: string;
  detail: string;
}

export interface NumberingFormatConfig {
  prefix: string; // e.g. "KPMT.W5-Mil"
  kodeKlasifikasi: string; // e.g. "KP5.3"
  formatTemplate: string; // e.g. "{NO}/{PREFIX}/{KODE}/{BULAN_ROMAWI}/{TAHUN}"
  counterTerakhir: number; // e.g. 5
  digitCounter: number; // e.g. 3 (001, 002)
  kodeSatker: string; // e.g. "W5-Mil"
}

export interface InstansiConfig {
  namaInstansi: string; // e.g. "PENGADILAN MILITER TINGGI V MAKASSAR"
  kementerian: string;  // e.g. "MAHKAMAH AGUNG REPUBLIK INDONESIA"
  ditjen: string;       // e.g. "DIREKTORAT JENDERAL BADAN PERADILAN MILITER DAN PERADILAN TATA USAHA NEGARA"
  alamat: string;       // e.g. "Jl. Laksda Muda Adisucipto Km. 8, Daya, Makassar"
  website: string;      // e.g. "www.dilmilti5-makassar.go.id"
  email: string;        // e.g. "dilmilti5_makassar@mahkamahagung.go.id"
  noTelp: string;       // e.g. "(0411) 512345"
  kota: string;         // e.g. "Makassar"
  logoUrl?: string;     // Base64 or URL image logo instansi
  stempelUrl?: string;  // Base64 or URL image Cap Stempel Dinas Resmi Satker
  
  // Global Signature & Stamp Positioning (Page 1)
  applicantSigTop?: number;
  applicantSigScale?: number;
  atasanSigTop?: number;
  atasanSigScale?: number;
  kadilmiltiSigTop?: number;
  kadilmiltiSigScale?: number;
  stempelTop?: number;
  stempelLeft?: number;
  stempelScale?: number;

  // Global Signature & Stamp Positioning (Page 2)
  kadilmiltiSig2Top?: number;
  kadilmiltiSig2Scale?: number;
  stempel2Top?: number;
  stempel2Left?: number;
  stempel2Scale?: number;

  // Global Logo Positioning & Scale (Kop Surat Page 2)
  logoSize?: number;
  logoTop?: number;
  logoLeft?: number;

  // Global Logo Positioning & Scale (Kop Surat Page 1)
  logo1Size?: number;
  logo1Top?: number;
  logo1Left?: number;

  // Applicant Signature Gap (Page 1)
  applicantSigGap?: number;
}

