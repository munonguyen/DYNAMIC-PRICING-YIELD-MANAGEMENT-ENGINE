export type HolidayThemeId =
  | 'new-year'
  | 'tet'
  | 'national'
  | 'christmas'
  | 'autumn'
  | 'blossom'
  | 'valentine';

export type HolidayMotifId =
  | 'crystal'
  | 'starburst'
  | 'lantern'
  | 'crest'
  | 'crescent'
  | 'petal'
  | 'diamond';

export interface HolidayDefinition {
  /** YYYY-MM-DD for fixed/lunar dates, or MM-DD for recurring solar dates. */
  key: string;
  nameVi: string;
  nameEn: string;
  shortVi: string;
  shortEn: string;
  categoryVi: string;
  categoryEn: string;
  motif: HolidayMotifId;
  theme: HolidayThemeId;
  isMajor?: boolean;
}

export interface HolidayThemeStyles {
  accentHex: string;
  headerBg: string;
  headerTopBar: string;
  plaqueBg: string;
  plaqueBorder: string;
  plaqueText: string;
  plaqueSubText: string;
  plaqueBar: string;
  columnTint: string;
  columnBorder: string;
  dateTileTop: string;
  dateTileBg: string;
  dateTileText: string;
  miniCellBg: string;
  miniCellBar: string;
  bannerClass: string;
}

export const HOLIDAY_THEMES: Record<HolidayThemeId, HolidayThemeStyles> = {
  christmas: {
    accentHex: '#0F6B5B',
    headerBg: 'bg-gradient-to-b from-[#EDF8F4] to-[#E2F3EC]',
    headerTopBar: 'bg-gradient-to-r from-[#0E4F41] via-[#17806B] to-[#991B1B]',
    plaqueBg: 'bg-gradient-to-br from-[#F2FBF8] to-[#E6F6F0]',
    plaqueBorder: 'border-[#A7DFD0]',
    plaqueText: 'text-[#0B463B]',
    plaqueSubText: 'text-[#2C6B5E]',
    plaqueBar: 'bg-gradient-to-b from-[#0F766E] to-[#991B1B]',
    columnTint: 'bg-gradient-to-b from-[#F2FBF8]/90 via-[#F8FDFA]/70 to-white',
    columnBorder: 'border-x-[#CBE8DF]',
    dateTileTop: 'bg-[#0F6B5B]',
    dateTileBg: 'bg-[#F0FAF6] border-[#BFE5D9]',
    dateTileText: 'text-[#0B463B]',
    miniCellBg: 'bg-[#E9F7F2] text-[#0B463B]',
    miniCellBar: 'bg-[#0F6B5B]',
    bannerClass:
      'border-[#1F5E4D] bg-gradient-to-r from-[#0E3F32] via-[#135342] to-[#5B1D24] text-white',
  },
  'new-year': {
    accentHex: '#B45309',
    headerBg: 'bg-gradient-to-b from-[#FDF9EC] to-[#FBF2D5]',
    headerTopBar: 'bg-gradient-to-r from-[#92400E] via-[#D97706] to-[#B45309]',
    plaqueBg: 'bg-gradient-to-br from-[#FFFDF4] to-[#FEF5D6]',
    plaqueBorder: 'border-[#EED28A]',
    plaqueText: 'text-[#6B3709]',
    plaqueSubText: 'text-[#925818]',
    plaqueBar: 'bg-gradient-to-b from-[#D97706] to-[#92400E]',
    columnTint: 'bg-gradient-to-b from-[#FFFDF2]/90 via-[#FFFDF8]/65 to-white',
    columnBorder: 'border-x-[#F0DFB0]',
    dateTileTop: 'bg-[#B45309]',
    dateTileBg: 'bg-[#FEF9E7] border-[#EED79B]',
    dateTileText: 'text-[#78350F]',
    miniCellBg: 'bg-[#FDF4D7] text-[#78350F]',
    miniCellBar: 'bg-[#C26A0A]',
    bannerClass:
      'border-[#3730A3] bg-gradient-to-r from-[#17203A] via-[#243258] to-[#784212] text-white',
  },
  tet: {
    accentHex: '#A61C28',
    headerBg: 'bg-gradient-to-b from-[#FDF2F2] to-[#FCE4E4]',
    headerTopBar: 'bg-gradient-to-r from-[#991B1B] via-[#D97706] to-[#991B1B]',
    plaqueBg: 'bg-gradient-to-br from-[#FFF5F5] to-[#FEE6E6]',
    plaqueBorder: 'border-[#F2B8B5]',
    plaqueText: 'text-[#7F1D1D]',
    plaqueSubText: 'text-[#9F3333]',
    plaqueBar: 'bg-gradient-to-b from-[#B91C1C] to-[#D97706]',
    columnTint: 'bg-gradient-to-b from-[#FFF6F6]/85 via-[#FFFBF5]/60 to-white',
    columnBorder: 'border-x-[#F3CBC9]',
    dateTileTop: 'bg-[#A61C28]',
    dateTileBg: 'bg-[#FEF2F2] border-[#F2C2C0]',
    dateTileText: 'text-[#7F1D1D]',
    miniCellBg: 'bg-[#FDE8E8] text-[#7F1D1D]',
    miniCellBar: 'bg-[#B91C1C]',
    bannerClass:
      'border-[#991B1B] bg-gradient-to-r from-[#6E141C] via-[#991B1B] to-[#8C4A0B] text-white',
  },
  national: {
    accentHex: '#9F1239',
    headerBg: 'bg-gradient-to-b from-[#FDF2F4] to-[#FCE5E9]',
    headerTopBar: 'bg-gradient-to-r from-[#9F1239] via-[#D97706] to-[#9F1239]',
    plaqueBg: 'bg-gradient-to-br from-[#FFF5F7] to-[#FDE7EC]',
    plaqueBorder: 'border-[#F0BBC6]',
    plaqueText: 'text-[#881337]',
    plaqueSubText: 'text-[#9F2B4C]',
    plaqueBar: 'bg-gradient-to-b from-[#BE123C] to-[#D97706]',
    columnTint: 'bg-gradient-to-b from-[#FFF5F7]/80 via-[#FFFDF8]/55 to-white',
    columnBorder: 'border-x-[#F2CCD5]',
    dateTileTop: 'bg-[#9F1239]',
    dateTileBg: 'bg-[#FFF1F3] border-[#F0C1CB]',
    dateTileText: 'text-[#881337]',
    miniCellBg: 'bg-[#FDE6EB] text-[#881337]',
    miniCellBar: 'bg-[#BE123C]',
    bannerClass:
      'border-[#9F1239] bg-gradient-to-r from-[#6B122A] via-[#9F1239] to-[#78350F] text-white',
  },
  autumn: {
    accentHex: '#9A3412',
    headerBg: 'bg-gradient-to-b from-[#FDF5EE] to-[#FAE8D8]',
    headerTopBar: 'bg-gradient-to-r from-[#9A3412] via-[#D97706] to-[#1E293B]',
    plaqueBg: 'bg-gradient-to-br from-[#FFF8F2] to-[#FCEBD9]',
    plaqueBorder: 'border-[#EBC39E]',
    plaqueText: 'text-[#7C2D12]',
    plaqueSubText: 'text-[#9A4B2B]',
    plaqueBar: 'bg-gradient-to-b from-[#C2410C] to-[#D97706]',
    columnTint: 'bg-gradient-to-b from-[#FFF8F2]/80 via-[#FFFDF8]/55 to-white',
    columnBorder: 'border-x-[#F0D3B8]',
    dateTileTop: 'bg-[#9A3412]',
    dateTileBg: 'bg-[#FFF5EC] border-[#EBCAA9]',
    dateTileText: 'text-[#7C2D12]',
    miniCellBg: 'bg-[#FDEBD8] text-[#7C2D12]',
    miniCellBar: 'bg-[#C2410C]',
    bannerClass:
      'border-[#9A3412] bg-gradient-to-r from-[#5A2110] via-[#8C3B14] to-[#1E293B] text-white',
  },
  blossom: {
    accentHex: '#9D174D',
    headerBg: 'bg-gradient-to-b from-[#FDF2F7] to-[#FAE5EF]',
    headerTopBar: 'bg-gradient-to-r from-[#9D174D] via-[#DB2777] to-[#9D174D]',
    plaqueBg: 'bg-gradient-to-br from-[#FFF5FA] to-[#FCE8F2]',
    plaqueBorder: 'border-[#EDBBD3]',
    plaqueText: 'text-[#831843]',
    plaqueSubText: 'text-[#9D305E]',
    plaqueBar: 'bg-gradient-to-b from-[#BE185D] to-[#DB2777]',
    columnTint: 'bg-gradient-to-b from-[#FFF5FA]/80 via-white to-white',
    columnBorder: 'border-x-[#F0CCE0]',
    dateTileTop: 'bg-[#9D174D]',
    dateTileBg: 'bg-[#FDF2F8] border-[#ECC1D6]',
    dateTileText: 'text-[#831843]',
    miniCellBg: 'bg-[#FCE7F3] text-[#831843]',
    miniCellBar: 'bg-[#BE185D]',
    bannerClass:
      'border-[#9D174D] bg-gradient-to-r from-[#661235] via-[#9D174D] to-[#6B2148] text-white',
  },
  valentine: {
    accentHex: '#9F1239',
    headerBg: 'bg-gradient-to-b from-[#FDF2F4] to-[#FCE4EA]',
    headerTopBar: 'bg-gradient-to-r from-[#9F1239] via-[#E11D48] to-[#9D174D]',
    plaqueBg: 'bg-gradient-to-br from-[#FFF5F7] to-[#FCE7ED]',
    plaqueBorder: 'border-[#F0BBC9]',
    plaqueText: 'text-[#881337]',
    plaqueSubText: 'text-[#9F2E4E]',
    plaqueBar: 'bg-gradient-to-b from-[#BE123C] to-[#E11D48]',
    columnTint: 'bg-gradient-to-b from-[#FFF5F7]/75 via-white to-white',
    columnBorder: 'border-x-[#F2CDD7]',
    dateTileTop: 'bg-[#9F1239]',
    dateTileBg: 'bg-[#FFF1F4] border-[#F0C1CE]',
    dateTileText: 'text-[#881337]',
    miniCellBg: 'bg-[#FDE6EC] text-[#881337]',
    miniCellBar: 'bg-[#BE123C]',
    bannerClass:
      'border-[#9F1239] bg-gradient-to-r from-[#6B122C] via-[#9F1239] to-[#7B1E42] text-white',
  },
};

/** Recurring solar holidays (MM-DD). */
const SOLAR_HOLIDAYS: readonly HolidayDefinition[] = [
  {
    key: '01-01',
    nameVi: 'Tết Dương lịch',
    nameEn: "New Year's Day",
    shortVi: 'Tết Dương lịch',
    shortEn: "New Year's Day",
    categoryVi: 'Nghỉ lễ Quốc gia',
    categoryEn: 'Public Holiday',
    motif: 'starburst',
    theme: 'new-year',
    isMajor: true,
  },
  {
    key: '02-14',
    nameVi: 'Lễ Tình Nhân',
    nameEn: "Valentine's Day",
    shortVi: 'Valentine',
    shortEn: 'Valentine',
    categoryVi: 'Sự kiện đặc biệt',
    categoryEn: 'Special Occasion',
    motif: 'diamond',
    theme: 'valentine',
  },
  {
    key: '03-08',
    nameVi: 'Quốc tế Phụ nữ',
    nameEn: "Women's Day",
    shortVi: 'Quốc tế Phụ nữ',
    shortEn: "Women's Day",
    categoryVi: 'Ngày kỷ niệm',
    categoryEn: 'Observance',
    motif: 'petal',
    theme: 'blossom',
  },
  {
    key: '04-30',
    nameVi: 'Ngày Giải phóng miền Nam',
    nameEn: 'Reunification Day',
    shortVi: 'Lễ 30/4',
    shortEn: 'Reunification',
    categoryVi: 'Nghỉ lễ Quốc gia',
    categoryEn: 'Public Holiday',
    motif: 'crest',
    theme: 'national',
    isMajor: true,
  },
  {
    key: '05-01',
    nameVi: 'Quốc tế Lao động',
    nameEn: 'International Labor Day',
    shortVi: 'Lễ 1/5',
    shortEn: 'Labor Day',
    categoryVi: 'Nghỉ lễ Quốc gia',
    categoryEn: 'Public Holiday',
    motif: 'crest',
    theme: 'national',
    isMajor: true,
  },
  {
    key: '09-02',
    nameVi: 'Quốc khánh Việt Nam',
    nameEn: 'Vietnam National Day',
    shortVi: 'Quốc khánh 2/9',
    shortEn: 'National Day',
    categoryVi: 'Nghỉ lễ Quốc gia',
    categoryEn: 'Public Holiday',
    motif: 'crest',
    theme: 'national',
    isMajor: true,
  },
  {
    key: '10-20',
    nameVi: 'Ngày Phụ nữ Việt Nam',
    nameEn: "Vietnamese Women's Day",
    shortVi: 'Phụ nữ VN 20/10',
    shortEn: "VN Women's Day",
    categoryVi: 'Ngày kỷ niệm',
    categoryEn: 'Observance',
    motif: 'petal',
    theme: 'blossom',
  },
  {
    key: '11-20',
    nameVi: 'Ngày Nhà giáo Việt Nam',
    nameEn: "Teachers' Day",
    shortVi: 'Nhà giáo VN',
    shortEn: "Teachers' Day",
    categoryVi: 'Ngày kỷ niệm',
    categoryEn: 'Observance',
    motif: 'petal',
    theme: 'blossom',
  },
  {
    key: '12-24',
    nameVi: 'Đêm Giáng sinh',
    nameEn: 'Christmas Eve',
    shortVi: 'Đêm Giáng sinh',
    shortEn: 'Christmas Eve',
    categoryVi: 'Mùa lễ hội',
    categoryEn: 'Festive Season',
    motif: 'crystal',
    theme: 'christmas',
    isMajor: true,
  },
  {
    key: '12-25',
    nameVi: 'Lễ Giáng sinh',
    nameEn: 'Christmas Day',
    shortVi: 'Lễ Giáng sinh',
    shortEn: 'Christmas Day',
    categoryVi: 'Mùa lễ hội',
    categoryEn: 'Festive Season',
    motif: 'crystal',
    theme: 'christmas',
    isMajor: true,
  },
  {
    key: '12-31',
    nameVi: 'Giao thừa Dương lịch',
    nameEn: "New Year's Eve",
    shortVi: 'Giao thừa DL',
    shortEn: "New Year's Eve",
    categoryVi: 'Lễ cuối năm',
    categoryEn: 'Year-End',
    motif: 'starburst',
    theme: 'new-year',
    isMajor: true,
  },
];

/** Exact Gregorian dates for Vietnamese lunar holidays (2026 - 2027). */
const LUNAR_EXACT_HOLIDAYS: readonly HolidayDefinition[] = [
  // 2026
  { key: '2026-02-16', nameVi: 'Giao thừa Tết Bính Ngọ', nameEn: 'Lunar New Year Eve', shortVi: 'Giao thừa ÂL', shortEn: 'Tết Eve', categoryVi: 'Tết Cổ truyền', categoryEn: 'Lunar Holiday', motif: 'lantern', theme: 'tet', isMajor: true },
  { key: '2026-02-17', nameVi: 'Mùng 1 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 1', shortVi: 'Mùng 1 Tết', shortEn: 'Tết Day 1', categoryVi: 'Nghỉ lễ Quốc gia', categoryEn: 'Public Holiday', motif: 'lantern', theme: 'tet', isMajor: true },
  { key: '2026-02-18', nameVi: 'Mùng 2 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 2', shortVi: 'Mùng 2 Tết', shortEn: 'Tết Day 2', categoryVi: 'Nghỉ lễ Quốc gia', categoryEn: 'Public Holiday', motif: 'lantern', theme: 'tet', isMajor: true },
  { key: '2026-02-19', nameVi: 'Mùng 3 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 3', shortVi: 'Mùng 3 Tết', shortEn: 'Tết Day 3', categoryVi: 'Nghỉ lễ Quốc gia', categoryEn: 'Public Holiday', motif: 'lantern', theme: 'tet', isMajor: true },
  { key: '2026-04-26', nameVi: 'Giỗ Tổ Hùng Vương', nameEn: "Hung Kings' Commemoration", shortVi: 'Giỗ Tổ Hùng Vương', shortEn: 'Hung Kings', categoryVi: 'Nghỉ lễ Quốc gia', categoryEn: 'Public Holiday', motif: 'crest', theme: 'tet', isMajor: true },
  { key: '2026-09-25', nameVi: 'Tết Trung Thu', nameEn: 'Mid-Autumn Festival', shortVi: 'Trung Thu', shortEn: 'Mid-Autumn', categoryVi: 'Lễ hội truyền thống', categoryEn: 'Cultural Festival', motif: 'crescent', theme: 'autumn', isMajor: true },
  // 2027
  { key: '2027-02-05', nameVi: 'Giao thừa Tết Đinh Mùi', nameEn: 'Lunar New Year Eve', shortVi: 'Giao thừa ÂL', shortEn: 'Tết Eve', categoryVi: 'Tết Cổ truyền', categoryEn: 'Lunar Holiday', motif: 'lantern', theme: 'tet', isMajor: true },
  { key: '2027-02-06', nameVi: 'Mùng 1 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 1', shortVi: 'Mùng 1 Tết', shortEn: 'Tết Day 1', categoryVi: 'Nghỉ lễ Quốc gia', categoryEn: 'Public Holiday', motif: 'lantern', theme: 'tet', isMajor: true },
  { key: '2027-02-07', nameVi: 'Mùng 2 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 2', shortVi: 'Mùng 2 Tết', shortEn: 'Tết Day 2', categoryVi: 'Nghỉ lễ Quốc gia', categoryEn: 'Public Holiday', motif: 'lantern', theme: 'tet', isMajor: true },
  { key: '2027-02-08', nameVi: 'Mùng 3 Tết Nguyên Đán', nameEn: 'Lunar New Year Day 3', shortVi: 'Mùng 3 Tết', shortEn: 'Tết Day 3', categoryVi: 'Nghỉ lễ Quốc gia', categoryEn: 'Public Holiday', motif: 'lantern', theme: 'tet', isMajor: true },
  { key: '2027-04-16', nameVi: 'Giỗ Tổ Hùng Vương', nameEn: "Hung Kings' Commemoration", shortVi: 'Giỗ Tổ Hùng Vương', shortEn: 'Hung Kings', categoryVi: 'Nghỉ lễ Quốc gia', categoryEn: 'Public Holiday', motif: 'crest', theme: 'tet', isMajor: true },
  { key: '2027-09-15', nameVi: 'Tết Trung Thu', nameEn: 'Mid-Autumn Festival', shortVi: 'Trung Thu', shortEn: 'Mid-Autumn', categoryVi: 'Lễ hội truyền thống', categoryEn: 'Cultural Festival', motif: 'crescent', theme: 'autumn', isMajor: true },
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

/** Exact whole-day difference between two YYYY-MM-DD calendar strings (`to - from`). */
export function daysBetweenCalendarDates(fromDay: string, toDay: string): number {
  const fromUtc = Date.parse(`${fromDay}T00:00:00Z`);
  const toUtc = Date.parse(`${toDay}T00:00:00Z`);
  if (!Number.isFinite(fromUtc) || !Number.isFinite(toUtc)) return 0;
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export interface UpcomingHolidayEntry {
  date: string;
  daysUntil: number;
  holiday: HolidayDefinition;
}

/** Lists the next `limit` upcoming major holidays starting from `fromDay` (YYYY-MM-DD). */
export function getUpcomingHolidays(fromDay: string, limit = 4): UpcomingHolidayEntry[] {
  const year = Number(fromDay.slice(0, 4)) || 2026;
  const candidates: Array<{ date: string; holiday: HolidayDefinition }> = [];

  for (const y of [year, year + 1]) {
    for (const h of SOLAR_HOLIDAYS) {
      if (!h.isMajor) continue;
      candidates.push({ date: `${y}-${h.key}`, holiday: h });
    }
  }
  for (const h of LUNAR_EXACT_HOLIDAYS) {
    if (
      h.key.endsWith('02-17') ||
      h.key.endsWith('02-06') ||
      h.key.endsWith('04-26') ||
      h.key.endsWith('04-16') ||
      h.key.endsWith('09-25') ||
      h.key.endsWith('09-15')
    ) {
      candidates.push({ date: h.key, holiday: h });
    }
  }

  return candidates
    .filter((entry) => entry.date >= fromDay)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit)
    .map((entry) => ({
      ...entry,
      daysUntil: daysBetweenCalendarDates(fromDay, entry.date),
    }));
}
