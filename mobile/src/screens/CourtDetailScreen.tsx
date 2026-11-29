import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  BookingCourtAvailability,
  CourtFloorUnit,
  PriceQuote,
  PublishedListing,
} from '@/types/domain';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatVnd, getInitials } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { SlotPill } from '@/components/courts/SlotPill';
import { CourtFloorPlanView } from '@/components/courts/CourtFloorPlanView';

interface CourtDetailScreenProps {
  listing: PublishedListing;
  activeSlotStart: string;
  activeQuote: PriceQuote | null;
  quoteLoading: boolean;
  quoteError: string | null;
  courtAvailability: BookingCourtAvailability | null;
  availabilityLoading: boolean;
  selectedUnit: CourtFloorUnit | null;
  countdownLabel: string;
  onSelectUnit: (unit: CourtFloorUnit | null) => void;
  onSelectSlot: (listing: PublishedListing, slotStart: string) => void;
  onProceedToCheckout: () => void;
  onOpenLessorShop: (providerId: string) => void;
  onOpenChat: (listing: PublishedListing) => void;
  onBack: () => void;
}

export const CourtDetailScreen: React.FC<CourtDetailScreenProps> = ({
  listing,
  activeSlotStart,
  activeQuote,
  quoteLoading,
  quoteError,
  courtAvailability,
  availabilityLoading,
  selectedUnit,
  countdownLabel,
  onSelectUnit,
  onSelectSlot,
  onProceedToCheckout,
  onOpenLessorShop,
  onOpenChat,
  onBack,
}) => {
  const effectivePrice = activeQuote?.currentPrice ?? listing.basePrice;
  const depositAmount = Math.floor((effectivePrice * listing.depositPercent) / 100);
  const canProceed = Boolean(activeQuote && !quoteLoading && !quoteError);

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.topSafe}>
        <View style={styles.topBar}>
          <Pressable onPress={onBack} style={styles.backBtn}>
            <Text style={styles.backText}>← Quay lại</Text>
          </Pressable>
          <Text style={styles.topTitle} numberOfLines={1}>
            Chi tiết cụm sân
          </Text>
          <Pressable onPress={() => onOpenChat(listing)} style={styles.chatTag}>
            <Text style={styles.chatTagText}>💬 Chat</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.priceHero}>
          <Text style={styles.sportPill}>
            {listing.sportName} • {listing.slotMinutes} phút/ca • {listing.checkinMode}
          </Text>
          <Text style={styles.courtTitle}>{listing.groupName}</Text>
          <Text style={styles.address}>
            {listing.venueName} • {listing.venueAddress}
          </Text>

          <View style={styles.priceBox}>
            <View>
              <Text style={styles.priceLabel}>Giá động ca đang chọn</Text>
              {quoteLoading ? (
                <ActivityIndicator color={COLORS.mint} />
              ) : (
                <Text style={styles.priceValue}>{formatVnd(effectivePrice)}</Text>
              )}
            </View>
            <View style={styles.lockBox}>
              <Text style={styles.lockBadge}>
                {activeQuote ? `Khóa giá ${countdownLabel}` : 'Chưa khóa giá'}
              </Text>
              <Text style={styles.depositLine}>
                Đặt cọc {listing.depositPercent}%: {formatVnd(depositAmount)}
              </Text>
            </View>
          </View>

          {quoteError ? <Text style={styles.errorText}>{quoteError}</Text> : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Chọn khung giờ thi đấu</Text>
          {listing.upcomingSlots.length === 0 ? (
            <Text style={styles.emptySlots}>Cụm sân này chưa có ca mở bán tiếp theo.</Text>
          ) : (
            <View style={styles.slotsStack}>
              {listing.upcomingSlots.map((slot) => (
                <SlotPill
                  key={slot.slotStart}
                  slot={slot}
                  selected={slot.slotStart === activeSlotStart}
                  onPress={() => onSelectSlot(listing, slot.slotStart)}
                />
              ))}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            2. Chọn vị trí sân trên mặt bằng {selectedUnit ? `(${selectedUnit.unitNumber})` : '(tùy chọn)'}
          </Text>
          <CourtFloorPlanView
            availability={courtAvailability}
            loading={availabilityLoading}
            selectedUnitId={selectedUnit?.id ?? null}
            onSelectUnit={onSelectUnit}
          />
        </View>

        <View style={styles.lessorCard}>
          <View style={styles.lessorHeader}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {getInitials(listing.provider.providerName)}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.lessorTag}>Bên cho thuê • ✓ KYC Pháp lý</Text>
              <Text style={styles.lessorName}>{listing.provider.providerName}</Text>
              <Text style={styles.lessorStats}>
                {listing.provider.totalManagedCourts} sân • Phản hồi {listing.provider.responseRatePct}%
              </Text>
            </View>
          </View>

          <View style={styles.lessorBtns}>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label="💬 Nhắn Chủ Sân"
                onPress={() => onOpenChat(listing)}
                variant="outline"
                compact
              />
            </View>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label="Xem Gian Hàng ›"
                onPress={() => onOpenLessorShop(listing.provider.providerId)}
                variant="forest"
                compact
              />
            </View>
          </View>
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.bottomBar}>
        <View style={styles.bottomRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.bottomLabel}>
              {selectedUnit ? `Sân ${selectedUnit.unitNumber} • ` : ''}
              {listing.depositPercent > 0
                ? `Cọc giữ chỗ (${listing.depositPercent}%)`
                : 'Không yêu cầu cọc online'}
            </Text>
            <Text style={styles.bottomPrice}>
              {listing.depositPercent > 0 ? formatVnd(depositAmount) : formatVnd(effectivePrice)}
            </Text>
          </View>
          <View style={{ flex: 1.2 }}>
            <PrimaryButton
              label="Giữ sân & Thanh toán →"
              onPress={onProceedToCheckout}
              variant="coral"
              disabled={!canProceed}
            />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  topSafe: { backgroundColor: COLORS.white, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  backBtn: { paddingVertical: 4 },
  backText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  topTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  chatTag: {
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  chatTagText: { fontSize: 12, fontWeight: '700', color: COLORS.forest },
  scroll: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  priceHero: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  sportPill: { fontSize: 11, fontWeight: '700', color: COLORS.mint },
  courtTitle: { ...TYPOGRAPHY.heroTitle, color: COLORS.white },
  address: { fontSize: 12, color: 'rgba(255,255,255,0.78)' },
  priceBox: {
    marginTop: SPACING.sm,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderRadius: RADII.lg,
    padding: SPACING.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  priceLabel: { fontSize: 11, color: 'rgba(255,255,255,0.75)' },
  priceValue: { fontSize: 20, fontWeight: '800', color: COLORS.mint },
  lockBox: { alignItems: 'flex-end', gap: 4 },
  lockBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.forestDark,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  depositLine: { fontSize: 11, color: 'rgba(255,255,255,0.85)', fontWeight: '600' },
  errorText: { fontSize: 12, color: '#FCA5A5', fontWeight: '600' },
  section: { gap: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  emptySlots: { fontSize: 13, color: COLORS.muted },
  slotsStack: { gap: SPACING.sm },
  lessorCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  lessorHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: COLORS.mint, fontWeight: '800', fontSize: 15 },
  lessorTag: { fontSize: 10.5, fontWeight: '700', color: COLORS.forest },
  lessorName: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  lessorStats: { fontSize: 12, color: COLORS.muted },
  lessorBtns: { flexDirection: 'row', gap: SPACING.sm },
  bottomBar: {
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  bottomLabel: { fontSize: 11, color: COLORS.muted },
  bottomPrice: { fontSize: 17, fontWeight: '800', color: COLORS.forest },
});
