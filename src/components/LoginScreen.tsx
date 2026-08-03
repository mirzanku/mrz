import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ShieldCheck, Lock, User, KeyRound, AlertCircle, Sparkles, CheckCircle2, UserPlus, X } from 'lucide-react';

export const LoginScreen: React.FC = () => {
  const { pegawaiList, setCurrentUser, updatePegawai } = useApp();
  const [nipNrp, setNipNrp] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [selectedQuickUser, setSelectedQuickUser] = useState<string>('');

  // Register Modal / Tab State
  const [activeTab, setActiveTab] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [regPegawaiId, setRegPegawaiId] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regSuccess, setRegSuccess] = useState('');
  const [regError, setRegError] = useState('');

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!nipNrp.trim()) {
      setError('Silakan masukkan NIP / NRP / Username terlebih dahulu.');
      return;
    }

    const query = nipNrp.trim().toLowerCase();
    const found = pegawaiList.find(p => 
      p.nipNrp.toLowerCase() === query || 
      (p.username && p.username.toLowerCase() === query)
    );

    if (!found) {
      setError(`Akun dengan NIP/NRP/Username "${nipNrp}" tidak ditemukan dalam data personel.`);
      return;
    }

    // Default password check: password123 or matching nipNrp or custom
    const userPassword = found.password || 'password123';
    if (password && password !== userPassword && password !== found.nipNrp) {
      setError('Password salah! (Password default: password123)');
      return;
    }

    setCurrentUser(found);
  };

  const handleQuickSelect = (pegawai: typeof pegawaiList[0]) => {
    setNipNrp(pegawai.username || pegawai.nipNrp);
    setPassword(pegawai.password || 'password123');
    setSelectedQuickUser(pegawai.id);
    setError('');
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');
    setRegSuccess('');

    if (!regPegawaiId) {
      setRegError('Pilih nama pegawai terlebih dahulu.');
      return;
    }
    if (!regUsername.trim()) {
      setRegError('Username tidak boleh kosong.');
      return;
    }
    if (regUsername.trim().length < 3) {
      setRegError('Username minimal 3 karakter.');
      return;
    }
    // Check uniqueness of username among other employees
    const isTaken = pegawaiList.some(
      p => p.id !== regPegawaiId && p.username?.toLowerCase() === regUsername.trim().toLowerCase()
    );
    if (isTaken) {
      setRegError(`Username "${regUsername}" sudah digunakan pegawai lain.`);
      return;
    }
    if (!regPassword || regPassword.length < 4) {
      setRegError('Password minimal 4 karakter.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setRegError('Konfirmasi password tidak cocok.');
      return;
    }

    // Save
    updatePegawai(regPegawaiId, {
      username: regUsername.trim().toLowerCase(),
      password: regPassword
    });

    const targetPegawai = pegawaiList.find(p => p.id === regPegawaiId);
    setRegSuccess(`Sukses! Username & password untuk ${targetPegawai?.nama} telah diperbarui.`);
    setNipNrp(regUsername.trim().toLowerCase());
    setPassword(regPassword);
  };

  const handleSelectPegawaiForReg = (id: string) => {
    setRegPegawaiId(id);
    const target = pegawaiList.find(p => p.id === id);
    if (target) {
      setRegUsername(target.username || target.nipNrp);
      setRegPassword(target.password || 'password123');
      setRegConfirmPassword(target.password || 'password123');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex items-center justify-center p-4 antialiased font-sans">
      <div className="max-w-4xl w-full bg-slate-900/90 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 backdrop-blur-xl">
        
        {/* Left Side: Branding & Info */}
        <div className="lg:col-span-5 p-8 bg-gradient-to-br from-slate-900 to-slate-950 border-r border-slate-800/80 flex flex-col justify-between text-white">
          <div>
            <div className="inline-flex items-center gap-2.5 bg-amber-500/15 border border-amber-500/30 px-3.5 py-1.5 rounded-full text-amber-400 text-xs font-bold uppercase tracking-wider mb-6">
              <ShieldCheck className="w-4 h-4" />
              <span>Sistem Resmi Mahkamah Agung</span>
            </div>
            
            <h1 className="text-2xl sm:text-3xl font-black text-slate-100 tracking-tight leading-tight">
              E-CUTI DILMILTI
            </h1>
            <p className="text-sm font-semibold text-amber-500 mt-1">
              Pengadilan Militer Tinggi V Makassar
            </p>
            <p className="text-xs text-slate-400 mt-3 leading-relaxed">
              Platform digital pengajuan cuti berjenjang (Plh, Verifikasi HR, Pertimbangan Atasan Langsung, dan Keputusan Kadilmilti) berbasis PHP native & XAMPP ready.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800/80">
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                ✓
              </div>
              <div>
                <strong className="text-slate-200">Autentikasi Aman & Role-Based</strong>
                <p className="text-[11px] text-slate-500">Mendukung multi-hirarki dan penunjukan Plh.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Login Form & Quick Select */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center bg-slate-900">
          {/* Top Tab Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1.5 bg-slate-950 rounded-2xl border border-slate-800 mb-6">
            <button
              type="button"
              onClick={() => { setActiveTab('LOGIN'); setError(''); }}
              className={`py-2.5 px-4 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 ${
                activeTab === 'LOGIN'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Lock className="w-4 h-4" />
              <span>LOGIN MASUK</span>
            </button>
            <button
              type="button"
              onClick={() => { setActiveTab('REGISTER'); setRegError(''); setRegSuccess(''); }}
              className={`py-2.5 px-4 rounded-xl text-xs font-black transition flex items-center justify-center gap-2 ${
                activeTab === 'REGISTER'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>REGISTRASI / ATUR AKUN</span>
            </button>
          </div>

          {activeTab === 'LOGIN' ? (
            <>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <Lock className="w-5 h-5 text-amber-400" />
                  <span>Login ke Sistem E-Cuti</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Masukkan NIP / NRP dan password Anda untuk masuk.
                </p>
              </div>

              {error && (
                <div className="mb-4 bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs p-3 rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                    NIP / NRP / Username Pegawai
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                      <User className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      value={nipNrp}
                      onChange={(e) => setNipNrp(e.target.value)}
                      placeholder="Contoh: sultan atau 11980017760771"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-amber-500 transition font-mono"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                    Password Sistem
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-amber-500 transition"
                      required
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Tip: Gunakan password default <code className="text-amber-400">password123</code> atau klik akun sampel di bawah.
                  </p>
                </div>

                <div className="space-y-2 pt-2">
                  <button
                    type="submit"
                    className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-3 px-4 rounded-xl text-sm transition shadow-lg flex items-center justify-center gap-2"
                  >
                    <span>MASUK KE DASHBOARD E-CUTI</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-amber-400" />
                  <span>Registrasi & Atur Password Pegawai</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Pilih nama Anda pada daftar personel Dilmilti V Makassar lalu tentukan Username & Password Anda.
                </p>
              </div>

              {regError && (
                <div className="mb-4 bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs p-3 rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{regError}</span>
                </div>
              )}

              {regSuccess && (
                <div className="mb-4 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs p-3.5 rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>{regSuccess}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('LOGIN')}
                    className="text-xs font-bold bg-emerald-500 text-slate-950 px-2.5 py-1 rounded-lg hover:bg-emerald-400 transition"
                  >
                    Login Sekarang
                  </button>
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                    1. Pilih Nama Pegawai
                  </label>
                  <select
                    value={regPegawaiId}
                    onChange={(e) => handleSelectPegawaiForReg(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500 transition"
                    required
                  >
                    <option value="">-- Pilih Nama Pegawai Dilmilti V Makassar --</option>
                    {pegawaiList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama} ({p.jabatan}) - {p.username || p.nipNrp}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                    2. Username Baru
                  </label>
                  <input
                    type="text"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="Contoh: sultan atau bambang"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500 transition font-mono"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                      3. Password Baru
                    </label>
                    <input
                      type="password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Minimal 4 karakter"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500 transition"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                      4. Konfirmasi Password
                    </label>
                    <input
                      type="password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Ulangi password baru"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500 transition"
                      required
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-3 px-4 rounded-xl text-xs uppercase tracking-wider transition shadow-lg flex items-center justify-center gap-2"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>SIMPAN USERNAME & PASSWORD</span>
                  </button>
                </div>
              </form>
            </>
          )}

          {/* Quick Account Selector for Testing / Demo */}
          <div className="mt-8 pt-6 border-t border-slate-800">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-3">
              Atau Pilih Akun Cepat Dilmilti V Makassar (14 Personel):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {pegawaiList.map((p) => {
                const isSelected = selectedQuickUser === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      handleQuickSelect(p);
                      setActiveTab('LOGIN');
                    }}
                    className={`text-left p-2 rounded-xl border text-xs transition flex items-center justify-between ${
                      isSelected 
                        ? 'bg-amber-500/20 border-amber-500 text-white font-bold' 
                        : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <div className="truncate pr-2">
                      <div className="font-bold truncate text-[11px]">{p.nama}</div>
                      <div className="text-[9.5px] text-slate-400 truncate">{p.jabatan}</div>
                    </div>
                    {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

        </div>

      </div>

      {/* REGISTRATION MODAL ON LOGIN SCREEN */}
      {showRegisterModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 max-w-lg w-full rounded-3xl p-6 sm:p-8 text-white shadow-2xl relative">
            <button
              onClick={() => setShowRegisterModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white transition"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-bold">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold">Registrasi / Ubah Username & Password</h3>
                <p className="text-xs text-slate-400">Atur kredensial login pegawai untuk keamanan akun Anda.</p>
              </div>
            </div>

            {regError && (
              <div className="mb-4 bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs p-3 rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{regError}</span>
              </div>
            )}

            {regSuccess && (
              <div className="mb-4 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs p-3 rounded-xl flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{regSuccess}</span>
              </div>
            )}

            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Pilih Pegawai
                </label>
                <select
                  value={regPegawaiId}
                  onChange={(e) => handleSelectPegawaiForReg(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                  required
                >
                  <option value="">-- Pilih Nama Pegawai --</option>
                  {pegawaiList.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.nama} ({p.nipNrp})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Username Baru
                </label>
                <input
                  type="text"
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="Contoh: hendra.wijaya"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                    Password Baru
                  </label>
                  <input
                    type="password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                    Konfirmasi Password
                  </label>
                  <input
                    type="password"
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black shadow-lg transition"
                >
                  Simpan & Gunakan Login
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
