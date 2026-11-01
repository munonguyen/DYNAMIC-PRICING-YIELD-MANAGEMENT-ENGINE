import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {
  AuthSession,
  BookingPaymentStatus,
  CustomerScheduleBooking,
  MyTicketRecord,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatSlotWindow, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { QrMatrixView } from '@/components/common/QrMatrixView';

interface ScheduleTicketsScreenProps {
  session: AuthSession | null;
  onOpenLogin: () => void;
  onBrowseCourts: () => void;
}

function currentMondayIso(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diff);
  return mon.toISOString().slice(0, 10);
}

const STATUS_BADGE: Record<string, { label: string; bg: string; text: string }> = {
  CONFIRMED: { label: 'Đã xác nhận', bg: COLORS.successBg, text: COLORS.success },
  HELD: { label: 'Đang giữ chỗ', bg: COLORS.amberBg, text: COLORS.amberText },
  COMPLETED: { label: 'Đã nhận sân', bg: COLORS.mint, text: COLORS.mintInk },
  CANCELLED: { label: 'Đã hủy', bg: COLORS.borderLight, text: COLORS.muted },
  NO_SHOW: { label: 'Bỏ lịch', bg: COLORS.dangerBg, text: COLORS.danger },
  EXPIRED: { label: 'Hết hạn giữ', bg: COLORS.borderLight, text: COLORS.muted },
};

export const ScheduleTicketsScreen: React.FC<ScheduleTicketsScreenProps> = ({
  session,
  onOpenLogin,
  onBrowseCourts,
}) => {
  const [subTab, setSubTab] = useState<'TICKETS' | 'SCHEDULE'>('TICKETS');
  const [tickets, setTickets] = useState<MyTicketRecord[]>([]);
  const [schedule, setSchedule] = useState<CustomerScheduleBooking[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedQrId, setExpandedQrId] = useState<string | null>(null);
  const [balanceQr, setBalanceQr] = useState<Record<string, BookingPaymentStatus>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const [tks, sched] = await Promise.all([
        mobileApiClient.getMyTickets(0, 30),
        mobileApiClient.getMySchedule(currentMondayIso()),
      ]);
      setTickets(tks);
      setSchedule(sched.bookings || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tải được vé và lịch đặt sân.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCancel = async (reservationId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.cancelBooking(reservationId);
      setNotice(
        `Đã hủy đơn ${reservationId.slice(0, 8)} • Hoàn lại ${formatVnd(res.refundAmount)} (${res.appliedRefundPercent}%).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không hủy được đơn đặt sân.');
    }
  };

  const handleResendEmail = async (ticket: MyTicketRecord) => {
    const email = ticket.contactEmail || session?.email;
    if (!email) {
      setError('Tài khoản chưa có email nhận vé.');
      return;
    }
    try {
      const res = await mobileApiClient.resendQrEmail(ticket.reservationId, email);
      setNotice(res.detailMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gửi lại vé email thất bại.');
    }
  };

  const handleCreateBalanceQr = async (reservationId: string) => {
    try {
      const status = await mobileApiClient.createVietQrBalance(reservationId);
      setBalanceQr((prev) => ({ ...prev, [reservationId]: status }));
      setNotice('Đã tạo QR thanh toán số dư còn lại.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được QR thanh toán số dư.');
    }
  };

  if (!session) {
    return (
      <View style={styles.guestWrap}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Lịch &amp; Vé QR của tôi</Text>
          <Text style={styles.muted}>
            Đăng nhập để xem toàn bộ vé QR/PIN nhận sân, lịch đặt hàng tuần và quản lý hoàn hủy.
          </Text>
          <PrimaryButton label="Đăng nhập ngay" onPress={onOpenLogin} variant="forest" />
          <PrimaryButton label="Khám phá sân trống" onPress={onBrowseCourts} variant="outline" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.tabBar}>
        <PillChip
          label={`Vé & Đơn (${tickets.length})`}
          active={subTab === 'TICKETS'}
          onPress={() => setSubTab('TICKETS')}
        />
        <PillChip
          label={`Lịch tuần (${schedule.length})`}
          active={subTab === 'SCHEDULE'}
          onPress={() => setSubTab('SCHEDULE')}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadData()} />}
      >
        {notice ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {subTab === 'TICKETS' ? (
          tickets.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.muted}>Bạn chưa có đơn đặt sân nào.</Text>
              <PrimaryButton label="Đặt sân ngay" onPress={onBrowseCourts} variant="coral" />
            </View>
          ) : (
            tickets.map((t) => {
              const badge = STATUS_BADGE[t.status] || STATUS_BADGE.HELD;
              const expanded = expandedQrId === t.reservationId;
              const bal = balanceQr[t.reservationId];
              return (
                <View key={t.reservationId} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.badgeText, { color: badge.text }]}>{badge.label}</Text>
                    </View>
                    <Text style={styles.unitTag}>Sân {t.unitNumber}</Text>
                  </View>

                  <Text style={styles.cardTitle}>{t.groupName}</Text>
                  <Text style={styles.muted}>
                    {t.venueName} • {formatSlotWindow(t.slotStart, t.slotEnd)}
                  </Text>

                  <View style={styles.moneyGrid}>
                    <Text style={styles.moneyItem}>Tổng giá: {formatVnd(t.lockedPrice)}</Text>
                    <Text style={styles.moneyItem}>Đã trả: {formatVnd(t.paidOnlineAmount)}</Text>
                    <Text style={styles.moneyItem}>Tại sân: {formatVnd(t.remainingAtVenue)}</Text>
                  </View>

                  {t.checkinPinCode ? (
                    <View style={styles.pinBanner}>
                      <Text style={styles.pinLabel}>PIN NHẬN SÂN:</Text>
                      <Text style={styles.pinCode}>{t.checkinPinCode}</Text>
                    </View>
                  ) : null}

                  {t.qrToken && t.status === 'CONFIRMED' ? (
                    <Pressable
                      onPress={() =>
                        setExpandedQrId(expanded ? null : t.reservationId)
                      }
                      style={styles.qrToggle}
                    >
                      <Text style={styles.qrToggleText}>
                        {expanded ? '▲ Ẩn mã QR nhận sân' : '▼ Hiện mã QR nhận sân'}
                      </Text>
                    </Pressable>
                  ) : null}

                  {expanded && t.qrToken ? (
                    <QrMatrixView
                      value={t.qrToken}
                      size={188}
                      caption={`Mã đơn: ${t.reservationId.slice(0, 8)}`}
                    />
                  ) : null}

                  {bal?.balancePayment?.qr?.payload ? (
                    <QrMatrixView
                      value={bal.balancePayment.qr.payload}
                      size={172}
                      caption={`VietQR trả nốt ${formatVnd(bal.balancePayment.amount)}`}
                    />
                  ) : null}

                  <View style={styles.actionsRow}>
                    {t.status === 'CONFIRMED' ? (
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label="Gửi Email vé"
                          onPress={() => void handleResendEmail(t)}
                          variant="outline"
                          compact
                        />
                      </View>
                    ) : null}

                    {t.status === 'CONFIRMED' && t.remainingAtVenue > 0 ? (
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label="Trả nốt QR"
                          onPress={() => void handleCreateBalanceQr(t.reservationId)}
                          variant="forest"
                          compact
                        />
                      </View>
                    ) : null}

                    {(t.status === 'HELD' || t.status === 'CONFIRMED') ? (
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label="Hủy đơn"
                          onPress={() => void handleCancel(t.reservationId)}
                          variant="danger"
                          compact
                        />
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })
          )
        ) : schedule.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>Tuần này bạn chưa có ca đặt sân nào.</Text>
          </View>
        ) : (
          schedule.map((item) => {
            const badge = STATUS_BADGE[item.status] || STATUS_BADGE.HELD;
            return (
              <View key={item.reservationId} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{item.groupName}</Text>
                  <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.badgeText, { color: badge.text }]}>{badge.label}</Text>
                  </View>
                </View>
                <Text style={styles.muted}>
                  {item.venueName} • Sân {item.unitNumber}
                </Text>
                <Text style={styles.slotWindow}>{formatSlotWindow(item.slotStart, item.slotEnd)}</Text>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  guestWrap: { flex: 1, backgroundColor: COLORS.canvas, padding: SPACING.lg, justifyContent: 'center' },
  tabBar: {
    flexDirection: 'row',
    gap: SPACING.sm,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 36 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.pill },
  badgeText: { fontSize: 11, fontWeight: '800' },
  unitTag: { fontSize: 12, fontWeight: '700', color: COLORS.forest },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  muted: { fontSize: 12.5, color: COLORS.muted, lineHeight: 18 },
  slotWindow: { fontSize: 13, fontWeight: '700', color: COLORS.forest },
  moneyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  moneyItem: { fontSize: 12, fontWeight: '600', color: COLORS.ink },
  pinBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
  },
  pinLabel: { fontSize: 11, fontWeight: '700', color: COLORS.forest },
  pinCode: { fontSize: 18, fontWeight: '800', color: COLORS.forestDark, letterSpacing: 4 },
  qrToggle: {
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.skySoft,
    borderRadius: RADII.md,
  },
  qrToggleText: { fontSize: 12.5, fontWeight: '700', color: COLORS.sky },
  actionsRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: 4 },
  noticeBox: { backgroundColor: COLORS.successBg, borderRadius: RADII.md, padding: SPACING.md },
  noticeText: { fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: RADII.md, padding: SPACING.md },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});

