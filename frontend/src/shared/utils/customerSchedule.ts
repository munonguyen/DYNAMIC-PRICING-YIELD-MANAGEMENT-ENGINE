import type { CustomerScheduleBooking } from '@shared/types/marketplace';
import i18n, { getCurrentLanguage } from '@shared/i18n';

const ZONE = 'Asia/Ho_Chi_Minh';
const venueDate = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

function localeTag(): string {
  return getCurrentLanguage() === 'en' ? 'en-GB' : 'vi-VN';
}

export const calendarDay = {
  format: (date: Date) =>
    new Intl.DateTimeFormat(getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN', {
      timeZone: 'UTC',
      weekday: 'short',
    }).format(date),
};

export const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: '2-digit' });

export const fullDate = {
  format: (date: Date) =>
    new Intl.DateTimeFormat(localeTag(), {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date),
};

export const time = {
  format: (date: Date) =>
    new Intl.DateTimeFormat(localeTag(), {
      timeZone: ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date),
};

export const statuses: Record<CustomerScheduleBooking['status'], { label: string; color: string; accent: string; dot: string; cardBg: string }> = {
  HELD: {
    get label() { return i18n.t('schedule.statuses.HELD'); },
    color: 'bg-amber-100 text-amber-900 ring-1 ring-amber-300/60',
    accent: 'bg-amber-500',
    dot: 'bg-amber-500',
    cardBg: 'border-amber-200/90 bg-amber-50/35 hover:border-amber-400',
  },
  CONFIRMED: {
    get label() { return i18n.t('schedule.statuses.CONFIRMED'); },
    color: 'bg-[#E7F7D4] text-[#16422C] ring-1 ring-[#8ED06B]/50',
    accent: 'bg-[#16422C]',
    dot: 'bg-emerald-500',
    cardBg: 'border-[#CBE2D2] bg-gradient-to-br from-white to-[#F4FAF6] hover:border-[#16422C]/50',
  },
  COMPLETED: {
    get label() { return i18n.t('schedule.statuses.COMPLETED'); },
    color: 'bg-sky-100 text-sky-900 ring-1 ring-sky-300/60',
    accent: 'bg-sky-600',
    dot: 'bg-sky-500',
    cardBg: 'border-sky-200/80 bg-sky-50/25 hover:border-sky-400',
  },
  CANCELLED: {
    get label() { return i18n.t('schedule.statuses.CANCELLED'); },
    color: 'bg-rose-50 text-rose-800 ring-1 ring-rose-200',
    accent: 'bg-rose-400',
    dot: 'bg-rose-400',
    cardBg: 'border-neutral-200/80 bg-neutral-50/70 opacity-80 hover:opacity-100',
  },
  EXPIRED: {
    get label() { return i18n.t('schedule.statuses.EXPIRED'); },
    color: 'bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200/80',
    accent: 'bg-neutral-300',
    dot: 'bg-neutral-400',
    cardBg: 'border-neutral-200/75 bg-neutral-50/65 opacity-80 hover:opacity-100',
  },
  NO_SHOW: {
    get label() { return i18n.t('schedule.statuses.NO_SHOW'); },
    color: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
    accent: 'bg-slate-400',
    dot: 'bg-slate-400',
    cardBg: 'border-slate-200/80 bg-slate-50/65 opacity-80 hover:opacity-100',
  },
};

export function isInactiveScheduleStatus(status: CustomerScheduleBooking['status']): boolean {
  return status === 'EXPIRED' || status === 'CANCELLED' || status === 'NO_SHOW';
}

export function formatScheduleUnit(unitNumber: string): string {
  const trimmed = (unitNumber || '').trim();
  const match = /^SAN[_ -]?0*(\d+)$/i.exec(trimmed);
  if (match) {
    return i18n.t('userExtra.schedulePage.unitFormatted', { num: match[1].padStart(2, '0') });
  }
  return trimmed;
}

export function slotDurationMinutes(booking: Pick<CustomerScheduleBooking, 'slotStart' | 'slotEnd'>): number {
  const diff = Math.round((Date.parse(booking.slotEnd) - Date.parse(booking.slotStart)) / 60_000);
  return Number.isFinite(diff) && diff > 0 ? diff : 60;
}

export function formatSlotDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs > 0 && mins > 0) {
    return i18n.t('userExtra.schedulePage.durationHoursMinutes', { hours: hrs, mins });
  }
  if (hrs > 0) {
    return i18n.t('userExtra.schedulePage.durationHours', { hours: hrs });
  }
  return i18n.t('userExtra.schedulePage.durationMinutes', { mins });
}

export function dateInVietnam(date: Date) {
  const parts = venueDate.formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function asCalendarDate(day: string) {
  return new Date(`${day}T00:00:00Z`);
}

export function offsetDate(day: string, offset: number) {
  const date = asCalendarDate(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function mondayOf(day: string) {
  return offsetDate(day, -((asCalendarDate(day).getUTCDay() + 6) % 7));
}

export function slotTime(booking: CustomerScheduleBooking) {
  const start = new Date(booking.slotStart);
  const end = new Date(booking.slotEnd);
  const nextDay = dateInVietnam(start) !== dateInVietnam(end);
  return `${time.format(start)}–${time.format(end)}${nextDay ? ` (${shortDate.format(asCalendarDate(dateInVietnam(end)))})` : ''}`;
}
