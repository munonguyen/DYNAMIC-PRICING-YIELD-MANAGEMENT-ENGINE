import i18n from '@/i18n';
import type {
  NewsArticleItem,
  PersonalUserNotification,
  PublishedListing,
  SportTypeItem,
  TopLessorRankItem,
  TopUserRankItem,
  VenueAnnouncement,
  VenueProviderInfo,
} from '@/types/domain';

function buildSlot(dayOffset: number, hour: number, durationMin: number) {
  const start = new Date();
  start.setDate(start.getDate() + dayOffset);
  start.setHours(hour, 0, 0, 0);
  const end = new Date(start.getTime() + durationMin * 60_000);
  const timePeriod: 'MORNING' | 'AFTERNOON' | 'EVENING' =
    hour < 12 ? 'MORNING' : hour < 17 ? 'AFTERNOON' : 'EVENING';
  return { start: start.toISOString(), end: end.toISOString(), timePeriod };
}

function makeDynamicArrayProxy<T>(getter: () => T[]): T[] {
  return new Proxy([] as T[], {
    get(_target, prop, receiver) {
      const arr = getter();
      const val = Reflect.get(arr, prop, receiver);
      return typeof val === 'function' ? val.bind(arr) : val;
    },
    ownKeys() {
      return Reflect.ownKeys(getter());
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(getter(), prop);
    },
  });
}

function makeDynamicRecordProxy<T extends object>(getter: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop, receiver) {
      const obj = getter();
      const val = Reflect.get(obj, prop, receiver);
      return typeof val === 'function' ? val.bind(obj) : val;
    },
    ownKeys() {
      return Reflect.ownKeys(getter());
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(getter(), prop);
    },
  });
}

export function getSeedSports(): SportTypeItem[] {
  return [
    { id: 1, code: 'PICKLEBALL', name: i18n.t('seed.sports.PICKLEBALL'), icon: '🏸' },
    { id: 2, code: 'FOOTBALL', name: i18n.t('seed.sports.FOOTBALL'), icon: '⚽' },
    { id: 3, code: 'BADMINTON', name: i18n.t('seed.sports.BADMINTON'), icon: '🪶' },
    { id: 4, code: 'TENNIS', name: i18n.t('seed.sports.TENNIS'), icon: '🎾' },
    { id: 5, code: 'BASKETBALL', name: i18n.t('seed.sports.BASKETBALL'), icon: '🏀' },
  ];
}

export const SEED_SPORTS: SportTypeItem[] = makeDynamicArrayProxy(getSeedSports);

export function getSeedProviders(): Record<string, VenueProviderInfo> {
  return {
    ARENAPULSE_HN: {
      providerId: 'PROV_HN_01',
      providerName: i18n.t('seed.providers.hn01.name'),
      badge: i18n.t('seed.providers.hn01.badge'),
      city: i18n.t('seed.providers.hn01.city'),
      district: i18n.t('seed.providers.hn01.district'),
      verified: true,
      yearsPartner: 4,
      responseRatePct: 99,
      responseTimeLabel: i18n.t('seed.providers.hn01.responseTime'),
      totalManagedCourts: 18,
      commissionRatePct: 10,
      followersCount: 18420,
      followingCount: 16,
      onlineStatusLabel: i18n.t('seed.providers.hn01.online'),
      joinedLabel: i18n.t('seed.providers.hn01.joined'),
      legalEntityType: i18n.t('seed.providers.hn01.legal'),
      voucherLabel: i18n.t('seed.providers.hn01.voucher'),
      shopSlogan: i18n.t('seed.providers.hn01.slogan'),
      platformGuarantee: i18n.t('seed.providers.hn01.guarantee'),
    },
    MYDINH_PARK: {
      providerId: 'PROV_HN_02',
      providerName: i18n.t('seed.providers.hn02.name'),
      badge: i18n.t('seed.providers.hn02.badge'),
      city: i18n.t('seed.providers.hn02.city'),
      district: i18n.t('seed.providers.hn02.district'),
      verified: true,
      yearsPartner: 5,
      responseRatePct: 98,
      responseTimeLabel: i18n.t('seed.providers.hn02.responseTime'),
      totalManagedCourts: 12,
      commissionRatePct: 8,
      followersCount: 24310,
      followingCount: 24,
      onlineStatusLabel: i18n.t('seed.providers.hn02.online'),
      joinedLabel: i18n.t('seed.providers.hn02.joined'),
      legalEntityType: i18n.t('seed.providers.hn02.legal'),
      voucherLabel: i18n.t('seed.providers.hn02.voucher'),
      shopSlogan: i18n.t('seed.providers.hn02.slogan'),
      platformGuarantee: i18n.t('seed.providers.hn02.guarantee'),
    },
    THUTHIEM_HUB: {
      providerId: 'PROV_HCM_01',
      providerName: i18n.t('seed.providers.hcm01.name'),
      badge: i18n.t('seed.providers.hcm01.badge'),
      city: i18n.t('seed.providers.hcm01.city'),
      district: i18n.t('seed.providers.hcm01.district'),
      verified: true,
      yearsPartner: 4,
      responseRatePct: 99,
      responseTimeLabel: i18n.t('seed.providers.hcm01.responseTime'),
      totalManagedCourts: 10,
      commissionRatePct: 10,
      followersCount: 21580,
      followingCount: 19,
      onlineStatusLabel: i18n.t('seed.providers.hcm01.online'),
      joinedLabel: i18n.t('seed.providers.hcm01.joined'),
      legalEntityType: i18n.t('seed.providers.hcm01.legal'),
      voucherLabel: i18n.t('seed.providers.hcm01.voucher'),
      shopSlogan: i18n.t('seed.providers.hcm01.slogan'),
      platformGuarantee: i18n.t('seed.providers.hcm01.guarantee'),
    },
  };
}

export const SEED_PROVIDERS: Record<string, VenueProviderInfo> = makeDynamicRecordProxy(getSeedProviders);

export function createSeedListings(): PublishedListing[] {
  const m1 = buildSlot(0, 8, 60);
  const a1 = buildSlot(0, 15, 60);
  const e1 = buildSlot(0, 19, 60);
  const e90 = buildSlot(0, 19, 90);
  const m90 = buildSlot(1, 8, 90);
  const providers = getSeedProviders();

  return [
    {
      groupId: 'a0000000-0000-0000-0000-000000000001',
      groupCode: 'PICKLEBALL_MAIN',
      groupName: i18n.t('seed.listings.g1.name'),
      tenantId: 'TENANT_BK_01',
      venueName: i18n.t('seed.listings.g1.venueName'),
      venueAddress: i18n.t('seed.listings.g1.address'),
      city: providers.ARENAPULSE_HN.city,
      district: providers.ARENAPULSE_HN.district,
      sportCode: 'PICKLEBALL',
      sportName: i18n.t('seed.sports.PICKLEBALL'),
      basePrice: 200_000,
      minPrice: 120_000,
      maxPrice: 350_000,
      depositPercent: 35,
      slotMinutes: 60,
      checkinMode: 'QR_STAFF',
      rating: 4.9,
      reviewCount: 248,
      surface: i18n.t('seed.listings.g1.surface'),
      lighting: i18n.t('seed.listings.g1.lighting'),
      amenities: [
        i18n.t('seed.listings.g1.am1'),
        i18n.t('seed.listings.g1.am2'),
        i18n.t('seed.listings.g1.am3'),
      ],
      provider: providers.ARENAPULSE_HN,
      upcomingSlots: [
        {
          slotStart: e1.start,
          slotEnd: e1.end,
          timePeriod: e1.timePeriod,
          totalCapacity: 10,
          availableCourts: 3,
          currentDynamicPrice: 255_000,
          occupancyPct: 70,
          demandTag: 'PRIME_SURGE',
        },
        {
          slotStart: m1.start,
          slotEnd: m1.end,
          timePeriod: m1.timePeriod,
          totalCapacity: 10,
          availableCourts: 8,
          currentDynamicPrice: 168_000,
          occupancyPct: 20,
          demandTag: 'OFF_PEAK',
        },
        {
          slotStart: a1.start,
          slotEnd: a1.end,
          timePeriod: a1.timePeriod,
          totalCapacity: 10,
          availableCourts: 6,
          currentDynamicPrice: 198_000,
          occupancyPct: 40,
          demandTag: 'STANDARD',
        },
      ],
    },
    {
      groupId: 'a0000000-0000-0000-0000-000000000002',
      groupCode: 'BADMINTON_PRO',
      groupName: i18n.t('seed.listings.g2.name'),
      tenantId: 'TENANT_BK_01',
      venueName: i18n.t('seed.listings.g2.venueName'),
      venueAddress: i18n.t('seed.listings.g2.address'),
      city: providers.ARENAPULSE_HN.city,
      district: providers.ARENAPULSE_HN.district,
      sportCode: 'BADMINTON',
      sportName: i18n.t('seed.sports.BADMINTON'),
      basePrice: 140_000,
      minPrice: 95_000,
      maxPrice: 220_000,
      depositPercent: 30,
      slotMinutes: 60,
      checkinMode: 'QR_STAFF',
      rating: 4.8,
      reviewCount: 194,
      surface: i18n.t('seed.listings.g2.surface'),
      lighting: i18n.t('seed.listings.g2.lighting'),
      amenities: [
        i18n.t('seed.listings.g2.am1'),
        i18n.t('seed.listings.g2.am2'),
        i18n.t('seed.listings.g2.am3'),
      ],
      provider: providers.ARENAPULSE_HN,
      upcomingSlots: [
        {
          slotStart: m1.start,
          slotEnd: m1.end,
          timePeriod: m1.timePeriod,
          totalCapacity: 8,
          availableCourts: 5,
          currentDynamicPrice: 120_000,
          occupancyPct: 38,
          demandTag: 'OFF_PEAK',
        },
        {
          slotStart: e1.start,
          slotEnd: e1.end,
          timePeriod: e1.timePeriod,
          totalCapacity: 8,
          availableCourts: 2,
          currentDynamicPrice: 185_000,
          occupancyPct: 75,
          demandTag: 'PRIME_SURGE',
        },
      ],
    },
    {
      groupId: 'a0000000-0000-0000-0000-000000000004',
      groupCode: 'FOOTBALL_FIFA_7V7',
      groupName: i18n.t('seed.listings.g3.name'),
      tenantId: 'TENANT_MD_02',
      venueName: i18n.t('seed.listings.g3.venueName'),
      venueAddress: i18n.t('seed.listings.g3.address'),
      city: providers.MYDINH_PARK.city,
      district: providers.MYDINH_PARK.district,
      sportCode: 'FOOTBALL',
      sportName: i18n.t('seed.sports.FOOTBALL'),
      basePrice: 450_000,
      minPrice: 280_000,
      maxPrice: 780_000,
      depositPercent: 40,
      slotMinutes: 90,
      checkinMode: 'QR_STAFF',
      rating: 4.9,
      reviewCount: 312,
      surface: i18n.t('seed.listings.g3.surface'),
      lighting: i18n.t('seed.listings.g3.lighting'),
      amenities: [
        i18n.t('seed.listings.g3.am1'),
        i18n.t('seed.listings.g3.am2'),
        i18n.t('seed.listings.g3.am3'),
      ],
      provider: providers.MYDINH_PARK,
      upcomingSlots: [
        {
          slotStart: e90.start,
          slotEnd: e90.end,
          timePeriod: e90.timePeriod,
          totalCapacity: 6,
          availableCourts: 2,
          currentDynamicPrice: 640_000,
          occupancyPct: 67,
          demandTag: 'PRIME_SURGE',
        },
        {
          slotStart: m90.start,
          slotEnd: m90.end,
          timePeriod: m90.timePeriod,
          totalCapacity: 6,
          availableCourts: 5,
          currentDynamicPrice: 340_000,
          occupancyPct: 17,
          demandTag: 'OFF_PEAK',
        },
      ],
    },
    {
      groupId: 'a0000000-0000-0000-0000-000000000005',
      groupCode: 'BASKETBALL_MAPLE',
      groupName: i18n.t('seed.listings.g4.name'),
      tenantId: 'TENANT_TT_03',
      venueName: i18n.t('seed.listings.g4.venueName'),
      venueAddress: i18n.t('seed.listings.g4.address'),
      city: providers.THUTHIEM_HUB.city,
      district: providers.THUTHIEM_HUB.district,
      sportCode: 'BASKETBALL',
      sportName: i18n.t('seed.sports.BASKETBALL'),
      basePrice: 360_000,
      minPrice: 240_000,
      maxPrice: 540_000,
      depositPercent: 35,
      slotMinutes: 90,
      checkinMode: 'QR_STAFF',
      rating: 4.9,
      reviewCount: 167,
      surface: i18n.t('seed.listings.g4.surface'),
      lighting: i18n.t('seed.listings.g4.lighting'),
      amenities: [
        i18n.t('seed.listings.g4.am1'),
        i18n.t('seed.listings.g4.am2'),
        i18n.t('seed.listings.g4.am3'),
      ],
      provider: providers.THUTHIEM_HUB,
      upcomingSlots: [
        {
          slotStart: e90.start,
          slotEnd: e90.end,
          timePeriod: e90.timePeriod,
          totalCapacity: 4,
          availableCourts: 1,
          currentDynamicPrice: 490_000,
          occupancyPct: 75,
          demandTag: 'PRIME_SURGE',
        },
        {
          slotStart: a1.start,
          slotEnd: a1.end,
          timePeriod: a1.timePeriod,
          totalCapacity: 4,
          availableCourts: 3,
          currentDynamicPrice: 310_000,
          occupancyPct: 25,
          demandTag: 'OFF_PEAK',
        },
      ],
    },
  ];
}

export function getSeedAnnouncements(): VenueAnnouncement[] {
  return [
    {
      id: 'ann-1',
      venueName: i18n.t('seed.announcements.a1Venue'),
      city: i18n.t('seed.announcements.a1City'),
      audience: 'ALL_USERS',
      category: 'SYSTEM_UPDATE',
      severity: 'POSITIVE',
      title: i18n.t('seed.announcements.a1Title'),
      summary: i18n.t('seed.announcements.a1Summary'),
      effectiveWindow: i18n.t('seed.announcements.a1Window'),
      publishedAt: i18n.t('seed.announcements.a1Time'),
    },
    {
      id: 'ann-2',
      venueName: i18n.t('seed.announcements.a2Venue'),
      city: i18n.t('seed.announcements.a2City'),
      audience: 'VIP',
      category: 'VIP_PERK',
      severity: 'INFO',
      title: i18n.t('seed.announcements.a2Title'),
      summary: i18n.t('seed.announcements.a2Summary'),
      effectiveWindow: i18n.t('seed.announcements.a2Window'),
      publishedAt: i18n.t('seed.announcements.a2Time'),
    },
  ];
}

export const SEED_ANNOUNCEMENTS: VenueAnnouncement[] = makeDynamicArrayProxy(getSeedAnnouncements);

export function getSeedPersonalInbox(): PersonalUserNotification[] {
  return [
    {
      id: 'inbox-1',
      kind: 'TICKET_QR',
      title: i18n.t('seed.inbox.i1Title'),
      body: i18n.t('seed.inbox.i1Body'),
      timestampLabel: i18n.t('seed.inbox.i1Time'),
      isNew: true,
    },
    {
      id: 'inbox-2',
      kind: 'PAYMENT',
      title: i18n.t('seed.inbox.i2Title'),
      body: i18n.t('seed.inbox.i2Body'),
      timestampLabel: i18n.t('seed.inbox.i2Time'),
      isNew: false,
    },
  ];
}

export const SEED_PERSONAL_INBOX: PersonalUserNotification[] = makeDynamicArrayProxy(getSeedPersonalInbox);

export function getSeedArticles(): NewsArticleItem[] {
  return [
    {
      id: 'news-1',
      categoryLabel: i18n.t('seed.articles.n1Cat'),
      title: i18n.t('seed.articles.n1Title'),
      sapo: i18n.t('seed.articles.n1Sapo'),
      authorName: i18n.t('seed.articles.n1Author'),
      publishedDate: '26/11/2026',
      readMinutes: 4,
      bodyParagraphs: [i18n.t('seed.articles.n1P1'), i18n.t('seed.articles.n1P2')],
    },
    {
      id: 'news-2',
      categoryLabel: i18n.t('seed.articles.n2Cat'),
      title: i18n.t('seed.articles.n2Title'),
      sapo: i18n.t('seed.articles.n2Sapo'),
      authorName: i18n.t('seed.articles.n2Author'),
      publishedDate: '25/11/2026',
      readMinutes: 3,
      bodyParagraphs: [i18n.t('seed.articles.n2P1'), i18n.t('seed.articles.n2P2')],
    },
  ];
}

export const SEED_ARTICLES: NewsArticleItem[] = makeDynamicArrayProxy(getSeedArticles);

export function getSeedTopUsers(): TopUserRankItem[] {
  return [
    {
      rank: 1,
      fullName: i18n.t('seed.topUsers.u1Name'),
      city: i18n.t('seed.topUsers.u1City'),
      favoriteSport: i18n.t('seed.sports.PICKLEBALL'),
      tierLabel: 'Diamond',
      points: 14820,
      onTimeCheckInRate: 99,
    },
    {
      rank: 2,
      fullName: i18n.t('seed.topUsers.u2Name'),
      city: i18n.t('seed.topUsers.u2City'),
      favoriteSport: i18n.t('seed.sports.BADMINTON'),
      tierLabel: 'Platinum',
      points: 12940,
      onTimeCheckInRate: 97,
    },
    {
      rank: 3,
      fullName: i18n.t('seed.topUsers.u3Name'),
      city: i18n.t('seed.topUsers.u3City'),
      favoriteSport: i18n.t('seed.sports.FOOTBALL'),
      tierLabel: 'Gold',
      points: 11350,
      onTimeCheckInRate: 96,
    },
  ];
}

export const SEED_TOP_USERS: TopUserRankItem[] = makeDynamicArrayProxy(getSeedTopUsers);

export function getSeedTopLessors(): TopLessorRankItem[] {
  return [
    {
      rank: 1,
      providerId: 'PROV_HN_02',
      venueName: i18n.t('seed.topLessors.l1Name'),
      city: i18n.t('seed.topLessors.l1City'),
      rating: 4.96,
      occupancyPct: 91,
      completedSessions: 3840,
    },
    {
      rank: 2,
      providerId: 'PROV_HN_01',
      venueName: i18n.t('seed.topLessors.l2Name'),
      city: i18n.t('seed.topLessors.l2City'),
      rating: 4.93,
      occupancyPct: 88,
      completedSessions: 3420,
    },
    {
      rank: 3,
      providerId: 'PROV_HCM_01',
      venueName: i18n.t('seed.topLessors.l3Name'),
      city: i18n.t('seed.topLessors.l3City'),
      rating: 4.91,
      occupancyPct: 86,
      completedSessions: 2980,
    },
  ];
}

export const SEED_TOP_LESSORS: TopLessorRankItem[] = makeDynamicArrayProxy(getSeedTopLessors);

