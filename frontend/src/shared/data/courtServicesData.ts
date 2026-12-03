import i18n from '@shared/i18n';
import type {
  CourtServiceCategory,
  CourtServiceOption,
  PublishedListing,
} from '@shared/types/marketplace';
import { normalizeVietnameseName } from '@shared/utils/lessorLegalValidator';

export function getCourtServiceCategoryLabels(): Record<CourtServiceCategory | 'ALL', string> {
  return {
    ALL: i18n.t('services.categories.ALL'),
    DRINKS: i18n.t('services.categories.DRINKS'),
    EQUIPMENT: i18n.t('services.categories.EQUIPMENT'),
    SUPPORT: i18n.t('services.categories.SUPPORT'),
    FACILITY: i18n.t('services.categories.FACILITY'),
  };
}

/**
 * Reactive property-getter map preserving legacy constant imports without freezing boot-time locale.
 */
export const COURT_SERVICE_CATEGORY_LABELS: Record<CourtServiceCategory | 'ALL', string> = {
  get ALL() {
    return i18n.t('services.categories.ALL');
  },
  get DRINKS() {
    return i18n.t('services.categories.DRINKS');
  },
  get EQUIPMENT() {
    return i18n.t('services.categories.EQUIPMENT');
  },
  get SUPPORT() {
    return i18n.t('services.categories.SUPPORT');
  },
  get FACILITY() {
    return i18n.t('services.categories.FACILITY');
  },
};

const PRESET_IMAGE_DEFS: Array<{ key: string; url: string }> = [
  { key: 'waterDrinks', url: '/images/services/service-water-drinks.jpg' },
  { key: 'icedTea', url: '/images/services/service-iced-tea.jpg' },
  { key: 'soccerBall', url: '/images/services/service-soccer-ball.jpg' },
  { key: 'footballBibs', url: '/images/services/service-football-bibs.jpg' },
  { key: 'gkGloves', url: '/images/services/service-gk-gloves.jpg' },
  { key: 'referee', url: '/images/services/service-referee.jpg' },
  { key: 'cameraAi', url: '/images/services/service-camera-ai.jpg' },
  { key: 'pickleballPaddle', url: '/images/services/service-pickleball-paddle.jpg' },
  { key: 'badmintonShuttle', url: '/images/services/service-badminton-shuttle.jpg' },
  { key: 'badmintonShoes', url: '/images/services/service-badminton-shoes.jpg' },
  { key: 'tennisBalls', url: '/images/services/service-tennis-balls.jpg' },
  { key: 'basketballBall', url: '/images/services/service-basketball-ball.jpg' },
  { key: 'scoreboard', url: '/images/services/service-scoreboard.jpg' },
  { key: 'coach', url: '/images/services/service-coach.jpg' },
  { key: 'lockerTowel', url: '/images/services/service-locker-towel.jpg' },
  { key: 'recoveryIce', url: '/images/services/service-recovery-ice.jpg' },
];

export function getPresetServiceImages(): { label: string; url: string }[] {
  return PRESET_IMAGE_DEFS.map((item) => ({
    label: i18n.t(`services.presets.${item.key}`),
    url: item.url,
  }));
}

export const PRESET_SERVICE_IMAGES: { label: string; url: string }[] = PRESET_IMAGE_DEFS.map(
  (item) => ({
    get label() {
      return i18n.t(`services.presets.${item.key}`);
    },
    url: item.url,
  })
);

interface ServiceTemplateSpec {
  id: string;
  sportCode: string;
  category: CourtServiceCategory;
  unitPrice: number;
  maxQty: number;
  imageUrl: string;
  popular?: boolean;
  enabled: boolean;
}

/**
 * Industry reference templates shown ONLY inside the Lessor Internal Portal as optional 1-click suggestions.
 * Courts NEVER automatically display these unless the Lessor explicitly adds them to a court group.
 */
const SUGGESTED_TEMPLATE_SPECS_BY_SPORT: Record<string, ServiceTemplateSpec[]> = {
  FOOTBALL: [
    {
      id: 'tpl-fb-water-case',
      sportCode: 'FOOTBALL',
      category: 'DRINKS',
      unitPrice: 120_000,
      maxQty: 5,
      imageUrl: '/images/services/service-water-drinks.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-fb-isotonic-pack',
      sportCode: 'FOOTBALL',
      category: 'DRINKS',
      unitPrice: 145_000,
      maxQty: 5,
      imageUrl: '/images/services/service-water-drinks.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-fb-iced-tea-jug',
      sportCode: 'FOOTBALL',
      category: 'DRINKS',
      unitPrice: 40_000,
      maxQty: 4,
      imageUrl: '/images/services/service-iced-tea.jpg',
      enabled: true,
    },
    {
      id: 'tpl-fb-match-ball',
      sportCode: 'FOOTBALL',
      category: 'EQUIPMENT',
      unitPrice: 30_000,
      maxQty: 4,
      imageUrl: '/images/services/service-soccer-ball.jpg',
      enabled: true,
    },
    {
      id: 'tpl-fb-bibs-set',
      sportCode: 'FOOTBALL',
      category: 'EQUIPMENT',
      unitPrice: 35_000,
      maxQty: 4,
      imageUrl: '/images/services/service-football-bibs.jpg',
      enabled: true,
    },
    {
      id: 'tpl-fb-gk-gloves',
      sportCode: 'FOOTBALL',
      category: 'EQUIPMENT',
      unitPrice: 40_000,
      maxQty: 4,
      imageUrl: '/images/services/service-gk-gloves.jpg',
      enabled: true,
    },
    {
      id: 'tpl-fb-referee',
      sportCode: 'FOOTBALL',
      category: 'SUPPORT',
      unitPrice: 250_000,
      maxQty: 1,
      imageUrl: '/images/services/service-referee.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-fb-highlight-cam',
      sportCode: 'FOOTBALL',
      category: 'SUPPORT',
      unitPrice: 120_000,
      maxQty: 1,
      imageUrl: '/images/services/service-camera-ai.jpg',
      enabled: true,
    },
    {
      id: 'tpl-fb-cold-spray',
      sportCode: 'FOOTBALL',
      category: 'FACILITY',
      unitPrice: 45_000,
      maxQty: 4,
      imageUrl: '/images/services/service-recovery-ice.jpg',
      enabled: true,
    },
  ],

  PICKLEBALL: [
    {
      id: 'tpl-pb-isotonic-bottle',
      sportCode: 'PICKLEBALL',
      category: 'DRINKS',
      unitPrice: 18_000,
      maxQty: 12,
      imageUrl: '/images/services/service-water-drinks.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-pb-drink-towel-combo',
      sportCode: 'PICKLEBALL',
      category: 'DRINKS',
      unitPrice: 55_000,
      maxQty: 6,
      imageUrl: '/images/services/service-iced-tea.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-pb-paddle-carbon',
      sportCode: 'PICKLEBALL',
      category: 'EQUIPMENT',
      unitPrice: 50_000,
      maxQty: 8,
      imageUrl: '/images/services/service-pickleball-paddle.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-pb-paddle-pro',
      sportCode: 'PICKLEBALL',
      category: 'EQUIPMENT',
      unitPrice: 90_000,
      maxQty: 4,
      imageUrl: '/images/services/service-pickleball-paddle.jpg',
      enabled: true,
    },
    {
      id: 'tpl-pb-balls-pack',
      sportCode: 'PICKLEBALL',
      category: 'EQUIPMENT',
      unitPrice: 85_000,
      maxQty: 5,
      imageUrl: '/images/real-pickleball-net.jpg',
      enabled: true,
    },
    {
      id: 'tpl-pb-coach-hour',
      sportCode: 'PICKLEBALL',
      category: 'SUPPORT',
      unitPrice: 350_000,
      maxQty: 2,
      imageUrl: '/images/services/service-coach.jpg',
      enabled: true,
    },
    {
      id: 'tpl-pb-locker-towel',
      sportCode: 'PICKLEBALL',
      category: 'FACILITY',
      unitPrice: 25_000,
      maxQty: 8,
      imageUrl: '/images/services/service-locker-towel.jpg',
      enabled: true,
    },
  ],

  BADMINTON: [
    {
      id: 'tpl-bm-isotonic-bottle',
      sportCode: 'BADMINTON',
      category: 'DRINKS',
      unitPrice: 15_000,
      maxQty: 12,
      imageUrl: '/images/services/service-water-drinks.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-bm-lemon-salt-jug',
      sportCode: 'BADMINTON',
      category: 'DRINKS',
      unitPrice: 45_000,
      maxQty: 4,
      imageUrl: '/images/services/service-iced-tea.jpg',
      enabled: true,
    },
    {
      id: 'tpl-bm-shuttle-tc',
      sportCode: 'BADMINTON',
      category: 'EQUIPMENT',
      unitPrice: 235_000,
      maxQty: 5,
      imageUrl: '/images/services/service-badminton-shuttle.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-bm-shuttle-yonex',
      sportCode: 'BADMINTON',
      category: 'EQUIPMENT',
      unitPrice: 490_000,
      maxQty: 3,
      imageUrl: '/images/services/service-badminton-shuttle.jpg',
      enabled: true,
    },
    {
      id: 'tpl-bm-racket-rent',
      sportCode: 'BADMINTON',
      category: 'EQUIPMENT',
      unitPrice: 45_000,
      maxQty: 6,
      imageUrl: '/images/real-badminton-court-2.jpg',
      enabled: true,
    },
    {
      id: 'tpl-bm-restring',
      sportCode: 'BADMINTON',
      category: 'SUPPORT',
      unitPrice: 160_000,
      maxQty: 3,
      imageUrl: '/images/real-badminton-indoor.jpg',
      enabled: true,
    },
    {
      id: 'tpl-bm-shoes-rent',
      sportCode: 'BADMINTON',
      category: 'FACILITY',
      unitPrice: 50_000,
      maxQty: 4,
      imageUrl: '/images/services/service-badminton-shoes.jpg',
      enabled: true,
    },
  ],

  TENNIS: [
    {
      id: 'tpl-tn-isotonic',
      sportCode: 'TENNIS',
      category: 'DRINKS',
      unitPrice: 20_000,
      maxQty: 10,
      imageUrl: '/images/services/service-water-drinks.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-tn-balls-can',
      sportCode: 'TENNIS',
      category: 'EQUIPMENT',
      unitPrice: 135_000,
      maxQty: 5,
      imageUrl: '/images/services/service-tennis-balls.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-tn-ball-machine',
      sportCode: 'TENNIS',
      category: 'EQUIPMENT',
      unitPrice: 180_000,
      maxQty: 1,
      imageUrl: '/images/court-tennis-pro.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-tn-ballboy',
      sportCode: 'TENNIS',
      category: 'SUPPORT',
      unitPrice: 150_000,
      maxQty: 2,
      imageUrl: '/images/services/service-coach.jpg',
      enabled: true,
    },
  ],

  BASKETBALL: [
    {
      id: 'tpl-bk-isotonic-pack',
      sportCode: 'BASKETBALL',
      category: 'DRINKS',
      unitPrice: 145_000,
      maxQty: 4,
      imageUrl: '/images/services/service-water-drinks.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-bk-ball-rent',
      sportCode: 'BASKETBALL',
      category: 'EQUIPMENT',
      unitPrice: 50_000,
      maxQty: 4,
      imageUrl: '/images/services/service-basketball-ball.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-bk-scoreboard-op',
      sportCode: 'BASKETBALL',
      category: 'SUPPORT',
      unitPrice: 150_000,
      maxQty: 1,
      imageUrl: '/images/services/service-scoreboard.jpg',
      popular: true,
      enabled: true,
    },
    {
      id: 'tpl-bk-sport-tape',
      sportCode: 'BASKETBALL',
      category: 'FACILITY',
      unitPrice: 35_000,
      maxQty: 6,
      imageUrl: '/images/services/service-recovery-ice.jpg',
      enabled: true,
    },
  ],
};

function materializeTemplate(spec: ServiceTemplateSpec): CourtServiceOption {
  return {
    ...spec,
    name: i18n.t(`services.templates.${spec.id}.name`),
    description: i18n.t(`services.templates.${spec.id}.description`),
    unitLabel: i18n.t(`services.templates.${spec.id}.unitLabel`),
  };
}

export function getSuggestedTemplatesBySport(sportCode?: string): CourtServiceOption[] {
  if (!sportCode) return [];
  const specs = SUGGESTED_TEMPLATE_SPECS_BY_SPORT[sportCode.toUpperCase()] ?? [];
  return specs.map(materializeTemplate);
}

export function getSuggestedTemplatesForSport(sportCode?: string): CourtServiceOption[] {
  return getSuggestedTemplatesBySport(sportCode);
}

/**
 * Returns only the ACTIVE services explicitly configured by the Lessor for a specific court listing.
 * Never falls back to global defaults -- if the Lessor has not added products, returns [].
 */
export function getActiveLessorServices(listing?: PublishedListing | null): CourtServiceOption[] {
  if (!listing?.addOnServices) return [];
  return listing.addOnServices.filter((s) => s.enabled !== false);
}

const LESSOR_SERVICES_STORAGE_KEY = 'arenapulse_lessor_services_by_group_v1';

/**
 * Initial sample configurations representing what different Lessors actually added in their own workspaces.
 * Notice how each venue has a distinct subset -- and some venues have 0 products configured!
 */
function buildInitialLessorProductsForListing(listing: PublishedListing): CourtServiceOption[] {
  const templates = getSuggestedTemplatesBySport(listing.sportCode);
  const cloneWithGroup = (tpl: CourtServiceOption, overridePrice?: number): CourtServiceOption => ({
    ...tpl,
    id: `${listing.groupId}__${tpl.id}`,
    unitPrice: overridePrice ?? tpl.unitPrice,
    enabled: true,
  });

  switch (listing.groupCode) {
    case 'PICKLEBALL_MAIN':
      return templates
        .filter((t) =>
          [
            'tpl-pb-isotonic-bottle',
            'tpl-pb-drink-towel-combo',
            'tpl-pb-paddle-carbon',
            'tpl-pb-balls-pack',
          ].includes(t.id)
        )
        .map((t) => cloneWithGroup(t));

    case 'FOOTBALL_FIFA_7V7':
      return templates
        .filter((t) =>
          [
            'tpl-fb-water-case',
            'tpl-fb-iced-tea-jug',
            'tpl-fb-match-ball',
            'tpl-fb-bibs-set',
            'tpl-fb-referee',
          ].includes(t.id)
        )
        .map((t) => cloneWithGroup(t));

    case 'BADMINTON_PRO':
    case 'BADMINTON_BWF':
      return templates
        .filter((t) => ['tpl-bm-isotonic-bottle', 'tpl-bm-shuttle-tc', 'tpl-bm-racket-rent'].includes(t.id))
        .map((t) => cloneWithGroup(t));

    case 'BASKETBALL_FIBA':
    case 'BASKETBALL_MAPLE':
      return templates
        .filter((t) => ['tpl-bk-isotonic-pack', 'tpl-bk-ball-rent', 'tpl-bk-scoreboard-op'].includes(t.id))
        .map((t) => cloneWithGroup(t));

    default:
      return [];
  }
}

export function loadPersistedLessorServicesMap(): Record<string, CourtServiceOption[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LESSOR_SERVICES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CourtServiceOption[]>) : {};
  } catch {
    return {};
  }
}

export function savePersistedLessorServicesForGroup(
  groupId: string,
  services: CourtServiceOption[]
): void {
  if (typeof window === 'undefined') return;
  try {
    const map = loadPersistedLessorServicesMap();
    map[groupId] = services;
    window.localStorage.setItem(LESSOR_SERVICES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function hydrateListingsWithLessorServices(
  listings: PublishedListing[]
): PublishedListing[] {
  const savedMap = loadPersistedLessorServicesMap();
  return listings.map((listing) => {
    if (Object.prototype.hasOwnProperty.call(savedMap, listing.groupId)) {
      return { ...listing, addOnServices: savedMap[listing.groupId] };
    }
    if (listing.addOnServices !== undefined) {
      return listing;
    }
    return {
      ...listing,
      addOnServices: buildInitialLessorProductsForListing(listing),
    };
  });
}

const SPORT_FALLBACK_IMAGES: Array<[string, string]> = [
  ['BONG DA', '/images/court-football-night.jpg'],
  ['FOOTBALL', '/images/court-football-night.jpg'],
  ['CAU LONG', '/images/court-badminton-arena.jpg'],
  ['BADMINTON', '/images/court-badminton-arena.jpg'],
  ['TENNIS', '/images/court-tennis-pro.jpg'],
  ['QUAN VOT', '/images/court-tennis-pro.jpg'],
  ['BONG RO', '/images/court-basketball-fiba.jpg'],
  ['BASKETBALL', '/images/court-basketball-fiba.jpg'],
];

/**
 * Resolves a court listing thumbnail with a sport-matched fallback image for booking orders.
 */
export function resolveCourtThumbnail(imageUrl?: string, sportHint?: string): string {
  if (imageUrl && imageUrl.trim()) {
    return imageUrl;
  }
  const normalized = normalizeVietnameseName(sportHint ?? '');
  for (const [keyword, url] of SPORT_FALLBACK_IMAGES) {
    if (normalized.includes(keyword)) {
      return url;
    }
  }
  return '/images/court-pickleball-dome.jpg';
}

const SPORT_UNIT_GALLERY: Array<[string, string[]]> = [
  [
    'CAU LONG',
    [
      '/images/court-badminton-arena.jpg',
      '/images/real-badminton-indoor.jpg',
      '/images/real-badminton-court-2.jpg',
    ],
  ],
  [
    'BADMINTON',
    [
      '/images/court-badminton-arena.jpg',
      '/images/real-badminton-indoor.jpg',
      '/images/real-badminton-court-2.jpg',
    ],
  ],
  [
    'PICKLEBALL',
    [
      '/images/real-pickleball-outdoor.jpg',
      '/images/real-pickleball-indoor.jpg',
      '/images/court-pickleball-indoor.jpg',
      '/images/real-pickleball-net.jpg',
    ],
  ],
  ['TENNIS', ['/images/court-tennis-pro.jpg', '/images/sport-tennis-sunny.jpg']],
  ['QUAN VOT', ['/images/court-tennis-pro.jpg', '/images/sport-tennis-sunny.jpg']],
  [
    'BONG DA',
    [
      '/images/real-football-turf.jpg',
      '/images/real-football-night-turf.jpg',
      '/images/court-football-night.jpg',
      '/images/real-futsal-park.jpg',
    ],
  ],
  [
    'FOOTBALL',
    [
      '/images/real-football-turf.jpg',
      '/images/real-football-night-turf.jpg',
      '/images/court-football-night.jpg',
      '/images/real-futsal-park.jpg',
    ],
  ],
  [
    'BONG RO',
    [
      '/images/real-basketball-indoor.jpg',
      '/images/court-basketball-riverside.jpg',
      '/images/real-basketball-outdoor.jpg',
    ],
  ],
  [
    'BASKETBALL',
    [
      '/images/real-basketball-indoor.jpg',
      '/images/court-basketball-riverside.jpg',
      '/images/real-basketball-outdoor.jpg',
    ],
  ],
];

/**
 * Resolves a distinct real-world facility photo for each court unit card so multiple courts in the same cluster display varied angles.
 */
export function resolveCourtUnitPhoto(imageUrl?: string, sportHint?: string, unitIndex = 0): string {
  const primary = resolveCourtThumbnail(imageUrl, sportHint);
  if (unitIndex <= 0) return primary;
  const normalized = normalizeVietnameseName(sportHint ?? '');
  for (const [keyword, gallery] of SPORT_UNIT_GALLERY) {
    if (normalized.includes(keyword)) {
      const candidates = [primary, ...gallery.filter((url) => url !== primary)];
      return candidates[unitIndex % candidates.length];
    }
  }
  return primary;
}
