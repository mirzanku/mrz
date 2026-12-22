import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Mail,
  MessageSquare,
  Send,
  Settings,
  ShieldAlert,
  Smartphone,
  Trash2,
  AlertTriangle,
  Info,
  XCircle,
  Clock
} from 'lucide-react';
import { NotificationEventKey, NotificationItem } from '../types';
import { NOTIFICATION_EVENT_LABELS } from '../services/notificationService';
import { isHrRole, isKadilmiltiRole } from '../utils/approvalUtils';

interface NotificationCenterProps {
  setActiveTab: (tab: string) => void;
  setSelectedPermohonanId: (id: string) => void;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  setActiveTab,
  setSelectedPermohonanId
}) => {
  const {
    currentUser,
    notifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
    notificationConfig,
    notificationDispatchLogs,
    updateNotificationConfig,
    testNotificationChannel
  } = useApp();

  const [subTab, setSubTab] = useState<'INBOX' | 'SETTINGS'>('INBOX');
  const [filterMode, setFilterMode] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');
  const [isTesting, setIsTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ success: boolean; message: string } | null>(null);

  const canEditChannels =
    currentUser.role === 'ADMIN' ||
    isHrRole(currentUser.role) ||
    isKadilmiltiRole(currentUser.role);

  const myNotifications = useMemo(
    () => notifications.filter(n => n.pegawaiId === currentUser.id),
    [notifications, currentUser.id]
  );

  const unreadCount = myNotifications.filter(n => !n.dibaca).length;

  const filteredNotifications = useMemo(() => {
    if (filterMode === 'UNREAD') return myNotifications.filter(n => !n.dibaca);
    if (filterMode === 'READ') return myNotifications.filter(n => n.dibaca);
    return myNotifications;
  }, [myNotifications, filterMode]);

  const handleOpenNotif = (notif: NotificationItem) => {
    markNotificationAsRead(notif.id);
    if (notif.linkId) {
      setSelectedPermohonanId(notif.linkId);
      setActiveTab(notif.targetTab || 'dashboard');
    } else if (notif.targetTab && notif.targetTab !== 'notifikasi') {
      setActiveTab(notif.targetTab);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestFeedback(null);
    try {
      const result = await testNotificationChannel();
      setTestFeedback(result);
    } finally {
      setIsTesting(false);
    }
  };

  const getTypeIcon = (tipe: NotificationItem['tipe']) => {
    switch (tipe) {
      case 'SUCCESS':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
      case 'WARNING':
        return <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />;
      case 'DANGER':
        return <XCircle className="w-4 h-4 text-rose-600 shrink-0" />;
      default:
        return <Info className="w-4 h-4 text-blue-600 shrink-0" />;
    }
  };

  const getStatusChip = (status: 'terkirim' | 'siaga' | 'gagal' | 'nonaktif') => {
    if (status === 'terkirim') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (status === 'siaga') {
      return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    if (status === 'gagal') {
      return 'bg-rose-50 text-rose-700 border-rose-200';
    }
    return 'bg-slate-100 text-slate-500 border-slate-200';
  };

  const eventKeys = Object.keys(NOTIFICATION_EVENT_LABELS) as NotificationEventKey[];

  return (
    <div className="space-y-4 sm:space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-[#023e8a]/10 text-[#023e8a] rounded-xl shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2 flex-wrap">
              <span>Pusat Notifikasi Berjenjang</span>
              {unreadCount > 0 && (
                <span className="text-[10px] font-extrabold bg-rose-600 text-white px-2 py-0.5 rounded-full">
                  {unreadCount} Belum Dibaca
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau pemberitahuan pengajuan, verifikasi HR, pertimbangan Atasan, keputusan Kadilmilti, Plh, dan pembatalan cuti.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('INBOX')}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              subTab === 'INBOX'
                ? 'bg-[#023e8a] text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Kotak Masuk</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('SETTINGS')}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              subTab === 'SETTINGS'
                ? 'bg-[#023e8a] text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Kanal</span>
          </button>
        </div>
      </div>

      {subTab === 'INBOX' ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Toolbar */}
          <div className="p-3 sm:p-4 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'ALL', label: `Semua (${myNotifications.length})` },
                  { id: 'UNREAD', label: `Belum Dibaca (${unreadCount})` },
                  { id: 'READ', label: `Sudah Dibaca (${myNotifications.length - unreadCount})` }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    filterMode === tab.id
                      ? 'bg-[#023e8a] text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsAsRead}
                className="min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] font-bold text-[#023e8a] bg-blue-50 hover:bg-blue-100 border border-blue-200 transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Tandai Semua Dibaca</span>
              </button>
            )}
          </div>

          {/* Notification List */}
          <div className="divide-y divide-slate-100">
            {filteredNotifications.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Bell className="w-9 h-9 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-700">Tidak ada notifikasi</p>
                <p className="text-xs text-slate-500">
                  {filterMode === 'UNREAD'
                    ? 'Semua pemberitahuan Anda sudah dibaca.'
                    : 'Pemberitahuan pengajuan, persetujuan, dan pembatalan cuti akan muncul di sini.'}
                </p>
              </div>
            ) : (
              filteredNotifications.map(notif => (
                <div
                  key={notif.id}
                  className={`p-3.5 sm:p-4 transition ${
                    !notif.dibaca ? 'bg-blue-50/50 border-l-4 border-l-[#023e8a]' : 'bg-white hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5">{getTypeIcon(notif.tipe)}</div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className={`text-xs sm:text-sm leading-snug ${!notif.dibaca ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}>
                          {notif.judul}
                        </h3>
                        {!notif.dibaca && (
                          <span className="shrink-0 text-[9px] font-extrabold bg-[#023e8a] text-white px-1.5 py-0.5 rounded uppercase">
                            Baru
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed break-words">
                        {notif.pesan}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {notif.tanggal}
                        </span>
                        {notif.linkId && (
                          <span className="font-mono font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                            {notif.linkId}
                          </span>
                        )}
                        {notif.kanalTerkirim && notif.kanalTerkirim.length > 0 && (
                          <span className="flex items-center gap-1">
                            {notif.kanalTerkirim.map(k => (
                              <span
                                key={k}
                                className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold border border-slate-200 uppercase text-[9px]"
                              >
                                {k}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        {notif.linkId && (
                          <button
                            type="button"
                            onClick={() => handleOpenNotif(notif)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#023e8a] hover:bg-[#012f6c] text-white text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Buka Berkas</span>
                          </button>
                        )}
                        {!notif.dibaca && (
                          <button
                            type="button"
                            onClick={() => markNotificationAsRead(notif.id)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold transition flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Tandai Dibaca</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteNotification(notif.id)}
                          className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-500 hover:text-rose-600 text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer ml-auto"
                          aria-label="Hapus notifikasi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Hapus</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Info banner */}
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 sm:p-4 flex items-start gap-2.5 text-xs text-blue-900">
            <Info className="w-4 h-4 text-[#023e8a] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Kanal eksternal (Email &amp; Webhook/WhatsApp Gateway) bersifat <strong>opsional</strong>. Jika belum dikonfigurasi atau server eksternal tidak terjangkau, proses pengajuan, persetujuan, penangguhan, dan pembatalan cuti tetap berjalan normal tanpa terblokir.
            </p>
          </div>

          {!canEditChannels && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                Konfigurasi gateway eksternal hanya dapat diubah oleh <strong>Admin / HR / Kadilmilti</strong>. Anda tetap dapat melihat status kanal notifikasi saat ini.
              </p>
            </div>
          )}

          {/* Channels Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {/* In-App */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-blue-50 text-[#023e8a] rounded-xl">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">In-App Inbox</h3>
                    <p className="text-[10px] text-slate-500">Utama &amp; Real-time</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notificationConfig.inAppEnabled}
                    disabled={!canEditChannels}
                    onChange={e => updateNotificationConfig({ inAppEnabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:bg-[#023e8a] after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5 peer-disabled:opacity-50" />
                </label>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Menampilkan lonceng, toast singkat, dan daftar Kotak Masuk langsung di aplikasi LOSARI Dilmilti V.
              </p>
            </div>

            {/* Email */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-emerald-50 text-emerald-700 rounded-xl">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">Email Relay</h3>
                    <p className="text-[10px] text-slate-500">Opsional (HTTPS)</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notificationConfig.emailEnabled}
                    disabled={!canEditChannels}
                    onChange={e => updateNotificationConfig({ emailEnabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:bg-emerald-600 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5 peer-disabled:opacity-50" />
                </label>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 uppercase">URL Endpoint Email (Opsional)</label>
                <input
                  type="url"
                  disabled={!canEditChannels}
                  value={notificationConfig.emailEndpointUrl || ''}
                  onChange={e => updateNotificationConfig({ emailEndpointUrl: e.target.value })}
                  placeholder="https://mail-gateway.domain.go.id/send"
                  className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#023e8a] outline-none disabled:opacity-60"
                />
              </div>
            </div>

            {/* WhatsApp / Webhook */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-amber-50 text-amber-700 rounded-xl">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">WhatsApp / Webhook</h3>
                    <p className="text-[10px] text-slate-500">Opsional (HTTPS)</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notificationConfig.whatsappEnabled}
                    disabled={!canEditChannels}
                    onChange={e => updateNotificationConfig({ whatsappEnabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:bg-amber-600 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5 peer-disabled:opacity-50" />
                </label>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 uppercase">URL Webhook WA (Opsional)</label>
                <input
                  type="url"
                  disabled={!canEditChannels}
                  value={notificationConfig.whatsappWebhookUrl || ''}
                  onChange={e => updateNotificationConfig({ whatsappWebhookUrl: e.target.value })}
                  placeholder="https://wa-gateway.domain.go.id/hook"
                  className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#023e8a] outline-none disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          {/* Per-event toggles */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Pemicu Notifikasi Berjenjang</h3>
                <p className="text-[11px] text-slate-500">Pilih tahapan alur cuti yang mengirim pemberitahuan otomatis.</p>
              </div>
              <button
                type="button"
                disabled={isTesting}
                onClick={handleTest}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#023e8a] hover:bg-[#012f6c] text-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isTesting ? 'Mengirim...' : 'Kirim Notifikasi Uji Coba'}</span>
              </button>
            </div>

            {testFeedback && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                  testFeedback.success
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{testFeedback.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {eventKeys.map(key => {
                const info = NOTIFICATION_EVENT_LABELS[key];
                const checked = notificationConfig.events[key] !== false;
                return (
                  <label
                    key={key}
                    className={`flex items-start gap-3 p-3 rounded-xl border transition ${
                      checked ? 'bg-slate-50 border-slate-300' : 'bg-white border-slate-200 opacity-70'
                    } ${canEditChannels ? 'cursor-pointer hover:border-[#023e8a]/50' : 'cursor-default'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!canEditChannels}
                      onChange={e =>
                        updateNotificationConfig({
                          events: { ...notificationConfig.events, [key]: e.target.checked }
                        })
                      }
                      className="mt-0.5 w-4 h-4 accent-[#023e8a] rounded shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">{info.title}</div>
                      <div className="text-[11px] text-slate-500 leading-snug">{info.desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Dispatch Log */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/70">
              <h3 className="text-sm font-bold text-slate-900">Riwayat Pengiriman Notifikasi Terbaru</h3>
              <p className="text-[11px] text-slate-500">Menampilkan status dispatch in-app, email, dan WhatsApp/webhook (maks. 60 entri).</p>
            </div>
            {notificationDispatchLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada riwayat dispatch notifikasi.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {notificationDispatchLogs.map(log => (
                  <div key={log.id} className="p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{log.judul}</span>
                      <span className="text-[10px] text-slate-400">{log.waktu}</span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Penerima: <strong>{log.penerimaNama}</strong>
                      {log.linkId ? <span className="ml-2 font-mono text-[10px] bg-slate-100 px-1.5 py-0.5 rounded">{log.linkId}</span> : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusChip(log.inApp)}`}>
                        In-App: {log.inApp}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusChip(log.email)}`}>
                        Email: {log.email}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusChip(log.whatsapp)}`}>
                        WA: {log.whatsapp}
                      </span>
                    </div>
                    {log.catatan && (
                      <p className="text-[10px] text-slate-500">{log.catatan}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
