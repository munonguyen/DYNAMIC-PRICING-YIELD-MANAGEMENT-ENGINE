import { Activity } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VenueOperationsSnapshot } from '@shared/types/marketplace';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';

const GRID_STEPS = 4;
const SVG_W = 700;
const SVG_H = 200;

const activitySeries = [
  { key: 'scheduled', labelKey: 'opsExtra.staff.weeklyChart.series.scheduled', swatch: 'bg-[#4E7FD4]', bar: 'from-[#3664BA] to-[#83B0F7]' },
  { key: 'arrivals', labelKey: 'opsExtra.staff.weeklyChart.series.arrivals', swatch: 'bg-[#128061]', bar: 'from-[#0A5340] to-[#23AF87]' },
] as const;

function buildSmoothCurvePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  return points.reduce((acc, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const prev = points[index - 1];
    const cx = (prev.x + point.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${point.y}, ${point.x} ${point.y}`;
  }, '');
}

export function VenueWeeklyActivityChart({ activity, today }: Pick<VenueOperationsSnapshot, 'activity' | 'today'>) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const { weekday, shortDate, number } = useMemo(() => ({
    weekday: new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }),
    shortDate: new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', timeZone: 'UTC' }),
    number: new Intl.NumberFormat(locale),
  }), [locale]);
  const prefersReduced = useReducedMotion();
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  const focusedDay = hoveredDay ?? selectedDay ?? today;
  const selected = activity.find(({ day }) => day === focusedDay) ?? activity[0];
  if (!selected) return null;

  const peak = Math.max(0, ...activity.flatMap(({ scheduled, arrivals }) => [scheduled, arrivals]));
  const targetStep = Math.max(1, peak / GRID_STEPS);
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  const step = ([1, 2, 5].find((factor) => targetStep <= factor * magnitude) ?? 10) * magnitude;
  const upperBound = GRID_STEPS * step;
  const ticks = Array.from({ length: GRID_STEPS + 1 }, (_, index) => index * step);
  const firstDate = toDate(activity[0].day);
  const lastDate = toDate(activity[activity.length - 1].day);
  const selectedDate = toDate(selected.day);

  const curvePoints = activity.map((row, idx) => ({
    day: row.day,
    x: ((idx + 0.5) / Math.max(1, activity.length)) * SVG_W,
    y: Math.max(4, Math.min(SVG_H - 4, SVG_H - (row.arrivals / upperBound) * SVG_H)),
  }));
  const trendPath = buildSmoothCurvePath(curvePoints);

  return (
    <section
      aria-label={t('opsExtra.staff.weeklyChart.sectionAria')}
      className="mt-4 min-w-0 rounded-[24px] border border-[#DFECEA] bg-gradient-to-b from-[#F8FCFB] via-white to-white px-4 py-4 sm:p-5 shadow-xs"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#D4E9E2] bg-[#E8F6F0] text-[#115946]">
            <Activity aria-hidden="true" className="h-[17px] w-[17px]" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-[#152938] sm:text-base">
              {t('opsExtra.staff.weeklyChart.title')}
            </h3>
            <p className="text-xs font-medium tabular-nums text-[#526674]">
              {shortDate.format(firstDate)} – {shortDate.format(lastDate)} • {t('opsExtra.staff.weeklyChart.hoverHint')}
            </p>
          </div>
        </div>
        <ul aria-label={t('opsExtra.staff.weeklyChart.legendAria')} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs font-medium text-[#405866]">
          {activitySeries.map(({ key, labelKey, swatch }) => (
            <li key={key} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-[3px] ${swatch}`} />
              {t(labelKey)}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-[#E07A22]" />
            {t('opsExtra.staff.weeklyChart.trendLineLabel')}
          </li>
        </ul>
      </div>

      {/* Live Focus Detail Strip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E0ECE9] bg-[#F3F9F7] px-3.5 py-2 text-xs">
        <span className="font-bold text-[#123D31]">
          {weekday.format(selectedDate)}, {shortDate.format(selectedDate)}
          {selected.day === today ? ` (${t('opsExtra.staff.weeklyChart.today')})` : ''}
        </span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
          <span className="text-[#27519A] font-semibold">
            {t('opsExtra.staff.weeklyChart.confirmedLabel')}: <strong>{number.format(selected.scheduled)}</strong> {t('opsExtra.staff.weeklyChart.shiftsUnit')}
          </span>
          <span className="text-[#0E6B50] font-semibold">
            {t('opsExtra.staff.weeklyChart.arrivalsLabel')}: <strong>{number.format(selected.arrivals)}</strong> {t('opsExtra.staff.weeklyChart.arrivalsUnit')}
          </span>
          <span className="rounded-full bg-white border border-[#D8E7E2] px-2 py-0.5 font-bold text-[#C66312]">
            {t('opsExtra.staff.weeklyChart.arrivalRateLabel')}:{' '}
            {selected.scheduled > 0 ? Math.min(100, Math.round((selected.arrivals / selected.scheduled) * 100)) : 0}%
          </span>
        </div>
      </div>

      {peak === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-[#526674]">
          {t('opsExtra.staff.weeklyChart.emptyWeek')}
        </p>
      ) : (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 pt-3 sm:gap-3">
          <div aria-hidden="true" className="relative h-36 min-w-4 text-right text-[10px] tabular-nums text-[#526674] sm:h-44 sm:text-[11px]">
            <span className="invisible">{number.format(upperBound)}</span>
            {ticks.map((value) => (
              <span
                key={value}
                className="absolute right-0 translate-y-1/2"
                style={{ bottom: `${(value / upperBound) * 100}%` }}
              >
                {number.format(value)}
              </span>
            ))}
          </div>

          <div className="relative min-w-0">
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-36 sm:h-44">
              {ticks.map((value) => (
                <div
                  key={value}
                  className={`absolute inset-x-0 border-t ${value === 0 ? 'border-[#B7C7CA]' : 'border-dashed border-[#DDE6E8]'}`}
                  style={{ bottom: `${(value / upperBound) * 100}%` }}
                />
              ))}
            </div>

            {/* Safari-safe Continuous Unbroken Animated Arrival Trend SVG Line via clipPath reveal */}
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-36 w-full sm:h-44 overflow-visible"
              initial={prefersReduced ? false : { clipPath: 'inset(-12px 100% -12px 0)' }}
              whileInView={{ clipPath: 'inset(-12px 0% -12px 0)' }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.9, delay: 0.2, ease: EXPO_EASE }}
            >
              <svg
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                preserveAspectRatio="none"
                className="h-full w-full overflow-visible"
              >
                <path
                  d={trendPath}
                  fill="none"
                  stroke="#E07A22"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </motion.div>

            <ul aria-label={t('opsExtra.staff.weeklyChart.dailyCountsAria')} className="relative z-20 grid grid-cols-7">
              {activity.map((row, idx) => {
                const date = toDate(row.day);
                const active = row.day === selected.day;
                const isHovered = hoveredDay === row.day;
                const arrivalPct = Math.min(100, (row.arrivals / upperBound) * 100);
                const rate = row.scheduled > 0 ? Math.min(100, Math.round((row.arrivals / row.scheduled) * 100)) : 0;
                const remaining = Math.max(0, row.scheduled - row.arrivals);
                const tooltipAlign =
                  idx === 0
                    ? 'left-0'
                    : idx === activity.length - 1
                      ? 'right-0'
                      : 'left-1/2 -translate-x-1/2';

                return (
                  <li key={row.day} className="relative min-w-0 px-px sm:px-1">
                    {/* Interactive Floating Hover Popover */}
                    <AnimatePresence>
                      {isHovered && (
                        <motion.div
                          initial={prefersReduced ? false : { opacity: 0, y: 6, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.96 }}
                          transition={{ duration: 0.16, ease: EXPO_EASE }}
                          className={`pointer-events-none absolute bottom-[calc(100%-6px)] z-40 w-44 rounded-2xl border border-[#235644] bg-[#0D251E]/95 p-3 text-left text-[11px] text-white shadow-xl backdrop-blur-xs ${tooltipAlign}`}
                        >
                          <div className="flex items-center justify-between gap-1 border-b border-white/15 pb-1.5">
                            <span className="font-bold text-[#E7F7D4]">
                              {weekday.format(date)}, {shortDate.format(date)}
                            </span>
                            {row.day === today && (
                              <span className="rounded-full bg-[#E7F7D4]/20 px-1.5 py-0.2 text-[9px] font-bold text-[#E7F7D4]">
                                {t('opsExtra.staff.weeklyChart.today')}
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 space-y-1 tabular-nums">
                            <p className="flex items-center justify-between">
                              <span className="text-sky-200">{t('opsExtra.staff.weeklyChart.tooltipScheduled')}:</span>
                              <strong>{number.format(row.scheduled)} {t('opsExtra.staff.weeklyChart.shiftsUnit')}</strong>
                            </p>
                            <p className="flex items-center justify-between">
                              <span className="text-emerald-200">{t('opsExtra.staff.weeklyChart.tooltipArrivals')}:</span>
                              <strong>{number.format(row.arrivals)} {t('opsExtra.staff.weeklyChart.arrivalsUnit')}</strong>
                            </p>
                            <p className="flex items-center justify-between">
                              <span className="text-amber-200">{t('opsExtra.staff.weeklyChart.tooltipPending')}:</span>
                              <strong>{number.format(remaining)} {t('opsExtra.staff.weeklyChart.shiftsUnit')}</strong>
                            </p>
                            <p className="flex items-center justify-between border-t border-white/10 pt-1 text-[#FDBA74]">
                              <span>{t('opsExtra.staff.weeklyChart.arrivalRateLabel')}:</span>
                              <strong>{rate}%</strong>
                            </p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <button
                      type="button"
                      aria-pressed={active}
                      aria-label={t('opsExtra.staff.weeklyChart.dayBarAria', {
                        weekday: weekday.format(date),
                        date: shortDate.format(date),
                        scheduled: row.scheduled,
                        arrivals: row.arrivals,
                      })}
                      onMouseEnter={() => setHoveredDay(row.day)}
                      onMouseLeave={() => setHoveredDay(null)}
                      onFocus={() => setHoveredDay(row.day)}
                      onBlur={() => setHoveredDay(null)}
                      onClick={() => setSelectedDay(row.day)}
                      className={`group relative block w-full rounded-xl text-center transition cursor-pointer outline-offset-2 hover:bg-[#ECF6F3]/80 focus-visible:outline-2 focus-visible:outline-[#158263] ${
                        active ? 'bg-[#E1F2EC]/80 ring-1 ring-[#158263]/25' : ''
                      }`}
                    >
                      <span aria-hidden="true" className="relative flex h-36 items-end justify-center gap-1 px-1 sm:h-44 sm:gap-1.5">
                        {activitySeries.map(({ key, bar }, sIdx) => {
                          const heightPct = Math.min(100, (row[key] / upperBound) * 100);
                          return (
                            <motion.span
                              key={key}
                              className={`w-[36%] max-w-6 rounded-t-md bg-gradient-to-t ${bar} origin-bottom shadow-[0_2px_8px_rgba(15,23,42,0.08)]`}
                              initial={prefersReduced ? { height: `${heightPct}%` } : { height: '0%', opacity: 0.45 }}
                              whileInView={{ height: `${heightPct}%`, opacity: 1 }}
                              viewport={{ once: true, amount: 'some' }}
                              transition={{ duration: 0.62, delay: idx * 0.06 + sIdx * 0.05, ease: EXPO_EASE }}
                            />
                          );
                        })}
                        {/* Trend Node Dot aligned on arrivals curve */}
                        <span
                          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 translate-y-1/2 h-2.5 w-2.5 rounded-full border-2 border-white shadow-xs transition-transform ${
                            active || isHovered ? 'scale-135 bg-[#C66312] ring-2 ring-[#E07A22]/35' : 'bg-[#E07A22]'
                          }`}
                          style={{ bottom: `${arrivalPct}%` }}
                        />
                      </span>
                      <span className={`mt-2 block text-[10px] leading-4 sm:text-xs ${active ? 'font-bold text-[#12513E]' : 'font-semibold text-[#374F5C]'}`}>
                        {weekday.format(date)}
                      </span>
                      <span aria-hidden="true" className="block pb-1.5 text-[9px] tabular-nums text-[#637683] sm:text-[11px]">
                        {shortDate.format(date)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function toDate(day: string) {
  return new Date(`${day}T00:00:00Z`);
}
