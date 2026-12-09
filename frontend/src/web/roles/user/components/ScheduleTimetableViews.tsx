import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Moon,
  Plus,
  QrCode,
  Sparkles,
  Sun,
  Sunset,
} from 'lucide-react';
import type { CustomerSchedule } from '@shared/types/marketplace';
import {
  asCalendarDate,
  dateInVietnam,
  formatScheduleUnit,
  formatSlotDuration,
  isInactiveScheduleStatus,
  mondayOf,
  offsetDate,
  shortDate,
  slotDurationMinutes,
  slotTime,
  statuses,
} from '@shared/utils/customerSchedule';
import {
  getHolidayForDate,
  getUpcomingHolidays,
  HOLIDAY_THEMES,
  type HolidayDefinition,
} from '@shared/utils/vietnamHolidays';

export type ScheduleBooking = CustomerSchedule['bookings'][number];
export type ScheduleFilterId = 'ALL' | 'ACTIVE' | 'CONFIRMED' | 'HELD' | 'COMPLETED' | 'INACTIVE';

const START_HOUR = 6;
const DAYTIME_END_HOUR = 18; // Ca 1..Ca 12 (06:00..17:00)
const FULL_END_HOUR = 23; // Ca 1..Ca 17 (06:00..22:00)
const HOUR_HEIGHT = 54; // px per hour slot — crisp compact rhythm

const HOLIDAY_PARTICLES = [
  { left: '8%', size: 14, delay: '-1.2s', duration: '9.5s' },
  { left: '24%', size: 18, delay: '-4.2s', duration: '11.2s' },
  { left: '42%', size: 13, delay: '-2.6s', duration: '8.8s' },
  { left: '62%', size: 17, delay: '-6.0s', duration: '12.0s' },
  { left: '82%', size: 14, delay: '-3.1s', duration: '10.2s' },
  { left: '16%', size: 12, delay: '-7.5s', duration: '12.8s' },
  { left: '54%', size: 15, delay: '-0.5s', duration: '10.6s' },
  { left: '74%', size: 13, delay: '-5.2s', duration: '9.6s' },
  { left: '34%', size: 16, delay: '-8.4s', duration: '11.8s' },
] as const;

const vnTimePartsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Returns minutes since 00:00 in Asia/Ho_Chi_Minh timezone. */
export function minutesInVietnam(date: Date): number {
  const parts = vnTimePartsFormatter.formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hour * 60 + minute;
}

/** ISO week number (1..53) for a YYYY-MM-DD calendar date. */
export function isoWeekNumber(dayStr: string): number {
  const d = asCalendarDate(dayStr);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function formatDdMm(dayStr: string): string {
  return `${dayStr.slice(8, 10)}/${dayStr.slice(5, 7)}`;
}

/** Full clear Vietnamese / English weekday labels matching internal timetable grids. */
function formatWeekdayTitle(dayStr: string, isEn: boolean): string {
  const wd = asCalendarDate(dayStr).getUTCDay(); // 0=Sun..6=Sat
  if (isEn) {
    return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][wd] ?? '';
  }
  return ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][wd] ?? '';
}

function getSlotBandClass(hour: number): string {
  if (hour < 12) return 'bg-[#175136] text-white border-b border-white/15';
  if (hour < 18) return 'bg-[#13422C] text-white border-b border-white/15';
  return 'bg-[#0D2E1F] text-[#E7F7D4] border-b border-white/12';
}

interface PositionedEvent {
  booking: ScheduleBooking;
  startMin: number;
  endMin: number;
  col: number;
  colCount: number;
}

/** Assigns non-overlapping sub-columns for simultaneous bookings on the same day. */
function layoutDayEvents(dayBookings: ScheduleBooking[]): PositionedEvent[] {
  const items = dayBookings
    .map((booking) => {
      const startMin = minutesInVietnam(new Date(booking.slotStart));
      const rawEnd = minutesInVietnam(new Date(booking.slotEnd));
      const duration = slotDurationMinutes(booking);
      const endMin = rawEnd > startMin ? rawEnd : Math.min(24 * 60, startMin + duration);
      return { booking, startMin, endMin: Math.max(startMin + 30, endMin) };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const positioned: PositionedEvent[] = [];
  let cluster: Array<{ booking: ScheduleBooking; startMin: number; endMin: number; col: number }> = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const maxCol = Math.max(...cluster.map((c) => c.col)) + 1;
    for (const c of cluster) {
      positioned.push({ ...c, colCount: maxCol });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of items) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }
    const usedCols = new Set(
      cluster.filter((c) => c.endMin > item.startMin).map((c) => c.col)
    );
    let col = 0;
    while (usedCols.has(col)) col += 1;
    cluster.push({ ...item, col });
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flushCluster();
  return positioned;
}

/* ============================================================================
 * Shared Festive Week Banner (shown when displayed week includes 1+ holidays)
 * ============================================================================ */
function WeekHolidayBanner({
  days,
  isEn,
  onBrowse,
}: {
  days: string[];
  isEn: boolean;
  onBrowse: () => void;
}) {
  const { t } = useTranslation();

  const weekHolidays = useMemo(() => {
    const items: Array<{ day: string; holiday: HolidayDefinition }> = [];
    for (const day of days) {
      const h = getHolidayForDate(day);
      if (h) items.push({ day, holiday: h });
    }
    return items;
  }, [days]);

  if (weekHolidays.length === 0) return null;

  const primary = weekHolidays[0].holiday;
  const theme = HOLIDAY_THEMES[primary.theme];

  return (
    <div
      className={`relative overflow-hidden border-b px-5 py-3 ${theme.bannerClass}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/10 blur-2xl"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 text-xl shadow-inner backdrop-blur-xs ring-1 ring-white/25">
            {primary.emoji}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/18 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white ring-1 ring-white/25">
                <Sparkles aria-hidden="true" className="h-3 w-3" />
                {t('userExtra.schedulePage.holidayWeekTag')}
              </span>
              <span className="text-sm font-extrabold tracking-tight text-white">
                {weekHolidays
                  .map(
                    ({ day, holiday }) =>
                      `${holiday.emoji} ${isEn ? holiday.nameEn : holiday.nameVi} (${formatDdMm(day)})`
                  )
                  .join(' · ')}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-white/85">
              {t('userExtra.schedulePage.holidayBannerNote')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBrowse}
          className="ap-no-print inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#123624] shadow-sm transition-colors hover:bg-[#E7F7D4] cursor-pointer"
        >
          <span>{t('userExtra.schedulePage.holidayBookCta')}</span>
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. Compact Internal Sidebar: Mini Month Calendar + Upcoming Holidays + Legend
 * ============================================================================ */
interface MiniCalendarSidebarProps {
  weekStart: string;
  today: string;
  byDay: Map<string, ScheduleBooking[]>;
  filter: ScheduleFilterId;
  stats: {
    confirmed: number;
    held: number;
    completed: number;
    inactive: number;
    active: number;
    totalHours: number;
  };
  onSelectWeek: (monday: string) => void;
  onSelectFilter: (filter: ScheduleFilterId) => void;
  onBrowse: () => void;
}

export function TimetableSidebar({
  weekStart,
  today,
  byDay,
  filter,
  stats,
  onSelectWeek,
  onSelectFilter,
  onBrowse,
}: MiniCalendarSidebarProps) {
  const { t, i18n } = useTranslation();
  const isEn = Boolean(i18n.resolvedLanguage?.startsWith('en'));
  const locale = isEn ? 'en-US' : 'vi-VN';

  const [viewMonth, setViewMonth] = useState(() => {
    const d = asCalendarDate(weekStart);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
  });

  useEffect(() => {
    const d = asCalendarDate(weekStart);
    setViewMonth({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
  }, [weekStart]);

  const monthLabel = useMemo(() => {
    const d = new Date(Date.UTC(viewMonth.year, viewMonth.month, 1));
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    }).format(d);
  }, [locale, viewMonth.month, viewMonth.year]);

  const weekdayHeaders = useMemo(
    () => (isEn ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] : ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']),
    [isEn]
  );

  const calendarCells = useMemo(() => {
    const firstOfMonth = `${viewMonth.year}-${String(viewMonth.month + 1).padStart(2, '0')}-01`;
    const gridStart = mondayOf(firstOfMonth);
    return Array.from({ length: 42 }, (_, idx) => {
      const dayStr = offsetDate(gridStart, idx);
      const d = asCalendarDate(dayStr);
      const inMonth = d.getUTCMonth() === viewMonth.month;
      const inSelectedWeek = dayStr >= weekStart && dayStr <= offsetDate(weekStart, 6);
      const hasBooking = (byDay.get(dayStr)?.length ?? 0) > 0;
      const holiday = getHolidayForDate(dayStr);
      return {
        dayStr,
        dayNum: d.getUTCDate(),
        inMonth,
        isToday: dayStr === today,
        inSelectedWeek,
        hasBooking,
        holiday,
      };
    });
  }, [byDay, today, viewMonth.month, viewMonth.year, weekStart]);

  const upcomingHolidays = useMemo(() => getUpcomingHolidays(today, 4), [today]);

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

  const legendItems: Array<{
    id: ScheduleFilterId;
    label: string;
    count: number;
    dot: string;
    activeRing: string;
  }> = [
    {
      id: 'CONFIRMED',
      label: t('userExtra.schedulePage.filterConfirmed'),
      count: stats.confirmed,
      dot: 'bg-emerald-600',
      activeRing: 'border-[#16422C] bg-[#EFF8F2]',
    },
    {
      id: 'HELD',
      label: t('userExtra.schedulePage.filterHeld'),
      count: stats.held,
      dot: 'bg-amber-500',
      activeRing: 'border-amber-400 bg-amber-50/70',
    },
    {
      id: 'COMPLETED',
      label: t('userExtra.schedulePage.filterCompleted'),
      count: stats.completed,
      dot: 'bg-sky-500',
      activeRing: 'border-sky-400 bg-sky-50/70',
    },
    {
      id: 'INACTIVE',
      label: t('userExtra.schedulePage.filterInactive'),
      count: stats.inactive,
      dot: 'bg-neutral-400',
      activeRing: 'border-neutral-400 bg-neutral-100',
    },
  ];

  return (
    <aside className="ap-no-print hidden w-[262px] shrink-0 space-y-4 xl:block">
      {/* Mini Month Calendar */}
      <div className="rounded-[22px] border border-[#DCE7DE] bg-white p-4 shadow-[0_8px_24px_rgba(15,36,26,0.03)]">
        <div className="flex items-center justify-between gap-1">
          <h3 className="text-xs font-extrabold capitalize tracking-tight text-[#12291E]">
            {monthLabel}
          </h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={t('userExtra.schedulePage.prevMonthAria')}
              onClick={() => shiftMonth(-1)}
              className="grid h-7 w-7 place-items-center rounded-lg border border-[#E2ECE4] text-[#2B4E3C] transition-colors hover:bg-[#F1F7F3] cursor-pointer"
            >
              <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={t('userExtra.schedulePage.nextMonthAria')}
              onClick={() => shiftMonth(1)}
              className="grid h-7 w-7 place-items-center rounded-lg border border-[#E2ECE4] text-[#2B4E3C] transition-colors hover:bg-[#F1F7F3] cursor-pointer"
            >
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-7 gap-y-1 text-center">
          {weekdayHeaders.map((wd) => (
            <span
              key={wd}
              className="py-1 text-[10px] font-bold uppercase tracking-wide text-[#64748B]"
            >
              {wd}
            </span>
          ))}
          {calendarCells.map((cell) => {
            const holidayName = cell.holiday
              ? isEn
                ? cell.holiday.nameEn
                : cell.holiday.nameVi
              : undefined;
            return (
              <button
                key={cell.dayStr}
                type="button"
                title={holidayName}
                onClick={() => onSelectWeek(mondayOf(cell.dayStr))}
                className={`relative mx-auto flex h-7 w-7 flex-col items-center justify-center rounded-lg text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                  cell.isToday
                    ? 'bg-[#16422C] font-extrabold text-white shadow-xs'
                    : cell.inSelectedWeek
                      ? cell.holiday
                        ? 'bg-[#FEE2E2] font-extrabold text-[#991B1B] ring-1 ring-[#FCA5A5]'
                        : 'bg-[#E5F4EA] font-bold text-[#16422C]'
                      : cell.holiday && cell.inMonth
                        ? 'bg-[#FFF1F2] font-bold text-[#BE123C] hover:bg-[#FFE4E6]'
                        : cell.inMonth
                          ? 'text-[#1E293B] hover:bg-[#F1F7F3]'
                          : 'text-neutral-300 hover:bg-neutral-50'
                }`}
              >
                <span>{cell.dayNum}</span>
                {cell.holiday && !cell.isToday && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-rose-500"
                  />
                )}
                {cell.hasBooking && (
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0.5 h-1 w-1 rounded-full ${
                      cell.isToday ? 'bg-[#E7F7D4]' : 'bg-[#16422C]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onSelectWeek(mondayOf(today))}
          className="mt-3 w-full rounded-xl border border-[#DCE7DE] bg-[#F6FAF7] py-1.5 text-[11px] font-bold text-[#16422C] transition-colors hover:bg-[#EBF4EE] cursor-pointer"
        >
          {t('userExtra.schedulePage.jumpTodayBtn')}
        </button>
      </div>

      {/* Upcoming Holidays Quick Jump Card */}
      <div className="rounded-[22px] border border-[#DCE7DE] bg-white p-4 shadow-[0_8px_24px_rgba(15,36,26,0.03)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#526B5E]">
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-amber-500" />
            <span>{t('userExtra.schedulePage.upcomingHolidaysTitle')}</span>
          </h3>
        </div>
        <p className="mt-1 text-[10.5px] text-[#64748B]">
          {t('userExtra.schedulePage.upcomingHolidaysHint')}
        </p>

        <div className="mt-2.5 space-y-1.5">
          {upcomingHolidays.map((entry) => {
            const targetWeek = mondayOf(entry.date);
            const active = targetWeek === weekStart;
            const theme = HOLIDAY_THEMES[entry.holiday.theme];
            return (
              <button
                key={`${entry.date}-${entry.holiday.key}`}
                type="button"
                onClick={() => onSelectWeek(targetWeek)}
                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#16422C] bg-[#EFF8F2] ring-1 ring-[#16422C]/20'
                    : 'border-[#EBF1EC] bg-[#FAFDFB] hover:border-[#C9DDD0] hover:bg-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="text-base leading-none" aria-hidden="true">
                    {entry.holiday.emoji}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[11.5px] font-bold text-[#12291E]">
                      {isEn ? entry.holiday.nameEn : entry.holiday.nameVi}
                    </span>
                    <span className="block text-[10px] font-semibold tabular-nums text-[#64748B]">
                      {formatDdMm(entry.date)}/{entry.date.slice(0, 4)}
                    </span>
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold ${theme.badgeClass}`}
                >
                  {isEn ? entry.holiday.shortEn : entry.holiday.shortVi}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Status Legend & Quick Filter */}
      <div className="rounded-[22px] border border-[#DCE7DE] bg-white p-4 shadow-[0_8px_24px_rgba(15,36,26,0.03)]">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#526B5E]">
            {t('userExtra.schedulePage.legendTitle')}
          </h3>
          {filter !== 'ALL' && (
            <button
              type="button"
              onClick={() => onSelectFilter('ALL')}
              className="text-[11px] font-bold text-[#16422C] hover:underline cursor-pointer"
            >
              {t('userExtra.schedulePage.filterAll')}
            </button>
          )}
        </div>

        <div className="mt-2.5 space-y-1.5">
          {legendItems.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectFilter(active ? 'ALL' : item.id)}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? item.activeRing
                    : 'border-transparent bg-[#F8FAF8] text-[#284336] hover:border-[#DCE7DE] hover:bg-white'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.dot}`} aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#16422C] ring-1 ring-[#DCE7DE]">
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Week Summary Card */}
      <div className="rounded-[22px] border border-[#245A3E]/20 bg-gradient-to-br from-[#123624] to-[#1A4D33] p-4 text-white shadow-[0_10px_26px_rgba(18,54,36,0.18)]">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#BFE3CC]">
          <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
          <span>{t('userExtra.schedulePage.weekSummaryTitle')}</span>
        </div>
        <p className="mt-2 text-lg font-extrabold tabular-nums text-[#E7F7D4]">
          {t('userExtra.schedulePage.weekTotalHours', { hours: stats.totalHours })}
        </p>
        <p className="mt-0.5 text-[11px] text-[#C8E4D2]">
          06:00 – 23:00 · {t('userExtra.schedulePage.timezoneBadge')}
        </p>
        <button
          type="button"
          onClick={onBrowse}
          className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#E7F7D4] px-3 py-2 text-xs font-extrabold text-[#123624] transition-colors hover:bg-white cursor-pointer"
        >
          <Plus aria-hidden="true" className="h-3.5 w-3.5" />
          <span>{t('userExtra.schedulePage.findCourtsBtn')}</span>
        </button>
      </div>
    </aside>
  );
}

/* ============================================================================
 * 2. HANU-Inspired Dual-Axis Pro Timetable (Ca 1..17 | Mon..Sun | 06:00..22:00)
 * ============================================================================ */
interface WeeklyHourlyTimetableProps {
  days: string[];
  today: string;
  nowMs: number;
  byDay: Map<string, ScheduleBooking[]>;
  activeBookingId?: string;
  collapseInactive: boolean;
  filter: ScheduleFilterId;
  showEvening: boolean;
  onPreviousWeek: () => void;
  onNextWeek: () => void;
  onOpenBooking: (id: string, showTicket?: boolean) => void;
  onBrowse: () => void;
}

export function WeeklyHourlyTimetable({
  days,
  today,
  nowMs,
  byDay,
  activeBookingId,
  collapseInactive,
  filter,
  showEvening,
  onPreviousWeek,
  onNextWeek,
  onOpenBooking,
  onBrowse,
}: WeeklyHourlyTimetableProps) {
  const { t, i18n } = useTranslation();
  const isEn = Boolean(i18n.resolvedLanguage?.startsWith('en'));
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const endHour = showEvening ? FULL_END_HOUR : DAYTIME_END_HOUR;
  const hours = useMemo(
    () => Array.from({ length: endHour - START_HOUR }, (_, i) => START_HOUR + i),
    [endHour]
  );

  const nowMinutes = minutesInVietnam(new Date(nowMs));
  const nowInRange = nowMinutes >= START_HOUR * 60 && nowMinutes <= endHour * 60;
  const nowTopPx = ((nowMinutes - START_HOUR * 60) / 60) * HOUR_HEIGHT;
  const nowLabel = vnTimePartsFormatter.format(new Date(nowMs));
  const weekContainsToday = days.includes(today);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let targetHour = START_HOUR;
    const allMins: number[] = [];
    for (const day of days) {
      for (const b of byDay.get(day) ?? []) {
        allMins.push(minutesInVietnam(new Date(b.slotStart)));
      }
    }
    if (allMins.length > 0) {
      targetHour = Math.max(START_HOUR, Math.floor(Math.min(...allMins) / 60) - 1);
    }
    el.scrollTop = Math.max(0, (targetHour - START_HOUR) * HOUR_HEIGHT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days[0]]);

  const totalHeight = hours.length * HOUR_HEIGHT;

  return (
    <div className="flex flex-col">
      {/* Festive Holiday Week Announcement Banner */}
      <WeekHolidayBanner days={days} isEn={isEn} onBrowse={onBrowse} />

      {/* Dual-Axis Bookend Header: [←] | Thứ 2 (07/12) .. Chủ Nhật (13/12) | [→] */}
      <div className="grid grid-cols-[76px_repeat(7,minmax(0,1fr))_70px] border-b border-[#CFE0D5] bg-[#F6FAF7]">
        <button
          type="button"
          onClick={onPreviousWeek}
          aria-label={t('schedule.prevWeek')}
          title={t('schedule.prevWeek')}
          className="group flex flex-col items-center justify-center border-r border-[#D6E5DB] bg-[#EFF6F1] px-1 py-2.5 text-[#16422C] transition-colors hover:bg-[#16422C] hover:text-white cursor-pointer"
        >
          <ChevronLeft
            aria-hidden="true"
            className="h-4 w-4 transition-transform group-hover:-translate-x-0.5"
          />
          <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wider opacity-75">
            {t('userExtra.schedulePage.slotAxisHeader')}
          </span>
        </button>

        {days.map((day) => {
          const isToday = day === today;
          const holiday = getHolidayForDate(day);
          const holidayTheme = holiday ? HOLIDAY_THEMES[holiday.theme] : null;
          const rawDayBookings = byDay.get(day) ?? [];
          const visibleCount =
            collapseInactive && filter === 'ALL'
              ? rawDayBookings.filter((b) => !isInactiveScheduleStatus(b.status)).length
              : rawDayBookings.length;

          return (
            <div
              key={day}
              title={holiday ? (isEn ? holiday.nameEn : holiday.nameVi) : undefined}
              className={`relative flex flex-col items-center justify-center border-r border-[#DCE7DE] px-1.5 py-2.5 text-center ${
                holidayTheme
                  ? holidayTheme.headerBg
                  : isToday
                    ? 'bg-[#E5F4EB]'
                    : 'bg-[#F8FBF9]'
              }`}
            >
              {/* Top Accent Bar (Shimmering Festive Gradient or Today Emerald) */}
              {holidayTheme ? (
                <span
                  aria-hidden="true"
                  className={`ap-holiday-bar-shimmer absolute inset-x-0 top-0 h-[3.5px] ${holidayTheme.headerTopBar}`}
                />
              ) : isToday ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[3.5px] bg-[#16422C]"
                />
              ) : null}

              {/* HANU-style Weekday + (dd/mm) */}
              <div className="flex flex-wrap items-baseline justify-center gap-1 leading-tight">
                <span
                  className={`text-[12.5px] font-extrabold tracking-tight ${
                    isToday ? 'text-[#16422C]' : 'text-[#13291F]'
                  }`}
                >
                  {formatWeekdayTitle(day, isEn)}
                </span>
                <time
                  dateTime={day}
                  className={`text-[11px] font-bold tabular-nums ${
                    isToday
                      ? 'rounded-full bg-[#16422C] px-1.5 py-0.5 text-[10px] text-white'
                      : 'text-[#60796B]'
                  }`}
                >
                  ({formatDdMm(day)})
                </time>
              </div>

              {/* Holiday Pill / Booking Count / Today Tag */}
              <div className="mt-1 flex min-h-[20px] flex-wrap items-center justify-center gap-1">
                {holiday && holidayTheme ? (
                  <span
                    className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold leading-none shadow-2xs ${holidayTheme.badgeClass}`}
                  >
                    <span aria-hidden="true">{holiday.emoji}</span>
                    <span className="truncate">
                      {isEn ? holiday.shortEn : holiday.shortVi}
                    </span>
                  </span>
                ) : visibleCount > 0 ? (
                  <span className="rounded-full bg-[#16422C]/10 px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#16422C]">
                    {t('schedule.slotCount', { count: visibleCount })}
                  </span>
                ) : isToday ? (
                  <span className="rounded-full bg-[#16422C]/10 px-2 py-0.5 text-[10px] font-bold text-[#16422C]">
                    {t('userExtra.schedulePage.todayBadge')}
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onNextWeek}
          aria-label={t('schedule.nextWeek')}
          title={t('schedule.nextWeek')}
          className="group flex flex-col items-center justify-center bg-[#EFF6F1] px-1 py-2.5 text-[#16422C] transition-colors hover:bg-[#16422C] hover:text-white cursor-pointer"
        >
          <ChevronRight
            aria-hidden="true"
            className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
          />
          <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wider opacity-75">
            {t('userExtra.schedulePage.hourAxisHeader')}
          </span>
        </button>
      </div>

      {/* Scrollable Dual-Axis Grid Body */}
      <div
        ref={scrollRef}
        className="ap-timetable-scroll relative max-h-[654px] overflow-y-auto overscroll-contain bg-white"
      >
        <div
          className="relative grid grid-cols-[76px_repeat(7,minmax(0,1fr))_70px]"
          style={{ height: `${totalHeight}px` }}
        >
          {/* LEFT AXIS: Solid Emerald/Pine Slot Labels (Ca 1 .. Ca 17) */}
          <div className="relative border-r border-[#123826]/20 bg-[#13422C]">
            {hours.map((hour, idx) => {
              const top = idx * HOUR_HEIGHT;
              const slotNum = idx + 1;
              return (
                <div
                  key={`left-${hour}`}
                  style={{ top: `${top}px`, height: `${HOUR_HEIGHT}px` }}
                  className={`absolute inset-x-0 flex flex-col items-center justify-center px-1 text-center ${getSlotBandClass(hour)}`}
                >
                  <span className="text-[12px] font-extrabold tracking-tight tabular-nums leading-none">
                    {t('userExtra.schedulePage.slotIndexLabel', { num: slotNum })}
                  </span>
                  {hour === 6 && (
                    <span className="mt-1 rounded bg-white/15 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-[#E7F7D4]">
                      {t('userExtra.schedulePage.sessionMorning')}
                    </span>
                  )}
                  {hour === 12 && (
                    <span className="mt-1 rounded bg-white/15 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-[#E7F7D4]">
                      {t('userExtra.schedulePage.sessionAfternoon')}
                    </span>
                  )}
                  {hour === 18 && (
                    <span className="mt-1 rounded bg-[#E7F7D4]/20 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-[#E7F7D4]">
                      {t('userExtra.schedulePage.sessionEvening')}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* CENTER 7 DAY COLUMNS */}
          {days.map((day) => {
            const isToday = day === today;
            const isFutureOrToday = day >= today;
            const holiday = getHolidayForDate(day);
            const holidayTheme = holiday ? HOLIDAY_THEMES[holiday.theme] : null;
            const rawBookings = byDay.get(day) ?? [];
            const visibleBookings =
              collapseInactive && filter === 'ALL'
                ? rawBookings.filter((b) => !isInactiveScheduleStatus(b.status))
                : rawBookings;
            const positionedEvents = layoutDayEvents(visibleBookings);

            return (
              <div
                key={day}
                className={`relative overflow-hidden border-r border-[#DCE7DE] ${
                  holidayTheme
                    ? holidayTheme.columnTint
                    : isToday
                      ? 'bg-[#F3FAF5]/60'
                      : 'bg-white'
                }`}
              >
                {/* Gentle GPU-Animated Festive Particles on Holiday Columns */}
                {holiday && holidayTheme && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-[1] overflow-hidden select-none"
                  >
                    {HOLIDAY_PARTICLES.map((p, idx) => (
                      <span
                        key={idx}
                        className="ap-holiday-particle absolute -top-4 leading-none"
                        style={{
                          left: p.left,
                          fontSize: `${p.size}px`,
                          color: holidayTheme.particleColor,
                          animationDelay: p.delay,
                          animationDuration: p.duration,
                        }}
                      >
                        {holidayTheme.particleGlyph}
                      </span>
                    ))}
                    <div className="absolute bottom-3 right-2 text-[28px] opacity-[0.14]">
                      {holiday.emoji}
                    </div>
                  </div>
                )}

                {/* Hourly Cells (Hover to Quick-Book) */}
                {hours.map((hour, idx) => {
                  const top = idx * HOUR_HEIGHT;
                  const isPrimeEvening = hour >= 18 && hour <= 21;
                  const isSessionDivider = hour === 12 || hour === 18;
                  const cellHourLabel = formatHourLabel(hour);

                  return (
                    <div
                      key={hour}
                      style={{ top: `${top}px`, height: `${HOUR_HEIGHT}px` }}
                      className={`group/cell absolute inset-x-0 z-[2] border-b border-[#E8F0EB] ${
                        isSessionDivider ? 'border-t border-t-[#C9DDD0]' : ''
                      } ${isPrimeEvening && !isToday && !holidayTheme ? 'bg-[#FAFCFA]' : ''}`}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[#EFF5F1]"
                      />
                      {isFutureOrToday && (
                        <button
                          type="button"
                          onClick={onBrowse}
                          aria-label={`${t('userExtra.schedulePage.bookSlotAt', { time: cellHourLabel })} (${shortDate.format(asCalendarDate(day))})`}
                          className="ap-no-print flex h-full w-full items-center justify-center opacity-0 transition-opacity hover:bg-[#16422C]/[0.05] hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[#C5DEC9] bg-white/95 px-2 py-0.5 text-[10px] font-bold text-[#16422C] shadow-2xs">
                            <Plus aria-hidden="true" className="h-3 w-3" />
                            <span>{cellHourLabel}</span>
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Live Current-Time Line on Today */}
                {isToday && nowInRange && (
                  <div
                    aria-hidden="true"
                    style={{ top: `${nowTopPx}px` }}
                    className="pointer-events-none absolute inset-x-0 z-20 -translate-y-1/2"
                  >
                    <div className="relative h-[2px] w-full bg-rose-500">
                      <span className="absolute -left-1.5 -top-[4px] h-2.5 w-2.5 rounded-full border-2 border-white bg-rose-600 shadow-xs" />
                    </div>
                  </div>
                )}

                {/* Proportionally Positioned Booking Event Cards */}
                {positionedEvents.map(({ booking, startMin, endMin, col, colCount }) => {
                  if (startMin >= endHour * 60 || endMin <= START_HOUR * 60) return null;
                  const clampedStart = Math.max(START_HOUR * 60, startMin);
                  const clampedEnd = Math.min(endHour * 60, Math.max(clampedStart + 30, endMin));
                  const topPx = ((clampedStart - START_HOUR * 60) / 60) * HOUR_HEIGHT + 2;
                  const heightPx = Math.max(
                    38,
                    ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT - 4
                  );
                  const widthPct = 100 / colCount;
                  const leftPct = col * widthPct;

                  const meta = statuses[booking.status];
                  const isSelected = booking.reservationId === activeBookingId;
                  const unitLabel = formatScheduleUnit(booking.unitNumber);
                  const compact = heightPx < 64;

                  return (
                    <button
                      key={booking.reservationId}
                      type="button"
                      onClick={() => onOpenBooking(booking.reservationId, booking.status === 'CONFIRMED')}
                      style={{
                        top: `${topPx}px`,
                        height: `${heightPx}px`,
                        left: `calc(${leftPct}% + 3px)`,
                        width: `calc(${widthPct}% - 6px)`,
                      }}
                      className={`group absolute z-10 overflow-hidden rounded-xl border text-left transition-shadow transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#16422C] bg-[#E7F5EC] shadow-[0_8px_20px_rgba(22,66,44,0.18)] ring-2 ring-[#16422C]/35'
                          : `${meta.cardBg} shadow-[0_3px_10px_rgba(15,23,42,0.07)] hover:z-20 hover:shadow-md`
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute inset-y-0 left-0 w-1.5 ${meta.accent}`}
                      />
                      <div className="flex h-full flex-col justify-between py-1.5 pl-3 pr-2">
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-[10.5px] font-extrabold tabular-nums text-[#16422C]">
                              {slotTime(booking)}
                            </span>
                            {booking.status === 'CONFIRMED' && (
                              <QrCode
                                aria-hidden="true"
                                className="h-3 w-3 shrink-0 text-[#16422C] opacity-75 group-hover:opacity-100"
                              />
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11.5px] font-bold leading-tight text-[#0F241A]">
                            {booking.groupName}
                          </p>
                          {!compact && (
                            <p className="mt-0.5 truncate text-[10px] text-[#526B5E]">
                              {booking.venueName}
                            </p>
                          )}
                        </div>

                        {!compact && (
                          <div className="mt-1 flex items-center justify-between gap-1">
                            <span className="inline-flex items-center gap-1 truncate rounded-md bg-white/90 px-1.5 py-0.5 text-[9.5px] font-bold text-[#16422C] ring-1 ring-[#DCE7DE]">
                              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
                              {unitLabel}
                            </span>
                            <span className="shrink-0 text-[9.5px] font-semibold tabular-nums text-[#526B5E]">
                              {formatSlotDuration(slotDurationMinutes(booking))}
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}

          {/* RIGHT AXIS: Mirrored Solid Emerald/Pine Clock Column (06:00 .. 22:00) */}
          <div className="relative border-l border-[#123826]/20 bg-[#13422C]">
            {hours.map((hour, idx) => {
              const top = idx * HOUR_HEIGHT;
              return (
                <div
                  key={`right-${hour}`}
                  style={{ top: `${top}px`, height: `${HOUR_HEIGHT}px` }}
                  className={`absolute inset-x-0 flex items-center justify-center px-1 text-center ${getSlotBandClass(hour)}`}
                >
                  <span className="text-[12px] font-extrabold tabular-nums tracking-tight">
                    {formatHourLabel(hour)}
                  </span>
                </div>
              );
            })}

            {/* Current Time Pill on Right Axis */}
            {weekContainsToday && nowInRange && (
              <div
                style={{ top: `${nowTopPx}px` }}
                className="pointer-events-none absolute inset-x-1 z-30 -translate-y-1/2 rounded-md bg-rose-600 px-1 py-0.5 text-center text-[10px] font-extrabold tabular-nums text-white shadow-sm ring-1 ring-white/40"
              >
                {nowLabel}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. Classic Internal Session Matrix (Sáng / Chiều / Tối × Mon..Sun) + Holidays
 * ============================================================================ */
interface SessionMatrixTimetableProps {
  days: string[];
  today: string;
  byDay: Map<string, ScheduleBooking[]>;
  activeBookingId?: string;
  collapseInactive: boolean;
  filter: ScheduleFilterId;
  onOpenBooking: (id: string, showTicket?: boolean) => void;
  onBrowse: () => void;
}

export function SessionMatrixTimetable({
  days,
  today,
  byDay,
  activeBookingId,
  collapseInactive,
  filter,
  onOpenBooking,
  onBrowse,
}: SessionMatrixTimetableProps) {
  const { t, i18n } = useTranslation();
  const isEn = Boolean(i18n.resolvedLanguage?.startsWith('en'));

  const sessions = [
    {
      id: 'MORNING' as const,
      title: t('userExtra.schedulePage.sessionMorning'),
      range: t('userExtra.schedulePage.sessionMorningRange'),
      minStart: 0,
      minEnd: 12 * 60,
      icon: Sun,
      badgeBg: 'bg-amber-50 text-amber-800 border-amber-200/80',
      rowHeaderBg: 'bg-[#FFFDF6]',
    },
    {
      id: 'AFTERNOON' as const,
      title: t('userExtra.schedulePage.sessionAfternoon'),
      range: t('userExtra.schedulePage.sessionAfternoonRange'),
      minStart: 12 * 60,
      minEnd: 18 * 60,
      icon: Sunset,
      badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-200/80',
      rowHeaderBg: 'bg-[#F8FCF9]',
    },
    {
      id: 'EVENING' as const,
      title: t('userExtra.schedulePage.sessionEvening'),
      range: t('userExtra.schedulePage.sessionEveningRange'),
      minStart: 18 * 60,
      minEnd: 24 * 60,
      icon: Moon,
      badgeBg: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
      rowHeaderBg: 'bg-[#F8F9FD]',
    },
  ];

  return (
    <div className="flex flex-col">
      <WeekHolidayBanner days={days} isEn={isEn} onBrowse={onBrowse} />

      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse table-fixed">
          <thead>
            <tr className="border-b border-[#DCE7DE] bg-[#F7FAF8]">
              <th className="w-[116px] border-r border-[#E4EDE7] px-3 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-[#526B5E]">
                {t('userExtra.schedulePage.timeColumnHeader')}
              </th>
              {days.map((day) => {
                const isToday = day === today;
                const holiday = getHolidayForDate(day);
                const holidayTheme = holiday ? HOLIDAY_THEMES[holiday.theme] : null;
                return (
                  <th
                    key={day}
                    className={`relative border-r border-[#E6EFE9] px-2 py-3 text-center last:border-r-0 ${
                      holidayTheme
                        ? holidayTheme.headerBg
                        : isToday
                          ? 'bg-[#E8F5ED]'
                          : ''
                    }`}
                  >
                    {holidayTheme ? (
                      <span
                        aria-hidden="true"
                        className={`ap-holiday-bar-shimmer absolute inset-x-0 top-0 h-[3.5px] ${holidayTheme.headerTopBar}`}
                      />
                    ) : isToday ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-[3.5px] bg-[#16422C]"
                      />
                    ) : null}
                    <div
                      className={`text-[12px] font-extrabold ${
                        isToday ? 'text-[#16422C]' : 'text-[#13291F]'
                      }`}
                    >
                      {formatWeekdayTitle(day, isEn)}{' '}
                      <span className="text-[11px] font-bold tabular-nums text-[#60796B]">
                        ({formatDdMm(day)})
                      </span>
                    </div>
                    {holiday && holidayTheme && (
                      <div className="mt-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold leading-none ${holidayTheme.badgeClass}`}
                        >
                          <span aria-hidden="true">{holiday.emoji}</span>
                          <span>{isEn ? holiday.shortEn : holiday.shortVi}</span>
                        </span>
                      </div>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E4EDE7]">
            {sessions.map((session) => {
              const Icon = session.icon;
              return (
                <tr key={session.id}>
                  <th
                    scope="row"
                    className={`border-r border-[#E4EDE7] px-3 py-4 text-left align-top ${session.rowHeaderBg}`}
                  >
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${session.badgeBg}`}
                    >
                      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                    </span>
                    <div className="mt-2 text-xs font-extrabold text-[#14291F]">
                      {session.title}
                    </div>
                    <div className="mt-0.5 text-[10.5px] font-semibold tabular-nums text-[#64748B]">
                      {session.range}
                    </div>
                  </th>

                  {days.map((day) => {
                    const isToday = day === today;
                    const isFutureOrToday = day >= today;
                    const holiday = getHolidayForDate(day);
                    const holidayTheme = holiday ? HOLIDAY_THEMES[holiday.theme] : null;
                    const rawBookings = byDay.get(day) ?? [];
                    const cellBookings = rawBookings.filter((b) => {
                      if (collapseInactive && filter === 'ALL' && isInactiveScheduleStatus(b.status)) {
                        return false;
                      }
                      const startMin = minutesInVietnam(new Date(b.slotStart));
                      return startMin >= session.minStart && startMin < session.minEnd;
                    });

                    return (
                      <td
                        key={`${session.id}-${day}`}
                        className={`h-[146px] border-r border-[#E6EFE9] p-2 align-top last:border-r-0 ${
                          holidayTheme
                            ? holidayTheme.columnTint
                            : isToday
                              ? 'bg-[#F3FAF5]/55'
                              : 'bg-white'
                        }`}
                      >
                        {cellBookings.length === 0 ? (
                          isFutureOrToday ? (
                            <button
                              type="button"
                              onClick={onBrowse}
                              className="group flex h-full min-h-[126px] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-transparent text-[11px] font-semibold text-transparent transition-colors hover:border-[#CBE0D1] hover:bg-[#F4FAF6] hover:text-[#16422C] cursor-pointer"
                            >
                              <span className="grid h-6 w-6 place-items-center rounded-full bg-transparent text-transparent transition-colors group-hover:bg-[#16422C] group-hover:text-white">
                                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                              </span>
                              <span>{t('userExtra.schedulePage.bookDayCta')}</span>
                            </button>
                          ) : (
                            <div className="flex h-full min-h-[126px] items-center justify-center text-xs text-neutral-300">
                              —
                            </div>
                          )
                        ) : (
                          <div className="space-y-1.5">
                            {cellBookings.map((booking) => {
                              const meta = statuses[booking.status];
                              const isSelected = booking.reservationId === activeBookingId;
                              const unitLabel = formatScheduleUnit(booking.unitNumber);
                              return (
                                <div
                                  key={booking.reservationId}
                                  className={`relative overflow-hidden rounded-xl border transition-shadow ${
                                    isSelected
                                      ? 'border-[#16422C] bg-[#EAF6EE] ring-1 ring-[#16422C]/30'
                                      : `${meta.cardBg} hover:shadow-xs`
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`absolute inset-y-0 left-0 w-1 ${meta.accent}`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => onOpenBooking(booking.reservationId)}
                                    className="block w-full py-2 pl-2.5 pr-2 text-left cursor-pointer"
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="whitespace-nowrap text-[10.5px] font-extrabold tabular-nums text-[#16422C]">
                                        {slotTime(booking)}
                                      </span>
                                      {booking.status === 'CONFIRMED' && (
                                        <QrCode aria-hidden="true" className="h-3 w-3 shrink-0 text-[#16422C]" />
                                      )}
                                    </div>
                                    <p className="mt-1 line-clamp-1 text-[11px] font-bold text-[#0F241A]">
                                      {booking.groupName}
                                    </p>
                                    <p className="mt-0.5 line-clamp-1 text-[10px] text-[#526B5E]">
                                      {booking.venueName}
                                    </p>
                                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1">
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${meta.color}`}
                                      >
                                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
                                        {meta.label}
                                      </span>
                                      <span className="shrink-0 whitespace-nowrap rounded bg-white/90 px-1.5 py-0.5 text-[9px] font-bold text-[#16422C] ring-1 ring-[#DCE7DE]">
                                        {unitLabel}
                                      </span>
                                    </div>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
