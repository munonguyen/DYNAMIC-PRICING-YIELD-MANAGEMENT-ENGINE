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
  AnalyticsDashboardData,
  AuthSession,
  LessorBookingOrder,
  PartnerEscrowWallet,
  PhysicalCourtUnit,
  PublishedListing,
  SportTypeItem,
} from '@/types/domain';
import { mobileApiClient } from '@/services/apiClient';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { MetricCard } from '@/components/common/MetricCard';
import { CourtModelEditorModal } from '@/screens/CourtModelEditorModal';

interface LessorPortalScreenProps {
  session: AuthSession;
  tenantId: string | null;
  sports: SportTypeItem[];
  onOpenPricingStudio: () => void;
  onOpenChat: () => void;
  onCatalogueChanged: () => Promise<void> | void;
}

type LessorSubTab = 'OVERVIEW' | 'GROUPS' | 'ORDERS' | 'WALLET';

export const LessorPortalScreen: React.FC<LessorPortalScreenProps> = ({
  tenantId,
  sports,
  onOpenPricingStudio,
  onOpenChat,
  onCatalogueChanged,
}) => {
  const [subTab, setSubTab] = useState<LessorSubTab>('OVERVIEW');
  const [analytics, setAnalytics] = useState<AnalyticsDashboardData | null>(null);
  const [groups, setGroups] = useState<PublishedListing[]>([]);
  const [orders, setOrders] = useState<LessorBookingOrder[]>([]);
  const [wallet, setWallet] = useState<PartnerEscrowWallet | null>(null);
  const [unitsByGroup, setUnitsByGroup] = useState<Record<string, PhysicalCourtUnit[]>>({});
  const [loading, setLoading] = useState(false);

  const [newGroupCode, setNewGroupCode] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupSport, setNewGroupSport] = useState(sports[0]?.code || 'PICKLEBALL');
  const [newGroupUnits, setNewGroupUnits] = useState('4');
  const [newGroupPrice, setNewGroupPrice] = useState('200000');

  const [slotGroupId, setSlotGroupId] = useState('');
  const [slotHoursFromNow, setSlotHoursFromNow] = useState('2');
  const [editingModelListing, setEditingModelListing] = useState<PublishedListing | null>(null);

  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPortal = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const [ana, managed, ordList, esc] = await Promise.all([
        mobileApiClient.fetchLessorAnalytics(14, tenantId),
        mobileApiClient.getManagedListings(tenantId),
        mobileApiClient.getVenueOrders(tenantId),
        mobileApiClient.getTenantEscrowWallet(tenantId),
      ]);
      setAnalytics(ana);
      setGroups(managed);
      setOrders(ordList);
      setWallet(esc);
      if (managed.length > 0 && !slotGroupId) {
        setSlotGroupId(managed[0].groupId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tải được dữ liệu chủ sân.');
    } finally {
      setLoading(false);
    }
  }, [tenantId, slotGroupId]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const handleTogglePublish = async (g: PublishedListing) => {
    setError(null);
    try {
      await mobileApiClient.publishGroup(g.groupId, g.published === false);
      setNotice(`Đã ${g.published === false ? 'công bố' : 'ẩn'} cụm sân ${g.groupName}.`);
      await loadPortal();
      await onCatalogueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa đổi được trạng thái công bố.');
    }
  };

  const handleLoadUnits = async (groupId: string) => {
    try {
      const list = await mobileApiClient.getGroupUnits(groupId);
      setUnitsByGroup((prev) => ({ ...prev, [groupId]: list }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách sân vật lý.');
    }
  };

  const handleToggleUnitStatus = async (unit: PhysicalCourtUnit) => {
    const nextStatus = unit.status === 'ACTIVE' ? 'MAINTENANCE' : 'ACTIVE';
    try {
      await mobileApiClient.updateGroupUnit(unit.id, { status: nextStatus });
      await handleLoadUnits(unit.groupId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đổi được trạng thái sân.');
    }
  };

  const handleCreateGroup = async () => {
    if (!tenantId || !newGroupCode.trim() || !newGroupName.trim()) {
      setError('Vui lòng nhập mã và tên cụm sân.');
      return;
    }
    setError(null);
    const base = Math.max(50000, Number(newGroupPrice) || 200000);
    try {
      await mobileApiClient.createManagedGroup({
        tenantId,
        code: newGroupCode.trim().toUpperCase(),
        name: newGroupName.trim(),
        sportCode: newGroupSport,
        totalUnits: Math.max(1, Number(newGroupUnits) || 4),
        basePrice: base,
        minPrice: Math.round(base * 0.7),
        maxPrice: Math.round(base * 1.6),
        depositPercent: 35,
        slotMinutes: 60,
        checkinMode: 'QR_STAFF',
      });
      setNewGroupCode('');
      setNewGroupName('');
      setNotice('Đã tạo cụm sân nháp mới. Hãy tạo ca sân trước khi công bố.');
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được cụm sân.');
    }
  };

  const handleCreateQuickSlot = async () => {
    const target = groups.find((g) => g.groupId === slotGroupId) ?? groups[0];
    if (!target) return;
    const hrs = Math.max(1, Number(slotHoursFromNow) || 2);
    const start = new Date();
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() + hrs);
    const end = new Date(start.getTime() + (target.slotMinutes || 60) * 60000);
    try {
      await mobileApiClient.createBusinessSlot(target.groupId, start.toISOString(), end.toISOString());
      setNotice(`Đã mở ca mới cho ${target.groupName}.`);
      await loadPortal();
      await onCatalogueChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được ca sân.');
    }
  };

  const handleManualCheckIn = async (reservationId: string, counterAmount: number) => {
    try {
      await mobileApiClient.manualCheckIn(reservationId, counterAmount);
      setNotice('Đã xác nhận nhận sân thủ công.');
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in thủ công thất bại.');
    }
  };

  const handleSubmitPayout = async () => {
    if (!tenantId) return;
    const amt = Number(payoutAmount);
    if (!amt || amt < 1000) {
      setError('Số tiền yêu cầu giải ngân tối thiểu 1.000₫.');
      return;
    }
    setError(null);
    try {
      const res = await mobileApiClient.submitTenantPayoutRequest(tenantId, {
        amount: amt,
        note: payoutNote.trim() || undefined,
      });
      setPayoutAmount('');
      setPayoutNote('');
      setNotice(`Đã gửi yêu cầu giải ngân ${res.requestCode} tới Kế toán Sàn.`);
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gửi được yêu cầu rút tiền.');
    }
  };

  if (!tenantId) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Tài khoản chủ sân chưa gắn với cơ sở (Tenant) nào.</Text>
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
        <PillChip label="Tổng quan" active={subTab === 'OVERVIEW'} onPress={() => setSubTab('OVERVIEW')} />
        <PillChip
          label={`Cụm sân (${groups.length})`}
          active={subTab === 'GROUPS'}
          onPress={() => setSubTab('GROUPS')}
        />
        <PillChip
          label={`Đơn sân (${orders.length})`}
          active={subTab === 'ORDERS'}
          onPress={() => setSubTab('ORDERS')}
        />
        <PillChip label="Ví ký quỹ" active={subTab === 'WALLET'} onPress={() => setSubTab('WALLET')} />
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadPortal()} />}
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

        {subTab === 'OVERVIEW' ? (
          <>
            <View style={styles.metricsRow}>
              <MetricCard
                label="Doanh thu 14 ngày"
                value={formatVnd(analytics?.grossRevenue ?? 0)}
                accentColor={COLORS.forest}
              />
              <MetricCard
                label="Khả dụng rút"
                value={formatVnd(wallet?.withdrawableBalance ?? 0)}
                accentColor={COLORS.sky}
              />
            </View>
            <View style={styles.metricsRow}>
              <MetricCard
                label="Tổng lượt đặt"
                value={String(analytics?.totalBookings ?? 0)}
                accentColor={COLORS.coral}
              />
              <MetricCard
                label="Lấp đầy TB"
                value={`${analytics?.avgOccupancyPct ?? 0}%`}
                accentColor={COLORS.forest}
              />
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <PrimaryButton label="Định giá & Mô phỏng" onPress={onOpenPricingStudio} variant="forest" compact />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton label="💬 Chat với khách" onPress={onOpenChat} variant="outline" compact />
              </View>
            </View>
          </>
        ) : null}

        {subTab === 'GROUPS' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Mở ca kinh doanh nhanh</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {groups.map((g) => (
                  <PillChip
                    key={g.groupId}
                    label={g.groupName}
                    active={slotGroupId === g.groupId}
                    onPress={() => setSlotGroupId(g.groupId)}
                  />
                ))}
              </ScrollView>
              <TextInput
                value={slotHoursFromNow}
                onChangeText={setSlotHoursFromNow}
                placeholder="Số giờ tính từ hiện tại (VD: 2)"
                keyboardType="numeric"
                style={styles.input}
              />
              <PrimaryButton label="+ Tạo ca mới" onPress={() => void handleCreateQuickSlot()} variant="forest" compact />
            </View>

            {groups.map((g) => (
              <View key={g.groupId} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{g.groupName}</Text>
                  <Text style={styles.badge}>{g.published === false ? 'NHÁP' : 'CÔNG BỐ'}</Text>
                </View>
                <Text style={styles.muted}>
                  {g.sportName} • Giá gốc {formatVnd(g.basePrice)} • Cọc {g.depositPercent}%
                </Text>
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label={g.published === false ? 'Công bố' : 'Ẩn khỏi sàn'}
                      onPress={() => void handleTogglePublish(g)}
                      variant={g.published === false ? 'forest' : 'outline'}
                      compact
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label="Sân vật lý"
                      onPress={() => void handleLoadUnits(g.groupId)}
                      variant="ink"
                      compact
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label="Model Sân"
                      onPress={() => setEditingModelListing(g)}
                      variant="coral"
                      compact
                    />
                  </View>
                </View>

                {unitsByGroup[g.groupId] ? (
                  <View style={styles.unitsWrap}>
                    {unitsByGroup[g.groupId].map((u) => (
                      <PillChip
                        key={u.id}
                        label={`${u.unitNumber} (${u.status === 'ACTIVE' ? 'Hoạt động' : u.status})`}
                        active={u.status === 'ACTIVE'}
                        onPress={() => void handleToggleUnitStatus(u)}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            ))}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Tạo cụm sân mới</Text>
              <TextInput
                value={newGroupCode}
                onChangeText={setNewGroupCode}
                placeholder="Mã cụm sân (VD: PICKLE_Q1)"
                autoCapitalize="characters"
                style={styles.input}
              />
              <TextInput
                value={newGroupName}
                onChangeText={setNewGroupName}
                placeholder="Tên hiển thị cụm sân"
                style={styles.input}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {sports.map((s) => (
                  <PillChip
                    key={s.code}
                    label={s.name}
                    active={newGroupSport === s.code}
                    onPress={() => setNewGroupSport(s.code)}
                  />
                ))}
              </ScrollView>
              <View style={styles.row2}>
                <TextInput
                  value={newGroupUnits}
                  onChangeText={setNewGroupUnits}
                  placeholder="Số sân"
                  keyboardType="numeric"
                  style={[styles.input, { flex: 1 }]}
                />
                <TextInput
                  value={newGroupPrice}
                  onChangeText={setNewGroupPrice}
                  placeholder="Giá gốc VND"
                  keyboardType="numeric"
                  style={[styles.input, { flex: 1 }]}
                />
              </View>
              <PrimaryButton label="+ Tạo cụm sân nháp" onPress={() => void handleCreateGroup()} variant="coral" />
            </View>
          </>
        ) : null}

        {subTab === 'ORDERS' ? (
          orders.map((o) => (
            <View key={o.reservationId} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>
                  {o.unitNumber} • {o.customerName}
                </Text>
                <Text style={styles.badge}>{o.status}</Text>
              </View>
              <Text style={styles.muted}>
                {o.groupName} • {o.slotLabel}
              </Text>
              <Text style={styles.muted}>
                Đã cọc/online: {formatVnd(o.paidEscrow)} • Thu thêm: {formatVnd(o.remainingAtVenue)}
              </Text>
              {o.status === 'CONFIRMED' ? (
                <PrimaryButton
                  label={o.remainingAtVenue > 0 ? `Đã thu ${formatVnd(o.remainingAtVenue)} · Nhận sân` : "Nhận sân thủ công"}
                  onPress={() => void handleManualCheckIn(o.reservationId, o.remainingAtVenue)}
                  variant="forest"
                  compact
                />
              ) : null}
            </View>
          ))
        ) : null}

        {subTab === 'WALLET' && wallet ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ví Ký Quỹ Cơ Sở</Text>
              <Text style={styles.muted}>
                Pháp nhân: {wallet.legalEntityName} (MST: {wallet.taxCode})
              </Text>
              <Text style={styles.muted}>
                TK nhận tiền: {wallet.bankCode} • {wallet.maskedBankAccountNumber} • {wallet.bankAccountHolder}
              </Text>
              <Text style={styles.balanceVal}>{formatVnd(wallet.withdrawableBalance)}</Text>
              <Text style={styles.muted}>
                GMV: {formatVnd(wallet.grossGmv)} • Đã giải ngân: {formatVnd(wallet.alreadyDisbursed)}
              </Text>

              <TextInput
                value={payoutAmount}
                onChangeText={setPayoutAmount}
                placeholder="Số tiền yêu cầu rút (VND)"
                keyboardType="numeric"
                style={styles.input}
              />
              <TextInput
                value={payoutNote}
                onChangeText={setPayoutNote}
                placeholder="Ghi chú gửi Kế toán Sàn..."
                style={styles.input}
              />
              <PrimaryButton label="Gửi yêu cầu giải ngân" onPress={() => void handleSubmitPayout()} variant="forest" />
            </View>

            {wallet.settlementHistory.map((s) => (
              <View key={s.settlementId} style={styles.card}>
                <Text style={styles.cardTitle}>
                  {s.settlementCode} • {formatVnd(s.disbursedAmount)}
                </Text>
                <Text style={styles.muted}>
                  Mã UNC: {s.bankTransferRef} • {formatDateTimeVi(s.disbursedAt)}
                </Text>
              </View>
            ))}
          </>
        ) : null}
      </ScrollView>

      <CourtModelEditorModal
        visible={editingModelListing !== null}
        tenantId={tenantId}
        listing={editingModelListing}
        onClose={() => setEditingModelListing(null)}
        onSaved={async () => {
          await loadPortal();
          await onCatalogueChanged();
        }}
      />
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
  row2: { flexDirection: 'row', gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink, flex: 1 },
  muted: { fontSize: 12, color: COLORS.muted },
  badge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.mintInk,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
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
  unitsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  balanceVal: { fontSize: 24, fontWeight: '800', color: COLORS.forest },
  noticeBox: { backgroundColor: COLORS.successBg, borderRadius: RADII.md, padding: SPACING.md },
  noticeText: { fontSize: 12.5, color: COLORS.forest, fontWeight: '600' },
  errorBox: { backgroundColor: COLORS.dangerBg, borderRadius: RADII.md, padding: SPACING.md },
  errorText: { fontSize: 12.5, color: COLORS.danger, fontWeight: '600' },
});

