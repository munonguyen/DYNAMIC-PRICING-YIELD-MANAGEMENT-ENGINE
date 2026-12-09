import React from 'react';
import { ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { VenueProviderInfo } from '@/types/domain';
import { resolveMediaUrl } from '@/services/apiClient';
import { COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY } from '@/theme';
import { formatCompactCount, getInitials } from '@/utils/formatters';

interface LessorProfileHeaderProps {
  provider: VenueProviderInfo;
  courtGroupsCount: number;
  isFollowed: boolean;
  onToggleFollow: () => void;
  onPressChat: () => void;
}

export const LessorProfileHeader: React.FC<LessorProfileHeaderProps> = ({
  provider,
  courtGroupsCount,
  isFollowed,
  onToggleFollow,
  onPressChat,
}) => {
  const { t } = useTranslation();
  const followerTotal = provider.followersCount == null
    ? null
    : provider.followersCount + (isFollowed ? 1 : 0);

  return (
    <View style={styles.wrapper}>
      <ImageBackground
        source={{ uri: resolveMediaUrl('/images/sport-complex-aerial.jpg') }}
        resizeMode="cover"
        style={styles.darkBanner}
        imageStyle={{ width: '100%', height: '100%' }}
      >
        <View style={styles.bannerScrim}>
          <View style={styles.topRow}>
            <View style={styles.avatarWrap}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{getInitials(provider.providerName)}</Text>
              </View>
              <View style={styles.preferredPill}>
                <Text style={styles.preferredText}>{t('lessorHeader.partner')}</Text>
              </View>
            </View>

            <View style={styles.identityMeta}>
              <View style={styles.badges}>
                <View style={styles.badgePill}>
                  <Text style={styles.badgeText}>
                    {provider.badge || t(provider.verified ? 'lessorHeader.verifiedVenue' : 'lessorHeader.partner')}
                  </Text>
                </View>
                {provider.verified ? (
                  <View style={styles.kycRow}>
                    <Ionicons name="checkmark-circle" size={12} color="#6EE7B7" />
                    <Text style={styles.kycText}>KYC</Text>
                  </View>
                ) : null}
              </View>

              <Text style={styles.shopName} numberOfLines={2}>
                {provider.providerName}
              </Text>

              {provider.onlineStatusLabel ? (
                <View style={styles.onlineRow}>
                  <View style={styles.onlineDot} />
                  <Text style={styles.onlineText}>{provider.onlineStatusLabel}</Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.actionRow}>
            <Pressable
              onPress={onToggleFollow}
              style={({ pressed }) => [
                styles.bannerBtn,
                isFollowed ? styles.followingBtn : styles.followIdleBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons
                name={isFollowed ? 'checkmark-circle' : 'add-circle-outline'}
                size={15}
                color={isFollowed ? COLORS.forest : COLORS.white}
              />
              <Text style={[styles.bannerBtnText, isFollowed && styles.followingBtnText]}>
                {isFollowed ? t('lessorHeader.following') : t('lessorHeader.followVenue')}
              </Text>
            </Pressable>

            <Pressable
              onPress={onPressChat}
              style={({ pressed }) => [
                styles.bannerBtn,
                styles.chatBannerBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={15} color={COLORS.white} />
              <Text style={styles.bannerBtnText}>{t('lessorHeader.chatNow')}</Text>
            </Pressable>
          </View>
        </View>
      </ImageBackground>

      <View style={styles.statsGrid}>
        <View style={styles.statCell}>
          <Text style={styles.statLabel}>{t('lessorHeader.courtsClustersLabel')}</Text>
          <Text style={[styles.statValue, { color: COLORS.forest }]}>
            {t('lessorHeader.courtsClustersVal', {
              courts: provider.totalManagedCourts,
              groups: courtGroupsCount,
            })}
          </Text>
        </View>

        <View style={styles.statCell}>
          <Text style={styles.statLabel}>{t('lessorHeader.followersLabel')}</Text>
          <Text style={[styles.statValue, { color: COLORS.forest }]}>
            {followerTotal == null ? '—' : formatCompactCount(followerTotal)}
          </Text>
        </View>

        <View style={styles.statCell}>
          <Text style={styles.statLabel}>{t('lessorHeader.chatResponseLabel')}</Text>
          <Text style={[styles.statValue, { color: COLORS.coral }]}>
            {provider.responseRatePct == null
              ? '—'
              : `${provider.responseRatePct}%${provider.responseTimeLabel ? ` (${provider.responseTimeLabel})` : ''}`}
          </Text>
        </View>

        <View style={styles.statCell}>
          <Text style={styles.statLabel}>{t('lessorHeader.locationLabel')}</Text>
          <Text style={styles.statValue} numberOfLines={1}>
            {[provider.district, provider.city].filter(Boolean).join(', ') || t('common.vietnam')}
          </Text>
        </View>
      </View>

      {provider.voucherLabel ? (
        <View style={styles.voucherRow}>
          <View style={styles.voucherTag}>
            <Ionicons name="sparkles" size={11} color={COLORS.white} />
            <Text style={styles.voucherTagText}>{t('lessorHeader.dealTag')}</Text>
          </View>
          <Text style={styles.voucherBody} numberOfLines={2}>{provider.voucherLabel}</Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    ...(SHADOWS.card as object),
  },
  darkBanner: {
    backgroundColor: COLORS.forestDark,
  },
  bannerScrim: {
    backgroundColor: 'rgba(11, 34, 23, 0.84)',
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  avatarWrap: { position: 'relative', alignItems: 'center' },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.forest,
    borderWidth: 2,
    borderColor: 'rgba(231,247,212,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '800', color: COLORS.mint },
  preferredPill: {
    marginTop: -9,
    backgroundColor: COLORS.coral,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  preferredText: { fontSize: 9, fontWeight: '800', color: COLORS.white },
  identityMeta: { flex: 1, gap: 4 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  badgePill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: RADII.pill,
  },
  badgeText: { fontSize: 10, fontWeight: '700', color: COLORS.mint },
  kycRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  kycText: { fontSize: 10, fontWeight: '800', color: '#6EE7B7' },
  shopName: { fontSize: 16.5, fontWeight: '800', color: COLORS.white },
  onlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#34D399' },
  onlineText: { fontSize: 11.5, color: 'rgba(255,255,255,0.8)' },
  actionRow: { flexDirection: 'row', gap: SPACING.sm },
  bannerBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    minHeight: 38,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followIdleBtn: {
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  followingBtn: { borderColor: COLORS.mint, backgroundColor: COLORS.mint },
  chatBannerBtn: {
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  bannerBtnText: { fontSize: 12.5, fontWeight: '700', color: COLORS.white },
  followingBtnText: { color: COLORS.forest },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  statCell: {
    width: '48%',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  statLabel: { ...TYPOGRAPHY.micro, color: COLORS.muted, fontWeight: '600' },
  statValue: { fontSize: 12.5, fontWeight: '700', color: COLORS.ink, marginTop: 2 },
  voucherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.forestSoft,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  voucherTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.coral,
    borderRadius: RADII.pill,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  voucherTagText: { fontSize: 9.5, fontWeight: '800', color: COLORS.white },
  voucherBody: { flex: 1, fontSize: 11.5, fontWeight: '600', color: COLORS.bodyInk },
});
