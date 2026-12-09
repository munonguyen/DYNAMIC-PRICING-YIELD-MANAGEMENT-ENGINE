import {
  Building2,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Clock3,
  PieChart,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { InlineAlertBanner } from '@shared/components/ui/SystemToast';
import { describeSystemError } from '@shared/utils/systemMessages';
import type {
  CourtReviewItem,
  LessorBookingOrder,
  VenueCourtSnapshot,
  VenueOperationsSnapshot,
} from '@shared/types/marketplace';
import { VenueWeeklyActivityChart } from './VenueWeeklyActivityChart';
import {
  AnimatedCounter,
  AnimatedVnd,
  DASHBOARD_STAGGER_CONTAINER,
  DASHBOARD_STAGGER_ITEM,
  EXPO_EASE,
  ScrollReveal,
} from '@shared/components/ui/motionPrimitives';

const periods = [
  { labelKey: 'opsExtra.staff.opsDashboard.period.today', key: 'today', Icon: Wallet },
  { labelKey: 'opsExtra.staff.opsDashboard.period.week', key: 'week', Icon: CalendarRange },
  { labelKey: 'opsExtra.staff.opsDashboard.period.month', key: 'month', Icon: CalendarDays },
] as const;

const STATUS_CHART_CONFIG = [
  { key: 'COMPLETED', labelKey: 'opsExtra.staff.opsDashboard.orderStatus.COMPLETED', color: '#148162', dot: 'bg-[#148162]' },
  { key: 'CONFIRMED', labelKey: 'opsExtra.staff.opsDashboard.orderStatus.CONFIRMED', color: '#2F6FED', dot: 'bg-[#2F6FED]' },
  { key: 'HELD', labelKey: 'opsExtra.staff.opsDashboard.orderStatus.HELD', color: '#E69F24', dot: 'bg-[#E69F24]' },
  { key: 'CANCEL_NOSHOW', labelKey: 'opsExtra.staff.opsDashboard.orderStatus.CANCEL_NOSHOW', color: '#E15267', dot: 'bg-[#E15267]' },
] as const;

const TIME_BANDS = [
  { id: 'EARLY', label: '06–09h', titleKey: 'opsExtra.staff.opsDashboard.timeBand.EARLY', min: 0, max: 9 },
  { id: 'MORNING', label: '09–12h', titleKey: 'opsExtra.staff.opsDashboard.timeBand.MORNING', min: 9, max: 12 },
  { id: 'AFTERNOON', label: '12–16h', titleKey: 'opsExtra.staff.opsDashboard.timeBand.AFTERNOON', min: 12, max: 16 },
  { id: 'EVENING', label: '16–19h', titleKey: 'opsExtra.staff.opsDashboard.timeBand.EVENING', min: 16, max: 19 },
  { id: 'PRIME', label: '19–23h', titleKey: 'opsExtra.staff.opsDashboard.timeBand.PRIME', min: 19, max: 24 },
] as const;

const COURT_STATUS_BARS = [
  { key: 'RENTED', labelKey: 'opsExtra.staff.opsDashboard.courtStatus.RENTED', color: 'bg-[#137C5E]' },
  { key: 'AWAITING_CHECK_IN', labelKey: 'opsExtra.staff.opsDashboard.courtStatus.AWAITING_CHECK_IN', color: 'bg-[#3B74D4]' },
  { key: 'PAYMENT_HOLD', labelKey: 'opsExtra.staff.opsDashboard.courtStatus.PAYMENT_HOLD', color: 'bg-[#E5A22E]' },
  { key: 'AVAILABLE', labelKey: 'opsExtra.staff.opsDashboard.courtStatus.AVAILABLE', color: 'bg-[#B9D8CE]' },
  { key: 'UNAVAILABLE', labelKey: 'opsExtra.staff.opsDashboard.courtStatus.UNAVAILABLE', color: 'bg-slate-300' },
] as const;

function resolveOrderHour(order: LessorBookingOrder): number | null {
  if (typeof order.slotHour === 'number' && Number.isFinite(order.slotHour)) {
    return order.slotHour;
  }
  if (order.slotStart) {
    const dt = new Date(order.slotStart);
    const vnHour = Number(
      new Intl.DateTimeFormat('en-US', {
        hour: '2-digit',
        hourCycle: 'h23',
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(dt)
    );
    if (Number.isFinite(vnHour)) return vnHour;
  }
  return null;
}

function buildSmoothAreaPaths(points: Array<{ x: number; y: number }>, baselineY = 92) {
  if (points.length === 0) return { line: '', area: '' };
  const line = points.reduce((acc, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const prev = points[index - 1];
    const cx = (prev.x + point.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${point.y}, ${point.x} ${point.y}`;
  }, '');
  const first = points[0];
  const last = points[points.length - 1];
  const area = `${line} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
  return { line, area };
}

export function VenueOperationsDashboard({
  tenantId,
  revision,
  orders = [],
  courtSnapshot = null,
}: {
  tenantId: string;
  revision: number;
  orders?: LessorBookingOrder[];
  courtSnapshot?: VenueCourtSnapshot | null;
}) {
  const { t, i18n } = useTranslation();
  const isVi = !i18n.resolvedLanguage?.startsWith('en');
  const locale = isVi ? 'vi-VN' : 'en-US';
  const timeLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZone: 'Asia/Ho_Chi_Minh',
      }),
    [locale]
  );
  const prefersReduced = useReducedMotion();
  const [snapshot, setSnapshot] = useState<{ tenantId: string; result: VenueOperationsSnapshot } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [hoveredStatusKey, setHoveredStatusKey] = useState<string | null>(null);
  const [hoveredBandId, setHoveredBandId] = useState<string | null>(null);
  const [hoveredCourtStatus, setHoveredCourtStatus] = useState<string | null>(null);
  const [hoveredChannelId, setHoveredChannelId] = useState<string | null>(null);
  const [recentReviews, setRecentReviews] = useState<CourtReviewItem[]>([]);

  useEffect(() => {
    const req = new AbortController();
    void marketplaceApi
      .listLessorReviews(tenantId, { limit: 3 }, req.signal)
      .then((rows) => {
        if (!req.signal.aborted) setRecentReviews(rows);
      })
      .catch(() => {});
    return () => req.abort();
  }, [tenantId, revision, reload]);

  useEffect(() => {
    const request = new AbortController();
    let inFlight = false;
    const refresh = async () => {
      if (inFlight || document.hidden) return;
      inFlight = true;
      try {
        const result = await marketplaceApi.getVenueOperationsDashboard(tenantId, request.signal);
        if (request.signal.aborted) return;
        setSnapshot({ tenantId, result });
        setError(null);
      } catch (err) {
        if (!request.signal.aborted) {
          setError(describeSystemError(err, t('opsExtra.staff.opsDashboard.loadMetricsError')).message);
        }
      } finally {
        inFlight = false;
      }
    };

    setError(null);
    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      request.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [tenantId, revision, reload]);

  const data = snapshot?.tenantId === tenantId ? snapshot.result : null;

  // Derived real metrics across Staff's orders + physical courts
  const orderStats = useMemo(() => {
    const completed = orders.filter((o) => o.status === 'COMPLETED');
    const confirmed = orders.filter((o) => o.status === 'CONFIRMED');
    const held = orders.filter((o) => o.status === 'HELD');
    const cancelNoShow = orders.filter((o) => o.status === 'CANCELLED' || o.status === 'NO_SHOW');

    const mapByKey: Record<string, LessorBookingOrder[]> = {
      COMPLETED: completed,
      CONFIRMED: confirmed,
      HELD: held,
      CANCEL_NOSHOW: cancelNoShow,
    };
    const totalOrders = orders.length;
    const activeTotal = completed.length + confirmed.length;
    const checkinRatePct = activeTotal > 0 ? Math.round((completed.length / activeTotal) * 100) : 0;

    const slices = STATUS_CHART_CONFIG.map((cfg) => {
      const items = mapByKey[cfg.key] ?? [];
      const pct = totalOrders > 0 ? (items.length / totalOrders) * 100 : 0;
      const gmv = items.reduce((s, o) => s + (o.courtPrice || 0) + (o.addOnTotal || 0), 0);
      return { ...cfg, label: t(cfg.labelKey), count: items.length, pct, gmv };
    });
    return { totalOrders, checkinRatePct, slices };
  }, [orders, t]);

  const timeBandStats = useMemo(() => {
    const counts = TIME_BANDS.map((band) => {
      const matched = orders.filter((o) => {
        if (o.status === 'CANCELLED') return false;
        const h = resolveOrderHour(o);
        return h !== null && h >= band.min && h < band.max;
      });
      const revenue = matched.reduce((sum, o) => sum + (o.courtPrice || 0) + (o.addOnTotal || 0), 0);
      const title =
        band.id === 'EVENING'
          ? isVi
            ? 'Chiều tối'
            : 'Early evening'
          : t(band.titleKey);
      return { ...band, title, count: matched.length, revenue };
    });
    const maxCount = Math.max(1, ...counts.map((c) => c.count));
    return { counts, maxCount };
  }, [orders, t, isVi]);

  const courtBreakdown = useMemo(() => {
    const allCourts = courtSnapshot?.courts ?? [];
    const totalCourts = allCourts.length;
    const rows = COURT_STATUS_BARS.map((cfg) => {
      const count = allCourts.filter((c) => c.status === cfg.key).length;
      const pct = totalCourts > 0 ? Math.round((count / totalCourts) * 100) : 0;
      return { ...cfg, label: t(cfg.labelKey), count, pct };
    });
    const busyCount = allCourts.filter((c) => c.status === 'RENTED' || c.status === 'AWAITING_CHECK_IN').length;
    return { totalCourts, busyCount, rows };
  }, [courtSnapshot, t]);

  const channelMix = useMemo(() => {
    const valid = orders.filter((o) => o.status === 'CONFIRMED' || o.status === 'COMPLETED');
    const payOs = valid.filter((o) => o.paymentGateway.includes('PAYOS')).reduce((s, o) => s + o.paidEscrow, 0);
    const vietQr = valid.filter((o) => o.paymentGateway.includes('VIETQR')).reduce((s, o) => s + o.paidEscrow, 0);
    const momo = valid.filter((o) => o.paymentGateway.includes('MOMO')).reduce((s, o) => s + o.paidEscrow, 0);
    const vnPay = valid.filter((o) => o.paymentGateway.includes('VNPAY')).reduce((s, o) => s + o.paidEscrow, 0);
    const completedCounterBalance = orders
      .filter((o) => o.status === 'COMPLETED')
      .reduce((s, o) => s + (o.remainingAtVenue || 0), 0);
    const confirmedCounterOutstanding = orders
      .filter((o) => o.status === 'CONFIRMED')
      .reduce((s, o) => s + (o.remainingAtVenue || 0), 0);

    const rawRows = [
      {
        id: 'PAYOS',
        label: isVi ? 'payOS (đã thu online)' : 'payOS (verified online)',
        amount: payOs,
        color: 'from-[#16422C] to-[#287D52]',
        alwaysShow: true,
      },
      {
        id: 'VIETQR',
        label: t('opsExtra.staff.opsDashboard.channel.VIETQR'),
        amount: vietQr,
        color: 'from-[#0E4F7E] to-[#2B82C9]',
        alwaysShow: false,
      },
      {
        id: 'MOMO',
        label: t('opsExtra.staff.opsDashboard.channel.MOMO'),
        amount: momo,
        color: 'from-[#A50064] to-[#D82D8B]',
        alwaysShow: false,
      },
      {
        id: 'VNPAY',
        label: t('opsExtra.staff.opsDashboard.channel.VNPAY'),
        amount: vnPay,
        color: 'from-[#005BAA] to-[#2A8BE4]',
        alwaysShow: false,
      },
      {
        id: 'COUNTER_EST_COMPLETED',
        label: isVi
          ? 'Phần tại quầy ước tính (đơn hoàn tất — chưa xác nhận thu)'
          : 'Estimated counter balance (completed — unverified)',
        amount: completedCounterBalance,
        color: 'from-[#475569] to-[#64748B]',
        alwaysShow: completedCounterBalance > 0,
      },
      {
        id: 'COUNTER_OUTSTANDING',
        label: isVi
          ? 'Còn phải thu tại quầy (đơn chưa nhận sân)'
          : 'Outstanding at counter (not yet collected)',
        amount: confirmedCounterOutstanding,
        color: 'from-[#B45309] to-[#D97706]',
        alwaysShow: confirmedCounterOutstanding > 0,
      },
    ].filter((r) => r.alwaysShow || r.amount > 0);

    const grandTotal = rawRows.reduce((s, r) => s + r.amount, 0);
    const maxVal = Math.max(1, ...rawRows.map((r) => r.amount));
    const shareOf = (amt: number) => (grandTotal > 0 ? Math.round((amt / grandTotal) * 100) : 0);
    return rawRows.map((r) => ({
      id: r.id,
      label: r.label,
      amount: r.amount,
      sharePct: shareOf(r.amount),
      color: r.color,
      pct: (r.amount / maxVal) * 100,
    }));
  }, [orders, t, isVi]);

  // Compute SVG Donut arcs (radius 38, circumference ~238.76)
  const donutRadius = 38;
  const donutCirc = 2 * Math.PI * donutRadius;
  let runningOffset = 0;
  const donutSegments = orderStats.slices.map((slice) => {
    const length = orderStats.totalOrders > 0 ? (slice.pct / 100) * donutCirc : 0;
    const seg = { ...slice, length, offset: runningOffset };
    runningOffset += length;
    return seg;
  });
  const focusedSlice = orderStats.slices.find((s) => s.key === hoveredStatusKey) ?? null;

  // Compute Smooth Time-of-day Area Curve points inside fixed pixel SVG space (0..500 x 0..180)
  const areaSvgW = 500;
  const areaSvgH = 180;
  const areaPoints = timeBandStats.counts.map((band, idx) => ({
    ...band,
    pct: ((idx + 0.5) / Math.max(1, timeBandStats.counts.length)) * 100,
    x: ((idx + 0.5) / Math.max(1, timeBandStats.counts.length)) * areaSvgW,
    y: 152 - (band.count / timeBandStats.maxCount) * 118,
  }));
  const areaPaths = buildSmoothAreaPaths(areaPoints, 166);
  const totalTimeBandOrders = Math.max(1, timeBandStats.counts.reduce((sum, b) => sum + b.count, 0));
  const hoveredBand = hoveredBandId ? areaPoints.find((b) => b.id === hoveredBandId) ?? null : null;
  const focusedBand = hoveredBand
    ?? areaPoints.reduce((best, cur) => (cur.count > best.count ? cur : best), areaPoints[0]);
  const focusedCourtStatus = hoveredCourtStatus
    ? courtBreakdown.rows.find((r) => r.key === hoveredCourtStatus) ?? null
    : null;
  const focusedChannel = hoveredChannelId
    ? channelMix.find((c) => c.id === hoveredChannelId) ?? null
    : null;

  return (
    <section aria-label={t('opsExtra.staff.opsDashboard.sectionAria')} className="space-y-4">
      {/* Main Revenue + Combo Weekly Activity Card */}
      <ScrollReveal yOffset={16}>
        <div className="rounded-[26px] border border-[#DCEAE7] bg-white p-4 shadow-[0_12px_40px_rgba(21,49,43,0.06)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECF7F2] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#145D4A]">
                <TrendingUp className="h-3 w-3" />
                {t('opsExtra.staff.opsDashboard.badge')}
              </span>
              <h2 className="mt-1.5 text-xl font-bold tracking-tight text-[#152938]">
                {t('opsExtra.staff.opsDashboard.heading')}
              </h2>
              <p className="mt-0.5 text-xs text-neutral-600">
                {t('opsExtra.staff.opsDashboard.subtitle')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {data && (
                <p className="text-xs tabular-nums text-[#526674]">
                  {t('opsExtra.staff.opsDashboard.updatedAt', { time: timeLabel.format(new Date(data.updatedAt)) })}
                </p>
              )}
              <button
                type="button"
                aria-label={t('opsExtra.staff.opsDashboard.refreshAria')}
                title={t('opsExtra.staff.opsDashboard.refreshAria')}
                onClick={() => setReload((value) => value + 1)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-neutral-200 p-2 text-[#16422C] hover:bg-emerald-50 transition cursor-pointer"
              >
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>

          {error && (
            <InlineAlertBanner
              kind="warning"
              message={`${error}${data ? ` ${t('opsExtra.staff.opsDashboard.staleFallbackHint')}` : ''}`}
              onDismiss={() => setError(null)}
              className="mt-3"
            />
          )}
          {!data && !error && <p role="status" className="mt-3 text-sm text-neutral-600">{t('opsExtra.staff.opsDashboard.loading')}</p>}

          {data && (
            <>
              <motion.dl
                variants={DASHBOARD_STAGGER_CONTAINER}
                initial={prefersReduced ? 'show' : 'hidden'}
                animate="show"
                className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4 sm:gap-3"
              >
                {periods.map(({ labelKey, key, Icon }) => {
                  const primary = key === 'today';
                  return (
                    <motion.div
                      key={key}
                      variants={DASHBOARD_STAGGER_ITEM}
                      whileHover={{ y: -2 }}
                      className={`min-w-0 rounded-2xl border p-3.5 sm:p-4 transition-shadow hover:shadow-md ${
                        primary
                          ? 'border-[#154C40] bg-gradient-to-br from-[#113A34] via-[#175046] to-[#237159] text-white'
                          : 'border-[#DFECE9] bg-[#F5FAF9] text-[#153F37]'
                      }`}
                    >
                      <dt className="flex items-center gap-2 text-xs font-semibold">
                        <span
                          className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                            primary ? 'bg-white/15 text-[#E7F7D4]' : 'bg-white text-[#247362] shadow-2xs'
                          }`}
                        >
                          <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                        </span>
                        {t(labelKey)}
                      </dt>
                      <dd className="mt-2 tabular-nums text-lg sm:text-xl font-bold tracking-tight lg:text-2xl">
                        {data.totalRevenue ? (
                          <AnimatedVnd value={data.totalRevenue[key]} />
                        ) : (
                          <span>
                            <AnimatedVnd value={data.revenue[key]} />
                            <span className={`ml-1 text-[10px] font-medium ${primary ? 'text-emerald-100/80' : 'text-neutral-500'}`}>
                              ({isVi ? 'chỉ online' : 'online only'})
                            </span>
                          </span>
                        )}
                      </dd>
                      <dd className={`mt-2 space-y-0.5 text-[10px] leading-relaxed ${primary ? 'text-emerald-100/80' : 'text-neutral-500'}`}>
                        <div>{t('opsExtra.staff.opsDashboard.onlineLabel')}: {formatVnd(data.revenue[key])}</div>
                        <div>{t('opsExtra.staff.opsDashboard.counterLabel')}: {data.counterRevenue ? formatVnd(data.counterRevenue[key]) : t('opsExtra.staff.opsDashboard.noData')}</div>
                      </dd>
                    </motion.div>
                  );
                })}

                {/* 4th Operational Efficiency KPI Card */}
                <motion.div
                  variants={DASHBOARD_STAGGER_ITEM}
                  whileHover={{ y: -2 }}
                  className="min-w-0 rounded-2xl border border-[#DCE5F5] bg-[#F4F7FD] p-3.5 sm:p-4 text-[#163464] transition-shadow hover:shadow-md"
                >
                  <dt className="flex items-center gap-2 text-xs font-semibold">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-[#2F6FED] shadow-2xs">
                      <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                    </span>
                    {t('opsExtra.staff.opsDashboard.checkinRateTitle')}
                  </dt>
                  <dd className="mt-2 flex items-baseline gap-2 text-xl font-bold tracking-tight lg:text-2xl">
                    <AnimatedCounter value={orderStats.checkinRatePct} suffix="%" />
                    <span className="text-[11px] font-medium text-[#4A6595]">
                      ({t('opsExtra.staff.opsDashboard.ordersCountParens', { count: orderStats.totalOrders })})
                    </span>
                  </dd>
                </motion.div>
              </motion.dl>

              <VenueWeeklyActivityChart activity={data.activity} today={data.today} />
            </>
          )}
        </div>
      </ScrollReveal>

      {/* Multi-Chart Analytical Grid: Donut + Time-band Area Curve + Court & Payment Horizontal Bars */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* CHART 2: Interactive Animated Donut Chart (Order Lifecycle Breakdown) */}
        <ScrollReveal delay={0.05} className="lg:col-span-4">
          <div className="relative h-full rounded-[24px] border border-[#DCEAE7] bg-white p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#EDF5FF] text-[#2F6FED]">
                  <PieChart className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#152938]">{t('opsExtra.staff.opsDashboard.donutTitle')}</h3>
                  <p className="text-[11px] text-[#526674]">{t('opsExtra.staff.opsDashboard.donutSubtitle')}</p>
                </div>
              </div>
            </div>

            <div className="relative my-4 flex items-center justify-center">
              <AnimatePresence>
                {focusedSlice && (
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                    transition={{ duration: 0.16, ease: EXPO_EASE }}
                    className="pointer-events-none absolute -top-2 right-0 z-30 w-44 rounded-2xl border border-[#235644] bg-[#0D251E]/95 p-2.5 text-[11px] text-white shadow-xl"
                  >
                    <div className="flex items-center gap-1.5 font-bold text-[#E7F7D4]">
                      <span className={`h-2 w-2 rounded-full ${focusedSlice.dot}`} />
                      {focusedSlice.label}
                    </div>
                    <div className="mt-1 space-y-0.5 tabular-nums">
                      <p className="flex justify-between"><span className="text-emerald-100/80">{t('opsExtra.staff.opsDashboard.quantityLabel')}:</span><strong>{t('opsExtra.staff.opsDashboard.ordersCountWithPct', { count: focusedSlice.count, pct: Math.round(focusedSlice.pct) })}</strong></p>
                      <p className="flex justify-between"><span className="text-emerald-100/80">{t('opsExtra.staff.opsDashboard.totalGmvLabel')}:</span><strong>{formatVnd(focusedSlice.gmv)}</strong></p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="relative h-44 w-44">
                <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                  <circle cx="50" cy="50" r={donutRadius} fill="none" stroke="#EEF3F5" strokeWidth="13" />
                  {donutSegments.map((seg, idx) =>
                    seg.length > 0 ? (
                      <motion.circle
                        key={seg.key}
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={hoveredStatusKey === seg.key ? 16 : 13}
                        strokeDasharray={`${seg.length} ${donutCirc}`}
                        strokeDashoffset={-seg.offset}
                        strokeLinecap="butt"
                        onMouseEnter={() => setHoveredStatusKey(seg.key)}
                        onMouseLeave={() => setHoveredStatusKey(null)}
                        className="cursor-pointer transition-all"
                        initial={prefersReduced ? false : { strokeDasharray: `0 ${donutCirc}` }}
                        whileInView={{ strokeDasharray: `${seg.length} ${donutCirc}` }}
                        viewport={{ once: true, amount: 'some' }}
                        transition={{ duration: 0.75, delay: idx * 0.08, ease: EXPO_EASE }}
                      />
                    ) : null
                  )}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#526674]">
                    {focusedSlice ? focusedSlice.label : t('opsExtra.staff.opsDashboard.totalOrdersLabel')}
                  </span>
                  <span className="mt-0.5 text-2xl font-bold tabular-nums text-[#0F172A]">
                    {focusedSlice ? focusedSlice.count : orderStats.totalOrders}
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums text-[#148162]">
                    {focusedSlice
                      ? `${Math.round(focusedSlice.pct)}% • ${formatVnd(focusedSlice.gmv)}`
                      : t('opsExtra.staff.opsDashboard.pctCompleted', { pct: orderStats.checkinRatePct })}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              {orderStats.slices.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onMouseEnter={() => setHoveredStatusKey(s.key)}
                  onMouseLeave={() => setHoveredStatusKey(null)}
                  onFocus={() => setHoveredStatusKey(s.key)}
                  onBlur={() => setHoveredStatusKey(null)}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition cursor-pointer ${
                    hoveredStatusKey === s.key ? 'bg-[#F3F8F6] font-semibold ring-1 ring-[#148162]/20' : 'hover:bg-[#F8FAFB]'
                  }`}
                >
                  <span className="flex items-center gap-2 text-[#223B45]">
                    <span className={`h-2.5 w-2.5 rounded-full ${s.dot}`} />
                    {s.label}
                  </span>
                  <span className="tabular-nums text-[#405866]">
                    <strong className="text-[#0F172A]">{s.count}</strong> ({Math.round(s.pct)}%)
                  </span>
                </button>
              ))}
            </div>
          </div>
        </ScrollReveal>

        {/* CHART 3: Smooth Animated Area Curve (Peak Hours Distribution) */}
        <ScrollReveal delay={0.1} className="lg:col-span-4">
          <div className="relative h-full rounded-[24px] border border-[#DCEAE7] bg-white p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#FFF4E6] text-[#C66312]">
                  <Clock3 className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#152938]">{t('opsExtra.staff.opsDashboard.timeBandTitle')}</h3>
                  <p className="text-[11px] text-[#526674]">{t('opsExtra.staff.opsDashboard.timeBandSubtitle')}</p>
                </div>
              </div>
            </div>

            {focusedBand && (
              <div className="mt-3 flex items-center justify-between rounded-xl border border-[#F3DFC1] bg-[#FFF9F0] px-3 py-2 text-xs">
                <span className="font-bold text-[#8A440A]">
                  {focusedBand.title} ({focusedBand.label})
                </span>
                <span className="tabular-nums font-semibold text-[#5C3A16]">
                  {t('opsExtra.staff.opsDashboard.shiftsCount', { count: focusedBand.count })} • {formatVnd(focusedBand.revenue)}
                </span>
              </div>
            )}

            <div className="my-3 relative h-44 w-full">
              {/* Interactive Floating Popover for Peak Hours Curve */}
              <AnimatePresence>
                {hoveredBand && (
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                    transition={{ duration: 0.16, ease: EXPO_EASE }}
                    style={{
                      left: hoveredBand.pct < 25 ? '0%' : hoveredBand.pct > 75 ? 'auto' : `${hoveredBand.pct}%`,
                      right: hoveredBand.pct > 75 ? '0%' : 'auto',
                      transform: hoveredBand.pct >= 25 && hoveredBand.pct <= 75 ? 'translateX(-50%)' : undefined,
                    }}
                    className="pointer-events-none absolute -top-2 z-30 w-44 rounded-2xl border border-[#235644] bg-[#0D251E]/95 p-2.5 text-[11px] text-white shadow-xl"
                  >
                    <div className="font-bold text-[#E7F7D4] border-b border-white/15 pb-1">
                      {hoveredBand.title} ({hoveredBand.label})
                    </div>
                    <div className="mt-1 space-y-0.5 tabular-nums">
                      <p className="flex justify-between">
                        <span className="text-emerald-100/80">{t('opsExtra.staff.opsDashboard.bookedShiftsLabel')}:</span>
                        <strong>{t('opsExtra.staff.opsDashboard.shiftsCountWithPct', { count: hoveredBand.count, pct: Math.round((hoveredBand.count / totalTimeBandOrders) * 100) })}</strong>
                      </p>
                      <p className="flex justify-between">
                        <span className="text-emerald-100/80">{t('opsExtra.staff.opsDashboard.revenueLabel')}:</span>
                        <strong className="text-[#FDBA74]">{formatVnd(hoveredBand.revenue)}</strong>
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Unbroken Safari-safe SVG Curve via clipPath */}
              <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                initial={prefersReduced ? false : { clipPath: 'inset(-8px 100% -8px 0)' }}
                whileInView={{ clipPath: 'inset(-8px 0% -8px 0)' }}
                viewport={{ once: true, amount: 'some' }}
                transition={{ duration: 0.85, delay: 0.15, ease: EXPO_EASE }}
              >
                <svg viewBox={`0 0 ${areaSvgW} ${areaSvgH}`} preserveAspectRatio="none" className="h-full w-full overflow-visible">
                  <defs>
                    <linearGradient id="staffHoursAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#158263" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#158263" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {[42, 84, 126, 166].map((yLine) => (
                    <line
                      key={yLine}
                      x1="12"
                      x2={areaSvgW - 12}
                      y1={yLine}
                      y2={yLine}
                      stroke="#E4ECEA"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                  ))}
                  {hoveredBand && (
                    <line
                      x1={hoveredBand.x}
                      x2={hoveredBand.x}
                      y1="14"
                      y2="166"
                      stroke="#C66312"
                      strokeDasharray="4 3"
                      strokeWidth="1.5"
                    />
                  )}
                  <path d={areaPaths.area} fill="url(#staffHoursAreaGrad)" />
                  <path
                    d={areaPaths.line}
                    fill="none"
                    stroke="#128061"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              </motion.div>

              {/* Node Dots & Full-Column Interactive Hover Hit Bands */}
              <div className="relative z-20 grid h-full grid-cols-5">
                {areaPoints.map((pt) => {
                  const isActive = focusedBand?.id === pt.id;
                  const topPct = (pt.y / areaSvgH) * 100;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      aria-label={`${pt.title} (${pt.label}): ${t('opsExtra.staff.opsDashboard.shiftsCount', { count: pt.count })}, ${formatVnd(pt.revenue)}`}
                      onMouseEnter={() => setHoveredBandId(pt.id)}
                      onMouseLeave={() => setHoveredBandId(null)}
                      onFocus={() => setHoveredBandId(pt.id)}
                      onBlur={() => setHoveredBandId(null)}
                      onClick={() => setHoveredBandId(pt.id)}
                      className="relative h-full w-full cursor-pointer rounded-xl transition hover:bg-[#158263]/[0.03] focus-visible:outline-2 focus-visible:outline-[#158263]"
                    >
                      <span
                        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-all ${
                          isActive
                            ? 'h-3.5 w-3.5 border-white bg-[#C66312] ring-3 ring-[#C66312]/30'
                            : 'h-2.5 w-2.5 border-[#128061] bg-white'
                        }`}
                        style={{ top: `${topPct}%` }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1 text-center">
              {areaPoints.map((pt) => {
                const isActive = focusedBand?.id === pt.id;
                return (
                  <button
                    key={pt.id}
                    type="button"
                    onMouseEnter={() => setHoveredBandId(pt.id)}
                    onMouseLeave={() => setHoveredBandId(null)}
                    onClick={() => setHoveredBandId(pt.id)}
                    className={`rounded-xl py-1.5 text-[10.5px] transition cursor-pointer ${
                      isActive ? 'bg-[#E9F5F0] font-bold text-[#115946]' : 'text-[#526674] hover:bg-[#F7FAFA]'
                    }`}
                  >
                    <div className="font-semibold">{pt.label}</div>
                    <div className="tabular-nums text-[10px] opacity-80">{t('opsExtra.staff.opsDashboard.shiftsCount', { count: pt.count })}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </ScrollReveal>

        {/* CHART 4: Live Court Capacity Stacked Bar & Payment Channel Horizontal Bars */}
        <ScrollReveal delay={0.15} className="lg:col-span-4">
          <div className="relative h-full rounded-[24px] border border-[#DCEAE7] bg-white p-5 shadow-xs space-y-5">
            {/* Sub-block A: Live Physical Court Occupancy */}
            <div className="relative">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#ECF7F2] text-[#145D4A]">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[#152938]">{t('opsExtra.staff.opsDashboard.courtCapacityTitle')}</h3>
                    <p className="text-[11px] text-[#526674]">
                      {courtBreakdown.totalCourts > 0
                        ? t('opsExtra.staff.opsDashboard.courtCapacityBusy', { busy: courtBreakdown.busyCount, total: courtBreakdown.totalCourts })
                        : t('opsExtra.staff.opsDashboard.courtCapacitySynced')}
                    </p>
                  </div>
                </div>
              </div>

              <AnimatePresence>
                {focusedCourtStatus && (
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: 4, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                    transition={{ duration: 0.15, ease: EXPO_EASE }}
                    className="pointer-events-none absolute -top-2 right-0 z-30 rounded-xl border border-[#235644] bg-[#0D251E]/95 px-3 py-2 text-[11px] text-white shadow-xl"
                  >
                    <div className="flex items-center gap-1.5 font-bold text-[#E7F7D4]">
                      <span className={`h-2 w-2 rounded-full ${focusedCourtStatus.color}`} />
                      {focusedCourtStatus.label}
                    </div>
                    <p className="mt-0.5 tabular-nums text-emerald-100">
                      {t('opsExtra.staff.opsDashboard.courtsFractionPct', { count: focusedCourtStatus.count, total: courtBreakdown.totalCourts, pct: focusedCourtStatus.pct })}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="mt-3 flex h-3.5 w-full overflow-hidden rounded-full bg-[#EEF3F5]">
                {courtBreakdown.rows.map((row, idx) =>
                  row.count > 0 ? (
                    <motion.div
                      key={row.key}
                      onMouseEnter={() => setHoveredCourtStatus(row.key)}
                      onMouseLeave={() => setHoveredCourtStatus(null)}
                      title={`${row.label}: ${t('opsExtra.staff.opsDashboard.courtsCountWithPct', { count: row.count, pct: row.pct })}`}
                      className={`h-full cursor-pointer transition-opacity ${row.color} ${
                        hoveredCourtStatus && hoveredCourtStatus !== row.key ? 'opacity-45' : ''
                      }`}
                      initial={prefersReduced ? { width: `${row.pct}%` } : { width: '0%' }}
                      whileInView={{ width: `${row.pct}%` }}
                      viewport={{ once: true, amount: 'some' }}
                      transition={{ duration: 0.65, delay: idx * 0.07, ease: EXPO_EASE }}
                    />
                  ) : null
                )}
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
                {courtBreakdown.rows
                  .filter((r) => r.count > 0 || r.key === 'AVAILABLE' || r.key === 'RENTED')
                  .map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      onMouseEnter={() => setHoveredCourtStatus(r.key)}
                      onMouseLeave={() => setHoveredCourtStatus(null)}
                      className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1 transition ${
                        hoveredCourtStatus === r.key
                          ? 'bg-[#E9F5F0] ring-1 ring-[#148162]/30'
                          : 'bg-[#F7FAFA] hover:bg-[#EFF6F3]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-[#374F5C] truncate">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${r.color}`} />
                        <span className="truncate">{r.label}</span>
                      </span>
                      <strong className="tabular-nums text-[#0F172A] ml-1">{r.count}</strong>
                    </button>
                  ))}
              </div>
            </div>

            {/* Sub-block B: Payment Gateway & Counter Collection Horizontal Bars */}
            <div className="relative border-t border-[#E6EFEC] pt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0E4F7E]">
                  {t('opsExtra.staff.opsDashboard.channelMixTitle')}
                </h4>
                <span className="text-[10.5px] text-[#526674]">{t('opsExtra.staff.opsDashboard.hoverForPct')}</span>
              </div>
              <p className="text-[10.5px] leading-relaxed text-[#526674]">
                {isVi
                  ? 'Thực thu tại quầy chính thức hiển thị ở thẻ doanh thu phía trên khi máy chủ có số liệu; các dòng tại quầy bên dưới chỉ phản ánh số dư còn lại ước tính/chờ thu trên đơn.'
                  : 'Authoritative counter receipts appear in the revenue cards above when reported by the server; counter rows below reflect order-level estimated/outstanding balances, not verified cash receipts.'}
              </p>

              <AnimatePresence>
                {focusedChannel && (
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: 4, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                    transition={{ duration: 0.15, ease: EXPO_EASE }}
                    className="pointer-events-none absolute -top-2 right-0 z-30 rounded-xl border border-[#235644] bg-[#0D251E]/95 px-3 py-2 text-[11px] text-white shadow-xl"
                  >
                    <div className="font-bold text-[#E7F7D4]">{focusedChannel.label}</div>
                    <p className="mt-0.5 tabular-nums text-emerald-100">
                      <strong>{formatVnd(focusedChannel.amount)}</strong> · {t('opsExtra.staff.opsDashboard.shareOfTotal', { pct: focusedChannel.sharePct })}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {channelMix.map((ch, idx) => (
                <div
                  key={ch.id}
                  onMouseEnter={() => setHoveredChannelId(ch.id)}
                  onMouseLeave={() => setHoveredChannelId(null)}
                  className={`cursor-pointer space-y-1 rounded-xl px-2 py-1 -mx-2 transition ${
                    hoveredChannelId === ch.id ? 'bg-[#F4F9F7]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#304754]">{ch.label}</span>
                    <span className="font-bold tabular-nums text-[#0F172A]">
                      {formatVnd(ch.amount)}
                      {hoveredChannelId === ch.id && (
                        <span className="ml-1.5 text-[10px] font-semibold text-[#148162]">({ch.sharePct}%)</span>
                      )}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EDF3F2]">
                    <motion.div
                      className={`h-full rounded-full bg-gradient-to-r ${ch.color}`}
                      initial={prefersReduced ? { width: `${Math.max(ch.amount > 0 ? 6 : 0, ch.pct)}%` } : { width: '0%' }}
                      whileInView={{ width: `${Math.max(ch.amount > 0 ? 6 : 0, ch.pct)}%` }}
                      viewport={{ once: true, amount: 'some' }}
                      transition={{ duration: 0.72, delay: 0.1 + idx * 0.08, ease: EXPO_EASE }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </ScrollReveal>
      </div>

      {/* Compact Read-Only Recent Customer Feedback Widget for STAFF */}
      {recentReviews.length > 0 && (
        <ScrollReveal className="rounded-[24px] border border-[#DCEAE4] bg-white p-5 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#16422C]">
                {t('opsExtra.staff.opsDashboard.recentReviewsTitle')}
              </h4>
              <p className="text-[11px] text-neutral-500">
                {t('opsExtra.staff.opsDashboard.recentReviewsSubtitle')}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {recentReviews.map((rev) => (
              <div
                key={rev.id}
                className="rounded-2xl border border-neutral-200/80 bg-[#F8FBF9] p-3.5 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0F172A] truncate">{rev.authorDisplayName}</span>
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                    {rev.overallRating} ★
                  </span>
                </div>
                <div className="text-[10.5px] font-medium text-neutral-500">
                  {rev.groupName} {rev.unitNumber ? `· ${rev.unitNumber}` : ''}
                </div>
                <p className="line-clamp-2 text-[11.5px] leading-relaxed text-neutral-700">
                  {rev.commentText || t('opsExtra.staff.opsDashboard.starOnlyRating')}
                </p>
              </div>
            ))}
          </div>
        </ScrollReveal>
      )}
    </section>
  );
}
