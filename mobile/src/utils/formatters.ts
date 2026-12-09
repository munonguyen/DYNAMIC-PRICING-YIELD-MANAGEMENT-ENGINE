import { getCurrentMobileLanguage } from '@/i18n';

function getIntlLocale(): 'en-US' | 'vi-VN' {
  return getCurrentMobileLanguage() === 'en' ? 'en-US' : 'vi-VN';
}

export function formatRating(rating?: number | null): string {
  return typeof rating === 'number' && Number.isFinite(rating) && rating >= 1 && rating <= 5
    ? rating.toFixed(1)
    : '—';
}

export function formatReviewStars(rating?: number | null): string {
  return typeof rating === 'number' && Number.isFinite(rating) && rating >= 1 && rating <= 5
    ? '★'.repeat(Math.round(rating))
    : '—';
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString(getIntlLocale())}₫`;
}

export function formatCompactCount(count: number): string {
  const locale = getIntlLocale();
  if (count >= 1000) {
    const raw = (count / 1000).toFixed(1);
    return locale === 'vi-VN' ? `${raw.replace('.', ',')}k` : `${raw}k`;
  }
  return count.toLocaleString(locale);
}

export function formatSlotWindow(startIso: string, endIso?: string): string {
  const s = new Date(startIso);
  if (Number.isNaN(s.getTime())) return startIso;
  const locale = getIntlLocale();
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = s.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
  if (!endIso) {
    return `${pad(s.getHours())}:${pad(s.getMinutes())} • ${day}`;
  }
  const e = new Date(endIso);
  return `${pad(s.getHours())}:${pad(s.getMinutes())} – ${pad(e.getHours())}:${pad(e.getMinutes())} • ${day}`;
}

export function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const locale = getIntlLocale();
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = d.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return `${pad(d.getHours())}:${pad(d.getMinutes())} • ${datePart}`;
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}
