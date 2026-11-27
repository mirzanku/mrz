import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { UserPlus, ShieldCheck, Search, KeyRound, CheckCircle2, AlertCircle, Eye, EyeOff, UserCheck, Lock } from 'lucide-react';

export const RegistrasiAkun: React.FC = () => {
  const { pegawaiList, updatePegawai, currentUser } = useApp();

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-800">Akses Dibatasi</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Menu Registrasi Akun / Password hanya dapat diakses oleh user dengan role <strong>Administrator</strong>.
        </p>
      </div>
    );
  }

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPegawaiId, setSelectedPegawaiId] = useState<string>(currentUser.id);
  const [username, setUsername] = useState<string>(currentUser.username || currentUser.nipNrp);
  const [password, setPassword] = useState<string>(currentUser.password || 'password123');
  const [confirmPassword, setConfirmPassword] = useState<string>(currentUser.password || 'password123');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showTablePasswords, setShowTablePasswords] = useState<boolean>(false);
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const handleSelectPegawai = (id: string) => {
    setSelectedPegawaiId(id);
    const found = pegawaiList.find(p => p.id === id);
    if (found) {
      setUsername(found.username || found.nipNrp);
      setPassword(found.password || 'password123');
      setConfirmPassword(found.password || 'password123');
      setSuccessMsg('');
      setErrorMsg('');
    }
  };

  const handleSaveCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg('');
    setErrorMsg('');

    if (!selectedPegawaiId) {
      setErrorMsg('Pilih pegawai yang akan didaftarkan/diatur akunya.');
      return;
    }
    if (!username.trim()) {
      setErrorMsg('Username tidak boleh kosong.');
      return;
    }
    if (username.trim().length < 3) {
      setErrorMsg('Username minimal 3 karakter.');
      return;
    }
    const isTaken = pegawaiList.some(
      p => p.id !== selectedPegawaiId && p.username?.toLowerCase() === username.trim().toLowerCase()
    );
    if (isTaken) {
      setErrorMsg(`Username "${username}" sudah digunakan pegawai lain. Gunakan username lain.`);
      return;
    }
    if (!password || password.length < 4) {
      setErrorMsg('Password minimal 4 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Konfirmasi password tidak cocok dengan password baru.');
      return;
    }

    updatePegawai(selectedPegawaiId, {
      username: username.trim().toLowerCase(),
      password: password
    });

    const target = pegawaiList.find(p => p.id === selectedPegawaiId);
    setSuccessMsg(`Berhasil memperbarui username & password untuk: ${target?.nama}`);
  };

  const filteredPegawai = pegawaiList.filter(p =>
    (p.nama || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (p.nipNrp || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (p.username && p.username.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      {/* Top Header Banner */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] p-6 rounded-2xl text-white shadow-xl border border-[#023e8a]/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400 bg-amber-500/15 border border-amber-500/30 px-3 py-1 rounded-full mb-2">
            <ShieldCheck className="w-4 h-4" />
            <span>Keamanan & Autentikasi Pegawai</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2.5">
            <UserPlus className="w-7 h-7 text-amber-400" />
            <span>Registrasi Username & Password Pegawai</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            Daftarkan dan kelola kredensial login (Username & Password) tiap personel Pengadilan Militer Tinggi V Makassar.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Card: Form Atur Username & Password */}
        <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Atur Kredensial Login</h3>
              <p className="text-xs text-slate-500">Pilih pegawai lalu tentukan username & password</p>
            </div>
          </div>

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs p-3 rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs p-3 rounded-xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSaveCredentials} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                1. Pilih Pegawai
              </label>
              <select
                value={selectedPegawaiId}
                onChange={(e) => handleSelectPegawai(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-medium focus:outline-none focus:border-amber-500"
              >
                {pegawaiList.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.nama} ({p.nipNrp})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                2. Username Login
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Contoh: hendra.wijaya"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-amber-500"
                required
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Pegawai bisa login menggunakan <strong>Username ini</strong> ataupun nomor <strong>NIP/NRP</strong>.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                3. Password Baru
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-amber-500"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                4. Konfirmasi Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-amber-500"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-3 px-4 rounded-xl text-xs uppercase tracking-wider shadow-md transition active:scale-95 flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>Simpan & Aktifkan Kredensial</span>
            </button>
          </form>
        </div>

        {/* Right Card: Table of All Employees Username & Password */}
        <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Daftar Akun & Username Pegawai</h3>
              <p className="text-xs text-slate-500">Total {pegawaiList.length} personel teregistrasi</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowTablePasswords(!showTablePasswords)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition"
              >
                {showTablePasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showTablePasswords ? 'Sembunyikan Password' : 'Lihat Password'}</span>
              </button>
            </div>
          </div>

          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari berdasarkan nama, NIP/NRP, atau username..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 uppercase tracking-wider text-[11px] font-bold border-b border-slate-200">
                  <th className="p-3">Nama & Jabatan</th>
                  <th className="p-3">NIP / NRP</th>
                  <th className="p-3">Username</th>
                  <th className="p-3">Password</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredPegawai.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 transition">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{p.nama}</div>
                      <div className="text-[11px] text-slate-500">{p.jabatan}</div>
                    </td>
                    <td className="p-3 font-mono font-medium text-slate-700">{p.nipNrp}</td>
                    <td className="p-3">
                      <span className="bg-amber-50 border border-amber-200 text-amber-900 font-mono font-bold px-2.5 py-1 rounded-lg">
                        {p.username || p.nipNrp}
                      </span>
                    </td>
                    <td className="p-3 font-mono">
                      {showTablePasswords ? (
                        <span className="text-slate-900 font-semibold">{p.password || 'password123'}</span>
                      ) : (
                        <span className="text-slate-400">••••••••</span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSelectPegawai(p.id)}
                        className="bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold px-3 py-1.5 rounded-lg text-xs transition cursor-pointer"
                      >
                        Atur Akun
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
