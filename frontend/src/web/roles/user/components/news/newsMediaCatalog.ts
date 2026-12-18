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
 * Replaces older shared stock thumbnails with brand-new editorial photography
 * and dedicated HD looping sport videos produced exclusively for /news.
 * Custom uploaded or external HTTPS cover URLs remain completely intact.
 */
const LEGACY_COVER_UPGRADES: Record<string, NewsMediaAsset> = {
  '/images/sport-complex-aerial.jpg': {
    cover: '/images/news/news-yield-stadium.jpg',
    videoWebm: '/videos/news/news-stadium-aerial.webm',
    videoMp4: '/videos/news/news-stadium-aerial.mp4',
  },
  '/images/court-pickleball-padel.jpg': {
    cover: '/images/news/news-pickleball-pro.jpg',
    videoWebm: '/videos/news/news-court-rally.webm',
    videoMp4: '/videos/news/news-court-rally.mp4',
  },
  '/images/court-pickleball-dome.jpg': {
    cover: '/images/news/news-pickleball-pro.jpg',
    videoWebm: '/videos/news/news-court-rally.webm',
    videoMp4: '/videos/news/news-court-rally.mp4',
  },
  '/images/real-pickleball-outdoor.jpg': {
    cover: '/images/news/news-pickleball-pro.jpg',
    videoWebm: '/videos/news/news-court-rally.webm',
    videoMp4: '/videos/news/news-court-rally.mp4',
  },
  '/images/real-pickleball-net.jpg': {
    cover: '/images/news/news-pickleball-pro.jpg',
    videoWebm: '/videos/news/news-court-rally.webm',
    videoMp4: '/videos/news/news-court-rally.mp4',
  },
  '/images/real-badminton-indoor.jpg': {
    cover: '/images/news/news-tennis-aerial.jpg',
    videoWebm: '/videos/news/news-outdoor-courts.webm',
    videoMp4: '/videos/news/news-outdoor-courts.mp4',
  },
  '/images/court-basketball-riverside.jpg': {
    cover: '/images/news/news-tournament-arena.jpg',
    videoWebm: '/videos/news/news-tournament-court.webm',
    videoMp4: '/videos/news/news-tournament-court.mp4',
  },
  '/images/sport-football-pitch.jpg': {
    cover: '/images/news/news-football-matchnight.jpg',
    videoWebm: '/videos/news/news-match-goal.webm',
    videoMp4: '/videos/news/news-match-goal.mp4',
  },
  '/images/court-football-night.jpg': {
    cover: '/images/news/news-football-matchnight.jpg',
    videoWebm: '/videos/news/news-match-goal.webm',
    videoMp4: '/videos/news/news-match-goal.mp4',
  },
  '/images/sport-tennis-sunny.jpg': {
    cover: '/images/news/news-clubhouse-community.jpg',
    videoWebm: '/videos/news/news-outdoor-courts.webm',
    videoMp4: '/videos/news/news-outdoor-courts.mp4',
  },
  '/images/court-tennis-pro.jpg': {
    cover: '/images/news/news-tennis-aerial.jpg',
    videoWebm: '/videos/news/news-court-rally.webm',
    videoMp4: '/videos/news/news-court-rally.mp4',
  },
  '/images/court-badminton-arena.jpg': {
    cover: '/images/news/news-tennis-aerial.jpg',
    videoWebm: '/videos/news/news-outdoor-courts.webm',
    videoMp4: '/videos/news/news-outdoor-courts.mp4',
  },
  '/images/real-basketball-indoor.jpg': {
    cover: '/images/news/news-tournament-arena.jpg',
    videoWebm: '/videos/news/news-tournament-court.webm',
    videoMp4: '/videos/news/news-tournament-court.mp4',
  },
  '/images/hero-fairway-complex.jpg': {
    cover: '/images/news/news-yield-stadium.jpg',
    videoWebm: '/videos/news/news-stadium-aerial.webm',
    videoMp4: '/videos/news/news-stadium-aerial.mp4',
  },
};

const SPORT_MEDIA: Record<string, NewsMediaAsset> = {
  'bong da': {
    cover: '/images/news/news-football-matchnight.jpg',
    videoWebm: '/videos/news/news-match-goal.webm',
    videoMp4: '/videos/news/news-match-goal.mp4',
  },
  pickleball: {
    cover: '/images/news/news-pickleball-pro.jpg',
    videoWebm: '/videos/news/news-court-rally.webm',
    videoMp4: '/videos/news/news-court-rally.mp4',
  },
  'cau long': {
    cover: '/images/news/news-tennis-aerial.jpg',
    videoWebm: '/videos/news/news-outdoor-courts.webm',
    videoMp4: '/videos/news/news-outdoor-courts.mp4',
  },
  tennis: {
    cover: '/images/news/news-tennis-aerial.jpg',
    videoWebm: '/videos/news/news-court-rally.webm',
    videoMp4: '/videos/news/news-court-rally.mp4',
  },
  'bong ro': {
    cover: '/images/news/news-tournament-arena.jpg',
    videoWebm: '/videos/news/news-tournament-court.webm',
    videoMp4: '/videos/news/news-tournament-court.mp4',
  },
};

const CATEGORY_MEDIA: Record<NewsCategory, NewsMediaAsset> = {
  YIELD_TECH: {
    cover: '/images/news/news-yield-stadium.jpg',
    videoWebm: '/videos/news/news-stadium-aerial.webm',
    videoMp4: '/videos/news/news-stadium-aerial.mp4',
  },
  COURT_GUIDE: {
    cover: '/images/news/news-pickleball-pro.jpg',
    videoWebm: '/videos/news/news-court-rally.webm',
    videoMp4: '/videos/news/news-court-rally.mp4',
  },
  FINANCE_LAW: {
    cover: '/images/news/news-football-matchnight.jpg',
    videoWebm: '/videos/news/news-match-goal.webm',
    videoMp4: '/videos/news/news-match-goal.mp4',
  },
  COMMUNITY: {
    cover: '/images/news/news-clubhouse-community.jpg',
    videoWebm: '/videos/news/news-outdoor-courts.webm',
    videoMp4: '/videos/news/news-outdoor-courts.mp4',
  },
  MATCH: {
    cover: '/images/news/news-football-matchnight.jpg',
    videoWebm: '/videos/news/news-match-goal.webm',
    videoMp4: '/videos/news/news-match-goal.mp4',
  },
  TOURNAMENT: {
    cover: '/images/news/news-tournament-arena.jpg',
    videoWebm: '/videos/news/news-tournament-court.webm',
    videoMp4: '/videos/news/news-tournament-court.mp4',
  },
  NOTICE: {
    cover: '/images/news/news-clubhouse-community.jpg',
    videoWebm: '/videos/news/news-outdoor-courts.webm',
    videoMp4: '/videos/news/news-outdoor-courts.mp4',
  },
};

const DEFAULT_MEDIA: NewsMediaAsset = {
  cover: '/images/news/news-yield-stadium.jpg',
  videoWebm: '/videos/news/news-stadium-aerial.webm',
  videoMp4: '/videos/news/news-stadium-aerial.mp4',
};

/**
 * Resolves the dedicated /news editorial cover image and looping HD sport video.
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

/** Resolves dedicated brand-new looping HD showcase videos + posters for empty Results / Open Tournaments boards. */
export function resolveBoardShowcaseMedia(kind: 'result' | 'registration', sport?: string): NewsMediaAsset {
  if (sport) {
    const bySport = SPORT_MEDIA[normalizeSportKey(sport)];
    if (bySport) return bySport;
  }
  return kind === 'result'
    ? {
        cover: '/images/news/news-match-action.jpg',
        videoWebm: '/videos/news/news-match-results.webm',
        videoMp4: '/videos/news/news-match-results.mp4',
      }
    : {
        cover: '/images/news/news-tournament-arena.jpg',
        videoWebm: '/videos/news/news-tournament-court.webm',
        videoMp4: '/videos/news/news-tournament-court.mp4',
      };
}
