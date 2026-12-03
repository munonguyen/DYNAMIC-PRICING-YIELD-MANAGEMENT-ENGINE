import i18n, { getCurrentLanguage } from '@shared/i18n';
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

function makeTierOption(code: CourtTierOption['code']): CourtTierOption {
  return {
    code,
    get label() {
      return i18n.t(`sharedExtra.courtSpecs.tiers.${code}.label`);
    },
    get badge() {
      return i18n.t(`sharedExtra.courtSpecs.tiers.${code}.badge`);
    },
    get defaultZoneName() {
      return i18n.t(`sharedExtra.courtSpecs.tiers.${code}.defaultZoneName`);
    },
  };
}

function makeSubtypeSpec(
  code: string,
  widthCm: number,
  lengthCm: number,
  defaultTier?: string
): CourtSubtypeSpec {
  return {
    code,
    get shortTag() {
      return i18n.t(`sharedExtra.courtSpecs.subtypes.${code}.shortTag`);
    },
    get name() {
      return i18n.t(`sharedExtra.courtSpecs.subtypes.${code}.name`);
    },
    get description() {
      return i18n.t(`sharedExtra.courtSpecs.subtypes.${code}.description`);
    },
    widthCm,
    lengthCm,
    get recommendedSurface() {
      return i18n.t(`sharedExtra.courtSpecs.subtypes.${code}.recommendedSurface`);
    },
    ...(defaultTier ? { defaultTier } : {}),
  };
}

export const COURT_TIER_OPTIONS: CourtTierOption[] = [
  makeTierOption('VIP'),
  makeTierOption('FRONT'),
  makeTierOption('STANDARD'),
  makeTierOption('CORNER'),
];

const SPORT_SUBTYPES: Record<string, CourtSubtypeSpec[]> = {
  PICKLEBALL: [
    makeSubtypeSpec('PICKLEBALL_STD', 800, 1600),
    makeSubtypeSpec('PICKLEBALL_VIP', 950, 1800, 'VIP'),
    makeSubtypeSpec('PICKLEBALL_COMPACT', 700, 1450),
  ],
  BADMINTON: [
    makeSubtypeSpec('BADMINTON_BWF', 750, 1500),
    makeSubtypeSpec('BADMINTON_VIP', 850, 1600, 'VIP'),
  ],
  TENNIS: [
    makeSubtypeSpec('TENNIS_ITF', 1700, 3400),
    makeSubtypeSpec('TENNIS_COMPACT', 1400, 2800),
  ],
  FOOTBALL: [
    makeSubtypeSpec('FOOTBALL_5V5', 2000, 4000),
    makeSubtypeSpec('FOOTBALL_7V7', 3000, 5000, 'VIP'),
    makeSubtypeSpec('FOOTBALL_FUTSAL', 2000, 3800),
    makeSubtypeSpec('FOOTBALL_11V11', 6800, 10500, 'VIP'),
  ],
  BASKETBALL: [
    makeSubtypeSpec('BASKETBALL_5V5', 1500, 2800),
    makeSubtypeSpec('BASKETBALL_3X3', 1500, 1100),
  ],
};

const GENERIC_SUBTYPES: CourtSubtypeSpec[] = [
  makeSubtypeSpec('CUSTOM_STD', 800, 1600),
  makeSubtypeSpec('CUSTOM_VIP', 1000, 1800, 'VIP'),
  makeSubtypeSpec('CUSTOM_MINI', 700, 1400),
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
      { id: 'fb-sm', label: i18n.t('sharedExtra.courtSpecs.plotPresets.fbSm'), widthCm: 4600, lengthCm: 4800, hint: '2.208 m²' },
      { id: 'fb-mix', label: i18n.t('sharedExtra.courtSpecs.plotPresets.fbMix'), widthCm: 5800, lengthCm: 5600, hint: '3.248 m²' },
      { id: 'fb-lg', label: i18n.t('sharedExtra.courtSpecs.plotPresets.fbLg'), widthCm: 7200, lengthCm: 9500, hint: '6.840 m²' },
    ];
  }
  if (code === 'TENNIS') {
    return [
      { id: 'tn-2', label: i18n.t('sharedExtra.courtSpecs.plotPresets.tn2'), widthCm: 3800, lengthCm: 3800, hint: '1.444 m²' },
      { id: 'tn-4', label: i18n.t('sharedExtra.courtSpecs.plotPresets.tn4'), widthCm: 4000, lengthCm: 7400, hint: '2.960 m²' },
    ];
  }
  if (code === 'BASKETBALL') {
    return [
      { id: 'bk-2', label: i18n.t('sharedExtra.courtSpecs.plotPresets.bk2'), widthCm: 3400, lengthCm: 3400, hint: '1.156 m²' },
      { id: 'bk-4', label: i18n.t('sharedExtra.courtSpecs.plotPresets.bk4'), widthCm: 4200, lengthCm: 6400, hint: '2.688 m²' },
    ];
  }
  return [
    { id: 'std-4', label: i18n.t('sharedExtra.courtSpecs.plotPresets.std4'), widthCm: 2800, lengthCm: 3600, hint: '1.008 m²' },
    { id: 'std-10', label: i18n.t('sharedExtra.courtSpecs.plotPresets.std10'), widthCm: 3800, lengthCm: 5400, hint: '2.052 m²' },
    { id: 'std-16', label: i18n.t('sharedExtra.courtSpecs.plotPresets.std16'), widthCm: 4600, lengthCm: 7200, hint: '3.312 m²' },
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

    const defaultLabel =
      prev?.label ??
      unit.unitNumber.replace(/^SAN[_ -]?(\d+)$/i, (_, n: string) =>
        i18n.t('sharedExtra.courtFloor.unitLabel', { num: n })
      );
    const locale = getCurrentLanguage();
    const usedLabels = new Set(placed.map((c) => c.label.trim().toLocaleLowerCase(locale)));
    const uniqueLabel = usedLabels.has(defaultLabel.trim().toLocaleLowerCase(locale))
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

