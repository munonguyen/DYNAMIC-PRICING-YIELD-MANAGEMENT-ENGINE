import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { PublishedListing, VenueProviderInfo } from '@/types/domain';
import { COLORS, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { PillChip } from '@/components/common/PillChip';
import { LessorProfileHeader } from '@/components/shop/LessorProfileHeader';
import { ShopTabsBar, type ShopTabOption } from '@/components/shop/ShopTabsBar';
import { CourtCard } from '@/components/courts/CourtCard';

interface LessorShopScreenProps {
  listings: PublishedListing[];
  selectedProviderId: string;
  followedProviderIds: string[];
  onSelectProviderId: (providerId: string) => void;
  onToggleFollow: (providerId: string) => void;
  onOpenChat: (providerId: string, court?: PublishedListing) => void;
  onOpenCourt: (listing: PublishedListing, preferredSlotStart?: string) => void;
  onBack?: () => void;
}

export const LessorShopScreen: React.FC<LessorShopScreenProps> = ({
  listings,
  selectedProviderId,
  followedProviderIds,
  onSelectProviderId,
  onToggleFollow,
  onOpenChat,
  onOpenCourt,
  onBack,
}) => {
  const { t } = useTranslation();
  const [activeTabId, setActiveTabId] = useState<string>('OVERVIEW');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const providers = useMemo<VenueProviderInfo[]>(() => {
    const map = new Map<string, VenueProviderInfo>();
    listings.forEach((l) => {
      if (l.provider && !map.has(l.provider.providerId)) {
        map.set(l.provider.providerId, l.provider);
      }
    });
    return Array.from(map.values());
  }, [listings]);

  const activeProvider =
    providers.find((p) => p.providerId === selectedProviderId) ?? providers[0];

  const shopListings = useMemo(
    () =>
      activeProvider
        ? listings.filter((l) => l.provider.providerId === activeProvider.providerId)
        : [],
    [listings, activeProvider]
  );

  const sportTabs = useMemo<ShopTabOption[]>(() => {
    const seen = new Map<string, string>();
    shopListings.forEach((item) => {
      if (!seen.has(item.sportCode)) seen.set(item.sportCode, item.sportName);
    });
    return [
      { id: 'OVERVIEW', label: t('lessorShop.tabOverview') },
      { id: 'ALL', label: t('lessorShop.tabAll', { count: shopListings.length }) },
      ...Array.from(seen.entries()).map(([code, name]) => ({ id: code, label: name })),
      { id: 'POLICY', label: t('lessorShop.tabPolicy') },
    ];
  }, [shopListings, t]);

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shopListings.filter((item) => {
      const matchTab =
        activeTabId === 'OVERVIEW' || activeTabId === 'ALL' || activeTabId === 'POLICY'
          ? true
          : item.sportCode === activeTabId;
      const matchQuery = !q || item.groupName.toLowerCase().includes(q);
      return matchTab && matchQuery;
    });
  }, [shopListings, activeTabId, searchQuery]);

  if (!activeProvider) {
    return (
      <View style={[styles.container, { padding: SPACING.xl, justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: COLORS.muted, fontSize: 13 }}>
          {t('lessorShop.emptyProvider')}
        </Text>
      </View>
    );
  }

  const isFollowed = followedProviderIds.includes(activeProvider.providerId);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topNavRow}>
        {onBack ? (
          <Pressable onPress={onBack} style={styles.backPill}>
            <Ionicons name="arrow-back" size={15} color={COLORS.ink} />
            <Text style={styles.backPillText}>{t('lessorShop.back')}</Text>
          </Pressable>
        ) : null}
        <View style={styles.profileRibbon}>
          <Text style={styles.profileRibbonText}>
            {t('lessorShop.partnerHeader')}
          </Text>
        </View>
      </View>

      {providers.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: SPACING.xs + 2 }}
        >
          {providers.map((prov) => (
            <PillChip
              key={prov.providerId}
              label={prov.providerName}
              active={prov.providerId === activeProvider.providerId}
              onPress={() => onSelectProviderId(prov.providerId)}
            />
          ))}
        </ScrollView>
      ) : null}

      <LessorProfileHeader
        provider={activeProvider}
        courtGroupsCount={shopListings.length}
        isFollowed={isFollowed}
        onToggleFollow={() => onToggleFollow(activeProvider.providerId)}
        onPressChat={() => onOpenChat(activeProvider.providerId, shopListings[0])}
      />

      <View style={styles.tabsWrapper}>
        <ShopTabsBar
          tabs={sportTabs}
          activeTabId={activeTabId}
          onSelectTab={setActiveTabId}
        />

        {activeTabId !== 'POLICY' ? (
          <View style={styles.searchPad}>
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t('lessorShop.searchPlaceholder', { name: activeProvider.providerName })}
              placeholderTextColor={COLORS.subtleText}
              style={styles.searchInput}
            />
          </View>
        ) : null}
      </View>

      {activeTabId === 'POLICY' ? (
        <View style={styles.policyCard}>
          <Text style={styles.policyTitle}>{t('lessorShop.policyTitle')}</Text>
          <Text style={styles.policyBody}>{activeProvider.platformGuarantee}</Text>
          <Text style={styles.policyRule}>
            {t('lessorShop.policyRule1')}
          </Text>
          <Text style={styles.policyRule}>
            {t('lessorShop.policyRule2')}
          </Text>
        </View>
      ) : (
        <View style={styles.cardsStack}>
          {filteredListings.map((item) => (
            <CourtCard
              key={item.groupId}
              listing={item}
              onPressCourt={onOpenCourt}
              onPressAskChat={(court) => onOpenChat(activeProvider.providerId, court)}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  backPillText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  profileRibbon: {
    backgroundColor: COLORS.mint,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  profileRibbonText: { fontSize: 11, fontWeight: '700', color: COLORS.mintInk },
  tabsWrapper: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  searchPad: { padding: SPACING.md, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  searchInput: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: 13,
    color: COLORS.ink,
  },
  cardsStack: { gap: SPACING.md },
  policyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  policyTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  policyBody: { ...TYPOGRAPHY.body, color: COLORS.muted },
  policyRule: { ...TYPOGRAPHY.body, color: COLORS.ink },
});
