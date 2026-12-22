export interface SatkerMasterItem {
  id: string;
  name: string;
  shortName: string;
  region: string;
}

export const SATKER_MASTER_LIST: SatkerMasterItem[] = [
  { id: 'DILMILTI_V', name: 'Pengadilan Militer Tinggi V Makassar', shortName: 'Dilmilti V Makassar', region: 'Makassar' },
  { id: 'V-17', name: 'Dilmil V-17 Makassar', shortName: 'Dilmil V-17 Makassar', region: 'Makassar' },
  { id: 'V-18', name: 'Dilmil V-18 Kendari', shortName: 'Dilmil V-18 Kendari', region: 'Kendari' },
  { id: 'V-19', name: 'Dilmil V-19 Manado', shortName: 'Dilmil V-19 Manado', region: 'Manado' },
  { id: 'V-20', name: 'Dilmil V-20 Ambon', shortName: 'Dilmil V-20 Ambon', region: 'Ambon' },
  { id: 'V-21', name: 'Dilmil V-21 Manokwari', shortName: 'Dilmil V-21 Manokwari', region: 'Manokwari' },
  { id: 'V-22', name: 'Dilmil V-22 Jayapura', shortName: 'Dilmil V-22 Jayapura', region: 'Jayapura' },
];

export const SATKER_MIGRATION_MAP: Record<string, string> = {
  'III-16': 'V-17',
  'III-17': 'V-19',
  'III-18': 'V-20',
  'III-19': 'V-18',
  'III-20': 'V-21',
  'III-21': 'V-22',
};

export const SATKER_DISPLAY_MAP: Record<string, string> = {
  DILMILTI_V: 'Pengadilan Militer Tinggi V Makassar',
  'V-17': 'Dilmil V-17 Makassar',
  'V-18': 'Dilmil V-18 Kendari',
  'V-19': 'Dilmil V-19 Manado',
  'V-20': 'Dilmil V-20 Ambon',
  'V-21': 'Dilmil V-21 Manokwari',
  'V-22': 'Dilmil V-22 Jayapura',
  // Legacy backward-compatibility fallbacks
  'III-16': 'Dilmil V-17 Makassar',
  'III-17': 'Dilmil V-19 Manado',
  'III-18': 'Dilmil V-20 Ambon',
  'III-19': 'Dilmil V-18 Kendari',
  'III-20': 'Dilmil V-21 Manokwari',
  'III-21': 'Dilmil V-22 Jayapura',
};

export function normalizeSatkerId(raw?: string | null): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  const upper = cleaned.toUpperCase();
  if (
    upper === 'DILMILTI_V' ||
    upper === 'DILMILTI V' ||
    upper === 'DILMILTI V MAKASSAR' ||
    upper === 'DILMILTI'
  ) {
    return 'DILMILTI_V';
  }
  const vMatch = upper.match(/(V-\d{2})/i);
  if (vMatch) {
    const code = vMatch[1].toUpperCase();
    if (SATKER_DISPLAY_MAP[code]) return code;
  }
  const iiiMatch = upper.match(/(III-\d{2})/i);
  if (iiiMatch) {
    const legacy = iiiMatch[1].toUpperCase();
    return SATKER_MIGRATION_MAP[legacy] || legacy;
  }
  for (const item of SATKER_MASTER_LIST) {
    if (upper.includes(item.id) || upper.includes(item.name.toUpperCase()) || upper.includes(item.shortName.toUpperCase())) {
      return item.id;
    }
  }
  return upper.replace(/\s+/g, '_');
}

export function formatSatkerDisplayName(satkerId?: string | null, unitBagian?: string | null): string {
  const norm = normalizeSatkerId(satkerId);
  if (norm && SATKER_DISPLAY_MAP[norm]) {
    return SATKER_DISPLAY_MAP[norm];
  }
  const text = `${satkerId || ''} ${unitBagian || ''}`;
  const normText = normalizeSatkerId(text);
  if (normText && SATKER_DISPLAY_MAP[normText]) {
    return SATKER_DISPLAY_MAP[normText];
  }
  if (unitBagian) return unitBagian;
  return 'Pengadilan Militer Tinggi V Makassar';
}
