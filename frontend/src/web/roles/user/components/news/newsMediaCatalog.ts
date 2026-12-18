import type { NewsArticleItem, NewsCategory } from '@shared/types/marketplace';

/** Local sport-key normalizer to avoid circular imports with sportsDesk -> newsEventHelpers. */
function normalizeSportKey(value: string): string {
  const k = value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
  if (k.includes('bong da') || k.includes('football') || k.includes('soccer') || k.includes('futsal')) return 'bong da';
  if (k.includes('pickle')) return 'pickleball';
  if (k.includes('cau long') || k.includes('badminton')) return 'cau long';
  if (k.includes('tennis') || k.includes('quan vot')) return 'tennis';
  if (k.includes('bong ro') || k.includes('basketball')) return 'bong ro';
  return k;
}

export interface NewsMediaAsset {
  cover: string;
  videoWebm?: string;
  videoMp4?: string;
}

/**
 * Replaces older low-resolution default stock thumbnails with ArenaPulse's newer
 * broadcast-grade stadium/court photography, while preserving any custom uploaded cover.
 */
const LEGACY_COVER_UPGRADES: Record<string, NewsMediaAsset> = {
  '/images/sport-complex-aerial.jpg': {
    cover: '/images/rankings/hero-stadium-bg.jpg',
    videoWebm: '/videos/hero-multisport.webm',
    videoMp4: '/videos/hero-multisport.mp4',
  },
  '/images/court-pickleball-padel.jpg': {
    cover: '/images/court-pickleball-indoor.jpg',
    videoWebm: '/videos/showcase-pickleball.webm',
    videoMp4: '/videos/showcase-pickleball.mp4',
  },
  '/images/court-pickleball-dome.jpg': {
    cover: '/images/court-pickleball-indoor.jpg',
    videoWebm: '/videos/showcase-pickleball.webm',
    videoMp4: '/videos/showcase-pickleball.mp4',
  },
  '/images/sport-football-pitch.jpg': {
    cover: '/images/real-football-night-turf.jpg',
    videoWebm: '/videos/showcase-football.webm',
    videoMp4: '/videos/showcase-football.mp4',
  },
  '/images/sport-tennis-sunny.jpg': {
    cover: '/images/rankings/venue-outdoor-court.jpg',
    videoWebm: '/videos/showcase-community.webm',
    videoMp4: '/videos/showcase-community.mp4',
  },
  '/images/hero-fairway-complex.jpg': {
    cover: '/images/rankings/venue-indoor-court.jpg',
    videoWebm: '/videos/hero-multisport.webm',
    videoMp4: '/videos/hero-multisport.mp4',
  },
};

const SPORT_MEDIA: Record<string, NewsMediaAsset> = {
  'bong da': {
    cover: '/images/real-football-night-turf.jpg',
    videoWebm: '/videos/showcase-football.webm',
    videoMp4: '/videos/showcase-football.mp4',
  },
  pickleball: {
    cover: '/images/court-pickleball-indoor.jpg',
    videoWebm: '/videos/showcase-pickleball.webm',
    videoMp4: '/videos/showcase-pickleball.mp4',
  },
  'cau long': {
    cover: '/images/rankings/venue-indoor-court.jpg',
    videoWebm: '/videos/showcase-badminton.webm',
    videoMp4: '/videos/showcase-badminton.mp4',
  },
  tennis: {
    cover: '/images/court-tennis-pro.jpg',
    videoWebm: '/videos/showcase-tennis.webm',
    videoMp4: '/videos/showcase-tennis.mp4',
  },
  'bong ro': {
    cover: '/images/real-basketball-outdoor.jpg',
    videoWebm: '/videos/showcase-basketball.webm',
    videoMp4: '/videos/showcase-basketball.mp4',
  },
};

const CATEGORY_MEDIA: Record<NewsCategory, NewsMediaAsset> = {
  YIELD_TECH: {
    cover: '/images/rankings/hero-stadium-bg.jpg',
    videoWebm: '/videos/hero-multisport.webm',
    videoMp4: '/videos/hero-multisport.mp4',
  },
  COURT_GUIDE: {
    cover: '/images/court-pickleball-indoor.jpg',
    videoWebm: '/videos/showcase-pickleball.webm',
    videoMp4: '/videos/showcase-pickleball.mp4',
  },
  FINANCE_LAW: {
    cover: '/images/real-football-night-turf.jpg',
    videoWebm: '/videos/showcase-football.webm',
    videoMp4: '/videos/showcase-football.mp4',
  },
  COMMUNITY: {
    cover: '/images/rankings/venue-outdoor-court.jpg',
    videoWebm: '/videos/showcase-community.webm',
    videoMp4: '/videos/showcase-community.mp4',
  },
  MATCH: {
    cover: '/images/real-football-night-turf.jpg',
    videoWebm: '/videos/showcase-football.webm',
    videoMp4: '/videos/showcase-football.mp4',
  },
  TOURNAMENT: {
    cover: '/images/rankings/trophy-showcase.jpg',
    videoWebm: '/videos/hero-multisport.webm',
    videoMp4: '/videos/hero-multisport.mp4',
  },
  NOTICE: {
    cover: '/images/rankings/venue-indoor-court.jpg',
    videoWebm: '/videos/showcase-community.webm',
    videoMp4: '/videos/showcase-community.mp4',
  },
};

const DEFAULT_MEDIA: NewsMediaAsset = {
  cover: '/images/rankings/hero-stadium-bg.jpg',
  videoWebm: '/videos/hero-multisport.webm',
  videoMp4: '/videos/hero-multisport.mp4',
};

/**
 * Resolves the crispest cover image and optional looping HD sport reel for a news story.
 * Custom uploaded or external HTTPS covers are preserved intact; legacy stock covers upgrade cleanly.
 */
export function resolveNewsMedia(
  article: Pick<NewsArticleItem, 'coverImageUrl' | 'event'> & Partial<Pick<NewsArticleItem, 'category'>>
): NewsMediaAsset {
  const rawCover = article.coverImageUrl?.trim() ?? '';
  const sport = article.event?.sportName ? SPORT_MEDIA[normalizeSportKey(article.event.sportName)] : undefined;
  const byCategory = article.category ? CATEGORY_MEDIA[article.category] : undefined;

  if (rawCover && Object.hasOwn(LEGACY_COVER_UPGRADES, rawCover)) {
    const upgraded = LEGACY_COVER_UPGRADES[rawCover];
    return {
      cover: upgraded.cover,
      videoWebm: sport?.videoWebm ?? upgraded.videoWebm,
      videoMp4: sport?.videoMp4 ?? upgraded.videoMp4,
    };
  }

  if (rawCover) {
    return {
      cover: rawCover,
      videoWebm: sport?.videoWebm ?? byCategory?.videoWebm ?? DEFAULT_MEDIA.videoWebm,
      videoMp4: sport?.videoMp4 ?? byCategory?.videoMp4 ?? DEFAULT_MEDIA.videoMp4,
    };
  }

  return sport ?? byCategory ?? DEFAULT_MEDIA;
}

/** Resolves a looping showcase video + poster for empty Results / Open Tournaments boards. */
export function resolveBoardShowcaseMedia(kind: 'result' | 'registration', sport?: string): NewsMediaAsset {
  if (sport) {
    const bySport = SPORT_MEDIA[normalizeSportKey(sport)];
    if (bySport) return bySport;
  }
  return kind === 'result'
    ? {
        cover: '/images/real-football-night-turf.jpg',
        videoWebm: '/videos/showcase-football.webm',
        videoMp4: '/videos/showcase-football.mp4',
      }
    : {
        cover: '/images/rankings/trophy-showcase.jpg',
        videoWebm: '/videos/showcase-badminton.webm',
        videoMp4: '/videos/showcase-badminton.mp4',
      };
}
