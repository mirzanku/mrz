/**
 * Utilitas normalisasi & validasi nomor HP / WhatsApp Indonesia (format Fonnte: 628xxxxxxxxx)
 */

export function normalizeWhatsAppNumber(input?: string | null): string {
  if (!input) return '';
  let digits = String(input).replace(/[^\d]/g, '');
  if (!digits) return '';

  // Handle common Indonesian prefixes
  if (digits.startsWith('0062')) {
    digits = '62' + digits.slice(4);
  }
  if (digits.startsWith('6208')) {
    digits = '628' + digits.slice(4);
  } else if (digits.startsWith('08')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8') && digits.length >= 8 && digits.length <= 13) {
    digits = '62' + digits;
  } else if (digits.startsWith('0') && digits.length >= 9) {
    digits = '62' + digits.slice(1);
  }

  return digits;
}

export function isValidWhatsAppNumber(input?: string | null): boolean {
  const normalized = normalizeWhatsAppNumber(input);
  // Indonesian mobile numbers normalized to 628 + 7 to 13 digits (total 10–16 digits)
  return /^628\d{7,13}$/.test(normalized);
}

export function formatPhoneDisplay(input?: string | null): string {
  const normalized = normalizeWhatsAppNumber(input);
  if (!normalized) return '';
  return normalized;
}

export function maskPhoneForLog(input?: string | null): string {
  const normalized = normalizeWhatsAppNumber(input);
  if (!normalized) return '-';
  if (normalized.length <= 6) return '••••' + normalized.slice(-2);
  return normalized.slice(0, 5) + '••••' + normalized.slice(-3);
}
