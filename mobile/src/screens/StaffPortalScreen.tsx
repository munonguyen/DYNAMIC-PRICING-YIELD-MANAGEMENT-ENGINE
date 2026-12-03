import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
  CheckInHistoryItem,
  LessorBookingOrder,
  QrInspectResult,
  VenueCourtSnapshot,
  VenueOperationsSnapshot,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { FadeSlideIn, PulseDot } from '@/components/common/MotionPrimitives';

interface StaffPortalScreenProps {
  session: AuthSession;
  tenantId: string | null;
  onOpenChat: () => void;
}

type StaffSubTab = 'CHECKIN' | 'COURTS' | 'ORDERS' | 'HISTORY';
type OrderFilter = 'ALL' | 'CONFIRMED' | 'CHECKED_IN';

function getCourtTilePalette(status: string, t: (k: string) => string) {
  const upper = status.toUpperCase();
  if (upper === 'AVAILABLE') {
    return {
      bg: '#F0FDF4',
      border: '#86EFAC',
      badgeBg: COLORS.mint,
      badgeInk: COLORS.forest,
      label: t('staffPortal.tileAvailable'),
    };
  }
  if (upper === 'AWAITING_CHECK_IN' || upper === 'CONFIRMED') {
    return {
      bg: '#FFFBEB',
      border: '#FCD34D',
      badgeBg: '#FEF3C7',
      badgeInk: '#92400E',
      label: t('staffPortal.tileWaiting'),
    };
  }
  if (upper === 'RENTED' || upper === 'CHECKED_IN' || upper === 'OCCUPIED') {
    return {
      bg: '#F0F9FF',
      border: '#7DD3FC',
      badgeBg: COLORS.skySoft,
      badgeInk: COLORS.sky,
      label: t('staffPortal.tileActive'),
    };
  }
  if (upper === 'PAYMENT_HOLD' || upper === 'HELD') {
    return {
      bg: '#FFF7ED',
      border: '#FDBA74',
      badgeBg: '#FFEDD5',
      badgeInk: '#9A3412',
      label: t('staffPortal.tileHeld'),
    };
  }
  return {
    bg: '#F8FAFC',
    border: '#CBD5E1',
    badgeBg: '#E2E8F0',
    badgeInk: '#475569',
    label: status,
  };
}

function getOrderStatusStyle(status: string, t: (k: string) => string) {
  switch (status) {
    case 'CONFIRMED':
      return { stripe: COLORS.coral, bg: '#FFF7ED', ink: '#9A3412', label: t('staffPortal.orderConfirmed') };
    case 'CHECKED_IN':
      return { stripe: COLORS.forest, bg: COLORS.mint, ink: COLORS.forest, label: t('staffPortal.orderCheckedIn') };
    case 'COMPLETED':
      return { stripe: COLORS.sky, bg: COLORS.skySoft, ink: COLORS.sky, label: t('staffPortal.orderCompleted') };
    case 'NO_SHOW':
    case 'CANCELLED':
      return { stripe: COLORS.danger, bg: COLORS.dangerBg, ink: COLORS.danger, label: status };
    default:
      return { stripe: COLORS.muted, bg: COLORS.surfaceSoft, ink: COLORS.ink, label: status };
  }
}

export const StaffPortalScreen: React.FC<StaffPortalScreenProps> = ({
  tenantId,
  onOpenChat,
}) => {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<StaffSubTab>('CHECKIN');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('ALL');
  const [ops, setOps] = useState<VenueOperationsSnapshot | null>(null);
  const [courtSnap, setCourtSnap] = useState<VenueCourtSnapshot | null>(null);
  const [orders, setOrders] = useState<LessorBookingOrder[]>([]);
  const [history, setHistory] = useState<CheckInHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [qrTokenInput, setQrTokenInput] = useState('');
  const [cash, setCash] = useState('');
  const counterAmount = cash.trim() ? Number(cash) : undefined;
  const [phoneLast4, setPhoneLast4] = useState('');
  const [inspected, setInspected] = useState<QrInspectResult | null>(null);

  const [pinReservationId, setPinReservationId] = useState('');
  const [pinCode, setPinCode] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStaffData = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const [opSnap, statusSnap, orderList, histList] = await Promise.all([
        mobileApiClient.getVenueOperationsDashboard(tenantId),
        mobileApiClient.getVenueCourtStatus(tenantId),
        mobileApiClient.getVenueOrders(tenantId),
        mobileApiClient.getCheckInHistory(tenantId, 'ALL', 30),
      ]);
      setOps(opSnap);
      setCourtSnap(statusSnap);
      setOrders(orderList);
      setHistory(histList);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('staffPortal.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [tenantId, t]);

  useEffect(() => {
    void loadStaffData();
  }, [loadStaffData]);

  const courtStats = useMemo(() => {
    const courts = courtSnap?.courts ?? [];
    let available = 0;
    let waiting = 0;
    let active = 0;
    for (const c of courts) {
      const s = c.status.toUpperCase();
      if (s === 'AVAILABLE') available += 1;
      else if (s === 'AWAITING_CHECK_IN' || s === 'CONFIRMED') waiting += 1;
      else if (s === 'RENTED' || s === 'CHECKED_IN' || s === 'OCCUPIED') active += 1;
    }
    return { total: courts.length, available, waiting, active };
  }, [courtSnap]);

  const confirmedOrders = useMemo(
    () => orders.filter((o) => o.status === 'CONFIRMED'),
    [orders],
  );

  const filteredOrders = useMemo(() => {
    if (orderFilter === 'ALL') return orders;
    return orders.filter((o) => o.status === orderFilter);
  }, [orders, orderFilter]);

  const handleInspectQr = async () => {
    if (!qrTokenInput.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.inspectQrTicket(qrTokenInput);
      setInspected(res);
      if (typeof res.remainingAtVenue === 'number' && res.remainingAtVenue > 0) {
        setCash(String(res.remainingAtVenue));
      } else if (res.remainingAtVenue === 0) {
        setCash('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('staffPortal.inspectFailed'));
    }
  };

  const handleScanQr = async () => {
    if (!qrTokenInput.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.scanQrCheckIn(qrTokenInput, phoneLast4, counterAmount);
      setCash('');
      setNotice(
        t('staffPortal.checkinSuccess', {
          method: res.method,
          time: formatDateTimeVi(res.scannedAt),
        }),
      );
      setQrTokenInput('');
      setPhoneLast4('');
      setInspected(null);
      await loadStaffData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('staffPortal.checkinFailed'));
    }
  };

  const handleVerifyPin = async (resId?: string, pin?: string, last4?: string) => {
    const targetId = (resId ?? pinReservationId).trim();
    const targetPin = (pin ?? pinCode).trim();
    if (!targetId || !targetPin) {
      setError(t('staffPortal.pinMissing'));
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.verifyPinCheckIn(targetId, targetPin, last4 ?? phoneLast4, counterAmount);
      setCash('');
      setNotice(t('staffPortal.pinSuccess', { time: formatDateTimeVi(res.scannedAt) }));
      setPinCode('');
      await loadStaffData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('staffPortal.pinMismatch'));
    }
  };

  const handleNoShow = async (reservationId: string) => {
    setError(null);
    try {
      await mobileApiClient.markNoShow(reservationId);
      setNotice(t('staffPortal.noShowMarked'));
      await loadStaffData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('staffPortal.noShowFailed'));
    }
  };

  if (!tenantId) {
    return (
      <View style={styles.center}>
        <Ionicons name="storefront-outline" size={38} color={COLORS.muted} />
        <Text style={styles.emptyTitle}>{t('staffPortal.noVenueTitle')}</Text>
        <Text style={styles.muted}>{t('staffPortal.noVenueBody')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabContent}
      >
        <PillChip label={t('staffPortal.tabCheckin')} active={subTab === 'CHECKIN'} onPress={() => setSubTab('CHECKIN')} />
        <PillChip
          label={t('staffPortal.tabCourts', { count: courtStats.total })}
          active={subTab === 'COURTS'}
          onPress={() => setSubTab('COURTS')}
        />
        <PillChip
          label={t('staffPortal.tabOrders', { count: orders.length })}
          active={subTab === 'ORDERS'}
          onPress={() => setSubTab('ORDERS')}
        />
        <PillChip label={t('staffPortal.tabHistory', { count: history.length })} active={subTab === 'HISTORY'} onPress={() => setSubTab('HISTORY')} />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadStaffData()} />}
      >
        {/* Front-Desk Command Header */}
        <FadeSlideIn delay={0} distance={10}>
          <View style={styles.commandHero}>
            <View style={styles.heroTopRow}>
              <View style={styles.rolePill}>
                <PulseDot color={COLORS.mint} size={7} />
                <Text style={styles.rolePillText}>{t('staffPortal.heroRole')}</Text>
              </View>
              <Pressable onPress={onOpenChat} style={styles.chatHeaderBtn}>
                <Ionicons name="chatbubble-ellipses-outline" size={14} color={COLORS.forest} />
                <Text style={styles.chatHeaderBtnText}>{t('staffPortal.supportBtn')}</Text>
              </Pressable>
            </View>

            <View style={styles.bentoRow}>
              <View style={styles.bentoCell}>
                <Text style={styles.bentoLabel}>{t('staffPortal.bentoOnline')}</Text>
                <Text style={styles.bentoValueMint}>{formatVnd(ops?.revenue.today ?? 0)}</Text>
                <Text style={styles.bentoSub}>{t('staffPortal.bentoOnlineSub')}</Text>
              </View>
              <View style={styles.bentoCell}>
                <Text style={styles.bentoLabel}>{t('staffPortal.bentoCounter')}</Text>
                <Text style={styles.bentoValueCoral}>{formatVnd(ops?.counterRevenue?.today ?? 0)}</Text>
                <Text style={styles.bentoSub}>{t('staffPortal.bentoCounterSub')}</Text>
              </View>
            </View>

            <View style={styles.statusSummaryBar}>
              <View style={styles.summaryPill}>
                <Text style={styles.summaryPillText}>{t('staffPortal.pillAvailable', { count: courtStats.available })}</Text>
              </View>
              <View style={styles.summaryPill}>
                <Text style={styles.summaryPillText}>{t('staffPortal.pillWaiting', { count: courtStats.waiting })}</Text>
              </View>
              <View style={styles.summaryPill}>
                <Text style={styles.summaryPillText}>{t('staffPortal.pillActive', { count: courtStats.active })}</Text>
              </View>
            </View>
          </View>
        </FadeSlideIn>

        {notice ? (
          <View style={styles.noticeBox}>
            <Ionicons name="checkmark-circle" size={18} color={COLORS.forest} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {subTab === 'CHECKIN' ? (
          <>
            {/* Cash Receipt Guard Strip */}
            <FadeSlideIn delay={50} distance={10}>
              <View style={styles.cashGuardCard}>
                <View style={styles.rowBetween}>
                  <View style={styles.iconTitleRow}>
                    <View style={styles.coralIconBadge}>
                      <Ionicons name="cash-outline" size={16} color={COLORS.coral} />
                    </View>
                    <View>
                      <Text style={styles.cardTitle}>{t('staffPortal.cashTitle')}</Text>
                      <Text style={styles.muted}>{t('staffPortal.cashHint')}</Text>
                    </View>
                  </View>
                  {cash ? (
                    <Pressable onPress={() => setCash('')} style={styles.clearCashBtn}>
                      <Text style={styles.clearCashText}>{t('staffPortal.clearBtn')}</Text>
                    </Pressable>
                  ) : null}
                </View>
                <TextInput
                  value={cash}
                  onChangeText={(text) => setCash(text.replace(/[^0-9]/g, ''))}
                  placeholder={t('staffPortal.cashPlaceholder')}
                  keyboardType="number-pad"
                  style={styles.cashInput}
                />
              </View>
            </FadeSlideIn>

            {/* 4-Layer QR Check-in */}
            <FadeSlideIn delay={100} distance={10}>
              <View style={styles.card}>
                <View style={styles.iconTitleRow}>
                  <View style={styles.forestIconBadge}>
                    <Ionicons name="qr-code-outline" size={17} color={COLORS.forest} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{t('staffPortal.qrStepTitle')}</Text>
                    <Text style={styles.muted}>{t('staffPortal.qrStepSub')}</Text>
                  </View>
                </View>

                <TextInput
                  value={qrTokenInput}
                  onChangeText={setQrTokenInput}
                  placeholder={t('staffPortal.qrPlaceholder')}
                  autoCapitalize="none"
                  style={styles.input}
                />
                <TextInput
                  value={phoneLast4}
                  onChangeText={setPhoneLast4}
                  placeholder={t('staffPortal.last4Placeholder')}
                  keyboardType="numeric"
                  maxLength={4}
                  style={styles.input}
                />
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label={t('staffPortal.inspectBtn')}
                      onPress={() => void handleInspectQr()}
                      variant="outline"
                      compact
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label={t('staffPortal.scanBtn')}
                      onPress={() => void handleScanQr()}
                      variant="forest"
                      compact
                    />
                  </View>
                </View>

                {inspected ? (
                  <View
                    style={[
                      styles.inspectBox,
                      !inspected.valid && { backgroundColor: COLORS.dangerBg, borderColor: '#FCA5A5' },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text
                        style={[
                          styles.inspectVerdict,
                          !inspected.valid && { color: COLORS.danger },
                        ]}
                      >
                        {inspected.valid ? t('staffPortal.verdictValid') : t('staffPortal.verdictWarn')} · {inspected.verdictCode}
                      </Text>
                      <Text style={styles.unitBadge}>{t('staffPortal.courtUnitTag', { unit: inspected.unitNumber || '—' })}</Text>
                    </View>
                    <Text style={styles.verdictDetail}>{inspected.verdictMessage}</Text>
                    <Text style={styles.muted}>
                      {t('staffPortal.customerLine', {
                        name: inspected.customerName || '—',
                        phone: inspected.customerPhoneMasked || '—',
                      })}
                    </Text>

                    <View style={styles.moneyBreakdownGrid}>
                      <View style={styles.moneyCell}>
                        <Text style={styles.moneyCellLabel}>{t('staffPortal.lockedLabel')}</Text>
                        <Text style={styles.moneyCellVal}>{formatVnd(inspected.totalPrice ?? 0)}</Text>
                      </View>
                      <View style={styles.moneyCell}>
                        <Text style={styles.moneyCellLabel}>Online</Text>
                        <Text style={styles.moneyCellVal}>{formatVnd(inspected.paidAmount ?? 0)}</Text>
                      </View>
                      <View style={styles.moneyCell}>
                        <Text style={styles.moneyCellLabel}>{t('staffPortal.counterDueLabel')}</Text>
                        <Text style={[styles.moneyCellVal, { color: COLORS.coral }]}>
                          {formatVnd(inspected.remainingAtVenue ?? 0)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.checksGrid}>
                      {[
                        { label: t('staffPortal.checkSig'), ok: inspected.signatureValid },
                        { label: t('staffPortal.checkExp'), ok: inspected.notExpired },
                        { label: t('staffPortal.checkVenue'), ok: inspected.venueMatched },
                        { label: t('staffPortal.checkUnused'), ok: inspected.unusedAntiReplay },
                      ].map((item) => (
                        <View
                          key={item.label}
                          style={[
                            styles.checkChip,
                            item.ok ? styles.checkChipOk : styles.checkChipFail,
                          ]}
                        >
                          <Text
                            style={[
                              styles.checkChipText,
                              { color: item.ok ? COLORS.forest : COLORS.danger },
                            ]}
                          >
                            {item.ok ? '✓' : '✕'} {item.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            </FadeSlideIn>

            {/* 6-digit PIN Check-in */}
            <FadeSlideIn delay={140} distance={10}>
              <View style={styles.card}>
                <View style={styles.iconTitleRow}>
                  <View style={styles.coralIconBadge}>
                    <Ionicons name="keypad-outline" size={17} color={COLORS.coral} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{t('staffPortal.pinStepTitle')}</Text>
                    <Text style={styles.muted}>{t('staffPortal.pinStepSub')}</Text>
                  </View>
                </View>

                {confirmedOrders.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.quickPickRow}
                  >
                    {confirmedOrders.slice(0, 6).map((ord) => {
                      const active = pinReservationId === ord.reservationId;
                      return (
                        <Pressable
                          key={ord.reservationId}
                          onPress={() => {
                            setPinReservationId(ord.reservationId);
                            setCash(ord.remainingAtVenue > 0 ? String(ord.remainingAtVenue) : '');
                          }}
                          style={[styles.quickPickChip, active && styles.quickPickChipActive]}
                        >
                          <Text style={[styles.quickPickTitle, active && { color: COLORS.white }]}>
                            {ord.unitNumber} · {ord.customerName}
                          </Text>
                          <Text style={[styles.quickPickSub, active && { color: COLORS.mint }]}>
                            {ord.remainingAtVenue > 0
                              ? t('staffPortal.collectAmtTag', { amount: formatVnd(ord.remainingAtVenue) })
                              : t('staffPortal.paidOnlineTag')}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}

                <TextInput
                  value={pinReservationId}
                  onChangeText={setPinReservationId}
                  placeholder={t('staffPortal.pinResPlaceholder')}
                  autoCapitalize="none"
                  style={styles.input}
                />
                <TextInput
                  value={pinCode}
                  onChangeText={setPinCode}
                  placeholder="• • • • • •"
                  keyboardType="numeric"
                  maxLength={6}
                  style={styles.pinInput}
                />
                <PrimaryButton
                  label={t('staffPortal.verifyPinBtn')}
                  onPress={() => void handleVerifyPin()}
                  variant="coral"
                />
              </View>
            </FadeSlideIn>
          </>
        ) : null}

        {subTab === 'COURTS' ? (
          <FadeSlideIn delay={40} distance={10}>
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{t('staffPortal.courtsStatusTitle')}</Text>
                <Text style={styles.muted}>{t('staffPortal.courtsCount', { count: courtStats.total })}</Text>
              </View>
              <View style={styles.courtsGrid}>
                {(courtSnap?.courts ?? []).map((c) => {
                  const palette = getCourtTilePalette(c.status, t);
                  return (
                    <View
                      key={c.id}
                      style={[
                        styles.courtTile,
                        { backgroundColor: palette.bg, borderColor: palette.border },
                      ]}
                    >
                      <View style={styles.rowBetween}>
                        <Text style={styles.courtTileUnit}>{c.unitNumber}</Text>
                        {c.reservationId ? (
                          <View style={styles.resBadge}>
                            <Text style={styles.resTag}>#{c.reservationId.slice(0, 6)}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.courtTileGroup} numberOfLines={1}>
                        {c.groupName}
                      </Text>
                      <View style={[styles.courtBadge, { backgroundColor: palette.badgeBg }]}>
                        <Text style={[styles.courtBadgeText, { color: palette.badgeInk }]}>
                          {palette.label}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          </FadeSlideIn>
        ) : null}

        {subTab === 'ORDERS' ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipsRow}
            >
              <PillChip
                label={t('staffPortal.filterAll', { count: orders.length })}
                active={orderFilter === 'ALL'}
                onPress={() => setOrderFilter('ALL')}
              />
              <PillChip
                label={t('staffPortal.filterWaiting', { count: confirmedOrders.length })}
                active={orderFilter === 'CONFIRMED'}
                onPress={() => setOrderFilter('CONFIRMED')}
              />
              <PillChip
                label={t('staffPortal.filterCheckedIn')}
                active={orderFilter === 'CHECKED_IN'}
                onPress={() => setOrderFilter('CHECKED_IN')}
              />
            </ScrollView>

            {filteredOrders.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="calendar-clear-outline" size={28} color={COLORS.muted} />
                <Text style={styles.muted}>{t('staffPortal.emptyOrders')}</Text>
              </View>
            ) : (
              filteredOrders.map((ord, idx) => {
                const st = getOrderStatusStyle(ord.status, t);
                return (
                  <FadeSlideIn key={ord.reservationId} delay={Math.min(idx * 35, 200)} distance={8}>
                    <View style={[styles.orderCard, { borderLeftColor: st.stripe }]}>
                      <View style={styles.rowBetween}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={styles.cardTitle}>
                            {ord.unitNumber} · {ord.customerName}
                          </Text>
                          <Text style={styles.muted}>
                            {ord.groupName} • {ord.slotLabel}
                          </Text>
                        </View>
                        <View style={[styles.orderStatusPill, { backgroundColor: st.bg }]}>
                          <Text style={[styles.orderStatusText, { color: st.ink }]}>{st.label}</Text>
                        </View>
                      </View>

                      <View style={styles.orderMetaStrip}>
                        <Text style={styles.orderMetaText}>📞 {ord.customerPhone}</Text>
                        <Text
                          style={[
                            styles.orderDueText,
                            { color: ord.remainingAtVenue > 0 ? COLORS.coral : COLORS.forest },
                          ]}
                        >
                          {ord.remainingAtVenue > 0
                            ? t('staffPortal.counterCollectLabel', { amount: formatVnd(ord.remainingAtVenue) })
                            : t('staffPortal.fullyPaidOnline')}
                        </Text>
                      </View>

                      {ord.status === 'CONFIRMED' ? (
                        <View style={styles.row2}>
                          <View style={{ flex: 1 }}>
                            <PrimaryButton
                              label={
                                ord.remainingAtVenue > 0
                                  ? t('staffPortal.fillPinCollect', { amount: formatVnd(ord.remainingAtVenue) })
                                  : t('staffPortal.fillPinBtn')
                              }
                              onPress={() => {
                                setPinReservationId(ord.reservationId);
                                setCash(ord.remainingAtVenue > 0 ? String(ord.remainingAtVenue) : '');
                                setSubTab('CHECKIN');
                              }}
                              variant="forest"
                              compact
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <PrimaryButton
                              label={t('staffPortal.noShowBtn')}
                              onPress={() => void handleNoShow(ord.reservationId)}
                              variant="danger"
                              compact
                            />
                          </View>
                        </View>
                      ) : null}
                    </View>
                  </FadeSlideIn>
                );
              })
            )}
          </>
        ) : null}

        {subTab === 'HISTORY' ? (
          history.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="time-outline" size={28} color={COLORS.muted} />
              <Text style={styles.muted}>{t('staffPortal.emptyHistory')}</Text>
            </View>
          ) : (
            history.map((h, idx) => (
              <FadeSlideIn key={h.checkInId} delay={Math.min(idx * 30, 180)} distance={8}>
                <View style={styles.historyCard}>
                  <View style={styles.historyIconBox}>
                    <Ionicons
                      name={h.method.toUpperCase().includes('PIN') ? 'keypad' : 'qr-code'}
                      size={18}
                      color={COLORS.forest}
                    />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.cardTitle}>
                      {h.unitNumber} · {h.customerName}
                    </Text>
                    <Text style={styles.muted}>
                      {t('staffPortal.historyMeta', { method: h.method, staff: h.scannedByName })}
                    </Text>
                    <Text style={styles.historyTime}>{formatDateTimeVi(h.scannedAt)}</Text>
                  </View>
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  tabBar: {
    flexGrow: 0,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabContent: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, gap: SPACING.sm },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  commandHero: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.lg,
    gap: SPACING.md,
    ...SHADOWS.card,
  },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  rolePillText: { fontSize: 10.5, fontWeight: '800', color: COLORS.mint, letterSpacing: 0.6 },
  chatHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  chatHeaderBtnText: { fontSize: 11.5, fontWeight: '800', color: COLORS.forest },
  bentoRow: { flexDirection: 'row', gap: SPACING.sm },
  bentoCell: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: RADII.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    gap: 3,
  },
  bentoLabel: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.72)' },
  bentoValueMint: { fontSize: 17, fontWeight: '900', color: COLORS.mint },
  bentoValueCoral: { fontSize: 17, fontWeight: '900', color: '#FDBA74' },
  bentoSub: { fontSize: 10, color: 'rgba(255,255,255,0.58)' },
  statusSummaryBar: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  summaryPill: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  summaryPillText: { fontSize: 11, fontWeight: '700', color: COLORS.white },
  cashGuardCard: {
    backgroundColor: '#FFF7ED',
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: '#FED7AA',
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.soft,
  },
  clearCashBtn: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: '#FDBA74',
  },
  clearCashText: { fontSize: 11, fontWeight: '800', color: COLORS.coral },
  cashInput: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: '#FDBA74',
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  iconTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  forestIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: COLORS.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coralIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: '#FFEDD5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  muted: { fontSize: 12, color: COLORS.muted },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.ink,
  },
  pinInput: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1.5,
    borderColor: '#FED7AA',
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 6,
    textAlign: 'center',
    color: COLORS.ink,
  },
  quickPickRow: { gap: 8, paddingVertical: 2 },
  quickPickChip: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 11,
    paddingVertical: 7,
    gap: 2,
  },
  quickPickChipActive: { backgroundColor: COLORS.forest, borderColor: COLORS.forest },
  quickPickTitle: { fontSize: 11.5, fontWeight: '800', color: COLORS.ink },
  quickPickSub: { fontSize: 10.5, fontWeight: '700', color: COLORS.coral },
  row2: { flexDirection: 'row', gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inspectBox: {
    backgroundColor: '#F0F9FF',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    padding: SPACING.md,
    gap: 8,
  },
  inspectVerdict: { fontSize: 12.5, fontWeight: '900', color: COLORS.sky },
  verdictDetail: { fontSize: 12.5, fontWeight: '700', color: COLORS.ink },
  unitBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.forest,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  moneyBreakdownGrid: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: 8,
    gap: 8,
  },
  moneyCell: { flex: 1, gap: 2 },
  moneyCellLabel: { fontSize: 10.5, color: COLORS.muted, fontWeight: '600' },
  moneyCellVal: { fontSize: 12.5, fontWeight: '800', color: COLORS.ink },
  checksGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  checkChip: { borderRadius: RADII.pill, paddingHorizontal: 9, paddingVertical: 4 },
  checkChipOk: { backgroundColor: COLORS.mint },
  checkChipFail: { backgroundColor: '#FEE2E2' },
  checkChipText: { fontSize: 11, fontWeight: '800' },
  courtsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  courtTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 6,
  },
  courtTileUnit: { fontSize: 15, fontWeight: '900', color: COLORS.ink },
  courtTileGroup: { fontSize: 11.5, color: COLORS.muted, fontWeight: '600' },
  resBadge: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  resTag: { fontSize: 10.5, fontWeight: '800', color: COLORS.coral },
  courtBadge: { alignSelf: 'flex-start', borderRadius: RADII.pill, paddingHorizontal: 8, paddingVertical: 3 },
  courtBadgeText: { fontSize: 10.5, fontWeight: '800' },
  filterChipsRow: { gap: SPACING.xs, paddingBottom: 2 },
  orderCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderLeftWidth: 4,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...SHADOWS.soft,
  },
  orderStatusPill: { borderRadius: RADII.pill, paddingHorizontal: 9, paddingVertical: 3 },
  orderStatusText: { fontSize: 11, fontWeight: '800' },
  orderMetaStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  orderMetaText: { fontSize: 11.5, fontWeight: '600', color: COLORS.ink },
  orderDueText: { fontSize: 12, fontWeight: '800' },
  historyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    ...SHADOWS.soft,
  },
  historyIconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: COLORS.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyTime: { fontSize: 11, fontWeight: '700', color: COLORS.sky },
  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: 8,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  noticeText: { flex: 1, fontSize: 12.5, color: COLORS.forest, fontWeight: '700' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  errorText: { flex: 1, fontSize: 12.5, color: COLORS.danger, fontWeight: '700' },
});
