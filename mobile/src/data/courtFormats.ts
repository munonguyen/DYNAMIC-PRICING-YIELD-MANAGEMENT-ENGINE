export interface CourtFormatOption {
  code: string;
  sportCode: string;
  labelVi: string;
  labelEn: string;
  playersPerSide: number;
  simultaneousPlayers: number;
}

export interface CourtPlayProfile {
  groupId: string;
  sportCode: string;
  version: number;
  configured: boolean;
  formatCodes: string[];
  formats: CourtFormatOption[];
  simultaneousPlayerCounts: number[];
}

export const COURT_FORMATS: readonly CourtFormatOption[] = [
  {
    code: 'FOOTBALL_5',
    sportCode: 'FOOTBALL',
    labelVi: 'Sân 5 người/đội',
    labelEn: '5-a-side pitch',
    playersPerSide: 5,
    simultaneousPlayers: 10,
  },
  {
    code: 'FOOTBALL_7',
    sportCode: 'FOOTBALL',
    labelVi: 'Sân 7 người/đội',
    labelEn: '7-a-side pitch',
    playersPerSide: 7,
    simultaneousPlayers: 14,
  },
  {
    code: 'FOOTBALL_11',
    sportCode: 'FOOTBALL',
    labelVi: 'Sân 11 người/đội',
    labelEn: '11-a-side pitch',
    playersPerSide: 11,
    simultaneousPlayers: 22,
  },
  {
    code: 'PICKLEBALL_SINGLES',
    sportCode: 'PICKLEBALL',
    labelVi: 'Đánh đơn',
    labelEn: 'Singles',
    playersPerSide: 1,
    simultaneousPlayers: 2,
  },
  {
    code: 'PICKLEBALL_DOUBLES',
    sportCode: 'PICKLEBALL',
    labelVi: 'Đánh đôi',
    labelEn: 'Doubles',
    playersPerSide: 2,
    simultaneousPlayers: 4,
  },
  {
    code: 'BADMINTON_SINGLES',
    sportCode: 'BADMINTON',
    labelVi: 'Đánh đơn',
    labelEn: 'Singles',
    playersPerSide: 1,
    simultaneousPlayers: 2,
  },
  {
    code: 'BADMINTON_DOUBLES',
    sportCode: 'BADMINTON',
    labelVi: 'Đánh đôi',
    labelEn: 'Doubles',
    playersPerSide: 2,
    simultaneousPlayers: 4,
  },
  {
    code: 'TENNIS_SINGLES',
    sportCode: 'TENNIS',
    labelVi: 'Đánh đơn',
    labelEn: 'Singles',
    playersPerSide: 1,
    simultaneousPlayers: 2,
  },
  {
    code: 'TENNIS_DOUBLES',
    sportCode: 'TENNIS',
    labelVi: 'Đánh đôi',
    labelEn: 'Doubles',
    playersPerSide: 2,
    simultaneousPlayers: 4,
  },
  {
    code: 'BASKETBALL_3X3',
    sportCode: 'BASKETBALL',
    labelVi: 'Nửa sân · 3×3',
    labelEn: 'Half court · 3×3',
    playersPerSide: 3,
    simultaneousPlayers: 6,
  },
  {
    code: 'BASKETBALL_5X5',
    sportCode: 'BASKETBALL',
    labelVi: 'Toàn sân · 5×5',
    labelEn: 'Full court · 5×5',
    playersPerSide: 5,
    simultaneousPlayers: 10,
  },
];

export function formatsForSport(sportCode?: string): CourtFormatOption[] {
  const code = (sportCode ?? '').trim().toUpperCase();
  return COURT_FORMATS.filter((f) => f.sportCode === code).sort(
    (a, b) => a.simultaneousPlayers - b.simultaneousPlayers
  );
}

export function courtFormatLabel(f: CourtFormatOption, language: string): string {
  return language.toLowerCase().startsWith('en') ? f.labelEn : f.labelVi;
}

export function sportFormatBriefLabel(f: CourtFormatOption, language: string): string {
  const isEn = language.toLowerCase().startsWith('en');
  return `${courtFormatLabel(f, language)} (${f.simultaneousPlayers}${isEn ? 'p' : 'ng'})`;
}

export function sportCapacitySummary(sportCode?: string, language = 'vi'): string {
  const list = formatsForSport(sportCode);
  if (!list.length) return '';
  const counts = Array.from(new Set(list.map((f) => f.simultaneousPlayers))).sort((a, b) => a - b);
  const unit = language.toLowerCase().startsWith('en') ? 'players/court' : 'người/sân';
  return `${counts.join(' / ')} ${unit}`;
}
