import type { NewsArticleItem, NewsEventDetails } from '@shared/types/marketplace';
import { matchScore, registrationOpen, VN_TIMEZONE } from './newsEventHelpers';

const sports = [
  ['Bóng đá', 'Football', 'soccer', 'bong da san co nhan tao', 'bong da mini', 'football 5', 'football 7'],
  ['Pickleball', 'Pickleball', 'pickle ball'],
  ['Cầu lông', 'Badminton'],
  ['Tennis', 'Tennis', 'quan vot'],
  ['Bóng rổ', 'Basketball'],
  ['Bóng chuyền', 'Volleyball'],
  ['Bóng bàn', 'Table tennis', 'ping pong'],
];

export function searchKey(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/\s+/g, ' ');
}

const aliases = new Map(sports.flatMap(row => row.map(name => [searchKey(name), row] as const)));
export function sportKey(name: string) {
  const key = searchKey(name);
  const row = aliases.get(key) ?? (/^bong da (san )?(5|7|11)( nguoi)?$/.test(key) ? sports[0] : undefined);
  return row ? searchKey(row[0]) : key;
}
export function sportLabel(name: string, lang: string) {
  return aliases.get(sportKey(name))?.[lang.startsWith('en') ? 1 : 0] ?? name.trim();
}
export function sportOptions(articles: NewsArticleItem[], lang: string) {
  const names = new Map<string, string>();
  for (const name of [...sports.map(s => s[0]), ...articles.map(a => a.event?.sportName)]) {
    if (name?.trim() && !names.has(sportKey(name))) names.set(sportKey(name), sportLabel(name, lang));
  }
  return names;
}
export function sportCover(name: string) {
  const covers: Record<string, string> = {
    'bong da': '/images/news/news-football-matchnight.jpg',
    'cau long': '/images/news/news-tennis-aerial.jpg',
    'bong ro': '/images/news/news-tournament-arena.jpg',
    tennis: '/images/news/news-tennis-aerial.jpg',
    pickleball: '/images/news/news-pickleball-pro.jpg',
  };
  const key = sportKey(name);
  return Object.hasOwn(covers, key) ? covers[key] : '/images/news/news-yield-stadium.jpg';
}

const day = new Intl.DateTimeFormat('vi-VN', { timeZone: VN_TIMEZONE, day: '2-digit', month: '2-digit', year: 'numeric' });
const time = new Intl.DateTimeFormat('vi-VN', { timeZone: VN_TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const vnDay = (date: number | string) => day.format(new Date(date));
// Match the UI timezone even when the browser uses a different calendar order.
export const vnDateKey = (date: number | string) => {
  const parts = day.formatToParts(new Date(date));
  return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type)?.value).join('-');
};
export const vnPreviousDateKey = (now: number) => vnDateKey(now - 86400_000);
export const vnTime = (date: string) => time.format(new Date(date));
export type VenueStory = NewsArticleItem & { event: NewsEventDetails };
export const deadline = (item: VenueStory) => item.event.registrationDeadline || item.event.startsAt;

export function sportsFeed(articles: NewsArticleItem[], now: number, preview = false) {
  const results = articles.filter((a): a is VenueStory => a.category === 'MATCH' && !!a.event &&
    !!matchScore(a.event) && Date.parse(a.event.endsAt) <= now)
    .sort((a, b) => Date.parse(b.event.endsAt) - Date.parse(a.event.endsAt));
  const today = results.filter(a => vnDay(a.event.endsAt) === vnDay(now));
  const cups = articles.filter((a): a is VenueStory => a.category === 'TOURNAMENT' && !!a.event && registrationOpen(a.event, now, preview))
    .sort((a, b) => Date.parse(deadline(a)) - Date.parse(deadline(b)));
  const fixtures = articles.filter((a): a is VenueStory => a.category === 'MATCH' && !!a.event &&
    a.event.status !== 'CANCELLED' && !matchScore(a.event) && Date.parse(a.event.endsAt) > now)
    .sort((a,b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt));
  return { results, today, cups, fixtures };
}

export function frontPage(articles: NewsArticleItem[], now: number, preview = false) {
  const { today, cups } = sportsFeed(articles, now, preview);
  const active = articles.filter(a => a.event?.status !== 'CANCELLED');
  const lead = today[0] ?? active.find(a => a.featured) ?? active[0] ?? articles[0];
  const ordered = new Set([lead, ...cups.slice(0, 1), ...active, ...articles]);
  ordered.delete(lead);
  const rest = [...ordered];
  return { lead, side: rest.slice(0, 4), more: rest.slice(4) };
}
