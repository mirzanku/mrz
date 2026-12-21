import { NotificationChannelConfig, NotificationEventKey } from '../types';

export const NOTIFICATION_CONFIG_STORAGE_KEY = 'dilmilti_notification_config';

export const NOTIFICATION_EVENT_LABELS: Record<NotificationEventKey, { title: string; desc: string }> = {
  PENGAJUAN_BARU_HR: {
    title: 'Pengajuan Baru ke HR',
    desc: 'Dikirim saat pegawai mengirim permohonan cuti baru untuk verifikasi HR.'
  },
  LOLOS_HR_ATASAN: {
    title: 'Lolos HR ke Atasan Langsung',
    desc: 'Dikirim saat berkas lolos verifikasi HR dan menunggu pertimbangan Atasan.'
  },
  SIAP_KADILMILTI: {
    title: 'Siap Diputuskan Kadilmilti',
    desc: 'Dikirim saat berkas siap diputuskan dan ditandatangani Kadilmilti / Plh.'
  },
  TANGGUHKAN_KE_KADILMILTI: {
    title: 'Usulan Penangguhan ke Kadilmilti',
    desc: 'Dikirim saat Atasan mengusulkan TANGGUHKAN agar disahkan Kadilmilti.'
  },
  KEPUTUSAN_PEMOHON: {
    title: 'Keputusan ke Pemohon',
    desc: 'Dikirim saat cuti disetujui, ditolak, atau resmi ditangguhkan.'
  },
  PEMBATALAN_CUTI: {
    title: 'Pembatalan / Pencabutan Cuti',
    desc: 'Dikirim saat permohonan dibatalkan pemohon, HR, atau dicabut resmi.'
  },
  KONFIRMASI_PLH: {
    title: 'Penunjukan & Konfirmasi Plh',
    desc: 'Dikirim saat pegawai ditunjuk sebagai Plh atau memberikan konfirmasi.'
  },
  USULAN_PEMBATALAN: {
    title: 'Usulan Pembatalan Pasca-Setuju',
    desc: 'Dikirim saat pemohon mengajukan pembatalan/penangguhan atas cuti disetujui.'
  }
};

export const DEFAULT_NOTIFICATION_CONFIG: NotificationChannelConfig = {
  inAppEnabled: true,
  emailEnabled: false,
  emailEndpointUrl: '',
  whatsappEnabled: false,
  whatsappWebhookUrl: '',
  events: {
    PENGAJUAN_BARU_HR: true,
    LOLOS_HR_ATASAN: true,
    SIAP_KADILMILTI: true,
    TANGGUHKAN_KE_KADILMILTI: true,
    KEPUTUSAN_PEMOHON: true,
    PEMBATALAN_CUTI: true,
    KONFIRMASI_PLH: true,
    USULAN_PEMBATALAN: true
  }
};

export function loadNotificationConfig(): NotificationChannelConfig {
  try {
    const raw = localStorage.getItem(NOTIFICATION_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_NOTIFICATION_CONFIG,
      ...parsed,
      events: {
        ...DEFAULT_NOTIFICATION_CONFIG.events,
        ...(parsed?.events || {})
      }
    };
  } catch {
    return DEFAULT_NOTIFICATION_CONFIG;
  }
}

export function saveNotificationConfig(config: NotificationChannelConfig): void {
  try {
    localStorage.setItem(NOTIFICATION_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors silently
  }
}

export interface DispatchPayload {
  event: NotificationEventKey;
  receiver: {
    id: string;
    nama: string;
    email?: string;
    noHp?: string;
    role?: string;
  };
  notification: {
    judul: string;
    pesan: string;
    tipe: 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER';
    linkId?: string;
  };
  config: NotificationChannelConfig;
}

export interface DispatchResult {
  success: boolean;
  emailStatus: 'terkirim' | 'siaga' | 'gagal' | 'nonaktif';
  whatsappStatus: 'terkirim' | 'siaga' | 'gagal' | 'nonaktif';
  note: string;
}

/**
 * Mengirim hook notifikasi ke endpoint backend opsional (/api/notifications/dispatch).
 * Tidak pernah melempar error atau mengunci alur utama cuti jika kanal eksternal belum aktif.
 */
export async function dispatchTieredNotification(payload: DispatchPayload): Promise<DispatchResult> {
  const emailWanted = payload.config.emailEnabled;
  const waWanted = payload.config.whatsappEnabled;

  if (!emailWanted && !waWanted) {
    return {
      success: true,
      emailStatus: 'nonaktif',
      whatsappStatus: 'nonaktif',
      note: 'Kanal eksternal nonaktif (notifikasi terkirim melalui in-app).'
    };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);
    const res = await fetch('/api/notifications/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: payload.event,
        receiver: payload.receiver,
        notification: payload.notification,
        channels: {
          emailEnabled: emailWanted,
          emailEndpointUrl: payload.config.emailEndpointUrl || undefined,
          whatsappEnabled: waWanted,
          whatsappWebhookUrl: payload.config.whatsappWebhookUrl || undefined
        }
      }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      return {
        success: false,
        emailStatus: emailWanted ? 'siaga' : 'nonaktif',
        whatsappStatus: waWanted ? 'siaga' : 'nonaktif',
        note: `Gateway eksternal merespon HTTP ${res.status}. Notifikasi in-app tetap aktif.`
      };
    }

    const data = await res.json();
    return {
      success: Boolean(data?.success),
      emailStatus: data?.dispatched?.email || (emailWanted ? 'siaga' : 'nonaktif'),
      whatsappStatus: data?.dispatched?.whatsapp || (waWanted ? 'siaga' : 'nonaktif'),
      note: data?.message || 'Dispatch selesai.'
    };
  } catch {
    return {
      success: false,
      emailStatus: emailWanted ? 'siaga' : 'nonaktif',
      whatsappStatus: waWanted ? 'siaga' : 'nonaktif',
      note: 'Endpoint eksternal belum aktif / tidak terjangkau (mode lokal). Notifikasi in-app tetap terkirim.'
    };
  }
}
