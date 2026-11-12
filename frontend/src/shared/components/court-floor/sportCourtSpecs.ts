import type { CourtFloorPlacement, CourtFloorUnit, FloorLandmark } from '@shared/types/marketplace';

export interface CourtSubtypeSpec {
  code: string;
  shortTag: string;
  name: string;
  description: string;
  widthCm: number;
  lengthCm: number;
  recommendedSurface: string;
  defaultTier?: string;
}

export interface LandPlotPreset {
  id: string;
  label: string;
  widthCm: number;
  lengthCm: number;
  hint: string;
}

export interface CourtTierOption {
  code: 'VIP' | 'FRONT' | 'STANDARD' | 'CORNER';
  label: string;
  badge: string;
  defaultZoneName: string;
}

export const COURT_TIER_OPTIONS: CourtTierOption[] = [
  { code: 'VIP', label: 'Sân Trung Tâm VIP', badge: 'VIP', defaultZoneName: 'Khu VIP Trung tâm' },
  { code: 'FRONT', label: 'Mặt tiền · Gần lễ tân', badge: 'Gần cửa', defaultZoneName: 'Khu A · Mặt tiền' },
  { code: 'STANDARD', label: 'Sân Tiêu Chuẩn', badge: 'Tiêu chuẩn', defaultZoneName: 'Khu B · Tiêu chuẩn' },
  { code: 'CORNER', label: 'Sân Góc / Yên tĩnh', badge: 'Góc riêng', defaultZoneName: 'Khu C · Yên tĩnh' },
];

const SPORT_SUBTYPES: Record<string, CourtSubtypeSpec[]> = {
  PICKLEBALL: [
    {
      code: 'PICKLEBALL_STD',
      shortTag: 'PB Chuẩn',
      name: 'Pickleball Tiêu chuẩn (USAPA + Biên)',
      description: 'Mặt sân 6.1×13.4m kèm hành lang chạy biên tổng 8×16m',
      widthCm: 800,
      lengthCm: 1600,
      recommendedSurface: 'Acrylic Cushion 7 lớp USAPA',
    },
    {
      code: 'PICKLEBALL_VIP',
      shortTag: 'PB VIP',
      name: 'Pickleball Show Court VIP',
      description: 'Biên rộng thi đấu & khu ghế ngồi hai bên (9.5×18m)',
      widthCm: 950,
      lengthCm: 1800,
      recommendedSurface: 'Acrylic Pro 9 lớp thi đấu',
      defaultTier: 'VIP',
    },
    {
      code: 'PICKLEBALL_COMPACT',
      shortTag: 'PB Gọn',
      name: 'Pickleball Gọn / Luyện tập',
      description: 'Tối ưu đất hẹp (7×14.5m)',
      widthCm: 700,
      lengthCm: 1450,
      recommendedSurface: 'Sơn thể thao chống trượt',
    },
  ],
  BADMINTON: [
    {
      code: 'BADMINTON_BWF',
      shortTag: 'BWF Đôi',
      name: 'Cầu lông Đôi Tiêu chuẩn BWF',
      description: 'Sân 6.1×13.4m kèm khoảng lùi 7.5×15m',
      widthCm: 750,
      lengthCm: 1500,
      recommendedSurface: 'Thảm PVC BWF 5mm chống trượt',
    },
    {
      code: 'BADMINTON_VIP',
      shortTag: 'BWF Pro',
      name: 'Cầu lông Thi đấu Thảm 5.5mm',
      description: 'Sân rộng có hành lang an toàn lớn (8.5×16m)',
      widthCm: 850,
      lengthCm: 1600,
      recommendedSurface: 'Thảm Yonex Pro 5.5mm',
      defaultTier: 'VIP',
    },
  ],
  TENNIS: [
    {
      code: 'TENNIS_ITF',
      shortTag: 'ITF Đôi',
      name: 'Tennis Tiêu chuẩn ITF (Full biên)',
      description: 'Ô vạch 10.97×23.77m + biên an toàn 17×34m',
      widthCm: 1700,
      lengthCm: 3400,
      recommendedSurface: 'Sân cứng Acrylic ITF Category 3',
    },
    {
      code: 'TENNIS_COMPACT',
      shortTag: 'Tennis Gọn',
      name: 'Tennis Gọn / Luyện tập',
      description: 'Phù hợp cụm đất nội đô (14×28m)',
      widthCm: 1400,
      lengthCm: 2800,
      recommendedSurface: 'Acrylic 6 lớp',
    },
  ],
  FOOTBALL: [
    {
      code: 'FOOTBALL_5V5',
      shortTag: 'Sân 5v5',
      name: 'Bóng đá Mini 5 người (Cỏ 50mm)',
      description: 'Kích thước chuẩn 20×40m cho đội 5v5',
      widthCm: 2000,
      lengthCm: 4000,
      recommendedSurface: 'Cỏ nhân tạo 50mm hạt cao su',
    },
    {
      code: 'FOOTBALL_7V7',
      shortTag: 'Sân 7v7',
      name: 'Bóng đá 7 người (Sân Trung)',
      description: 'Sân 30×50m chuẩn đá giải phong trào 7v7',
      widthCm: 3000,
      lengthCm: 5000,
      recommendedSurface: 'Cỏ FIFA Quality 55mm',
      defaultTier: 'VIP',
    },
    {
      code: 'FOOTBALL_FUTSAL',
      shortTag: 'Futsal',
      name: 'Sân Futsal Trong nhà',
      description: 'Mặt sàn 20×38m chuyên bóng đá kỹ thuật',
      widthCm: 2000,
      lengthCm: 3800,
      recommendedSurface: 'Sàn gỗ / Polycarbonate thể thao',
    },
    {
      code: 'FOOTBALL_11V11',
      shortTag: 'Sân 11v11',
      name: 'Bóng đá 11 người (Sân Lớn)',
      description: 'Kích thước sân lớn 68×105m',
      widthCm: 6800,
      lengthCm: 10500,
      recommendedSurface: 'Cỏ FIFA Pro 60mm',
      defaultTier: 'VIP',
    },
  ],
  BASKETBALL: [
    {
      code: 'BASKETBALL_5V5',
      shortTag: '5v5 Full',
      name: 'Bóng rổ 5v5 Toàn sân (FIBA)',
      description: 'Hai rổ đối diện chuẩn 15×28m',
      widthCm: 1500,
      lengthCm: 2800,
      recommendedSurface: 'Sàn gỗ Maple / Silicone PU 8mm',
    },
    {
      code: 'BASKETBALL_3X3',
      shortTag: '3x3 Nửa sân',
      name: 'Bóng rổ 3x3 Half-Court',
      description: 'Sân 1 rổ chuẩn thi đấu 3x3 (15×11m)',
      widthCm: 1500,
      lengthCm: 1100,
      recommendedSurface: 'Sàn module ngoài trời chống trượt',
    },
  ],
};

const GENERIC_SUBTYPES: CourtSubtypeSpec[] = [
  {
    code: 'CUSTOM_STD',
    shortTag: 'Tiêu chuẩn',
    name: 'Sân Tiêu chuẩn',
    description: 'Kích thước cân đối phổ thông (8×16m)',
    widthCm: 800,
    lengthCm: 1600,
    recommendedSurface: 'Mặt sân tổng hợp chuyên dụng',
  },
  {
    code: 'CUSTOM_VIP',
    shortTag: 'Show VIP',
    name: 'Sân Trung Tâm VIP',
    description: 'Không gian biên rộng hơn (10×18m)',
    widthCm: 1000,
    lengthCm: 1800,
    recommendedSurface: 'Mặt sân thi đấu cao cấp',
    defaultTier: 'VIP',
  },
  {
    code: 'CUSTOM_MINI',
    shortTag: 'Sân Gọn',
    name: 'Sân Gọn / Luyện tập',
    description: 'Kích thước gọn cho góc đất (7×14m)',
    widthCm: 700,
    lengthCm: 1400,
    recommendedSurface: 'Sơn chuyên dụng',
  },
];

export function getCourtSubtypesForSport(sportCode?: string): CourtSubtypeSpec[] {
  const code = (sportCode ?? '').toUpperCase();
  return SPORT_SUBTYPES[code] ?? GENERIC_SUBTYPES;
}

export function findCourtSubtypeSpec(sportCode?: string, subtypeCode?: string | null): CourtSubtypeSpec {
  const list = getCourtSubtypesForSport(sportCode);
  return list.find((item) => item.code === subtypeCode) ?? list[0];
}

export function getLandPlotPresets(sportCode?: string): LandPlotPreset[] {
  const code = (sportCode ?? '').toUpperCase();
  if (code === 'FOOTBALL') {
    return [
      { id: 'fb-sm', label: 'Đất 2 sân 5v5 (46×48m)', widthCm: 4600, lengthCm: 4800, hint: '2.208 m²' },
      { id: 'fb-mix', label: 'Đất ghép 7v7 + 5v5 (58×56m)', widthCm: 5800, lengthCm: 5600, hint: '3.248 m²' },
      { id: 'fb-lg', label: 'Tổ hợp 4–6 sân (72×95m)', widthCm: 7200, lengthCm: 9500, hint: '6.840 m²' },
    ];
  }
  if (code === 'TENNIS') {
    return [
      { id: 'tn-2', label: 'Đất 2 sân Tennis (38×38m)', widthCm: 3800, lengthCm: 3800, hint: '1.444 m²' },
      { id: 'tn-4', label: 'Đất 4 sân Tennis (40×74m)', widthCm: 4000, lengthCm: 7400, hint: '2.960 m²' },
    ];
  }
  if (code === 'BASKETBALL') {
    return [
      { id: 'bk-2', label: 'Đất 2 sân 5v5 / 4 sân 3x3 (34×34m)', widthCm: 3400, lengthCm: 3400, hint: '1.156 m²' },
      { id: 'bk-4', label: 'Nhà thi đấu lớn (42×64m)', widthCm: 4200, lengthCm: 6400, hint: '2.688 m²' },
    ];
  }
  return [
    { id: 'std-4', label: 'Lô vừa 4–6 sân (28×36m)', widthCm: 2800, lengthCm: 3600, hint: '1.008 m²' },
    { id: 'std-10', label: 'Nhà vòm 8–12 sân (38×54m)', widthCm: 3800, lengthCm: 5400, hint: '2.052 m²' },
    { id: 'std-16', label: 'Tổ hợp lớn 12–16 sân (46×72m)', widthCm: 4600, lengthCm: 7200, hint: '3.312 m²' },
  ];
}

export function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  al: number,
  bx: number,
  by: number,
  bw: number,
  bl: number
): boolean {
  return ax < bx + bw && bx < ax + aw && ay < by + bl && by < ay + al;
}

/**
 * Computes a spacious, non-overlapping initial land plot (in cm) for `count` courts
 * with header room for an entrance / reception band at the top.
 */
export function computeRecommendedPlotSize(
  count: number,
  sampleWidthCm: number,
  sampleLengthCm: number,
  gapCm = 140,
  headerOffsetCm = 260
): { widthCm: number; lengthCm: number; cols: number; rows: number } {
  const safeCount = Math.max(1, count);
  const cols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(safeCount * 1.35))));
  const rows = Math.max(1, Math.ceil(safeCount / cols));
  const rawW = 140 + cols * sampleWidthCm + Math.max(0, cols - 1) * gapCm + 140;
  const rawL = headerOffsetCm + rows * sampleLengthCm + Math.max(0, rows - 1) * gapCm + 140;
  return {
    cols,
    rows,
    widthCm: Math.min(50_000, Math.max(2400, Math.ceil(rawW / 100) * 100)),
    lengthCm: Math.min(50_000, Math.max(2400, Math.ceil(rawL / 100) * 100)),
  };
}

/**
 * Packs heterogeneous small courts onto the declared land plot while steering clear of
 * any OBSTACLE / void landmarks (columns, sloped walls, trees, walkways).
 * Never falls back to overlapping stack coordinates; grows vertically down to 500 m if needed.
 */
export function smartPackPlacements(
  units: CourtFloorUnit[],
  existing: CourtFloorPlacement[],
  landWidthCm: number,
  landLengthCm: number,
  landmarks: FloorLandmark[] = [],
  sportCode?: string,
  gapCm = 120,
  options?: { preserveExisting?: boolean }
): CourtFloorPlacement[] {
  const prevMap = new Map(existing.map((p) => [p.unitId, p]));
  const defaultSpec = findCourtSubtypeSpec(sportCode);
  const blockedZones = landmarks.filter(
    (lm) => lm.type === 'OBSTACLE' || lm.type === 'RECEPTION' || lm.type === 'ENTRANCE'
  );
  const entranceBottom = blockedZones
    .filter((lm) => lm.yCm < 450 && lm.type !== 'OBSTACLE')
    .reduce((max, lm) => Math.max(max, lm.yCm + lm.lengthCm), 0);

  const startY = Math.max(120, entranceBottom + 100);
  const scanWidthCm = Math.min(
    50_000,
    Math.max(landWidthCm, defaultSpec.widthCm + 240)
  );

  const placed: CourtFloorPlacement[] = [];
  const toPack: CourtFloorUnit[] = [];

  if (options?.preserveExisting) {
    for (const unit of units) {
      const prev = prevMap.get(unit.id);
      if (
        prev &&
        prev.xCm >= 0 &&
        prev.yCm >= 0 &&
        prev.widthCm >= 100 &&
        prev.lengthCm >= 100 &&
        prev.xCm + prev.widthCm <= scanWidthCm &&
        !placed.some((c) =>
          rectsOverlap(prev.xCm, prev.yCm, prev.widthCm, prev.lengthCm, c.xCm, c.yCm, c.widthCm, c.lengthCm)
        ) &&
        !blockedZones.some((b) =>
          rectsOverlap(prev.xCm, prev.yCm, prev.widthCm, prev.lengthCm, b.xCm, b.yCm, b.widthCm, b.lengthCm)
        )
      ) {
        placed.push(prev);
      } else {
        toPack.push(unit);
      }
    }
  } else {
    toPack.push(...units);
  }

  const stepCm = 100;

  for (const unit of toPack) {
    const prev = prevMap.get(unit.id);
    const w = prev?.widthCm && prev.widthCm >= 100 ? prev.widthCm : defaultSpec.widthCm;
    const l = prev?.lengthCm && prev.lengthCm >= 100 ? prev.lengthCm : defaultSpec.lengthCm;
    const effWidth = Math.min(50_000, Math.max(scanWidthCm, w + 200));

    let chosenX = 100;
    let chosenY = startY;
    let found = false;
    const maxY = 50_000 - l;

    for (let y = startY; y <= maxY && !found; y += stepCm) {
      for (let x = 100; x + w <= effWidth - 60 && !found; x += stepCm) {
        const hitsCourt = placed.some((c) =>
          rectsOverlap(x - gapCm / 2, y - gapCm / 2, w + gapCm, l + gapCm, c.xCm, c.yCm, c.widthCm, c.lengthCm)
        );
        if (hitsCourt) continue;
        const hitsBlocked = blockedZones.some((b) =>
          rectsOverlap(x, y, w, l, b.xCm, b.yCm, b.widthCm, b.lengthCm)
        );
        if (!hitsBlocked) {
          chosenX = x;
          chosenY = y;
          found = true;
        }
      }
    }

    if (!found) {
      const bottomMost = placed.reduce((max, c) => Math.max(max, c.yCm + c.lengthCm), startY);
      chosenX = 100;
      chosenY = Math.min(maxY, bottomMost + gapCm);
    }

    const defaultLabel = prev?.label ?? unit.unitNumber.replace(/^SAN[_ -]?(\d+)$/i, 'Sân $1');
    const usedLabels = new Set(placed.map((c) => c.label.trim().toLocaleLowerCase('vi')));
    const uniqueLabel = usedLabels.has(defaultLabel.trim().toLocaleLowerCase('vi'))
      ? unit.unitNumber
      : defaultLabel;

    placed.push({
      unitId: unit.id,
      label: uniqueLabel,
      xCm: chosenX,
      yCm: chosenY,
      widthCm: w,
      lengthCm: l,
      zoneName: prev?.zoneName,
      surfaceSpec: prev?.surfaceSpec ?? defaultSpec.recommendedSurface,
      features: prev?.features,
      positionNote: prev?.positionNote,
      courtType: prev?.courtType ?? defaultSpec.code,
      tier: prev?.tier ?? (defaultSpec.defaultTier ?? 'STANDARD'),
      rotationDeg: prev?.rotationDeg ?? 0,
    });
  }

  const orderIndex = new Map(units.map((u, idx) => [u.id, idx]));
  return placed.sort((a, b) => (orderIndex.get(a.unitId) ?? 0) - (orderIndex.get(b.unitId) ?? 0));
}

