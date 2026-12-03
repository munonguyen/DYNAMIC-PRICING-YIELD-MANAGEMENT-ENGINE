import React, { useMemo, useState } from 'react';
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
import type { PublishedListing, SportTypeItem } from '@/types/domain';
import { COLORS, RADII, SHADOWS, SPACING } from '@/theme';
import { PillChip } from '@/components/common/PillChip';
import { FadeSlideIn, ShimmerBlock, triggerHaptic } from '@/components/common/MotionPrimitives';
import { CourtCard } from '@/components/courts/CourtCard';

interface CourtsScreenProps {
  sports: SportTypeItem[];
  listings: PublishedListing[];
  loading: boolean;
  selectedSport: string;
  onRefresh: () => void;
  onSelectSport: (code: string) => void;
  onOpenCourt: (listing: PublishedListing, preferredSlotStart?: string) => void;
  onOpenLessorShop: (providerId: string) => void;
  onOpenChatForListing: (listing: PublishedListing) => void;
}

export const CourtsScreen: React.FC<CourtsScreenProps> = ({
  sports,
  listings,
  loading,
  selectedSport,
  onRefresh,
  onSelectSport,
  onOpenCourt,
  onOpenLessorShop,
  onOpenChatForListing,
}) => {
  const { t } = useTranslation();

  const [searchQuery, setSearchQuery] = useState('');
  const [cityFilter, setCityFilter] = useState<string>('ALL');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sortBy, setSortBy] = useState<'PRICE' | 'RATING'>('PRICE');

  const cities = useMemo(() => {
    const set = new Set<string>();
    listings.forEach((l) => {
      if (l.city && l.city.trim()) set.add(l.city.trim());
    });
    return Array.from(set);
  }, [listings]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = listings.filter((item) => {
      const matchSport = selectedSport === 'ALL' || item.sportCode === selectedSport;
      const matchCity = cityFilter === 'ALL' || item.city === cityFilter;
      const matchQuery =
        !q ||
        item.groupName.toLowerCase().includes(q) ||
        item.provider.providerName.toLowerCase().includes(q) ||
        item.venueAddress.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q) ||
        item.district.toLowerCase().includes(q);
      const hasOpen = item.upcomingSlots.some((s) => s.availableCourts > 0);
      return matchSport && matchCity && matchQuery && (!onlyAvailable || hasOpen);
    });

    return [...list].sort((a, b) =>
      sortBy === 'PRICE'
        ? a.minPrice - b.minPrice
        : (b.rating ?? 4.9) - (a.rating ?? 4.9)
    );
  }, [listings, selectedSport, cityFilter, searchQuery, onlyAvailable, sortBy]);

  return (
    <View style={styles.container}>
      <View style={styles.filterHeader}>
        {/* Search Input with Icon & Clear */}
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={17} color={COLORS.muted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={t('courts.searchPlaceholder')}
            placeholderTextColor={COLORS.subtleText}
            style={styles.searchInput}
          />
          {searchQuery.length > 0 ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={COLORS.subtleText} />
            </Pressable>
          ) : null}
        </View>

        {/* Sport Filter Row */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <PillChip
            label={t('courts.allSports')}
            icon="apps-outline"
            active={selectedSport === 'ALL'}
            onPress={() => onSelectSport('ALL')}
          />
          {sports.map((sp) => (
            <PillChip
              key={sp.code}
              label={sp.name}
              active={selectedSport === sp.code}
              onPress={() => onSelectSport(sp.code)}
            />
          ))}
        </ScrollView>

        {/* Secondary Filters (City + Open Slots + Sort) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <PillChip
            label={t('courts.openSlotsOnly')}
            icon="checkmark-circle-outline"
            active={onlyAvailable}
            onPress={() => setOnlyAvailable((v) => !v)}
          />
          <PillChip
            label={
              sortBy === 'PRICE'
                ? t('courts.sortLowestPrice')
                : t('courts.sortTopRated')
            }
            icon="swap-vertical-outline"
            active={sortBy === 'RATING'}
            onPress={() => setSortBy((s) => (s === 'PRICE' ? 'RATING' : 'PRICE'))}
          />
          {cities.map((c) => (
            <PillChip
              key={c}
              label={c}
              icon="location-outline"
              active={cityFilter === c}
              onPress={() => setCityFilter((prev) => (prev === c ? 'ALL' : c))}
            />
          ))}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={COLORS.forest} />
        }
      >
        <View style={styles.resultBar}>
          <Text style={styles.resultMeta}>
            {t('courts.showingCount', { count: filtered.length })}
          </Text>
          {(selectedSport !== 'ALL' || cityFilter !== 'ALL' || onlyAvailable || searchQuery) ? (
            <Pressable
              onPress={() => {
                onSelectSport('ALL');
                setCityFilter('ALL');
                setOnlyAvailable(false);
                setSearchQuery('');
              }}
            >
              <Text style={styles.resetText}>{t('courts.resetFilters')}</Text>
            </Pressable>
          ) : null}
        </View>

        {loading && listings.length === 0 ? (
          <View style={{ gap: SPACING.md + 2 }}>
            <ShimmerBlock height={270} />
            <ShimmerBlock height={270} />
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="search-outline" size={28} color={COLORS.muted} />
            <Text style={styles.emptyTitle}>
              {t('courts.emptyTitle')}
            </Text>
            <Text style={styles.emptySub}>
              {t('courts.emptySub')}
            </Text>
          </View>
        ) : (
          filtered.map((listing, idx) => (
            <FadeSlideIn key={listing.groupId} delay={Math.min(idx * 55, 260)}>
              <CourtCard
                listing={listing}
                onPressCourt={onOpenCourt}
                onPressLessor={onOpenLessorShop}
                onPressAskChat={onOpenChatForListing}
              />
            </FadeSlideIn>
          ))
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.canvas },
  filterHeader: {
    backgroundColor: COLORS.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm + 2,
    paddingBottom: SPACING.sm + 2,
    gap: SPACING.sm,
    ...(SHADOWS.soft as object),
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md + 2,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: COLORS.ink,
    paddingVertical: 0,
  },
  chipsRow: { gap: 7 },
  listContent: {
    padding: SPACING.lg,
    gap: SPACING.md + 2,
    paddingBottom: 32,
  },
  resultBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resultMeta: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.muted,
  },
  resetText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.coral,
  },
  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  emptySub: { fontSize: 12.5, color: COLORS.muted, textAlign: 'center' },
});
