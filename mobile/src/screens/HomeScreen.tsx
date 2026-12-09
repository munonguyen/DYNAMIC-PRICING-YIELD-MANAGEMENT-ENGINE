import React, { useMemo, useState } from 'react';
import {
  Image,
  ImageBackground,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { IoniconName } from '@/constants/navigation';
import type { PublishedListing, RoleCode, SportTypeItem, VenueProviderInfo } from '@/types/domain';
import { resolveMediaUrl } from '@/services/apiClient';
import { AmbientVideoBox } from '@/components/common/AmbientVideoBox';
import {
  FadeSlideIn,
  PulseDot,
  ShimmerBlock,
  SpringPressable,
  triggerHaptic,
} from '@/components/common/MotionPrimitives';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatCompactCount, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
import { PillChip } from '@/components/common/PillChip';
import { CourtCard } from '@/components/courts/CourtCard';

interface HomeScreenProps {
  sports: SportTypeItem[];
  listings: PublishedListing[];
  loading: boolean;
  backendError: string | null;
  activeRole: RoleCode;
  isAuthenticated: boolean;
  onRefresh: () => void;
  onBrowseSport: (sportCode: string) => void;
  onOpenCourt: (listing: PublishedListing, preferredSlotStart?: string) => void;
  onOpenLessorShop: (providerId: string) => void;
  onOpenCommunity?: () => void;
  onOpenPricingStudio?: () => void;
  onOpenPortal: () => void;
}

interface HeroChapter {
  sportCode: string;
  labelKey: string;
  thumb: string;
  startSec: number;
}

const HERO_CHAPTERS: HeroChapter[] = [
  {
    sportCode: 'TENNIS',
    labelKey: 'home.chapters.TENNIS',
    thumb: '/images/sport-tennis-sunny.jpg',
    startSec: 0,
  },
  {
    sportCode: 'FOOTBALL',
    labelKey: 'home.chapters.FOOTBALL',
    thumb: '/images/sport-football-pitch.jpg',
    startSec: 4.0,
  },
  {
    sportCode: 'BASKETBALL',
    labelKey: 'home.chapters.BASKETBALL',
    thumb: '/images/sport-basketball-ocean.jpg',
    startSec: 8.5,
  },
  {
    sportCode: 'PICKLEBALL',
    labelKey: 'home.chapters.ALL',
    thumb: '/images/sport-complex-aerial.jpg',
    startSec: 12.25,
  },
];

interface SportVideoSpotlight {
  code: 'PICKLEBALL' | 'FOOTBALL' | 'BADMINTON' | 'TENNIS' | 'BASKETBALL';
  idx: string;
  standard: string;
  mp4: string;
  poster: string;
}

const SPORT_SPOTLIGHTS: SportVideoSpotlight[] = [
  {
    code: 'PICKLEBALL',
    idx: '01',
    standard: 'USAPA Tournament Spec',
    mp4: '/videos/showcase-pickleball.mp4',
    poster: '/images/court-pickleball-padel.jpg',
  },
  {
    code: 'FOOTBALL',
    idx: '02',
    standard: 'FIFA Quality Turf',
    mp4: '/videos/showcase-football.mp4',
    poster: '/images/sport-football-pitch.jpg',
  },
  {
    code: 'BADMINTON',
    idx: '03',
    standard: 'BWF Grade Floor',
    mp4: '/videos/showcase-badminton.mp4',
    poster: '/images/court-badminton-arena.jpg',
  },
  {
    code: 'TENNIS',
    idx: '04',
    standard: 'ITF Pace Category 3',
    mp4: '/videos/showcase-tennis.mp4',
    poster: '/images/sport-tennis-sunny.jpg',
  },
  {
    code: 'BASKETBALL',
    idx: '05',
    standard: 'FIBA Pro Maple',
    mp4: '/videos/showcase-basketball.mp4',
    poster: '/images/sport-basketball-ocean.jpg',
  },
];

const SPORT_META: Record<string, { icon: IoniconName; photo: string }> = {
  PICKLEBALL: { icon: 'tennisball', photo: '/images/real-pickleball-outdoor.jpg' },
  TENNIS: { icon: 'tennisball-outline', photo: '/images/court-tennis-pro.jpg' },
  FOOTBALL: { icon: 'football-outline', photo: '/images/real-football-night-turf.jpg' },
  BADMINTON: { icon: 'flash-outline', photo: '/images/real-badminton-indoor.jpg' },
  BASKETBALL: { icon: 'basketball-outline', photo: '/images/real-basketball-indoor.jpg' },
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  sports,
  listings,
  loading,
  backendError,
  activeRole,
  isAuthenticated,
  onRefresh,
  onBrowseSport,
  onOpenCourt,
  onOpenLessorShop,
  onOpenCommunity,
  onOpenPricingStudio,
  onOpenPortal,
}) => {
  const { t } = useTranslation();

  const [chapterIdx, setChapterIdx] = useState(0);
  const [heroSeekSec, setHeroSeekSec] = useState<number | null>(null);
  const [spotlightIdx, setSpotlightIdx] = useState(0);

  const activeSpotlight = SPORT_SPOTLIGHTS[spotlightIdx] ?? SPORT_SPOTLIGHTS[0];

  const providers = useMemo(() => {
    const map = new Map<string, VenueProviderInfo>();
    listings.forEach((l) => {
      if (l.provider && !map.has(l.provider.providerId)) {
        map.set(l.provider.providerId, l.provider);
      }
    });
    return Array.from(map.values());
  }, [listings]);

  const totalPhysicalUnits = useMemo(
    () =>
      listings.reduce(
        (sum, l) => sum + (l.totalUnits ?? l.provider?.totalManagedCourts ?? 4),
        0
      ),
    [listings]
  );

  const openSlotCount = useMemo(
    () =>
      listings.reduce(
        (sum, l) => sum + l.upcomingSlots.filter((s) => s.availableCourts > 0).length,
        0
      ),
    [listings]
  );

  const isInternal = isAuthenticated && activeRole !== 'USER';

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={COLORS.forest} />
      }
    >
      {/* 1. Floating Concierge Search Pill (Airbnb / Playtomic Mobile UX Pattern) */}
      <FadeSlideIn delay={15}>
        <SpringPressable
          onPress={() => onBrowseSport('ALL')}
          scaleTo={0.985}
          haptic="selection"
          style={styles.searchCapsule}
        >
          <View style={styles.searchIconCircle}>
            <Ionicons name="search" size={16} color={COLORS.forest} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.searchMainText} numberOfLines={1}>
              {t('home.searchTitle')}
            </Text>
            <Text style={styles.searchSubText} numberOfLines={1}>
              {t('home.searchSubtitle')}
            </Text>
          </View>
          <View style={styles.tuneCircle}>
            <Ionicons name="options-outline" size={15} color={COLORS.ink} />
          </View>
        </SpringPressable>
      </FadeSlideIn>

      {backendError ? (
        <View style={styles.errorBanner}>
          <View style={styles.errorHeader}>
            <Ionicons name="cloud-offline-outline" size={18} color={COLORS.danger} />
            <Text style={styles.errorTitle}>{t('home.backendErrorTitle')}</Text>
          </View>
          <Text style={styles.errorBody}>{backendError}</Text>
          <PrimaryButton
            label={t('home.retryBtn')}
            icon="refresh"
            onPress={onRefresh}
            variant="coral"
            compact
          />
        </View>
      ) : null}

      {/* 2. Clean Cinema-First Live Hero Video (60% breathing room for video + crisp typography) */}
      <FadeSlideIn delay={60}>
        <View style={{ gap: 10 }}>
          <AmbientVideoBox
            mp4Uri={resolveMediaUrl('/videos/hero-multisport.mp4')}
            posterUri={resolveMediaUrl('/videos/hero-poster.jpg')}
            seekToSec={heroSeekSec}
            showPlayToggle
            style={styles.heroVideoShell}
          >
            <LinearGradient
              colors={['rgba(6,24,17,0.48)', 'rgba(6,24,17,0.12)', 'rgba(5,19,13,0.92)']}
              locations={[0, 0.45, 1]}
              style={styles.heroContent}
            >
              <View style={styles.heroLivePill}>
                <PulseDot color="#4ADE80" size={6} />
                <Text style={styles.heroLiveText}>
                  {t('home.unitsReady', { count: totalPhysicalUnits || 48 })}
                </Text>
              </View>

              <View style={styles.heroBottomStack}>
                <View style={{ gap: 4 }}>
                  <Text style={styles.heroTitle}>
                    {t('home.heroHeadline1')}
                    <Text style={{ color: COLORS.mint }}>
                      {t('home.heroHeadline2')}
                    </Text>
                  </Text>
                  <Text style={styles.heroSub} numberOfLines={2}>
                    {t('home.heroBody')}
                  </Text>
                </View>

                <View style={styles.heroActions}>
                  <View style={{ flex: 1.35 }}>
                    <PrimaryButton
                      label={t('home.bookNow')}
                      trailingIcon="arrow-forward"
                      onPress={() => onBrowseSport(HERO_CHAPTERS[chapterIdx]?.sportCode || 'ALL')}
                      variant="mint"
                      compact
                    />
                  </View>
                  {isInternal ? (
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('home.rolePortalBtn', { role: activeRole })}
                        icon="shield-checkmark-outline"
                        onPress={onOpenPortal}
                        variant="coral"
                        compact
                      />
                    </View>
                  ) : onOpenPricingStudio ? (
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        label={t('home.dynamicYield')}
                        icon="pulse-outline"
                        onPress={onOpenPricingStudio}
                        variant="coral"
                        compact
                      />
                    </View>
                  ) : null}
                </View>
              </View>
            </LinearGradient>
          </AmbientVideoBox>

          {/* Interactive Video Chapter Strip cleanly placed right under hero video */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.bleedScroll}
            contentContainerStyle={[styles.bleedContent, styles.chapterRow]}
          >
            {HERO_CHAPTERS.map((ch, idx) => {
              const active = idx === chapterIdx;
              return (
                <Pressable
                  key={ch.sportCode}
                  onPress={() => {
                    triggerHaptic('selection');
                    setChapterIdx(idx);
                    setHeroSeekSec(ch.startSec + idx * 0.001);
                  }}
                  style={[styles.chapterChip, active && styles.chapterChipActive]}
                >
                  <Image
                    source={{ uri: resolveMediaUrl(ch.thumb, ch.sportCode) }}
                    style={styles.chapterThumb}
                  />
                  <Text
                    style={[
                      styles.chapterText,
                      active && styles.chapterTextActive,
                    ]}
                  >
                    {t(ch.labelKey)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* 3-Card Live Telemetry Bento Strip */}
          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statNumber}>{listings.length || '5'}</Text>
              <Text style={styles.statCaption}>{t('home.statClusters')}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statNumber}>{openSlotCount || '24'}</Text>
              <Text style={styles.statCaption}>{t('home.statOpenSlots')}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statNumber}>10m</Text>
              <Text style={styles.statCaption}>{t('home.statHmacLock')}</Text>
            </View>
          </View>
        </View>
      </FadeSlideIn>

      {/* 3. Edge-to-Edge Sport Categories Carousel */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionEyebrow}>
              {t('home.discoverBySport')}
            </Text>
            <Text style={styles.sectionTitle}>{t('home.sportsTitle')}</Text>
          </View>
          <Text style={styles.sectionMeta}>{t('home.sportsCount', { count: sports.length })}</Text>
        </View>

        {loading && sports.length === 0 ? (
          <View style={{ flexDirection: 'row', gap: SPACING.sm + 2 }}>
            <ShimmerBlock height={116} style={{ flex: 1 }} />
            <ShimmerBlock height={116} style={{ flex: 1 }} />
            <ShimmerBlock height={116} style={{ flex: 1 }} />
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.bleedScroll}
            contentContainerStyle={styles.bleedContent}
          >
            {sports.map((sp) => {
              const meta = SPORT_META[sp.code] || {
                icon: 'trophy-outline' as IoniconName,
                photo: '/images/sport-complex-aerial.jpg',
              };
              const count = listings.filter((l) => l.sportCode === sp.code).length;
              return (
                <SpringPressable
                  key={sp.code}
                  onPress={() => onBrowseSport(sp.code)}
                  scaleTo={0.95}
                  haptic="selection"
                  style={styles.sportTile}
                >
                  <ImageBackground
                    source={{ uri: resolveMediaUrl(meta.photo, sp.code) }}
                    style={styles.sportPhoto}
                    imageStyle={styles.sportPhotoImg}
                  >
                    <LinearGradient
                      colors={['rgba(11,34,23,0.05)', 'rgba(11,34,23,0.72)']}
                      style={styles.sportPhotoScrim}
                    >
                      <View style={styles.sportIconCircle}>
                        <Ionicons name={meta.icon} size={14} color={COLORS.mint} />
                      </View>
                    </LinearGradient>
                  </ImageBackground>
                  <View style={styles.sportTileBody}>
                    <Text style={styles.sportName} numberOfLines={1}>
                      {sp.name}
                    </Text>
                    <Text style={styles.sportSub}>
                      {count > 0
                        ? t('home.clustersCount', { count })
                        : t('home.openForBooking')}
                    </Text>
                  </View>
                </SpringPressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* 4. Featured Courts Ready to Book */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionEyebrow}>
              {t('home.instantBooking')}
            </Text>
            <Text style={styles.sectionTitle}>{t('home.featuredTitle')}</Text>
          </View>
          <Pressable
            onPress={() => {
              triggerHaptic('selection');
              onBrowseSport('ALL');
            }}
            hitSlop={8}
          >
            <Text style={styles.seeAll}>{t('home.seeAllCount', { count: listings.length })}</Text>
          </Pressable>
        </View>

        {loading && listings.length === 0 ? (
          <View style={styles.courtsList}>
            <ShimmerBlock height={290} />
            <ShimmerBlock height={290} />
          </View>
        ) : listings.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="calendar-clear-outline" size={26} color={COLORS.muted} />
            <Text style={styles.emptyText}>{t('home.emptyListings')}</Text>
          </View>
        ) : (
          <View style={styles.courtsList}>
            {listings.slice(0, 4).map((listing) => (
              <CourtCard
                key={listing.groupId}
                listing={listing}
                onPressCourt={onOpenCourt}
                onPressLessor={onOpenLessorShop}
              />
            ))}
          </View>
        )}
      </View>

      {/* 5. Interactive 5-Sport Video Spotlight (Matches Web HomeShowcaseSections.tsx!) */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionEyebrow}>
              {t('home.showcaseEyebrow')}
            </Text>
            <Text style={styles.sectionTitle}>
              {t('home.showcaseSubtitle')}
            </Text>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.bleedScroll}
          contentContainerStyle={styles.bleedContent}
        >
          {SPORT_SPOTLIGHTS.map((sp, idx) => (
            <PillChip
              key={sp.code}
              label={`${sp.idx} · ${t(`home.spotlights.${sp.code}.short`)}`}
              active={spotlightIdx === idx}
              onPress={() => setSpotlightIdx(idx)}
            />
          ))}
        </ScrollView>

        <View style={styles.spotlightCard}>
          <AmbientVideoBox
            key={activeSpotlight.code}
            mp4Uri={resolveMediaUrl(activeSpotlight.mp4)}
            posterUri={resolveMediaUrl(activeSpotlight.poster, activeSpotlight.code)}
            showPlayToggle
            style={styles.spotlightVideo}
          >
            <LinearGradient
              colors={['rgba(11,34,23,0.45)', 'transparent', 'rgba(11,34,23,0.88)']}
              locations={[0, 0.45, 1]}
              style={styles.spotlightScrim}
            >
              <View style={styles.standardBadge}>
                <Ionicons name="ribbon-outline" size={12} color={COLORS.mint} />
                <Text style={styles.standardBadgeText}>{activeSpotlight.standard}</Text>
              </View>

              <View style={{ gap: 3 }}>
                <Text style={styles.spotlightTitle}>
                  {t(`home.spotlights.${activeSpotlight.code}.title`)}
                </Text>
                <Text style={styles.spotlightTagline} numberOfLines={2}>
                  {t(`home.spotlights.${activeSpotlight.code}.tagline`)}
                </Text>
              </View>
            </LinearGradient>
          </AmbientVideoBox>

          <View style={styles.spotlightSpecGrid}>
            <View style={styles.specBox}>
              <Text style={styles.specLabel}>{t('home.specSurface')}</Text>
              <Text style={styles.specValue} numberOfLines={2}>
                {t(`home.spotlights.${activeSpotlight.code}.surface`)}
              </Text>
            </View>
            <View style={styles.specBox}>
              <Text style={styles.specLabel}>{t('home.specLighting')}</Text>
              <Text style={styles.specValue} numberOfLines={2}>
                {t(`home.spotlights.${activeSpotlight.code}.lighting`)}
              </Text>
            </View>
          </View>

          <View style={{ paddingHorizontal: SPACING.md + 2, paddingBottom: SPACING.md + 2 }}>
            <PrimaryButton
              label={t('home.viewSportCourts', {
                sport: t(`home.spotlights.${activeSpotlight.code}.short`),
              })}
              trailingIcon="arrow-forward"
              onPress={() => onBrowseSport(activeSpotlight.code)}
              variant="forest"
              compact
            />
          </View>
        </View>
      </View>

      {/* 6. Verified Partner Storefronts (Snapping Horizontal Carousel) */}
      {providers.length > 0 ? (
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionEyebrow}>
                {t('home.verifiedOperators')}
              </Text>
              <Text style={styles.sectionTitle}>{t('home.lessorsTitle')}</Text>
            </View>
            <Text style={styles.sectionMeta}>
              {t('home.venuesCount', { count: providers.length })}
            </Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={254}
            style={styles.bleedScroll}
            contentContainerStyle={styles.bleedContent}
          >
            {providers.map((prov) => (
              <SpringPressable
                key={prov.providerId}
                onPress={() => onOpenLessorShop(prov.providerId)}
                scaleTo={0.97}
                haptic="selection"
                style={styles.lessorCard}
              >
                <View style={styles.lessorTop}>
                  <View style={styles.lessorBadgeWrap}>
                    <Ionicons name="checkmark-circle" size={12} color={COLORS.mintInk} />
                    <Text style={styles.lessorBadge}>{prov.badge || t('home.partnerBadge')}</Text>
                  </View>
                  <Text style={styles.lessorRate}>
                    {prov.responseRatePct == null ? '—' : t('home.responseRate', { pct: prov.responseRatePct })}
                  </Text>
                </View>

                <Text style={styles.lessorName} numberOfLines={2}>
                  {prov.providerName}
                </Text>

                <View style={styles.lessorMetaRow}>
                  <Ionicons name="grid-outline" size={12} color={COLORS.muted} />
                  <Text style={styles.lessorSub} numberOfLines={1}>
                    {t('home.venueMeta', {
                      courts: prov.totalManagedCourts,
                      followers: prov.followersCount == null ? '—' : formatCompactCount(prov.followersCount),
                    })}
                  </Text>
                </View>

                <View style={styles.lessorFooter}>
                  <Text style={styles.lessorLink}>{t('home.viewShop')}</Text>
                  <Ionicons name="arrow-forward" size={13} color={COLORS.forest} />
                </View>
              </SpringPressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* 7. Live Architecture & Dynamic Yield Video Card (showcase-architecture.mp4) */}
      <View style={styles.archCard}>
        <AmbientVideoBox
          mp4Uri={resolveMediaUrl('/videos/showcase-architecture.mp4')}
          posterUri={resolveMediaUrl('/videos/poster-architecture-live.jpg')}
          showPlayToggle
          style={styles.archVideo}
        >
          <LinearGradient
            colors={['rgba(11,34,23,0.35)', 'rgba(11,34,23,0.92)']}
            style={styles.archOverlay}
          >
            <View style={styles.matrixHeader}>
              <View style={styles.matrixIconBox}>
                <Ionicons name="pulse" size={18} color={COLORS.mint} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.matrixTag}>{t('home.matrixTag')}</Text>
                <Text style={styles.matrixTitle}>{t('home.matrixTitle')}</Text>
              </View>
            </View>

            <Text style={styles.matrixBody}>
              {t('home.matrixBody', {
                min: formatVnd(listings[0]?.minPrice ?? 120000),
                max: formatVnd(listings[0]?.maxPrice ?? 350000),
              })}
            </Text>

            {onOpenCommunity ? (
              <SpringPressable
                onPress={onOpenCommunity}
                haptic="light"
                style={styles.communityLinkRow}
              >
                <Ionicons name="people-outline" size={16} color={COLORS.mint} />
                <Text style={styles.communityLinkText} numberOfLines={1}>
                  {t('home.openCommunityCta')}
                </Text>
                <Ionicons name="chevron-forward" size={15} color={COLORS.mint} />
              </SpringPressable>
            ) : null}
          </LinearGradient>
        </AmbientVideoBox>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: 40,
    gap: 24,
  },
  searchCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: COLORS.white,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingLeft: 8,
    paddingRight: 8,
    paddingVertical: 7,
    ...(SHADOWS.card as object),
  },
  searchIconCircle: {
    width: 38,
    height: 38,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forestSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchMainText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
    letterSpacing: -0.15,
  },
  searchSubText: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 1,
  },
  tuneCircle: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBanner: {
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: SPACING.md + 2,
    gap: SPACING.sm,
  },
  errorHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  errorTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.danger },
  errorBody: { fontSize: 12, color: COLORS.bodyInk, lineHeight: 18 },

  heroVideoShell: {
    height: 312,
    borderRadius: 26,
    ...(SHADOWS.floating as object),
  },
  heroContent: {
    flex: 1,
    padding: SPACING.lg,
    justifyContent: 'space-between',
  },
  heroLivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(11, 34, 23, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(231, 247, 212, 0.28)',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    marginRight: 40,
  },
  heroLiveText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.mint,
    fontVariant: ['tabular-nums'],
  },
  heroBottomStack: {
    gap: 11,
  },
  chapterRow: {
    gap: 8,
  },
  chapterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingLeft: 4,
    paddingRight: 11,
    paddingVertical: 4,
    ...(SHADOWS.soft as object),
  },
  chapterChipActive: {
    backgroundColor: COLORS.forest,
    borderColor: COLORS.forest,
  },
  chapterThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  chapterText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  chapterTextActive: {
    color: COLORS.mint,
  },
  heroTitle: {
    fontSize: 23.5,
    fontWeight: '800',
    lineHeight: 29,
    letterSpacing: -0.5,
    color: COLORS.white,
  },
  heroSub: {
    fontSize: 12,
    lineHeight: 17,
    color: 'rgba(255,255,255,0.84)',
  },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    paddingVertical: 11,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...(SHADOWS.soft as object),
  },
  statCell: { flex: 1, alignItems: 'center', gap: 1 },
  statDivider: {
    width: 1,
    height: 22,
    backgroundColor: COLORS.borderLight,
  },
  statNumber: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.forest,
    fontVariant: ['tabular-nums'],
  },
  statCaption: { fontSize: 10.5, color: COLORS.muted, fontWeight: '600' },
  heroActions: { flexDirection: 'row', gap: SPACING.sm },

  sectionBlock: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  sectionEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: COLORS.forest,
    marginBottom: 2,
  },
  sectionTitle: {
    ...TYPOGRAPHY.screenTitle,
    fontSize: 18,
    color: COLORS.ink,
  },
  sectionMeta: { ...TYPOGRAPHY.caption, color: COLORS.muted },
  seeAll: { ...TYPOGRAPHY.caption, color: COLORS.forest, fontWeight: '800' },

  bleedScroll: {
    marginHorizontal: -SPACING.lg,
  },
  bleedContent: {
    paddingHorizontal: SPACING.lg,
    gap: 10,
  },
  sportTile: {
    width: 114,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    ...(SHADOWS.soft as object),
  },
  sportPhoto: { height: 74, backgroundColor: COLORS.forestDark },
  sportPhotoImg: { width: '100%', height: '100%' },
  sportPhotoScrim: {
    flex: 1,
    padding: 8,
    justifyContent: 'flex-end',
  },
  sportIconCircle: {
    width: 26,
    height: 26,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.forest,
    borderWidth: 1,
    borderColor: 'rgba(231,247,212,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportTileBody: { paddingHorizontal: 10, paddingVertical: 8, gap: 1 },
  sportName: { fontSize: 12.5, fontWeight: '800', color: COLORS.ink },
  sportSub: { fontSize: 10.5, fontWeight: '600', color: COLORS.muted },

  courtsList: { gap: 16 },
  emptyBox: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  emptyText: { fontSize: 13, color: COLORS.muted, textAlign: 'center' },

  spotlightCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    gap: 12,
    ...(SHADOWS.card as object),
  },
  spotlightVideo: {
    height: 214,
  },
  spotlightScrim: {
    flex: 1,
    padding: SPACING.lg,
    justifyContent: 'space-between',
  },
  standardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(11, 34, 23, 0.78)',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderWidth: 1,
    borderColor: 'rgba(231,247,212,0.28)',
  },
  standardBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.mint,
  },
  spotlightTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.white,
    letterSpacing: -0.3,
  },
  spotlightTagline: {
    fontSize: 12,
    lineHeight: 17,
    color: 'rgba(255,255,255,0.86)',
  },
  spotlightSpecGrid: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: SPACING.md + 2,
  },
  specBox: {
    flex: 1,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 10,
    gap: 3,
  },
  specLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: COLORS.muted,
    letterSpacing: 0.6,
  },
  specValue: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
    lineHeight: 16,
  },

  lessorCard: {
    width: 244,
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    gap: 9,
    ...(SHADOWS.card as object),
  },
  lessorTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lessorBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  lessorBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.mintInk,
  },
  lessorRate: { fontSize: 10.5, fontWeight: '700', color: COLORS.muted },
  lessorName: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink, minHeight: 40 },
  lessorMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  lessorSub: { fontSize: 11.5, color: COLORS.muted, flex: 1 },
  lessorFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  lessorLink: { fontSize: 12, fontWeight: '800', color: COLORS.forest },

  archCard: {
    borderRadius: RADII.xxl,
    overflow: 'hidden',
    ...(SHADOWS.floating as object),
  },
  archVideo: {
    minHeight: 224,
  },
  archOverlay: {
    flex: 1,
    padding: SPACING.xl,
    justifyContent: 'space-between',
    gap: 12,
  },
  matrixHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  matrixIconBox: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(231,247,212,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(231,247,212,0.32)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  matrixTag: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.mint,
    letterSpacing: 0.8,
  },
  matrixTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.white },
  matrixBody: { fontSize: 12.5, color: 'rgba(255,255,255,0.86)', lineHeight: 19 },
  communityLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  communityLinkText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.mint,
  },
});
