import React, { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { PublishedListing, RoleCode, SportTypeItem, VenueProviderInfo } from '@/types/domain';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatCompactCount, formatVnd } from '@/utils/formatters';
import { PrimaryButton } from '@/components/common/PrimaryButton';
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
  onOpenCourt: (listing: PublishedListing) => void;
  onOpenLessorShop: (providerId: string) => void;
  onOpenPortal: () => void;
}

const SPORT_ICONS: Record<string, string> = {
  PICKLEBALL: '🏓',
  FOOTBALL: '⚽',
  BADMINTON: '🏸',
  TENNIS: '🎾',
  BASKETBALL: '🏀',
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
  onOpenPortal,
}) => {
  const { t } = useTranslation();
  const providers = useMemo(() => {
    const map = new Map<string, VenueProviderInfo>();
    listings.forEach((l) => {
      if (l.provider && !map.has(l.provider.providerId)) {
        map.set(l.provider.providerId, l.provider);
      }
    });
    return Array.from(map.values());
  }, [listings]);

  const isInternal = isAuthenticated && activeRole !== 'USER';

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} />}
    >
      {backendError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorTitle}>{t('home.backendErrorTitle')}</Text>
          <Text style={styles.errorBody}>{backendError}</Text>
          <PrimaryButton label={t('home.retryBtn')} onPress={onRefresh} variant="coral" compact />
        </View>
      ) : null}

      {/* Hero Banner */}
      <View style={styles.heroCard}>
        <View style={styles.heroBadge}>
          <Text style={styles.heroBadgeText}>{t('home.heroBadge')}</Text>
        </View>
        <Text style={styles.heroTitle}>{t('home.heroTitle')}</Text>
        <Text style={styles.heroSub}>{t('home.heroSub')}</Text>

        <View style={styles.heroActions}>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label={t('home.findCourtsCta')}
              onPress={() => onBrowseSport('ALL')}
              variant="coral"
            />
          </View>
          {isInternal ? (
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label={t('home.rolePortalBtn', { role: activeRole })}
                onPress={onOpenPortal}
                variant="outline"
              />
            </View>
          ) : null}
        </View>
      </View>

      {/* Sport Categories */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t('home.sportsTitle')}</Text>
        <Text style={styles.sectionMeta}>{t('home.sportsCount', { count: sports.length })}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.sportsRow}
      >
        {sports.map((sp) => (
          <Pressable
            key={sp.code}
            onPress={() => onBrowseSport(sp.code)}
            style={styles.sportTile}
          >
            <Text style={styles.sportIcon}>{SPORT_ICONS[sp.code] || '🏟'}</Text>
            <Text style={styles.sportName} numberOfLines={1}>
              {sp.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Verified Lessor Storefronts */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t('home.lessorsTitle')}</Text>
        <Text style={styles.sectionMeta}>{t('home.venuesCount', { count: providers.length })}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.lessorRow}
      >
        {providers.map((prov) => (
          <Pressable
            key={prov.providerId}
            onPress={() => onOpenLessorShop(prov.providerId)}
            style={styles.lessorCard}
          >
            <View style={styles.lessorTop}>
              <Text style={styles.lessorBadge}>{prov.badge || t('home.partnerBadge')}</Text>
              <Text style={styles.lessorRate}>
                {t('home.responseRate', { pct: prov.responseRatePct })}
              </Text>
            </View>
            <Text style={styles.lessorName} numberOfLines={1}>
              {prov.providerName}
            </Text>
            <Text style={styles.lessorSub} numberOfLines={1}>
              {t('home.venueMeta', {
                courts: prov.totalManagedCourts,
                followers: formatCompactCount(prov.followersCount ?? 120),
              })}
            </Text>
            <Text style={styles.lessorLink}>{t('home.viewShop')}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Featured Courts */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t('home.featuredTitle')}</Text>
        <Pressable onPress={() => onBrowseSport('ALL')}>
          <Text style={styles.seeAll}>{t('home.seeAllCount', { count: listings.length })}</Text>
        </Pressable>
      </View>

      {listings.length === 0 && !loading ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>{t('home.emptyListings')}</Text>
        </View>
      ) : (
        <View style={styles.courtsList}>
          {listings.slice(0, 6).map((listing) => (
            <CourtCard
              key={listing.groupId}
              listing={listing}
              onPressCourt={onOpenCourt}
              onPressLessor={onOpenLessorShop}
            />
          ))}
        </View>
      )}

      {/* Dynamic Pricing Matrix Callout */}
      <View style={styles.matrixBanner}>
        <Text style={styles.matrixTag}>{t('home.matrixTag')}</Text>
        <Text style={styles.matrixTitle}>{t('home.matrixTitle')}</Text>
        <Text style={styles.matrixBody}>
          {t('home.matrixBody', {
            min: formatVnd(listings[0]?.minPrice ?? 120000),
            max: formatVnd(listings[0]?.maxPrice ?? 350000),
          })}
        </Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  errorBanner: {
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: SPACING.md,
    gap: SPACING.xs + 2,
  },
  errorTitle: { fontSize: 13, fontWeight: '800', color: COLORS.danger },
  errorBody: { fontSize: 12, color: COLORS.ink, lineHeight: 17 },
  heroCard: {
    backgroundColor: COLORS.forestDark,
    borderRadius: RADII.xxl,
    padding: SPACING.xl,
    gap: SPACING.md,
    ...(SHADOWS.floating as object),
  },
  heroBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(231, 247, 212, 0.16)',
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  heroBadgeText: { fontSize: 10.5, fontWeight: '700', color: COLORS.mint, letterSpacing: 0.6 },
  heroTitle: { ...TYPOGRAPHY.heroTitle, color: COLORS.white },
  heroSub: { ...TYPOGRAPHY.body, color: 'rgba(255,255,255,0.8)' },
  heroActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
  },
  sectionTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  sectionMeta: { ...TYPOGRAPHY.caption, color: COLORS.muted },
  seeAll: { ...TYPOGRAPHY.caption, color: COLORS.sky, fontWeight: '700' },
  sportsRow: { gap: SPACING.sm, paddingVertical: 2 },
  sportTile: {
    width: 88,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    gap: 6,
  },
  sportIcon: { fontSize: 22 },
  sportName: { fontSize: 11.5, fontWeight: '600', color: COLORS.ink },
  lessorRow: { gap: SPACING.md, paddingVertical: 2 },
  lessorCard: {
    width: 220,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 6,
  },
  lessorTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lessorBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.mintInk,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  lessorRate: { fontSize: 10.5, color: COLORS.muted, fontWeight: '600' },
  lessorName: { ...TYPOGRAPHY.cardTitle, color: COLORS.ink, marginTop: 2 },
  lessorSub: { ...TYPOGRAPHY.caption, color: COLORS.muted },
  lessorLink: { fontSize: 11.5, fontWeight: '700', color: COLORS.forest, marginTop: 4 },
  courtsList: { gap: SPACING.md },
  emptyBox: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: 'center',
  },
  emptyText: { fontSize: 13, color: COLORS.muted, textAlign: 'center' },
  matrixBanner: {
    backgroundColor: COLORS.skySoft,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: '#D6E6F2',
    padding: SPACING.lg,
    gap: 6,
  },
  matrixTag: { fontSize: 10, fontWeight: '800', color: COLORS.sky, letterSpacing: 0.6 },
  matrixTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  matrixBody: { ...TYPOGRAPHY.body, color: COLORS.muted },
});
