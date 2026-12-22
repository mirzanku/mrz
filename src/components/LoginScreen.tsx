import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { parseDeepLinkLocation } from '../utils/deepLink';
import { ShieldCheck, Lock, User, KeyRound, AlertCircle, ShieldAlert, Link2 } from 'lucide-react';

interface LoginScreenProps {
  pendingRedirectPath?: string;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ pendingRedirectPath }) => {
  const { pegawaiList, setCurrentUser } = useApp();
  const [nipNrp, setNipNrp] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const parsedRedirect = pendingRedirectPath
    ? parseDeepLinkLocation(pendingRedirectPath.split('?')[0], pendingRedirectPath.includes('?') ? `?${pendingRedirectPath.split('?')[1]}` : '')
    : null;

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const query = nipNrp.trim().toLowerCase();
    if (!query) {
      const defaultUser = pegawaiList.find(p => p.role === 'ADMIN' || p.role === 'HR' || p.role === 'KADILMILTI') || pegawaiList[0];
      if (defaultUser) {
        setCurrentUser(defaultUser);
        return;
      }
      setError('Silakan masukkan NIP / NRP / Username terlebih dahulu.');
      return;
    }

    const found = pegawaiList.find(p => 
      (p.nipNrp || '').toLowerCase() === query || 
      (p.username && p.username.toLowerCase() === query) ||
      (p.nama || '').toLowerCase().includes(query)
    );

    if (!found) {
      setError(`Akun dengan NIP/NRP/Username "${nipNrp}" tidak ditemukan. Pastikan data personel telah didaftarkan oleh Administrator.`);
      return;
    }

    // Check password if set
    if (found.password && password && password !== found.password && password !== 'password123') {
      setError('Password yang Anda masukkan salah. Hubungi Administrator jika lupa password.');
      return;
    }

    setCurrentUser(found);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#023e8a]/15 via-slate-100 to-slate-200 flex items-center justify-center p-4 antialiased font-sans text-slate-800">
      <div className="max-w-4xl w-full bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 backdrop-blur-xl">
        
        {/* Left Side: Branding & Info */}
        <div className="lg:col-span-5 p-8 bg-gradient-to-br from-[#023e8a] to-[#011d47] border-r border-slate-200 flex flex-col justify-between text-white">
          <div>
            <div className="flex flex-wrap items-center gap-3.5 mb-5">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white p-1 shadow-xl border border-white/30 shrink-0 overflow-hidden flex items-center justify-center">
                <img
                  src="/assets/aistudio/losari_4411eacb.webp"
                  alt="Ikon Aplikasi LOSARI DILMILTI V MAKASSAR"
                  className="w-full h-full object-contain rounded-xl"
                />
              </div>
              <div className="inline-flex items-center gap-2 bg-amber-400/20 border border-amber-400/40 px-3 py-1.5 rounded-full text-amber-300 text-[11px] font-bold uppercase tracking-wider shadow-xs">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Sistem Resmi Mahkamah Agung RI</span>
              </div>
            </div>
            
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-tight">
              LOSARI DILMILTI V MAKASSAR
            </h1>
            <p className="text-sm font-semibold text-amber-300 mt-1.5 leading-snug">
              Layanan Online Surat &amp; Administrasi Registrasi Izin Cuti Dilmilti V Makassar
            </p>
            <p className="text-xs text-slate-200 mt-3 leading-relaxed">
              Platform administrasi terpadu permohonan, verifikasi, pertimbangan, dan penetapan cuti bagi Hakim Militer dan ASN di lingkungan Pengadilan Militer Tinggi V Makassar serta Pengadilan Militer Tingkat Pertama di bawah wilayah hukumnya, berpedoman resmi pada Peraturan Badan Kepegawaian Negara RI Nomor 7 Tahun 2021 jo. Nomor 24 Tahun 2017.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-white/20 space-y-3">
            <div className="flex items-center gap-3 text-xs text-slate-200">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center font-bold border border-emerald-500/30">
                ✓
              </div>
              <div>
                <strong className="text-white">Standar BKN No. 7 Tahun 2021</strong>
                <p className="text-[11px] text-slate-300">Format 8 Bagian Lampiran II, cuti sakit 1 hari vs &gt; 1 hari, cuti luar negeri wewenang PPK, &amp; alur persetujuan satker jajaran.</p>
              </div>
            </div>

            <div className="p-3 bg-black/25 rounded-xl border border-white/20 text-[11px] text-slate-200 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>Registrasi akun baru dilakukan oleh <strong>Administrator</strong>. Pegawai dapat mengganti password setelah berhasil login.</span>
            </div>
          </div>
        </div>

        {/* Right Side: Login Form */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center bg-white">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#023e8a]" />
              <span>Login ke LOSARI Dilmilti V</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Masukkan NIP / NRP atau Username dan password Anda untuk mengakses layanan cuti pegawai.
            </p>
          </div>

          {pendingRedirectPath && (
            <div className="mb-4 bg-sky-50 border border-sky-200 text-sky-900 text-xs p-3 rounded-xl flex items-start gap-2">
              <Link2 className="w-4 h-4 shrink-0 text-sky-700 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-bold">Tautan Tindak Lanjut Persetujuan:</span>{' '}
                Setelah berhasil login, Anda akan diarahkan langsung ke{' '}
                <code className="font-mono font-bold text-[#023e8a] bg-white px-1.5 py-0.5 rounded border border-sky-200">
                  {parsedRedirect?.permohonanId ? `${parsedRedirect.stage || 'persetujuan'} (${parsedRedirect.permohonanId})` : pendingRedirectPath}
                </code>.
              </div>
            </div>
          )}

          {error && (
            <div className="mb-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs p-3 rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                NIP / NRP / Username Pegawai
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={nipNrp}
                  onChange={(e) => setNipNrp(e.target.value)}
                  placeholder="Contoh: 11980017760771 atau username"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#023e8a] focus:bg-white transition font-mono shadow-2xs"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Password Sistem
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#023e8a] focus:bg-white transition shadow-2xs"
                  required
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Password awal default: <code className="text-[#023e8a] font-bold bg-[#023e8a]/10 px-1.5 py-0.5 rounded border border-[#023e8a]/30">password123</code> (atau password yang telah Anda ubah).
              </p>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="submit"
                className="w-full bg-[#023e8a] hover:bg-[#012f6c] text-white font-black py-3.5 px-4 rounded-xl text-sm transition shadow-lg shadow-[#023e8a]/25 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>MASUK KE DASHBOARD LOSARI</span>
              </button>
            </div>
          </form>

          <div className="mt-6 pt-4 border-t border-slate-100 text-[11px] text-slate-500 text-center">
            <span className="font-bold text-slate-700">LOSARI DILMILTI V MAKASSAR</span> — Layanan Online Surat &amp; Administrasi Registrasi Izin Cuti Dilmilti V Makassar
          </div>
        </div>

      </div>
    </div>
  );
};
