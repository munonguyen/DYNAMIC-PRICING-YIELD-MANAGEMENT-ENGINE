import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutAnimation,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type {
  AuthSession,
  BookingPaymentStatus,
  CustomerScheduleBooking,
  MyTicketRecord,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { FadeSlideIn, triggerHaptic } from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatSlotWindow, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { QrMatrixView } from '@/components/common/QrMatrixView';
import { BalancePaymentPanel } from '@/components/booking/BalancePaymentPanel';
import { resolveTicketPassDisplay } from '@/utils/checkinMode';

interface ScheduleTicketsScreenProps {
  session: AuthSession | null;
  onOpenLogin: () => void;
  onBrowseCourts: () => void;
  onResumeHeldTicket: (ticket: MyTicketRecord) => void;
}

const STATUS_BADGE: Record<
  string,
  { statusKey: string; bg: string; text: string }
> = {
  CONFIRMED: {
    statusKey: 'CONFIRMED',
    bg: COLORS.successBg,
    text: COLORS.success,
  },
  HELD: {
    statusKey: 'HELD',
    bg: COLORS.amberBg,
    text: COLORS.amberText,
  },
  COMPLETED: {
    statusKey: 'CHECKED_IN',
    bg: COLORS.mint,
    text: COLORS.mintInk,
  },
  CANCELLED: {
    statusKey: 'CANCELLED',
    bg: COLORS.borderLight,
    text: COLORS.muted,
  },
  NO_SHOW: {
    statusKey: 'NO_SHOW',
    bg: COLORS.dangerBg,
    text: COLORS.danger,
  },
  EXPIRED: {
    statusKey: 'EXPIRED',
    bg: COLORS.borderLight,
    text: COLORS.muted,
  },
};

function computeMondayIso(weekOffset: number): string {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  now.setDate(now.getDate() + diffToMonday + weekOffset * 7);
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function toLocalDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function toLocalTimeRange(startIso: string, endIso?: string | null): { start: string; end: string; hour: number } {
  const s = new Date(startIso);
  const e = endIso ? new Date(endIso) : new Date(s.getTime() + 60 * 60000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    start: `${pad(s.getHours())}:${pad(s.getMinutes())}`,
    end: `${pad(e.getHours())}:${pad(e.getMinutes())}`,
    hour: s.getHours(),
  };
}

export const ScheduleTicketsScreen: React.FC<ScheduleTicketsScreenProps> = ({
  session,
  onOpenLogin,
  onBrowseCourts,
  onResumeHeldTicket,
}) => {
  const { t: tr } = useTranslation();

  const [subTab, setSubTab] = useState<'TICKETS' | 'SCHEDULE' | 'HISTORY'>('TICKETS');
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const weekStartIso = useMemo(() => computeMondayIso(weekOffset), [weekOffset]);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => toLocalDateKey(new Date().toISOString()));
  const [timetableMode, setTimetableMode] = useState<'DAY' | 'WEEK'>('DAY');

  const [tickets, setTickets] = useState<MyTicketRecord[]>([]);
  const [schedule, setSchedule] = useState<CustomerScheduleBooking[]>([]);
  const [payHistory, setPayHistory] = useState<MyTicketRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [expandedQrId, setExpandedQrId] = useState<string | null>(null);
  const [balanceReservationId, setBalanceReservationId] = useState<string | null>(null);
  const [disputeReservationId, setDisputeReservationId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState<string>('');
  const [disputeBusy, setDisputeBusy] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const [tks, sched, hist] = await Promise.all([
        mobileApiClient.getMyTickets(0, 40),
        mobileApiClient.getMySchedule(weekStartIso),
        mobileApiClient.getPaymentHistory(0, 30).catch(() => []),
      ]);
      setTickets(tks);
      setSchedule(sched.bookings || []);
      setPayHistory(hist);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr('schedule.loadFailed')
      );
    } finally {
      setLoading(false);
    }
  }, [session, weekStartIso, tr]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCancel = async (reservationId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.cancelBooking(reservationId);
      setNotice(
        tr('schedule.cancelSuccess', {
          id: reservationId.slice(0, 8),
          amount: formatVnd(res.refundAmount),
          pct: res.appliedRefundPercent,
        })
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('schedule.cancelFailed'));
    }
  };

  const handleResendEmail = async (ticket: MyTicketRecord) => {
    const email = ticket.contactEmail || session?.email;
    if (!email) {
      setError(tr('schedule.noEmailOnAccount'));
      return;
    }
    try {
      const res = await mobileApiClient.resendQrEmail(ticket.reservationId, email);
      setNotice(res.detailMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('schedule.resendFailed'));
    }
  };

  const handleOpenDispute = async (reservationId: string) => {
    if (!disputeReason.trim() || disputeBusy) return;
    setDisputeBusy(true);
    setError(null);
    try {
      await mobileApiClient.openSettlementDispute(reservationId, disputeReason.trim());
      setDisputeReservationId(null);
      setDisputeReason('');
      setNotice(tr('schedule.disputeSubmitted'));
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('schedule.disputeFailed'));
    } finally {
      setDisputeBusy(false);
    }
  };

  const updateVerifiedBalance = useCallback((payment: BookingPaymentStatus) => {
    setTickets((rows) =>
      rows.map((row) =>
        row.reservationId === payment.reservationId
          ? {
            ...row,
            paidOnlineAmount: payment.paidAmount,
            remainingAtVenue: payment.remainingAtVenue,
          }
          : row
      )
    );
  }, []);

  if (!session) {
    return (
      <View style={styles.guestWrap}>
        <View style={styles.guestHeroCard}>
          <View style={styles.guestIconCircle}>
            <Ionicons name="qr-code" size={28} color={COLORS.mint} />
          </View>
          <Text style={styles.guestTitle}>
            {tr('schedule.guestTitle')}
          </Text>
          <Text style={styles.guestSub}>
            {tr('schedule.guestBody')}
          </Text>
          <View style={{ width: '100%', gap: SPACING.sm, marginTop: SPACING.xs }}>
            <PrimaryButton
              label={tr('schedule.signInBtn')}
              icon="log-in-outline"
              onPress={onOpenLogin}
              variant="forest"
            />
            <PrimaryButton
              label={tr('schedule.browseCourtsBtn')}
              icon="tennisball-outline"
              onPress={onBrowseCourts}
              variant="outline"
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBarWrap}
        contentContainerStyle={styles.tabBar}
      >
        <PillChip
          label={tr('schedule.tabPasses', { count: tickets.length })}
          icon="qr-code-outline"
          active={subTab === 'TICKETS'}
          onPress={() => setSubTab('TICKETS')}
        />
        <PillChip
          label={tr('schedule.tabCalendar', { count: schedule.length })}
          icon="calendar-outline"
          active={subTab === 'SCHEDULE'}
          onPress={() => setSubTab('SCHEDULE')}
        />
        <PillChip
          label={tr('schedule.tabReceipts', { count: payHistory.length })}
          icon="receipt-outline"
          active={subTab === 'HISTORY'}
          onPress={() => setSubTab('HISTORY')}
        />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void loadData()}
            tintColor={COLORS.forest}
          />
        }
      >
        {notice ? (
          <View style={styles.noticeBox}>
            <Ionicons name="checkmark-circle" size={16} color={COLORS.forest} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {/* ==================== 1. TICKETS & ORDERS ==================== */}
        {subTab === 'TICKETS' ? (
          tickets.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="ticket-outline" size={30} color={COLORS.muted} />
              <Text style={styles.emptyTitle}>
                {tr('schedule.emptyTitle')}
              </Text>
              <Text style={styles.muted}>
                {tr('schedule.emptySub')}
              </Text>
              <PrimaryButton
                label={tr('schedule.findCourtsBtn')}
                trailingIcon="arrow-forward"
                onPress={onBrowseCourts}
                variant="coral"
              />
            </View>
          ) : (
            tickets.map((t, idx) => {
              const badge = STATUS_BADGE[t.status] || STATUS_BADGE.HELD;
              const expanded = expandedQrId === t.reservationId;
              const balanceOpen = balanceReservationId === t.reservationId;
              const disputeOpen = disputeReservationId === t.reservationId;
              return (
                <FadeSlideIn key={t.reservationId} delay={Math.min(idx * 40, 200)} distance={10}>
                  <View style={styles.ticketCard}>
                  <View style={styles.rowBetween}>
                    <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.badgeText, { color: badge.text }]}>
                        {tr(`schedule.statuses.${badge.statusKey}`)}
                      </Text>
                    </View>
                    <View style={styles.unitPill}>
                      <Ionicons name="locate-outline" size={12} color={COLORS.forest} />
                      <Text style={styles.unitTag}>
                        {tr('schedule.courtUnit', { unit: t.unitNumber })}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.cardTitle}>{t.groupName}</Text>

                  <View style={styles.metaRow}>
                    <Ionicons name="time-outline" size={14} color={COLORS.muted} />
                    <Text style={styles.muted}>
                      {t.venueName} • {formatSlotWindow(t.slotStart, t.slotEnd)}
                    </Text>
                  </View>

                  <View style={styles.moneyStrip}>
                    <View style={styles.moneyCell}>
                      <Text style={styles.moneyLabel}>{tr('schedule.rentalLabel')}</Text>
                      <Text style={styles.moneyValue}>{formatVnd(t.lockedPrice)}</Text>
                    </View>
                    <View style={styles.moneyCell}>
                      <Text style={styles.moneyLabel}>{tr('schedule.paidOnlineLabel')}</Text>
                      <Text style={[styles.moneyValue, { color: COLORS.success }]}>
                        {formatVnd(t.paidOnlineAmount)}
                      </Text>
                    </View>
                    <View style={styles.moneyCell}>
                      <Text style={styles.moneyLabel}>{tr('schedule.atVenueLabel')}</Text>
                      <Text style={[styles.moneyValue, { color: COLORS.coral }]}>
                        {formatVnd(t.remainingAtVenue)}
                      </Text>
                    </View>
                  </View>

                  {(() => {
                    const passDisplay = resolveTicketPassDisplay(
                      t.checkinMode,
                      t.qrToken,
                      t.checkinPinCode,
                      t.rentalMode
                    );
                    return (
                      <>
                        {passDisplay.showPin && t.checkinPinCode && t.status === 'CONFIRMED' ? (
                          <View style={styles.pinBanner}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                              <Ionicons name="keypad-outline" size={14} color={COLORS.forest} />
                              <Text style={styles.pinLabel}>
                                {tr('schedule.entryPinLabel')}
                              </Text>
                            </View>
                            <Text style={styles.pinCode}>{t.checkinPinCode}</Text>
                          </View>
                        ) : null}

                        {passDisplay.showQr && t.qrToken && t.status === 'CONFIRMED' ? (
                          <Pressable
                            onPress={() => {
                              triggerHaptic('selection');
                              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                              setExpandedQrId(expanded ? null : t.reservationId);
                            }}
                            style={styles.qrToggle}
                          >
                            <Ionicons
                              name={expanded ? 'chevron-up-circle-outline' : 'qr-code-outline'}
                              size={16}
                              color={COLORS.sky}
                            />
                            <Text style={styles.qrToggleText}>
                              {expanded
                                ? tr('schedule.hideQrBtn')
                                : tr('schedule.showQrBtn')}
                            </Text>
                          </Pressable>
                        ) : null}

                        {expanded && passDisplay.showQr && t.qrToken ? (
                          <QrMatrixView
                            value={t.qrToken}
                            size={190}
                            caption={passDisplay.isMeteredQr ? tr('checkout.meteredQrCaption') : `#${t.reservationId.slice(0, 8)}`}
                          />
                        ) : null}
                      </>
                    );
                  })()}

                  {balanceOpen && t.status === 'CONFIRMED' ? (
                    <BalancePaymentPanel
                      reservationId={t.reservationId}
                      onVerified={updateVerifiedBalance}
                    />
                  ) : null}

                  {disputeOpen ? (
                    <View style={styles.disputeBox}>
                      <Text style={styles.disputeTitle}>
                        {tr('schedule.disputeTitle')}
                      </Text>
                      <TextInput
                        value={disputeReason}
                        onChangeText={setDisputeReason}
                        placeholder={tr('schedule.disputePlaceholder')}
                        placeholderTextColor={COLORS.subtleText}
                        multiline
                        style={styles.disputeInput}
                      />
                      <View style={styles.actionsRow}>
                        <View style={{ flex: 1 }}>
                          <PrimaryButton
                            label={disputeBusy ? tr('schedule.sendingDispute') : tr('schedule.submitDisputeBtn')}
                            onPress={() => void handleOpenDispute(t.reservationId)}
                            variant="coral"
                            compact
                            disabled={disputeBusy || !disputeReason.trim()}
                          />
                        </View>
                        <View style={{ flex: 0.7 }}>
                          <PrimaryButton
                            label={tr('schedule.closeBtn')}
                            onPress={() => setDisputeReservationId(null)}
                            variant="outline"
                            compact
                          />
                        </View>
                      </View>
                    </View>
                  ) : null}

                  <View style={styles.actionsRow}>
                    {t.status === 'HELD' ? (
                      <View style={{ flex: 1.3 }}>
                        <PrimaryButton
                          label={tr('schedule.completePayBtn')}
                          trailingIcon="arrow-forward"
                          onPress={() => onResumeHeldTicket(t)}
                          variant="coral"
                          compact
                        />
                      </View>
                    ) : null}

                    {t.status === 'CONFIRMED' ? (
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label={tr('schedule.emailPassBtn')}
                          icon="mail-outline"
                          onPress={() => void handleResendEmail(t)}
                          variant="outline"
                          compact
                        />
                      </View>
                    ) : null}

                    {t.status === 'CONFIRMED' && (t.remainingAtVenue > 0 || balanceOpen) ? (
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label={
                            balanceOpen
                              ? tr('schedule.closePayBalanceBtn')
                              : tr('schedule.payBalanceBtn')
                          }
                          icon="card-outline"
                          onPress={() =>
                            setBalanceReservationId(balanceOpen ? null : t.reservationId)
                          }
                          variant="forest"
                          compact
                        />
                      </View>
                    ) : null}

                    {(t.status === 'COMPLETED' || t.status === 'NO_SHOW') && !disputeOpen ? (
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label={tr('schedule.disputeBtn')}
                          icon="shield-outline"
                          onPress={() => {
                            setDisputeReservationId(t.reservationId);
                            setDisputeReason('');
                          }}
                          variant="outline"
                          compact
                        />
                      </View>
                    ) : null}

                    {t.status === 'HELD' || t.status === 'CONFIRMED' ? (
                      <View style={{ flex: 0.9 }}>
                        <PrimaryButton
                          label={tr('schedule.cancelOrderBtn')}
                          onPress={() => void handleCancel(t.reservationId)}
                          variant="danger"
                          compact
                        />
                      </View>
                    ) : null}
                  </View>
                  </View>
                </FadeSlideIn>
              );
            })
          )
        ) : null}

        {/* ==================== 2. WEEKLY MOBILE TIMETABLE (THỜI KHÓA BIỂU) ==================== */}
        {subTab === 'SCHEDULE' ? (() => {
          const [y, m, d] = weekStartIso.split('-').map(Number);
          const dayLabels = tr('schedule.daysShort', { returnObjects: true }) as string[];
          const weekDays = Array.from({ length: 7 }, (_, i) => {
            const dt = new Date(y, (m || 1) - 1, (d || 1) + i);
            const key = toLocalDateKey(dt.toISOString());
            const count = schedule.filter((s) => toLocalDateKey(s.slotStart) === key).length;
            const todayKey = toLocalDateKey(new Date().toISOString());
            return {
              key,
              shortDay: Array.isArray(dayLabels) && dayLabels[i] ? dayLabels[i] : String(i + 1),
              dayNum: String(dt.getDate()).padStart(2, '0'),
              count,
              isToday: key === todayKey,
            };
          });

          const activeDay = weekDays.some((wd) => wd.key === selectedDayKey)
            ? selectedDayKey
            : weekDays[0]?.key ?? selectedDayKey;

          const sortedSchedule = [...schedule].sort(
            (a, b) => Date.parse(a.slotStart) - Date.parse(b.slotStart)
          );
          const displayedSessions =
            timetableMode === 'DAY'
              ? sortedSchedule.filter((s) => toLocalDateKey(s.slotStart) === activeDay)
              : sortedSchedule;

          const dayBands = [
            { id: 'MORNING', label: tr('schedule.bandMorning'), min: 0, max: 12 },
            { id: 'AFTERNOON', label: tr('schedule.bandAfternoon'), min: 12, max: 18 },
            { id: 'EVENING', label: tr('schedule.bandEvening'), min: 18, max: 24 },
          ];

          return (
            <>
              {/* Week Navigation + View Mode Switcher */}
              <View style={styles.timetableHeaderCard}>
                <View style={styles.weekNavRow}>
                  <Pressable
                    onPress={() => {
                      triggerHaptic('selection');
                      setWeekOffset((w) => w - 1);
                    }}
                    style={styles.weekNavBtn}
                  >
                    <Ionicons name="chevron-back" size={16} color={COLORS.ink} />
                    <Text style={styles.weekNavText}>{tr('schedule.prevWeek')}</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      triggerHaptic('selection');
                      setWeekOffset(0);
                      setSelectedDayKey(toLocalDateKey(new Date().toISOString()));
                    }}
                  >
                    <Text style={styles.weekCenterLabel}>
                      {weekOffset === 0
                        ? tr('schedule.thisWeek')
                        : tr('schedule.weekLabel', { date: weekStartIso.slice(5) })}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      triggerHaptic('selection');
                      setWeekOffset((w) => w + 1);
                    }}
                    style={styles.weekNavBtn}
                  >
                    <Text style={styles.weekNavText}>{tr('schedule.nextWeek')}</Text>
                    <Ionicons name="chevron-forward" size={16} color={COLORS.ink} />
                  </Pressable>
                </View>

                {/* 7-Day Interactive Calendar Strip */}
                <View style={styles.daysGrid}>
                  {weekDays.map((wd) => {
                    const selected = timetableMode === 'DAY' && wd.key === activeDay;
                    return (
                      <Pressable
                        key={wd.key}
                        onPress={() => {
                          triggerHaptic('selection');
                          setSelectedDayKey(wd.key);
                          setTimetableMode('DAY');
                        }}
                        style={[
                          styles.dayCell,
                          selected && styles.dayCellActive,
                          wd.isToday && !selected && styles.dayCellToday,
                        ]}
                      >
                        <Text style={[styles.dayShort, selected && { color: COLORS.mint }]}>
                          {wd.shortDay}
                        </Text>
                        <Text style={[styles.dayNum, selected && { color: COLORS.white }]}>
                          {wd.dayNum}
                        </Text>
                        <View style={styles.dotIndicatorRow}>
                          {wd.count > 0 ? (
                            <View
                              style={[
                                styles.dayCountBadge,
                                selected && { backgroundColor: COLORS.mint },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.dayCountText,
                                  selected && { color: COLORS.forestDark },
                                ]}
                              >
                                {wd.count}
                              </Text>
                            </View>
                          ) : (
                            <View style={styles.dayEmptyDot} />
                          )}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.timetableSubControls}>
                  <Text style={styles.timetableSummaryText}>
                    {tr('schedule.weekTotal', { count: schedule.length })}
                  </Text>
                  <View style={styles.modePillGroup}>
                    <Pressable
                      onPress={() => setTimetableMode('DAY')}
                      style={[
                        styles.modePillBtn,
                        timetableMode === 'DAY' && styles.modePillBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.modePillText,
                          timetableMode === 'DAY' && styles.modePillTextActive,
                        ]}
                      >
                        {tr('schedule.dayGridMode')}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setTimetableMode('WEEK')}
                      style={[
                        styles.modePillBtn,
                        timetableMode === 'WEEK' && styles.modePillBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.modePillText,
                          timetableMode === 'WEEK' && styles.modePillTextActive,
                        ]}
                      >
                        {tr('schedule.allWeekMode')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              {displayedSessions.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="calendar-clear-outline" size={28} color={COLORS.muted} />
                  <Text style={styles.emptyTitle}>
                    {timetableMode === 'DAY'
                      ? tr('schedule.dayEmpty')
                      : tr('schedule.weekEmpty')}
                  </Text>
                  <PrimaryButton
                    label={tr('schedule.bookOpenSlotBtn')}
                    icon="add-circle-outline"
                    onPress={onBrowseCourts}
                    variant="forest"
                    compact
                  />
                </View>
              ) : (
                <View style={{ gap: SPACING.md }}>
                  {dayBands.map((band) => {
                    const bandItems = displayedSessions.filter((s) => {
                      const { hour } = toLocalTimeRange(s.slotStart, s.slotEnd);
                      return hour >= band.min && hour < band.max;
                    });
                    if (bandItems.length === 0) return null;
                    return (
                      <View key={band.id} style={styles.bandBlock}>
                        <View style={styles.bandHeaderRow}>
                          <View style={styles.bandDot} />
                          <Text style={styles.bandTitle}>{tr('schedule.bandSummary', { band: band.label, count: bandItems.length })}</Text>
                        </View>

                        {bandItems.map((item, idx) => {
                          const badge = STATUS_BADGE[item.status] || STATUS_BADGE.HELD;
                          const times = toLocalTimeRange(item.slotStart, item.slotEnd);
                          const matchedTicket = tickets.find(
                            (tk) => tk.reservationId === item.reservationId
                          );
                          return (
                            <FadeSlideIn key={item.reservationId} delay={Math.min(idx * 45, 220)}>
                              <View style={styles.timelineRow}>
                                {/* Left Time Rail */}
                                <View style={styles.timeRail}>
                                  <Text style={styles.timeStartText}>{times.start}</Text>
                                  <Text style={styles.timeEndText}>{times.end}</Text>
                                  <View style={styles.railVerticalLine} />
                                </View>

                                {/* Session Block Card */}
                                <View
                                  style={[
                                    styles.timelineCard,
                                    { borderLeftColor: badge.text },
                                  ]}
                                >
                                  <View style={styles.rowBetween}>
                                    <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                                      <Text style={[styles.badgeText, { color: badge.text }]}>
                                        {tr(`schedule.statuses.${badge.statusKey}`)}
                                      </Text>
                                    </View>
                                    <Text style={styles.unitTag}>
                                      {tr('schedule.courtUnit', { unit: item.unitNumber })}
                                    </Text>
                                  </View>

                                  <Text style={styles.timelineGroupTitle}>{item.groupName}</Text>
                                  <Text style={styles.muted} numberOfLines={1}>
                                    {item.venueName}
                                    {timetableMode === 'WEEK'
                                      ? ` • ${toLocalDateKey(item.slotStart)}`
                                      : ''}
                                  </Text>

                                  {matchedTicket && (item.status === 'CONFIRMED' || item.status === 'HELD') ? (
                                    <View style={styles.timelineActionsRow}>
                                      {item.status === 'CONFIRMED' ? (
                                        <Pressable
                                          onPress={() => {
                                            setSubTab('TICKETS');
                                            setExpandedQrId(matchedTicket.reservationId);
                                          }}
                                          style={styles.timelineQuickBtn}
                                        >
                                          <Ionicons name="qr-code-outline" size={13} color={COLORS.forest} />
                                          <Text style={styles.timelineQuickText}>
                                            {tr('schedule.openQrShort')}
                                          </Text>
                                        </Pressable>
                                      ) : (
                                        <Pressable
                                          onPress={() => onResumeHeldTicket(matchedTicket)}
                                          style={[
                                            styles.timelineQuickBtn,
                                            { backgroundColor: '#FFF7ED', borderColor: '#FDBA74' },
                                          ]}
                                        >
                                          <Ionicons name="card-outline" size={13} color={COLORS.coral} />
                                          <Text style={[styles.timelineQuickText, { color: COLORS.coral }]}>
                                            {tr('schedule.resumePayShort')}
                                          </Text>
                                        </Pressable>
                                      )}
                                    </View>
                                  ) : null}
                                </View>
                              </View>
                            </FadeSlideIn>
                          );
                        })}
                      </View>
                    );
                  })}
                </View>
              )}
            </>
          );
        })() : null}

        {/* ==================== 3. PAYMENT RECEIPT HISTORY ==================== */}
        {subTab === 'HISTORY' ? (
          payHistory.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="receipt-outline" size={28} color={COLORS.muted} />
              <Text style={styles.muted}>
                {tr('schedule.noReceipts')}
              </Text>
            </View>
          ) : (
            payHistory.map((rec, idx) => (
              <FadeSlideIn
                key={`${rec.reservationId}-${rec.providerReference || ''}`}
                delay={Math.min(idx * 35, 180)}
                distance={10}
              >
                <View style={styles.ticketCard}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{rec.groupName}</Text>
                    <Text style={[styles.moneyValue, { color: COLORS.success }]}>
                      {formatVnd(rec.paidOnlineAmount)}
                    </Text>
                  </View>
                  <Text style={styles.muted}>
                    {tr('schedule.receiptTitle', {
                      venue: rec.venueName,
                      unit: rec.unitNumber,
                      provider: rec.paymentProvider || 'ONLINE',
                    })}
                  </Text>
                  <Text style={styles.muted}>
                    {tr('schedule.txCode', { ref: rec.providerReference || `#${rec.reservationId.slice(0, 8)}` })}
                    {rec.paidAt ? formatDateTimeVi(rec.paidAt) : formatSlotWindow(rec.slotStart, rec.slotEnd)}
                  </Text>
                </View>
              </FadeSlideIn>
            ))
          )
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  guestWrap: {
    flex: 1,
    backgroundColor: COLORS.canvas,
    padding: SPACING.lg,
    justifyContent: 'center',
  },
  guestHeroCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.md,
    ...(SHADOWS.card as object),
  },
  guestIconCircle: {
    width: 60,
    height: 60,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestTitle: { ...TYPOGRAPHY.screenTitle, color: COLORS.ink, textAlign: 'center' },
  guestSub: { ...TYPOGRAPHY.body, color: COLORS.muted, textAlign: 'center' },
  tabBarWrap: {
    flexGrow: 0,
    backgroundColor: COLORS.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    ...(SHADOWS.soft as object),
  },
  tabBar: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
  },
  content: { padding: SPACING.lg, gap: SPACING.md + 2, paddingBottom: 36 },
  weekNavCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  weekNavBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, padding: 4 },
  weekNavText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  weekCenterLabel: { fontSize: 12.5, fontWeight: '800', color: COLORS.forest },
  ticketCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...(SHADOWS.card as object),
  },
  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.sm + 2,
  },
  emptyTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.pill },
  badgeText: { fontSize: 11, fontWeight: '800' },
  unitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: RADII.pill,
  },
  unitTag: { fontSize: 11.5, fontWeight: '800', color: COLORS.forest },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  muted: { fontSize: 12.5, color: COLORS.muted, lineHeight: 18, flexShrink: 1 },
  slotWindow: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.forest,
    fontVariant: ['tabular-nums'],
  },
  moneyStrip: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
  },
  moneyCell: { flex: 1, gap: 2 },
  moneyLabel: { fontSize: 10.5, fontWeight: '600', color: COLORS.muted },
  moneyValue: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  pinBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: '#D5E5D8',
  },
  pinLabel: { fontSize: 11, fontWeight: '800', color: COLORS.forest },
  pinCode: {
    fontSize: 19,
    fontWeight: '900',
    color: COLORS.forestDark,
    letterSpacing: 4,
    fontVariant: ['tabular-nums'],
  },
  qrToggle: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: SPACING.sm + 2,
    backgroundColor: COLORS.skySoft,
    borderRadius: RADII.lg,
  },
  qrToggleText: { fontSize: 12.5, fontWeight: '800', color: COLORS.sky },
  disputeBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  disputeTitle: { fontSize: 12.5, fontWeight: '800', color: '#92400E' },
  disputeInput: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    minHeight: 60,
    textAlignVertical: 'top',
    fontSize: 13,
    color: COLORS.ink,
  },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: 2 },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successBg,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  noticeText: { flex: 1, fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  timetableHeaderCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md + 2,
    gap: SPACING.md,
    ...(SHADOWS.card as object),
  },
  weekNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  daysGrid: {
    flexDirection: 'row',
    gap: 5,
  },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 3,
  },
  dayCellToday: {
    borderColor: COLORS.forest,
    backgroundColor: COLORS.forestSoft,
  },
  dayCellActive: {
    backgroundColor: COLORS.forest,
    borderColor: COLORS.forestDark,
  },
  dayShort: { fontSize: 10, fontWeight: '800', color: COLORS.muted },
  dayNum: { fontSize: 14, fontWeight: '800', color: COLORS.ink, fontVariant: ['tabular-nums'] },
  dotIndicatorRow: { height: 16, justifyContent: 'center', alignItems: 'center' },
  dayCountBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.coral,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCountText: { fontSize: 9.5, fontWeight: '800', color: COLORS.white },
  dayEmptyDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: COLORS.border },
  timetableSubControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  timetableSummaryText: { fontSize: 11.5, fontWeight: '700', color: COLORS.muted },
  modePillGroup: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.pill,
    padding: 3,
    gap: 3,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modePillBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.pill },
  modePillBtnActive: { backgroundColor: COLORS.forest },
  modePillText: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  modePillTextActive: { color: COLORS.mint },
  bandBlock: { gap: SPACING.sm },
  bandHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 2,
  },
  bandDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.forest },
  bandTitle: { flex: 1, fontSize: 12.5, fontWeight: '800', color: COLORS.ink },
  bandCount: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: SPACING.sm + 2,
  },
  timeRail: {
    width: 50,
    alignItems: 'flex-end',
    paddingTop: 10,
  },
  timeStartText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  timeEndText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.muted,
    fontVariant: ['tabular-nums'],
  },
  railVerticalLine: {
    width: 2,
    flex: 1,
    backgroundColor: COLORS.border,
    marginTop: 6,
    marginRight: 4,
    borderRadius: 1,
  },
  timelineCard: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderLeftWidth: 4,
    padding: SPACING.md + 2,
    gap: 5,
    ...(SHADOWS.soft as object),
  },
  timelineGroupTitle: { fontSize: 14.5, fontWeight: '800', color: COLORS.ink },
  timelineActionsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  timelineQuickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.forestSoft,
    borderWidth: 1,
    borderColor: '#CBE3D3',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  timelineQuickText: { fontSize: 11.5, fontWeight: '700', color: COLORS.forest },
  errorText: { flex: 1, fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});
