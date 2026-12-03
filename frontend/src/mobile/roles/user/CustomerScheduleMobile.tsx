import { useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus, RefreshCw, Ticket } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CustomerScheduleBooking } from '@shared/types/marketplace';
import {
  asCalendarDate,
  calendarDay,
  dateInVietnam,
  formatScheduleUnit,
  formatSlotDuration,
  fullDate,
  isInactiveScheduleStatus,
  shortDate,
  slotDurationMinutes,
  slotTime,
  statuses,
} from '@shared/utils/customerSchedule';

const weekLabelKeys = [
  'schedule.weekdays.mon',
  'schedule.weekdays.tue',
  'schedule.weekdays.wed',
  'schedule.weekdays.thu',
  'schedule.weekdays.fri',
  'schedule.weekdays.sat',
  'schedule.weekdays.sun',
] as const;

const weekButton =
  'grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#DCE7DE] bg-white text-[#16422C] transition hover:bg-emerald-50 cursor-pointer';

interface MobileScheduleWeekProps {
  days: string[];
  today: string;
  activeDay: string;
  loaded: boolean;
  byDay: ReadonlyMap<string, CustomerScheduleBooking[]>;
  onDayChange: (day: string) => void;
  onPreviousWeek: () => void;
  onNextWeek: () => void;
}

export function MobileScheduleWeek({
  days,
  today,
  activeDay,
  byDay,
  loaded,
  onDayChange,
  onPreviousWeek,
  onNextWeek,
}: MobileScheduleWeekProps) {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('schedule.weekSectionAria')}
      className="rounded-[22px] border border-[#DFEAE1] bg-white px-2.5 pb-2.5 pt-3 shadow-xs lg:hidden"
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-bold tabular-nums text-[#173C2B]">
          {shortDate.format(asCalendarDate(days[0]))} – {fullDate.format(asCalendarDate(days[6]))}
        </h2>
        <div className="flex gap-1.5">
          <button type="button" aria-label={t('schedule.prevWeek')} onClick={onPreviousWeek} className={weekButton}>
            <ChevronLeft aria-hidden="true" className="h-[18px] w-[18px]" />
          </button>
          <button type="button" aria-label={t('schedule.nextWeek')} onClick={onNextWeek} className={weekButton}>
            <ChevronRight aria-hidden="true" className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      <div aria-label={t('schedule.pickDayAria')} className="mt-2.5 grid grid-cols-7 gap-1 rounded-[18px] bg-[#F3F7F4] p-1">
        {days.map((day, index) => {
          const date = asCalendarDate(day);
          const dayBookings = byDay.get(day) ?? [];
          const activeCount = dayBookings.filter((b) => !isInactiveScheduleStatus(b.status)).length;
          const totalCount = dayBookings.length;
          const selected = day === activeDay;
          return (
            <button
              key={day}
              type="button"
              aria-pressed={selected}
              aria-current={day === today ? 'date' : undefined}
              aria-label={`${calendarDay.format(date)} ${shortDate.format(date)}${loaded ? t('schedule.daySlotCountAria', { count: totalCount }) : ''}`}
              onClick={() => onDayChange(day)}
              className={`flex min-h-[68px] min-w-0 flex-col items-center justify-center rounded-[14px] py-1.5 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#16422C] ${
                selected
                  ? 'bg-[#16422C] text-white shadow-[0_4px_12px_rgba(22,66,44,0.22)]'
                  : day === today
                    ? 'bg-[#E2EFE6] text-[#16422C] ring-1 ring-[#16422C]/20'
                    : 'text-[#374C42] hover:bg-[#E8F0EA]'
              }`}
            >
              <span className={`text-[10px] font-semibold ${selected ? 'text-[#E7F7D4]' : 'text-[#475F51]'}`}>
                {t(weekLabelKeys[index])}
              </span>
              <span className="text-[16px] font-bold leading-6 tabular-nums">
                {date.getUTCDate().toString().padStart(2, '0')}
              </span>
              <span
                aria-hidden="true"
                className={`mt-0.5 min-h-3.5 min-w-3.5 rounded-full px-1 text-[9px] font-bold leading-3.5 tabular-nums ${
                  activeCount > 0
                    ? selected
                      ? 'bg-[#E7F7D4] text-[#16422C]'
                      : 'bg-[#16422C] text-white'
                    : totalCount > 0
                      ? selected
                        ? 'bg-white/20 text-white/90'
                        : 'bg-neutral-200/90 text-neutral-600'
                      : ''
                }`}
              >
                {activeCount > 0 ? activeCount : totalCount > 0 ? totalCount : ''}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

interface MobileScheduleAgendaProps {
  activeDay: string;
  today: string;
  bookings: CustomerScheduleBooking[];
  upcomingDay: string | null;
  onToday: () => void;
  onRefresh: () => void;
  onDayChange: (day: string) => void;
  onOpenBooking: (id: string, showTicket?: boolean) => void;
  onBrowse?: () => void;
  collapseInactive?: boolean;
  busy: boolean;
  error: boolean;
}

export function MobileScheduleAgenda({
  activeDay,
  today,
  bookings,
  upcomingDay,
  onToday,
  onRefresh,
  onDayChange,
  onOpenBooking,
  onBrowse,
  collapseInactive = false,
  busy,
  error,
}: MobileScheduleAgendaProps) {
  const { t, i18n } = useTranslation();
  const [expandedInactive, setExpandedInactive] = useState(false);
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const agendaDate = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'numeric',
  });
  const displayedDate = asCalendarDate(activeDay);

  const primaryBookings = collapseInactive
    ? bookings.filter((b) => !isInactiveScheduleStatus(b.status))
    : bookings;
  const inactiveBookings = collapseInactive
    ? bookings.filter((b) => isInactiveScheduleStatus(b.status))
    : [];

  const renderCard = (booking: CustomerScheduleBooking) => {
    const meta = statuses[booking.status];
    const duration = formatSlotDuration(slotDurationMinutes(booking));
    const unitLabel = formatScheduleUnit(booking.unitNumber);
    return (
      <li
        key={booking.reservationId}
        className={`relative overflow-hidden rounded-[20px] border bg-white shadow-[0_4px_14px_rgba(22,66,44,0.04)] transition ${meta.cardBg}`}
      >
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${meta.accent}`} />
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => onOpenBooking(booking.reservationId)}
          className="block w-full min-w-0 py-3.5 pl-4 pr-3.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#16422C]"
        >
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <span className="text-base font-bold leading-6 tabular-nums tracking-tight text-[#16422C]">
                {slotTime(booking)}
              </span>
              <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-neutral-600">
                {duration}
              </span>
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.color}`}>
              {meta.label}
            </span>
          </span>
          <span className="mt-2 flex items-center justify-between gap-2">
            <span className="min-w-0">
              <span className="block break-words text-sm font-bold leading-snug text-[#183226]">
                {booking.groupName}
              </span>
              <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#4B6255]">
                <span className="truncate">{booking.venueName}</span>
                <span aria-hidden="true">·</span>
                <span className="rounded bg-[#EFF5F1] px-1.5 py-0.5 text-[11px] font-semibold text-[#16422C]">
                  {unitLabel}
                </span>
              </span>
            </span>
            <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[#476B55]" />
          </span>
        </button>
        {booking.status === 'CONFIRMED' && (
          <div className="border-t border-[#EDF2EE] bg-[#F9FCFA] px-3 py-2">
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => onOpenBooking(booking.reservationId, true)}
              className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-xl bg-[#16422C] px-3.5 text-xs font-semibold text-[#E7F7D4] transition hover:bg-[#0F261A] cursor-pointer"
            >
              <Ticket aria-hidden="true" className="h-3.5 w-3.5" /> {t('schedule.openTicketBtn')}
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <section aria-label={t('schedule.dayAgendaAria')} className="mt-4 lg:hidden">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold capitalize leading-tight text-[#1A382B]">
            {agendaDate.format(displayedDate)}
          </h2>
          {!busy && !error && (
            <p className="mt-0.5 text-xs font-medium text-[#50645A]">
              {activeDay === today ? t('schedule.todayPrefix') : ''}
              {t('schedule.slotCount', { count: bookings.length })}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {activeDay !== today && (
            <button
              type="button"
              onClick={onToday}
              className="h-10 rounded-xl border border-[#DCE7DE] bg-white px-3 text-xs font-bold text-[#16422C] hover:bg-emerald-50 cursor-pointer"
            >
              {t('schedule.todayBtn')}
            </button>
          )}
          <button
            type="button"
            aria-label={t('schedule.refreshAria')}
            onClick={onRefresh}
            className={weekButton}
          >
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {busy && (
        <p role="status" className="rounded-[20px] border border-[#DFEAE1] bg-white p-4 text-sm text-neutral-600">
          {t('schedule.loading')}
        </p>
      )}

      {!busy && !error && bookings.length === 0 && (
        <div className="rounded-[20px] border border-dashed border-[#CEDDD2] bg-white p-6 text-center">
          <CalendarDays aria-hidden="true" className="mx-auto h-6 w-6 text-[#41604C]" />
          <p className="mt-2 text-sm font-semibold text-[#3A5345]">{t('schedule.emptyDay')}</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {upcomingDay && (
              <button
                type="button"
                onClick={() => onDayChange(upcomingDay)}
                className="inline-flex min-h-10 items-center rounded-xl bg-[#EAF3ED] px-3.5 text-xs font-bold text-[#16422C] hover:bg-[#E0EDE4] cursor-pointer"
              >
                {t('schedule.viewUpcoming', { date: shortDate.format(asCalendarDate(upcomingDay)) })}
              </button>
            )}
            {onBrowse && activeDay >= today && (
              <button
                type="button"
                onClick={onBrowse}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 text-xs font-semibold text-white hover:bg-[#0F261A] cursor-pointer"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                {t('userExtra.schedulePage.bookDayCta')}
              </button>
            )}
          </div>
        </div>
      )}

      {bookings.length > 0 && (
        <div className="space-y-2.5">
          {primaryBookings.length > 0 && (
            <ol className="space-y-2.5" aria-label={t('schedule.slotsListAria')}>
              {primaryBookings.map(renderCard)}
            </ol>
          )}

          {inactiveBookings.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setExpandedInactive((v) => !v)}
                className="flex w-full items-center justify-between rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-neutral-600 hover:bg-neutral-50 cursor-pointer"
              >
                <span>{t('userExtra.schedulePage.collapsedInactiveBtn', { count: inactiveBookings.length })}</span>
                {expandedInactive ? (
                  <ChevronUp aria-hidden="true" className="h-4 w-4 text-neutral-400" />
                ) : (
                  <ChevronDown aria-hidden="true" className="h-4 w-4 text-neutral-400" />
                )}
              </button>
              {expandedInactive && (
                <ol className="mt-2 space-y-2" aria-label={t('schedule.slotsListAria')}>
                  {inactiveBookings.map(renderCard)}
                </ol>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function findUpcomingScheduleDay(bookings: CustomerScheduleBooking[], activeDay: string, now: number) {
  const next = bookings.find(
    (booking) =>
      (booking.status === 'HELD' || booking.status === 'CONFIRMED') && Date.parse(booking.slotEnd) >= now
  );
  if (!next) return null;
  const nextDay = dateInVietnam(new Date(next.slotStart));
  return nextDay === activeDay ? null : nextDay;
}
