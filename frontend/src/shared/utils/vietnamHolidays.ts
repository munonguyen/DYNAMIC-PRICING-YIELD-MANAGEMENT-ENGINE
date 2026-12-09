export type HolidayThemeId =
  | 'new-year'
  | 'tet'
  | 'national'
  | 'christmas'
  | 'autumn'
  | 'blossom'
  | 'valentine';

export interface HolidayDefinition {
  /** YYYY-MM-DD for fixed/lunar dates, or MM-DD for recurring solar dates. */
  key: string;
  nameVi: string;
  nameEn: string;
  shortVi: string;
  shortEn: string;
  emoji: string;
  theme: HolidayThemeId;
  effect: 'snow' | 'sparkles' | 'petals' | 'stars';
  isMajor?: boolean;
}

export interface HolidayThemeStyles {
  headerBg: string;
  headerTopBar: string;
  badgeClass: string;
  columnTint: string;
  bannerClass: string;
  particleColor: string;
  particleGlyph: string;
}

export const HOLIDAY_THEMES: Record<HolidayThemeId, HolidayThemeStyles> = {
  christmas: {
    headerBg: 'bg-gradient-to-b from-[#E6FAF5] to-[#D1F5EB]',
    headerTopBar: 'bg-gradient-to-r from-[#0F766E] via-[#10B981] to-[#DC2626]',
    badgeClass: 'border-[#99F6E4] bg-[#CCFBF1] text-[#0F766E]',
    columnTint: 'bg-gradient-to-b from-[#F0FDFA]/85 via-[#F7FEFC]/60 to-[#FEF2F2]/35',
    bannerClass:
      'border-[#99F6E4] bg-gradient-to-r from-[#0F4C3A] via-[#145C46] to-[#7F1D1D] text-white',
    particleColor: '#0D9488',
    particleGlyph: '❄',
  },
  'new-year': {
    headerBg: 'bg-gradient-to-b from-[#FEF9E7] to-[#FEF3C7]',
    headerTopBar: 'bg-gradient-to-r from-[#F59E0B] via-[#FDE047] to-[#EA580C]',
    badgeClass: 'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]',
    columnTint: 'bg-gradient-to-b from-[#FFFBEB]/85 via-[#FFFDF5]/55 to-white',
    bannerClass:
      'border-[#FCD34D] bg-gradient-to-r from-[#1E1B4B] via-[#312E81] to-[#92400E] text-white',
    particleColor: '#D97706',
    particleGlyph: '✦',
  },
  tet: {
    headerBg: 'bg-gradient-to-b from-[#FEF2F2] to-[#FEE2E2]',
    headerTopBar: 'bg-gradient-to-r from-[#DC2626] via-[#F59E0B] to-[#DC2626]',
    badgeClass: 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]',
    columnTint: 'bg-gradient-to-b from-[#FEF2F2]/80 via-[#FFFBEB]/55 to-white',
    bannerClass:
      'border-[#FCA5A5] bg-gradient-to-r from-[#991B1B] via-[#B91C1C] to-[#B45309] text-white',
    particleColor: '#DC2626',
    particleGlyph: '✿',
  },
  national: {
    headerBg: 'bg-gradient-to-b from-[#FFF1F2] to-[#FFE4E6]',
    headerTopBar: 'bg-gradient-to-r from-[#DC2626] via-[#FACC15] to-[#DC2626]',
    badgeClass: 'border-[#FDA4AF] bg-[#FFE4E6] text-[#9F1239]',
    columnTint: 'bg-gradient-to-b from-[#FFF1F2]/75 via-[#FFFDF7]/50 to-white',
    bannerClass:
      'border-[#FDA4AF] bg-gradient-to-r from-[#991B1B] via-[#BE123C] to-[#92400E] text-white',
    particleColor: '#E11D48',
    particleGlyph: '★',
  },
  autumn: {
    headerBg: 'bg-gradient-to-b from-[#FFF7ED] to-[#FFEDD5]',
    headerTopBar: 'bg-gradient-to-r from-[#EA580C] via-[#FBBF24] to-[#7C2D12]',
    badgeClass: 'border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412]',
    columnTint: 'bg-gradient-to-b from-[#FFF7ED]/75 via-[#FFFBEB]/45 to-white',
    bannerClass:
      'border-[#FDBA74] bg-gradient-to-r from-[#7C2D12] via-[#B45309] to-[#1E293B] text-white',
    particleColor: '#EA580C',
    particleGlyph: '✦',
  },
  blossom: {
    headerBg: 'bg-gradient-to-b from-[#FDF2F8] to-[#FCE7F3]',
    headerTopBar: 'bg-gradient-to-r from-[#EC4899] via-[#F472B6] to-[#FB7185]',
    badgeClass: 'border-[#F9A8D4] bg-[#FCE7F3] text-[#9D174D]',
    columnTint: 'bg-gradient-to-b from-[#FDF2F8]/75 via-white to-white',
    bannerClass:
      'border-[#F9A8D4] bg-gradient-to-r from-[#831843] via-[#BE185D] to-[#9D174D] text-white',
    particleColor: '#EC4899',
    particleGlyph: '❀',
  },
  valentine: {
    headerBg: 'bg-gradient-to-b from-[#FFF1F2] to-[#FCE7F3]',
    headerTopBar: 'bg-gradient-to-r from-[#E11D48] via-[#FB7185] to-[#EC4899]',
    badgeClass: 'border-[#FDA4AF] bg-[#FFE4E6] text-[#9F1239]',
    columnTint: 'bg-gradient-to-b from-[#FFF1F2]/70 via-white to-white',
    bannerClass:
      'border-[#FDA4AF] bg-gradient-to-r from-[#881337] via-[#BE123C] to-[#9D174D] text-white',
    particleColor: '#E11D48',
    particleGlyph: '♥',
  },
};

/** Recurring solar holidays (MM-DD). */
const SOLAR_HOLIDAYS: readonly HolidayDefinition[] = [
  {
    key: '01-01',
    nameVi: 'Tết Dương lịch',
    nameEn: "New Year's Day",
    shortVi: 'Tết DL',
    shortEn: 'New Year',
    emoji: '🎆',
    theme: 'new-year',
    effect: 'sparkles',
    isMajor: true,
  },
  {
    key: '02-14',
    nameVi: 'Lễ Tình Nhân',
    nameEn: "Valentine's Day",
    shortVi: 'Valentine',
    shortEn: 'Valentine',
    emoji: '💝',
    theme: 'valentine',
    effect: 'petals',
  },
  {
    key: '03-08',
    nameVi: 'Quốc tế Phụ nữ',
    nameEn: "Women's Day",
    shortVi: '8/3',
    shortEn: "Women's Day",
    emoji: '💐',
    theme: 'blossom',
    effect: 'petals',
  },
  {
    key: '04-30',
    nameVi: 'Ngày Giải phóng miền Nam',
    nameEn: 'Reunification Day',
    shortVi: '30/4',
    shortEn: '30/4 Holiday',
    emoji: '🇻🇳',
    theme: 'national',
    effect: 'stars',
    isMajor: true,
  },
  {
    key: '05-01',
    nameVi: 'Quốc tế Lao động',
    nameEn: 'International Labor Day',
    shortVi: '1/5',
    shortEn: 'Labor Day',
    emoji: '🌟',
    theme: 'national',
    effect: 'stars',
    isMajor: true,
  },
  {
    key: '09-02',
    nameVi: 'Quốc khánh Việt Nam',
    nameEn: 'Vietnam National Day',
    shortVi: 'Quốc khánh',
    shortEn: 'National Day',
    emoji: '🇻🇳',
    theme: 'national',
    effect: 'stars',
    isMajor: true,
  },
  {
    key: '10-20',
    nameVi: 'Ngày Phụ nữ Việt Nam',
    nameEn: "Vietnamese Women's Day",
    shortVi: '20/10',
    shortEn: '20/10',
    emoji: '🌸',
    theme: 'blossom',
    effect: 'petals',
  },
  {
    key: '11-20',
    nameVi: 'Ngày Nhà giáo Việt Nam',
    nameEn: "Teachers' Day",
    shortVi: '20/11',
    shortEn: "Teachers' Day",
    emoji: '🌺',
    theme: 'blossom',
    effect: 'petals',
  },
  {
    key: '12-24',
    nameVi: 'Đêm Giáng sinh',
    nameEn: 'Christmas Eve',
    shortVi: 'Giáng sinh',
    shortEn: 'Xmas Eve',
    emoji: '🎄',
    theme: 'christmas',
    effect: 'snow',
    isMajor: true,
  },
  {
    key: '12-25',
    nameVi: 'Lễ Giáng sinh',
    nameEn: 'Christmas Day',
    shortVi: 'Giáng sinh',
    shortEn: 'Christmas',
    emoji: '🎅',
    theme: 'christmas',
    effect: 'snow',
    isMajor: true,
  },
  {
    key: '12-31',
    nameVi: 'Đêm Giao thừa Dương lịch',
    nameEn: "New Year's Eve",
    shortVi: 'Giao thừa',
    shortEn: 'NYE',
    emoji: '✨',
    theme: 'new-year',
    effect: 'sparkles',
    isMajor: true,
  },
];

/** Exact Gregorian dates for Vietnamese lunar holidays (2025 - 2028). */
const LUNAR_EXACT_HOLIDAYS: readonly HolidayDefinition[] = [
  // 2026
  { key: '2026-02-16', nameVi: 'Giao thừa Tết Bính Ngọ', nameEn: 'Lunar New Year Eve', shortVi: 'Tết ÂL', shortEn: 'Tết Eve', emoji: '🧧', theme: 'tet', effect: 'petals', isMajor: true },
  { key: '2026-02-17', nameVi: 'Mùng 1 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 1', shortVi: 'Mùng 1 Tết', shortEn: 'Tết Day 1', emoji: '🧧', theme: 'tet', effect: 'petals', isMajor: true },
  { key: '2026-02-18', nameVi: 'Mùng 2 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 2', shortVi: 'Mùng 2 Tết', shortEn: 'Tết Day 2', emoji: '🏮', theme: 'tet', effect: 'petals', isMajor: true },
  { key: '2026-02-19', nameVi: 'Mùng 3 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 3', shortVi: 'Mùng 3 Tết', shortEn: 'Tết Day 3', emoji: '🧧', theme: 'tet', effect: 'petals', isMajor: true },
  { key: '2026-04-26', nameVi: 'Giỗ Tổ Hùng Vương', nameEn: "Hung Kings' Commemoration", shortVi: 'Giỗ Tổ', shortEn: 'Hung Kings', emoji: '🏮', theme: 'tet', effect: 'stars', isMajor: true },
  { key: '2026-09-25', nameVi: 'Tết Trung Thu', nameEn: 'Mid-Autumn Festival', shortVi: 'Trung Thu', shortEn: 'Mid-Autumn', emoji: '🌕', theme: 'autumn', effect: 'sparkles', isMajor: true },
  // 2027
  { key: '2027-02-05', nameVi: 'Giao thừa Tết Đinh Mùi', nameEn: 'Lunar New Year Eve', shortVi: 'Tết ÂL', shortEn: 'Tết Eve', emoji: '🧧', theme: 'tet', effect: 'petals', isMajor: true },
  { key: '2027-02-06', nameVi: 'Mùng 1 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 1', shortVi: 'Mùng 1 Tết', shortEn: 'Tết Day 1', emoji: '🧧', theme: 'tet', effect: 'petals', isMajor: true },
  { key: '2027-02-07', nameVi: 'Mùng 2 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 2', shortVi: 'Mùng 2 Tết', shortEn: 'Tết Day 2', emoji: '🏮', theme: 'tet', effect: 'petals', isMajor: true },
  { key: '2027-02-08', nameVi: 'Mùng 3 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 3', shortVi: 'Mùng 3 Tết', shortEn: 'Tết Day 3', emoji: '🧧', theme: 'tet', effect: 'petals', isMajor: true },
  { key: '2027-04-16', nameVi: 'Giỗ Tổ Hùng Vương', nameEn: "Hung Kings' Commemoration", shortVi: 'Giỗ Tổ', shortEn: 'Hung Kings', emoji: '🏮', theme: 'tet', effect: 'stars', isMajor: true },
  { key: '2027-09-15', nameVi: 'Tết Trung Thu', nameEn: 'Mid-Autumn Festival', shortVi: 'Trung Thu', shortEn: 'Mid-Autumn', emoji: '🌕', theme: 'autumn', effect: 'sparkles', isMajor: true },
];

const EXACT_MAP = new Map(LUNAR_EXACT_HOLIDAYS.map((h) => [h.key, h]));
const SOLAR_MAP = new Map(SOLAR_HOLIDAYS.map((h) => [h.key, h]));

/** Looks up a Vietnam / international holiday for a YYYY-MM-DD date string. */
export function getHolidayForDate(dayStr: string): HolidayDefinition | null {
  if (!dayStr || dayStr.length < 10) return null;
  const exact = EXACT_MAP.get(dayStr);
  if (exact) return exact;
  const mmdd = dayStr.slice(5, 10);
  return SOLAR_MAP.get(mmdd) ?? null;
}

export interface UpcomingHolidayEntry {
  date: string;
  holiday: HolidayDefinition;
}

/** Lists the next `limit` upcoming major holidays starting from `fromDay` (YYYY-MM-DD). */
export function getUpcomingHolidays(fromDay: string, limit = 4): UpcomingHolidayEntry[] {
  const year = Number(fromDay.slice(0, 4)) || 2026;
  const candidates: UpcomingHolidayEntry[] = [];

  for (const y of [year, year + 1]) {
    for (const h of SOLAR_HOLIDAYS) {
      if (!h.isMajor) continue;
      candidates.push({ date: `${y}-${h.key}`, holiday: h });
    }
  }
  for (const h of LUNAR_EXACT_HOLIDAYS) {
    if (h.key.endsWith('02-17') || h.key.endsWith('02-06') || h.key.endsWith('04-26') || h.key.endsWith('04-16') || h.key.endsWith('09-25') || h.key.endsWith('09-15')) {
      candidates.push({ date: h.key, holiday: h });
    }
  }

  return candidates
    .filter((entry) => entry.date >= fromDay)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit);
}
