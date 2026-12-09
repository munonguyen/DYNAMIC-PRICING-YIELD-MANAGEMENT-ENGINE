import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  AuthSession,
  BookingCourtAvailability,
  CourtFloorUnit,
  CourtReviewItem,
  EligibleBookingForReview,
  PriceQuote,
  PublishedListing,
  SlotListingQuote,
} from '@/types/domain';
import { mobileApiClient, resolveMediaUrl } from '@/services/apiClient';
import { AmbientVideoBox } from '@/components/common/AmbientVideoBox';
import {
  AnimatedPriceText,
  FadeSlideIn,
  PulseDot,
  triggerHaptic,
} from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatDateTimeVi, formatRating, formatReviewStars, formatVnd, getInitials } from '@/utils/formatters';
import { courtFormatLabel, formatsForSport, sportFormatBriefLabel } from '@/data/courtFormats';
import { PillChip } from '@/components/common/PillChip';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { SlotPill } from '@/components/courts/SlotPill';
import { CourtFloorPlanView } from '@/components/courts/CourtFloorPlanView';

interface CourtDetailScreenProps {
  listing: PublishedListing;
  session: AuthSession | null;
  activeSlotStart: string;
  activeDurationSlots: number;
  activeQuote: PriceQuote | null;
  quoteLoading: boolean;
  quoteError: string | null;
  courtAvailability: BookingCourtAvailability | null;
  availabilityLoading: boolean;
  selectedUnit: CourtFloorUnit | null;
  countdownLabel: string;
  onSelectUnit: (unit: CourtFloorUnit | null) => void;
  onSelectSlot: (listing: PublishedListing, slotStart: string, durationSlots?: number) => void;
  onProceedToCheckout: () => void;
  onOpenLessorShop: (providerId: string) => void;
  onOpenChat: (listing: PublishedListing) => void;
  onOpenLogin: () => void;
  onBack: () => void;
}

const SCREEN_WIDTH = Dimensions.get('window').width;
const HERO_MEDIA_HEIGHT = 296;

function resolveSportVideoAssets(sportCode?: string | null): { mp4: string; poster: string } {
  const code = (sportCode || '').toUpperCase();
  if (code.includes('PICKLE')) {
    return {
      mp4: resolveMediaUrl('/videos/showcase-pickleball.mp4'),
      poster: resolveMediaUrl('/images/courts/court-pickleball.jpg'),
    };
  }
  if (code.includes('FOOT') || code.includes('SOCCER')) {
    return {
      mp4: resolveMediaUrl('/videos/showcase-football.mp4'),
      poster: resolveMediaUrl('/images/courts/court-football.jpg'),
    };
  }
  if (code.includes('BADMIN')) {
    return {
      mp4: resolveMediaUrl('/videos/showcase-badminton.mp4'),
      poster: resolveMediaUrl('/images/courts/court-badminton.jpg'),
    };
  }
  if (code.includes('TENNIS')) {
    return {
      mp4: resolveMediaUrl('/videos/showcase-tennis.mp4'),
      poster: resolveMediaUrl('/images/courts/court-tennis.jpg'),
    };
  }
  if (code.includes('BASKET')) {
    return {
      mp4: resolveMediaUrl('/videos/showcase-basketball.mp4'),
      poster: resolveMediaUrl('/images/courts/court-basketball.jpg'),
    };
  }
  return {
    mp4: resolveMediaUrl('/videos/hero-multisport.mp4'),
    poster: resolveMediaUrl('/videos/hero-poster.jpg'),
  };
}

function formatLocalIsoDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const CourtDetailScreen: React.FC<CourtDetailScreenProps> = ({
  listing,
  session,
  activeSlotStart,
  activeDurationSlots,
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
  onOpenLogin,
  onBack,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = (i18n.resolvedLanguage || i18n.language || 'vi').toLowerCase().startsWith('en');

  const [mediaMode, setMediaMode] = useState<'PHOTOS' | 'VIDEO'>('PHOTOS');
  const [activeSlide, setActiveSlide] = useState(0);

  const dateChoices = useMemo(() => {
    const maxDays = Math.min(7, Math.max(3, listing.maxAdvanceDays ?? 7));
    return Array.from({ length: maxDays }, (_, idx) => {
      const dt = new Date();
      dt.setDate(dt.getDate() + idx);
      const iso = formatLocalIsoDate(dt);
      const dayLabel =
        idx === 0
          ? t('courtDetail.today')
          : idx === 1
            ? t('courtDetail.tomorrow')
            : dt.toLocaleDateString(isEn ? 'en-US' : 'vi-VN', {
                weekday: 'short',
                day: '2-digit',
                month: '2-digit',
              });
      return { iso, label: dayLabel };
    });
  }, [listing.maxAdvanceDays, isEn, t]);

  const initialDateIso = useMemo(() => {
    if (activeSlotStart) {
      const parsed = new Date(activeSlotStart);
      if (!Number.isNaN(parsed.getTime())) {
        return formatLocalIsoDate(parsed);
      }
    }
    return dateChoices[0]?.iso ?? formatLocalIsoDate(new Date());
  }, [activeSlotStart, dateChoices]);

  const [selectedDateIso, setSelectedDateIso] = useState<string>(initialDateIso);
  const [dateSlots, setDateSlots] = useState<SlotListingQuote[] | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const [reviews, setReviews] = useState<CourtReviewItem[]>([]);
  const [eligibleReviews, setEligibleReviews] = useState<EligibleBookingForReview[]>([]);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  const loadReviews = async () => {
    try {
      const feed = await mobileApiClient.listListingReviewsFeed(listing.groupId);
      setReviews(feed.items.slice(0, 8));
      setEligibleReviews((feed.eligibleBookings || []).filter((b) => !b.alreadyReviewed));
    } catch {
      setReviews([]);
      setEligibleReviews([]);
    }
  };

  useEffect(() => {
    void loadReviews();
  }, [listing.groupId, session?.userId]);

  useEffect(() => {
    let active = true;
    setSlotsLoading(true);
    void mobileApiClient
      .getGroupSlotsForDate(listing.groupId, selectedDateIso, activeDurationSlots)
      .then((rows) => {
        if (!active) return;
        setDateSlots(rows);
        if (rows.length > 0 && !rows.some((r) => r.slotStart === activeSlotStart)) {
          const firstOpen = rows.find((r) => r.availableCourts > 0) ?? rows[0];
          if (firstOpen) {
            onSelectSlot(listing, firstOpen.slotStart, activeDurationSlots);
          }
        }
      })
      .catch(() => {
        if (active) setDateSlots(null);
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [listing.groupId, selectedDateIso, activeDurationSlots]);

  const visibleSlots = dateSlots ?? listing.upcomingSlots;

  const handleDurationChange = (nextDuration: number) => {
    if (nextDuration === activeDurationSlots) return;
    triggerHaptic('selection');
    if (activeSlotStart) {
      onSelectSlot(listing, activeSlotStart, nextDuration);
    }
  };

  const handleSubmitReview = async () => {
    if (!session) {
      onOpenLogin();
      return;
    }
    const targetBooking = eligibleReviews[0];
    if (!targetBooking || reviewSubmitting) return;
    setReviewSubmitting(true);
    setReviewNotice(null);
    try {
      const created = await mobileApiClient.submitCourtReview(listing.groupId, {
        reservationId: targetBooking.reservationId,
        overallRating: reviewRating,
        surfaceRating: reviewRating,
        lightingRating: reviewRating,
        serviceRating: reviewRating,
        commentText: reviewComment.trim() || undefined,
      });
      setReviews((prev) => [created, ...prev]);
      setEligibleReviews((prev) =>
        prev.filter((b) => b.reservationId !== targetBooking.reservationId)
      );
      setReviewComment('');
      setReviewNotice(t('courtDetail.reviewSuccess'));
    } catch (err) {
      setReviewNotice(err instanceof Error ? err.message : t('courtDetail.reviewFailed'));
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleToggleHelpful = async (reviewId: string) => {
    if (!session) {
      onOpenLogin();
      return;
    }
    try {
      const res = await mobileApiClient.toggleReviewHelpful(reviewId);
      setReviews((prev) =>
        prev.map((r) =>
          r.id === reviewId
            ? { ...r, helpfulCount: res.helpfulCount, viewerHelpful: res.helpful }
            : r
        )
      );
    } catch {
      // ignore
    }
  };

  const galleryUrls = useMemo(() => {
    const urls: string[] = [];
    if (listing.imageUrl) urls.push(resolveMediaUrl(listing.imageUrl, listing.sportCode));
    (listing.galleryMedia || []).forEach((m) => {
      const resolved = resolveMediaUrl(m.url, listing.sportCode);
      if (!urls.includes(resolved)) urls.push(resolved);
    });
    if (urls.length === 0) {
      urls.push(resolveMediaUrl(null, listing.sportCode));
    }
    return urls;
  }, [listing]);

  const sportVideo = useMemo(
    () => resolveSportVideoAssets(listing.sportCode),
    [listing.sportCode]
  );

  const effectivePrice = activeQuote?.currentPrice ?? listing.basePrice;
  const depositAmount = Math.floor((effectivePrice * listing.depositPercent) / 100);
  const canProceed = Boolean(activeQuote && !quoteLoading && !quoteError);

  const specItems = useMemo(() => {
    const out: string[] = [];
    if (listing.specs?.environmentType) out.push(listing.specs.environmentType);
    if (listing.specs?.surfaceType) out.push(listing.specs.surfaceType);
    if (listing.specs?.lightingType) out.push(listing.specs.lightingType);
    (listing.specs?.amenities || listing.amenities || []).forEach((a) => out.push(a));
    return out.slice(0, 6);
  }, [listing]);

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* 1. Full-Bleed Edge-to-Edge Media Stage (Photos + Live Sport Video) */}
        <View style={styles.heroStage}>
          {mediaMode === 'VIDEO' ? (
            <AmbientVideoBox
              mp4Uri={sportVideo.mp4}
              posterUri={galleryUrls[0] || sportVideo.poster}
              style={styles.heroMediaFill}
            >
              <LinearGradient
                colors={['rgba(6,23,16,0.56)', 'rgba(6,23,16,0.08)', 'rgba(6,23,16,0.74)']}
                locations={[0, 0.48, 1]}
                style={styles.heroScrim}
                pointerEvents="none"
              />
            </AmbientVideoBox>
          ) : (
            <View style={styles.heroMediaFill}>
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(e) => {
                  const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
                  setActiveSlide(idx);
                }}
              >
                {galleryUrls.map((uri, idx) => (
                  <Image
                    key={`${uri}-${idx}`}
                    source={{ uri }}
                    resizeMode="cover"
                    style={styles.heroImage}
                  />
                ))}
              </ScrollView>
              <LinearGradient
                colors={['rgba(6,23,16,0.56)', 'rgba(6,23,16,0.06)', 'rgba(6,23,16,0.72)']}
                locations={[0, 0.48, 1]}
                style={styles.heroScrim}
                pointerEvents="none"
              />
            </View>
          )}

          {/* Floating Safe-Area Controls Over Hero */}
          <SafeAreaView edges={['top']} style={styles.heroTopOverlay} pointerEvents="box-none">
            <View style={styles.heroTopBar}>
              <Pressable
                onPress={onBack}
                hitSlop={8}
                style={({ pressed }) => [styles.glassCircleBtn, pressed && styles.pressed]}
              >
                <Ionicons name="arrow-back" size={19} color={COLORS.white} />
              </Pressable>

              {/* Segmented Photo / Video Switcher */}
              <View style={styles.mediaSwitchTrack}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setMediaMode('PHOTOS');
                  }}
                  style={[
                    styles.mediaSwitchItem,
                    mediaMode === 'PHOTOS' && styles.mediaSwitchItemActive,
                  ]}
                >
                  <Ionicons
                    name="images-outline"
                    size={12}
                    color={mediaMode === 'PHOTOS' ? COLORS.forestDark : COLORS.white}
                  />
                  <Text
                    style={[
                      styles.mediaSwitchLabel,
                      mediaMode === 'PHOTOS' && styles.mediaSwitchLabelActive,
                    ]}
                  >
                    {t('courtDetail.photos')} ({galleryUrls.length})
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setMediaMode('VIDEO');
                  }}
                  style={[
                    styles.mediaSwitchItem,
                    mediaMode === 'VIDEO' && styles.mediaSwitchItemActive,
                  ]}
                >
                  <Ionicons
                    name="videocam-outline"
                    size={13}
                    color={mediaMode === 'VIDEO' ? COLORS.forestDark : COLORS.mint}
                  />
                  <Text
                    style={[
                      styles.mediaSwitchLabel,
                      mediaMode === 'VIDEO' && styles.mediaSwitchLabelActive,
                    ]}
                  >
                    {t('courtDetail.liveVideo')}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => onOpenChat(listing)}
                hitSlop={8}
                style={({ pressed }) => [styles.glassCircleBtn, pressed && styles.pressed]}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={18} color={COLORS.mint} />
              </Pressable>
            </View>
          </SafeAreaView>

          {/* Hero Bottom Metadata Badges */}
          <View style={styles.heroBottomBadges} pointerEvents="none">
            <View style={styles.sportTagPill}>
              <Ionicons name="shield-checkmark" size={12} color={COLORS.mint} />
              <Text style={styles.sportTagText}>
                {listing.sportName} • {listing.slotMinutes} {t('courtDetail.minPerSlot')}
              </Text>
            </View>

            {mediaMode === 'PHOTOS' ? (
              <View style={styles.slideCountPill}>
                <Text style={styles.slideCountText}>
                  {Math.min(activeSlide + 1, galleryUrls.length)} / {galleryUrls.length}
                </Text>
              </View>
            ) : (
              <View style={styles.slideCountPill}>
                <PulseDot color={COLORS.mint} size={5} />
                <Text style={styles.slideCountText}>
                  {t('courtDetail.hdStandard')}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* 2. Overlapping Rounded Content Sheet */}
        <View style={styles.sheetBody}>
          {/* Venue Identity & Dynamic Price Quote Card */}
          <FadeSlideIn delay={40}>
            <View style={styles.identityCard}>
              <View style={styles.eyebrowRow}>
                <View style={styles.verifiedPill}>
                  <Ionicons name={listing.provider.verified ? "checkmark-circle" : "business-outline"} size={12} color={COLORS.forest} />
                  <Text style={styles.verifiedPillText}>{listing.provider.providerName}</Text>
                </View>
                <View style={styles.ratingBadge}>
                  <Ionicons name="star" size={12} color="#F59E0B" />
                  <Text style={styles.ratingBadgeText}>{formatRating(listing.rating)}</Text>
                </View>
              </View>

              <Text style={styles.courtTitle}>{listing.groupName}</Text>

              <View style={styles.addressRow}>
                <Ionicons name="location-outline" size={15} color={COLORS.forest} />
                <Text style={styles.addressText}>
                  {listing.venueName} • {listing.venueAddress}
                </Text>
              </View>

              {listing.description ? (
                <Text style={styles.descText} numberOfLines={3}>
                  {listing.description}
                </Text>
              ) : null}

              {specItems.length > 0 ? (
                <View style={styles.specChipsWrap}>
                  {specItems.map((spec, idx) => (
                    <View key={`${spec}-${idx}`} style={styles.specChip}>
                      <Text style={styles.specChipText}>{spec}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {/* Court Format & Player Capacity Breakdown */}
              {(() => {
                const declared = listing.playProfile?.configured ? listing.playProfile.formats : [];
                const stdList = formatsForSport(listing.sportCode);
                const langCode = isEn ? 'en' : 'vi';
                if (!declared.length && !stdList.length) return null;
                return (
                  <View style={styles.capacityCard}>
                    <View style={styles.capacityHeaderRow}>
                      <Ionicons name="people-outline" size={14} color={COLORS.forest} />
                      <Text style={styles.capacityTitle}>{t('courtDetail.formatSectionTitle')}</Text>
                    </View>
                    <View style={styles.capacityBadgesWrap}>
                      {declared.length > 0
                        ? declared.map((f) => (
                            <View key={f.code} style={styles.capacityDeclaredChip}>
                              <Text style={styles.capacityDeclaredText}>
                                {courtFormatLabel(f, langCode)} · {t('courts.sideAndTotal', { side: f.playersPerSide, total: f.simultaneousPlayers })}
                              </Text>
                            </View>
                          ))
                        : stdList.map((f) => (
                            <View key={f.code} style={styles.capacityStdChip}>
                              <Text style={styles.capacityStdText}>
                                {sportFormatBriefLabel(f, langCode)}
                              </Text>
                            </View>
                          ))}
                    </View>
                    <Text style={styles.capacityHint}>
                      {declared.length > 0
                        ? t('courtDetail.formatDeclaredHint')
                        : t('courtDetail.formatUndeclaredHint', { sport: listing.sportName })}
                    </Text>
                  </View>
                );
              })()}

              {/* Embedded Emerald Dynamic Price Lock Banner */}
              <LinearGradient
                colors={['#15402B', '#0B2317']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.priceBanner}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.priceLabel}>
                    {t('courtDetail.frozenRateLabel')}
                  </Text>
                  {quoteLoading ? (
                    <ActivityIndicator
                      color={COLORS.mint}
                      style={{ alignSelf: 'flex-start', marginVertical: 4 }}
                    />
                  ) : (
                    <AnimatedPriceText
                      value={effectivePrice}
                      formatter={formatVnd}
                      style={styles.priceValue}
                    />
                  )}
                  {activeQuote?.audit ? (
                    <Text style={styles.auditHint}>
                      {t('courtDetail.occupancy')}{' '}
                      {Math.round(activeQuote.audit.occupancyPercentage)}% • {t('courtDetail.multiplierLabel')}
                      {activeQuote.audit.matrixMultiplier.toFixed(2)}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.lockRightCol}>
                  <View style={styles.lockBadge}>
                    {activeQuote ? (
                      <PulseDot color="#16A34A" size={5} />
                    ) : (
                      <Ionicons name="lock-closed" size={11} color={COLORS.forestDark} />
                    )}
                    <Text style={styles.lockBadgeText}>
                      {activeQuote
                        ? t('courtDetail.priceLocked', { time: countdownLabel })
                        : t('courtDetail.pickSlot')}
                    </Text>
                  </View>
                  <Text style={styles.depositHint}>
                    {listing.depositPercent > 0
                      ? t('courtDetail.depositLine', { pct: listing.depositPercent, amount: formatVnd(depositAmount) })
                      : t('courtDetail.payAtVenueLine', { amount: formatVnd(effectivePrice) })}
                  </Text>
                </View>
              </LinearGradient>

              {quoteError ? <Text style={styles.errorText}>{quoteError}</Text> : null}
            </View>
          </FadeSlideIn>

          {/* Step 1: Date, Duration & Time Slot Picker */}
          <View style={styles.sectionCard}>
            <View style={styles.stepHeader}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepBadgeText}>1</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>
                  {t('courtDetail.chooseTitle')}
                </Text>
                <Text style={styles.sectionSub}>
                  {t('courtDetail.chooseHint')}
                </Text>
              </View>
            </View>

            {/* 7-Day Date Strip */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {dateChoices.map((d) => (
                <PillChip
                  key={d.iso}
                  label={d.label}
                  icon="calendar-outline"
                  active={selectedDateIso === d.iso}
                  onPress={() => setSelectedDateIso(d.iso)}
                />
              ))}
            </ScrollView>

            {/* Consecutive Slot Duration Strip */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {[1, 2, 3]
                .filter((cnt) => cnt <= Math.max(1, listing.maxDurationHours ?? 3))
                .map((cnt) => (
                  <PillChip
                    key={cnt}
                    label={t('courtDetail.durationOption', { count: cnt, mins: cnt * listing.slotMinutes })}
                    icon="time-outline"
                    active={activeDurationSlots === cnt}
                    onPress={() => handleDurationChange(cnt)}
                  />
                ))}
            </ScrollView>

            {slotsLoading ? (
              <ActivityIndicator color={COLORS.forest} style={{ paddingVertical: 8 }} />
            ) : visibleSlots.length === 0 ? (
              <Text style={styles.emptySlots}>
                {t('courtDetail.noSlots')}
              </Text>
            ) : (
              <View style={styles.slotsStack}>
                {visibleSlots.map((slot) => (
                  <SlotPill
                    key={slot.slotStart}
                    slot={slot}
                    selected={slot.slotStart === activeSlotStart}
                    onPress={() => onSelectSlot(listing, slot.slotStart, activeDurationSlots)}
                  />
                ))}
              </View>
            )}
          </View>

          {/* Step 2: Interactive Floor Plan */}
          <View style={styles.sectionCard}>
            <View style={styles.stepHeader}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepBadgeText}>2</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>
                  {t('courtDetail.floorMapTitle')}
                </Text>
                <Text style={styles.sectionSub}>
                  {selectedUnit
                    ? t('courtDetail.selectedUnit', { unit: selectedUnit.unitNumber })
                    : t('courtDetail.autoAssignHint')}
                </Text>
              </View>
            </View>

            <CourtFloorPlanView
              availability={courtAvailability}
              loading={availabilityLoading}
              selectedUnitId={selectedUnit?.id ?? null}
              onSelectUnit={onSelectUnit}
            />
          </View>

          {/* Verified Player Reviews + Composer */}
          {(reviews.length > 0 || eligibleReviews.length > 0) ? (
            <View style={styles.sectionCard}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="star" size={12} color="#D97706" />
                </View>
                <Text style={styles.sectionTitle}>
                  {t('courtDetail.reviewsTitle')}
                </Text>
              </View>

              {eligibleReviews.length > 0 ? (
                <View style={styles.reviewComposer}>
                  <Text style={styles.reviewComposerLabel}>
                    {t('courtDetail.writeReviewFor', { unit: eligibleReviews[0].unitNumber })}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Pressable key={star} onPress={() => setReviewRating(star)} hitSlop={6}>
                        <Ionicons
                          name={star <= reviewRating ? 'star' : 'star-outline'}
                          size={22}
                          color="#F59E0B"
                        />
                      </Pressable>
                    ))}
                  </View>
                  <TextInput
                    value={reviewComment}
                    onChangeText={setReviewComment}
                    placeholder={t('courtDetail.reviewPlaceholder')}
                    placeholderTextColor={COLORS.subtleText}
                    multiline
                    style={styles.reviewInput}
                  />
                  <PrimaryButton
                    label={
                      reviewSubmitting
                        ? t('courtDetail.submittingReview')
                        : t('courtDetail.submitReview')
                    }
                    icon="send-outline"
                    onPress={() => void handleSubmitReview()}
                    variant="forest"
                    compact
                    disabled={reviewSubmitting}
                  />
                </View>
              ) : null}

              {reviewNotice ? <Text style={styles.reviewNotice}>{reviewNotice}</Text> : null}

              {reviews.map((rev) => (
                <View key={rev.id} style={styles.reviewRow}>
                  <View style={styles.reviewTop}>
                    <Text style={styles.reviewAuthor}>{rev.authorName}</Text>
                    <Text style={styles.reviewStars}>
                      {formatReviewStars(rev.rating)}
                    </Text>
                  </View>
                  {rev.comment ? <Text style={styles.reviewComment}>{rev.comment}</Text> : null}
                  {rev.lessorReply ? (
                    <View style={styles.replyBox}>
                      <Text style={styles.replyLabel}>
                        {t('courtDetail.partnerResponse')}
                      </Text>
                      <Text style={styles.replyBody}>{rev.lessorReply}</Text>
                    </View>
                  ) : null}
                  <View style={styles.reviewFooter}>
                    <Text style={styles.reviewTime}>{formatDateTimeVi(rev.createdAt)}</Text>
                    <Pressable
                      onPress={() => void handleToggleHelpful(rev.id)}
                      style={styles.helpfulBtn}
                    >
                      <Ionicons
                        name={rev.viewerHelpful ? 'thumbs-up' : 'thumbs-up-outline'}
                        size={12}
                        color={rev.viewerHelpful ? COLORS.forest : COLORS.muted}
                      />
                      <Text
                        style={[
                          styles.helpfulText,
                          rev.viewerHelpful && { color: COLORS.forest },
                        ]}
                      >
                        {t('courtDetail.helpful')} ({rev.helpfulCount ?? 0})
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {/* Lessor Storefront Card */}
          <View style={styles.lessorCard}>
            <View style={styles.lessorHeader}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{getInitials(listing.provider.providerName)}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name={listing.provider.verified ? 'shield-checkmark' : 'business-outline'} size={13} color={COLORS.forest} />
                  <Text style={styles.lessorTag}>
                    {t(listing.provider.verified ? 'courtDetail.verifiedPartner' : 'lessorHeader.partner')}
                  </Text>
                </View>
                <Text style={styles.lessorName}>{listing.provider.providerName}</Text>
                <Text style={styles.lessorStats}>
                  {listing.provider.totalManagedCourts} {t('courtDetail.courtsManaged')} •{' '}
                  {t('courtDetail.responseLabel')} {listing.provider.responseRatePct == null ? '—' : `${listing.provider.responseRatePct}%`}
                </Text>
              </View>
            </View>

            <View style={styles.lessorBtns}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label={t('courtDetail.chatVenue')}
                  icon="chatbubble-ellipses-outline"
                  onPress={() => onOpenChat(listing)}
                  variant="outline"
                  compact
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label={t('courtDetail.storefront')}
                  trailingIcon="chevron-forward"
                  onPress={() => onOpenLessorShop(listing.provider.providerId)}
                  variant="forest"
                  compact
                />
              </View>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* 3. Balanced Sticky Bottom Checkout Dock */}
      <SafeAreaView edges={['bottom']} style={styles.bottomBar}>
        <View style={styles.bottomRow}>
          <View style={{ flex: 1, gap: 1 }}>
            <AnimatedPriceText
              value={listing.depositPercent > 0 ? depositAmount : effectivePrice}
              formatter={formatVnd}
              style={styles.bottomPrice}
            />
            <Text style={styles.bottomLabel} numberOfLines={1}>
              {selectedUnit ? `${selectedUnit.unitNumber} • ` : ''}
              {listing.depositPercent > 0
                ? t('courtDetail.depositSummary', { pct: listing.depositPercent, amount: formatVnd(effectivePrice) })
                : t('courtDetail.payAtVenue')}
            </Text>
          </View>
          <View style={{ flex: 1.15 }}>
            <PrimaryButton
              label={t('courtDetail.holdAndCheckout')}
              trailingIcon="arrow-forward"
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
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 32 },
  heroStage: {
    width: '100%',
    height: HERO_MEDIA_HEIGHT,
    backgroundColor: COLORS.forestDark,
    position: 'relative',
  },
  heroMediaFill: {
    width: '100%',
    height: HERO_MEDIA_HEIGHT,
  },
  heroImage: {
    width: SCREEN_WIDTH,
    height: HERO_MEDIA_HEIGHT,
  },
  heroScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  heroTopOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  heroTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xs + 2,
    gap: SPACING.sm,
  },
  glassCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(10, 26, 18, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaSwitchTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(10, 26, 18, 0.68)',
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    padding: 3,
    gap: 3,
  },
  mediaSwitchItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  mediaSwitchItemActive: {
    backgroundColor: COLORS.mint,
  },
  mediaSwitchLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.white,
  },
  mediaSwitchLabelActive: {
    color: COLORS.forestDark,
    fontWeight: '800',
  },
  pressed: { opacity: 0.8 },
  heroBottomBadges: {
    position: 'absolute',
    left: SPACING.lg,
    right: SPACING.lg,
    bottom: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sportTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(10, 28, 19, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(231, 247, 212, 0.28)',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  sportTagText: { fontSize: 11.5, fontWeight: '800', color: COLORS.mint },
  slideCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.76)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  slideCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.white,
    fontVariant: ['tabular-nums'],
  },
  sheetBody: {
    marginTop: -22,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: COLORS.canvas,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    gap: SPACING.md + 2,
  },
  identityCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    ...(SHADOWS.card as object),
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.forestSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    flexShrink: 1,
  },
  verifiedPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.forest,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  ratingBadgeText: { fontSize: 12, fontWeight: '800', color: '#92400E' },
  courtTitle: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: -0.3,
  },
  addressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  addressText: { fontSize: 13, lineHeight: 18, color: COLORS.bodyInk, flex: 1 },
  descText: { fontSize: 12.5, color: COLORS.muted, lineHeight: 18 },
  specChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 2 },
  specChip: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  specChipText: { fontSize: 11, fontWeight: '600', color: COLORS.bodyInk },
  capacityCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: '#DCE7E0',
    backgroundColor: '#F5F9F6',
    padding: SPACING.sm + 4,
    gap: 6,
  },
  capacityHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  capacityTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.forest,
  },
  capacityBadgesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  capacityDeclaredChip: {
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: '#CBE3D3',
    backgroundColor: COLORS.white,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  capacityDeclaredText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.forest,
  },
  capacityStdChip: {
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  capacityStdText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.bodyInk,
  },
  capacityHint: {
    fontSize: 11,
    color: COLORS.muted,
    lineHeight: 15,
  },
  priceBanner: {
    marginTop: 4,
    borderRadius: RADII.xl,
    padding: SPACING.md + 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  priceLabel: { fontSize: 11, color: 'rgba(255,255,255,0.78)', fontWeight: '600' },
  priceValue: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.mint,
    fontVariant: ['tabular-nums'],
  },
  auditHint: { fontSize: 10.5, color: 'rgba(255,255,255,0.72)', marginTop: 1 },
  lockRightCol: { alignItems: 'flex-end', gap: 5, flexShrink: 1 },
  lockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  lockBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.forestDark,
    fontVariant: ['tabular-nums'],
  },
  depositHint: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.9)',
    fontWeight: '600',
    textAlign: 'right',
  },
  errorText: { fontSize: 12, color: COLORS.danger, fontWeight: '600' },
  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
    ...(SHADOWS.soft as object),
  },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm + 2 },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: { fontSize: 12, fontWeight: '800', color: COLORS.mint },
  sectionTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink },
  sectionSub: { fontSize: 11.5, color: COLORS.muted, marginTop: 1 },
  emptySlots: { fontSize: 13, color: COLORS.muted },
  slotsStack: { gap: SPACING.sm },
  reviewComposer: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  reviewComposerLabel: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  reviewInput: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    minHeight: 62,
    textAlignVertical: 'top',
    fontSize: 13,
    color: COLORS.ink,
  },
  reviewNotice: { fontSize: 12, fontWeight: '700', color: COLORS.forest },
  reviewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  helpfulBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  helpfulText: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  reviewRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    paddingTop: SPACING.sm + 2,
    gap: 4,
  },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewAuthor: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  reviewStars: { fontSize: 12, color: '#D97706' },
  reviewComment: { fontSize: 12.5, color: COLORS.bodyInk, lineHeight: 18 },
  replyBox: {
    backgroundColor: COLORS.forestSoft,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    marginTop: 2,
  },
  replyLabel: { fontSize: 11, fontWeight: '800', color: COLORS.forest },
  replyBody: { fontSize: 12, color: COLORS.bodyInk, marginTop: 1 },
  reviewTime: { fontSize: 10.5, color: COLORS.subtleText },
  lessorCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
    ...(SHADOWS.soft as object),
  },
  lessorHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  avatar: {
    width: 46,
    height: 46,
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
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm + 3,
    paddingBottom: SPACING.xs + 2,
  },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  bottomPrice: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.forest,
    fontVariant: ['tabular-nums'],
  },
  bottomLabel: { fontSize: 11, color: COLORS.muted, fontWeight: '600' },
});
