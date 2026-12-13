import type {
  NewsArticleItem,
  NewsCategory,
  NewsEventDetails,
  NewsLayout,
} from '@shared/types/marketplace';
import { resolveCourtThumbnail } from '@shared/data/courtServicesData';

export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const VN_UTC_OFFSET = '+07:00';

export type EventTemporalStatus = 'UPCOMING' | 'ONGOING' | 'ENDED' | 'CANCELLED';
export type EventStatusFilter = 'ALL' | EventTemporalStatus;

export const EDITORIAL_CATEGORIES: NewsCategory[] = [
  'YIELD_TECH',
  'COURT_GUIDE',
  'FINANCE_LAW',
  'COMMUNITY',
];

export const EVENT_CATEGORIES: NewsCategory[] = ['MATCH', 'TOURNAMENT'];

export const ALL_NEWS_CATEGORIES: Array<NewsCategory | 'ALL'> = [
  'ALL',
  'MATCH',
  'TOURNAMENT',
  'YIELD_TECH',
  'COURT_GUIDE',
  'FINANCE_LAW',
  'COMMUNITY',
];

export const EVENT_LAYOUT_PRESETS: Array<Exclude<NewsLayout, 'EDITORIAL'>> = [
  'MATCHDAY',
  'TOURNAMENT',
  'SPOTLIGHT',
];

export interface NewsCoverPreset {
  id: string;
  url: string;
  sportHint: string;
  labelKey: string;
}

/** Curated real sports photography assets already shipped in public/images/. */
export const NEWS_COVER_PRESETS: NewsCoverPreset[] = [
  {
    id: 'pickleball-dome',
    url: '/images/court-pickleball-dome.jpg',
    sportHint: 'Pickleball',
    labelKey: 'news.events.coverPresets.pickleballDome',
  },
  {
    id: 'pickleball-outdoor',
    url: '/images/real-pickleball-outdoor.jpg',
    sportHint: 'Pickleball',
    labelKey: 'news.events.coverPresets.pickleballOutdoor',
  },
  {
    id: 'badminton-arena',
    url: '/images/court-badminton-arena.jpg',
    sportHint: 'Badminton',
    labelKey: 'news.events.coverPresets.badmintonArena',
  },
  {
    id: 'badminton-indoor',
    url: '/images/real-badminton-indoor.jpg',
    sportHint: 'Badminton',
    labelKey: 'news.events.coverPresets.badmintonIndoor',
  },
  {
    id: 'football-night',
    url: '/images/court-football-night.jpg',
    sportHint: 'Football',
    labelKey: 'news.events.coverPresets.footballNight',
  },
  {
    id: 'football-turf',
    url: '/images/real-football-turf.jpg',
    sportHint: 'Football',
    labelKey: 'news.events.coverPresets.footballTurf',
  },
  {
    id: 'tennis-pro',
    url: '/images/court-tennis-pro.jpg',
    sportHint: 'Tennis',
    labelKey: 'news.events.coverPresets.tennisPro',
  },
  {
    id: 'basketball-indoor',
    url: '/images/real-basketball-indoor.jpg',
    sportHint: 'Basketball',
    labelKey: 'news.events.coverPresets.basketballIndoor',
  },
];

export function isEventCategory(category: NewsCategory): boolean {
  return category === 'MATCH' || category === 'TOURNAMENT';
}

export function isEventArticle(article: NewsArticleItem): boolean {
  return Boolean(article.event) || isEventCategory(article.category);
}

export function resolveEffectiveLayout(article: NewsArticleItem): NewsLayout {
  const layout = article.layout;
  if (
    layout === 'EDITORIAL' ||
    layout === 'MATCHDAY' ||
    layout === 'TOURNAMENT' ||
    layout === 'SPOTLIGHT'
  ) {
    if (isEventArticle(article) && layout === 'EDITORIAL') {
      return article.category === 'MATCH' ? 'MATCHDAY' : 'TOURNAMENT';
    }
    return layout;
  }
  if (article.category === 'MATCH') return 'MATCHDAY';
  if (article.category === 'TOURNAMENT') return 'TOURNAMENT';
  return 'EDITORIAL';
}

export function defaultLayoutForCategory(category: NewsCategory): NewsLayout {
  if (category === 'MATCH') return 'MATCHDAY';
  if (category === 'TOURNAMENT') return 'TOURNAMENT';
  return 'EDITORIAL';
}

/**
 * Derives dynamic temporal status strictly from real ISO timestamps;
 * `CANCELLED` always overrides any clock window.
 */
export function deriveEventTemporalStatus(
  event: Pick<NewsEventDetails, 'startsAt' | 'endsAt' | 'status'> | null | undefined,
  nowMs: number = Date.now()
): EventTemporalStatus {
  if (!event) return 'UPCOMING';
  if (event.status === 'CANCELLED') return 'CANCELLED';

  const startMs = Date.parse(event.startsAt);
  const endMs = Date.parse(event.endsAt);

  if (Number.isFinite(endMs) && nowMs >= endMs) {
    return 'ENDED';
  }
  if (Number.isFinite(startMs) && nowMs >= startMs) {
    return 'ONGOING';
  }
  return 'UPCOMING';
}

export function resolveArticleCover(article: Pick<NewsArticleItem, 'coverImageUrl' | 'event'>): string {
  if (article.coverImageUrl && article.coverImageUrl.trim()) {
    return article.coverImageUrl.trim();
  }
  return resolveCourtThumbnail('', article.event?.sportName);
}

export const MAX_EVENT_CAPACITY = 100_000;
export const MAX_EVENT_MONEY_VND = 1_000_000_000_000;

/** Rejects ASCII/ISO control characters, backslashes, and whitespace inside URLs. */
function hasDisallowedUrlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return value.includes('\\') || /\s/.test(value);
}

/** Validates strictly HTTPS URLs with no userinfo, no control chars, and no backslashes. */
function isStrictHttpsUrlWithoutUserinfo(trimmed: string): boolean {
  if (hasDisallowedUrlChars(trimmed)) return false;
  if (!/^https:\/\//i.test(trimmed)) return false;
  const afterScheme = trimmed.slice(8);
  const authorityEnd = afterScheme.search(/[/?#]/);
  const rawAuthority = authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd);
  if (!rawAuthority || rawAuthority.includes('@')) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function isSafeCoverImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (hasDisallowedUrlChars(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.startsWith('/\\');
  }
  return isStrictHttpsUrlWithoutUserinfo(trimmed);
}

export function isSafeExternalUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return isStrictHttpsUrlWithoutUserinfo(trimmed);
}

export function formatEventVnd(amount: number | null | undefined, lang: string): string | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return null;
  const locale = lang.startsWith('en') ? 'en-US' : 'vi-VN';
  const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
    Math.round(amount)
  );
  return `${formatted} VND`;
}

export interface EventDateTileParts {
  day: string;
  month: string;
  weekday: string;
  time: string;
}

export function formatEventDateTile(iso: string | null | undefined, lang: string): EventDateTileParts | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const locale = lang.startsWith('en') ? 'en-US' : 'vi-VN';

  const day = new Intl.DateTimeFormat(locale, {
    timeZone: VN_TIMEZONE,
    day: '2-digit',
  }).format(date);

  const monthRaw = new Intl.DateTimeFormat(locale, {
    timeZone: VN_TIMEZONE,
    month: 'short',
  }).format(date);

  const weekday = new Intl.DateTimeFormat(locale, {
    timeZone: VN_TIMEZONE,
    weekday: 'short',
  }).format(date);

  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);

  return {
    day,
    month: monthRaw.toUpperCase(),
    weekday,
    time,
  };
}

export function formatEventDateTimeVn(iso: string | null | undefined, lang: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const locale = lang.startsWith('en') ? 'en-US' : 'vi-VN';
  const formatted = new Intl.DateTimeFormat(locale, {
    timeZone: VN_TIMEZONE,
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return `${formatted} (GMT+7)`;
}

export function formatEventTimeWindowVn(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  lang: string
): string {
  if (!startsAt) return '';
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return '';
  const locale = lang.startsWith('en') ? 'en-US' : 'vi-VN';

  const ymdFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dateFmt = new Intl.DateTimeFormat(locale, {
    timeZone: VN_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  if (!endsAt) {
    return `${dateFmt.format(start)} · ${timeFmt.format(start)} (GMT+7)`;
  }
  const end = new Date(endsAt);
  if (Number.isNaN(end.getTime())) {
    return `${dateFmt.format(start)} · ${timeFmt.format(start)} (GMT+7)`;
  }

  if (ymdFmt.format(start) === ymdFmt.format(end)) {
    return `${dateFmt.format(start)} · ${timeFmt.format(start)}–${timeFmt.format(end)} (GMT+7)`;
  }
  return `${dateFmt.format(start)} ${timeFmt.format(start)} → ${dateFmt.format(end)} ${timeFmt.format(end)} (GMT+7)`;
}

/** Converts an ISO-8601 timestamp into `YYYY-MM-DDTHH:mm` in `Asia/Ho_Chi_Minh`. */
export function isoToVnDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const hour = pick('hour');
  const minute = pick('minute');
  if (!year || !month || !day || !hour || !minute) return '';
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

/** Converts a `datetime-local` value (`YYYY-MM-DDTHH:mm`) to an explicit `+07:00` ISO string. */
export function vnDateTimeLocalToIso(localValue: string): string {
  const trimmed = localValue.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00${VN_UTC_OFFSET}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}${VN_UTC_OFFSET}`;
  }
  return trimmed;
}

export function buildDefaultFutureVnLocal(hoursAhead: number): string {
  const target = new Date(Date.now() + hoursAhead * 3_600_000);
  target.setMinutes(0, 0, 0);
  return isoToVnDateTimeLocal(target.toISOString());
}

export function getTeamInitials(name: string | null | undefined, fallback: string): string {
  const cleaned = (name ?? '').trim();
  if (!cleaned) return fallback;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0].charAt(0)}${words[words.length - 1].charAt(0)}`.toUpperCase();
}

export function matchScore(event: NewsEventDetails | null | undefined): string | null {
  if (!event || event.status === 'CANCELLED' || !Number.isInteger(event.teamAScore) || !Number.isInteger(event.teamBScore)) return null;
  return String(event.teamAScore) + ' – ' + String(event.teamBScore);
}

export function registrationOpen(event: NewsEventDetails, nowMs: number): boolean {
  return deriveEventTemporalStatus(event, nowMs) === 'UPCOMING'
    && nowMs < Date.parse(event.registrationDeadline || event.startsAt)
    && Boolean((event.registrationUrl?.trim() && isSafeExternalUrl(event.registrationUrl)) || event.contactPhone?.trim());
}

export interface NewsFeedPlan {
  hero: NewsArticleItem | null;
  scheduleRailEvents: NewsArticleItem[];
  mosaicItems: NewsArticleItem[];
  remainingItems: NewsArticleItem[];
}

/**
 * Selects a non-repetitive editorial + sports-event layout plan based on
 * item types, layouts, and chronological proximity rather than uniform grids.
 */
export function buildNewsFeedPlan(
  filtered: NewsArticleItem[],
  nowMs: number = Date.now()
): NewsFeedPlan {
  if (filtered.length === 0) {
    return { hero: null, scheduleRailEvents: [], mosaicItems: [], remainingItems: [] };
  }

  const eventItems = filtered.filter((a) => Boolean(a.event));

  const sortedScheduleEvents = [...eventItems].sort((a, b) => {
    const statusA = deriveEventTemporalStatus(a.event, nowMs);
    const statusB = deriveEventTemporalStatus(b.event, nowMs);
    const rank = (s: EventTemporalStatus) =>
      s === 'ONGOING' ? 0 : s === 'UPCOMING' ? 1 : s === 'ENDED' ? 2 : 3;
    const rankDiff = rank(statusA) - rank(statusB);
    if (rankDiff !== 0) return rankDiff;
    const startA = Date.parse(a.event?.startsAt ?? '') || 0;
    const startB = Date.parse(b.event?.startsAt ?? '') || 0;
    return statusA === 'ENDED' || statusA === 'CANCELLED' ? startB - startA : startA - startB;
  });

  // Keep magazine features in the lead when the event board is present.
  const activeEventHero =
    sortedScheduleEvents.find((a) => {
      const s = deriveEventTemporalStatus(a.event, nowMs);
      return a.featured && (s === 'ONGOING' || s === 'UPCOMING');
    }) ??
    sortedScheduleEvents.find((a) => {
      const s = deriveEventTemporalStatus(a.event, nowMs);
      return s === 'ONGOING' || s === 'UPCOMING';
    });

  const featuredAny = filtered.find((a) => a.featured);
  const editorial = filtered.filter((item) => !item.event);
  const hero = editorial.find((item) => item.featured) ?? editorial[0] ?? activeEventHero ?? featuredAny ?? filtered[0] ?? null;

  const afterHero = filtered.filter((a) => a.id !== hero?.id);

  // Asymmetric feature mosaic takes up to 3 visually distinct items when there are at least 2 items left
  const mosaicItems = afterHero.length >= 2 ? afterHero.slice(0, Math.min(3, afterHero.length)) : [];
  const mosaicIds = new Set(mosaicItems.map((i) => i.id));
  const remainingItems = afterHero.filter((a) => !mosaicIds.has(a.id));

  return {
    hero,
    scheduleRailEvents: sortedScheduleEvents.slice(0, 6),
    mosaicItems,
    remainingItems,
  };
}
