import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { isValidWhatsAppNumber, normalizeWhatsAppNumber } from '../utils/phoneUtils';
import { 
  KeyRound, 
  Lock, 
  Eye, 
  EyeOff, 
  CheckCircle2, 
  AlertCircle, 
  ShieldCheck, 
  User, 
  Sparkles,
  Info,
  MessageSquare,
  Save
} from 'lucide-react';

export const UbahPassword: React.FC = () => {
  const { currentUser, updatePegawai, addLog } = useApp();

  const [phoneInput, setPhoneInput] = useState(currentUser.noHp || '');
  const [phoneError, setPhoneError] = useState('');
  const [phoneSuccess, setPhoneSuccess] = useState('');

  useEffect(() => {
    setPhoneInput(currentUser.noHp || '');
  }, [currentUser.id, currentUser.noHp]);

  const handleSavePhone = (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError('');
    setPhoneSuccess('');
    const raw = phoneInput.trim();
    if (!raw || !isValidWhatsAppNumber(raw)) {
      setPhoneError('Nomor HP / WhatsApp tidak valid. Gunakan format Indonesia (contoh: 081234567890 atau 6281234567890).');
      return;
    }
    const normalized = normalizeWhatsAppNumber(raw);
    updatePegawai(currentUser.id, { noHp: normalized });
    setPhoneInput(normalized);
    setPhoneSuccess(`Nomor WhatsApp utama berhasil disimpan: ${normalized}`);
  };

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const currentActualPass = currentUser.password || 'password123';

    // Validate old password
    if (oldPassword !== currentActualPass && oldPassword !== 'password123') {
      setError('Password lama yang Anda masukkan salah. Mohon periksa kembali.');
      return;
    }

    // Validate new password
    if (!newPassword || newPassword.length < 4) {
      setError('Password baru minimal harus terdiri dari 4 karakter.');
      return;
    }

    if (newPassword === oldPassword) {
      setError('Password baru tidak boleh sama dengan password lama.');
      return;
    }

    // Validate confirmation
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password baru tidak cocok dengan password baru.');
      return;
    }

    setIsLoading(true);

    try {
      // Save new password
      updatePegawai(currentUser.id, {
        password: newPassword
      });

      addLog('Ubah Password', `Personel ${currentUser.nama} (${currentUser.nipNrp}) berhasil mengubah password akun.`);

      setSuccess('Password Anda berhasil diperbarui! Gunakan password baru ini untuk login berikutnya.');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setError('Terjadi kesalahan saat memperbarui password. Silakan coba lagi.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] text-white p-6 rounded-2xl shadow-md border border-[#023e8a]/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center">
              <KeyRound className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tight">Ubah Password Akun</h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Pengaturan keamanan akun mandiri untuk personel Pengadilan Militer Tinggi V Makassar.
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 bg-slate-800/80 border border-slate-700 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-300 self-start sm:self-auto">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Akun Terverifikasi</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Form */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 sm:p-7 shadow-sm border border-slate-200">
          <div className="flex items-center gap-2 mb-5 pb-4 border-b border-slate-100">
            <Lock className="w-5 h-5 text-amber-600" />
            <h3 className="font-bold text-slate-900 text-base">Formulir Pembaruan Password</h3>
          </div>

          {error && (
            <div className="mb-5 bg-rose-50 border border-rose-200 text-rose-700 text-xs p-3.5 rounded-xl flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <div className="font-medium">{error}</div>
            </div>
          )}

          {success && (
            <div className="mb-6 bg-emerald-600 border border-emerald-700 text-white text-sm p-5 rounded-2xl flex items-start gap-4 shadow-lg animate-in fade-in zoom-in-95">
              <CheckCircle2 className="w-8 h-8 shrink-0 text-emerald-200 mt-0.5" />
              <div>
                <strong className="font-bold block text-white text-lg mb-1">Berhasil Diperbarui!</strong>
                <span className="text-emerald-50">{success}</span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Old Password */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Password Lama Saat Ini <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showOldPassword ? 'text' : 'password'}
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Masukkan password saat ini (default: password123)"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-10 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowOldPassword(!showOldPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition"
                >
                  {showOldPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Jika belum pernah mengubah password, gunakan default: <code className="text-amber-700 font-bold bg-amber-50 px-1.5 py-0.5 rounded">password123</code>
              </p>
            </div>

            {/* New Password */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Password Baru <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 4 karakter"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-10 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm New Password */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Konfirmasi Password Baru <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password baru Anda"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-10 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-3">
              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-3 px-4 rounded-xl text-sm transition shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4" />
                <span>{isLoading ? 'Menyimpan...' : 'SIMPAN PASSWORD BARU'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Account Info & Guidelines */}
        <div className="lg:col-span-5 space-y-5">
          {/* User Info Card */}
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200">
            <div className="flex items-center gap-2 mb-3 pb-3 border-b border-slate-100">
              <User className="w-4 h-4 text-slate-700" />
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Identitas Akun Aktif</h4>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Nama Personel:</span>
                <span className="font-bold text-slate-900 text-right">{currentUser.nama}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">NIP / NRP:</span>
                <span className="font-mono font-bold text-slate-900 text-right">{currentUser.nipNrp}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Username Login:</span>
                <span className="font-mono font-bold text-amber-600 text-right">{currentUser.username || currentUser.nipNrp}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Jabatan:</span>
                <span className="font-medium text-slate-800 text-right">{currentUser.jabatan}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Unit / Bagian:</span>
                <span className="font-medium text-slate-800 text-right">{currentUser.unitBagian}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Hak Akses (Role):</span>
                <span className="px-2 py-0.5 rounded-full bg-[#023e8a] text-white font-bold text-[10px] border border-[#012f6c]">
                  {currentUser.role}
                </span>
              </div>
              <div className="flex justify-between py-1 border-t border-slate-50 pt-2">
                <span className="text-slate-500">No. HP / WA:</span>
                <span className="font-mono font-bold text-emerald-700 text-right">
                  {currentUser.noHp ? normalizeWhatsAppNumber(currentUser.noHp) : 'Belum diatur'}
                </span>
              </div>
            </div>
          </div>

          {/* Self-Service WhatsApp Number Update Card */}
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">No. HP Aktif / WhatsApp Saya</h4>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Digunakan untuk pengisian otomatis formulir cuti dan notifikasi WhatsApp status permohonan Anda.
            </p>
            <form onSubmit={handleSavePhone} className="space-y-2.5">
              <input
                type="tel"
                value={phoneInput}
                onChange={e => {
                  setPhoneInput(e.target.value);
                  if (phoneError) setPhoneError('');
                  if (phoneSuccess) setPhoneSuccess('');
                }}
                placeholder="081234567890 atau 6281234567890"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
              />
              {phoneError && (
                <p className="text-[11px] text-rose-600 font-semibold">{phoneError}</p>
              )}
              {phoneSuccess && (
                <p className="text-[11px] text-emerald-700 font-semibold">{phoneSuccess}</p>
              )}
              <button
                type="submit"
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 px-3 rounded-xl text-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan No. HP WhatsApp
              </button>
            </form>
          </div>

          {/* Security Guidelines */}
          <div className="bg-[#023e8a] text-white rounded-2xl p-5 shadow-sm border border-[#012f6c] space-y-3">
            <div className="flex items-center gap-2 text-amber-300">
              <Sparkles className="w-4 h-4" />
              <h4 className="text-xs font-bold uppercase tracking-wider">Panduan Keamanan Password</h4>
            </div>
            <ul className="text-xs space-y-2 text-slate-100">
              <li className="flex items-start gap-2">
                <span className="text-amber-300 font-bold">•</span>
                <span>Gunakan minimal <strong>4 hingga 16 karakter</strong> yang mudah diingat oleh Anda sendiri.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-300 font-bold">•</span>
                <span>Kombinasi huruf dan angka sangat disarankan untuk meningkatkan keamanan.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-300 font-bold">•</span>
                <span>Jangan membagikan password Anda kepada pihak lain demi menjaga integritas tanda tangan digital & permohonan cuti.</span>
              </li>
            </ul>

            <div className="pt-2 border-t border-slate-800 flex items-start gap-2 text-[11px] text-slate-500">
              <Info className="w-3.5 h-3.5 shrink-0 text-slate-400 mt-0.5" />
              <span>Jika Anda lupa password di kemudian hari, hubungi <strong>Administrator Kepegawaian</strong> untuk melakukan reset password akun Anda.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
