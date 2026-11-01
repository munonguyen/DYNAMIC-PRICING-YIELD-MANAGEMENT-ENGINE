import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PublishedListing, RoleCode, SimulationResult } from '@/types/domain';
import { hasPricingAccess } from '@/constants/rbac';
import { mobileApiClient } from '@/services/apiClient';
import { simulateDynamicPrice } from '@/services/pricingEngine';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { MetricCard } from '@/components/common/MetricCard';

interface PricingStudioScreenProps {
  listings: PublishedListing[];
  activeRole: RoleCode;
  isAuthenticated: boolean;
  onPricingSaved: () => Promise<void> | void;
  onOpenLogin: () => void;
  onBack: () => void;
}

export const PricingStudioScreen: React.FC<PricingStudioScreenProps> = ({
  listings,
  activeRole,
  isAuthenticated,
  onPricingSaved,
  onOpenLogin,
  onBack,
}) => {
  const [selectedGroupId, setSelectedGroupId] = useState(listings[0]?.groupId ?? '');
  const currentListing =
    listings.find((l) => l.groupId === selectedGroupId) ?? listings[0];

  const [baseStr, setBaseStr] = useState(String(currentListing?.basePrice ?? 200000));
  const [minStr, setMinStr] = useState(String(currentListing?.minPrice ?? 120000));
  const [maxStr, setMaxStr] = useState(String(currentListing?.maxPrice ?? 350000));
  const [depositStr, setDepositStr] = useState(String(currentListing?.depositPercent ?? 35));
  const [demandPct, setDemandPct] = useState(70);
  const [saving, setSaving] = useState(false);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allowed = hasPricingAccess(activeRole, isAuthenticated);

  const simulation = useMemo(
    () =>
      simulateDynamicPrice({
        basePrice: Number(baseStr) || currentListing?.basePrice || 200000,
        minPrice: Number(minStr) || currentListing?.minPrice || 120000,
        maxPrice: Number(maxStr) || currentListing?.maxPrice || 350000,
        demandOccupancyPct: demandPct,
        timeWeight: 1.15,
        leadHours: 4,
      }),
    [baseStr, minStr, maxStr, demandPct, currentListing]
  );

  const selectListing = (item: PublishedListing) => {
    setSelectedGroupId(item.groupId);
    setBaseStr(String(item.basePrice));
    setMinStr(String(item.minPrice));
    setMaxStr(String(item.maxPrice));
    setDepositStr(String(item.depositPercent));
    setSavedNotice(null);
    setError(null);
  };

  const handleSave = async () => {
    if (!currentListing) return;
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const basePrice = Math.max(50_000, Number(baseStr) || currentListing.basePrice);
      const minPrice = Math.max(
        50_000,
        Math.min(basePrice, Number(minStr) || currentListing.minPrice)
      );
      const maxPrice = Math.max(basePrice, Number(maxStr) || currentListing.maxPrice);
      const depositPercent = Math.min(100, Math.max(0, Number(depositStr) || 35));
      await mobileApiClient.updateGroupSettings(currentListing.groupId, {
        basePrice,
        minPrice,
        maxPrice,
        depositPercent,
      });
      await onPricingSaved();
      setSavedNotice('Đã lưu biên giá & tỷ lệ cọc vào cơ sở dữ liệu.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa lưu được chính sách giá.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunMonteCarlo = async () => {
    setError(null);
    try {
      const res = await mobileApiClient.runSimulation({
        totalCustomers: 1500,
        simulationDays: 7,
        courtsCount: currentListing?.totalUnits ?? 10,
        basePrice: Number(baseStr) || 200000,
        minPrice: Number(minStr) || 120000,
        maxPrice: Number(maxStr) || 350000,
      });
      setSimResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa chạy được mô phỏng Monte Carlo.');
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable onPress={onBack}>
          <Text style={styles.backText}>← Quay lại</Text>
        </Pressable>
        <Text style={styles.topTitle}>Định Giá Nội Bộ</Text>
        <Text style={styles.roleTag}>{activeRole}</Text>
      </View>

      {!allowed ? (
        <View style={styles.gateContainer}>
          <View style={styles.gateCard}>
            <Text style={styles.gateBadge}>KHU VỰC HẠN CHẾ • CHỦ SÂN &amp; ADMIN</Text>
            <Text style={styles.gateTitle}>Bạn chưa có quyền truy cập công cụ Định giá động</Text>
            <Text style={styles.gateBody}>
              Chức năng cấu hình Giá gốc, Giá sàn/trần và Mô phỏng Lấp đầy chỉ dành cho Chủ sân (MANAGER) hoặc Quản trị viên (ADMIN).
            </Text>
            <PrimaryButton
              label="Đăng nhập Chủ sân / Admin"
              onPress={onOpenLogin}
              variant="forest"
            />
          </View>
        </View>
      ) : !currentListing ? (
        <View style={styles.gateContainer}>
          <Text style={styles.gateBody}>Chưa có cụm sân nào để cấu hình giá.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
            {listings.map((item) => (
              <PillChip
                key={item.groupId}
                label={item.groupName}
                active={item.groupId === currentListing.groupId}
                onPress={() => selectListing(item)}
              />
            ))}
          </ScrollView>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Biên giá &amp; Đặt cọc ký quỹ</Text>
            <View style={styles.grid}>
              <View style={styles.field}>
                <Text style={styles.label}>Giá gốc (VND)</Text>
                <TextInput value={baseStr} onChangeText={setBaseStr} keyboardType="numeric" style={styles.input} />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Cọc giữ sân (%)</Text>
                <TextInput value={depositStr} onChangeText={setDepositStr} keyboardType="numeric" style={styles.input} />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Giá sàn Min</Text>
                <TextInput value={minStr} onChangeText={setMinStr} keyboardType="numeric" style={styles.input} />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Giá trần Max</Text>
                <TextInput value={maxStr} onChangeText={setMaxStr} keyboardType="numeric" style={styles.input} />
              </View>
            </View>
            {savedNotice ? <Text style={styles.savedText}>{savedNotice}</Text> : null}
            {error ? <Text style={styles.errText}>{error}</Text> : null}
            <PrimaryButton
              label={saving ? 'Đang lưu…' : 'Lưu Chính Sách Giá'}
              onPress={() => void handleSave()}
              variant="forest"
              disabled={saving}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Mô phỏng Giá Ca Cao Điểm</Text>
            <View style={styles.demandRow}>
              {[30, 55, 70, 90].map((pct) => (
                <PillChip
                  key={pct}
                  label={`Lấp đầy ${pct}%`}
                  active={demandPct === pct}
                  onPress={() => setDemandPct(pct)}
                />
              ))}
            </View>
            <View style={styles.metricsRow}>
              <MetricCard
                label="Giá Sau Ma Trận"
                value={formatVnd(simulation.clampedPrice)}
                hint={`Hệ số ${simulation.totalMultiplier}x`}
                accentColor={COLORS.forest}
              />
              <MetricCard
                label="Biên Độ"
                value={`${formatVnd(Number(minStr) || 0)}`}
                hint={`Tối đa ${formatVnd(Number(maxStr) || 0)}`}
                accentColor={COLORS.sky}
              />
            </View>
            <PrimaryButton
              label="Chạy Monte Carlo Backend (1.500 lượt)"
              onPress={() => void handleRunMonteCarlo()}
              variant="outline"
              compact
            />
            {simResult ? (
              <View style={styles.simBox}>
                <Text style={styles.simTitle}>
                  Tăng trưởng RevPAR: +{simResult.revParUpliftPct}%
                </Text>
                <Text style={styles.simBody}>{simResult.summaryMessage}</Text>
              </View>
            ) : null}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  backText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  topTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  roleTag: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.mintInk,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  gateContainer: { flex: 1, padding: SPACING.xl, justifyContent: 'center' },
  gateCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  gateBadge: { fontSize: 10.5, fontWeight: '800', color: COLORS.coral },
  gateTitle: { ...TYPOGRAPHY.screenTitle, color: COLORS.ink },
  gateBody: { ...TYPOGRAPHY.body, color: COLORS.muted },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  pickerRow: { gap: SPACING.sm },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  cardTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  field: { width: '48%', gap: 4 },
  label: { fontSize: 11.5, fontWeight: '600', color: COLORS.muted },
  input: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  savedText: { fontSize: 12.5, fontWeight: '700', color: COLORS.success },
  errText: { fontSize: 12.5, fontWeight: '600', color: COLORS.danger },
  demandRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  metricsRow: { flexDirection: 'row', gap: SPACING.sm },
  simBox: {
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
  },
  simTitle: { fontSize: 13, fontWeight: '800', color: COLORS.forest },
  simBody: { fontSize: 12, color: COLORS.ink, lineHeight: 17 },
});
