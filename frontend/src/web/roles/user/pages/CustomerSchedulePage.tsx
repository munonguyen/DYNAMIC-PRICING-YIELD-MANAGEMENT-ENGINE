import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock3,
  Copy,
  CreditCard,
  ExternalLink,
  LayoutGrid,
  List,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  Ticket,
  Timer,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import type { CustomerSchedule, MyTicketRecord } from '@shared/types/marketplace';
import { resolveTicketPassDisplay } from '@shared/utils/checkinMode';
import {
  asCalendarDate,
  calendarDay,
  dateInVietnam,
  formatScheduleUnit,
  formatSlotDuration,
  fullDate,
  isInactiveScheduleStatus,
  mondayOf,
  offsetDate,
  shortDate,
  slotDurationMinutes,
  slotTime,
  statuses,
  time,
} from '@shared/utils/customerSchedule';
import {
  findUpcomingScheduleDay,
  MobileScheduleAgenda,
  MobileScheduleWeek,
} from '@mobile/roles/user/CustomerScheduleMobile';

type Booking = CustomerSchedule['bookings'][number];
type ScheduleFilterId = 'ALL' | 'ACTIVE' | 'CONFIRMED' | 'HELD' | 'COMPLETED' | 'INACTIVE';
type ScheduleViewMode = 'GRID' | 'AGENDA';

interface CustomerSchedulePageProps {
  userId?: string;
  onLogin: () => void;
  onBrowse: () => void;
  onCheckout?: () => void;
}

export function CustomerSchedulePage({
  userId,
  onLogin,
  onBrowse,
  onCheckout,
}: CustomerSchedulePageProps) {
  const { t, i18n } = useTranslation();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const today = dateInVietnam(new Date(nowMs));
  const thisWeek = mondayOf(today);

  const [weekStart, setWeekStart] = useState(() => thisWeek);
  const [activeDay, setActiveDay] = useState(() => today);
  const [selection, setSelection] = useState<{ id: string; showTicket: boolean } | null>(null);
  const [filter, setFilter] = useState<ScheduleFilterId>('ALL');
  const [viewMode, setViewMode] = useState<ScheduleViewMode>('GRID');
  const [collapseInactive, setCollapseInactive] = useState(true);
  const [expandedInactiveDays, setExpandedInactiveDays] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');

  const activeBookingId = selection?.id;
  const [snapshot, setSnapshot] = useState<{ userId: string; data: CustomerSchedule } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    setLoadError(false);
    if (!userId) {
      setSnapshot(null);
      return;
    }
    const request = new AbortController();
    let inFlight = false;

    const refresh = async () => {
      if (inFlight || request.signal.aborted || document.hidden) return;
      inFlight = true;
      try {
        const data = await marketplaceApi.getMySchedule(weekStart, request.signal);
        if (!request.signal.aborted) {
          setSnapshot({ userId, data });
          setLoadError(false);
        }
      } catch {
        if (!request.signal.aborted) setLoadError(true);
      } finally {
        inFlight = false;
      }
    };

    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      request.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [userId, weekStart, revision]);

  const data = snapshot?.userId === userId && snapshot?.data.weekStart === weekStart ? snapshot.data : null;
  const allBookings = useMemo(
    () =>
      [...(data?.bookings ?? [])].sort(
        (a, b) => Date.parse(a.slotStart) - Date.parse(b.slotStart)
      ),
    [data]
  );

  const stats = useMemo(() => {
    let confirmed = 0;
    let held = 0;
    let completed = 0;
    let inactive = 0;
    let playedMinutes = 0;
    for (const b of allBookings) {
      if (b.status === 'CONFIRMED') {
        confirmed += 1;
        playedMinutes += slotDurationMinutes(b);
      } else if (b.status === 'HELD') {
        held += 1;
      } else if (b.status === 'COMPLETED') {
        completed += 1;
        playedMinutes += slotDurationMinutes(b);
      } else {
        inactive += 1;
      }
    }
    const totalHours = Math.round((playedMinutes / 60) * 10) / 10;
    return { confirmed, held, completed, inactive, active: confirmed + held, totalHours };
  }, [allBookings]);

  const spotlightBooking = useMemo(() => {
    const activeHold = allBookings.find(
      (b) =>
        b.status === 'HELD' &&
        (!b.holdExpiresAt || Date.parse(b.holdExpiresAt) > nowMs) &&
        Date.parse(b.slotEnd) > nowMs
    );
    if (activeHold) return activeHold;
    return (
      allBookings.find(
        (b) => b.status === 'CONFIRMED' && Date.parse(b.slotEnd) >= nowMs
      ) ?? null
    );
  }, [allBookings, nowMs]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allBookings.filter((b) => {
      const matchFilter =
        filter === 'ALL'
          ? true
          : filter === 'ACTIVE'
            ? b.status === 'CONFIRMED' || b.status === 'HELD'
            : filter === 'CONFIRMED'
              ? b.status === 'CONFIRMED'
              : filter === 'HELD'
                ? b.status === 'HELD'
                : filter === 'COMPLETED'
                  ? b.status === 'COMPLETED'
                  : isInactiveScheduleStatus(b.status);
      if (!matchFilter) return false;
      if (!q) return true;
      const unitFormatted = formatScheduleUnit(b.unitNumber).toLowerCase();
      return (
        b.groupName.toLowerCase().includes(q) ||
        b.venueName.toLowerCase().includes(q) ||
        b.unitNumber.toLowerCase().includes(q) ||
        unitFormatted.includes(q)
      );
    });
  }, [allBookings, filter, searchQuery]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => offsetDate(weekStart, index)), [weekStart]);

  const byDay = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const booking of filteredBookings) {
      const key = dateInVietnam(new Date(booking.slotStart));
      const list = map.get(key);
      if (list) list.push(booking);
      else map.set(key, [booking]);
    }
    return map;
  }, [filteredBookings]);

  const activeBooking = allBookings.find((booking) => booking.reservationId === activeBookingId);

  const goToDay = (day: string) => {
    setActiveDay(day);
    setSelection(null);
  };

  const openBooking = (id: string, showTicket = false) => setSelection({ id, showTicket });
  const refreshSchedule = () => setRevision((value) => value + 1);

  const goToWeek = (week: string) => {
    setWeekStart(week);
    setExpandedInactiveDays({});
    goToDay(week === thisWeek ? today : week);
  };

  const toggleDayInactive = (day: string) => {
    setExpandedInactiveDays((prev) => ({ ...prev, [day]: !prev[day] }));
  };

  const filterTabs: { id: ScheduleFilterId; label: string; count: number }[] = [
    { id: 'ALL', label: t('userExtra.schedulePage.filterAll'), count: allBookings.length },
    { id: 'ACTIVE', label: t('userExtra.schedulePage.filterActive'), count: stats.active },
    { id: 'CONFIRMED', label: t('userExtra.schedulePage.filterConfirmed'), count: stats.confirmed },
    { id: 'HELD', label: t('userExtra.schedulePage.filterHeld'), count: stats.held },
    { id: 'COMPLETED', label: t('userExtra.schedulePage.filterCompleted'), count: stats.completed },
    { id: 'INACTIVE', label: t('userExtra.schedulePage.filterInactive'), count: stats.inactive },
  ];

  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const longDayFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        timeZone: 'UTC',
        weekday: 'long',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    [locale]
  );

  return (
    <div className="min-h-[78vh] bg-[#F5F8F6] px-4 pb-28 pt-24 sm:px-7 sm:pt-28">
      <div className="mx-auto max-w-[1400px] space-y-5">
        {/* 1. Executive Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#16422C] to-[#0D291B] text-[#E7F7D4] shadow-[0_10px_24px_rgba(22,66,44,0.22)]">
              <CalendarDays aria-hidden="true" className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-[#0F241A] sm:text-3xl">
                  {t('userExtra.schedulePage.heading')}
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4E3D8] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#2E5441]">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                  {t('userExtra.schedulePage.timezoneBadge')}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-neutral-600 sm:text-[13px]">
                {t('userExtra.schedulePage.subtitle')}
              </p>
            </div>
          </div>

          {userId && (
            <div className={`grid w-full ${onCheckout ? 'grid-cols-2' : 'grid-cols-1'} gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center`}>
              {onCheckout && (
                <ActionButton variant="outline" size="sm" className="min-h-11 px-3" onClick={onCheckout}>
                  <span className="inline-flex items-center gap-1.5">
                    <Ticket aria-hidden="true" className="h-3.5 w-3.5" />
                    {t('userExtra.schedulePage.checkoutPassesBtn')}
                  </span>
                </ActionButton>
              )}
              <ActionButton variant="forest" size="sm" className="min-h-11 px-3" onClick={onBrowse}>
                <span className="inline-flex items-center gap-1.5">
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  {t('userExtra.schedulePage.findCourtsBtn')}
                </span>
              </ActionButton>
            </div>
          )}
        </header>

        {!userId ? (
          <section className="rounded-[26px] border border-[#DCE7DE] bg-white px-6 py-14 text-center shadow-xs">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#EAF4ED] text-[#16422C]">
              <CalendarDays aria-hidden="true" className="h-7 w-7" />
            </div>
            <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-neutral-700">
              {t('userExtra.schedulePage.loginPrompt')}
            </p>
            <ActionButton variant="forest" size="sm" className="mt-5" onClick={onLogin}>
              {t('userExtra.schedulePage.loginBtn')}
            </ActionButton>
          </section>
        ) : (
          <>
            {/* 2. KPI Summary Bento Strip */}
            {data && (
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setFilter((f) => (f === 'CONFIRMED' ? 'ALL' : 'CONFIRMED'))}
                  className={`group min-w-0 rounded-2xl border p-3 sm:p-4 text-left transition cursor-pointer ${filter === 'CONFIRMED'
                    ? 'border-[#16422C] bg-[#F1F8F3] ring-1 ring-[#16422C]/25'
                    : 'border-[#DCE7DE] bg-white hover:border-[#9CC0AA]'
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-600">
                      {t('userExtra.schedulePage.kpiConfirmedLabel')}
                    </span>
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#E7F7D4] text-[#16422C]">
                      <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-[#0F241A]">
                    {stats.confirmed}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#3B624E]">
                    {t('userExtra.schedulePage.kpiConfirmedSub')}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFilter((f) => (f === 'HELD' ? 'ALL' : 'HELD'))}
                  className={`group min-w-0 rounded-2xl border p-3 sm:p-4 text-left transition cursor-pointer ${filter === 'HELD'
                    ? 'border-amber-500 bg-amber-50/60 ring-1 ring-amber-400/40'
                    : 'border-[#DCE7DE] bg-white hover:border-amber-300'
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-600">
                      {t('userExtra.schedulePage.kpiHeldLabel')}
                    </span>
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-100 text-amber-800">
                      <Timer aria-hidden="true" className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-2xl font-bold tabular-nums text-[#0F241A]">
                    <span>{stats.held}</span>
                    {stats.held > 0 && (
                      <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" aria-hidden="true" />
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-amber-800">
                    {t('userExtra.schedulePage.kpiHeldSub')}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFilter((f) => (f === 'COMPLETED' ? 'ALL' : 'COMPLETED'))}
                  className={`group min-w-0 rounded-2xl border p-3 sm:p-4 text-left transition cursor-pointer ${filter === 'COMPLETED'
                    ? 'border-sky-500 bg-sky-50/50 ring-1 ring-sky-400/35'
                    : 'border-[#DCE7DE] bg-white hover:border-sky-300'
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-600">
                      {t('userExtra.schedulePage.kpiCompletedLabel')}
                    </span>
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-sky-100 text-sky-800">
                      <Sparkles aria-hidden="true" className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-[#0F241A]">
                    {stats.completed}
                  </div>
                  <div className="mt-0.5 text-[11px] text-sky-800 tabular-nums">
                    {t('userExtra.schedulePage.kpiCompletedSub', { hours: stats.totalHours })}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFilter((f) => (f === 'INACTIVE' ? 'ALL' : 'INACTIVE'))}
                  className={`group min-w-0 rounded-2xl border p-3 sm:p-4 text-left transition cursor-pointer ${filter === 'INACTIVE'
                    ? 'border-neutral-500 bg-neutral-100 ring-1 ring-neutral-400/35'
                    : 'border-[#DCE7DE] bg-white hover:border-neutral-300'
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-600">
                      {t('userExtra.schedulePage.kpiInactiveLabel')}
                    </span>
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-neutral-100 text-neutral-600">
                      <Clock3 aria-hidden="true" className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-neutral-700">
                    {stats.inactive}
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-500">
                    {t('userExtra.schedulePage.kpiInactiveSub')}
                  </div>
                </button>
              </div>
            )}

            {/* 3. Next-Up / Active-Hold Spotlight Banner */}
            {spotlightBooking && (
              <NextSessionSpotlight
                booking={spotlightBooking}
                nowMs={nowMs}
                onOpenDetail={(showTicket) => openBooking(spotlightBooking.reservationId, showTicket)}
                onCheckout={onCheckout}
              />
            )}

            {/* 4. Main Schedule Surface */}
            <section
              aria-label={t('userExtra.schedulePage.sectionAria')}
              className="lg:overflow-hidden lg:rounded-[26px] lg:border lg:border-[#DCE7DE] lg:bg-white lg:shadow-[0_12px_34px_rgba(15,36,26,0.04)]"
            >
              {/* Mobile Week Picker */}
              <MobileScheduleWeek
                days={days}
                today={today}
                activeDay={activeDay}
                byDay={byDay}
                loaded={data !== null}
                onDayChange={goToDay}
                onPreviousWeek={() => goToWeek(offsetDate(weekStart, -7))}
                onNextWeek={() => goToWeek(offsetDate(weekStart, 7))}
              />

              {/* Desktop Top Control Bar */}
              <div className="hidden flex-wrap items-center justify-between gap-3 border-b border-[#E8EFEA] bg-[#FBFCFB] px-5 py-4 lg:flex">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={t('schedule.prevWeek')}
                      title={t('schedule.prevWeek')}
                      onClick={() => goToWeek(offsetDate(weekStart, -7))}
                      className="grid h-9 w-9 place-items-center rounded-xl border border-[#DCE7DE] bg-white text-[#16422C] transition hover:bg-emerald-50 cursor-pointer"
                    >
                      <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => goToWeek(thisWeek)}
                      className={`h-9 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${weekStart === thisWeek
                        ? 'border-[#16422C] bg-[#16422C] text-white'
                        : 'border-[#DCE7DE] bg-white text-[#16422C] hover:bg-emerald-50'
                        }`}
                    >
                      {t('userExtra.schedulePage.thisWeekBtn')}
                    </button>
                    <button
                      type="button"
                      aria-label={t('schedule.nextWeek')}
                      title={t('schedule.nextWeek')}
                      onClick={() => goToWeek(offsetDate(weekStart, 7))}
                      className="grid h-9 w-9 place-items-center rounded-xl border border-[#DCE7DE] bg-white text-[#16422C] transition hover:bg-emerald-50 cursor-pointer"
                    >
                      <ChevronRight aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>

                  <h2 className="text-base font-bold tabular-nums text-[#152B22]">
                    {shortDate.format(asCalendarDate(weekStart))} – {fullDate.format(asCalendarDate(days[6]))}
                  </h2>

                  <button
                    type="button"
                    aria-label={t('schedule.refreshAria')}
                    title={t('schedule.refreshAria')}
                    onClick={refreshSchedule}
                    className="grid h-9 w-9 place-items-center rounded-xl border border-[#DCE7DE] bg-white text-[#16422C] transition hover:bg-emerald-50 cursor-pointer"
                  >
                    <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {stats.inactive > 0 && filter === 'ALL' && (
                    <button
                      type="button"
                      aria-pressed={collapseInactive}
                      onClick={() => setCollapseInactive((v) => !v)}
                      className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${collapseInactive
                        ? 'border-[#16422C]/25 bg-[#EEF6F0] text-[#16422C]'
                        : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300'
                        }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${collapseInactive ? 'bg-[#16422C]' : 'bg-neutral-300'
                          }`}
                        aria-hidden="true"
                      />
                      {t('userExtra.schedulePage.hideInactiveLabel')}
                    </button>
                  )}

                  <div className="inline-flex rounded-xl border border-[#DCE7DE] bg-[#F2F6F3] p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('GRID')}
                      className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${viewMode === 'GRID'
                        ? 'bg-white text-[#16422C] shadow-2xs'
                        : 'text-neutral-600 hover:text-[#16422C]'
                        }`}
                    >
                      <LayoutGrid aria-hidden="true" className="h-3.5 w-3.5" />
                      {t('userExtra.schedulePage.viewGrid')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('AGENDA')}
                      className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${viewMode === 'AGENDA'
                        ? 'bg-white text-[#16422C] shadow-2xs'
                        : 'text-neutral-600 hover:text-[#16422C]'
                        }`}
                    >
                      <List aria-hidden="true" className="h-3.5 w-3.5" />
                      {t('userExtra.schedulePage.viewAgenda')}
                    </button>
                  </div>
                </div>
              </div>

              {/* Filter Tabs + Search Row (Responsive for both Mobile & Desktop) */}
              {data && allBookings.length > 0 && (
                <div className="mt-3 flex flex-col gap-2.5 rounded-2xl border border-[#DCE7DE] bg-white p-3 lg:mt-0 lg:flex-row lg:items-center lg:justify-between lg:rounded-none lg:border-x-0 lg:border-t-0 lg:border-b lg:border-[#E8EFEA] lg:px-5 lg:py-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:pb-0">
                    {filterTabs.map((tab) => {
                      const active = filter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFilter(tab.id)}
                          className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${active
                            ? 'bg-[#16422C] text-white shadow-2xs'
                            : 'bg-[#F3F7F4] text-[#355243] hover:bg-[#E6EFE9]'
                            }`}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-white text-[#16422C]'
                              }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative w-full lg:w-64">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('userExtra.schedulePage.searchPlaceholder')}
                      className="h-11 w-full rounded-xl border border-[#DCE7DE] bg-[#F8FAF8] pl-8 pr-8 text-xs text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:bg-white focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        aria-label={t('userExtra.schedulePage.clearSearchAria')}
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                      >
                        <X aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {loadError && (
                <p
                  role="alert"
                  className="mt-2 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800 lg:mt-0 lg:rounded-none lg:border-x-0 lg:border-t-0"
                >
                  {t('userExtra.schedulePage.loadErrorPrefix')}{' '}
                  {data ? t('userExtra.schedulePage.showingPrevious') : t('userExtra.schedulePage.refreshToRetry')}
                </p>
              )}

              {!data && !loadError && (
                <div role="status" className="hidden grid-cols-7 divide-x divide-[#E9EFEA] lg:grid">
                  {days.map((d) => (
                    <div key={d} className="space-y-3 p-3.5">
                      <div className="h-5 w-20 animate-pulse rounded bg-neutral-200/70" />
                      <div className="h-24 animate-pulse rounded-xl bg-neutral-100" />
                    </div>
                  ))}
                </div>
              )}

              {/* Mobile Agenda */}
              <MobileScheduleAgenda
                activeDay={activeDay}
                today={today}
                bookings={byDay.get(activeDay) ?? []}
                busy={!data && !loadError}
                error={loadError}
                onToday={() => goToWeek(thisWeek)}
                onRefresh={refreshSchedule}
                onDayChange={goToDay}
                onOpenBooking={openBooking}
                onBrowse={onBrowse}
                collapseInactive={collapseInactive && filter === 'ALL'}
                upcomingDay={findUpcomingScheduleDay(allBookings, activeDay, nowMs)}
              />

              {/* Desktop Content */}
              {data && (
                <div className="hidden lg:block">
                  {allBookings.length === 0 ? (
                    <div className="px-6 py-16 text-center">
                      <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#EEF6F0] text-[#16422C]">
                        <CalendarDays aria-hidden="true" className="h-7 w-7" />
                      </div>
                      <h3 className="mt-4 text-base font-bold text-[#152B22]">
                        {t('userExtra.schedulePage.emptyWeekTitle')}
                      </h3>
                      <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-neutral-600">
                        {t('userExtra.schedulePage.emptyWeekSub')}
                      </p>
                      <ActionButton variant="forest" size="sm" className="mt-5" onClick={onBrowse}>
                        <span className="inline-flex items-center gap-1.5">
                          <Plus aria-hidden="true" className="h-4 w-4" />
                          {t('userExtra.schedulePage.emptyWeekCta')}
                        </span>
                      </ActionButton>
                    </div>
                  ) : filteredBookings.length === 0 ? (
                    <div className="px-6 py-14 text-center">
                      <p className="text-sm font-semibold text-[#152B22]">
                        {t('userExtra.schedulePage.filteredEmptyTitle')}
                      </p>
                      <p className="mt-1 text-xs text-neutral-500">
                        {t('userExtra.schedulePage.filteredEmptySub')}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setFilter('ALL');
                          setSearchQuery('');
                        }}
                        className="mt-4 inline-flex items-center rounded-full border border-[#16422C]/30 bg-[#F3F8F5] px-4 py-2 text-xs font-semibold text-[#16422C] hover:bg-[#E7F2EB] cursor-pointer"
                      >
                        {t('userExtra.schedulePage.resetFilterBtn')}
                      </button>
                    </div>
                  ) : viewMode === 'GRID' ? (
                    <ol
                      aria-label={t('userExtra.schedulePage.weeklyGridAria')}
                      className="grid grid-cols-7 divide-x divide-[#E9EFEA]"
                    >
                      {days.map((day) => {
                        const date = asCalendarDate(day);
                        const dayBookings = byDay.get(day) ?? [];
                        const isToday = day === today;
                        const isFutureOrToday = day >= today;
                        const shouldSplitInactive = collapseInactive && filter === 'ALL';
                        const visibleMain = shouldSplitInactive
                          ? dayBookings.filter((b) => !isInactiveScheduleStatus(b.status))
                          : dayBookings;
                        const collapsedList = shouldSplitInactive
                          ? dayBookings.filter((b) => isInactiveScheduleStatus(b.status))
                          : [];
                        const isDayExpanded = Boolean(expandedInactiveDays[day]);

                        const renderGridCard = (booking: Booking) => {
                          const meta = statuses[booking.status];
                          const isSelected = booking.reservationId === activeBookingId;
                          const duration = formatSlotDuration(slotDurationMinutes(booking));
                          const unitLabel = formatScheduleUnit(booking.unitNumber);
                          return (
                            <div
                              key={booking.reservationId}
                              className={`group relative overflow-hidden rounded-2xl border transition-all ${isSelected
                                ? 'border-[#16422C] bg-[#ECF6F0] shadow-[0_6px_18px_rgba(22,66,44,0.12)] ring-1 ring-[#16422C]/30'
                                : `${meta.cardBg} shadow-[0_2px_6px_rgba(15,23,42,0.03)] hover:shadow-sm`
                                }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`absolute inset-y-0 left-0 w-1 ${meta.accent}`}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (isSelected) setSelection(null);
                                  else openBooking(booking.reservationId);
                                }}
                                aria-expanded={isSelected}
                                aria-controls={isSelected ? 'schedule-booking-detail' : undefined}
                                className="block w-full py-2.5 pl-3.5 pr-2.5 text-left cursor-pointer focus-visible:outline-[#16422C]"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-xs font-bold tabular-nums text-[#16422C]">
                                    {slotTime(booking)}
                                  </span>
                                  <span className="rounded bg-white/90 px-1.5 py-0.2 text-[10px] font-semibold tabular-nums text-neutral-600 ring-1 ring-neutral-200/70">
                                    {duration}
                                  </span>
                                </div>
                                <span className="mt-1.5 line-clamp-2 text-xs font-semibold leading-snug text-[#13291F]">
                                  {booking.groupName}
                                </span>
                                <span className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-neutral-600">
                                  <span className="line-clamp-1">{booking.venueName}</span>
                                </span>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.color}`}
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
                                    {meta.label}
                                  </span>
                                  <span className="rounded bg-[#EFF5F1] px-1.5 py-0.5 text-[10px] font-semibold text-[#16422C]">
                                    {unitLabel}
                                  </span>
                                </div>
                              </button>

                              {booking.status === 'CONFIRMED' && (
                                <div className="border-t border-[#DCEADF] bg-white/70 px-2.5 py-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openBooking(booking.reservationId, true)}
                                    className="flex w-full items-center justify-center gap-1 rounded-lg bg-[#16422C] py-1 text-[10px] font-semibold text-[#E7F7D4] transition hover:bg-[#0F261A] cursor-pointer"
                                  >
                                    <QrCode aria-hidden="true" className="h-3 w-3" />
                                    {t('userExtra.schedulePage.qrReadyBadge')}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        };

                        return (
                          <li
                            key={day}
                            className={`flex min-w-0 flex-col ${isToday ? 'bg-[#F5FAF7]/80' : 'bg-white'}`}
                          >
                            <div
                              className={`relative border-b border-[#E9EFEA] px-3 py-3 ${isToday ? 'bg-[#E9F5EE]' : 'bg-[#F8FAF8]'
                                }`}
                            >
                              {isToday && (
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-x-0 top-0 h-0.5 bg-[#16422C]"
                                />
                              )}
                              <div className="flex items-center justify-between gap-1">
                                <time
                                  dateTime={day}
                                  className={`text-xs font-bold tabular-nums ${isToday ? 'text-[#16422C]' : 'text-[#254437]'
                                    }`}
                                >
                                  {calendarDay.format(date)} · {shortDate.format(date)}
                                </time>
                                {isToday ? (
                                  <span className="rounded-full bg-[#16422C] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#E7F7D4]">
                                    {t('userExtra.schedulePage.todayBadge')}
                                  </span>
                                ) : (
                                  visibleMain.length > 0 && (
                                    <span className="shrink-0 rounded-full bg-[#E6F1EA] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#16422C]">
                                      {t('schedule.slotCount', { count: visibleMain.length })}
                                    </span>
                                  )
                                )}
                              </div>
                            </div>

                            <div className="flex flex-1 flex-col justify-between space-y-2 p-2.5 min-h-[290px]">
                              <div className="space-y-2">
                                {visibleMain.map(renderGridCard)}

                                {collapsedList.length > 0 && (
                                  <div className="pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() => toggleDayInactive(day)}
                                      className="flex w-full items-center justify-between gap-1 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/90 px-2.5 py-2 text-left text-[11px] font-semibold text-neutral-600 transition hover:border-neutral-400 hover:bg-neutral-100 cursor-pointer"
                                    >
                                      <span className="truncate">
                                        {isDayExpanded
                                          ? t('userExtra.schedulePage.collapseInactiveHideBtn')
                                          : t('userExtra.schedulePage.collapsedInactiveBtn', {
                                            count: collapsedList.length,
                                          })}
                                      </span>
                                      {isDayExpanded ? (
                                        <ChevronUp aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                                      ) : (
                                        <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                                      )}
                                    </button>
                                    {isDayExpanded && (
                                      <div className="mt-2 space-y-2">
                                        {collapsedList.map(renderGridCard)}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {dayBookings.length === 0 && (
                                  <div className="py-4 text-center">
                                    {isFutureOrToday ? (
                                      <button
                                        type="button"
                                        onClick={onBrowse}
                                        className="group mx-auto flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#D3E2D8] bg-[#FAFDFB] px-2 py-5 text-xs font-medium text-[#4A6B59] transition hover:border-[#16422C]/50 hover:bg-[#EFF7F2] hover:text-[#16422C] cursor-pointer"
                                      >
                                        <span className="grid h-7 w-7 place-items-center rounded-full bg-[#E8F2EC] text-[#16422C] transition group-hover:scale-105 group-hover:bg-[#16422C] group-hover:text-white">
                                          <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                                        </span>
                                        <span>{t('userExtra.schedulePage.bookDayCta')}</span>
                                      </button>
                                    ) : (
                                      <span className="text-xs text-neutral-300">
                                        {t('userExtra.schedulePage.pastEmptyDay')}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {dayBookings.length > 0 && isFutureOrToday && (
                                <button
                                  type="button"
                                  onClick={onBrowse}
                                  className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-transparent py-1.5 text-[11px] font-semibold text-[#3C644F] opacity-70 transition hover:border-[#D4E4DA] hover:bg-[#F3F8F5] hover:opacity-100 cursor-pointer"
                                >
                                  <Plus aria-hidden="true" className="h-3 w-3" />
                                  {t('userExtra.schedulePage.bookDayCta')}
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    /* Desktop Agenda List View */
                    <div className="divide-y divide-[#E9EFEA]">
                      {days
                        .filter((day) => (byDay.get(day)?.length ?? 0) > 0)
                        .map((day) => {
                          const dayItems = byDay.get(day) ?? [];
                          const isToday = day === today;
                          return (
                            <div key={day} className="px-6 py-5">
                              <div className="mb-3 flex items-center gap-2.5">
                                <h3 className="text-sm font-bold capitalize text-[#152B22]">
                                  {longDayFormatter.format(asCalendarDate(day))}
                                </h3>
                                {isToday && (
                                  <span className="rounded-full bg-[#16422C] px-2.5 py-0.5 text-[10px] font-bold text-[#E7F7D4]">
                                    {t('userExtra.schedulePage.todayBadge')}
                                  </span>
                                )}
                                <span className="text-xs text-neutral-500">
                                  · {t('schedule.slotCount', { count: dayItems.length })}
                                </span>
                              </div>

                              <div className="space-y-2.5">
                                {dayItems.map((booking) => {
                                  const meta = statuses[booking.status];
                                  const duration = formatSlotDuration(slotDurationMinutes(booking));
                                  const unitLabel = formatScheduleUnit(booking.unitNumber);
                                  const isSelected = booking.reservationId === activeBookingId;
                                  return (
                                    <div
                                      key={booking.reservationId}
                                      className={`relative flex items-center justify-between gap-4 overflow-hidden rounded-2xl border px-5 py-3.5 transition ${isSelected
                                        ? 'border-[#16422C] bg-[#ECF6F0] ring-1 ring-[#16422C]/25'
                                        : `${meta.cardBg}`
                                        }`}
                                    >
                                      <span
                                        aria-hidden="true"
                                        className={`absolute inset-y-0 left-0 w-1.5 ${meta.accent}`}
                                      />
                                      <div className="flex min-w-0 items-center gap-5 pl-1">
                                        <div className="w-28 shrink-0">
                                          <div className="text-sm font-bold tabular-nums text-[#16422C]">
                                            {slotTime(booking)}
                                          </div>
                                          <div className="mt-0.5 text-[11px] font-medium text-neutral-500">
                                            {duration}
                                          </div>
                                        </div>

                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-sm font-bold text-[#13291F]">
                                              {booking.groupName}
                                            </span>
                                            <span className="rounded-md bg-[#EAF3ED] px-2 py-0.5 text-xs font-semibold text-[#16422C]">
                                              {unitLabel}
                                            </span>
                                          </div>
                                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-neutral-600">
                                            <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-[#16422C]" />
                                            <span>{booking.venueName}</span>
                                            {booking.venueAddress && (
                                              <span className="text-neutral-400">· {booking.venueAddress}</span>
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex shrink-0 items-center gap-2.5">
                                        <span
                                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${meta.color}`}
                                        >
                                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
                                          {meta.label}
                                        </span>

                                        {booking.status === 'CONFIRMED' && (
                                          <button
                                            type="button"
                                            onClick={() => openBooking(booking.reservationId, true)}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 text-xs font-semibold text-[#E7F7D4] transition hover:bg-[#0F261A] cursor-pointer"
                                          >
                                            <QrCode aria-hidden="true" className="h-3.5 w-3.5" />
                                            {t('schedule.openTicketBtn')}
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => openBooking(booking.reservationId)}
                                          className="inline-flex h-9 items-center rounded-xl border border-[#DCE7DE] bg-white px-3 text-xs font-semibold text-[#16422C] transition hover:bg-emerald-50 cursor-pointer"
                                        >
                                          {t('userExtra.schedulePage.spotlightViewDetailBtn')}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
            </section>
          </>
        )}

        {activeBooking && selection && (
          <ScheduleBookingDetail
            key={`${activeBooking.reservationId}:${selection.showTicket}`}
            booking={activeBooking}
            startWithTicket={selection.showTicket || activeBooking.status === 'CONFIRMED'}
            onBrowse={onBrowse}
            onCheckout={onCheckout}
            onClose={() => setSelection(null)}
          />
        )}
      </div>
    </div>
  );
}

function NextSessionSpotlight({
  booking,
  nowMs,
  onOpenDetail,
  onCheckout,
}: {
  booking: Booking;
  nowMs: number;
  onOpenDetail: (showTicket: boolean) => void;
  onCheckout?: () => void;
}) {
  const { t } = useTranslation();
  const isHold = booking.status === 'HELD';
  const startMs = Date.parse(booking.slotStart);
  const isLiveNow = !isHold && nowMs >= startMs;
  const unitLabel = formatScheduleUnit(booking.unitNumber);
  const duration = formatSlotDuration(slotDurationMinutes(booking));

  let timingText = '';
  if (isHold && booking.holdExpiresAt) {
    const leftSec = Math.max(0, Math.ceil((Date.parse(booking.holdExpiresAt) - nowMs) / 1000));
    const mm = String(Math.floor(leftSec / 60)).padStart(2, '0');
    const ss = String(leftSec % 60).padStart(2, '0');
    timingText = t('userExtra.schedulePage.spotlightHoldCountdown', { countdown: `${mm}:${ss}` });
  } else if (!isHold && !isLiveNow) {
    const diffMins = Math.max(1, Math.ceil((startMs - nowMs) / 60_000));
    const hrs = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    timingText =
      hrs > 0
        ? t('userExtra.schedulePage.spotlightStartsInHours', { hours: hrs, mins })
        : t('userExtra.schedulePage.spotlightStartsInMinutes', { mins });
  }

  if (isHold) {
    return (
      <div className="flex flex-col justify-between gap-4 rounded-[24px] border border-amber-300/80 bg-gradient-to-r from-amber-50 via-[#FFFDF7] to-amber-50/70 p-5 shadow-xs sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
              <Timer aria-hidden="true" className="h-3.5 w-3.5" />
              {t('userExtra.schedulePage.spotlightHoldBadge')}
            </span>
            {timingText && (
              <span className="rounded-full bg-amber-900 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-amber-50">
                {timingText}
              </span>
            )}
          </div>
          <h2 className="text-base font-bold text-[#0F172A] sm:text-lg">
            {booking.groupName} · {unitLabel}
          </h2>
          <p className="text-xs text-neutral-600">
            {slotTime(booking)} ({duration}) ·{' '}
            {fullDate.format(asCalendarDate(dateInVietnam(new Date(booking.slotStart))))} ·{' '}
            {booking.venueName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCheckout && (
            <ActionButton variant="forest" size="sm" onClick={onCheckout}>
              <span className="inline-flex items-center gap-1.5">
                <CreditCard aria-hidden="true" className="h-3.5 w-3.5" />
                {t('userExtra.schedulePage.spotlightCompletePaymentBtn')}
              </span>
            </ActionButton>
          )}
          <ActionButton variant="outline" size="sm" onClick={() => onOpenDetail(false)}>
            {t('userExtra.schedulePage.spotlightViewDetailBtn')}
          </ActionButton>
        </div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#0F2A1C] via-[#16422C] to-[#1D563A] p-5 text-white shadow-[0_16px_40px_rgba(16,42,28,0.2)] sm:p-6">
      <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[11px] font-bold text-[#16422C]">
              <Sparkles aria-hidden="true" className="h-3 w-3" />
              {isLiveNow
                ? t('userExtra.schedulePage.spotlightLiveBadge')
                : t('userExtra.schedulePage.spotlightNextBadge')}
            </span>
            {timingText && (
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-50">
                {timingText}
              </span>
            )}
          </div>
          <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            {booking.groupName} · <span className="text-[#E7F7D4]">{unitLabel}</span>
          </h2>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-emerald-100/90">
            <span className="font-semibold tabular-nums">
              {slotTime(booking)} ({duration})
            </span>
            <span aria-hidden="true">•</span>
            <span>{fullDate.format(asCalendarDate(dateInVietnam(new Date(booking.slotStart))))}</span>
            <span aria-hidden="true">•</span>
            <span>{booking.venueName}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenDetail(true)}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[#E7F7D4] px-4 text-xs font-bold text-[#16422C] shadow-sm transition hover:bg-white cursor-pointer"
          >
            <QrCode aria-hidden="true" className="h-4 w-4" />
            {t('userExtra.schedulePage.spotlightOpenQrBtn')}
          </button>
          <button
            type="button"
            onClick={() => onOpenDetail(false)}
            className="inline-flex h-10 items-center rounded-full border border-white/25 bg-white/10 px-4 text-xs font-semibold text-white transition hover:bg-white/20 cursor-pointer"
          >
            {t('userExtra.schedulePage.spotlightViewDetailBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}

function ScheduleBookingDetail({
  booking,
  startWithTicket,
  onBrowse,
  onCheckout,
  onClose,
}: {
  booking: Booking;
  startWithTicket: boolean;
  onBrowse: () => void;
  onCheckout?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [showTicket, setShowTicket] = useState(startWithTicket);
  const [ticket, setTicket] = useState<MyTicketRecord | null>();
  const [ticketError, setTicketError] = useState(false);
  const [ticketRevision, setTicketRevision] = useState(0);
  const [copiedField, setCopiedField] = useState<'ID' | 'PIN' | null>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const canViewTicket = booking.status === 'CONFIRMED';
  const ticketExpired = ticket?.qrExpiresAt ? Date.parse(ticket.qrExpiresAt) <= Date.now() : false;

  useEffect(() => {
    if (!canViewTicket) return;
    const request = new AbortController();
    setTicketError(false);
    void marketplaceApi
      .getMyTicket(booking.reservationId, request.signal)
      .then((result) => {
        if (!request.signal.aborted) setTicket(result);
      })
      .catch(() => {
        if (!request.signal.aborted) setTicketError(true);
      });
    return () => request.abort();
  }, [booking.reservationId, canViewTicket, ticketRevision]);

  const copyValue = (text: string, field: 'ID' | 'PIN') => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedField(field);
      window.setTimeout(() => setCopiedField((cur) => (cur === field ? null : cur)), 1800);
    });
  };

  const unitLabel = formatScheduleUnit(booking.unitNumber);
  const duration = formatSlotDuration(slotDurationMinutes(booking));
  const meta = statuses[booking.status];
  const mapsQuery = encodeURIComponent(
    booking.venueAddress ? `${booking.venueName}, ${booking.venueAddress}` : booking.venueName
  );
  const shortReservationCode = booking.reservationId.slice(0, 8).toUpperCase();

  return (
    <div
      id="schedule-booking-detail"
      role="dialog"
      aria-modal="true"
      aria-label={t('userExtra.schedulePage.detailAria')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-end bg-[#0B1D14]/55 backdrop-blur-xs sm:items-stretch"
    >
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#F6F9F7] shadow-2xl sm:max-h-none sm:max-w-[460px] sm:rounded-l-[28px] sm:rounded-tr-none">
        {/* Boarding-Pass Dark Forest Header */}
        <div className="bg-gradient-to-br from-[#0F2A1C] via-[#16422C] to-[#1D5438] px-5 pb-5 pt-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.color}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
              {meta.label}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('userExtra.schedulePage.closeDetailAria')}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 cursor-pointer"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          <h2 className="mt-3 text-lg font-bold leading-snug text-white">
            {booking.groupName}
          </h2>
          <p className="mt-0.5 text-xs text-emerald-100/80">
            {t('userExtra.schedulePage.drawerSubtitle')}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl bg-white/10 p-3 text-xs backdrop-blur-xs">
            <div>
              <span className="block text-[10px] uppercase tracking-wider text-emerald-200/80">
                {t('userExtra.schedulePage.courtUnitLabel')}
              </span>
              <span className="mt-0.5 block font-bold text-[#E7F7D4]">{unitLabel}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase tracking-wider text-emerald-200/80">
                {t('userExtra.schedulePage.durationLabel')}
              </span>
              <span className="mt-0.5 block font-bold tabular-nums text-white">{duration}</span>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Time & Venue Card */}
          <div className="space-y-3 rounded-2xl border border-[#DCE7DE] bg-white p-4 text-sm shadow-2xs">
            <div className="flex items-start gap-2.5">
              <Clock3 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#16422C]" />
              <div>
                <div className="font-bold tabular-nums text-[#0F241A]">{slotTime(booking)}</div>
                <div className="text-xs text-neutral-600">
                  {fullDate.format(asCalendarDate(dateInVietnam(new Date(booking.slotStart))))}
                </div>
              </div>
            </div>

            <div className="border-t border-neutral-100 pt-3 flex items-start gap-2.5">
              <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#16422C]" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-[#0F241A]">{booking.venueName}</div>
                {booking.venueAddress && (
                  <div className="mt-0.5 text-xs text-neutral-600">{booking.venueAddress}</div>
                )}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#16422C] hover:underline"
                >
                  <span>{t('userExtra.schedulePage.openMapsBtn')}</span>
                  <ExternalLink aria-hidden="true" className="h-3 w-3" />
                </a>
              </div>
            </div>

            <div className="border-t border-neutral-100 pt-3 flex items-center justify-between gap-2 text-xs">
              <div>
                <span className="text-neutral-500">{t('userExtra.schedulePage.reservationCodeLabel')}: </span>
                <span className="font-mono font-bold text-[#0F241A]">#{shortReservationCode}</span>
              </div>
              <button
                type="button"
                onClick={() => copyValue(booking.reservationId, 'ID')}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                {copiedField === 'ID' ? (
                  <>
                    <Check aria-hidden="true" className="h-3 w-3 text-emerald-600" />
                    {t('userExtra.schedulePage.copiedBtn')}
                  </>
                ) : (
                  <>
                    <Copy aria-hidden="true" className="h-3 w-3" />
                    {t('userExtra.schedulePage.copyBtn')}
                  </>
                )}
              </button>
            </div>

            {booking.status === 'HELD' && booking.holdExpiresAt && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900 flex items-center justify-between gap-2">
                <span>
                  {t('userExtra.schedulePage.holdUntil', {
                    time: time.format(new Date(booking.holdExpiresAt)),
                  })}
                </span>
                {onCheckout && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onCheckout();
                    }}
                    className="rounded-lg bg-[#16422C] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0F261A] cursor-pointer"
                  >
                    {t('userExtra.schedulePage.spotlightCompletePaymentBtn')}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Payment Summary (from loaded ticket record) */}
          {ticket && (
            <div className="rounded-2xl border border-[#DCE7DE] bg-white p-4 text-xs shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0F241A]">
                  {t('userExtra.schedulePage.paymentSummaryTitle')}
                </span>
                {ticket.remainingAtVenue <= 0 && (
                  <span className="rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10px] font-bold text-[#16422C]">
                    {t('userExtra.schedulePage.fullyPaidBadge')}
                  </span>
                )}
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>{t('userExtra.schedulePage.lockedPriceLabel')}</span>
                <span className="font-semibold tabular-nums text-[#0F241A]">
                  {formatVnd(ticket.lockedPrice)}
                </span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>{t('userExtra.schedulePage.paidOnlineLabel')}</span>
                <span className="font-semibold tabular-nums text-emerald-700">
                  {formatVnd(ticket.paidOnlineAmount)}
                </span>
              </div>
              {ticket.remainingAtVenue > 0 && (
                <div className="flex justify-between border-t border-dashed border-neutral-200 pt-2 font-semibold text-[#16422C]">
                  <span>{t('userExtra.schedulePage.remainingVenueLabel')}</span>
                  <span className="tabular-nums">{formatVnd(ticket.remainingAtVenue)}</span>
                </div>
              )}
            </div>
          )}

          {/* QR Check-in Pass Section */}
          {canViewTicket && (
            <div className="rounded-2xl border border-[#CBE2D2] bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#16422C]">
                  <Ticket aria-hidden="true" className="h-4 w-4" />
                  {t('userExtra.schedulePage.qrTicketTitle')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowTicket((v) => !v)}
                  className="text-xs font-semibold text-[#16422C] underline cursor-pointer"
                >
                  {showTicket
                    ? t('userExtra.schedulePage.hideTicketBtn')
                    : t('userExtra.schedulePage.showTicketBtn')}
                </button>
              </div>

              {showTicket && (
                <div className="mt-3">
                  {ticketError ? (
                    <p role="alert" className="text-xs text-rose-700">
                      {t('userExtra.schedulePage.ticketLoadError')}{' '}
                      <button
                        type="button"
                        className="font-semibold underline cursor-pointer"
                        onClick={() => setTicketRevision((value) => value + 1)}
                      >
                        {t('userExtra.schedulePage.retryBtn')}
                      </button>
                    </p>
                  ) : ticket === undefined ? (
                    <p role="status" className="py-6 text-center text-xs text-neutral-500">
                      {t('userExtra.schedulePage.loadingTicket')}
                    </p>
                  ) : !ticket ? (
                    <p className="text-xs text-neutral-600">{t('userExtra.schedulePage.ticketNotFound')}</p>
                  ) : ticketExpired ? (
                    <p className="rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-900">
                      {t('userExtra.schedulePage.ticketExpired')}
                    </p>
                  ) : (() => {
                    const passDisplay = resolveTicketPassDisplay(
                      ticket.checkinMode,
                      ticket.qrToken,
                      ticket.checkinPinCode,
                      ticket.rentalMode
                    );
                    if (!passDisplay.showQr && !passDisplay.showPin) return null;
                    return (
                    <div className="flex flex-col items-center rounded-2xl bg-[#F5F9F6] p-4 text-center">
                      {passDisplay.isMeteredQr && (
                        <span className="mb-2.5 inline-flex items-center rounded-full border border-[#16422C]/25 bg-[#E7F7D4] px-3 py-0.5 text-[10.5px] font-bold text-[#16422C]">
                          {t('courtDetail.meteredQrBadge')}
                        </span>
                      )}
                      {passDisplay.showQr && ticket.qrToken && (
                        <div className="rounded-2xl border border-[#DCE7DE] bg-white p-3 shadow-2xs">
                          <QRCodeSVG
                            value={ticket.qrToken}
                            size={196}
                            marginSize={4}
                            title={t('userExtra.schedulePage.qrTicketTitle')}
                            className="h-auto max-w-full"
                          />
                        </div>
                      )}

                      {passDisplay.isMeteredQr && (
                        <div className="mt-3 w-full space-y-1.5 rounded-xl border border-[#CBE0D2] bg-white px-3.5 py-2.5 text-left text-[11.5px] text-neutral-700">
                          <p className="font-semibold text-[#16422C]">1. {t('courtDetail.meteredQrStep1')}</p>
                          <p className="font-semibold text-[#0E4F7E]">2. {t('courtDetail.meteredQrStep2')}</p>
                          {ticket.meteredBillingIncrementMinutes && ticket.meteredMinimumBillableMinutes && (
                            <p className="text-[11px] text-neutral-500">
                              {t('courtDetail.meteredQrRule', {
                                inc: ticket.meteredBillingIncrementMinutes,
                                min: ticket.meteredMinimumBillableMinutes,
                              })}
                            </p>
                          )}
                        </div>
                      )}

                        {passDisplay.showPin && ticket.checkinPinCode && (
                          <div className="mt-3 flex max-w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-[#DCE7DE] bg-white px-3 py-2">
                            <span className="text-xs text-neutral-600">
                              {t('userExtra.schedulePage.checkinPinLabel')}:
                            </span>
                            <strong className="select-all font-mono text-base font-bold tracking-widest text-[#16422C]">
                              {ticket.checkinPinCode}
                            </strong>
                            <button
                              type="button"
                              onClick={() => copyValue(ticket.checkinPinCode!, 'PIN')}
                              className="ml-1 min-h-11 rounded-md bg-[#EEF5F0] px-2 py-0.5 text-[11px] font-semibold text-[#16422C] hover:bg-[#E1EDE5] cursor-pointer"
                            >
                              {copiedField === 'PIN'
                                ? t('userExtra.schedulePage.copiedBtn')
                                : t('userExtra.schedulePage.copyBtn')}
                            </button>
                          </div>
                        )}

                        <p className="mt-2.5 text-[11px] leading-relaxed text-neutral-600">
                          {t('userExtra.schedulePage.qrScanHint')}
                        </p>
                        {ticket.qrExpiresAt && (
                          <p className="mt-1 text-[11px] font-medium tabular-nums text-[#365B47]">
                            {t('userExtra.schedulePage.qrValidUntil', {
                              time: `${time.format(new Date(ticket.qrExpiresAt))} · ${shortDate.format(
                                asCalendarDate(dateInVietnam(new Date(ticket.qrExpiresAt)))
                              )}`,
                            })}
                          </p>
                        )}
                      </div>
                    );
                  })() || (
                    <p className="text-xs text-neutral-600">{t('userExtra.schedulePage.ticketUnavailable')}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Completed Review Banner */}
          {booking.status === 'COMPLETED' && (
            <div className="rounded-2xl border border-[#16422C]/20 bg-[#EDF6F0] p-4 text-xs flex flex-wrap items-center justify-between gap-3">
              <span className="font-semibold text-[#16422C]">
                {t('userExtra.schedulePage.completedReviewPrompt')}
              </span>
              <ActionButton variant="forest" size="sm" className="min-h-11 px-3" onClick={onBrowse}>
                {t('userExtra.schedulePage.reviewNowBtn')}
              </ActionButton>
            </div>
          )}

          {/* Expired / Cancelled Rebook Prompt */}
          {isInactiveScheduleStatus(booking.status) && (
            <div className="rounded-2xl border border-neutral-200 bg-white p-4 text-xs space-y-3">
              <p className="leading-relaxed text-neutral-600">
                {t('userExtra.schedulePage.expiredNoticeBox')}
              </p>
              <ActionButton
                variant="forest"
                size="sm"
                onClick={() => {
                  onClose();
                  onBrowse();
                }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  {t('userExtra.schedulePage.rebookBtn')}
                </span>
              </ActionButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
