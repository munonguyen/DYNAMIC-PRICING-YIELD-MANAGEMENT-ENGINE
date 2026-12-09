import React from 'react';
import { ImageBackground, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { PublishedListing } from '@/types/domain';
import { resolveMediaUrl } from '@/services/apiClient';
import { PulseDot, SpringPressable, triggerHaptic } from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatRating, formatVnd } from '@/utils/formatters';
import { sportCapacitySummary, sportFormatBriefLabel } from '@/data/courtFormats';
import { formatNearbyDistance, mapsDirectionsUrl } from '@/services/nearbyCourtsApi';

interface CourtCardProps {
  listing: PublishedListing;
  nearbyMeta?: { distanceMeters: number; latitude: number; longitude: number } | null;
  onPressCourt: (listing: PublishedListing, preferredSlotStart?: string) => void;
  onPressLessor?: (providerId: string) => void;
  onPressAskChat?: (listing: PublishedListing) => void;
  compact?: boolean;
}

function formatHourMinute(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const CourtCard: React.FC<CourtCardProps> = ({
  listing,
  nearbyMeta,
  onPressCourt,
  onPressLessor,
  onPressAskChat,
  compact = false,
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || 'vi';
  const isEn = lang.toLowerCase().startsWith('en');
  const declaredFormats = listing.playProfile?.configured ? listing.playProfile.formats : [];
  const sportStdSummary = sportCapacitySummary(listing.sportCode, lang);

  const openSlots = listing.upcomingSlots.filter((s) => s.availableCourts > 0);
  const maxAvailable = Math.max(0, ...listing.upcomingSlots.map((s) => s.availableCourts));
  const coverUri = resolveMediaUrl(listing.imageUrl, listing.sportCode);
  const locationLabel =
    [listing.district, listing.city].filter(Boolean).join(', ') || listing.venueAddress;
  const policyText =
    listing.depositPercent > 0
      ? t('courtCard.depositPct', { pct: listing.depositPercent })
      : t('courtCard.payAtVenue');

  return (
    <SpringPressable
      onPress={() => onPressCourt(listing)}
      scaleTo={0.984}
      haptic="light"
      style={[styles.card, compact && styles.cardCompact]}
    >
      {/* 16:10 Media Frame (Airbnb / Playtomic proportion) */}
      <ImageBackground
        source={{ uri: coverUri }}
        resizeMode="cover"
        style={[styles.cover, compact && styles.coverCompact]}
        imageStyle={styles.coverImg}
      >
        <LinearGradient
          colors={['rgba(11,34,23,0.52)', 'rgba(11,34,23,0.04)', 'rgba(11,34,23,0.82)']}
          locations={[0, 0.45, 1]}
          style={styles.coverScrim}
        >
          <View style={styles.badgeRow}>
            <View style={styles.sportPill}>
              <Text style={styles.sportPillText}>{listing.sportName}</Text>
            </View>

            <View
              style={[
                styles.availBadge,
                maxAvailable > 0 ? styles.availOk : styles.availSoldOut,
              ]}
            >
              {maxAvailable > 0 ? (
                <PulseDot color="#16A34A" size={5} />
              ) : (
                <View style={styles.soldDot} />
              )}
              <Text
                style={[
                  styles.availText,
                  maxAvailable > 0 ? styles.availTextOk : styles.availTextSoldOut,
                ]}
              >
                {maxAvailable > 0
                  ? t('courtCard.openCount', { count: maxAvailable })
                  : t('courtCard.full')}
              </Text>
            </View>
          </View>

          <View style={styles.coverBottom}>
            {onPressLessor ? (
              <Pressable
                onPress={() => {
                  triggerHaptic('selection');
                  onPressLessor(listing.provider.providerId);
                }}
                hitSlop={6}
                style={styles.venueOverlayRow}
              >
                <Ionicons name={listing.provider.verified ? "checkmark-circle" : "business-outline"} size={13} color={COLORS.mint} />
                <Text style={styles.venueOverlayText} numberOfLines={1}>
                  {listing.provider.providerName}
                </Text>
              </Pressable>
            ) : (
              <View style={styles.venueOverlayRow}>
                <Ionicons name={listing.provider.verified ? "checkmark-circle" : "business-outline"} size={13} color={COLORS.mint} />
                <Text style={styles.venueOverlayText} numberOfLines={1}>
                  {listing.provider.providerName}
                </Text>
              </View>
            )}

            <View style={styles.ratingBadge}>
              <Ionicons name="star" size={11} color="#F59E0B" />
              <Text style={styles.ratingBadgeText}>{formatRating(listing.rating)}</Text>
            </View>
          </View>
        </LinearGradient>
      </ImageBackground>

      {/* Clean, Balanced 3-Line Body */}
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>
          {listing.groupName}
        </Text>

        <View style={styles.metaLine}>
          <Ionicons name="location-outline" size={13} color={COLORS.muted} />
          <Text style={styles.location} numberOfLines={1}>
            {locationLabel} · {listing.slotMinutes}
            {t('courtCard.minuteShort')} · {policyText}
          </Text>
        </View>

        {nearbyMeta ? (
          <View style={styles.nearbyRow}>
            <View style={styles.nearbyBadge}>
              <Ionicons name="navigate-outline" size={12} color={COLORS.forest} />
              <Text style={styles.nearbyBadgeText}>
                {isEn ? 'Approx. ' : 'Cách khoảng '}
                {formatNearbyDistance(nearbyMeta.distanceMeters, isEn)}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                triggerHaptic('selection');
                void Linking.openURL(mapsDirectionsUrl(nearbyMeta.latitude, nearbyMeta.longitude));
              }}
              style={styles.directionsLink}
            >
              <Text style={styles.directionsLinkText}>
                {isEn ? 'Directions ↗' : 'Chỉ đường ↗'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.capacityRow}>
          {declaredFormats.length > 0 ? (
            declaredFormats.slice(0, 2).map((f) => (
              <View key={f.code} style={styles.capacityPillDeclared}>
                <Ionicons name="people-outline" size={12} color={COLORS.forest} />
                <Text style={styles.capacityPillDeclaredText}>
                  {sportFormatBriefLabel(f, lang)}
                </Text>
              </View>
            ))
          ) : sportStdSummary ? (
            <View style={styles.capacityPillStd}>
              <Ionicons name="people-outline" size={12} color={COLORS.muted} />
              <Text style={styles.capacityPillStdText} numberOfLines={1}>
                {t('courts.standardBySport', { sport: listing.sportName, summary: sportStdSummary })}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Equal-width 3-column Quick Slot Pills */}
        {!compact && openSlots.length > 0 ? (
          <View style={styles.quickSlotsRow}>
            {openSlots.slice(0, 3).map((slot) => (
              <Pressable
                key={slot.slotStart}
                onPress={() => {
                  triggerHaptic('selection');
                  onPressCourt(listing, slot.slotStart);
                }}
                style={({ pressed }) => [styles.quickSlotChip, pressed && styles.slotPressed]}
              >
                <Text style={styles.quickSlotTime}>{formatHourMinute(slot.slotStart)}</Text>
                <Text style={styles.quickSlotDot}>·</Text>
                <Text style={styles.quickSlotPrice}>
                  {Math.round(slot.currentDynamicPrice / 1000)}k
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* Single Balanced Bottom Action Row */}
        <View style={styles.bottomRow}>
          <View style={styles.priceGroup}>
            <Text style={styles.priceFrom}>{t('courtCard.fromPrefix')}</Text>
            <Text style={styles.price}>{formatVnd(listing.minPrice)}</Text>
            <Text style={styles.pricePer}>{t('courtCard.perSlot')}</Text>
          </View>

          <View style={styles.ctaGroup}>
            {onPressAskChat ? (
              <Pressable
                onPress={() => {
                  triggerHaptic('selection');
                  onPressAskChat(listing);
                }}
                hitSlop={6}
                style={({ pressed }) => [styles.chatIconBtn, pressed && styles.slotPressed]}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={16} color={COLORS.forest} />
              </Pressable>
            ) : null}

            <LinearGradient
              colors={['#1F5B3D', '#113522']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.bookNowPill}
            >
              <Text style={styles.bookNowPillText}>{t('courtCard.bookSlot')}</Text>
              <Ionicons name="arrow-forward" size={13} color={COLORS.mint} />
            </LinearGradient>
          </View>
        </View>
      </View>
    </SpringPressable>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl + 2,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    ...(SHADOWS.card as object),
  },
  cardCompact: { flex: 1 },
  slotPressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
  cover: {
    height: 184,
    backgroundColor: COLORS.forestDark,
  },
  coverCompact: { height: 132 },
  coverImg: {
    width: '100%',
    height: '100%',
  },
  coverScrim: {
    flex: 1,
    padding: 13,
    justifyContent: 'space-between',
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sportPill: {
    backgroundColor: 'rgba(11, 34, 23, 0.76)',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  sportPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.white,
    letterSpacing: 0.2,
  },
  availBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  soldDot: {
    width: 5,
    height: 5,
    borderRadius: 99,
    backgroundColor: COLORS.white,
  },
  availOk: { backgroundColor: 'rgba(255, 255, 255, 0.95)' },
  availSoldOut: { backgroundColor: 'rgba(220, 38, 38, 0.9)' },
  availText: { fontSize: 10.5, fontWeight: '800' },
  availTextOk: { color: COLORS.forest },
  availTextSoldOut: { color: COLORS.white },
  coverBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  venueOverlayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  venueOverlayText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
    flexShrink: 1,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: 'rgba(15, 23, 42, 0.74)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  ratingBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.white,
    fontVariant: ['tabular-nums'],
  },
  body: {
    paddingHorizontal: 15,
    paddingVertical: 14,
    gap: 9,
  },
  title: {
    ...TYPOGRAPHY.cardTitle,
    fontSize: 16,
    lineHeight: 21,
    color: COLORS.ink,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -2,
  },
  location: {
    fontSize: 12.5,
    color: COLORS.muted,
    flex: 1,
  },
  capacityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  capacityPillDeclared: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: '#CBE3D3',
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  capacityPillDeclaredText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.forest,
  },
  capacityPillStd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  capacityPillStdText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  quickSlotsRow: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 1,
  },
  quickSlotChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.md - 2,
    borderWidth: 1,
    borderColor: '#D6E6D9',
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  quickSlotTime: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.forest,
    fontVariant: ['tabular-nums'],
  },
  quickSlotDot: {
    fontSize: 11,
    color: COLORS.muted,
  },
  quickSlotPrice: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.coral,
    fontVariant: ['tabular-nums'],
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  priceGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  priceFrom: {
    fontSize: 11.5,
    fontWeight: '500',
    color: COLORS.muted,
  },
  price: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  pricePer: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  ctaGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chatIconBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookNowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: RADII.pill,
  },
  bookNowPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.mint,
  },
  nearbyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6,
  },
  nearbyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    backgroundColor: '#E7F7D4',
  },
  nearbyBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.forest,
  },
  directionsLink: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  directionsLinkText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.sky,
  },
});
