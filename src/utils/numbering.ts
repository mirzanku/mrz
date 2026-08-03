import { NumberingFormatConfig } from '../types';

export const toRomanMonth = (monthIndex: number): string => {
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  return romans[monthIndex] || 'VII';
};

export const generateNomorSurat = (config: NumberingFormatConfig, nextNumber?: number): string => {
  const num = nextNumber !== undefined ? nextNumber : config.counterTerakhir + 1;
  const paddedNo = String(num).padStart(config.digitCounter || 3, '0');
  
  const now = new Date();
  const monthRoman = toRomanMonth(now.getMonth());
  const year = now.getFullYear().toString();

  let formatted = config.formatTemplate || '{NO}/{PREFIX}/{KODE}/{BULAN_ROMAWI}/{TAHUN}';
  formatted = formatted.replace('{NO}', paddedNo);
  formatted = formatted.replace('{PREFIX}', config.prefix || 'KPMT.W5-Mil');
  formatted = formatted.replace('{KODE}', config.kodeKlasifikasi || 'KP5.3');
  formatted = formatted.replace('{BULAN_ROMAWI}', monthRoman);
  formatted = formatted.replace('{TAHUN}', year);
  formatted = formatted.replace('{SATKER}', config.kodeSatker || 'W5-Mil');

  return formatted;
};
