import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { FonnteConfigPublic, FonnteDispatchLog, FonnteEventKey } from '../types';
import {
  fetchFonnteConfig,
  fetchFonnteLogs,
  saveFonnteConfig,
  sendFonnteTestMessage
} from '../services/fonnteService';
import { isValidWhatsAppNumber, normalizeWhatsAppNumber } from '../utils/phoneUtils';
import { formatDateTimeWita, formatSatkerDisplayName } from '../utils/fonnteFormatting';
import {
  MessageSquare,
  Save,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  KeyRound,
  Link2,
  Clock,
  FileText,
  Loader2,
  Eye,
  EyeOff
} from 'lucide-react';

const EVENT_META: Array<{ key: FonnteEventKey; label: string; desc: string }> = [
  { key: 'PENGAJUAN_BARU', label: 'Pengajuan Baru', desc: 'SUBMITTED: kirim ke petugas HR berwenang + konfirmasi Pemohon (belum ke Atasan/Kadilmilti).' },
  { key: 'VERIFIKASI_HR', label: 'Verifikasi HR', desc: 'HR_APPROVED ke Atasan Langsung + update status Pemohon; HR_REJECTED ke Pemohon saja.' },
  { key: 'PERTIMBANGAN_ATASAN', label: 'Pertimbangan / Penangguhan Atasan', desc: 'SUPERVISOR_APPROVED ke Pejabat Berwenang/Plh + update status Pemohon; DEFERRED/REJECTED ke Pemohon, arsip HR, dan rujukan Pejabat Berwenang.' },
  { key: 'KEPUTUSAN_KADILMILTI', label: 'Keputusan Kadilmilti', desc: 'FINAL_DECISION: kirim keputusan final ke Pemohon + tembusan rekap ke HR dan Atasan Langsung.' },
  { key: 'PEMBATALAN_PENCABUTAN', label: 'Pembatalan / Pencabutan', desc: 'CANCELLED / REVOKED: kirim ke Pemohon, HR, Atasan Langsung, dan Pejabat Berwenang terkait.' },
  { key: 'KONFIRMASI_PLH', label: 'Konfirmasi Plh', desc: 'PLH_ASSIGNED ke Plh tugas yang ditunjuk; PLH_RESPONDED ke Pemohon saat Plh merespon.' }
];

const TEMPLATE_VARS = [
  '{{nama_pemohon}}',
  '{{nama_satker}}',
  '{{jenis_cuti}}',
  '{{jumlah_hari}}',
  '{{tgl_mulai}}',
  '{{tgl_selesai}}',
  '{{status_terbaru}}',
  '{{catatan_singkat}}',
  '{{id_pengajuan}}',
  '{{app_base_url}}',
  '{{tautan_aplikasi}}'
];

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  sent: { label: 'TERKIRIM', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  failed: { label: 'GAGAL', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
  skipped_missing_phone: { label: 'NO. HP KOSONG', cls: 'bg-amber-100 text-amber-900 border-amber-300' },
  skipped_disabled: { label: 'NONAKTIF', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  skipped_duplicate: { label: 'DUPLIKAT DICEGAH', cls: 'bg-sky-100 text-sky-800 border-sky-300' },
  skipped_policy_blocked: { label: 'DIBLOKIR ANTI-BROADCAST', cls: 'bg-rose-100 text-rose-900 border-rose-300' }
};

export const FonnteSettings: React.FC = () => {
  const { currentUser } = useApp();

  const [config, setConfig] = useState<FonnteConfigPublic | null>(null);
  const [logs, setLogs] = useState<FonnteDispatchLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshingLogs, setIsRefreshingLogs] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  // Editable form states
  const [enabled, setEnabled] = useState(false);
  const [apiTokenInput, setApiTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [endpoint, setEndpoint] = useState('https://api.fonnte.com/send');
  const [countryCode, setCountryCode] = useState('62');
  const [delay, setDelay] = useState('2');
  const [events, setEvents] = useState<Record<FonnteEventKey, boolean>>({
    PENGAJUAN_BARU: true,
    VERIFIKASI_HR: true,
    PERTIMBANGAN_ATASAN: true,
    KEPUTUSAN_KADILMILTI: true,
    PEMBATALAN_PENCABUTAN: true,
    KONFIRMASI_PLH: true
  });
  const [templates, setTemplates] = useState<Record<FonnteEventKey, string>>({
    PENGAJUAN_BARU: '',
    VERIFIKASI_HR: '',
    PERTIMBANGAN_ATASAN: '',
    KEPUTUSAN_KADILMILTI: '',
    PEMBATALAN_PENCABUTAN: '',
    KONFIRMASI_PLH: ''
  });
  const [activeTemplateKey, setActiveTemplateKey] = useState<FonnteEventKey>('PENGAJUAN_BARU');

  // Test message form
  const [testPhone, setTestPhone] = useState(currentUser.noHp || '');
  const [testFeedback, setTestFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    httpStatus?: number;
    rawResponse?: string;
  } | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [logsError, setLogsError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setIsLoading(true);
    setSaveFeedback(null);
    setLogsError(null);
    const res = await fetchFonnteConfig(currentUser.role);
    if (res.success && res.config) {
      setConfig(res.config);
      setEnabled(Boolean(res.config.enabled));
      setEndpoint(res.config.endpoint);
      setCountryCode(res.config.countryCode);
      setDelay(res.config.delay);
      setEvents(res.config.events);
      setTemplates(res.config.templates);
      setLogs(res.logs || []);
      setApiTokenInput('');
    } else {
      setConfig(null);
      setSaveFeedback({ type: 'error', text: res.message || 'Gagal memuat konfigurasi Fonnte.' });
    }
    setIsLoading(false);
  }, [currentUser.role]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleRefreshLogs = async () => {
    setIsRefreshingLogs(true);
    setLogsError(null);
    const res = await fetchFonnteLogs(currentUser.role, 50);
    if (res.success) {
      setLogs(res.logs);
    } else {
      setLogsError(res.message || 'Gagal memuat log pengiriman WhatsApp.');
    }
    setIsRefreshingLogs(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveFeedback(null);
    setIsSaving(true);
    try {
      const res = await saveFonnteConfig(currentUser.role, {
        enabled,
        apiToken: apiTokenInput.trim() ? apiTokenInput.trim() : undefined,
        endpoint: endpoint.trim(),
        countryCode: countryCode.trim() || '62',
        delay: delay.trim() || '2',
        events,
        templates
      });
      if (res.success && res.config) {
        setConfig(res.config);
        setEnabled(Boolean(res.config.enabled));
        setEndpoint(res.config.endpoint);
        setCountryCode(res.config.countryCode);
        setDelay(res.config.delay);
        setEvents(res.config.events);
        setTemplates(res.config.templates);
        setApiTokenInput('');
        setSaveFeedback({ type: 'success', text: res.message });
      } else {
        setSaveFeedback({ type: 'error', text: res.message });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestSend = async () => {
    setTestFeedback(null);
    const normalized = normalizeWhatsAppNumber(testPhone);
    if (!isValidWhatsAppNumber(normalized)) {
      setTestFeedback({
        type: 'error',
        text: 'Masukkan nomor WhatsApp Indonesia yang valid (contoh: 081234567890 atau 6281234567890).'
      });
      return;
    }

    setIsTesting(true);
    try {
      const satkerLabel = formatSatkerDisplayName(currentUser.satkerId, currentUser.unitBagian);
      const res = await sendFonnteTestMessage(currentUser.role, normalized, undefined, satkerLabel);
      setTestFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
        httpStatus: res.httpStatus,
        rawResponse: res.rawResponse
      });
      if (res.log) {
        setLogs(prev => [res.log!, ...prev].slice(0, 50));
      } else {
        handleRefreshLogs();
      }
    } finally {
      setIsTesting(false);
    }
  };

  const insertVariable = (variable: string) => {
    setTemplates(prev => ({
      ...prev,
      [activeTemplateKey]: `${prev[activeTemplateKey] || ''}${prev[activeTemplateKey] ? ' ' : ''}${variable}`
    }));
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#023e8a] mx-auto" />
        <p className="text-xs font-semibold text-slate-600">Memuat pengaturan gateway WhatsApp (Fonnte)...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#023e8a] via-[#012f6c] to-[#0077b6] text-white p-5 sm:p-6 rounded-2xl shadow-md border border-[#023e8a]/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
              <MessageSquare className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-black tracking-tight">Pengaturan Notifikasi WA (Fonnte)</h2>
              <p className="text-xs text-slate-200 mt-0.5 leading-relaxed">
                Konfigurasi gateway WhatsApp resmi di sisi server. Pengiriman berjalan asinkron sehingga tidak menghambat alur pengajuan maupun persetujuan cuti.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold border ${
              config?.enabled && config?.hasToken
                ? 'bg-emerald-500/20 border-emerald-300/60 text-emerald-100'
                : 'bg-amber-500/20 border-amber-300/60 text-amber-100'
            }`}>
              <ShieldCheck className="w-3.5 h-3.5" />
              {config?.enabled && config?.hasToken ? 'Gateway Aktif' : 'Standby / Nonaktif'}
            </span>
            {config !== null && enabled !== config.enabled && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10px] font-bold border bg-white/15 border-white/30 text-amber-100">
                Belum disimpan
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Save / Load Feedback */}
      {saveFeedback && (
        <div className={`p-3.5 rounded-xl border text-xs font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
          saveFeedback.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <div className="flex items-start gap-2.5">
            {saveFeedback.type === 'success'
              ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              : <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />}
            <span className="break-words">{saveFeedback.text}</span>
          </div>
          {saveFeedback.type === 'error' && (
            <button
              type="button"
              onClick={loadConfig}
              className="px-3 py-1.5 bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 rounded-lg text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className="w-3 h-3" />
              Coba Muat Ulang
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Connection & Credentials Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#023e8a]" />
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">Koneksi &amp; Kredensial Server</h3>
            </div>

            <label className="inline-flex items-center gap-2.5 cursor-pointer bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
              <input
                type="checkbox"
                checked={enabled}
                onChange={e => setEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-[#023e8a]"
              />
              <span className="text-xs font-bold text-slate-800">Aktifkan Pengiriman WhatsApp Fonnte</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                API Token Fonnte
                {config?.hasToken && (
                  <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Tersimpan: {config.maskedToken} ({config.tokenSource === 'env' ? 'ENV Server' : 'Config Server'})
                  </span>
                )}
              </label>
              <div className="relative">
                <input
                  type={showToken ? 'text' : 'password'}
                  value={apiTokenInput}
                  onChange={e => setApiTokenInput(e.target.value)}
                  placeholder={config?.hasToken ? 'Biarkan kosong untuk mempertahankan token tersimpan, atau tempel token baru' : 'Tempel API Token perangkat dari dashboard Fonnte'}
                  autoComplete="off"
                  className="w-full px-3.5 py-2.5 pr-10 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowToken(s => !s)}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label={showToken ? 'Sembunyikan token' : 'Tampilkan token'}
                >
                  {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Token disimpan aman di sisi server (tidak pernah dikirim balik dalam bentuk mentah). Header dikirim sebagai <code className="bg-slate-100 px-1 py-0.5 rounded">Authorization: &lt;token&gt;</code> tanpa awalan <code className="bg-slate-100 px-1 py-0.5 rounded">Bearer</code>.
              </p>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-slate-500" />
                Endpoint API Fonnte (HTTPS)
              </label>
              <input
                type="url"
                required
                value={endpoint}
                onChange={e => setEndpoint(e.target.value)}
                placeholder="https://api.fonnte.com/send"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kode Negara (Country Code)</label>
              <input
                type="text"
                value={countryCode}
                onChange={e => setCountryCode(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="62"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                Jeda Kirim / Delay (detik)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={delay}
                onChange={e => setDelay(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Event Toggles Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base pb-3 border-b border-slate-100">
            Pengaturan Pemicu Notifikasi per Tahap
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {EVENT_META.map(item => (
              <label
                key={item.key}
                className={`p-3.5 rounded-xl border transition flex items-start gap-3 cursor-pointer ${
                  events[item.key]
                    ? 'bg-sky-50/60 border-[#023e8a]/30'
                    : 'bg-slate-50 border-slate-200 opacity-80'
                }`}
              >
                <input
                  type="checkbox"
                  checked={Boolean(events[item.key])}
                  onChange={e => setEvents(prev => ({ ...prev, [item.key]: e.target.checked }))}
                  className="w-4 h-4 mt-0.5 rounded accent-[#023e8a] shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900">{item.label}</div>
                  <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">{item.desc}</div>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Templates Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <FileText className="w-5 h-5 text-[#023e8a]" />
            <h3 className="font-bold text-slate-900 text-sm sm:text-base">Template Pesan WhatsApp</h3>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {EVENT_META.map(item => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTemplateKey(item.key)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  activeTemplateKey === item.key
                    ? 'bg-[#023e8a] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <textarea
              rows={6}
              value={templates[activeTemplateKey] || ''}
              onChange={e => setTemplates(prev => ({ ...prev, [activeTemplateKey]: e.target.value }))}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono leading-relaxed focus:ring-2 focus:ring-[#023e8a] focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase mr-1">Sisipkan Variabel:</span>
              {TEMPLATE_VARS.map(v => (
                <button
                  key={v}
                  type="button"
                  onClick={() => insertVariable(v)}
                  className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-mono text-[10px] font-bold cursor-pointer"
                >
                  {v}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Seluruh tanggal otomatis diformat <code className="bg-slate-100 px-1 py-0.5 rounded">DD-MM-YYYY</code> zona waktu WITA (<code className="bg-slate-100 px-1 py-0.5 rounded">Asia/Makassar</code>) dengan awalan <code className="bg-slate-100 px-1 py-0.5 rounded">[LOSARI DILMILTI V MAKASSAR]</code>. Tautan proses (<code className="bg-slate-100 px-1 py-0.5 rounded">/verifikasi/</code>, <code className="bg-slate-100 px-1 py-0.5 rounded">/pertimbangan/</code>, <code className="bg-slate-100 px-1 py-0.5 rounded">/keputusan/</code>) hanya dikirimkan ke pemroses aktif dan tidak pernah dikirim ke Pemohon.
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 bg-[#023e8a] hover:bg-[#012f6c] text-white font-bold rounded-xl text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-amber-300" />}
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan Fonnte'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Test Send Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <Send className="w-5 h-5 text-emerald-600" />
          <h3 className="font-bold text-slate-900 text-sm sm:text-base">Kirim Pesan Uji Coba</h3>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
          <div className="flex-1 min-w-0">
            <label className="block text-xs font-bold text-slate-700 mb-1">Nomor WhatsApp Tujuan Uji</label>
            <input
              type="text"
              value={testPhone}
              onChange={e => setTestPhone(e.target.value)}
              placeholder="081234567890 atau 6281234567890"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            />
            {testPhone && (
              <p className="text-[10px] text-slate-500 mt-1 font-mono">
                Normalisasi: {normalizeWhatsAppNumber(testPhone) || '-'}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={isTesting}
            onClick={handleTestSend}
            className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-sm transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
          >
            {isTesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{isTesting ? 'Mengirim...' : 'Kirim Pesan Uji'}</span>
          </button>
        </div>

        {testFeedback && (
          <div className={`p-3.5 rounded-xl border text-xs space-y-2 ${
            testFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}>
            <div className="flex items-start gap-2 font-semibold">
              {testFeedback.type === 'success'
                ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                : <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />}
              <div className="min-w-0 flex-1">
                <span>{testFeedback.text}</span>
                {testFeedback.httpStatus !== undefined && (
                  <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-white/80 border border-current/20 font-mono text-[10px]">
                    HTTP {testFeedback.httpStatus}
                  </span>
                )}
              </div>
            </div>
            {testFeedback.rawResponse && (
              <div className="bg-slate-950 text-slate-100 rounded-lg p-2.5 border border-slate-800 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Respons Asli API Fonnte
                </div>
                <pre className="text-[11px] font-mono whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
                  {testFeedback.rawResponse}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Delivery Logs Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 text-sm sm:text-base">Log Pengiriman WhatsApp ({logs.length})</h3>
            <p className="text-[11px] text-slate-500">Riwayat percobaan pengiriman, pencegahan duplikat, dan nomor kosong yang dilewati.</p>
          </div>
          <button
            type="button"
            onClick={handleRefreshLogs}
            disabled={isRefreshingLogs}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingLogs ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
        </div>

        {logsError && (
          <div className="mx-4 mt-4 p-3 rounded-xl border bg-rose-50 border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="break-words">{logsError}</span>
          </div>
        )}

        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Belum ada riwayat pengiriman notifikasi WhatsApp Fonnte.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {logs.map(log => {
                const badge = STATUS_BADGE[log.status] || { label: log.status, cls: 'bg-slate-100 text-slate-700 border-slate-300' };
                return (
                  <div key={log.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900 truncate">{log.recipientName || '-'}</span>
                          {log.recipientRole && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono text-[9px] font-bold">
                              {log.recipientRole}
                            </span>
                          )}
                          {(log.hrScope || log.satkerId) && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[9px] font-semibold">
                              {[log.hrScope, log.satkerId && log.satkerId !== log.hrScope ? log.satkerId : ''].filter(Boolean).join(' • ')}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{log.event}</span>
                          {log.stage && log.stage !== log.event && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[9px] font-bold">
                              {log.stage}
                            </span>
                          )}
                          <span>• {log.event === 'TEST_ADMIN' && log.targetPhoneNormalized ? log.targetPhoneNormalized : log.targetPhoneMasked}</span>
                        </div>
                      </div>
                      <span className={`shrink-0 text-[9px] font-bold px-2 py-0.5 rounded border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span>{log.timestampDisplayWita || formatDateTimeWita(log.timestamp)}</span>
                      {log.nomorSurat ? <span>• {log.nomorSurat}</span> : null}
                      {log.tanggalCuti ? <span className="font-mono">• {log.tanggalCuti}</span> : null}
                      {log.appLinkAttached && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-semibold text-[9px]">
                          + Link Proses
                        </span>
                      )}
                    </div>
                    {(log.skipReason || log.errorMessage || log.rawResponse) && (
                      <div className="text-[11px] text-slate-700 bg-slate-50 border border-slate-100 p-2 rounded-lg space-y-1">
                        {(log.skipReason || log.errorMessage) && <div>{log.skipReason || log.errorMessage}</div>}
                        {log.idempotencyKey && (
                          <div className="text-[10px] font-mono text-slate-500 break-all">
                            Key: {log.idempotencyKey}
                          </div>
                        )}
                        {log.httpStatus !== undefined && (
                          <div className="text-[10px] font-mono text-slate-500">HTTP {log.httpStatus}</div>
                        )}
                        {(log.status === 'failed' || log.event === 'TEST_ADMIN') && log.rawResponse && (
                          <pre className={`text-[10px] font-mono whitespace-pre-wrap break-words p-1.5 rounded border ${
                            log.status === 'failed'
                              ? 'text-rose-800 bg-rose-50/70 border-rose-100'
                              : 'text-slate-700 bg-white border-slate-200'
                          }`}>
                            {log.rawResponse}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                    <th className="p-3">Waktu (WITA)</th>
                    <th className="p-3">Event / Tahap &amp; No. Surat</th>
                    <th className="p-3">Penerima, Peran &amp; WA</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map(log => {
                    const badge = STATUS_BADGE[log.status] || { label: log.status, cls: 'bg-slate-100 text-slate-700 border-slate-300' };
                    return (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="p-3 text-slate-600 whitespace-nowrap font-mono text-[11px]">
                          {log.timestampDisplayWita || formatDateTimeWita(log.timestamp)}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-800">{log.event}</span>
                            {log.stage && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px] font-bold">
                                {log.stage}
                              </span>
                            )}
                          </div>
                          {log.nomorSurat && <div className="text-[10px] text-slate-500 font-mono mt-0.5">{log.nomorSurat}</div>}
                          {log.tanggalCuti && <div className="text-[10px] text-slate-500 font-mono">Cuti: {log.tanggalCuti}</div>}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900">{log.recipientName || '-'}</span>
                            {log.recipientRole && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono text-[10px] font-bold">
                                {log.recipientRole}
                              </span>
                            )}
                            {(log.hrScope || log.satkerId) && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[9px] font-semibold">
                                {[log.hrScope, log.satkerId && log.satkerId !== log.hrScope ? log.satkerId : ''].filter(Boolean).join(' • ')}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                            {log.event === 'TEST_ADMIN' && log.targetPhoneNormalized ? log.targetPhoneNormalized : log.targetPhoneMasked}
                          </div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            {log.appLinkAttached && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-semibold text-[9px]">
                                + Link Proses
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-[11px] text-slate-600 max-w-xs break-words space-y-1">
                          <div>{log.skipReason || log.errorMessage || log.messagePreview || '-'}</div>
                          {log.idempotencyKey && (
                            <div className="text-[10px] font-mono text-slate-400 break-all">
                              Key: {log.idempotencyKey}
                            </div>
                          )}
                          {log.httpStatus !== undefined && (
                            <span className="inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                              HTTP {log.httpStatus}
                            </span>
                          )}
                          {(log.status === 'failed' || log.event === 'TEST_ADMIN') && log.rawResponse && (
                            <pre className={`text-[10px] font-mono whitespace-pre-wrap break-words p-1.5 rounded border max-h-24 overflow-y-auto ${
                              log.status === 'failed'
                                ? 'text-rose-800 bg-rose-50/70 border-rose-100'
                                : 'text-slate-700 bg-slate-50 border-slate-200'
                            }`}>
                              {log.rawResponse}
                            </pre>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
