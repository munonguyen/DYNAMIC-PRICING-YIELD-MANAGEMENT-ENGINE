import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type {
  AuthSession,
  CheckInHistoryItem,
  LessorBookingOrder,
  QrInspectResult,
  VenueCourtSnapshot,
  VenueOperationsSnapshot,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { MetricCard } from '@/components/common/MetricCard';

interface StaffPortalScreenProps {
  session: AuthSession;
  tenantId: string | null;
  onOpenChat: () => void;
}

type StaffSubTab = 'CHECKIN' | 'COURTS' | 'ORDERS' | 'HISTORY';

export const StaffPortalScreen: React.FC<StaffPortalScreenProps> = ({
  tenantId,
  onOpenChat,
}) => {
  const [subTab, setSubTab] = useState<StaffSubTab>('CHECKIN');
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
      setError(err instanceof Error ? err.message : 'Chưa tải được dữ liệu quầy sân.');
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadStaffData();
  }, [loadStaffData]);

  const handleInspectQr = async () => {
    if (!qrTokenInput.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.inspectQrTicket(qrTokenInput);
      setInspected(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không kiểm tra được mã QR.');
    }
  };

  const handleScanQr = async () => {
    if (!qrTokenInput.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.scanQrCheckIn(qrTokenInput, phoneLast4, counterAmount);
      setCash('');
      setNotice(`✓ Đã nhận sân thành công (${res.method}) lúc ${formatDateTimeVi(res.scannedAt)}`);
      setQrTokenInput('');
      setPhoneLast4('');
      setInspected(null);
      await loadStaffData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Soát QR nhận sân thất bại.');
    }
  };

  const handleVerifyPin = async (resId?: string, pin?: string, last4?: string) => {
    const targetId = (resId ?? pinReservationId).trim();
    const targetPin = (pin ?? pinCode).trim();
    if (!targetId || !targetPin) {
      setError('Vui lòng chọn hoặc nhập mã đơn và mã PIN 6 số.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await mobileApiClient.verifyPinCheckIn(targetId, targetPin, last4 ?? phoneLast4, counterAmount);
      setCash('');
      setNotice(`✓ Xác thực PIN thành công lúc ${formatDateTimeVi(res.scannedAt)}`);
      setPinCode('');
      await loadStaffData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mã PIN không khớp.');
    }
  };

  const handleNoShow = async (reservationId: string) => {
    setError(null);
    try {
      await mobileApiClient.markNoShow(reservationId);
      setNotice('Đã ghi nhận khách bỏ lịch (NO_SHOW).');
      await loadStaffData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa cập nhật được NO_SHOW.');
    }
  };

  if (!tenantId) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Tài khoản nhân viên chưa được gán vào cơ sở sân nào.</Text>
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
        <PillChip label="Soát QR / PIN" active={subTab === 'CHECKIN'} onPress={() => setSubTab('CHECKIN')} />
        <PillChip
          label={`Mặt bằng (${courtSnap?.courts.length ?? 0})`}
          active={subTab === 'COURTS'}
          onPress={() => setSubTab('COURTS')}
        />
        <PillChip
          label={`Đơn hôm nay (${orders.length})`}
          active={subTab === 'ORDERS'}
          onPress={() => setSubTab('ORDERS')}
        />
        <PillChip label="Lịch sử nhận sân" active={subTab === 'HISTORY'} onPress={() => setSubTab('HISTORY')} />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadStaffData()} />}
      >
        <View style={styles.metricsRow}>
          <MetricCard
            label="Thu hôm nay"
            value={formatVnd(ops?.revenue.today ?? 0)}
            accentColor={COLORS.forest}
          />
          <MetricCard
            label="Đơn tại quầy"
            value={String(orders.length)}
            accentColor={COLORS.sky}
          />
        </View>

        <PrimaryButton label="💬 Mở hộp thư hỗ trợ khách" onPress={onOpenChat} variant="outline" compact />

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

        {subTab === 'CHECKIN' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Tiền thực thu tại quầy (đ)</Text>
              <TextInput value={cash} onChangeText={text => setCash(text.replace(/[^0-9]/g, ''))}
                placeholder="Để trống nếu khách đã trả đủ online" keyboardType="number-pad" style={styles.input} />
              <Text style={styles.cardTitle}>1. Soát vé QR 4 lớp chống giả mạo</Text>
              <TextInput
                value={qrTokenInput}
                onChangeText={setQrTokenInput}
                placeholder="Dán chuỗi JWT / mã vé QR của khách..."
                autoCapitalize="none"
                style={styles.input}
              />
              <TextInput
                value={phoneLast4}
                onChangeText={setPhoneLast4}
                placeholder="4 số cuối SĐT khách (nếu kiểm tra chéo)"
                keyboardType="numeric"
                maxLength={4}
                style={styles.input}
              />
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton label="Kiểm tra 4 lớp" onPress={() => void handleInspectQr()} variant="outline" compact />
                </View>
                <View style={{ flex: 1 }}>
                  <PrimaryButton label="Xác nhận nhận sân" onPress={() => void handleScanQr()} variant="forest" compact />
                </View>
              </View>

              {inspected ? (
                <View style={styles.inspectBox}>
                  <Text style={styles.inspectVerdict}>
                    {inspected.verdictCode} — {inspected.verdictMessage}
                  </Text>
                  <Text style={styles.muted}>
                    Khách: {inspected.customerName || '—'} ({inspected.customerPhoneMasked || '—'}) • Sân {inspected.unitNumber || '—'}
                  </Text>
                  <Text style={styles.muted}>
                    Thu tại sân: {formatVnd(inspected.remainingAtVenue ?? 0)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>2. Check-in bằng mã PIN 6 số</Text>
              <TextInput
                value={pinReservationId}
                onChangeText={setPinReservationId}
                placeholder="Reservation ID (hoặc chạm chọn từ danh sách Đơn)"
                autoCapitalize="none"
                style={styles.input}
              />
              <TextInput
                value={pinCode}
                onChangeText={setPinCode}
                placeholder="Nhập mã PIN 6 số..."
                keyboardType="numeric"
                maxLength={6}
                style={styles.input}
              />
              <PrimaryButton
                label="Xác thực PIN nhận sân"
                onPress={() => void handleVerifyPin()}
                variant="coral"
              />
            </View>
          </>
        ) : null}

        {subTab === 'COURTS' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Trạng thái từng sân vật lý hiện tại</Text>
            {(courtSnap?.courts ?? []).map((c) => (
              <View key={c.id} style={styles.courtRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.courtName}>
                    {c.unitNumber} • {c.groupName}
                  </Text>
                  <Text style={styles.muted}>Trạng thái: {c.status}</Text>
                </View>
                {c.reservationId ? (
                  <Text style={styles.resTag}>#{c.reservationId.slice(0, 6)}</Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {subTab === 'ORDERS' ? (
          orders.map((ord) => (
            <View key={ord.reservationId} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>
                  {ord.unitNumber} • {ord.customerName}
                </Text>
                <Text style={styles.statusTag}>{ord.status}</Text>
              </View>
              <Text style={styles.muted}>
                {ord.groupName} • {ord.slotLabel}
              </Text>
              <Text style={styles.muted}>
                SĐT: {ord.customerPhone} • Thu tại quầy: {formatVnd(ord.remainingAtVenue)}
              </Text>

              {ord.status === 'CONFIRMED' ? (
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label="Điền PIN"
                      onPress={() => {
                        setPinReservationId(ord.reservationId);
                        setSubTab('CHECKIN');
                      }}
                      variant="forest"
                      compact
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label="Bỏ lịch (No-Show)"
                      onPress={() => void handleNoShow(ord.reservationId)}
                      variant="danger"
                      compact
                    />
                  </View>
                </View>
              ) : null}
            </View>
          ))
        ) : null}

        {subTab === 'HISTORY' ? (
          history.map((h) => (
            <View key={h.checkInId} style={styles.card}>
              <Text style={styles.cardTitle}>
                {h.unitNumber} • {h.customerName}
              </Text>
              <Text style={styles.muted}>
                Phương thức: {h.method} • Nhân viên: {h.scannedByName}
              </Text>
              <Text style={styles.muted}>Thời gian: {formatDateTimeVi(h.scannedAt)}</Text>
            </View>
          ))
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  tabBar: {
    flexGrow: 0,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabContent: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, gap: SPACING.sm },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 36 },
  metricsRow: { flexDirection: 'row', gap: SPACING.sm },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  muted: { fontSize: 12, color: COLORS.muted },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.ink,
  },
  row2: { flexDirection: 'row', gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inspectBox: {
    backgroundColor: COLORS.skySoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
  },
  inspectVerdict: { fontSize: 12.5, fontWeight: '800', color: COLORS.sky },
  courtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  courtName: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  resTag: { fontSize: 11.5, fontWeight: '700', color: COLORS.coral },
  statusTag: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.forest,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  noticeBox: { backgroundColor: COLORS.successBg, borderRadius: RADII.md, padding: SPACING.md },
  noticeText: { fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: RADII.md, padding: SPACING.md },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});

