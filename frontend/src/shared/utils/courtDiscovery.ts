import { COURT_FORMATS } from '@shared/data/courtFormats';
import type { CourtFormatOption, PublishedListing, CourtDiscoveryFilters } from '@shared/types/marketplace';

export const courtFormatLabel = (f: CourtFormatOption, language: string) =>
  language.startsWith('en') ? f.labelEn : f.labelVi;

export const foldCourtText = (s: string) =>
  s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function formatsForSport(sportCode?: string): CourtFormatOption[] {
  const code = (sportCode ?? '').trim().toUpperCase();
  return COURT_FORMATS.filter((f) => f.sportCode === code).sort(
    (a, b) => a.simultaneousPlayers - b.simultaneousPlayers
  );
}

export function sportFormatBriefLabel(f: CourtFormatOption, language: string): string {
  const isEn = language.startsWith('en');
  return `${courtFormatLabel(f, language)} (${f.simultaneousPlayers}${isEn ? 'p' : 'ng'})`;
}

export function sportCapacitySummary(sportCode?: string, language = 'vi'): string {
  const list = formatsForSport(sportCode);
  if (!list.length) return '';
  const counts = Array.from(new Set(list.map((f) => f.simultaneousPlayers))).sort((a, b) => a - b);
  const unit = language.startsWith('en') ? 'players/court' : 'người/sân';
  return `${counts.join(' / ')} ${unit}`;
}

export function matchesCourtDiscovery(listing: PublishedListing, filters: CourtDiscoveryFilters): boolean {
  if (filters.rentalMode && (listing.rentalMode ?? 'FIXED_SLOT') !== filters.rentalMode) return false;
  if (filters.formatCode || filters.players) {
    if (!listing.playProfile?.configured) return false;
    return listing.playProfile.formats.some(
      (f) =>
        (!filters.formatCode || f.code === filters.formatCode) &&
        (!filters.players || f.simultaneousPlayers === filters.players)
    );
  }
  return true;
}

export function matchesDeclaredFormatQuery(listing: PublishedListing, query: string): boolean {
  if (!listing.playProfile?.configured || !query.trim()) return false;
  const q = foldCourtText(query.trim());
  return listing.playProfile.formats.some((f) =>
    [f.labelVi, f.labelEn, ...f.aliases].some((x) => foldCourtText(x).includes(q))
  );
}

/** Started-session billing illustration, positive VND HALF_UP; no payment or server state. */
export function calculateHourlySample(usedMinutes: number, hourlyRate = 100000, block = 15, minimum = 15, cap = 240) {
  if (
    ![usedMinutes, hourlyRate, block, minimum, cap].every(Number.isFinite) ||
    usedMinutes < 0 ||
    hourlyRate <= 0 ||
    block <= 0 ||
    minimum <= 0 ||
    cap < minimum ||
    minimum % block !== 0 ||
    cap % block !== 0
  ) {
    throw new Error('Invalid illustrative rental policy');
  }
  const billableMinutes = Math.min(cap, Math.max(minimum, Math.ceil(usedMinutes / block) * block));
  const rentalAmount = Math.round((hourlyRate * billableMinutes) / 60);
  const maximumPrepayment = Math.round((hourlyRate * cap) / 60);
  return {
    billableMinutes,
    rentalAmount,
    maximumPrepayment,
    difference: Math.max(0, maximumPrepayment - rentalAmount),
  };
}
