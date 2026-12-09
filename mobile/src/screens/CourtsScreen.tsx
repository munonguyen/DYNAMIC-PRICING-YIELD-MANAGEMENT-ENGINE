import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  COURT_FORMATS,
  courtFormatLabel,
  formatsForSport,
} from '@/data/courtFormats';
import {
  MOBILE_NEARBY_RADIUS_STEPS,
  searchNearbyCourtsMobile,
  type MobileNearbyCourtHit,
  type MobileNearbySearchResponse,
} from '@/services/nearbyCourtsApi';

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
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || 'vi';
  const isEn = lang.toLowerCase().startsWith('en');

  const [searchQuery, setSearchQuery] = useState('');
  const [cityFilter, setCityFilter] = useState<string>('ALL');
  const [formatFilter, setFormatFilter] = useState<string>('ALL');
  const [playersFilter, setPlayersFilter] = useState<number | null>(null);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sortBy, setSortBy] = useState<'PRICE' | 'RATING'>('PRICE');

  // Opt-in one-shot nearby court discovery (no persistent GPS storage, fail-closed)
  const [nearbyEnabled, setNearbyEnabled] = useState(false);
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState<number>(5);
  const [nearbyPos, setNearbyPos] = useState<{ latitude: number; longitude: number; capturedAt: number } | null>(null);
  const [nearbyBusy, setNearbyBusy] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [nearbyData, setNearbyData] = useState<MobileNearbySearchResponse | null>(null);
  const nearbyAbortRef = useRef<AbortController | null>(null);

  const nearbyById = useMemo(() => {
    const map = new Map<string, MobileNearbyCourtHit>();
    (nearbyData?.hits ?? []).forEach((hit) => map.set(hit.court.groupId, hit));
    return map;
  }, [nearbyData]);

  const clearNearby = () => {
    nearbyAbortRef.current?.abort();
    setNearbyEnabled(false);
    setNearbyPos(null);
    setNearbyData(null);
    setNearbyError(null);
    setNearbyBusy(false);
  };

  const scanNearby = () => {
    nearbyAbortRef.current?.abort();
    setNearbyEnabled(true);
    setNearbyData(null);
    setNearbyError(null);
    setNearbyBusy(true);
    const geo = (globalThis as { navigator?: { geolocation?: Geolocation } }).navigator?.geolocation;
    if (!geo) {
      setNearbyBusy(false);
      setNearbyError(
        isEn
          ? 'Device geolocation is unavailable in this build. Use area filters instead.'
          : 'Thiết bị hoặc bản build này chưa hỗ trợ định vị GPS. Bạn có thể lọc theo khu vực.'
      );
      return;
    }
    try {
      geo.getCurrentPosition(
        (pos) => {
          setNearbyPos({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            capturedAt: Date.now(),
          });
        },
        (err) => {
          setNearbyBusy(false);
          setNearbyError(
            err.code === 1
              ? isEn
                ? 'Location permission was denied. Enable location access and scan again.'
                : 'Bạn chưa cấp quyền vị trí. Hãy bật quyền vị trí rồi quét lại.'
              : isEn
                ? 'Could not determine your location. Try again in an open area.'
                : 'Chưa xác định được vị trí hiện tại. Hãy thử quét lại.'
          );
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
      );
    } catch {
      setNearbyBusy(false);
      setNearbyError(
        isEn
          ? 'Could not access device location.'
          : 'Không thể truy cập dịch vụ vị trí của thiết bị.'
      );
    }
  };

  useEffect(() => {
    if (!nearbyEnabled || !nearbyPos) return;
    if (Date.now() - nearbyPos.capturedAt >= 5 * 60_000) {
      setNearbyPos(null);
      setNearbyData(null);
      setNearbyBusy(false);
      setNearbyError(
        isEn
          ? 'Location is older than 5 minutes. Tap Scan again to refresh.'
          : 'Vị trí đã quá 5 phút. Bấm Quét lại để cập nhật.'
      );
      return;
    }
    const abort = new AbortController();
    nearbyAbortRef.current = abort;
    setNearbyBusy(true);
    setNearbyError(null);
    void searchNearbyCourtsMobile(
      {
        latitude: nearbyPos.latitude,
        longitude: nearbyPos.longitude,
        radiusKm: nearbyRadiusKm,
        q: searchQuery.trim() || undefined,
        sport: selectedSport !== 'ALL' ? selectedSport : undefined,
        formatCode: formatFilter !== 'ALL' ? formatFilter : undefined,
        players: playersFilter ?? undefined,
        limit: 100,
        offset: 0,
      },
      abort.signal
    )
      .then((res) => {
        if (!abort.signal.aborted) {
          setNearbyData(res);
          setNearbyBusy(false);
        }
      })
      .catch((err) => {
        if (abort.signal.aborted) return;
        setNearbyData(null);
        setNearbyBusy(false);
        const isUnavailable = err instanceof Error && /^NEARBY_HTTP_(404|502|503|504)$/.test(err.message);
        setNearbyError(
          isUnavailable
            ? isEn
              ? 'Nearby search is currently unavailable on the server. Browse by city in the meantime.'
              : 'Dịch vụ tìm sân gần bạn trên máy chủ hiện chưa sẵn sàng. Bạn có thể tạm lọc theo thành phố.'
            : isEn
              ? 'Could not load nearby courts. Please try again.'
              : 'Không tải được sân gần bạn. Hãy thử lại.'
        );
      });
    return () => abort.abort();
  }, [nearbyEnabled, nearbyPos, nearbyRadiusKm, searchQuery, selectedSport, formatFilter, playersFilter, isEn]);

  const sportFormats = useMemo(
    () => (selectedSport === 'ALL' ? [] : formatsForSport(selectedSport)),
    [selectedSport]
  );
  const allPlayerCounts = useMemo(
    () => Array.from(new Set(COURT_FORMATS.map((f) => f.simultaneousPlayers))).sort((a, b) => a - b),
    []
  );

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
      if (nearbyEnabled && !nearbyById.has(item.groupId)) return false;
      const matchSport = selectedSport === 'ALL' || item.sportCode === selectedSport;
      const matchCity = cityFilter === 'ALL' || item.city === cityFilter;
      const matchQuery =
        nearbyEnabled ||
        !q ||
        item.groupName.toLowerCase().includes(q) ||
        item.provider.providerName.toLowerCase().includes(q) ||
        item.venueAddress.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q) ||
        item.district.toLowerCase().includes(q);
      const hasOpen = item.upcomingSlots.some((s) => s.availableCourts > 0);
      const matchDiscovery =
        (!formatFilter || formatFilter === 'ALL') && playersFilter === null
          ? true
          : Boolean(
              item.playProfile?.configured &&
                item.playProfile.formats.some(
                  (f) =>
                    (formatFilter === 'ALL' || f.code === formatFilter) &&
                    (playersFilter === null || f.simultaneousPlayers === playersFilter)
                )
            );
      return matchSport && matchCity && matchQuery && matchDiscovery && (!onlyAvailable || hasOpen);
    });

    return [...list].sort((a, b) => {
      if (nearbyEnabled) {
        return (
          (nearbyById.get(a.groupId)?.distanceMeters ?? Infinity) -
          (nearbyById.get(b.groupId)?.distanceMeters ?? Infinity)
        );
      }
      return sortBy === 'PRICE'
        ? a.minPrice - b.minPrice
        : (b.rating ?? 0) - (a.rating ?? 0);
    });
  }, [listings, selectedSport, cityFilter, formatFilter, playersFilter, searchQuery, onlyAvailable, sortBy, nearbyEnabled, nearbyById]);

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
            onPress={() => {
              onSelectSport('ALL');
              setFormatFilter('ALL');
              setPlayersFilter(null);
            }}
          />
          {sports.map((sp) => (
            <PillChip
              key={sp.code}
              label={sp.name}
              active={selectedSport === sp.code}
              onPress={() => {
                onSelectSport(sp.code);
                setFormatFilter('ALL');
                setPlayersFilter(null);
              }}
            />
          ))}
        </ScrollView>

        {/* Per-Sport Court Format / Player Count Filter Row */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <PillChip
            label={selectedSport === 'ALL' ? t('courts.allPlayers') : t('courts.allFormats')}
            icon="people-outline"
            active={formatFilter === 'ALL' && playersFilter === null}
            onPress={() => {
              setFormatFilter('ALL');
              setPlayersFilter(null);
            }}
          />
          {selectedSport !== 'ALL'
            ? sportFormats.map((f) => (
                <PillChip
                  key={f.code}
                  label={`${courtFormatLabel(f, lang)} · ${t('courts.playersShort', { count: f.simultaneousPlayers })}`}
                  active={formatFilter === f.code}
                  onPress={() => {
                    if (formatFilter === f.code) {
                      setFormatFilter('ALL');
                      setPlayersFilter(null);
                    } else {
                      setFormatFilter(f.code);
                      setPlayersFilter(f.simultaneousPlayers);
                    }
                  }}
                />
              ))
            : allPlayerCounts.map((count) => (
                <PillChip
                  key={String(count)}
                  label={t('courts.playersShort', { count })}
                  active={playersFilter === count && formatFilter === 'ALL'}
                  onPress={() => {
                    setFormatFilter('ALL');
                    setPlayersFilter((prev) => (prev === count ? null : count));
                  }}
                />
              ))}
        </ScrollView>

        {/* Secondary Filters (Near Me + City + Open Slots + Sort) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <PillChip
            label={
              nearbyBusy
                ? isEn
                  ? 'Locating…'
                  : 'Đang định vị…'
                : nearbyEnabled
                  ? isEn
                    ? `Near me · ${nearbyRadiusKm} km`
                    : `Gần tôi · ${nearbyRadiusKm} km`
                  : isEn
                    ? 'Near me'
                    : 'Gần tôi'
            }
            icon="navigate-outline"
            active={nearbyEnabled}
            onPress={() => {
              triggerHaptic('selection');
              scanNearby();
            }}
          />
          {nearbyEnabled ? (
            <PillChip
              label={isEn ? 'All courts' : 'Tất cả sân'}
              icon="close-circle-outline"
              active={false}
              onPress={clearNearby}
            />
          ) : null}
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

        {nearbyEnabled ? (
          <View style={styles.nearbyBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              {MOBILE_NEARBY_RADIUS_STEPS.map((r) => (
                <PillChip
                  key={`rad-${r}`}
                  label={`${r} km`}
                  active={nearbyRadiusKm === r}
                  onPress={() => setNearbyRadiusKm(r)}
                />
              ))}
            </ScrollView>
            {nearbyError ? (
              <Text style={styles.nearbyErrorText}>{nearbyError}</Text>
            ) : nearbyData ? (
              <Text style={styles.nearbyInfoText}>
                {isEn
                  ? `${filtered.length} shown · ${nearbyData.hits.length}/${nearbyData.totalHits} nearby within ${nearbyRadiusKm} km (straight-line estimate)`
                  : `Hiển thị ${filtered.length} · ${nearbyData.hits.length}/${nearbyData.totalHits} cụm sân trong ${nearbyRadiusKm} km (ước tính đường chim bay)`}
              </Text>
            ) : null}
          </View>
        ) : null}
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
          {(selectedSport !== 'ALL' || cityFilter !== 'ALL' || formatFilter !== 'ALL' || playersFilter !== null || onlyAvailable || searchQuery) ? (
            <Pressable
              onPress={() => {
                onSelectSport('ALL');
                setCityFilter('ALL');
                setFormatFilter('ALL');
                setPlayersFilter(null);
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
          filtered.map((listing, idx) => {
            const hit = nearbyEnabled ? nearbyById.get(listing.groupId) : undefined;
            return (
              <FadeSlideIn key={listing.groupId} delay={Math.min(idx * 55, 260)}>
                <CourtCard
                  listing={listing}
                  nearbyMeta={
                    hit
                      ? {
                          distanceMeters: hit.distanceMeters,
                          latitude: hit.latitude,
                          longitude: hit.longitude,
                        }
                      : null
                  }
                  onPressCourt={onOpenCourt}
                  onPressLessor={onOpenLessorShop}
                  onPressAskChat={onOpenChatForListing}
                />
              </FadeSlideIn>
            );
          })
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
  nearbyBar: {
    gap: 6,
    paddingTop: 4,
  },
  nearbyErrorText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#92400E',
  },
  nearbyInfoText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.forest,
  },
});
