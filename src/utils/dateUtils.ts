export const getLokasiSatker = (unitBagian?: string, jabatan?: string): string => {
  const text = `${unitBagian || ''} ${jabatan || ''}`.toLowerCase();
  
  if (text.includes('manado')) return 'Manado';
  if (text.includes('ambon')) return 'Ambon';
  if (text.includes('kendari')) return 'Kendari';
  if (text.includes('manokwari')) return 'Manokwari';
  if (text.includes('jayapura')) return 'Jayapura';
  if (text.includes('kupang')) return 'Kupang';
  if (text.includes('palu')) return 'Palu';
  if (text.includes('gorontalo')) return 'Gorontalo';
  if (text.includes('makassar')) return 'Makassar';

  // Fallback to Makassar for all other internal departments of Pengadilan Militer Tinggi V Makassar
  return 'Makassar';
};

export const parseDateParts = (dateStr?: string): { day: number; month: number; year: number } | null => {
  if (!dateStr) return null;

  // Clean time or extra string components (split by comma, space, or T)
  const dateOnly = dateStr.trim().split(',')[0].split(' ')[0].split('T')[0].trim();

  if (dateOnly.includes('-')) {
    const parts = dateOnly.split('-');
    if (parts.length >= 3) {
      if (parts[0].length === 4) {
        // YYYY-MM-DD
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const d = parseInt(parts[2], 10);
        if (!isNaN(y) && !isNaN(m) && !isNaN(d)) return { day: d, month: m, year: y };
      } else {
        // DD-MM-YYYY
        const d = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const y = parseInt(parts[2], 10);
        if (!isNaN(y) && !isNaN(m) && !isNaN(d)) return { day: d, month: m, year: y };
      }
    }
  } else if (dateOnly.includes('/')) {
    const parts = dateOnly.split('/');
    if (parts.length >= 3) {
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const y = parseInt(parts[2], 10);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) return { day: d, month: m, year: y };
    }
  } else if (dateOnly.includes('.')) {
    const parts = dateOnly.split('.');
    if (parts.length >= 3) {
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const y = parseInt(parts[2], 10);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) return { day: d, month: m, year: y };
    }
  }

  // Fallback: try Date constructor
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return {
      day: parsed.getDate(),
      month: parsed.getMonth() + 1,
      year: parsed.getFullYear()
    };
  }

  return null;
};

export const formatIndonesianDate = (dateStr?: string): string => {
  let parts = parseDateParts(dateStr);
  if (!parts) {
    const now = new Date();
    parts = { day: now.getDate(), month: now.getMonth() + 1, year: now.getFullYear() };
  }

  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  const mIndex = parts.month - 1;
  if (mIndex >= 0 && mIndex < 12) {
    return `${parts.day} ${monthNames[mIndex]} ${parts.year}`;
  }

  return dateStr || '';
};

export const formatDDMMYYYY = (dateStr?: string): string => {
  const parts = parseDateParts(dateStr);
  if (!parts) return dateStr || '';
  const d = String(parts.day).padStart(2, '0');
  const m = String(parts.month).padStart(2, '0');
  return `${d}-${m}-${parts.year}`;
};

export const getLokasiTanggalFormatted = (dateStr?: string, unitBagian?: string, jabatan?: string): string => {
  const lokasi = getLokasiSatker(unitBagian, jabatan);
  const tanggal = formatIndonesianDate(dateStr);
  return `${lokasi}, ${tanggal}`;
};
